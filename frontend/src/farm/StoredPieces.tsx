import type { ReactNode } from 'react'

export interface Stored {
  id: number
  name: string
  thumb: ReactNode
}

// What is put away (in the shed, or in the cottage's cupboard), one tap from being brought back out in Arrange.
export function StoredPieces<T extends Stored>({ items, onPick }: { items: T[]; onPick: (item: T) => void }) {
  return (
    <ul aria-label="Stored pieces" className="-mx-1 flex snap-x gap-1.5 overflow-x-auto overscroll-x-contain px-1 pb-0.5">
      {items.map((item) => (
        <li key={item.id} className="shrink-0 snap-start">
          <button
            type="button"
            aria-label={`Bring out the ${item.name}`}
            onClick={() => onPick(item)}
            className={
              'pressable grid w-[4.75rem] justify-items-center gap-1 rounded-[0.9rem] bg-cream p-1.5 text-xs font-bold ' +
              'text-ink ring-1 ring-line [@media(hover:hover)]:hover:bg-white'
            }
          >
            {item.thumb}
            <span className="w-full truncate text-center">{item.name}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
