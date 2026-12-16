import { useEffect, useState } from 'react'

// After the sheet has slid up, so drawing the plates never stutters its opening. They load with three.js, which the
// page itself does not need.
const PLATES_AFTER_MS = 480

// The visitors' pictures, by key, once drawn.
export function usePlates() {
  const [plates, setPlates] = useState<Map<string, string>>()
  useEffect(() => {
    let gone = false
    const timer = setTimeout(
      () => import('../world/portraits').then(async ({ portraits }) => {
        if (gone) return
        const images = await portraits()
        if (!gone) setPlates(images)
      }),
      PLATES_AFTER_MS,
    )
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [])
  return plates
}
