import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// A tray's tag as it is drawn: what is sown in it, and where the tag stands, leaning back to face the camera.
export interface Tag {
  names: string[]
  at: [number, number, number]
}

export const TAG = { w: 1.2, h: 0.32, lean: 0.75 }
const ROW = { w: 512, h: 140 }
const SMALLEST = 44
// Names share a tag only while they can all be written this large.
const LEGIBLE = 66

// The text on a tag: every name where they fit, else as many as fit and how many more.
export function tagText(names: string[], fits: (text: string) => boolean) {
  const all = [...new Set(names)]
  for (let shown = all.length; shown > 1; shown--) {
    const text = all.slice(0, shown).join(', ') + (shown < all.length ? ` +${all.length - shown}` : '')
    if (fits(text)) return text
  }
  return all.length > 1 ? `${all[0]} +${all.length - 1}` : (all[0] ?? '')
}

// Cream plastic plant labels with the species written on in dark green, one row of a shared canvas each, so all the
// tags, at least one, are a single draw. Lit a little from within, so they read in the evening too.
export function trayTags(tags: Tag[]) {
  const canvas = document.createElement('canvas')
  canvas.width = ROW.w
  canvas.height = ROW.h * tags.length
  const context = canvas.getContext('2d')
  if (context)
    tags.forEach(({ names }, k) => {
      const top = k * ROW.h
      context.fillStyle = '#f6f1e2'
      context.beginPath()
      context.roundRect(4, top + 4, ROW.w - 8, ROW.h - 8, 18)
      context.fill()
      context.fillStyle = '#2f5a2c'
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      const sizeFor = (text: string) => {
        for (let size = 84; size >= SMALLEST; size -= 2) {
          context.font = `800 ${size}px system-ui, sans-serif`
          if (context.measureText(text).width <= ROW.w - 40) return size
        }
        return null
      }
      const text = tagText(names, (candidate) => (sizeFor(candidate) ?? 0) >= LEGIBLE)
      context.font = `800 ${sizeFor(text) ?? SMALLEST}px system-ui, sans-serif`
      context.fillText(text, ROW.w / 2, top + ROW.h / 2 + 3, ROW.w - 40)
    })
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  // Drawn last and over whatever stands in front, so the gardener tending a tray, or a glazing bar, never hides a name.
  const material = new THREE.MeshStandardMaterial({
    map,
    roughness: 0.7,
    emissive: 0xffffff,
    emissiveMap: map,
    emissiveIntensity: 0.18,
    depthTest: false,
    transparent: true,
  })
  const quads = tags.map(({ at }, k) => {
    const quad = new THREE.PlaneGeometry(TAG.w, TAG.h)
    const uv = quad.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (k + 1 - uv.getY(i)) / tags.length)
    return quad.rotateX(-TAG.lean).translate(...at)
  })
  const mesh = new THREE.Mesh(mergeGeometries(quads), material)
  quads.forEach((quad) => quad.dispose())
  mesh.name = 'tray-tags'
  return mesh
}
