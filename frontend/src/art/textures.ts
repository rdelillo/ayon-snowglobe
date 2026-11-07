import type Phaser from 'phaser'
import { drawShape, fillShape, HALF_H, HALF_W } from './iso'

/**
 * Every picture of the game, registered under a texture name.
 *
 * Ground, roads, river, houses, mill and trees come from the Isometric Medieval Pack by
 * Artyom Zagorskiy (CC0, see pack/LICENSE.txt). What the pack lacks is drawn here, in its style.
 *
 * To change the look, replace the images in pack/ or load others under the same names:
 * - a ground block is 94 pixels wide; its top face is a 94 x 54 diamond above 43 pixels of earth;
 * - a road block is named after where it leads: 'road-1010' goes towards -y and +y
 *   (the four digits stand for -y, +x, +y, -x);
 * - everything else stands on the bottom centre of its image.
 */
const pack = import.meta.glob<string>('./pack/*.png', { eager: true, query: '?url', import: 'default' })

/** Call from a scene's `preload`. The images are part of the page's script: no request is made. */
export function loadTextures(scene: Phaser.Scene) {
  for (const [path, url] of Object.entries(pack)) {
    const name = path.slice('./pack/'.length, -'.png'.length)
    if (!scene.textures.exists(name)) scene.load.image(name, url)
  }
}

/** The four roof colours the pack offers. */
const ROOFS = { red: 0, wood: 35, green: 140, blue: 215 }

/** The roof closest in hue to a colour, like '#3498db': 'red', 'wood', 'green' or 'blue'. */
export function roofFor(color: string): string {
  const [r, g, b] = [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16) / 255)
  const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)]
  let hue = 0
  if (max !== min) {
    if (max === r) hue = ((g - b) / (max - min)) * 60
    else if (max === g) hue = (2 + (b - r) / (max - min)) * 60
    else hue = (4 + (r - g) / (max - min)) * 60
  }
  const gap = (roof: number) => Math.min(Math.abs(hue - roof), 360 - Math.abs(hue - roof))
  const names = Object.keys(ROOFS) as (keyof typeof ROOFS)[]
  return names.reduce((best, name) => (gap(ROOFS[name]) < gap(ROOFS[best]) ? name : best))
}

/** The green of the pack's grass. */
const GRASS = 0x94c468

/** Call from a scene's `create`: draws what the pack does not have. */
export function createTextures(scene: Phaser.Scene) {
  // The top of a grass block without its outline: laid over the blocks, it turns a grid of tiles into a meadow.
  bake(scene, 'lawn', 2 * HALF_W + 2, 2 * HALF_H + 2, (g) => {
    const [w, h] = [HALF_W + 1, HALF_H + 1]
    fillShape(g, GRASS, [[0, -2 * h], [w, -h], [0, 0], [-w, -h]])
  })

  bake(scene, 'crate', 30, 32, (g) => {
    drawShape(g, 0xc48a45, [[-12, -8], [0, -2], [0, -16], [-12, -22]]) // left side
    drawShape(g, 0xa56a33, [[12, -8], [0, -2], [0, -16], [12, -22]]) // right side
    drawShape(g, 0xf0c27a, [[0, -16], [12, -22], [0, -28], [-12, -22]]) // lid
  })

  bake(scene, 'trapper', 26, 44, (g) => {
    drawShape(g, 0x5a4034, [[-6, -2], [-6, -14], [6, -14], [6, -2]]) // legs
    drawShape(g, 0xd9453b, [[-8, -12], [-8, -28], [8, -28], [8, -12]]) // coat
    g.fillStyle(0xf2c9a0).lineStyle(3, 0x33263a).fillCircle(0, -32, 6).strokeCircle(0, -32, 6) // face
    drawShape(g, 0x7a5236, [[-8, -34], [-6, -41], [6, -41], [8, -34]]) // fur hat
  })

  bake(scene, 'parachute', 60, 70, (g) => {
    g.lineStyle(2, 0x33263a).lineBetween(-24, -42, 0, -4).lineBetween(24, -42, 0, -4).lineBetween(0, -42, 0, -4)
    drawShape(g, 0xf4f1e8, [[-26, -42], [-22, -58], [-8, -67], [8, -67], [22, -58], [26, -42]])
    drawShape(g, 0xe8433f, [[-9, -42], [-8, -67], [8, -67], [9, -42]])
  })

  // A canoe, lying along the river.
  bake(scene, 'canoe', 64, 40, (g) => {
    drawShape(g, 0xc9793d, [[26, -34], [14, -20], [-14, -4], [-28, -2], [-22, -12], [6, -30]])
    drawShape(g, 0x8e4f2a, [[14, -24], [-12, -9], [-16, -10], [10, -26]])
  })

  // The review tent; the pale panel on its right side is the sheet the reviews are projected on.
  bake(scene, 'tent', 76, 60, (g) => {
    drawShape(g, 0x8fa37a, [[-34, -18], [-8, -52], [26, -34], [2, -2]]) // left slope
    drawShape(g, 0x6f8560, [[2, -2], [-8, -52], [26, -34], [34, -18]]) // right side
    drawShape(g, 0xf4f1e8, [[8, -10], [4, -32], [22, -26], [26, -18]]) // sheet
  })

  bake(scene, 'fire', 34, 40, (g) => {
    drawShape(g, 0x7a5236, [[-14, -4], [-12, -10], [12, -10], [14, -4]]) // logs
    drawShape(g, 0xf0672e, [[-9, -9], [-11, -20], [-3, -17], [0, -36], [5, -19], [11, -22], [9, -9]])
    drawShape(g, 0xffd34d, [[-4, -10], [0, -22], [4, -10]])
  })

  // A flag on its pole: white, to be tinted with the colour of a task type.
  bake(scene, 'pennant', 24, 44, (g) => {
    g.lineStyle(3, 0x33263a).lineBetween(-8, 0, -8, -42)
    drawShape(g, 0xffffff, [[-8, -42], [10, -35], [-8, -28]])
  })

  bake(scene, 'leaf', 8, 6, (g) => g.fillStyle(0xd6e86a).fillEllipse(0, -3, 8, 5))
  bake(scene, 'firefly', 6, 6, (g) => g.fillStyle(0xf7ff9a).fillCircle(0, -3, 3))
  // The shadow of a cloud and the glow of a lamp: soft blots.
  blot(scene, 'shadow', 400, 200, '26, 36, 64', 0.3)
  blot(scene, 'glow', 120, 120, '255, 200, 97', 0.7)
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

/** An ellipse of colour ('red, green, blue') that fades from `alpha` at its centre to nothing at its edge. */
function blot(scene: Phaser.Scene, key: string, width: number, height: number, color: string, alpha: number) {
  if (scene.textures.exists(key)) return
  const canvas = scene.textures.createCanvas(key, width, height)!
  const context = canvas.getContext()
  // A round gradient, squashed to the shape of the image.
  context.scale(1, height / width)
  const fade = context.createRadialGradient(width / 2, width / 2, 0, width / 2, width / 2, width / 2)
  fade.addColorStop(0, `rgba(${color}, ${alpha})`)
  fade.addColorStop(1, `rgba(${color}, 0)`)
  context.fillStyle = fade
  context.fillRect(0, 0, width, width)
  canvas.refresh()
}
