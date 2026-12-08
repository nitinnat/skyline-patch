export type Action = 'up' | 'down' | 'left' | 'right' | 'interact' | 'back'
export type Bindings = Record<Action, string[]>

export const ACTIONS: Action[] = ['up', 'down', 'left', 'right', 'interact', 'back']
export const ACTION_LABELS: Record<Action, string> = {
  up: 'Walk up',
  down: 'Walk down',
  left: 'Walk left',
  right: 'Walk right',
  interact: 'Interact',
  back: 'Close',
}
export const DEFAULT_BINDINGS: Bindings = {
  up: ['w', 'ArrowUp'],
  down: ['s', 'ArrowDown'],
  left: ['a', 'ArrowLeft'],
  right: ['d', 'ArrowRight'],
  interact: ['e', ' ', 'Enter'],
  back: ['Escape'],
}

// Two keys an action, or as many as it starts with.
export const slotsFor = (action: Action) => Math.max(2, DEFAULT_BINDINGS[action].length)

// Tab moves between buttons, and a modifier on its own is never a key press.
const UNBINDABLE = new Set(['Tab', 'Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Fn', 'OS', 'Dead', 'Unidentified', 'Process'])
const CAPS: Record<string, string> = { ' ': 'Space', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc' }

export const keyName = (key: string) => (key.length === 1 ? key.toLowerCase() : key)
export const capOf = (key: string) => CAPS[key] ?? (key.length === 1 ? key.toUpperCase() : key)
export const actionOf = (bindings: Bindings, key: string) => ACTIONS.find((action) => bindings[action].includes(keyName(key)))

export type Rebind = { kind: 'bound'; bindings: Bindings; note: string | null } | { kind: 'refused'; reason: string }

// Puts `key` in an action's slot. A key another action holds moves over, and that action takes the key it replaces,
// or is refused when it would be left with none.
export function rebind(bindings: Bindings, action: Action, slot: number, pressed: string): Rebind {
  const key = keyName(pressed)
  if (UNBINDABLE.has(key))
    return { kind: 'refused', reason: key === 'Tab' ? 'Tab moves between buttons, so it stays free.' : `${capOf(key)} on its own can't be a key.` }
  const keys = bindings[action]
  const old = keys.at(slot)
  const owner = actionOf(bindings, key)
  if (owner === action) {
    const at = keys.indexOf(key)
    if (old === undefined || at === slot) return { kind: 'bound', bindings, note: null }
    const swapped = keys.map((held, k) => (k === slot ? key : k === at ? old : held))
    return { kind: 'bound', bindings: { ...bindings, [action]: swapped }, note: null }
  }
  const next = { ...bindings, [action]: old === undefined ? [...keys, key] : keys.map((held, k) => (k === slot ? key : held)) }
  if (!owner) return { kind: 'bound', bindings: next, note: null }
  const label = ACTION_LABELS[owner]
  if (old === undefined && bindings[owner].length === 1)
    return { kind: 'refused', reason: `${capOf(key)} is the only key for ${label}. Give ${label} another key first.` }
  next[owner] = old === undefined ? bindings[owner].filter((held) => held !== key) : bindings[owner].map((held) => (held === key ? old : held))
  const note = old === undefined ? `${capOf(key)} moved from ${label}.` : `Swapped: ${label} now uses ${capOf(old)}.`
  return { kind: 'bound', bindings: next, note }
}

export function unbind(bindings: Bindings, action: Action, slot: number): Rebind {
  if (bindings[action].length === 1) return { kind: 'refused', reason: `${ACTION_LABELS[action]} needs at least one key.` }
  return { kind: 'bound', bindings: { ...bindings, [action]: bindings[action].filter((_, k) => k !== slot) }, note: null }
}

const keysIn = (saved: unknown, action: Action): string[] | null =>
  Array.isArray(saved) &&
  saved.length >= 1 &&
  saved.length <= slotsFor(action) &&
  saved.every((key) => typeof key === 'string' && key === keyName(key) && !UNBINDABLE.has(key))
    ? saved
    : null

// A saved table is kept only whole: every action with a key, no key twice, none that can't be bound.
function read(saved: Partial<Record<Action, unknown>> | null): Bindings {
  const next = { ...DEFAULT_BINDINGS }
  for (const action of ACTIONS) {
    const keys = keysIn(saved?.[action], action)
    if (!keys) return DEFAULT_BINDINGS
    next[action] = keys
  }
  const all = ACTIONS.flatMap((action) => next[action])
  return new Set(all).size === all.length ? next : DEFAULT_BINDINGS
}

const KEY = 'garden-keys'

export function createBindings(storage: () => Storage) {
  const listeners = new Set<() => void>()
  let current = DEFAULT_BINDINGS
  try {
    current = read(JSON.parse(storage().getItem(KEY) ?? 'null'))
  } catch {
    // Private windows and blocked site data keep the defaults.
  }
  const set = (next: Bindings) => {
    current = next
    try {
      storage().setItem(KEY, JSON.stringify(current))
    } catch {
      // The keys still hold for this visit.
    }
    listeners.forEach((listener) => listener())
  }
  return {
    get: () => current,
    set,
    reset: () => set(DEFAULT_BINDINGS),
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export type KeyStore = ReturnType<typeof createBindings>
