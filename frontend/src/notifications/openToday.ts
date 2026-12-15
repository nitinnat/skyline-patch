import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router'

const ASKED = '#today'

// A tapped notification opens the game at /#today, or tells a window that is already on the farm.
export function useTodayAsked(ready: boolean, open: () => void) {
  const { hash } = useLocation()
  const navigate = useNavigate()
  const latest = useRef(open)
  useEffect(() => {
    latest.current = open
  })
  useEffect(() => {
    if (!ready || hash !== ASKED) return
    void navigate({ hash: '' }, { replace: true })
    latest.current()
  }, [ready, hash, navigate])
  useEffect(() => {
    if (!ready || !('serviceWorker' in navigator)) return
    const told = (event: MessageEvent) => {
      if (event.data === 'open-today') latest.current()
    }
    navigator.serviceWorker.addEventListener('message', told)
    return () => navigator.serviceWorker.removeEventListener('message', told)
  }, [ready])
}
