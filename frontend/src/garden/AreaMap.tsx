import type { Quest, QuestKind, TodayArea } from '../api/types'
import { AreaGrid, spriteScale } from '../components/AreaGrid'
import { PotSprite } from '../components/PotSprite'
import { plantNames, spot } from '../labels'
import { Sprite } from '../sprites/Sprite'
import { Marker } from './Marker'

const PREFERENCE: QuestKind[] = ['protect', 'water', 'bring_out', 'look_in']

const layer = 'absolute inset-0'

export function AreaMap({
  area,
  quests,
  onSelect,
}: {
  area: TodayArea
  quests: Quest[]
  onSelect: (potId: number) => void
}) {
  return (
    <AreaGrid
      width_ft={area.width_ft}
      depth_ft={area.depth_ft}
      renderCell={(x, y, cellSize) => {
        const pot = area.pots.find((candidate) => candidate.x === x && candidate.y === y)
        if (!pot) return null
        const scale = spriteScale(cellSize)
        const open = quests.filter((quest) => quest.pot_id === pot.id && quest.status === 'open')
        const mark =
          PREFERENCE.find((kind) => open.some((quest) => quest.kind === kind)) ?? (pot.rest_reason ? 'rest' : null)
        return (
          <button
            type="button"
            className="grid size-full place-items-center"
            aria-label={`${plantNames(pot.plants) || 'Empty pot'}, ${spot(x, y)}`}
            onClick={() => onSelect(pot.id)}
          >
            <div className="relative">
              <PotSprite size={pot.size} plant={pot.plants[0]} scale={scale} />
              {pot.sheltered && (
                <div role="img" aria-label="Sheltered" className={layer}>
                  <Sprite name="cover" scale={scale} />
                </div>
              )}
              {mark && <Marker mark={mark} scale={scale} className={layer} />}
            </div>
          </button>
        )
      }}
    />
  )
}
