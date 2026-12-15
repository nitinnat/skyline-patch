import { useEffect, useState } from 'react'
import type { PotSize } from '../api/types'
import { StageIcon } from './icons'
import type { SeasonNow } from '../world/season'
import type { ThumbPlant } from './plantThumbs'

// With the `season`, plants of the garden are pictured in the leaves they wear on the farm.
export function PlantThumb({
  plants,
  size = null,
  glaze,
  season,
  className = 'size-20',
}: {
  plants: ThumbPlant[]
  size?: PotSize | null
  glaze?: number
  season?: SeasonNow
  className?: string
}) {
  const [url, setUrl] = useState<string | null>()
  const key = JSON.stringify([plants, size, glaze, season])
  // biome-ignore lint/correctness/useExhaustiveDependencies: the props are new objects each render, so `key` compares them by value
  useEffect(() => {
    let gone = false
    import('./plantThumbs')
      .then(({ plantThumb }) => (plants.length ? plantThumb(plants, size, glaze, { season, snug: true }) : null))
      .then((url) => gone || setUrl(url), () => gone || setUrl(null))
    return () => {
      gone = true
    }
  }, [key])
  return (
    <div
      aria-hidden
      className={`relative shrink-0 overflow-hidden rounded-[1.25rem] bg-radial-[at_50%_35%] from-[#fff8e6] to-[#efe0bf] ring-1 ring-line ${className}`}
    >
      {url ? (
        <img
          src={url}
          alt=""
          className="absolute inset-0 size-full object-contain transition-opacity duration-300 starting:opacity-0"
        />
      ) : (
        <span className={`absolute inset-0 grid place-items-center text-leaf ${url === undefined ? 'opacity-40' : ''}`}>
          <StageIcon stage={plants[0]?.stage ?? 'growing'} size={30} />
        </span>
      )}
    </div>
  )
}
