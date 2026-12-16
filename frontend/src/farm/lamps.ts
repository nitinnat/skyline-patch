import * as THREE from 'three'
import { keep } from '../world/shared'
import type { Glow } from './farmModels'

// The pieces that light at dusk and that he can switch off and on.
export const LAMPS = ['lantern', 'lamp_post', 'lantern_trio', 'string_lights', 'beeswax_candles'] as const
export const isLamp = (key: string) => LAMPS.some((lamp) => lamp === key)

// A switched-off lamp's glass: smoky, lit only by what is around it.
export const UNLIT = 0x3b434b
const unlit = keep(new THREE.MeshStandardMaterial({ color: UNLIT, roughness: 0.3 }))

// A piece drawn on its own with its lamp glass switched off.
export function switchOff(model: THREE.Object3D, glow: Glow) {
  model.traverse((part) => {
    if (part instanceof THREE.Mesh && part.material === glow.lamp) part.material = unlit
  })
  return model
}
