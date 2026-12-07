import { useEffect, useRef, useState } from 'react'

// Fades the foot of a list while more of it lies below the scroll, so a row cut off reads as more to come.
export const FADE_BELOW = 'data-more:[mask-image:linear-gradient(to_bottom,#000_calc(100%-2.75rem),transparent)]'

// Whether a scrolling list of `count` rows has more below what shows, checked as it scrolls and as its rows change.
export function useMoreBelow<T extends HTMLElement>(count: number) {
  const ref = useRef<T>(null)
  const [more, setMore] = useState(false)
  useEffect(() => {
    const list = ref.current
    if (!list) return
    const check = () => setMore(list.scrollTop + list.clientHeight < list.scrollHeight - 1)
    check()
    list.addEventListener('scroll', check, { passive: true })
    return () => list.removeEventListener('scroll', check)
  }, [count])
  return { ref, 'data-more': more || undefined }
}
