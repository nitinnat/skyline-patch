import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '../api/client'
import type { Place } from '../api/types'
import { PinIcon } from '../components/icons'
import { Button, ErrorText, Field } from '../components/ui'

export const YOUR_LOCATION = 'Your location'

export const placeName = (place: Place) => (place.name === YOUR_LOCATION ? null : placeLabel(place))

export const placeLabel = ({ name, region, country }: Place) => [name, region, country].filter(Boolean).join(', ')

export function useSettled(value: string, ms: number) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}

const round = (value: number) => Math.round(value * 100) / 100

const GEO_ERRORS: Record<number, string> = {
  1: "Location access is blocked for this site. Allow it in your browser's site settings, or search for your town.",
  2: 'Your location could not be found. Search for your town instead.',
  3: 'Finding your location took too long. Try again, or search for your town.',
}

function locate() {
  return new Promise<{ latitude: number; longitude: number }>((resolve, reject) => {
    if (!navigator.geolocation)
      return reject(new Error('This browser cannot share a location. Search for your town instead.'))
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: round(coords.latitude), longitude: round(coords.longitude) }),
      (error) => reject(new Error(GEO_ERRORS[error.code] ?? GEO_ERRORS[2])),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 },
    )
  })
}

function UseMyLocation({ onPick }: { onPick: (place: Place) => void }) {
  const find = useMutation({
    mutationFn: async () => {
      const at = await locate()
      const { timezone } = await api.timezoneAt(at.latitude, at.longitude).catch(() => {
        throw new Error('The time zone for your location could not be looked up. Try again, or search for your town.')
      })
      return { name: YOUR_LOCATION, region: null, country: null, ...at, timezone }
    },
    onSuccess: onPick,
  })
  return (
    <div className="grid gap-1.5">
      <Button className="justify-self-start" disabled={find.isPending} onClick={() => find.mutate()}>
        <PinIcon size={18} />
        {find.isPending ? 'Finding you...' : 'Use my location'}
      </Button>
      <p className="text-xs text-ink-soft">
        Used only to read the weather for your garden. Your browser will ask first.
      </p>
      <ErrorText error={find.error} />
    </div>
  )
}

export function PlaceSearch({
  place,
  current,
  onPick,
}: {
  place?: Place
  current?: string
  onPick: (place?: Place) => void
}) {
  const [term, setTerm] = useState('')
  const [locator, setLocator] = useState(0)
  const query = useSettled(term.trim(), 300)
  const search = useQuery({
    queryKey: ['geocode', query],
    queryFn: () => api.geocode(query),
    enabled: query.length >= 2,
  })
  return (
    <div className="grid gap-2">
      <UseMyLocation
        key={locator}
        onPick={(found) => {
          setTerm('')
          onPick(found)
        }}
      />
      <Field
        label="Nearest town or city"
        type="search"
        value={term}
        onChange={(event) => {
          setTerm(event.target.value)
          onPick(undefined)
        }}
      />
      {place ? (
        <p className="flex items-start gap-2 rounded-card bg-leaf-soft/70 p-3 text-sm text-leaf-deep">
          <PinIcon size={18} className="mt-0.5 shrink-0" />
          <span>
            The weather will be read for <strong>{placeLabel(place)}</strong>.
          </span>
        </p>
      ) : (
        <>
          {current && !term && <p className="text-sm text-ink-soft">{current}</p>}
          {search.isFetching && <p role="status">Searching...</p>}
          <ErrorText error={search.error} />
          {search.data &&
            (search.data.length ? (
              <ul className="grid gap-2">
                {search.data.map((result, index) => (
                  <li key={index}>
                    <Button
                      className="w-full justify-start!"
                      onClick={() => {
                        setLocator((n) => n + 1)
                        onPick(result)
                      }}
                    >
                      <PinIcon size={16} className="shrink-0 text-ink-soft" />
                      {placeLabel(result)}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No place found by that name. Try a town nearby.</p>
            ))}
        </>
      )}
    </div>
  )
}
