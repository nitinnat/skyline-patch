import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { invalidateGarden, keys } from '../api/queries'
import type { Place } from '../api/types'
import { Button, ErrorText, Field, NOT_BLANK } from '../components/ui'

const placeLabel = ({ name, region, country }: Place) => [name, region, country].filter(Boolean).join(', ')

function useSettled(value: string, ms: number) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}

export function GardenForm() {
  const [name, setName] = useState('')
  const [term, setTerm] = useState('')
  const [place, setPlace] = useState<Place>()
  const query = useSettled(term.trim(), 300)
  const search = useQuery({
    queryKey: ['geocode', query],
    queryFn: () => api.geocode(query),
    enabled: query.length >= 2,
  })
  const client = useQueryClient()
  const create = useMutation({
    mutationFn: api.createGarden,
    onSuccess: (garden) => {
      // Without the new garden in the cache, the refetch of a garden that was a 404 puts the shell back on Loading.
      client.setQueryData(keys.garden, garden)
      return invalidateGarden(client)
    },
  })
  return (
    <form
      className="mx-auto grid max-w-xl gap-4 p-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (place)
          create.mutate({
            name,
            latitude: place.latitude,
            longitude: place.longitude,
            timezone: place.timezone,
            place_name: place.name,
          })
      }}
    >
      <h2 className="text-xl font-semibold">Welcome</h2>
      <p>
        Garden Game turns looking after your real plants into a small, cozy game: each day it tells you what your pots
        need and rewards you for doing it. First, say where your garden is, so the game can read its weather.
      </p>
      <Field
        label="Garden name"
        required
        pattern={NOT_BLANK}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <Field
        label="Nearest town or city"
        type="search"
        value={term}
        onChange={(event) => {
          setTerm(event.target.value)
          setPlace(undefined)
        }}
      />
      {place ? (
        <p>
          The weather will be read for <strong>{placeLabel(place)}</strong>.
        </p>
      ) : (
        <>
          {search.isFetching && <p role="status">Searching...</p>}
          <ErrorText error={search.error} />
          {search.data &&
            (search.data.length ? (
              <ul className="grid gap-2">
                {search.data.map((result, index) => (
                  <li key={index}>
                    <Button className="w-full text-left" onClick={() => setPlace(result)}>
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
      <Button type="submit" look="primary" disabled={!place || create.isPending}>
        Create garden
      </Button>
      <ErrorText error={create.error} />
    </form>
  )
}
