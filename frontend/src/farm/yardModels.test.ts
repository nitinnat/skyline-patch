import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { assert, expect, test, vi } from 'vitest'
import type { FarmOut, Yard } from '../api/types'
import { demoFarm } from '../test/handlers'
import { worldLook } from '../world/palette'
import { only } from '../world/season'
import { planFarm } from './farmPlan'

const summer = worldLook(only('summer'))
const DECK_TOP = 0.052

// A farm with balconies of the sizes given, laid out as the server lays them: side by side from x 5 below the path, each
// with its ring of walkway, its fence round that and its gate over the middle column; or, not `fenced`, the same map
// with grass where they would be.
function withYards(sizes: [number, number][], fenced = true): FarmOut {
  const yards: Yard[] = []
  let fenceX = 3
  sizes.forEach(([w, h], i) => {
    yards.push({ area_id: i + 1, name: `Yard ${i + 1}`, kind: 'balcony', x: fenceX + 2, y: 9, w, h })
    fenceX += w + 6
  })
  const width = Math.max(40, fenceX + 4)
  const height = Math.max(30, ...sizes.map(([, h]) => 9 + h + 10))
  const grid = Array.from({ length: height }, (_, y): string[] =>
    Array.from({ length: width }, (_, x) => (x < 2 || y < 2 || x >= width - 2 || y >= height - 2 ? 't' : 'g')),
  )
  for (let y = 2; y <= 6; y++) for (let x = 2; x < 38; x++) grid[y][x] = demoFarm.layout.rows[y][x]
  if (!fenced) yards.length = 0
  for (const { x, y, w, h } of yards) {
    for (let j = y - 2; j < y + h + 2; j++) for (let i = x - 2; i < x + w + 2; i++) grid[j][i] = 'f'
    for (let j = y - 1; j < y + h + 1; j++) for (let i = x - 1; i < x + w + 1; i++) grid[j][i] = 'y'
    grid[y - 2][x + Math.floor(w / 2)] = 'p'
  }
  return { ...demoFarm, pots: [], decorations: [], layout: { ...demoFarm.layout, width, height, rows: grid.map((row) => row.join('')), yards } }
}

// The land and the kit fresh, with the kit's file answering while `files.open`.
async function fresh() {
  vi.resetModules()
  const { modelFiles } = await import('../world/modelFiles')
  const files = { open: true }
  vi.spyOn(modelFiles, 'fetch').mockImplementation(async (path) =>
    files.open && path.startsWith('models/yards/') ? new Response(new Uint8Array(readFileSync(`public/${path}`))) : new Response(null, { status: 404 }),
  )
  const [{ buildLand }, yards, { disposeOwned, Glow, TINT }, { Landscape }] = await Promise.all([
    import('./farmLand'),
    import('./yardModels'),
    import('./farmModels'),
    import('./landscapeModels'),
  ])
  const land = (farm: FarmOut) => {
    const plan = planFarm(farm)
    return { plan, ...buildLand(plan, farm, new Glow(), summer, { level: 0, season: 'summer' }) }
  }
  const authored = async () => {
    await yards.loadYardModels()
    assert(yards.yardKit(), 'the balcony kit loaded')
  }
  const landscape = (farm: FarmOut) => {
    const built = new Landscape(summer)
    built.set(farm)
    return built
  }
  return { files, land, landscape, authored, settle: () => yards.loadYardModels(), disposeOwned, TINT, PAVED: yards.PAVED }
}

const ray = new THREE.Raycaster()
const down = new THREE.Vector3(0, -1, 0)
const heightAt = (mesh: THREE.Object3D, x: number, z: number) => {
  ray.set(new THREE.Vector3(x, 5, z), down)
  return ray.intersectObject(mesh)[0]?.point.y ?? -1
}

const gateOf = (land: THREE.Object3D, { x, z }: { x: number; z: number }) => {
  const arch = land.children.find(({ position }) => position.x === x && position.z === z)
  assert(arch, `a gate at ${x}, ${z}`)
  return arch
}

const SIZES: [number, number][][] = [demoFarm.layout.yards.map(({ w, h }) => [w, h]), [[1, 1], [2, 9], [15, 3]]]

test('the kit ships packed with meshopt', () => {
  expect(new TextDecoder().decode(new Uint8Array(readFileSync('public/models/yards/balcony.glb')))).toContain('meshopt_compression')
})

