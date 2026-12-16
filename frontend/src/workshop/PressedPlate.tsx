import { useEffect, useState } from 'react'
import type { BunchPlant } from '../api/types'

// A meadow's wildflowers as they lie in the press: three stems of small five-petalled flowers and a grass blade.
const SPRIGS = [
  { stem: 'M50 92 C48 70 40 52 30 34', heads: [[30, 34, '#b7799f'], [38, 50, '#c995b7']], leaf: [42, 66, -30] },
  { stem: 'M52 92 C54 68 60 46 70 28', heads: [[70, 28, '#d7b44f'], [62, 44, '#e2c56f']], leaf: [58, 62, 35] },
  { stem: 'M51 92 C51 72 50 56 51 40', heads: [[51, 40, '#8f80b8']], leaf: [51, 70, 0] },
] as const

function Wildflowers() {
  return (
    <svg viewBox="0 0 100 100" className="absolute inset-0 size-full p-2" aria-hidden>
      <path d="M46 94 C44 72 36 60 22 50" fill="none" stroke="#9aa06a" strokeWidth="1.6" strokeLinecap="round" />
      {SPRIGS.map(({ stem, heads, leaf: [lx, ly, turn] }) => (
        <g key={stem}>
          <path d={stem} fill="none" stroke="#7d8a55" strokeWidth="1.4" strokeLinecap="round" />
          <ellipse cx={lx} cy={ly} rx="6" ry="2.2" fill="#8d9a62" transform={`rotate(${turn} ${lx} ${ly})`} />
          {heads.map(([x, y, color]) => (
            <g key={`${x},${y}`}>
              {[0, 72, 144, 216, 288].map((a) => (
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
