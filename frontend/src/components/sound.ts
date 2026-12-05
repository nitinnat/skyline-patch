import { audioSettings, type SoundName, sfx } from '../audio'
import { reducedMotion } from '../world/motion'

export const play = (sound: SoundName) => sfx.play(sound)

export const canBuzz = () => 'vibrate' in navigator

export function buzz(pattern: number | number[]) {
  if (canBuzz() && audioSettings.get().haptics && !reducedMotion()) navigator.vibrate(pattern)
}
