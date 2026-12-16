import * as THREE from 'three'
import type { BunchPlant, PressedFrame } from '../api/types'
import { bridge } from '../farm/bridge'
import type { Placed } from '../interior/furniture'
import { poseOf } from '../interior/furnishing'
import type { InteriorPlan } from '../interior/plan'
import { GRASS, PETALS, SPRIGS } from './sprigs'

export const FRAME_KEY = 'pressed_frame'
// The mount's window in the frame's own space, as `assets/workshop/frame.py` builds it: its middle's height, its size
// and just in front of its face.
const MIDDLE = 1.6
const WIDE = 0.27
const HIGH = 0.39
const FACE = 0.0275
const PIXELS = 1200

// Where each of a frame's pressings lies on its window: its middle from the window's middle in metres, y up, the side
// of its square and a slight turn, as a hand lays them. One lies large, two one above the other, three in a triangle.
export function layoutOf(count: number) {
  if (count === 1) return [{ x: 0, y: 0, size: 0.24, turn: 0.04 }]
  if (count === 2)
    return [
      { x: -0.015, y: 0.094, size: 0.18, turn: -0.08 },
      { x: 0.015, y: -0.094, size: 0.18, turn: 0.1 },
    ]
  return [
    { x: 0, y: 0.105, size: 0.16, turn: 0.05 },
    { x: -0.066, y: -0.085, size: 0.13, turn: -0.12 },
    { x: 0.066, y: -0.085, size: 0.13, turn: 0.14 },
  ]
}

let latest: PressedFrame[] = []

export const pressedFrames = () => latest

// The page keeps the frames it last read here, for a room entered later, and tells any room open now.
export function setFrames(frames: PressedFrame[]) {
  latest = frames
  bridge.emit('set-frames', frames)
}

function wildflowers(context: CanvasRenderingContext2D) {
  const line = (path: string, color: string, width: number) => {
    context.strokeStyle = color
    context.lineWidth = width
    context.stroke(new Path2D(path))
  }
  context.lineCap = 'round'
  line(GRASS, '#9aa06a', 1.6)
  for (const { stem, heads, leaf } of SPRIGS) {
    line(stem, '#7d8a55', 1.4)
    context.fillStyle = '#8d9a62'
    context.beginPath()
    context.ellipse(leaf[0], leaf[1], 6, 2.2, (leaf[2] * Math.PI) / 180, 0, Math.PI * 2)
    context.fill()
    for (const [x, y, color] of heads) {
      context.fillStyle = color
      for (const angle of PETALS) {
        const a = (angle * Math.PI) / 180
        context.beginPath()
        context.ellipse(x + 4.2 * Math.sin(a), y - 4.2 * Math.cos(a), 2.6, 4.2, a, 0, Math.PI * 2)
        context.fill()
      }
      context.fillStyle = '#c99a3e'
      context.beginPath()
      context.arc(x, y, 1.8, 0, Math.PI * 2)
      context.fill()
    }
  }
}

async function pressedImage(plant: BunchPlant) {
  const { pressedThumb } = await import('../components/plantThumbs')
  const url = await pressedThumb(plant)
  if (!url) return null
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

// The frame's pressings on a transparent sheet the size of its window: each plant's own flowering model seen from above,
// toned as a dried flower is, or the meadow's wildflowers.
async function paint(canvas: HTMLCanvasElement, frame: PressedFrame) {
  const images = await Promise.all(frame.flowers.map(({ plant }) => (plant ? pressedImage(plant) : null)))
  const context = canvas.getContext('2d')
  if (!context) return
  context.filter = 'sepia(0.3) saturate(0.75)'
  layoutOf(frame.flowers.length).forEach(({ x, y, size, turn }, k) => {
    const side = size * PIXELS
    context.save()
    context.translate((WIDE / 2 + x) * PIXELS, (HIGH / 2 - y) * PIXELS)
    context.rotate(turn)
    const image = images[k]
    if (image) context.drawImage(image, -side / 2, -side / 2, side, side)
    else if (!frame.flowers[k].plant) {
      context.translate(-side / 2, -side / 2)
      context.scale(side / 100, side / 100)
      wildflowers(context)
    }
    context.restore()
  })
}

// The pressings in every pressed-flower frame hung in a room, each on a pane laid over its mount's window. The pane's
// geometry, its pictures and their materials are its own.
export class FramePictures {
  readonly group = new THREE.Group()
  private readonly pane = new THREE.PlaneGeometry(WIDE, HIGH)
  private pictures: THREE.MeshStandardMaterial[] = []
  private drawn = ''

  constructor(private readonly plan: InteriorPlan) {}

  // Rebuilds only when the frames hung, or what is in them, have changed.
  set(placed: Placed[], frames: PressedFrame[]) {
    const hung = placed.flatMap(({ id, piece, at }) => {
      const frame = frames.find(({ furniture_id }) => furniture_id === id)
      return piece.key === FRAME_KEY && frame ? [{ frame, piece, at }] : []
    })
    const drawn = JSON.stringify(hung.map(({ frame, at }) => [frame.id, frame.flowers.map(({ id }) => id), at]))
    if (drawn === this.drawn) return
    this.drawn = drawn
    this.clear()
    for (const { frame, piece, at } of hung) {
      const canvas = document.createElement('canvas')
      canvas.width = WIDE * PIXELS
      canvas.height = HIGH * PIXELS
      const map = new THREE.CanvasTexture(canvas)
      map.colorSpace = THREE.SRGBColorSpace
      map.anisotropy = 4
      const material = new THREE.MeshStandardMaterial({ map, alphaTest: 0.2, roughness: 0.95 })
      this.pictures.push(material)
      const picture = new THREE.Mesh(this.pane, material)
      picture.name = 'pressings'
      picture.receiveShadow = true
      const { x, z, yaw } = poseOf(this.plan, piece, at)
      picture.position.set(0, MIDDLE, FACE)
      const holder = new THREE.Group()
      holder.position.set(x, 0, z)
      holder.rotation.y = yaw
      holder.add(picture)
      this.group.add(holder)
      void paint(canvas, frame).then(
        () => {
          map.needsUpdate = true
        },
        (error) => console.warn(`[framePictures] Could not draw frame ${frame.id}`, error),
      )
    }
    console.info(`[framePictures] ${this.plan.key}: ${hung.length} frames of pressings drawn`)
  }

  private clear() {
    for (const material of this.pictures) {
      material.map?.dispose()
      material.dispose()
    }
    this.pictures = []
    this.group.clear()
  }

  dispose() {
    this.clear()
    this.pane.dispose()
    this.group.removeFromParent()
  }
}
