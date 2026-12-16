import { useCallback, useEffect, useReducer, useState, useSyncExternalStore } from 'react'
import { WingIcon } from '../components/icons'
import { type Visitor, VISITORS, whereOf } from '../world/visitors'
import { bridge } from './bridge'

export const HINT_MS = 8000

// The visitors on the farm now that are not yet in the guide, as the scene last told it, kept here so the guide can
// say so the moment it opens.
let about: Visitor[] = []
// Visitors whose hint has had its moment. One that leaves and comes back later is new again.
const hinted = new Set<string>()
bridge.on('visitors-about', (keys) => {
  about = VISITORS.filter(({ key }) => keys.includes(key))
  for (const key of hinted) if (!keys.includes(key)) hinted.delete(key)
})

export const useVisitorsAbout = () => useSyncExternalStore((change) => bridge.on('visitors-about', change), () => about)

const FOUND = 'garden.hosts-found'

function found(): string[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(FOUND) ?? '[]')
    return Array.isArray(stored) ? stored.filter((one) => typeof one === 'string') : []
  } catch {
    return []
  }
}

// Whether this is the first time on this device that a visitor has come to lay on this plant, remembering that it has.
function firstFind(id: string) {
  const before = found()
  if (before.includes(id)) return false
  try {
    window.localStorage.setItem(FOUND, JSON.stringify([...before, id]))
  } catch {
    // Blocked storage tells of the find again on the next visit, which does no harm.
  }
  return true
}

const article = (name: string) => (/^[aeiou]/i.test(name) ? 'An' : 'A')

// "A cabbage white has found your kale": once for each visitor and plant, the first time it comes to lay on it.
export const foundLine = (visitor: Visitor, plant: string) =>
  `${article(visitor.name)} ${visitor.name.toLowerCase()} has found your ${plant.toLowerCase()}`

// "A monarch raised on your milkweed has come out": once, as it opens its wings on the plant it grew up on.
export const emergedLine = (visitor: Visitor, plant: string) =>
  `${article(visitor.name)} ${visitor.name.toLowerCase()} raised on your ${plant.toLowerCase()} has come out`

// A quiet line above the dock for a few seconds: when a visitor first finds one of his plants to lay on, or after a
// visitor not yet in the guide arrives ("Something's at a bird bath"). It does not stay on for as long as the visitor
// does.
export function VisitorHint() {
  const [, bump] = useReducer((count: number) => count + 1, 0)
  const [find, setFind] = useState<{ id: string; text: string } | null>(null)
  useEffect(() => {
    const offs = [
      bridge.on('visitor-laid', ({ key, plant }) => {
        const visitor = VISITORS.find((one) => one.key === key)
        const id = `${key}:${plant.toLowerCase()}`
        if (visitor && firstFind(id)) setFind({ id, text: foundLine(visitor, plant) })
      }),
      bridge.on('brood-emerged', ({ key, plant }) => {
        const visitor = VISITORS.find((one) => one.key === key)
        if (visitor) setFind({ id: `${key}:${plant.toLowerCase()}:out`, text: emergedLine(visitor, plant) })
      }),
    ]
    return () => offs.forEach((off) => off())
  }, [])
  const told = useCallback((id: string) => setFind((now) => (now?.id === id ? null : now)), [])
  const passed = useCallback((key: string) => {
    hinted.add(key)
    bump()
  }, [])
  const fresh = useVisitorsAbout().find(({ key }) => !hinted.has(key))
  if (find) return <Hint key={find.id} id={find.id} text={find.text} onPassed={told} />
  return fresh ? <Hint key={fresh.key} id={fresh.key} text={`Something's ${whereOf(fresh)}`} onPassed={passed} /> : null
}

function Hint({ id, text, onPassed }: { id: string; text: string; onPassed: (id: string) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => onPassed(id), HINT_MS)
    return () => clearTimeout(timer)
  }, [id, onPassed])
  return (
    <p
      role="status"
      className="glass flex items-center gap-2 rounded-full py-1 pr-4 pl-1 text-sm font-extrabold text-ink transition-[opacity,translate] duration-700 ease-(--ease-out) starting:translate-y-1.5 starting:opacity-0 motion-reduce:starting:translate-y-0"
    >
      <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-leaf-soft text-leaf-deep">
        <WingIcon size={16} />
      </span>
      {text}
    </p>
  )
}
