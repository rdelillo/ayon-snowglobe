import type Phaser from 'phaser'
import { fillPolygon, HALF_H, HALF_W } from './iso'

/**
 * Every picture of the game, drawn by code and registered under a texture name.
 *
 * To use real illustrations, load images under the same names before this runs:
 * a name that already exists is left alone. An illustration must follow the same rules:
 * - a tile is 64 x 32 pixels, and the picture stands on the bottom centre of its image,
 *   which is the front corner of the ground it occupies;
 * - 'cabin-roof' has the same size as 'cabin' and is drawn in white and grey:
 *   it is laid over the cabin and tinted with the colour of the task type;
 * - crates and smoke start from the roof of the cabin and end at the door of the church:
 *   `roofOf` and `doorOf` in scene/life.ts say where those are in these drawings.
 */
export function createTextures(scene: Phaser.Scene) {
  const cabin = { size: 2, wall: 26, ridge: 22 }
  bake(scene, 'cabin', 150, 126, (g) => house(g, { ...cabin, walls: [0x7a4f33, 0x9a6a45], door: 0x4a2f1e }))
  bake(scene, 'cabin-roof', 150, 126, (g) => roof(g, { ...cabin, slopes: [0xd9d9d9, 0xffffff] }))

  bake(scene, 'church', 220, 246, (g) => {
    const nave = { size: 3, wall: 40, ridge: 34 }
    house(g, { ...nave, walls: [0xcbbf9f, 0xe9dfc3], door: 0x6b4a2f })
    roof(g, { ...nave, slopes: [0x7d3528, 0x9c4332] })
    // The steeple stands on the middle of the nave, 78 pixels up.
    g.translateCanvas(0, -78)
    const steeple = { size: 1, wall: 46, ridge: 40 }
    house(g, { ...steeple, walls: [0xcbbf9f, 0xe9dfc3] })
    roof(g, { ...steeple, slopes: [0x7d3528, 0x9c4332] })
  })

  bake(scene, 'crate', 36, 34, (g) => {
    const box = { size: 0.5, wall: 16, ridge: 0 }
    const c = corners(box)
    house(g, { ...box, walls: [0xa9773f, 0xc9965a] })
    fillPolygon(g, 0xdcb277, [c.frontTop, c.rightTop, c.backTop, c.leftTop])
  })

  bake(scene, 'trapper', 28, 46, (g) => {
    g.fillStyle(0x000000, 0.15).fillEllipse(0, -3, 22, 8)
    g.fillStyle(0x4a3524).fillRect(-6, -13, 5, 11).fillRect(1, -13, 5, 11) // legs
    g.fillStyle(0xa8452f).fillRoundedRect(-8, -30, 16, 19, 4) // coat
    g.fillStyle(0xf1c9a5).fillCircle(0, -34, 6) // face
    g.fillStyle(0x5b3a22).fillEllipse(0, -39, 16, 8) // fur hat
  })

  bake(scene, 'parachute', 64, 76, (g) => {
    g.lineStyle(1, 0x3d2a1a).lineBetween(-26, -52, 0, 0).lineBetween(26, -52, 0, 0)
    g.fillStyle(0xd9482f).fillEllipse(0, -56, 60, 36)
    g.fillStyle(0xf5f1e3).fillEllipse(0, -56, 22, 36)
  })

  bake(scene, 'boat', 80, 70, (g) => {
    fillPolygon(g, 0x6b4a2f, [[-36, -14], [36, -14], [26, 0], [-26, 0]])
    g.fillStyle(0x3d2a1a).fillRect(-2, -62, 4, 48)
    g.fillStyle(0xf5f1e3).fillTriangle(4, -60, 4, -20, 30, -20)
  })

  bake(scene, 'tent', 150, 110, (g) => {
    const canvas = { size: 2, wall: 12, ridge: 34 }
    // The white rectangle on its lit side is the sheet the reviews are projected on.
    house(g, { ...canvas, walls: [0x4f6142, 0x6c8259], door: 0xf5f1e3 })
    roof(g, { ...canvas, slopes: [0x43543a, 0x5d7350] })
  })

  bake(scene, 'fire', 36, 40, (g) => {
    g.fillStyle(0x4a2f1e).fillRect(-14, -8, 28, 6)
    g.fillStyle(0xe8742c).fillTriangle(-10, -8, 10, -8, 0, -36)
    g.fillStyle(0xf7d154).fillTriangle(-5, -8, 5, -8, 0, -24)
  })

  bake(scene, 'smoke', 16, 16, (g) => g.fillStyle(0xffffff, 0.8).fillCircle(0, -8, 7))

  bake(scene, 'tree', 60, 90, (g) => {
    g.fillStyle(0x000000, 0.15).fillEllipse(0, -7, 34, 14)
    g.fillStyle(0x6b4a2f).fillRect(-4, -20, 8, 16)
    for (const [width, base, color] of [[52, 16, 0x2f6b3c], [42, 36, 0x377a45], [30, 54, 0x3f8a4e]]) {
      g.fillStyle(color).fillTriangle(-width / 2, -base, width / 2, -base, 0, -base - 34)
    }
  })
}

type Graphics = Phaser.GameObjects.Graphics

/** Draw into a new texture whose origin (0, 0) is its bottom centre. */
function bake(scene: Phaser.Scene, key: string, width: number, height: number, draw: (g: Graphics) => void) {
  if (scene.textures.exists(key)) return
  const graphics = scene.make.graphics({}, false)
  graphics.translateCanvas(width / 2, height)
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
  const [w, h] = [size * HALF_W, size * HALF_H]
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
  fillPolygon(g, shape.walls[0], [c.left, c.front, c.frontTop, c.ridgeFront, c.leftTop])
  fillPolygon(g, shape.walls[1], [c.front, c.right, c.rightTop, c.frontTop])
  if (shape.door !== undefined) {
    // A point on the right wall: `along` its length (0 to 1), `up` pixels above the ground.
    const onWall = (along: number, up: number) => [c.right[0] * along, c.right[1] * along - up]
    const height = shape.wall * 0.65
    fillPolygon(g, shape.door, [onWall(0.4, 0), onWall(0.6, 0), onWall(0.6, height), onWall(0.4, height)])
  }
}

/** Roof: the far slope first, then the near one over it. */
function roof(g: Graphics, shape: Shape & { slopes: [number, number] }) {
  const c = corners(shape)
  fillPolygon(g, shape.slopes[0], [c.leftTop, c.backTop, c.ridgeBack, c.ridgeFront])
  fillPolygon(g, shape.slopes[1], [c.frontTop, c.rightTop, c.ridgeBack, c.ridgeFront])
}
