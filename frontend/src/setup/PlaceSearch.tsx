import { useMutation, useQuery } from '@tanstack/react-query'
import { type ReactNode, useEffect, useState } from 'react'
import { api } from '../api/client'
import type { Place } from '../api/types'
import { CloseIcon, FindIcon, PinIcon, SearchIcon } from '../components/icons'
import { Button, ErrorText, Field, IconButton } from '../components/ui'
import { PlaceMap } from './PlaceMap'

export const YOUR_LOCATION = 'Your location'

export const placeName = ({ name, region, country }: Place) =>
  name === YOUR_LOCATION ? null : [name, region ?? country].filter(Boolean).join(', ')

export const placeLabel = ({ name, region, country }: Place) => [name, region, country].filter(Boolean).join(', ')

const degrees = (value: number, positive: string, negative: string) =>
  `${Math.abs(value).toFixed(2)}° ${value < 0 ? negative : positive}`

export const coordinates = (latitude: number, longitude: number) =>
  `${degrees(latitude, 'N', 'S')}, ${degrees(longitude, 'E', 'W')}`

export function useSettled(value: string, ms: number) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}

const round = (value: number) => Math.round(value * 100) / 100

type Failure = 'denied' | 'missing' | 'slow' | 'unsupported' | 'lookup'

class LocateError extends Error {
  constructor(readonly failure: Failure) {
    super(failure)
  }
}

const FAILURES: Record<Failure, { title: string; body: string; retry: boolean }> = {
  denied: {
    title: 'Location is blocked for this site',
    body: "Allow it in your browser's site settings, or search for your town below.",
    retry: false,
  },
  missing: { title: 'Your location could not be found', body: 'Search for your town below instead.', retry: true },
  slow: { title: 'Finding you took too long', body: 'Try again, or search for your town below.', retry: true },
  unsupported: {
    title: 'This browser cannot share a location',
    body: 'Search for your town below instead.',
    retry: false,
  },
  lookup: { title: 'Your town could not be looked up', body: 'Try again, or search for your town below.', retry: true },
}

const GEO_FAILURES: Record<number, Failure> = { 1: 'denied', 2: 'missing', 3: 'slow' }

function locate() {
  return new Promise<{ latitude: number; longitude: number }>((resolve, reject) => {
    if (!navigator.geolocation) return reject(new LocateError('unsupported'))
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: round(coords.latitude), longitude: round(coords.longitude) }),
      (error) => reject(new LocateError(GEO_FAILURES[error.code] ?? 'missing')),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 },
    )
  })
}

async function findPlace(): Promise<Place> {
  const at = await locate()
  const [{ timezone }, town] = await Promise.all([
    api.timezoneAt(at.latitude, at.longitude),
    api.townAt(at.latitude, at.longitude),
  ]).catch(() => {
    throw new LocateError('lookup')
  })
  return { name: YOUR_LOCATION, region: null, country: null, ...town, ...at, timezone }
}

function Card({ tone = 'plain', children, ...props }: { tone?: 'plain' | 'warn'; children: ReactNode; role?: string }) {
  return (
    <div
      {...props}
      className={
        'flex animate-[card-in_240ms_var(--ease-out)_both] items-center gap-3 rounded-card p-2.5 ring-1 ' +
        'motion-reduce:animate-[fade-in_200ms_ease_both] ' +
        (tone === 'warn' ? 'bg-sun-soft ring-sun/30' : 'bg-cream shadow-chip ring-line')
      }
    >
      {children}
    </div>
  )
}

function Found({ place, onLocate, onSearch }: { place: Place; onLocate: () => void; onSearch: () => void }) {
  const town = place.name !== YOUR_LOCATION
  return (
    <Card role="status">
      <PlaceMap latitude={place.latitude} longitude={place.longitude} finding={false} />
      <div className="grid min-w-0 flex-1 gap-0.5 leading-tight">
        <p className="text-xs font-extrabold tracking-wide text-leaf-deep uppercase">
          {town ? 'Weather from' : 'No town nearby'}
        </p>
        <p className="truncate font-display text-xl font-semibold">{place.name}</p>
        {town && (place.region || place.country) && (
          <p className="truncate text-sm font-semibold text-ink-soft">
            {[place.region, place.country].filter(Boolean).join(', ')}
          </p>
        )}
        <p className="tabular text-xs font-bold text-ink-soft/80">{coordinates(place.latitude, place.longitude)}</p>
      </div>
      <div className="grid gap-1 self-start">
        <IconButton label="Use my location" look="ghost" onClick={onLocate}>
          <FindIcon size={20} />
        </IconButton>
        <IconButton label="Search for another town" look="ghost" onClick={onSearch}>
          <SearchIcon size={20} />
        </IconButton>
      </div>
    </Card>
  )
}

