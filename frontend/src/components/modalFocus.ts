import { type RefObject, useEffect } from 'react'

const TABBABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

// What a card laid over the whole page owes the keyboard: focus moves onto it, Tab stays among its own controls, and
// focus goes back where it was when the card leaves, unless something opened since has taken it.
export function useModalFocus(card: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const node = card.current
    if (!node) return
    const before = document.activeElement
    node.focus()
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      const stops = [...node.querySelectorAll<HTMLElement>(TABBABLE)]
      const first = stops.at(0) ?? node
      const last = stops.at(-1) ?? node
      const active = document.activeElement
      if (node.contains(active) && active !== (event.shiftKey ? first : last) && !(event.shiftKey && active === node)) return
      event.preventDefault()
      ;(event.shiftKey ? last : first).focus()
    }
    document.addEventListener('keydown', trap)
    return () => {
      document.removeEventListener('keydown', trap)
      const active = document.activeElement
      if (before instanceof HTMLElement && (active === document.body || node.contains(active))) before.focus()
    }
  }, [card])
}
