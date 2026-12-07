import * as THREE from 'three'
import type { Building } from '../api/types'
import { bedGhost } from '../beds/bedModel'
import { boughtBed } from '../beds/layout'
import { modelThumb } from '../components/plantThumbs'
import { cottage } from '../farm/cottage'
import { decoration, Glow } from '../farm/farmModels'
import { greenhouseLamps, greenhouseModel } from '../greenhouse/exterior'
import { isAnimated, LivingDecorations } from '../farm/living'
import { pieceModel } from './furnitureModels'
import type { ThumbKind } from './PieceThumb'
import { createFinishes } from './shell'

const finishes = createFinishes()
const glows = {
  shade: new THREE.MeshStandardMaterial({ color: 0xf1dfbd, emissive: 0xffb35c, emissiveIntensity: 0.45, roughness: 0.6, side: THREE.DoubleSide }),
  ember: new THREE.MeshStandardMaterial({ color: 0x3a1a0c, emissive: 0xff6a1a, emissiveIntensity: 1.2, roughness: 0.9 }),
  flame: new THREE.MeshBasicMaterial({ color: 0xffa040 }),
}

const pieceThumb = (key: string) => modelThumb(`piece-${key}`, () => pieceModel(key, finishes, glows, 1.6))

const glow = new Glow()
const living = new LivingDecorations(glow)

const decorationThumb = (key: string) =>
  modelThumb(`decoration-${key}`, () => {
    const bed = boughtBed(key)
    return bed ? bedGhost(bed) : isAnimated(key) ? living.preview(key) : decoration(key, glow)
  })

// The cottage as it stands once an upgrade is built, on the farm's own five by three footprint.
const UPGRADES = ['window_boxes', 'porch', 'chimney', 'loft']
const COTTAGE = { name: 'cottage' as const, x: 0, z: 0, w: 5, d: 3, door: 0 }

const homeThumb = (key: string) =>
  modelThumb(`home-${key}`, () => cottage(COTTAGE, glow, { level: UPGRADES.indexOf(key) + 1, season: 'summer' }))

// The glass greenhouse on a plot of its own, its benches bare.
const PLOT: Building = { x: 0, y: 0, w: 4, h: 3, door: [2, 3] }
const greenhouseThumb = () =>
  modelThumb('greenhouse', () => greenhouseModel(PLOT, { trays: [], cells: 0, columns: 0 }, greenhouseLamps(glow)))

export const thumbOf = (kind: ThumbKind, key: string) =>
  ({ furniture: pieceThumb, decoration: decorationThumb, home: homeThumb, greenhouse: greenhouseThumb })[kind](key)
