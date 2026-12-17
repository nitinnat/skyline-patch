import type * as THREE from 'three'
import type { Action } from '../world/heroAnim'
import { ACTION_SECONDS, TOSSES } from '../world/heroAnim'
import { play, reducedMotion } from '../world/motion'

type At = { x: number; z: number }
export type Errand = { kind: 'hens' | 'hive'; at: At }

// How near he must stand to the hens or the hive, in tiles, to throw grain or lean in; farther off he walks over first.
export const BESIDE = 2.2
// How near a henhouse must be to him, in tiles, for grain he throws to land in its run.
export const COOP_REACH = 4

interface Errands {
  hero: THREE.Object3D
  act: (action: Action, face: number) => void
  // Starts him walking to beside a point; false when there is no way there.
  walkTo: (at: At) => boolean
  scatter: (from: At) => At | null
  listen: (at: At) => void
  grain: (to: At, tosses: number[]) => void
  sound: (name: 'cluck') => void
  openHive: () => void
}

// The farm's hens and hive answer him: sent to them by a tap or the interact key, he walks over if he must, then throws
// grain for the hens, or leans in to listen at the hive before its card opens. Walking off before the card opens lets
// the card go.
export function animalErrands({ hero, act, walkTo, scatter, listen, grain, sound, openHive }: Errands) {
  let pending: Errand | null = null
  let opening: (() => void) | null = null

  const facing = (at: At) => Math.atan2(at.x - hero.position.x, at.z - hero.position.z)

  const run = ({ kind, at }: Errand) => {
    const { x, z } = hero.position
    if (kind === 'hens') {
      const landed = scatter({ x, z })
      if (!landed) return
      sound('cluck')
      if (reducedMotion()) return
      act('scatter', facing(landed))
      grain(landed, TOSSES)
      return
    }
    listen(at)
    if (reducedMotion()) return openHive()
    act('listen', facing(at))
    opening = play((t) => {
      if (t < ACTION_SECONDS.listen) return true
      opening = null
      openHive()
      return false
    })
  }

  const drop = () => {
    pending = null
    opening?.()
    opening = null
  }

  return {
    send(errand: Errand) {
      drop()
      const near = Math.hypot(errand.at.x - hero.position.x, errand.at.z - hero.position.z) <= BESIDE
      if (near || !walkTo(errand.at)) run(errand)
      else pending = errand
    },
    // He has come to rest: if he was on his way to the hens or the hive, he is there.
    rested() {
      const errand = pending
      pending = null
      if (errand) run(errand)
    },
    drop,
  }
}
