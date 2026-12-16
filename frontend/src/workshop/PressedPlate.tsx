import { useEffect, useState } from 'react'
import type { BunchPlant } from '../api/types'
import { GRASS, PETALS, SPRIGS } from './sprigs'

function Wildflowers() {
  return (
    <svg viewBox="0 0 100 100" className="absolute inset-0 size-full p-2" aria-hidden>
      <path d={GRASS} fill="none" stroke="#9aa06a" strokeWidth="1.6" strokeLinecap="round" />
      {SPRIGS.map(({ stem, heads, leaf: [lx, ly, turn] }) => (
        <g key={stem}>
          <path d={stem} fill="none" stroke="#7d8a55" strokeWidth="1.4" strokeLinecap="round" />
          <ellipse cx={lx} cy={ly} rx="6" ry="2.2" fill="#8d9a62" transform={`rotate(${turn} ${lx} ${ly})`} />
          {heads.map(([x, y, color]) => (
            <g key={`${x},${y}`}>
              {PETALS.map((a) => (
                <ellipse key={a} cx={x} cy={y - 4.2} rx="2.6" ry="4.2" fill={color} opacity="0.88" transform={`rotate(${a} ${x} ${y})`} />
              ))}
              <circle cx={x} cy={y} r="1.8" fill="#c99a3e" />
            </g>
          ))}
        </g>
      ))}
    </svg>
  )
}

// A finished pressing: the plant's own flowering model seen from straight above on blotting paper, toned as a dried
// flower is, or the meadow's wildflowers.
export function PressedPlate({ plant, className = 'size-20' }: { plant: BunchPlant | null; className?: string }) {
  const [url, setUrl] = useState<string | null>()
  const key = JSON.stringify(plant)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `plant` is a new object each render, so `key` compares it by value
  useEffect(() => {
    if (!plant) return
    let gone = false
    import('../components/plantThumbs')
      .then(({ pressedThumb }) => pressedThumb(plant))
      .then((found) => gone || setUrl(found), () => gone || setUrl(null))
    return () => {
      gone = true
    }
  }, [key])
  return (
    <div
      aria-hidden
      className={`relative shrink-0 overflow-hidden rounded-[0.6rem] bg-[#f3ead7] shadow-[inset_0_0_0_3px_#fbf6ea] ring-1 ring-line ${className}`}
    >
      {plant ? (
        url && <img src={url} alt="" className="absolute inset-0 size-full object-contain p-1 opacity-90 saturate-[.7] sepia-[.3]" />
      ) : (
        <Wildflowers />
      )}
    </div>
  )
}
