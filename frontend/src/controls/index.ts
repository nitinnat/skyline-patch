import { useEffect, useSyncExternalStore } from 'react'
import { actionOf, createBindings } from './bindings'

export const keyBindings = createBindings(() => window.localStorage)

export const useKeyBindings = () => useSyncExternalStore(keyBindings.subscribe, keyBindings.get)

export const actionFor = ({ key }: KeyboardEvent) => actionOf(keyBindings.get(), key)

// Whether the Tab key put the keyboard on `target`. A click, or a sheet handing focus back as it closes, leaves a
// button focused without the player having gone to it.
let tabbing = false
let tabbed: EventTarget | null = null
window.addEventListener('keydown', (event) => (tabbing = event.key === 'Tab'), true)
window.addEventListener('pointerdown', () => (tabbing = false), true)
window.addEventListener('focusin', (event) => (tabbed = tabbing ? event.target : null), true)
export const reachedByTab = (target: EventTarget | null) => target !== null && target === tabbed

const FIELDS = 'input, textarea, select, [contenteditable]'

// Esc closes a sheet by itself; a key bound to Close does the same, unless it is typed into a field.
export function useBackKey(on: boolean, back: () => void) {
  useEffect(() => {
    if (!on) return
    const key = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        actionFor(event) !== 'back' ||
        (event.target instanceof Element && event.target.closest(FIELDS))
      )
        return
      event.preventDefault()
      back()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [on, back])
}
