import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { keys, useRecipeBook } from '../api/queries'
import type { LarderLine, RecipePage } from '../api/types'
import { play } from '../components/sound'
import { Button, ErrorText, Pill } from '../components/ui'
import { onDay } from '../garden/Journal'
import { MadeForReal } from './MadeForReal'

const madeOn = (on: string) => onDay(on, { month: 'short', day: 'numeric', year: 'numeric' })

function Page({ page, lines }: { page: RecipePage; lines: LarderLine[] }) {
  const client = useQueryClient()
  const make = useMutation({
    mutationFn: (plantKey: string) => api.makeBatch(page.key, plantKey),
    onSuccess: async () => {
      play('collected')
      await Promise.all([keys.larder, keys.recipeBook].map((queryKey) => client.invalidateQueries({ queryKey })))
    },
    onError: () => play('deny'),
  })
  const ready = lines.filter((line) => page.takes.includes(line.plant_key) && line.count >= page.amount)
  const real = page.made.filter((batch) => batch.made_real_on).length
  return (
    <li
      aria-label={page.name}
      className={`grid gap-2 rounded-card bg-cream p-3 shadow-chip ${real ? 'ring-2 ring-coin' : 'ring-1 ring-line'}`}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="grid min-w-0 gap-0.5 leading-tight">
          <span className="font-bold">{page.name}</span>
          <span className="text-xs font-bold text-pretty text-ink-soft">
            {page.produce}, {page.amount} to a {page.vessel}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <Pill className="capitalize">{page.kind}</Pill>
          {!!real && <Pill className="bg-coin-soft text-coin-deep ring-1 ring-coin">Made for real</Pill>}
        </span>
      </div>
      <p className="text-xs font-bold text-ink-soft">
        {page.first_made
          ? `First made ${madeOn(page.first_made)}, ${page.batches} ${page.batches === 1 ? 'batch' : 'batches'} in all`
          : 'Not made yet'}
      </p>
      {!!page.made.length && (
        <details className="group">
          <summary className="pressable flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-bold text-wood">
            <span className="transition-transform duration-150 group-open:rotate-90">›</span>
            Batches{real ? `, ${real} made for real` : ''}
          </summary>
          <MadeForReal batches={page.made} />
        </details>
      )}
      {ready.length ? (
        <div className="flex flex-wrap gap-2">
          {ready.map((line) => (
            <Button key={line.plant_key} size="sm" disabled={make.isPending} onClick={() => make.mutate(line.plant_key)}>
              Make from {line.name}
            </Button>
          ))}
        </div>
      ) : (
        <p className="text-xs text-ink-soft">Not enough in the larder yet.</p>
      )}
      {make.isError && <ErrorText error={make.error} />}
      <a href={page.source.url} target="_blank" rel="noreferrer" className="w-fit text-xs font-bold text-leaf-deep underline">
        {page.source.title}
      </a>
    </li>
  )
}

// The kitchen's methods, each made from the larder by the count its source gives for one batch, with the day it was
// first made. A card names the method and its produce and links the source; it is not a recipe.
export function RecipeBook({ lines }: { lines: LarderLine[] }) {
  const book = useRecipeBook()
  const pages = book.data?.methods ?? []
  return (
    <section aria-label="Recipe book" className="grid gap-2">
      <h3 className="flex items-center gap-3 text-xs font-extrabold tracking-wide text-ink-soft uppercase after:h-px after:flex-1 after:bg-line">
        Recipe book
        {!!pages.length && (
          <span className="tabular normal-case">
            {pages.filter((page) => page.first_made).length} of {pages.length} made
          </span>
        )}
      </h3>
      {book.isError && <ErrorText error={book.error} />}
      <ul className="grid gap-2">
        {pages.map((page) => (
          <Page key={page.key} page={page} lines={lines} />
        ))}
      </ul>
    </section>
  )
}
