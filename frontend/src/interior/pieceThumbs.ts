import * as THREE from 'three'
import { bedGhost } from '../beds/bedModel'
import { boughtBed } from '../beds/layout'
import { modelThumb } from '../components/plantThumbs'
import { decoration, Glow } from '../farm/farmModels'
import { isAnimated, LivingDecorations } from '../farm/living'
import { pieceModel } from './furnitureModels'
import { createFinishes } from './shell'

const finishes = createFinishes()
const glows = {
  shade: new THREE.MeshStandardMaterial({ color: 0xf1dfbd, emissive: 0xffb35c, emissiveIntensity: 0.45, roughness: 0.6, side: THREE.DoubleSide }),
  ember: new THREE.MeshStandardMaterial({ color: 0x3a1a0c, emissive: 0xff6a1a, emissiveIntensity: 1.2, roughness: 0.9 }),
  flame: new THREE.MeshBasicMaterial({ color: 0xffa040 }),
}

export const pieceThumb = (key: string) => modelThumb(`piece-${key}`, () => pieceModel(key, finishes, glows, 1.6))

const glow = new Glow()
const living = new LivingDecorations(glow)

export const decorationThumb = (key: string) =>
  modelThumb(`decoration-${key}`, () => {
    const bed = boughtBed(key)
    return bed ? bedGhost(bed) : isAnimated(key) ? living.preview(key) : decoration(key, glow)
  })
