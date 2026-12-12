import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { expect, test, vi } from 'vitest'
import { only } from '../world/season'
import { worldLook } from '../world/palette'
import type { Detail } from './meadow'

const summer = worldLook(only('summer'))

async function freshMeadow(fetch: (path: string) => Promise<Response>) {
  vi.resetModules()
  const { modelFiles } = await import('../world/modelFiles')
  const asked = vi.spyOn(modelFiles, 'fetch').mockImplementation(fetch)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  return { asked, models: await import('./meadowModels'), meadow: await import('./meadow') }
}

const shipped = async (path: string) => new Response(new Uint8Array(readFileSync(`public/${path}`)))
const oneOfEach = (kinds: readonly Detail['kind'][]) => kinds.map((kind, i) => ({ kind, x: i + 0.5, z: 0.5, turn: 0, scale: 1 }))
const positions = (geometry: THREE.BufferGeometry) => Array.from(geometry.getAttribute('position').array)

test('every kind of meadow detail is drawn from its authored file, no heavier than its code build', async () => {
  const { models, meadow } = await freshMeadow(shipped)
  const built = meadow.buildMeadow(oneOfEach(models.DETAIL_KINDS), summer)
  await models.loadMeadowModels()
  const drawn = meadow.buildMeadow(oneOfEach(models.DETAIL_KINDS), summer)

  expect(drawn.meshes.map(({ name }) => name)).toEqual(models.DETAIL_KINDS.map((kind) => `meadow-${kind}`))
  drawn.meshes.forEach((mesh, i) => {
    const body = models.authoredDetail(models.DETAIL_KINDS[i])
    expect(body, mesh.name).toBeDefined()
    expect(positions(mesh.geometry), mesh.name).toEqual(positions(body ?? new THREE.BufferGeometry()))
    expect(mesh.geometry.index?.count, mesh.name).toBeLessThanOrEqual((built.meshes[i].geometry.index?.count ?? 0) * 1.1)
  })
  built.dispose()
  drawn.dispose()
})

test('a kind whose file cannot be had is built in code, and asked for again by the next load', async () => {
  const { asked, models, meadow } = await freshMeadow(shipped)
  asked.mockResolvedValueOnce(new Response(null, { status: 404 }))
  const [first] = models.DETAIL_KINDS
  const tuft = () => meadow.buildMeadow(oneOfEach([first]), summer)

  await models.loadMeadowModels()
  const built = tuft()
  expect(models.authoredDetail(first)).toBeUndefined()
  expect(built.meshes[0].geometry.index?.count).toBeGreaterThan(0)
  await models.loadMeadowModels()
  const authored = tuft()

  expect(asked.mock.calls.map(([path]) => path).filter((path) => path === `models/meadow/${first}.glb`)).toHaveLength(2)
  expect(positions(authored.meshes[0].geometry)).toEqual(positions(models.authoredDetail(first) ?? new THREE.BufferGeometry()))
  expect(positions(authored.meshes[0].geometry)).not.toEqual(positions(built.meshes[0].geometry))
  built.dispose()
  authored.dispose()
})

test('loading paints the grass detail a band at a time, leaving the page free between bands', async () => {
  const { models } = await freshMeadow(async () => new Response(null, { status: 404 }))
  const { grassDetailed, paintGrassDetail } = await import('./groundDetail')
  let turns = 0
  const timer = setInterval(() => turns++, 0)
  await models.loadMeadowModels()
  clearInterval(timer)
  const shader = Object.assign(Object.create(null), {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  })
  grassDetailed(new THREE.MeshStandardMaterial()).onBeforeCompile(shader, Object.create(THREE.WebGLRenderer.prototype))

  expect(turns).toBeGreaterThan(4)
  expect(shader.uniforms.uGrassDetail.value.image.data).toEqual(paintGrassDetail())
})
