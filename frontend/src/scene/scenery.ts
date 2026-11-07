import type Phaser from 'phaser'
import { toScreen } from '../art/iso'
import { hasTree, type Spot } from '../model/layout'

/** Stand a picture on its tile. Things lower on screen are drawn in front. */
export function place(scene: Phaser.Scene, spot: Spot, texture: string) {
  const { x, y } = toScreen(spot)
  return scene.add.image(x, y, texture).setOrigin(0.5, 1).setDepth(spot.x + spot.y)
}

/** A name floating above a building, always readable over the scenery. */
export function addLabel(scene: Phaser.Scene, spot: Spot, text: string) {
  const { x, y } = toScreen(spot)
  return scene.add
    .text(x, y - 100, text, {
      fontFamily: 'Georgia, serif',
      fontSize: '18px',
      fontStyle: 'bold',
      color: '#fff6dc',
      stroke: '#3d2a1a',
      strokeThickness: 5,
    })
    .setOrigin(0.5, 1)
    .setDepth(Number.MAX_SAFE_INTEGER)
}

/** Grow trees on the grass of a rectangular map, away from the spots to keep free. */
export function plantForest(
  scene: Phaser.Scene,
  from: Spot,
  to: Spot,
  isGrass: (spot: Spot) => boolean,
  keepFree: Spot[],
) {
  for (let x = from.x; x <= to.x; x++) {
    for (let y = from.y; y <= to.y; y++) {
      const spot = { x, y }
      if (isGrass(spot) && hasTree(spot, keepFree, 3.5, 0.22)) place(scene, spot, 'tree')
    }
  }
}