function Finding() {
  return (
    <Card role="status">
      <PlaceMap latitude={0} longitude={0} finding />
      <div className="grid gap-1 leading-tight">
        <p className="font-display text-xl font-semibold">Finding you...</p>
        <p className="text-sm text-ink-soft">Your browser may ask to share your location.</p>
      </div>
    </Card>
  )
}

function Failed({ failure, onRetry }: { failure: Failure; onRetry: () => void }) {
  const { title, body, retry } = FAILURES[failure]
  return (
    <Card tone="warn" role="alert">
      <span className="grid size-11 shrink-0 place-items-center self-start rounded-[0.8rem] bg-cream text-sun shadow-chip">
        <PinIcon size={22} />
      </span>
      <div className="grid min-w-0 flex-1 gap-0.5 leading-tight">
        <p className="font-extrabold">{title}</p>
        <p className="text-sm text-ink-soft">{body}</p>
        {retry && (
          <Button size="sm" className="mt-1.5 justify-self-start" onClick={onRetry}>
            Try again
          </Button>
        )}
      </div>
    </Card>
  )
}

function UseMyLocation({ onFind }: { onFind: () => void }) {
  return (
    <div className="grid gap-1.5">
      <Button size="lg" className="w-full" onClick={onFind}>
        <PinIcon size={20} className="text-berry" />
        Use my location
      </Button>
      <p className="text-center text-xs text-balance text-ink-soft">
        Used only to read the weather for your garden. Your browser will ask first.
      </p>
    </div>
  )
}

export function PlaceSearch({
  place,
  current,
  onPick,
}: {
  place?: Place
  current?: ReactNode
  onPick: (place?: Place) => void
}) {
  const [term, setTerm] = useState('')
  const query = useSettled(term.trim(), 300)
  const search = useQuery({
    queryKey: ['geocode', query],
    queryFn: () => api.geocode(query),
    enabled: query.length >= 2,
  })
  const find = useMutation<Place, LocateError>({
    mutationFn: findPlace,
    onSuccess: (found) => {
      setTerm('')
      onPick(found)
    },
  })
  const failure = !place && find.error ? find.error.failure : null
  const locateAgain = () => {
    onPick(undefined)
    find.mutate()
  }
  return (
    <div className="grid gap-3">
      {current}
      {place ? (
        <Found
          key={`${place.latitude},${place.longitude}`}
          place={place}
          onLocate={locateAgain}
          onSearch={() => onPick(undefined)}
        />
      ) : find.isPending ? (
        <Finding />
      ) : failure ? (
        <Failed failure={failure} onRetry={() => find.mutate()} />
      ) : (
        <UseMyLocation onFind={() => find.mutate()} />
      )}
      {!place && (
        <div
          data-highlighted={failure ? '' : undefined}
          className={
            '-mx-2.5 grid gap-2 rounded-card p-2.5 ring-0 ring-transparent transition-[background-color,box-shadow] ' +
            'duration-200 ease-out data-highlighted:bg-coin-soft/70 data-highlighted:ring-2 data-highlighted:ring-coin/60'
          }
        >
          <div className="relative [&_input::-webkit-search-cancel-button]:appearance-none">
            <Field
              label="Nearest town or city"
              type="search"
              placeholder="Town or city"
              maxLength={100}
              value={term}
              onChange={(event) => {
                setTerm(event.target.value)
                find.reset()
                onPick(undefined)
              }}
            />
            {term && (
              <IconButton
                label="Clear town search"
                look="ghost"
                className="absolute right-1.5 bottom-1.5"
                onClick={() => {
                  setTerm('')
                  find.reset()
                }}
              >
                <CloseIcon size={16} />
              </IconButton>
            )}
          </div>
          {search.isFetching && (
            <p role="status" className="text-sm text-ink-soft">
              Searching...
            </p>
          )}
          <ErrorText error={search.error} />
          {term &&
            !place &&
            search.data &&
            (search.data.length ? (
              <ul className="grid gap-1.5">
                {search.data.map((result, index) => (
                  <li key={index}>
                    <button
                      type="button"
                      aria-label={placeLabel(result)}
                      className="pressable flex min-h-12 w-full items-center gap-3 rounded-[0.875rem] bg-cream px-3 py-2 text-left shadow-chip ring-1 ring-line hover:bg-white"
                      onClick={() => {
                        find.reset()
                        setTerm('')
                        onPick(result)
                      }}
                    >
                      <PinIcon size={18} className="shrink-0 text-ink-soft" />
                      <span className="grid min-w-0 leading-tight">
                        <span className="truncate font-extrabold">{result.name}</span>
                        {(result.region || result.country) && (
                          <span className="truncate text-xs font-bold text-ink-soft">
                            {[result.region, result.country].filter(Boolean).join(', ')}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-soft">No place found by that name. Try a town nearby.</p>
            ))}
        </div>
      )}
    </div>
  )
}
