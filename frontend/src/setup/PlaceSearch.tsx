import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '../api/client'
import type { Place } from '../api/types'
import { Button, ErrorText, Field } from '../components/ui'

const placeLabel = ({ name, region, country }: Place) => [name, region, country].filter(Boolean).join(', ')

export function useSettled(value: string, ms: number) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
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
  const query = useSettled(term.trim(), 300)
  const search = useQuery({
    queryKey: ['geocode', query],
    queryFn: () => api.geocode(query),
    enabled: query.length >= 2,
  })
  return (
    <div className="grid gap-2">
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
        <p>
          The weather will be read for <strong>{placeLabel(place)}</strong>.
        </p>
      ) : (
        <>
          {current && !term && <p className="text-sm">{current}</p>}
          {search.isFetching && <p role="status">Searching...</p>}
          <ErrorText error={search.error} />
          {search.data &&
            (search.data.length ? (
              <ul className="grid gap-2">
                {search.data.map((result, index) => (
                  <li key={index}>
                    <Button className="w-full text-left" onClick={() => onPick(result)}>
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
