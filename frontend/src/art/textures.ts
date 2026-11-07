import type Phaser from 'phaser'
import { fillPolygon as fill } from './iso'

/**
 * Every picture of the game, drawn by code and registered under a texture name.
 * To switch to real illustrations, load images under the same names instead.
 * Each picture stands on the bottom centre of its texture.
 */
export function createTextures(scene: Phaser.Scene) {
  const cabin = { size: 2, wall: 26, ridge: 22 }
  bake(scene, 'cabin', 150, 130, (g) => house(g, { ...cabin, walls: [0x7a4f33, 0x9a6a45], door: 0x4a2f1e }))
  // White, so that it can be tinted with the colour of its task type.
  bake(scene, 'cabin-roof', 150, 130, (g) => roof(g, { ...cabin, slopes: [0xd9d9d9, 0xffffff] }))

  bake(scene, 'church', 220, 250, (g) => {
    const nave = { size: 3, wall: 40, ridge: 34 }
    house(g, { ...nave, walls: [0xcbbf9f, 0xe9dfc3], door: 0x6b4a2f })
    roof(g, { ...nave, slopes: [0x7d3528, 0x9c4332] })
    // The steeple rises from the middle of the roof.
    g.translateCanvas(0, -78)
    const steeple = { size: 1, wall: 46, ridge: 40 }
    house(g, { ...steeple, walls: [0xcbbf9f, 0xe9dfc3] })
    roof(g, { ...steeple, slopes: [0x7d3528, 0x9c4332] })
  })

  bake(scene, 'tree', 60, 90, (g) => {
    g.fillStyle(0x000000, 0.15).fillEllipse(0, -4, 34, 14)
    g.fillStyle(0x6b4a2f).fillRect(-4, -18, 8, 16)
    for (const [width, top, color] of [[52, 14, 0x2f6b3c], [42, 34, 0x377a45], [30, 52, 0x3f8a4e]]) {
      g.fillStyle(color).fillTriangle(-width / 2, -top, width / 2, -top, 0, -top - 34)
    }
  })
}

type Graphics = Phaser.GameObjects.Graphics

/** Draw into a texture whose origin (0, 0) is its bottom centre. */
function bake(scene: Phaser.Scene, key: string, width: number, height: number, draw: (g: Graphics) => void) {
  const graphics = scene.make.graphics({}, false)
  graphics.translateCanvas(width / 2, height - 4)
  draw(graphics)
  graphics.generateTexture(key, width, height)
  graphics.destroy()
}

interface Shape {
  /** Side of the square footprint, in tiles. */
  size: number
  /** Height of the walls, in pixels. */
  wall: number
  /** Height of the roof ridge above the walls, in pixels. */
  ridge: number
}

/** The corners of a house standing on (0, 0): its front corner, at ground level. */
function corners({ size, wall, ridge }: Shape) {
  const [w, h] = [size * 32, size * 16]
  return {
    front: [0, 0],
    left: [-w, -h],
    right: [w, -h],
    frontTop: [0, -wall],
    leftTop: [-w, -h - wall],
    rightTop: [w, -h - wall],
    backTop: [0, -2 * h - wall],
    // The ridge runs from above the left wall to above the hidden back wall.
    ridgeFront: [-w / 2, -h / 2 - wall - ridge],
    ridgeBack: [w / 2, (-3 * h) / 2 - wall - ridge],
  }
}

/** Walls: the left one (in shade, with the gable) and the right one (lit, with the door). */
function house(g: Graphics, shape: Shape & { walls: [number, number]; door?: number }) {
  const c = corners(shape)
  fill(g, shape.walls[0], [c.left, c.front, c.frontTop, c.ridgeFront, c.leftTop])
  fill(g, shape.walls[1], [c.front, c.right, c.rightTop, c.frontTop])
  if (shape.door !== undefined) {
    const [w, h] = [shape.size * 32, shape.size * 16]
    const along = (t: number, up: number) => [w * t, -h * t - up]
    fill(g, shape.door, [along(0.4, 0), along(0.6, 0), along(0.6, shape.wall * 0.65), along(0.4, shape.wall * 0.65)])
  }
}

/** Roof: the far slope first, then the near one over it. */
function roof(g: Graphics, shape: Shape & { slopes: [number, number] }) {
  const c = corners(shape)
  fill(g, shape.slopes[0], [c.leftTop, c.backTop, c.ridgeBack, c.ridgeFront])
  fill(g, shape.slopes[1], [c.frontTop, c.rightTop, c.ridgeBack, c.ridgeFront])
}
