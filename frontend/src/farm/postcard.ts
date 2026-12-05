import type { Season } from '../world/season'

// The photo is a fixed 3:2. The card round it has a thin cream border and a slightly deeper foot for the caption.
export const POSTCARD = { width: 1440, height: 960, border: 30, foot: 78 }
const CREAM = '#fffbf3'
const INK = '#6b5a4e'
const FONT = '600 30px "Fraunces Variable"'

export const seasonName = (season: Season) => `${season[0].toUpperCase()}${season.slice(1)}`
export const postcardTitle = (season: Season, year: number) => `${seasonName(season)} ${year}`

const encode = (card: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => card.toBlob(resolve, type, quality))

// Browsers that cannot write WebP hand back a PNG instead, far too large to keep, so those cards are JPEG.
export async function composePostcard(shot: HTMLCanvasElement, title: string): Promise<Blob> {
  const { width, height, border, foot } = POSTCARD
  const card = document.createElement('canvas')
  card.width = width + border * 2
  card.height = height + border + foot
  const context = card.getContext('2d')
  if (!context) throw new Error('This browser cannot make a postcard.')
  context.fillStyle = CREAM
  context.fillRect(0, 0, card.width, card.height)
  context.drawImage(shot, border, border, width, height)
  context.strokeStyle = 'rgb(74 52 37 / 0.14)'
  context.lineWidth = 2
  context.strokeRect(border - 1, border - 1, width + 2, height + 2)
  await document.fonts.load(FONT)
  context.font = FONT
  context.fillStyle = INK
  context.textBaseline = 'middle'
  context.fillText(title, border + 4, border + height + foot / 2 + 2)
  const webp = await encode(card, 'image/webp', 0.86)
  const blob = webp?.type === 'image/webp' ? webp : await encode(card, 'image/jpeg', 0.88)
  if (!blob) throw new Error('The postcard could not be saved.')
  return blob
}
