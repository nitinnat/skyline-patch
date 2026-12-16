import { Tabs } from '@base-ui/react/tabs'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { ClaimOut, FarmOut, Progress, Sighting } from '../api/types'
import { useEased } from '../components/CoinCounter'
import { GuideIcon } from '../components/icons'
import { type Cover, Sheet, SheetIcon } from '../components/Sheet'
import { play } from '../components/sound'
import { useWide } from '../components/ui'
import { keysOf } from '../labels'
import type { Season } from '../world/season'
import { Collection } from './Collection'
import { FieldGuidePage } from './FieldGuide'
import { LevelPage, levelRing, progressValue, Ring, toGo } from './Level'
import { PostcardAlbum } from './Postcards'
import { ProjectsPage } from './Projects'

// The record-keeping tabs load on first open, which keeps them out of the farm's own first download.
const AlmanacPage = lazy(() => import('./Almanac').then(({ AlmanacPage }) => ({ default: AlmanacPage })))
const CalendarPage = lazy(() => import('../calendar/CalendarPage').then(({ CalendarPage }) => ({ default: CalendarPage })))
const HarvestsPage = lazy(() => import('./Harvests').then(({ HarvestsPage }) => ({ default: HarvestsPage })))
const PhotosPage = lazy(() => import('./Photos').then(({ PhotosPage }) => ({ default: PhotosPage })))
const YearBookPage = lazy(() => import('./YearBook').then(({ YearBookPage }) => ({ default: YearBookPage })))

const FILL_MS = 900

export const ALBUM_TABS = {
  projects: 'Projects',
  level: 'Level',
  guide: 'Field guide',
  postcards: 'Postcards',
  collection: 'Collection',
  harvests: 'Harvests',
  almanac: 'Almanac',
  calendar: 'Calendar',
  photos: 'Photos',
  book: 'Year book',
}
export type AlbumTab = keyof typeof ALBUM_TABS
// Ten tabs are wider than the sheet, so the row scrolls sideways and keeps the shown tab in view; on a phone the
// longest names are cut as well.
const SHORT_TABS: Partial<Record<AlbumTab, string>> = { guide: 'Guide', postcards: 'Cards', book: 'Book' }

// The one way into everything collected: the level ring rides around the book, the level sits on its corner, and a
// dot on the other says a project is ready to claim.
export function AlbumButton({
  progress,
  celebrating = false,
  ready = false,
  onOpen,
}: {
  progress: Progress
  celebrating?: boolean
  ready?: boolean
  onOpen: () => void
}) {
  const { level, fraction } = levelRing(useEased(progressValue(progress), FILL_MS))
  const [first] = useState(level)
  return (
    <button
      type="button"
      data-level
      aria-label={`Album: level ${progress.level}, ${toGo(progress)} experience to level ${progress.level + 1}${ready ? ', a project is ready to claim' : ''}`}
      className="glass pressable relative grid size-11 shrink-0 place-items-center rounded-full text-ink"
      onClick={onOpen}
    >
      {celebrating && (
        <span
          aria-hidden
          data-pulse
          className="absolute inset-0 animate-[ring-pulse_1400ms_var(--ease-out)_3] rounded-full ring-3 ring-coin motion-reduce:hidden"
        />
      )}
      <Ring fraction={fraction} size={44} stroke={3.5} />
      {ready && (
        <span
          aria-hidden
          data-ready
          className="absolute -top-0.5 -left-0.5 size-3 animate-pop rounded-full bg-coin ring-2 ring-cream motion-reduce:animate-none"
        />
      )}
      <GuideIcon size={20} />
      <span
        key={level}
        aria-hidden
        className={
          'tabular absolute -right-1 -bottom-1 grid h-5 min-w-5 place-items-center rounded-full bg-leaf px-1 ' +
          'font-display text-[0.75rem] leading-none font-bold text-cream ring-2 ring-cream ' +
          (level > first ? 'animate-pop motion-reduce:animate-none' : '')
        }
      >
        {level}
      </span>
    </button>
  )
}

