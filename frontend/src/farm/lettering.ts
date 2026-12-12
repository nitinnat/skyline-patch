import * as THREE from 'three'
import { hash, rng } from '../world/plants/kit'
import type { Sign } from './farmModels'

const FACE = '"Fraunces Variable", Georgia, serif'
const WEIGHT = 600
const WIDE = 1024

// Settles once the game's display face is ready to paint signs with, so no sign is painted in a stand-in face.
export const loadLettering = () => document.fonts.load(`${WEIGHT} 64px ${FACE}`).then(() => undefined)

const fontOf = (size: number) => `${WEIGHT} ${size}px ${FACE}`

// The largest size from `most` down to `least` at which every line fits `room`, or `least`.
function fit(context: CanvasRenderingContext2D, lines: string[], room: number, most: number, least: number) {
  let size = Math.round(most)
  context.font = fontOf(size)
  while (size > least && lines.some((line) => context.measureText(line).width > room)) context.font = fontOf((size -= 2))
  return size
}

// `text` cut short with an ellipsis where it would run past `room`.
function clipped(context: CanvasRenderingContext2D, text: string, room: number) {
  let line = text
  while (line.length > 1 && context.measureText(`${line}…`).width > room) line = line.slice(0, -1).trimEnd()
  return line === text ? text : `${line}…`
}

// A name on one line when it fits large, else on two broken at the space nearest its middle, and any line still too
// long at the smallest size ends in an ellipsis.
function layout(context: CanvasRenderingContext2D, text: string, room: number, tall: number) {
  const one = fit(context, [text], room, tall * 0.62, tall * 0.4)
  if (context.measureText(text).width <= room) return { lines: [text], size: one }
  const middle = text.length / 2
  const spaces = [...text].flatMap((char, i) => (char === ' ' ? [i] : []))
  const cut = spaces.length ? spaces.reduce((best, i) => (Math.abs(i - middle) < Math.abs(best - middle) ? i : best)) : Math.ceil(middle)
  const halves = [text.slice(0, cut).trim(), text.slice(cut).trim()]
  const size = fit(context, halves, room, tall * 0.4, tall * 0.3)
  return { lines: halves.map((line) => clipped(context, line, room)), size }
}

function paint(context: CanvasRenderingContext2D, text: string, width: number, height: number) {
  const random = rng(hash(`sign:${text}`))
  const wood = context.createLinearGradient(0, 0, 0, height)
  wood.addColorStop(0, '#d6a86f')
  wood.addColorStop(1, '#bd8b55')
  context.fillStyle = wood
  context.fillRect(0, 0, width, height)
  context.lineWidth = 2
  for (let k = 0; k < 28; k++) {
    const across = random() * height
    const wave = 3 + random() * 9
    const phase = random() * 6
    context.strokeStyle = `rgba(112, 66, 32, ${(0.07 + random() * 0.12).toFixed(3)})`
    context.beginPath()
    for (let x = 0; x <= width; x += 32) context.lineTo(x, across + wave * Math.sin(x / 150 + phase))
    context.stroke()
  }
  const { lines, size } = layout(context, text, width * 0.9, height)
  context.font = fontOf(size)
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  lines.forEach((line, i) => {
    const y = height * 0.53 + (i - (lines.length - 1) / 2) * size * 1.05
    context.fillStyle = 'rgba(255, 228, 184, 0.6)'
    context.fillText(line, width / 2 + size * 0.02, y + size * 0.035)
    context.fillStyle = '#3a2416'
    context.fillText(line, width / 2, y)
  })
}

// Names painted on warm wood: dark lettering in the game's display face, cut in with a lit lower edge, and the face
// lit from within as the evening glow rises, so it reads by day and by night.
export function signMaker(boards: THREE.MeshStandardMaterial[]): Sign {
  return (text, w, h) => {
    const canvas = document.createElement('canvas')
    canvas.width = WIDE
    canvas.height = Math.round((WIDE * h) / w)
    const context = canvas.getContext('2d')
    if (context) paint(context, text, canvas.width, canvas.height)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 4
    const board = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.9,
      emissive: 0xffffff,
      emissiveMap: texture,
      emissiveIntensity: 0.12,
    })
    boards.push(board)
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), board)
  }
}
