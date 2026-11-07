import type Phaser from 'phaser'
import { HALF_H, HALF_W, paintGround, toScreen } from '../art/iso'
import { hasTree, type Ground, type Spot } from '../model/layout'

/** The ground is painted once into an image of at most this width, then stretched to fit. */
const GROUND_MAX_PX = 2048
/** No tree within this many tiles of a building. */
const CLEARING = 3.5
/** Share of the remaining grass tiles that grow a tree. */
const FOREST_DENSITY = 0.22

/** Lay the ground of a rectangular map under everything else. */
export function layGround(scene: Phaser.Scene, from: Spot, to: Spot, groundAt: (spot: Spot) => Ground) {
  const left = toScreen({ x: from.x, y: to.y }).x - HALF_W
  const right = toScreen({ x: to.x, y: from.y }).x + HALF_W
  const top = toScreen(from).y - HALF_H
  const bottom = toScreen(to).y + HALF_H
  const scale = Math.min(1, GROUND_MAX_PX / (right - left))

  const graphics = scene.make.graphics({}, false)
  graphics.scaleCanvas(scale, scale).translateCanvas(-left, -top)
  paintGround(graphics, from, to, groundAt)
  if (scene.textures.exists('ground')) scene.textures.remove('ground')
  graphics.generateTexture('ground', (right - left) * scale, (bottom - top) * scale)
  graphics.destroy()

  scene.add.image(left, top, 'ground').setOrigin(0).setScale(1 / scale).setDepth(Number.MIN_SAFE_INTEGER)
}

/** Stand a picture on its tile. Things lower on screen are drawn in front. */
export function place(scene: Phaser.Scene, spot: Spot, texture: string) {
  const { x, y } = toScreen(spot)
  return scene.add.image(x, y, texture).setOrigin(0.5, 1).setDepth(spot.x + spot.y)
}

/** How every name is written: cream letters with a dark outline, readable over any scenery. */
export const LABEL_STYLE = {
  fontFamily: 'Georgia, serif',
  fontSize: '18px',
  fontStyle: 'bold',
  color: '#fff6dc',
  stroke: '#3d2a1a',
  strokeThickness: 5,
}

/** A name floating above a picture, over everything else. */
export function addLabel(scene: Phaser.Scene, above: Phaser.GameObjects.Image, text: string) {
  const { x, y } = above.getTopCenter()
  return scene.add.text(x, y, text, LABEL_STYLE).setOrigin(0.5, 1).setDepth(Number.MAX_SAFE_INTEGER)
}

/** Grow trees on the grass of a rectangular map, away from the spots to keep free. */
export function plantForest(
  scene: Phaser.Scene,
  from: Spot,
  to: Spot,
  groundAt: (spot: Spot) => Ground,
  keepFree: Spot[],
) {
  for (let x = from.x; x <= to.x; x++) {
    for (let y = from.y; y <= to.y; y++) {
      const spot = { x, y }
      if (groundAt(spot) === 'grass' && hasTree(spot, keepFree, CLEARING, FOREST_DENSITY)) {
        place(scene, spot, 'tree')
      }
    }
  }
}
