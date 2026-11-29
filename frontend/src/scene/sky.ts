import * as THREE from 'three'
import { isRaining } from '../model/weather'
import { isStill } from './stillness'
import { nightfall, windowsLit } from '../art/rodin'
import { sway } from './ground'
import { glassOver, type Dome } from './globe'
import type { World } from './world'

/**
 * Snow swirls slowly inside the glass, as in a globe that was shaken a while ago: this many flakes while it snows, and
 * not one at any other time; falling this fast, turning about the middle this fast, come or gone in this many seconds.
 */
const [FLAKES, SNOW_SPEED, SWIRL] = [2600, 1.1, 0.035]
/** The snow comes in over this long, and is gone this fast when it is stopped: by the clock, not by the pictures drawn. */
const [SNOW_IN_S, SNOW_OUT_S] = [2, 0.6]
/**
 * Arriving, the globe is shaken: all the flakes swirl. Once the camera has landed they settle, over this long, to this
 * share of them: enough to snow, not a blizzard over the snowglobe.
 */
const [SETTLE_S, SETTLED] = [4, 0.15]
/** When a machine is drawn fewer flakes, or more again, their share changes by this much a second at most. */
const SHARE_A_SECOND = 0.05
/** What falls stays this far inside the glass. */
const INSIDE = 0.95

/** The wind blows eastwards, in gusts: from 0 (still air) to 1. */
export function windAt(seconds: number): number {
  return 0.5 + 0.5 * Math.sin(seconds / 3.1) * Math.sin(seconds / 1.7 + 1)
}

/** A soft round glow of a colour ('red, green, blue'), gone at its edge; this bright in the middle, and a third of the way out. */
export function glow(color: string, [middle, third] = [0.9, 0.6]): THREE.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')!
  const fade = context.createRadialGradient(32, 32, 0, 32, 32, 32)
  fade.addColorStop(0, `rgba(${color}, ${middle})`)
  fade.addColorStop(0.35, `rgba(${color}, ${third})`)
  fade.addColorStop(1, `rgba(${color}, 0)`)
  context.fillStyle = fade
  context.fillRect(0, 0, 64, 64)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

// Made once and shared by every lamp and snowflake. Lights keep the colour they are given, whatever the exposure.
// Lights are added to the picture: the haze, which would add the colour of the sky to them, leaves them alone.
// A glow is light, not a thing: nothing hides it, or the ground would cut it in a straight line. It shows faintly through what stands before it.
// A point's size is measured for a wide camera: ours is narrow, and shows it four times smaller. This glow is 1.7 wide:
// a small pool of candlelight with a soft heart, faint enough to leave what it lights its own colours.
const lampMaterial = new THREE.PointsMaterial({ toneMapped: false, map: glow('255, 196, 128', [0.7, 0.22]), size: 7, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false })
/** How bright a lamp glows in the middle of the night. */
const LAMP_GLOW = 0.55
/** Rain: this many drops, falling this fast, straight down from the glass. */
const [DROPS, RAIN_SPEED] = [1400, 14]
/** By day the windows are lit this much: a snow globe under glass, in a dark room, always has someone at home. */
const WINDOWS_BY_DAY = 0.25
/** Rain sets in, and stops, over this many seconds. */
const RAIN_FADE_S = 4
/** A drop is a streak: a thin upright stroke, fading at both ends. */
const rainMaterial = new THREE.PointsMaterial({
  toneMapped: false,
  map: (() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 32, height: 32 })
    const pen = canvas.getContext('2d')!
    const fade = pen.createLinearGradient(0, 0, 0, 32)
    fade.addColorStop(0, 'rgba(200, 225, 245, 0)')
    fade.addColorStop(0.5, 'rgba(215, 235, 250, 1)')
    fade.addColorStop(1, 'rgba(200, 225, 245, 0)')
    pen.fillStyle = fade
    pen.fillRect(14, 0, 4, 32)
    return new THREE.CanvasTexture(canvas)
  })(),
  size: 2.2,
  transparent: true,
  depthWrite: false,
})
const flakeMaterial = new THREE.PointsMaterial({ toneMapped: false, map: glow('255, 255, 255'), size: 0.5, transparent: true, depthWrite: false })

/** A lamp at each of the points: a warm glow that shows as night falls. All are drawn together. */
export function addLamps(world: World, points: THREE.Vector3[]) {
  world.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(points), lampMaterial))
}

/**
 * The weather under the glass, and nowhere else: the wind sways the trees, snow swirls slowly while it snows; rain falls
 * now and then; at night the lamps glow and the windows light up.
 */
