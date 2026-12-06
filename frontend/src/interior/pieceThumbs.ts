import * as THREE from 'three'
import { modelThumb } from '../components/plantThumbs'
import { pieceModel } from './furnitureModels'
import { createFinishes } from './shell'

const finishes = createFinishes()
const glows = {
  shade: new THREE.MeshStandardMaterial({ color: 0xf1dfbd, emissive: 0xffb35c, emissiveIntensity: 0.45, roughness: 0.6, side: THREE.DoubleSide }),
  ember: new THREE.MeshStandardMaterial({ color: 0x3a1a0c, emissive: 0xff6a1a, emissiveIntensity: 1.2, roughness: 0.9 }),
  flame: new THREE.MeshBasicMaterial({ color: 0xffa040 }),
}

export const pieceThumb = (key: string) => modelThumb(`piece-${key}`, () => pieceModel(key, finishes, glows, 1.6))
