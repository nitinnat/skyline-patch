import type * as THREE from 'three'
import type { Point } from '../farm/grid'
import { COTTAGE, furnishCottage } from './cottage'
import type { InteriorKey, InteriorPlan } from './plan'
import type { Finishes } from './shell'

// What lights up inside: lamp shades and candle flames, the embers, and the flames over them.
export interface Glows {
  shade: THREE.MeshStandardMaterial
  ember: THREE.MeshStandardMaterial
  flame: THREE.MeshBasicMaterial
}

// What is built into a building at its upgrade level: drawn with the shell, and standing on the floor tiles it blocks.
export interface Fixtures {
  group: THREE.Group
  flames: THREE.Group | null
  lamps: THREE.Vector3[]
  fire: THREE.Vector3
  blocked: Point[]
}

export interface Interior {
  plan: InteriorPlan
  furnish(level: number, finishes: Finishes, glows: Glows): Fixtures
}

// Every building with an inside. The shed and the shop join here with their own plans and fixtures.
export const INTERIORS: Record<InteriorKey, Interior> = {
  cottage: { plan: COTTAGE, furnish: furnishCottage },
}
