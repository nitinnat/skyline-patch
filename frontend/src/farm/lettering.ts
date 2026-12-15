import * as THREE from 'three'
import { hash, rng } from '../world/plants/kit'
import type { Sign } from './farmModels'

const FACE = '"Fraunces Variable", Georgia, serif'
const WEIGHT = 600
const WIDE = 1024

const fontOf = (size: number) => `${WEIGHT} ${size}px ${FACE}`

type Measure = Pick<CanvasRenderingContext2D, 'font'> & { measureText: (text: string) => { width: number } }

// Settles once the game's display face has its Latin letters, so the first signs are not painted in a stand-in face.
export const loadLettering = () => document.fonts.load(fontOf(64)).then(() => undefined)

// The largest size from `most` down to `least` at which every line fits `room`, or `least`.
function fit(context: Measure, lines: string[], room: number, most: number, least: number) {
  let size = Math.round(most)
  context.font = fontOf(size)
  while (size > least && lines.some((line) => context.measureText(line).width > room)) context.font = fontOf((size -= 2))
  return size
}

const graphemes = (text: string) => Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), ({ segment }) => segment)

// `text` cut short with an ellipsis where it would run past `room`, never inside a letter, accent or emoji.
function clipped(context: Measure, text: string, room: number) {
  if (context.measureText(text).width <= room) return text
  const marks = graphemes(text)
  const head = (n: number) => `${marks.slice(0, n).join('').trimEnd()}…`
  let n = marks.length - 1
  while (n > 1 && context.measureText(head(n)).width > room) n--
  return head(n)
}

// A name on one line when it fits large, else on two broken at the space that best balances them. When that still
// runs past `room` at the smallest size, the first line takes as many whole words as fit, or as many letters when its
// first word alone is too wide, and the rest goes on the second, which ends in an ellipsis if it is still too long.
export function layout(context: Measure, text: string, room: number, tall: number) {
  const one = fit(context, [text], room, tall * 0.62, tall * 0.4)
  const wide = (line: string) => context.measureText(line).width
  if (wide(text) <= room) return { lines: [text], size: one }
  const words = text.match(/\S+\s*/g) ?? [text]
  const split = (pieces: string[], cut: number) => [pieces.slice(0, cut).join('').trim(), pieces.slice(cut).join('').trim()]
  const cuts = words.slice(1).map((_, i) => split(words, i + 1))
  const balanced = cuts.reduce<string[]>((best, cut) => (Math.max(...cut.map(wide)) < Math.max(...best.map(wide)) ? cut : best), [text])
  const size = fit(context, balanced, room, tall * 0.4, tall * 0.3)
  if (balanced.every((line) => wide(line) <= room)) return { lines: balanced, size }
  const pieces = wide(words[0].trim()) <= room ? words : graphemes(text)
  let cut = 1
  while (wide(pieces.slice(0, cut + 1).join('').trim()) <= room) cut++
  const [first, rest] = split(pieces, cut)
  return { lines: [first, clipped(context, rest, room)], size }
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
    const texture = new THREE.CanvasTexture(canvas)
    if (context) {
      paint(context, text, canvas.width, canvas.height)
      // A name with letters from another of the face's subsets is painted again once those letters arrive.
      if (!document.fonts.check(fontOf(64), text))
        void document.fonts.load(fontOf(64), text).then(() => {
          paint(context, text, canvas.width, canvas.height)
          texture.needsUpdate = true
        })
    }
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
