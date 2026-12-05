import { type Mark, MARK_LABELS } from '../labels'
import { Sprite } from '../sprites/Sprite'

export function Marker({ mark, scale, className }: { mark: Mark; scale: number; className?: string }) {
  return (
    <div role="img" aria-label={MARK_LABELS[mark]} className={className}>
      <Sprite name={`mark_${mark}`} scale={scale} />
    </div>
  )
}

// A marker is drawn in the top-right 8 by 8 pixels of its frame, so the icon shows only that corner.
export function MarkerIcon({ mark }: { mark: Mark }) {
  return (
    <div className="relative size-6 shrink-0 overflow-hidden">
      <Sprite name={`mark_${mark}`} scale={3} className="absolute top-0 right-0" />
    </div>
  )
}
