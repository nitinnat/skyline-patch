// Graphite on warm paper.
const LEAD = [64, 60, 56]
const PAPER = [247, 241, 228]

// A rendered plate redrawn as a pencil sketch, in place: each pixel's lightness over white paper, its edges drawn in
// as lines, the darker tones hatched on the diagonal, all in graphite on a paper tint.
export function pencil(pixels: Uint8ClampedArray, width: number, height: number) {
  const light = new Float32Array(width * height)
  for (let i = 0; i < light.length; i++) {
    const a = pixels[i * 4 + 3] / 255
    const l = (0.299 * pixels[i * 4] + 0.587 * pixels[i * 4 + 1] + 0.114 * pixels[i * 4 + 2]) / 255
    light[i] = 1 - a + a * l
  }
  const at = (x: number, y: number) => light[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))]
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1)
      const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1)
      const shade = 1 - at(x, y)
      const hatch = (x + y) % 4 === 0 ? shade * 0.55 : 0
      const lead = Math.min(1, Math.hypot(gx, gy) * 1.6 + shade * 0.35 + hatch)
      const i = (y * width + x) * 4
      for (let c = 0; c < 3; c++) pixels[i + c] = PAPER[c] + (LEAD[c] - PAPER[c]) * lead
      pixels[i + 3] = 255
    }
  return pixels
}
