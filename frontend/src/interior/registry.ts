import type * as THREE from 'three'
import type { FarmOut } from '../api/types'
import type { Point } from '../farm/grid'
import type { Season } from '../world/season'
import { COTTAGE, COTTAGE_HUNG, furnishCottage } from './cottage'
import type { Hung } from './furniture'
import type { InteriorKey, InteriorPlan, Opening, Station } from './plan'
import type { Finishes } from './shell'
import { displayShed, furnishShed, SHED, storedIn } from './shed'
import { displayShop, furnishShop, SHOP, stockOf } from './shop'
import { displayGreenhouse, furnishGreenhouse, GREENHOUSE, traysIn } from '../greenhouse/interior'

// What lights up inside: lamp shades and candle flames, the embers, and the flames over them.
export interface Glows {
  shade: THREE.MeshStandardMaterial
  ember: THREE.MeshStandardMaterial
  flame: THREE.MeshBasicMaterial
}

// What is built into a building at its upgrade level: drawn with the shell, and standing on the floor tiles it blocks.
// A building without a hearth has no `fire`. A glasshouse's `glazing` is drawn but never tapped, so taps go through it.
export interface Fixtures {
  group: THREE.Group
  flames: THREE.Group | null
  glazing?: THREE.Group
  lamps: THREE.Vector3[]
  fire: THREE.Vector3 | null
  blocked: Point[]
  stations: Station[]
}

// What a building shows of the farm's things, by item key: the decorations stored in the shed, the season's stock in
// the shop. It stands on the fixtures and is redrawn only when the keys change.
export interface Goods {
  keys(farm: FarmOut, season: Season): string[]
  display(keys: string[], finishes: Finishes): { group: THREE.Group; stations: Station[] }
}

// A building's inside: its plan, the wall its fixtures cover at any level, and the fixtures themselves, without the
// plain curtains at windows `dressed` with bought ones.
export interface Interior {
  plan: InteriorPlan
  hung: Hung[]
  furnish(level: number, finishes: Finishes, glows: Glows, dressed: Opening[]): Fixtures
  goods?: Goods
}

export const INTERIORS: Record<InteriorKey, Interior> = {
  cottage: { plan: COTTAGE, hung: COTTAGE_HUNG, furnish: furnishCottage },
  shed: { plan: SHED, hung: [], furnish: furnishShed, goods: { keys: storedIn, display: displayShed } },
  shop: { plan: SHOP, hung: [], furnish: furnishShop, goods: { keys: stockOf, display: displayShop } },
  greenhouse: { plan: GREENHOUSE, hung: [], furnish: furnishGreenhouse, goods: { keys: traysIn, display: displayGreenhouse } },
}
