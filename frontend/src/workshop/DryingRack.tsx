import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client'
import { keys, useRack } from '../api/queries'
import type { DriedKind, DriedPiece, Drying } from '../api/types'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { dayWords } from '../garden/Journal'

const heading =
  'flex items-center gap-3 text-xs font-extrabold tracking-wide text-ink-soft uppercase after:h-px after:flex-1 after:bg-line'
const tile = 'grid size-14 shrink-0 place-items-center rounded-[0.6rem] bg-[#e7dcc4] ring-1 ring-line'
const NEEDS: Record<DriedKind, number> = { wreath: 3, bunch: 1 }

// "2026-autumn" as "Autumn 2026".
export const seasonWords = (key: string) => {
  const [year, season] = key.split('-')
  return `${season[0].toUpperCase()}${season.slice(1)} ${year}`
}

// A bunch hung heads down from its twine, its stems fanned and its heads faded to the dried colour.
function HungBunch({ dry }: { dry: boolean }) {
  const heads = dry ? ['#9c86ad', '#c7a35c', '#b77b62'] : ['#8f7cc4', '#d9b84a', '#d0705e']
  return (
    <svg viewBox="0 0 56 56" className="size-10" aria-hidden>
      <path d="M28 4 V12" stroke="#a88a5c" strokeWidth="1.6" strokeLinecap="round" />
      {[-9, -3, 3, 9].map((dx) => (
        <path key={dx} d={`M28 12 Q${28 + dx * 0.4} 24 ${28 + dx} 34`} fill="none" stroke={dry ? '#8f8a5a' : '#6f8f4a'} strokeWidth="1.4" />
      ))}
      <rect x="24.5" y="11" width="7" height="4" rx="1.5" fill="#c9ad7a" />
      {[-10, -4, 2, 8, -7, 5].map((dx, k) => (
        <ellipse key={dx} cx={28 + dx} cy={36 + (k % 3) * 4 + (k > 3 ? 4 : 0)} rx="3.6" ry="5" fill={heads[k % heads.length]} />
      ))}
    </svg>
  )
}

function Wreath() {
  return (
    <svg viewBox="0 0 56 56" className="size-11" aria-hidden>
      <circle cx="28" cy="27" r="16" fill="none" stroke="#8a6a45" strokeWidth="6" />
      {Array.from({ length: 12 }, (_, k) => {
        const a = (k / 12) * Math.PI * 2
        return (
          <circle key={a} cx={28 + Math.cos(a) * 16} cy={27 + Math.sin(a) * 16} r="3.3" fill={['#9c86ad', '#c7a35c', '#b77b62', '#e8e0cc'][k % 4]} />
        )
      })}
      <path d="M24 45 L20 53 M32 45 L36 53" stroke="#c9b48c" strokeWidth="2" strokeLinecap="round" />
      <circle cx="28" cy="44" r="3" fill="#d8c8a4" />
    </svg>
  )
}

function OnRack({ drying, chosen, onChoose }: { drying: Drying; chosen: boolean; onChoose: () => void }) {
  const line = (
    <>
      <span className={tile}>
        <HungBunch dry={drying.ready} />
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5 leading-tight">
        <span className="line-clamp-2 font-bold">{drying.bunch.name}</span>
        <span className="text-xs font-bold text-ink-soft">Hung {dayWords(drying.hung_on)}</span>
      </span>
      <span className="shrink-0 text-sm font-extrabold text-ink-soft">
        {drying.ready ? (chosen ? 'Chosen' : 'Dry') : `Dry in ${drying.days_left} ${drying.days_left === 1 ? 'day' : 'days'}`}
      </span>
    </>
  )
  const row = 'flex min-h-[4.5rem] w-full items-center gap-3 rounded-card p-2 pr-3 text-left shadow-chip ring-1'
  return (
    <li>
      {drying.ready ? (
        <button
          type="button"
          aria-pressed={chosen}
          onClick={onChoose}
          className={`pressable ${row} ${chosen ? 'bg-leaf-soft ring-2 ring-leaf' : 'bg-cream ring-line'}`}
        >
          {line}
        </button>
      ) : (
        <div className={`${row} bg-cream ring-line`}>{line}</div>
      )}
    </li>
  )
}