const tab =
  'pressable relative z-10 flex min-h-11 flex-1 items-center justify-center rounded-[0.8rem] px-2 text-xs ' +
  'font-extrabold whitespace-nowrap text-ink-soft transition-colors duration-200 ease-out data-active:text-ink ' +
  'lg:text-[0.8125rem]'

export function AlbumSheet({
  open,
  year,
  farm,
  sightings,
  latitude,
  longitude,
  timezone,
  season,
  postcards,
  onItem,
  onClaimed,
  onClose,
  onCover,
}: {
  open: AlbumTab
  year?: number
  farm: FarmOut
  sightings: Sighting[]
  latitude: number
  longitude: number
  timezone: string
  season: Season
  postcards: { canSnap: boolean; snapping: boolean; onSnap: () => void }
  onItem: (key: string) => void
  onClaimed: (paid: ClaimOut, from: HTMLElement) => void
  onClose: () => void
  onCover?: (cover: Cover) => void
}) {
  const [shown, setShown] = useState(open)
  const wide = useWide()
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = list.current
    const tab = row?.querySelector<HTMLElement>(`[data-tab="${shown}"]`)
    if (row && tab) row.scrollLeft = tab.offsetLeft + tab.offsetWidth / 2 - row.clientWidth / 2
  }, [shown])
  return (
    <Tabs.Root
      value={shown}
      onValueChange={(next) => {
        play('toggle')
        setShown(next)
      }}
    >
      <Sheet
        title="Album"
        media={
          <SheetIcon>
            <GuideIcon size={26} />
          </SheetIcon>
        }
        bar={
          <Tabs.List
            ref={list}
            className={
              'relative flex overflow-x-auto overscroll-x-contain scroll-smooth rounded-[1rem] bg-ink/[0.06] p-1 ' +
              '[scrollbar-width:none] motion-reduce:scroll-auto'
            }
            data-base-ui-swipe-ignore="x"
          >
            <Tabs.Indicator
              className={
                'absolute top-1 bottom-1 left-0 w-(--active-tab-width) translate-x-(--active-tab-left) rounded-[0.8rem] ' +
                'bg-cream shadow-chip ring-1 ring-line transition-[translate,width] duration-300 ease-(--ease-out) ' +
                'motion-reduce:transition-none'
              }
            />
            {keysOf(ALBUM_TABS).map((key) => (
              <Tabs.Tab key={key} value={key} data-tab={key} aria-label={ALBUM_TABS[key]} className={tab}>
                {(!wide && SHORT_TABS[key]) || ALBUM_TABS[key]}
              </Tabs.Tab>
            ))}
          </Tabs.List>
        }
        full
        onClose={onClose}
        onCover={onCover}
      >
        <Suspense>
          <Tabs.Panel value="projects" className="grid gap-4">
            <ProjectsPage onClaimed={onClaimed} />
          </Tabs.Panel>
          <Tabs.Panel value="level" className="grid gap-4">
            <LevelPage progress={farm} catalogue={farm.catalogue} pieces={farm.pieces} onItem={onItem} />
          </Tabs.Panel>
          <Tabs.Panel value="guide" className="grid gap-4">
            <FieldGuidePage sightings={sightings} timezone={timezone} farm={farm} />
          </Tabs.Panel>
          <Tabs.Panel value="postcards" className="grid gap-4">
            <PostcardAlbum {...postcards} />
          </Tabs.Panel>
          <Tabs.Panel value="collection">
            <Collection farm={farm} now={season} />
          </Tabs.Panel>
          <Tabs.Panel value="harvests" className="grid gap-4">
            <HarvestsPage />
          </Tabs.Panel>
          <Tabs.Panel value="almanac" className="grid gap-4">
            <AlmanacPage />
          </Tabs.Panel>
          <Tabs.Panel value="calendar" className="grid gap-4">
            <CalendarPage latitude={latitude} longitude={longitude} timezone={timezone} sightings={sightings} />
          </Tabs.Panel>
          <Tabs.Panel value="photos" className="grid gap-4">
            <PhotosPage />
          </Tabs.Panel>
          <Tabs.Panel value="book" className="grid gap-4">
            <YearBookPage year={year} />
          </Tabs.Panel>
        </Suspense>
      </Sheet>
    </Tabs.Root>
  )
}
