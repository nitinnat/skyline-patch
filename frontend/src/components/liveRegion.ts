import { useEffect, useState } from 'react'

const BEAT_MS = 100

// A live region announces only what reaches a screen reader after the region is on the page. True a beat after the
// region mounts, when its words can go in or be unhidden.
export function useLiveBeat() {
  const [there, setThere] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setThere(true), BEAT_MS)
    return () => clearTimeout(timer)
  }, [])
  return there
}