test.each(SIZES)('balconies of %j are decked edge to edge in authored planks, and walked round on pavers', async (...sizes) => {
  const { land, authored, disposeOwned, PAVED } = await fresh()
  await authored()
  const farm = withYards(sizes)
  const { land: built } = land(farm)
  const floor = built.getObjectByName('balcony-floor')
  assert(floor instanceof THREE.Mesh)

  expect(floor.material).toBe(PAVED)
  expect(built.getObjectByName('decking')).toBeUndefined()
  for (const { x, y, w, h } of farm.layout.yards) {
    const inset = 0.03
    const xs = [x + inset, ...Array.from({ length: w }, (_, i) => x + i + 0.5), x + w - inset]
    const zs = [y + inset, ...Array.from({ length: h * 2 }, (_, i) => y + (i + 0.5) / 2), y + h - inset]
    for (const px of xs) for (const pz of zs) expect(heightAt(floor, px, pz), `the deck at ${px}, ${pz}`).toBeCloseTo(DECK_TOP, 3)
    for (const [px, pz] of [[x - 0.63, y + 0.37], [x + w + 0.37, y + h - 0.13], [x + 0.13, y - 0.63], [x + w - 0.37, y + h + 0.37]]) {
      expect(heightAt(floor, px, pz), `the walkway at ${px}, ${pz}`).toBeGreaterThan(0)
      expect(heightAt(floor, px, pz), `the walkway at ${px}, ${pz}`).toBeLessThan(0.03)
    }
  }
  disposeOwned(built)
})

test.each(SIZES)('balconies of %j are railed on every side but at the gate, where the gate stands', async (...sizes) => {
  const { land, authored, disposeOwned, TINT } = await fresh()
  await authored()
  const farm = withYards(sizes)
  const { land: built, plan } = land(farm)
  const at = (name: string) => {
    const mesh = built.getObjectByName(name)
    assert(mesh instanceof THREE.InstancedMesh)
    expect(mesh.material).toBe(TINT)
    return new Set(
      Array.from({ length: mesh.count }, (_, i) => {
        const matrix = new THREE.Matrix4()
        mesh.getMatrixAt(i, matrix)
        const { x, z } = new THREE.Vector3().setFromMatrixPosition(matrix)
        return `${x},${z}`
      }),
    )
  }
  const [posts, spans] = [at('railing-post'), at('railing')]

  farm.layout.yards.forEach(({ x, y, w, h }, index) => {
    const gate = plan.gates[index]
    const fence = { x: x - 2, y: y - 2, w: w + 4, h: h + 4 }
    const loop: [number, number][] = []
    for (let i = 0; i < fence.w - 1; i++) loop.push([fence.x + i, fence.y])
    for (let j = 0; j < fence.h - 1; j++) loop.push([fence.x + fence.w - 1, fence.y + j])
    for (let i = fence.w - 1; i > 0; i--) loop.push([fence.x + i, fence.y + fence.h - 1])
    for (let j = fence.h - 1; j > 0; j--) loop.push([fence.x, fence.y + j])
    const open = ([tx, ty]: [number, number]) => tx + 0.5 === gate.x && ty + 0.5 === gate.z
    loop.forEach((tile, i) => {
      const next = loop[(i + 1) % loop.length]
      expect(posts.has(`${tile[0] + 0.5},${tile[1] + 0.5}`), `a post at ${tile}`).toBe(!open(tile))
      const between = `${(tile[0] + next[0]) / 2 + 0.5},${(tile[1] + next[1]) / 2 + 0.5}`
      expect(spans.has(between), `a span from ${tile} to ${next}`).toBe(!open(tile) && !open(next))
    })
    expect(loop.filter(open)).toHaveLength(1)
    const painted: THREE.Mesh[] = []
    gateOf(built, gate).traverse((part) => part instanceof THREE.Mesh && part.material === TINT && part.layers.isEnabled(0) && painted.push(part))
    expect(painted).toHaveLength(1)
  })
  disposeOwned(built)
})

test("a bed yard's garden fence is the kit's posts and spans, one span a tile long between each two posts, standing on the ground", async () => {
  const { land, authored, disposeOwned, TINT } = await fresh()
  const farm = withYards([[6, 4]])
  const beds = { ...farm, layout: { ...farm.layout, yards: farm.layout.yards.map((yard) => ({ ...yard, kind: 'bed' as const })) } }
  const fenceOf = (root: THREE.Object3D) =>
    ['fence-post', 'fence'].map((name) => {
      const mesh = root.getObjectByName(name)
      assert(mesh instanceof THREE.InstancedMesh)
      return mesh
    })
  const built = land(beds).land
  const [codePosts, codeRails] = fenceOf(built).map(({ count }) => count)
  disposeOwned(built)
  await authored()
  const { land: drawn } = land(beds)
  const [posts, rails] = fenceOf(drawn)

  expect(posts.count).toBe(codePosts)
  expect(rails.count).toBe(codeRails / 2)
  for (const mesh of [posts, rails]) {
    expect(mesh.material).toBe(TINT)
    mesh.geometry.computeBoundingBox()
    const box = mesh.geometry.boundingBox
    assert(box)
    expect(box.min.y).toBeGreaterThanOrEqual(-0.01)
    expect(box.max.y).toBeGreaterThan(0.6)
    expect(box.max.y).toBeLessThan(0.9)
    expect(Math.max(-box.min.x, box.max.x)).toBeLessThanOrEqual(0.51)
    expect(Math.max(-box.min.z, box.max.z)).toBeLessThan(0.15)
  }
  disposeOwned(drawn)
})

