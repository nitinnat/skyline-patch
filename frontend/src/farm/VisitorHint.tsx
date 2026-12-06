import { useSyncExternalStore } from 'react'
import { WingIcon } from '../components/icons'
import { type Visitor, VISITORS, whereOf } from '../world/visitors'
import { bridge } from './bridge'

// The visitors on the farm now that are not yet in the guide, as the scene last told it, kept here so the guide can
// say so the moment it opens.
let about: Visitor[] = []
bridge.on('visitors-about', (keys) => {
  about = VISITORS.filter(({ key }) => keys.includes(key))
})

export const useVisitorsAbout = () => useSyncExternalStore((change) => bridge.on('visitors-about', change), () => about)

// A quiet line above the dock while a visitor not yet in the guide is about: "Something's at a bird bath".
export function VisitorHint() {
  const [first] = useVisitorsAbout()
  if (!first) return null
  return (
    <p
      key={first.key}
      role="status"
      className="glass flex items-center gap-2 rounded-full py-1 pr-4 pl-1 text-sm font-extrabold text-ink transition-[opacity,translate] duration-700 ease-(--ease-out) starting:translate-y-1.5 starting:opacity-0 motion-reduce:starting:translate-y-0"
    >
      <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-leaf-soft text-leaf-deep">
        <WingIcon size={16} />
      </span>
      {`Something's ${whereOf(first)}`}
    </p>
  )
}
