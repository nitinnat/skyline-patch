import { useQuery } from '@tanstack/react-query'
import { type Ref, useState } from 'react'
import { api } from '../api/client'
import type { ColdCrop, Crop } from '../api/types'
import { ShelterIcon } from '../components/icons'
import { arrowKeys, controlClass, tabStop } from '../components/ui'
import { CropMark } from './CropMark'
import { findCrops, spacingLabel } from './squares'

// The crops most square-foot beds start with, offered before any search.
const FAVOURITES = ['tomato', 'lettuce', 'radish', 'carrot', 'basil', 'spinach', 'capsicum', 'french-beans', 'garden-pea', 'cucumber', 'zucchini', 'onion']
const SHOWN = 12

export const cropsKey = ['bed-crops']

export const useCrops = () => useQuery({ queryKey: cropsKey, queryFn: api.bedCrops, staleTime: Infinity })

export function CropPicker({
  crop,
  cold = new Map(),
  search,
  onCrop,
}: {
  crop: Crop | undefined
  cold?: Map<string, ColdCrop>
  search: Ref<HTMLInputElement>
  onCrop: (crop: Crop) => void
}) {
  const crops = useCrops()
  const [coldWhenOpened] = useState(cold)
  const [query, setQuery] = useState('')
  const all = crops.data ?? []
  const favourites = FAVOURITES.flatMap((key) => all.filter((one) => one.key === key))
  // The favourites are ordered by the outlook as it stood when the form opened, so an outlook that lands later never
  // moves a tile under the finger.
  const offered = query.trim()
    ? findCrops(all, query).slice(0, SHOWN)
    : [...favourites.filter(({ key }) => !coldWhenOpened.has(key)), ...favourites.filter(({ key }) => coldWhenOpened.has(key))]
  const chosen = offered.findIndex((one) => one.key === crop?.key)
  return (
    <>
      <input
        ref={search}
        type="search"
        aria-label="Find a vegetable"
        className={controlClass}
        value={query}
        placeholder="Find a vegetable: okra, methi..."
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !query) return
          event.preventDefault()
          event.stopPropagation()
          setQuery('')
        }}
      />
      <div
        role="radiogroup"
        aria-label="Vegetable"
        className="grid min-h-[12.125rem] grid-cols-3 content-start gap-1.5"
        onKeyDown={arrowKeys('radio')}
      >
        {offered.map((one, at) => (
          <button
            key={one.key}
            type="button"
            role="radio"
            aria-checked={crop?.key === one.key}
            tabIndex={tabStop(chosen, at)}
            aria-label={`${one.name}, ${spacingLabel(one)}${cold.has(one.key) ? ', the coming nights may be too cold' : ''}`}
            className={
              'pressable flex min-h-11 items-center gap-1.5 rounded-[0.7rem] px-1.5 text-left ring-1 ' +
              (crop?.key === one.key ? 'bg-leaf/12 ring-2 ring-leaf' : 'bg-paper ring-line')
            }
            onClick={() => onCrop(one)}
          >
            <span className="relative size-8 shrink-0 overflow-hidden rounded-[0.4rem] bg-[#7a5638]">
              <CropMark crop={one} className="absolute inset-0 size-full scale-[1.3]" />
              {cold.has(one.key) && (
                <span data-cold className="absolute top-0.5 right-0.5 grid size-3.5 place-items-center rounded-full bg-shield-soft text-shield">
                  <ShelterIcon size={10} />
                </span>
              )}
            </span>
            <span className="line-clamp-2 min-w-0 text-[0.8125rem] leading-tight font-bold hyphens-auto wrap-anywhere">{one.name}</span>
          </button>
        ))}
        {crops.isSuccess && !offered.length && <p className="col-span-3 py-2 text-sm text-ink-soft">No bed vegetable by that name.</p>}
      </div>
    </>
  )
}
