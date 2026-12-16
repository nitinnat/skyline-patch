import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router'

// A tapped notification opens the game at /#today, or tells a window that is already on the farm.
export function useTodayAsked(ready: boolean, open: () => void) {
  const latest = useHashAsked(ready, '#today', open)
  useEffect(() => {
    if (!ready || !('serviceWorker' in navigator)) return
    const told = (event: MessageEvent) => {
      if (event.data === 'open-today') latest.current()
    }
    navigator.serviceWorker.addEventListener('message', told)
    return () => navigator.serviceWorker.removeEventListener('message', told)
  }, [ready, latest])
}

// A home-screen shortcut opens the game at /#weather.
export function useWeatherAsked(ready: boolean, open: () => void) {
  useHashAsked(ready, '#weather', open)
}

function useHashAsked(ready: boolean, asked: string, open: () => void) {
  const { hash } = useLocation()
  const navigate = useNavigate()
  const latest = useRef(open)
  useEffect(() => {
    latest.current = open
  })
  useEffect(() => {
    if (!ready || hash !== asked) return
    void navigate({ hash: '' }, { replace: true })
    latest.current()
  }, [ready, hash, asked, navigate])
  return latest
}
