import type { Category, PotSize, Stage } from '../api/types'
import { Sprite } from '../sprites/Sprite'

export function PotSprite({
  size,
  plant,
  scale,
}: {
  size: PotSize
  plant?: { category: Category; stage: Stage }
  scale: number
}) {
  return (
    <div className="grid w-fit">
      <Sprite name={`pot_${size.toLowerCase()}`} scale={scale} className="col-start-1 row-start-1" />
      {plant && (
        <Sprite name={`plant_${plant.category}_${plant.stage}`} scale={scale} className="col-start-1 row-start-1" />
      )}
    </div>
  )
}
