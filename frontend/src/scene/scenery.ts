import type Phaser from 'phaser'
import { BLOCK_DEPTH, HALF_H, HALF_W, toScreen } from '../art/iso'
import { groundAt, isWild, noise, roadShape, type Land, type Spot } from '../model/layout'

type Image = Phaser.GameObjects.Image

/** The ground is painted once, into square images of this size laid side by side. */
const GROUND_PIECE_PX = 2048
/** All pieces together hold at most this many pixels: a larger map is painted smaller, then stretched. */
const GROUND_MAX_PIXELS = 32_000_000
/** Crates and leaves travel over the scenery; the night covers them; lamps shine through it. Names are above all. */
export const LAYER = { travellers: 1_000_000, night: 1_000_001, lamps: 1_000_002, names: Number.MAX_SAFE_INTEGER }
/** A picture stands this many pixels below the centre of its tile: on the front half of the block. */
const FOOT = 14
/** Share of the wild tiles that grow a tree, then a rock, then a tuft of grass. */
const [TREES, ROCKS, TUFTS] = [0.3, 0.34, 0.5]

/** The picture of a ground block. */
function blockOf(land: Land, spot: Spot): string {
  const ground = groundAt(land, spot)
  if (ground === 'road') return `road-${roadShape(land, spot)}`
  // Two pictures of wheat, in a checker.
  if (ground === 'field') return `wheat-${1 + (Math.abs(spot.x + spot.y) % 2)}`
  return ground === 'river' || ground === 'bridge' ? ground : 'grass'
}

/** Lay the ground blocks of a map under everything else. */
export function layGround(scene: Phaser.Scene, land: Land) {
  const { from, to } = land
  const left = toScreen({ x: from.x, y: to.y }).x - HALF_W
  const right = toScreen({ x: to.x, y: from.y }).x + HALF_W
  const top = toScreen(from).y - HALF_H
  const bottom = toScreen(to).y + HALF_H + BLOCK_DEPTH
  const scale = Math.min(1, Math.sqrt(GROUND_MAX_PIXELS / ((right - left) * (bottom - top))))
  const piece = GROUND_PIECE_PX / scale

  for (let pieceLeft = left; pieceLeft < right; pieceLeft += piece) {
    for (let pieceTop = top; pieceTop < bottom; pieceTop += piece) {
      const ground = scene.add.renderTexture(pieceLeft, pieceTop, GROUND_PIECE_PX, GROUND_PIECE_PX)
      // From the back to the front, so that each block hides the earth of the blocks behind it.
      for (let x = from.x; x <= to.x; x++) {
        for (let y = from.y; y <= to.y; y++) {
          const centre = toScreen({ x, y })
          const isOnPiece =
            centre.x + HALF_W > pieceLeft &&
            centre.x - HALF_W < pieceLeft + piece &&
            centre.y + HALF_H + BLOCK_DEPTH > pieceTop &&
            centre.y - HALF_H < pieceTop + piece
          if (!isOnPiece) continue
          const [stampX, stampY] = [(centre.x - pieceLeft) * scale, (centre.y - pieceTop) * scale]
          const block = blockOf(land, { x, y })
          ground.stamp(block, undefined, stampX, stampY + (HALF_H + BLOCK_DEPTH) * scale, { originX: 0.5, originY: 1, scale })
          // Grass loses its outline, except along the edge of the map: a meadow, not a grid.
          const isEdge = x === from.x || x === to.x || y === from.y || y === to.y
          if (block === 'grass' && !isEdge) ground.stamp('lawn', undefined, stampX, stampY, { scale })
        }
      }
      ground.render()
      ground.setOrigin(0).setScale(1 / scale).setDepth(Number.MIN_SAFE_INTEGER)
    }
  }
}

/** Stand a picture on its tile. Things lower on screen are drawn in front. */
export function place(scene: Phaser.Scene, spot: Spot, texture: string): Image {
  const { x, y } = toScreen(spot)
  return scene.add.image(x, y + FOOT, texture).setOrigin(0.5, 1).setDepth(spot.x + spot.y)
}

/** How every name is written: cream letters with a dark outline, readable over any scenery. */
export const LABEL_STYLE = {
  fontFamily: 'Georgia, serif',
  fontSize: '18px',
  fontStyle: 'bold',
  color: '#fff6dc',
  stroke: '#33263a',
  strokeThickness: 5,
}

/** A name floating above a picture, over everything else. */
export function addLabel(scene: Phaser.Scene, above: Image, text: string) {
  const { x, y } = above.getTopCenter()
  return scene.add.text(x, y, text, LABEL_STYLE).setOrigin(0.5, 1).setDepth(LAYER.names)
}

/** Grow trees, rocks and tufts of grass on the wild tiles of a map. Returns the trees, for the wind to move. */
export function growWilderness(scene: Phaser.Scene, land: Land): Image[] {
  const trees: Image[] = []
  for (let x = land.from.x; x <= land.to.x; x++) {
    for (let y = land.from.y; y <= land.to.y; y++) {
      const spot = { x, y }
      if (!isWild(land, spot)) continue
      // One number decides what grows, another which of its four pictures.
      const [what, which] = [noise(spot), 1 + Math.floor(noise({ x: y, y: x }) * 4)]
      if (what < TREES) trees.push(place(scene, spot, `tree-${which}`))
      else if (what < ROCKS) place(scene, spot, `stone-${which}`)
      else if (what < TUFTS) place(scene, spot, `tuft-${Math.min(which, 3)}`)
    }
  }
  return trees
}
