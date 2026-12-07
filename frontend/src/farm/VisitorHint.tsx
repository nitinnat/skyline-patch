import { useEffect, useReducer, useSyncExternalStore } from 'react'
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

// A quiet line above the dock for a few seconds after a visitor not yet in the guide arrives: "Something's at a bird
// bath". It does not stay on for as long as the visitor does.
export function VisitorHint() {
  const [, passed] = useReducer((count: number) => count + 1, 0)
  const fresh = useVisitorsAbout().find(({ key }) => !hinted.has(key))
  return fresh ? <Hint key={fresh.key} visitor={fresh} onPassed={passed} /> : null
}

function Hint({ visitor, onPassed }: { visitor: Visitor; onPassed: () => void }) {
  useEffect(() => {
    const timer = setTimeout(() => {
      hinted.add(visitor.key)
      onPassed()
    }, HINT_MS)
    return () => clearTimeout(timer)
  }, [visitor.key, onPassed])
  return (
    <p
      role="status"
      className="glass flex items-center gap-2 rounded-full py-1 pr-4 pl-1 text-sm font-extrabold text-ink transition-[opacity,translate] duration-700 ease-(--ease-out) starting:translate-y-1.5 starting:opacity-0 motion-reduce:starting:translate-y-0"
    >
      <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-leaf-soft text-leaf-deep">
        <WingIcon size={16} />
      </span>
      {`Something's ${whereOf(visitor)}`}
    </p>
  )
}
