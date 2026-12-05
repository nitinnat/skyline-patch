import Phaser from 'phaser'
import type { FarmOut } from '../api/types'
import { bridge } from './bridge'
import { FarmScene } from './FarmScene'

export function startGame(parent: HTMLElement, farm: FarmOut) {
  const scene = new FarmScene(farm)
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: '#356b3c',
    pixelArt: true,
    roundPixels: true,
    banner: false,
    audio: { noAudio: true },
    scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
    scene,
  })
  const offs = [
    bridge.on('set-farm', (next) => scene.setFarm(next)),
    bridge.on('set-place-mode', (placing) => scene.setPlaceMode(placing)),
  ]
  return () => {
    offs.forEach((off) => off())
    game.destroy(true)
  }
}
