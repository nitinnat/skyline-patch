import atlas from './atlas.json'

const frames: Record<string, { frame: { x: number; y: number; w: number; h: number } } | undefined> = atlas.frames
const sheet = atlas.meta.size

export function Sprite({ name, scale = 1, className }: { name: string; scale?: number; className?: string }) {
  const entry = frames[name]
  if (!entry) throw new Error(`Unknown sprite frame "${name}"`)
  const { x, y, w, h } = entry.frame
  return (
    <div
      aria-hidden
      className={className}
      style={{
        width: w * scale,
        height: h * scale,
        backgroundImage: 'url(/assets/sprites.png)',
        backgroundPosition: `${-x * scale}px ${-y * scale}px`,
        backgroundSize: `${sheet.w * scale}px ${sheet.h * scale}px`,
        imageRendering: 'pixelated',
      }}
    />
  )
}
