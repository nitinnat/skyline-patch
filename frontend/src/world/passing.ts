import { type Creature, MEET, type Spot } from './flock'

// Each visitor the gardener walks up to, once a visit: one that goes away and comes back is walked up to afresh.
export function passing() {
  const met = new Set<Creature>()
  return {
    step(all: Creature[], hero: Spot, found: (c: Creature) => void) {
      for (const c of all) {
        if (c.mode === 'away') met.delete(c)
        else if (!met.has(c) && c.shown === 1 && c.mode !== 'leaving' && Math.hypot(c.x - hero.x, c.z - hero.z) < MEET) {
          met.add(c)
          found(c)
        }
      }
    },
    // Everyone near now counts as newly walked up to, as when a count begins beside them.
    afresh() {
      met.clear()
    },
  }
}
