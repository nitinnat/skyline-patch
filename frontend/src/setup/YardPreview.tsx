import type { AreaKind, Sun } from '../api/types'
import { KIND_LABELS } from '../labels'

// The rim, the floor, its grout lines and the pots of each kind of area: a paved balcony, soil in a bed, floorboards
// indoors.
const LOOK: Record<AreaKind, { rim: string; floor: string; grout: string; pot: string }> = {
  balcony: { rim: '#c9b08a', floor: '#e9d6ae', grout: '#d6bf92', pot: '#c4693f' },
  bed: { rim: '#7fae63', floor: '#8a5f42', grout: '#74503a', pot: '#5e3f2c' },
  indoor: { rim: '#9c7350', floor: '#c29463', grout: '#a97a4c', pot: '#c4693f' },
}

const FACING: Record<Sun, [number, number]> = {
  N: [0, -1],
  NE: [0.75, -0.75],
  E: [1, 0],
  SE: [0.75, 0.75],
  S: [0, 1],
  SW: [-0.75, 0.75],
  W: [-1, 0],
  NW: [-0.75, -0.75],
}

export function YardPreview({
  width,
  depth,
  kind,
  sun,
  pots = [],
  className = '',
}: {
  width: number
  depth: number
  kind: AreaKind
  sun: Sun
  pots?: { id: number; x: number; y: number; w: number; h: number }[]
  className?: string
}) {
  const cell = 10
  const pad = 18
  const w = width * cell
  const h = depth * cell
  const { rim, floor, grout, pot: clay } = LOOK[kind]
  return (
    <svg
      viewBox={`0 0 ${w + pad * 2} ${h + pad * 2}`}
      className={className}
      role="img"
      aria-label={`${KIND_LABELS[kind]}, ${width} by ${depth} feet, facing ${sun}`}
    >
      <rect
        x={pad - 6}
        y={pad - 6}
        width={w + 12}
        height={h + 12}
        rx={7}
        fill={rim}
      />
      <rect x={pad} y={pad} width={w} height={h} rx={3} fill={floor} />
      {Array.from({ length: width - 1 }, (_, i) => (
        <path key={`c${i}`} d={`M${pad + (i + 1) * cell} ${pad}v${h}`} stroke={grout} strokeWidth={0.7} />
      ))}
      {Array.from({ length: depth - 1 }, (_, i) => (
        <path key={`r${i}`} d={`M${pad} ${pad + (i + 1) * cell}h${w}`} stroke={grout} strokeWidth={0.7} />
      ))}
      <g
        transform={`translate(${pad + w / 2 + FACING[sun][0] * (w / 2 + 9)} ${pad + h / 2 + FACING[sun][1] * (h / 2 + 9)})`}
      >
        <circle r={5.5} fill="#f7c84a" stroke="#e9a514" strokeWidth={1} />
      </g>
      {pots.map((pot) => (
        <g key={pot.id}>
          <rect
            x={pad + pot.x * cell + 1.5}
            y={pad + pot.y * cell + 1.5}
            width={pot.w * cell - 3}
            height={pot.h * cell - 3}
            rx={Math.min(pot.w, pot.h) * 3.5}
            fill={pot.x + pot.w > width || pot.y + pot.h > depth ? '#b0453a' : clay}
          />
          <circle
            cx={pad + (pot.x + pot.w / 2) * cell}
            cy={pad + (pot.y + pot.h / 2) * cell}
            r={Math.min(pot.w, pot.h) * 3}
            fill="#5f9a4c"
          />
        </g>
      ))}
    </svg>
  )
}