const KERB_TOP = 0.037
const kerbed = (height: number) => expect(height).toBeCloseTo(KERB_TOP, 2)
const paved = (height: number) => {
  expect(height).toBeGreaterThan(0.01)
  expect(height).toBeLessThan(0.025)
}

test.each(SIZES)("the farm's path for balconies of %j is laid in authored setts between kerbs, and runs on into each walkway", async (...sizes) => {
  const { land, landscape, authored, disposeOwned, PAVED } = await fresh()
  await authored()
  const farm = withYards(sizes)
  const { land: built, plan } = land(farm)
  const laid = landscape(farm)
  const [floor, path] = [built.getObjectByName('balcony-floor'), laid.group.getObjectByName('farm-path')]
  assert(floor instanceof THREE.Mesh && path instanceof THREE.Mesh)

  expect(path.material).toBe(PAVED)
  expect(laid.group.getObjectByName('ground-path')).toBeUndefined()
  for (const at of [3.5, 15.5]) {
    paved(heightAt(path, at + 0.12, 6.57))
    kerbed(heightAt(path, at, 6.04))
  }
  for (const { x, z } of plan.gates) {
    paved(heightAt(path, x + 0.07, z + 0.12))
    kerbed(heightAt(path, x - 0.46, z))
    kerbed(heightAt(path, x + 0.46, z))
    paved(heightAt(path, x + 0.07, z + 0.4))
    paved(heightAt(floor, x + 0.2, z + 0.54))
    kerbed(heightAt(floor, x - 0.46, z + 0.54))
    kerbed(heightAt(floor, x + 0.46, z + 0.54))
    kerbed(heightAt(floor, x + 1, z + 0.54))
  }
  disposeOwned(built)
  laid.dispose()
})

test("the yard's name is painted on plates filling the authored board, front and back, lit by the evening glow", async () => {
  const { land, authored, disposeOwned } = await fresh()
  await authored()
  const { land: built, plan, boards } = land(withYards([[6, 4]]))
  const plates: THREE.Mesh[] = []
  gateOf(built, plan.gates[0]).traverse((part) => part instanceof THREE.Mesh && boards.some((board) => board === part.material) && plates.push(part))
  const facing = plates.map(({ geometry }) => geometry.getAttribute('normal').getZ(0))

  expect(plates).toHaveLength(2)
  expect(facing[0] * facing[1]).toBeLessThan(0)
  for (const { geometry } of plates) {
    geometry.computeBoundingBox()
    expect(geometry.boundingBox?.getSize(new THREE.Vector3()).x).toBeGreaterThan(2.3)
  }
  disposeOwned(built)
})

test('a balcony built while its kit cannot be had stands built in code, and the next land after the file answers is authored', async () => {
  const { files, land, authored, settle, disposeOwned } = await fresh()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  files.open = false
  const farm = withYards([[6, 4]])
  const before = land(farm).land
  await settle()

  expect(before.getObjectByName('decking')).toBeDefined()
  expect(before.getObjectByName('balcony-floor')).toBeUndefined()
  disposeOwned(before)

  files.open = true
  await authored()
  const after = land(farm).land
  expect(after.getObjectByName('balcony-floor')).toBeDefined()
  expect(after.getObjectByName('decking')).toBeUndefined()
  disposeOwned(after)
})

const meshes = (root: THREE.Object3D) => {
  const found: THREE.Mesh[] = []
  root.traverse((part) => part instanceof THREE.Mesh && found.push(part))
  return found
}

// What a land draws each frame in its view and shadow passes, every mesh counted whether in view or not.
function cost(root: THREE.Object3D) {
  let calls = 0
  let triangles = 0
  for (const mesh of meshes(root)) {
    const count = mesh instanceof THREE.InstancedMesh ? mesh.count : 1
    const each = (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3
    const passes = Number(mesh.layers.isEnabled(0)) + Number(mesh.castShadow)
    if (!count || !each) continue
    calls += passes
    triangles += passes * count * each
  }
  return { calls, triangles }
}

test.each([[1, 1], [6, 4], [12, 8], [30, 20], [60, 60]])('a %ix%i balcony costs no more to draw authored than built in code', async (w, h) => {
  const { files, land, authored, settle, disposeOwned } = await fresh()
  const added = () => {
    const [bare, yard] = [land(withYards([[w, h]], false)).land, land(withYards([[w, h]])).land]
    const [without, withYard] = [cost(bare), cost(yard)]
    disposeOwned(bare)
    disposeOwned(yard)
    return { calls: withYard.calls - without.calls, triangles: withYard.triangles - without.triangles }
  }
  files.open = false
  const built = added()
  await settle()
  files.open = true
  await authored()
  const drawn = added()
  console.info(`[yards] ${w}x${h}: built in code ${built.calls} calls, ${built.triangles} triangles; authored ${drawn.calls} calls, ${drawn.triangles} triangles`)

  expect(drawn.calls).toBeLessThanOrEqual(built.calls)
  expect(drawn.triangles).toBeLessThanOrEqual(built.triangles)
})
