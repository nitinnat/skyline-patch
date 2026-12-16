import { useLarder } from '../api/queries'
import type { Category, HoneyLine, LarderLine } from '../api/types'
import { EggIcon, FruitIcon } from '../components/icons'
import { PlantThumb } from '../components/PlantThumb'
import { type Cover, Sheet, SheetIcon } from '../components/Sheet'
import { ErrorText } from '../components/ui'
import { HoneySwatch, VarietyNote } from '../farm/honey'
import { onDay } from '../garden/Journal'
import { RecipeBook } from './RecipeBook'

export const SHELF_NAMES: Record<Category | 'farm', string> = {
  fruiting: 'Fruit',
  leafy_herb: 'Leaves, herbs and roots',
  generic: 'Roots and more',
  shrub: 'From the shrubs',
  flowering: 'Flowers',
  succulent: 'Succulents',
  farm: 'From the farm',
}

const since = (on: string) => onDay(on, { month: 'short', day: 'numeric', year: 'numeric' })

function Line({ line }: { line: LarderLine }) {
  return (
    <li className="flex min-h-[4.5rem] items-center gap-3 rounded-card bg-cream p-2 pr-3.5 shadow-chip ring-1 ring-line">
      {line.plant ? (
        <PlantThumb plants={[line.plant]} className="size-14" />
      ) : (
        <span className="grid size-14 shrink-0 place-items-center rounded-card bg-[#f6ecd8] text-wood ring-1 ring-line">
          <EggIcon size={28} />
        </span>
      )}
      <span className="grid min-w-0 flex-1 gap-0.5 leading-tight">
        <span className="line-clamp-2 font-bold">{line.name}</span>
        <span className="text-xs font-bold text-ink-soft">Since {since(line.first_picked)}</span>
      </span>
      <span className="grid shrink-0 justify-items-end gap-0.5">
        <span className="tabular font-display text-xl leading-none font-semibold">{line.count}</span>
        <span className="text-[0.6875rem] leading-none font-extrabold tracking-wide text-ink-soft uppercase">{line.unit}</span>
      </span>
    </li>
  )
}

function Honey({ line }: { line: HoneyLine }) {
  return (
    <li className="flex items-start gap-3 rounded-card bg-cream p-2 pr-3.5 shadow-chip ring-1 ring-line">
      <span className="grid size-14 shrink-0 place-items-center rounded-[0.9rem] bg-coin-soft ring-1 ring-line">
        <HoneySwatch variety={line.variety.key} size="size-8" />
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5 leading-tight">
        <span className="font-bold">{line.variety.name}</span>
        <span className="text-xs font-bold text-ink-soft">The farm's · since {since(line.first_collected)}</span>
        <span className="text-xs text-pretty text-ink-soft">
          <VarietyNote variety={line.variety} />
        </span>
      </span>
      <span className="grid shrink-0 justify-items-end gap-0.5 pt-1">
        <span className="tabular font-display text-xl leading-none font-semibold">{line.count}</span>
        <span className="text-[0.6875rem] leading-none font-extrabold tracking-wide text-ink-soft uppercase">
          {line.count === 1 ? 'jar' : 'jars'}
        </span>
      </span>
    </li>
  )
}

// The cottage larder: everything picked in the real garden, counted by plant and kept for good. A cut or a whole plant
// with no number counts as one.
export function LarderSheet({ onClose, onCover }: { onClose: () => void; onCover?: (cover: Cover) => void }) {
  const larder = useLarder()
  const shelves = larder.data?.shelves ?? []
  const honey = larder.data?.honey ?? []
  return (
    <Sheet
      title="Larder"
      media={
        <SheetIcon>
          <FruitIcon size={26} />
        </SheetIcon>
      }
      subtitle={<span className="text-sm font-bold text-ink-soft">What the garden gave, by the count</span>}
      snap
      onClose={onClose}
      onCover={onCover}
    >
      {larder.isError && <ErrorText error={larder.error} />}
      {larder.isSuccess && !shelves.length && !honey.length && (
        <div className="grid justify-items-center gap-2 rounded-card border-2 border-dashed border-line px-6 py-8 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-cream text-wood ring-1 ring-line">
            <FruitIcon size={24} />
          </span>
          <p className="font-display text-lg font-semibold">Picks from the garden land here</p>
          <p className="text-sm text-pretty text-ink-soft">
            Log a pick or a harvest on any plant and it is counted on these shelves, and kept.
          </p>
        </div>
      )}
      {shelves.map(({ category, lines }) => (
        <section key={category} aria-label={SHELF_NAMES[category]} className="grid gap-2">
          <h3 className="flex items-center gap-3 text-xs font-extrabold tracking-wide text-ink-soft uppercase after:h-px after:flex-1 after:bg-line">
            {SHELF_NAMES[category]}
          </h3>
          <ul className="grid gap-2">
            {lines.map((line) => (
              <Line key={line.plant_key} line={line} />
            ))}
          </ul>
        </section>
      ))}
      {!!honey.length && (
        <section aria-label="From the farm's hive" className="grid gap-2">
          <h3 className="flex items-center gap-3 text-xs font-extrabold tracking-wide text-ink-soft uppercase after:h-px after:flex-1 after:bg-line">
            From the farm's hive
          </h3>
          <ul className="grid gap-2">
            {honey.map((line) => (
              <Honey key={line.variety.key} line={line} />
            ))}
          </ul>
        </section>
      )}
      {!!shelves.length && (
        <p className="text-xs text-pretty text-ink-soft">A cut or a whole plant counts as one bunch, head or root.</p>
      )}
      {larder.isSuccess && <RecipeBook lines={shelves.flatMap((shelf) => shelf.lines)} />}
    </Sheet>
  )
}
