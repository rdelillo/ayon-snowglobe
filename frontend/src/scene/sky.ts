import * as THREE from 'three'
import { isRaining } from '../model/weather'
import { isStill } from './stillness'
import { windowsLit } from '../art/rodin'
import { sway } from './ground'
import { glassOver, type Dome } from './globe'
import type { World } from './world'

/**
 * Snow swirls slowly inside the glass, as in a globe that was shaken a while ago: this many flakes when it snows, this
 * share of them at any other time; falling this fast, turning about the middle this fast.
 */
const [FLAKES, FEW_FLAKES, SNOW_SPEED, SWIRL] = [2600, 0.25, 1.1, 0.035]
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

// Made once and shared by every lamp, firefly and snowflake. Lights keep the colour they are given, whatever the exposure.
// Lights are added to the picture: the haze, which would add the colour of the sky to them, leaves them alone.
// A glow is light, not a thing: nothing hides it, or the ground would cut it in a straight line. It shows faintly through what stands before it.
// A point's size is measured for a wide camera: ours is narrow, and shows it four times smaller. This glow is 2.7 wide,
// and faint enough to leave what it lights its own colours.
const lampMaterial = new THREE.PointsMaterial({ toneMapped: false, map: glow('255, 190, 110', [0.8, 0.4]), size: 11, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false })
/** Rain: this many drops, falling this fast, straight down from the glass. */
const [DROPS, RAIN_SPEED] = [1400, 14]
/** By day the windows are lit this much: a village under glass, in a dark room, always has someone at home. */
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

/** The bulbs of a garland are white lights, each tinted with its own colour; they show by day and shine at night. */
const BULB_SIZE = 0.7
const bulbMaterial = new THREE.PointsMaterial({ toneMapped: false, map: glow('255, 255, 255'), size: BULB_SIZE, vertexColors: true, transparent: true, depthWrite: false })
const BULB_COLORS = [0xff4d3d, 0xffd23d, 0x4dd06a, 0x4d9dff].map((color) => new THREE.Color(color))
/** A garland hangs this high in a ring this wide around a point, in six swags of this many bulbs. */
const [GARLAND_HEIGHT, GARLAND_RADIUS, BULBS_PER_SPAN] = [1.5, 2.6, 7]
const stringMaterial = new THREE.LineBasicMaterial({ color: 0x3d2a1a })

/** A garland of coloured bulbs strung in a ring around each of the points, in six swags hung between poles. */
export function addGarlands(world: World, centres: THREE.Vector3[]) {
  const [points, colors, strings]: [THREE.Vector3[], number[], THREE.Vector3[]] = [[], [], []]
  for (const centre of centres) {
    const first = points.length
    for (let bulb = 0; bulb < 6 * BULBS_PER_SPAN; bulb++) {
      const [bearing, along] = [(bulb / (6 * BULBS_PER_SPAN)) * Math.PI * 2, (bulb % BULBS_PER_SPAN) / BULBS_PER_SPAN]
      const sag = 0.3 * Math.sin(along * Math.PI)
      points.push(new THREE.Vector3(centre.x + Math.cos(bearing) * GARLAND_RADIUS, GARLAND_HEIGHT - sag, centre.z + Math.sin(bearing) * GARLAND_RADIUS))
      colors.push(...BULB_COLORS[bulb % BULB_COLORS.length].toArray())
    }
    // The string runs from bulb to bulb, round to the first; where two swags meet, a pole holds it up.
    for (let bulb = 0; bulb < 6 * BULBS_PER_SPAN; bulb++) {
      const [here, next] = [points[first + bulb], points[first + ((bulb + 1) % (6 * BULBS_PER_SPAN))]]
      strings.push(here, next)
      if (bulb % BULBS_PER_SPAN === 0) strings.push(here, here.clone().setY(0))
    }
  }
  world.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(strings), stringMaterial))
  const garlands = new THREE.BufferGeometry().setFromPoints(points).setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  world.add(new THREE.Points(garlands, bulbMaterial))
}

/** A lamp at each of the points: a warm glow that shows as night falls. All are drawn together. */
export function addLamps(world: World, points: THREE.Vector3[]) {
  world.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(points), lampMaterial))
}

/**
 * The weather under the glass: the wind sways the trees, snow swirls slowly, thick when it snows; rain falls now and
 * then; at night the lamps glow and the windows light up.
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
      places.setXYZ(index, Math.cos(turned) * (reach + wander), top * (1 - fallen), Math.sin(turned) * (reach + wander))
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
    // Under rain the few flakes of the globe melt away.
    snow.visible = world.wetness < 1
    flakeMaterial.opacity = (1 - world.wetness) * (1 - 0.4 * world.darkness)
    if (snow.visible) fall(snow, world.isSnowing ? FLAKES : Math.round(FLAKES * FEW_FLAKES), seconds, SNOW_SPEED, SWIRL)
    sway.uTime.value = seconds
    sway.uWind.value = wind
    // The windows are lit a little at any hour, in the dark of the room, and fully as night falls.
    windowsLit.value = Math.max(WINDOWS_BY_DAY, world.darkness)
    // By day the lamps are not drawn at all.
    lampMaterial.visible = world.darkness > 0
    lampMaterial.opacity = 0.55 * world.darkness
    // Garlands show by day and shine at night.
    bulbMaterial.size = BULB_SIZE * (1 + 0.6 * world.darkness)
  })
}
