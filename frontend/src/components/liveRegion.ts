import { useEffect, useState } from 'react'

const BEAT_MS = 100

// A live region announces only what arrives after it is on the page. True a beat after the region mounts, when its
// words can go in.
export function useLiveBeat() {
  const [there, setThere] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setThere(true), BEAT_MS)
    return () => clearTimeout(timer)
  }, [])
  return there
}
