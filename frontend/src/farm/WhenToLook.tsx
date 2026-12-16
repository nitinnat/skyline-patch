import { timedFor } from '../world/actConditions'

// The acts a visitor keeps to a real hour, season or weather, each linked to its source, with when to look for it.
export function WhenToLook({ visitor }: { visitor: string }) {
  const rows = timedFor(visitor)
  if (!rows.length) return null
  return (
    <ul className="grid gap-0.5 text-xs text-ink-soft text-pretty">
      {rows.map(({ act, label, hint, source }) => (
        <li key={act}>
          <a href={source} target="_blank" rel="noreferrer" className="font-extrabold text-leaf-deep underline decoration-leaf/40 underline-offset-2">
            {label}
          </a>
          : {hint.toLowerCase()}.
        </li>
      ))}
    </ul>
  )
}
