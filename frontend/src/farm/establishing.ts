import { gardenDay } from '../world/season'
import type { Boxes, FarmCamera } from './farmCamera'

const KEY = 'garden.shot-day'
const HOLD_SECONDS = 1.2

// True for the first call of each garden day, which then keeps the day it was made. Storage that is blocked gives no shot.
export function claimShot(timezone: string, now = new Date()) {
  const day = gardenDay(timezone, now)
  try {
    if (window.localStorage.getItem(KEY) === day) return false
    window.localStorage.setItem(KEY, day)
    return true
  } catch {
    return false
  }
}

// The wide framing holds for a moment, then the camera glides on to the home framing, which keeps re-aiming as the HUD
// around it changes. `step` says once the shot is over: landed home, or ended the moment anything else aims the camera.
// The wide framing gives way to home, so a sheet or Arrange opened during the hold comes back home, not to the wide shot.
export class OpeningShot {
  private hold = HOLD_SECONDS
  private goal: FarmCamera['goal']

  constructor(
    private readonly camera: FarmCamera,
    private readonly home: Boxes,
  ) {
    this.goal = camera.goal
    camera.givesWayTo(home)
  }

  step(dt: number) {
    if (this.camera.goal !== this.goal) return true
    if (this.hold > 0) {
      this.hold -= dt
      if (this.hold > 0) return false
      this.camera.lookAt(this.home, false)
      this.goal = this.camera.goal
      return false
    }
    return this.camera.mode.kind !== 'glide'
  }
}
