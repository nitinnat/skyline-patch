import { useEffect } from 'react'
import { useYearBooks } from '../api/queries'
import { gardenDay } from '../world/season'
import { finishedYears, setShelfYears } from './yearShelf'

// Hands the cottage the finished years whose books stand on its shelf.
export function ShelfYears({ timezone }: { timezone: string }) {
  const years = useYearBooks().data?.years
  useEffect(() => {
    if (years) setShelfYears(finishedYears(years, Number(gardenDay(timezone, new Date()).slice(0, 4))))
  }, [years, timezone])
  return null
}
