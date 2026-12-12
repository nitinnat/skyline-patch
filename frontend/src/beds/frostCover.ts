import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { play, reducedMotion } from '../world/motion'
import { hash, rng } from '../world/plants/kit'

// A low tunnel: wire hoops a couple of feet apart down the bed's length, pushed into the soil just inside the cap rail,
// with a sheet of frost cloth pulled over them that sags between hoops, gathers down onto the end rails and drapes over
// the long sides. It runs along z, `length` long and `span` across, high enough to clear crops up to `top`; `across`
// turns it to run along the bed's x.
export interface Tunnel {
  length: number
  span: number
  rim: number
  soil: number
  top: number
  across: boolean
}

const CLOTH = new THREE.Color(0xf1f3ec)
const WIRE = new THREE.Color(0x6f767c)
const SHEER = 0.84
const HOOP_EVERY = 2.4
const END = 0.22
const OVER = 0.03
const INSET = 0.16
const SHOULDER = 4
const LOWEST = 1.4
const CLEAR = 0.3
const SAG = 0.08
const FOLD = 0.035
const WIRE_R = 0.016
const UP = new THREE.Vector3(0, 1, 0)

// Light passes through the cloth, so it glows a little by its own colour and catches a soft sheen where it turns from
// the eye. After dark it lifts further, and the sheen turns the cool blue of moonlight.
export const moonlitCloth = (fragment: string) =>
  fragment
    .replace('#include <common>', '#include <common>\nuniform float uMoonlight;')
    .replace(
      '#include <emissivemap_fragment>',
      [
        '#include <emissivemap_fragment>',
        'float sheen = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0);',
        'totalEmissiveRadiance += diffuseColor.rgb * (0.16 + 0.3 * uMoonlight) + mix(vec3(0.22), vec3(0.62, 0.72, 0.95), uMoonlight) * sheen;',
      ].join('\n'),
    )

const arch = (s: number) => (1 - Math.abs(s) ** SHOULDER) ** (1 / SHOULDER)

export function tunnelGeometry({ length, span, rim, soil, top }: Tunnel) {
  const random = rng(hash(`cover:${length}x${span}`))
  const base = rim + 0.01
  const [wide, reach] = [span / 2 + OVER, length / 2 + OVER]
  const half = span / 2 - INSET
  const height = Math.max(LOWEST, ((top - base) / arch(0.85)) * 1.05 + CLEAR)
  const count = Math.max(2, Math.round((length - 2 * INSET) / HOOP_EVERY) + 1)
  const step = (length - 2 * INSET) / (count - 1)
  const hoops = Array.from({ length: count }, (_, i) => -length / 2 + INSET + i * step)
  const steps = Math.ceil(length * 6)
  const rows = [...new Set([...Array.from({ length: steps + 1 }, (_, i) => -reach + (2 * i * reach) / steps), ...hoops])].sort((a, b) => a - b)
  // How slack the cloth hangs at `z`: taut over each hoop, slackest midway between, and gathered at the ends.
  const slack = (z: number) => {
    const fromEnd = reach - Math.abs(z)
    return fromEnd < END ? 1 - fromEnd / END : Math.sin(Math.PI * Math.abs(((z - hoops[0]) / step) % 1))
  }
  const lift = (z: number) => {
    const fromEnd = reach - Math.abs(z)
    if (fromEnd < END) return Math.sin(((fromEnd / END) * Math.PI) / 2) ** 0.5
    return 1 - SAG * slack(z) ** 2
  }
  const across = 32
  const profile: [number, number][] = [
    [-1, -1],
    ...Array.from({ length: across + 1 }, (_, i): [number, number] => [-Math.cos((i / across) * Math.PI), 0]),
    [1, 1],
  ]
  const positions: number[] = []
  const colors: number[] = []
  const color = new THREE.Color()
  for (const z of rows) {
    const [k, loose] = [lift(z), slack(z)]
    for (const [s, skirt] of profile) {
      const crease = Math.sin(s * 11 + z * 1.7 + Math.sin(z * 0.9) * 2)
      const shape = arch(s)
      if (skirt) positions.push(skirt * (wide + 0.03), rim - 0.14, z)
      else positions.push(s * wide, base + height * shape * k + FOLD * loose * shape * crease, z)
      color.copy(CLOTH).multiplyScalar(0.96 + random() * 0.04 - 0.07 * loose * Math.max(0, -crease) + 0.04 * (1 - loose))
      colors.push(color.r, color.g, color.b, skirt ? SHEER + 0.08 : SHEER)
    }
  }
  const columns = profile.length
  const index: number[] = []
  for (let r = 0; r < rows.length - 1; r++)
    for (let c = 0; c < columns - 1; c++) {
      const [a, b] = [r * columns + c, (r + 1) * columns + c]
      index.push(a, b, a + 1, a + 1, b, b + 1)
    }
  const cloth = new THREE.BufferGeometry()
  cloth.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  cloth.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4))
  cloth.setIndex(index)
  cloth.computeVertexNormals()
  const wires = hoops.map((z) => {
    const points = [new THREE.Vector3(-half, soil, z)]
    for (let i = 0; i <= 16; i++) {
      const x = -Math.cos((i / 16) * Math.PI) * half
      points.push(new THREE.Vector3(x, base + height * arch(x / wide) * lift(z) - 0.03, z))
    }
    points.push(new THREE.Vector3(half, soil, z))
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 40, WIRE_R, 5)
    tube.deleteAttribute('uv')
    const wire = Array.from({ length: tube.attributes.position.count }, () => [WIRE.r, WIRE.g, WIRE.b, 1]).flat()
    return tube.setAttribute('color', new THREE.Float32BufferAttribute(wire, 4))
  })
  const merged = mergeGeometries([...wires, cloth])
  wires.forEach((wire) => wire.dispose())
  cloth.dispose()
  return merged
}

