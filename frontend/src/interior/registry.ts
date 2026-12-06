import type * as THREE from 'three'
import type { Point } from '../farm/grid'
import { COTTAGE, COTTAGE_HUNG, furnishCottage } from './cottage'
import type { Hung } from './furniture'
import type { InteriorKey, InteriorPlan, Opening } from './plan'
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

// A building's inside: its plan, the wall its fixtures cover at any level, and the fixtures themselves, without the
// plain curtains at windows `dressed` with bought ones.
export interface Interior {
  plan: InteriorPlan
  hung: Hung[]
  furnish(level: number, finishes: Finishes, glows: Glows, dressed: Opening[]): Fixtures
}

// Every building with an inside. The shed and the shop join here with their own plans and fixtures.
export const INTERIORS: Record<InteriorKey, Interior> = {
  cottage: { plan: COTTAGE, hung: COTTAGE_HUNG, furnish: furnishCottage },
}
