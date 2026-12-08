import { useEffect, useState } from 'react'
import { play } from '../components/sound'
import { Button } from '../components/ui'
import { keyBindings, useKeyBindings } from '.'
import { type Action, ACTION_LABELS, ACTIONS, capOf, DEFAULT_BINDINGS, rebind, type Rebind, slotsFor, unbind } from './bindings'

type Slot = { action: Action; slot: number }
type Note = { text: string; refused: boolean } | null

const cap =
  'pressable grid h-10 min-w-11 place-items-center rounded-[0.6rem] px-2.5 text-sm font-extrabold transition-[box-shadow,background-color] duration-150 ease-out '

// Each action with its keys as keycaps. A click on a keycap waits for the next key press, which takes that slot; Esc
// cancels, and Backspace or Delete clears a key the action can spare. Saved on this device.
export function ControlsPanel({ className }: { className: string }) {
  const bindings = useKeyBindings()
  const [waiting, setWaiting] = useState<Slot | null>(null)
  const [note, setNote] = useState<Note>(null)

  useEffect(() => {
    if (!waiting) return
    const { action, slot } = waiting
    const press = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Escape') return setWaiting(null)
      const filled = slot < bindings[action].length
      const result: Rebind =
        filled && (event.key === 'Backspace' || event.key === 'Delete')
          ? unbind(bindings, action, slot)
          : rebind(bindings, action, slot, event.key)
      if (result.kind === 'refused') {
        play('deny')
        return setNote({ text: result.reason, refused: true })
      }
      keyBindings.set(result.bindings)
      play('tap')
      setNote(result.note ? { text: result.note, refused: false } : null)
      setWaiting(null)
    }
    window.addEventListener('keydown', press, true)
    return () => window.removeEventListener('keydown', press, true)
  }, [waiting, bindings])

  const changed = ACTIONS.some((action) => bindings[action].join() !== DEFAULT_BINDINGS[action].join())
  return (
    <section aria-label="Controls" className={`${className} grid content-start gap-4`}>
      <div className="grid gap-1">
        <h2 className="text-xl font-semibold">Controls</h2>
        <p className="text-sm text-ink-soft">Click a key, then press the one you want. Saved on this device.</p>
      </div>
      <ul className="grid gap-1.5">
        {ACTIONS.map((action) => (
          <li key={action} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-card bg-paper py-2 pr-2 pl-3.5 ring-1 ring-line">
            <span className="font-bold">{ACTION_LABELS[action]}</span>
            <span className="flex gap-1.5">
              {Array.from({ length: slotsFor(action) }, (_, slot) => {
                const key = bindings[action].at(slot)
                const listening = waiting?.action === action && waiting.slot === slot
                const label = listening
                  ? `Press a key for ${ACTION_LABELS[action]}`
                  : key === undefined
                    ? `Add a key for ${ACTION_LABELS[action]}`
                    : `${ACTION_LABELS[action]}: ${capOf(key)}, change`
                if (key === undefined && slot > bindings[action].length) return null
                return (
                  <button
                    key={slot}
                    type="button"
                    aria-label={label}
                    aria-pressed={listening}
                    onClick={() => {
                      setNote(null)
                      setWaiting(listening ? null : { action, slot })
                    }}
                    onBlur={() => listening && setWaiting(null)}
                    className={
                      cap +
                      (listening
                        ? 'bg-coin-soft text-coin-deep ring-2 ring-coin'
                        : key === undefined
                          ? 'text-ink-soft ring-1 ring-line ring-inset [background:repeating-linear-gradient(-45deg,transparent_0_4px,rgb(74_52_37/0.05)_4px_8px)]'
                          : 'bg-cream text-ink shadow-[inset_0_-2px_0_rgb(47_37_32/0.14)] ring-1 ring-line')
                    }
                  >
                    {listening ? 'Press a key' : key === undefined ? '+' : capOf(key)}
                  </button>
                )
              })}
            </span>
          </li>
        ))}
      </ul>
      <p aria-live="polite" className={`min-h-5 text-sm font-semibold ${note?.refused ? 'text-berry' : 'text-ink-soft'}`}>
        {note?.refused || !waiting ? note?.text : 'Esc cancels. Backspace clears a spare key.'}
      </p>
      <Button
        size="sm"
        disabled={!changed}
        className="justify-self-start"
        onClick={() => {
          keyBindings.reset()
          setWaiting(null)
          setNote({ text: 'Keys are back to their defaults.', refused: false })
          play('tap')
        }}
      >
        Reset to defaults
      </Button>
    </section>
  )
}