type Mode = 'off' | 'covering' | 'on' | 'uncovering'

interface Cover {
  mode: Mode
  shown: number
  key: string
  tunnel: Tunnel
  mesh: THREE.Mesh
  stop: () => void
  covered: (whole: boolean) => void
}

const COVER_S = 0.55
const UNCOVER_S = 0.4
const easeOut = (t: number) => 1 - (1 - t) ** 3
const easeIn = (t: number) => t ** 2

// A cover `shown` of the way unrolled from the bed's far end.
function unroll({ mesh, shown, tunnel }: Cover) {
  mesh.scale.set(1, 1, Math.max(shown, 0.001))
  mesh.position.set(0, 0, (-(1 - shown) * tunnel.length) / 2).applyAxisAngle(UP, mesh.rotation.y)
  mesh.visible = shown > 0
}

// Frost cloth on every sheltered bed: one mesh a bed, in one shared sheer material. A cover unrolls along its hoops
// when the bed is sheltered and rolls back when it is brought out, and is still under reduced motion.
export class FrostCovers {
  private readonly moonlight = { value: 0 }
  readonly material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    roughness: 0.9,
  })
  private covers = new Map<number, Cover>()
  private used = new Set<number>()

  constructor() {
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.uMoonlight = this.moonlight
      shader.fragmentShader = moonlitCloth(shader.fragmentShader)
    }
    this.material.customProgramCacheKey = () => 'bed-frost-cover'
  }

  // Puts the cover of the bed whose pot is `potId` on its `body` while it is sheltered, easing it on or off when the
  // shelter changes. A bed seen for the first time shows its cover as it is. `covered` hears whether the bed is under
  // its cover: yes once the cover has finished unrolling, and no once it has finished rolling off.
  place(potId: number, body: THREE.Object3D, sheltered: boolean, tunnel: Tunnel, covered: (whole: boolean) => void) {
    this.used.add(potId)
    const cover = this.cover(potId, tunnel, sheltered)
    cover.covered = covered
    if (sheltered !== (cover.mode === 'on' || cover.mode === 'covering')) this.ease(cover, sheltered)
    if (cover.mode === 'off') cover.mesh.removeFromParent()
    else body.add(cover.mesh)
    covered(cover.mode === 'on' || cover.mode === 'uncovering')
  }

  private cover(potId: number, tunnel: Tunnel, sheltered: boolean) {
    const key = JSON.stringify(tunnel)
    const kept = this.covers.get(potId)
    if (kept?.key === key) return kept
    kept?.mesh.geometry.dispose()
    const mesh = kept?.mesh ?? Object.assign(new THREE.Mesh(undefined, this.material), { name: 'bed-cover', receiveShadow: true })
    mesh.geometry = tunnelGeometry(tunnel)
    mesh.rotation.y = tunnel.across ? Math.PI / 2 : 0
    mesh.onBeforeRender = (_renderer, scene) => (this.moonlight.value = Number(scene.userData.glow ?? 0))
    const fresh: Pick<Cover, 'mode' | 'shown' | 'stop' | 'covered'> = {
      mode: sheltered ? 'on' : 'off',
      shown: sheltered ? 1 : 0,
      stop: () => {},
      covered: () => {},
    }
    const cover = Object.assign(kept ?? fresh, { key, tunnel, mesh })
    this.covers.set(potId, cover)
    unroll(cover)
    return cover
  }

  private ease(cover: Cover, sheltered: boolean) {
    cover.stop()
    const target = sheltered ? 1 : 0
    const settle = () => {
      cover.mode = sheltered ? 'on' : 'off'
      cover.shown = target
      unroll(cover)
      if (!sheltered) cover.mesh.removeFromParent()
      cover.covered(sheltered)
    }
    if (reducedMotion()) return settle()
    cover.mode = sheltered ? 'covering' : 'uncovering'
    const from = cover.shown
    const duration = (sheltered ? COVER_S : UNCOVER_S) * Math.abs(target - from)
    cover.stop = play((t) => {
      if (t >= duration) {
        settle()
        return false
      }
      const k = t / duration
      cover.shown = from + (target - from) * (sheltered ? easeOut(k) : easeIn(k))
      unroll(cover)
      return true
    })
  }

  // Frees the covers of beds no build has asked for since the last sweep.
  sweep() {
    for (const [potId, cover] of this.covers)
      if (!this.used.has(potId)) {
        cover.stop()
        cover.mesh.removeFromParent()
        cover.mesh.geometry.dispose()
        this.covers.delete(potId)
      }
    this.used.clear()
  }

  dispose() {
    this.used.clear()
    this.sweep()
    this.material.dispose()
  }
}