function Made({ piece, onDoor }: { piece: DriedPiece; onDoor: boolean }) {
  return (
    <li className="flex min-h-[4.5rem] items-center gap-3 rounded-card bg-cream p-2 pr-3 shadow-chip ring-1 ring-line">
      <span className={tile}>{piece.kind === 'wreath' ? <Wreath /> : <HungBunch dry />}</span>
      <span className="grid min-w-0 flex-1 gap-0.5 leading-tight">
        <span className="font-bold">
          {piece.kind === 'wreath' ? `${seasonWords(piece.season)} wreath` : 'Hanging bunch'}
        </span>
        <span className="line-clamp-2 text-xs font-bold text-ink-soft">{piece.flowers.join(', ')}</span>
      </span>
      {onDoor && <span className="shrink-0 text-sm font-extrabold text-leaf">On the door</span>}
    </li>
  )
}

// The drying rack beside the press: bunches that dry well hang here heads down until they are dry, and dry ones are
// chosen and made into the season's wreath for the cottage door or tied as a hanging bunch for the shed. Nothing on
// the rack spoils; it hangs until he wants it.
export function DryingRack() {
  const client = useQueryClient()
  const rack = useRack()
  const [chosen, setChosen] = useState<number[]>([])
  const make = useMutation({
    mutationFn: (kind: DriedKind) => api.makeDried(kind, chosen),
    onSuccess: () => {
      play('drop')
      setChosen([])
      return Promise.all([client.invalidateQueries({ queryKey: keys.workshop }), client.invalidateQueries({ queryKey: keys.farm })])
    },
    onError: () => play('deny'),
  })
  if (!rack.data) return rack.isError ? <ErrorText error={rack.error} /> : null
  const { dryings, pieces, wreath, season, dry_days, source } = rack.data
  const choose = (id: number) =>
    setChosen((now) => (now.includes(id) ? now.filter((other) => other !== id) : [...now, id].slice(-NEEDS.wreath)))
  const dry = dryings.filter(({ ready }) => ready).length
  return (
    <>
      {make.isError && <ErrorText error={make.error} />}
      {!!dryings.length && (
        <section aria-label="On the drying rack" className="grid gap-2">
          <h3 className={heading}>On the drying rack</h3>
          <ul className="grid gap-2">
            {dryings.map((drying) => (
              <OnRack key={drying.id} drying={drying} chosen={chosen.includes(drying.id)} onChoose={() => choose(drying.id)} />
            ))}
          </ul>
          {!!dry && (
            <div className="grid gap-2 rounded-card bg-paper p-3 ring-1 ring-line">
              <p className="text-sm text-pretty text-ink-soft">
                {wreath
                  ? `The ${seasonWords(season)} wreath is on the cottage door. Tie a dry bunch to hang in the shed.`
                  : 'Choose three dry bunches for this season’s door wreath, or one to tie as a hanging bunch.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  look="primary"
                  size="sm"
                  disabled={!!wreath || chosen.length !== NEEDS.wreath || make.isPending}
                  onClick={() => make.mutate('wreath')}
                >
                  Make the door wreath
                </Button>
                <Button size="sm" disabled={chosen.length !== NEEDS.bunch || make.isPending} onClick={() => make.mutate('bunch')}>
                  Tie a hanging bunch
                </Button>
              </div>
            </div>
          )}
        </section>
      )}
      {!!pieces.length && (
        <section aria-label="Made" className="grid gap-2">
          <h3 className={heading}>Made</h3>
          <ul className="grid gap-2">
            {[...pieces].reverse().map((piece) => (
              <Made key={piece.id} piece={piece} onDoor={piece.id === wreath?.id} />
            ))}
          </ul>
        </section>
      )}
      <p className="text-xs text-pretty text-ink-soft">
        Hung heads down, everlastings dry in two to three weeks; the rack takes {dry_days} days.{' '}
        <a className="font-bold underline" href={source} target="_blank" rel="noreferrer">
          MU Extension
        </a>
      </p>
    </>
  )
}