export function addSky(world: World, dome: Dome) {
  // Each flake and each drop has its own place over the ground, and its own moment to start again from the glass.
  const noise = (index: number, salt: number) => Math.abs((Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453) % 1)
  const falling = Array.from({ length: FLAKES }, (_, index) => {
    const reach = dome.ground * INSIDE * Math.sqrt(noise(index, 1))
    return { reach, bearing: noise(index, 2) * Math.PI * 2, start: noise(index, 3), pace: 0.6 + 0.8 * noise(index, 4), top: glassOver(dome, reach) * INSIDE }
  })
  /** Where each of the first `count` falls from the glass to the ground at `speed`, turning about the middle at `swirl`. */
  const fall = (points: THREE.Points, count: number, seconds: number, speed: number, swirl: number) => {
    const places = points.geometry.attributes.position as THREE.BufferAttribute
    for (let index = 0; index < count; index++) {
      const { reach, bearing, start, pace, top } = falling[index]
      const fallen = (start + (seconds * speed * pace) / top) % 1
      const turned = bearing + seconds * swirl * pace
      // A flake wanders a little on its way down.
      const wander = swirl ? Math.sin(seconds * 0.4 * pace + index) * 0.6 : 0
      // Never past the glass.
      const out = Math.min(reach + wander, dome.ground * INSIDE)
      places.setXYZ(index, Math.cos(turned) * out, top * (1 - fallen), Math.sin(turned) * out)
    }
    places.needsUpdate = true
    points.geometry.setDrawRange(0, count)
  }
  const scatter = (count: number, material: THREE.Material) => {
    const points = world.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3)), material))
    // They are all over the globe: always in view.
    points.frustumCulled = false
    points.position.copy(dome.centre)
    return points
  }
  const [snow, rain] = [scatter(FLAKES, flakeMaterial), scatter(DROPS, rainMaterial)]
  // Whether it rains is asked of the clock once in a while: it changes by the hour.
  let [isRainy, askedAt] = [false, -Infinity]
  /** How much of the snow is in the air: none without the snow, all of it a moment after it is asked for. */
  let flurry = 0
  /** The share of the flakes in the air: all of them while arriving, fewer once settled. */
  let density = 1
  /** The share of them this machine draws (see model/quality.ts): it follows what is asked slowly, a few flakes at a time, never at once. */
  let share = world.snowShare
  let last = performance.now()

  world.onFrame((running, delta) => {
    // Kept still, the weather hangs in the air as it was: nothing falls, drifts or sways.
    const seconds = isStill() ? 0 : running
    const wind = windAt(seconds)
    if (running - askedAt > 10 || askedAt > running) [isRainy, askedAt] = [isRaining(new Date()), running]
    // Rain comes and goes over a few seconds; never under snow, nor over an hour replayed, whose light is not the clock's.
    const isWet = isRainy && !world.isSnowing && !world.isLightHeld
    world.wetness = THREE.MathUtils.clamp(world.wetness + (isWet ? delta : -delta) / RAIN_FADE_S, 0, 1)
    rainMaterial.opacity = world.wetness * (1 - 0.7 * world.darkness)
    rain.visible = world.wetness > 0
    if (rain.visible) fall(rain, DROPS, seconds, RAIN_SPEED, 0)
    // Without the snow there is not a flake in the air: the last ones fade as it stops, with the rain if any is left.
    // By the clock: a slow screen does not keep the snow in the air longer.
    const now = performance.now()
    const elapsed = Math.min(1, (now - last) / 1000)
    last = now
    flurry = THREE.MathUtils.clamp(flurry + (world.isSnowing ? elapsed / SNOW_IN_S : -elapsed / SNOW_OUT_S), 0, 1)
    density = world.isArriving ? 1 : Math.max(SETTLED, density - (elapsed * (1 - SETTLED)) / SETTLE_S)
    snow.visible = flurry > 0
    flakeMaterial.opacity = flurry * (1 - world.wetness) * (1 - 0.4 * world.darkness)
    share += THREE.MathUtils.clamp(world.snowShare - share, -elapsed * SHARE_A_SECOND, elapsed * SHARE_A_SECOND)
    if (snow.visible) fall(snow, Math.round(FLAKES * density * share), seconds, SNOW_SPEED, SWIRL)
    sway.uTime.value = seconds
    sway.uWind.value = wind
    // The windows are lit a little at any hour, in the dark of the room, and fully as night falls.
    windowsLit.value = Math.max(WINDOWS_BY_DAY, world.darkness)
    nightfall.value = world.darkness
    // By day the lamps are not drawn at all.
    lampMaterial.visible = world.darkness > 0
    lampMaterial.opacity = LAMP_GLOW * world.darkness
  })
}
