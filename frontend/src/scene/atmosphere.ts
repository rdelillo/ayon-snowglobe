import Phaser from 'phaser'
import { HALF_H, HALF_W, toScreen, type Point } from '../art/iso'
import type { Land } from '../model/layout'
import { LAYER } from './scenery'

type Image = Phaser.GameObjects.Image

/** Even the deepest night leaves the village visible. */
const DARKEST = 0.55
const NIGHT_BLUE = 0x0b1433
const CLOUDS = 3

/** The wind blows towards the right of the screen, in gusts: from 0 (still air) to 1. */
function windAt(time: number): number {
  return 0.5 + 0.5 * Math.sin(time / 3100) * Math.sin(time / 1700 + 1)
}

/**
 * Let the wind blow over a map: trees sway, leaves fly, the shadows of clouds drift,
 * and the blades of the mill turn, all faster in a gust.
 */
export function addWind(scene: Phaser.Scene, land: Land, trees: Image[], blades?: Image) {
  const left = toScreen({ x: land.from.x, y: land.to.y }).x - HALF_W
  const right = toScreen({ x: land.to.x, y: land.from.y }).x + HALF_W
  const top = toScreen(land.from).y - HALF_H
  const bottom = toScreen(land.to).y + HALF_H

  const leaves = scene.add
    .particles(0, 0, 'leaf', {
      x: { min: left, max: right },
      y: { min: top, max: bottom },
      lifespan: 4000,
      speedX: { min: 60, max: 150 },
      speedY: { min: 5, max: 35 },
      rotate: { start: 0, end: 360 },
      alpha: { start: 0.9, end: 0 },
    })
    .setDepth(LAYER.travellers)

  const clouds = Array.from({ length: CLOUDS }, (_, index) => {
    const [x, y] = [left + ((index + 0.5) / CLOUDS) * (right - left), top + ((index * 0.37) % 1) * (bottom - top)]
    return scene.add.image(x, y, 'shadow').setOrigin(0.5).setScale(2 + index * 0.6).setDepth(LAYER.travellers)
  })

  let eighths = 0
  const blow = (time: number, delta: number) => {
    const wind = windAt(time)
    leaves.frequency = 700 - 600 * wind
    // Each tree sways at the same pace but in its own time: at most four degrees either way.
    trees.forEach((tree, index) => tree.setAngle((1 + 3 * wind) * Math.sin(time / 500 + index)))
    for (const cloud of clouds) {
      cloud.x += ((10 + 40 * wind) * delta) / 1000
      if (cloud.x - cloud.displayWidth / 2 > right) cloud.x = left - cloud.displayWidth / 2
    }
    // The four pictures of the blades are one eighth of a turn apart.
    eighths += ((1 + 7 * wind) * delta) / 1000
    blades?.setTexture(`blades-${1 + (Math.floor(eighths) % 4)}`)
  }
  scene.events.on('update', blow)
  scene.events.once('shutdown', () => scene.events.off('update', blow))
}

/**
 * Let the night fall with the real time of day: a blue veil over the map,
 * a warm glow at each lamp, and fireflies when it is fully dark.
 */
export function addNight(scene: Phaser.Scene, land: Land, lamps: Point[]) {
  const centre = toScreen({ x: (land.from.x + land.to.x) / 2, y: (land.from.y + land.to.y) / 2 })
  // Far larger than any map: the veil has no edge to be seen.
  const veil = scene.add.rectangle(centre.x, centre.y, 100_000, 100_000, NIGHT_BLUE).setDepth(LAYER.night)
  const glows = lamps.map(({ x, y }) =>
    scene.add.image(x, y, 'glow').setOrigin(0.5).setBlendMode(Phaser.BlendModes.ADD).setDepth(LAYER.lamps),
  )
  const fireflies = scene.add
    .particles(0, 0, 'firefly', {
      x: { min: toScreen({ x: land.from.x, y: land.to.y }).x, max: toScreen({ x: land.to.x, y: land.from.y }).x },
      y: { min: toScreen(land.from).y, max: toScreen(land.to).y },
      lifespan: 5000,
      speed: { min: 4, max: 14 },
      alpha: { start: 1, end: 0 },
      frequency: 250,
      blendMode: Phaser.BlendModes.ADD,
    })
    .setDepth(LAYER.lamps)

  const fall = () => {
    const darkness: number = scene.registry.get('darkness') ?? 0
    veil.setAlpha(darkness * DARKEST)
    for (const glow of glows) glow.setAlpha(darkness)
    fireflies.emitting = darkness === 1
  }
  fall()
  scene.registry.events.on('changedata-darkness', fall)
  scene.events.once('shutdown', () => scene.registry.events.off('changedata-darkness', fall))
}
