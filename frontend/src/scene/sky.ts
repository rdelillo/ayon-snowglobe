import * as THREE from 'three'
import { isRaining } from '../model/weather'
import { isStill } from './stillness'
import { copyOf } from '../art/kit'
import { windowsLit } from '../art/rodin'
import { seasonOf } from '../model/season'
import { sway } from './ground'
import type { World } from './world'

/** Clouds fly at this height, under the eye of a player however close they look; there is one for this much ground, within these numbers. */
const [CLOUD_HEIGHT, GROUND_PER_CLOUD, FEWEST_CLOUDS, MOST_CLOUDS] = [6.5, 700, 2, 12]
/** Clouds are kept small and flat: they are there for their shadows, not to hide the map. */
const [CLOUD_SIZE, CLOUD_FLATNESS] = [0.8, 0.6]
/** A cloud is a ring of soft round puffs, white, warmed a little from within: greyer under rain, dim at night. */
const PUFF = new THREE.IcosahedronGeometry(1, 2)
const cloudMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe3d0, emissiveIntensity: 0.3, roughness: 1, transparent: true, opacity: 0.5, depthWrite: false })
const [CLEAR_CLOUD, RAIN_CLOUD] = [new THREE.Color(0xffffff), new THREE.Color(0x9aa0a8)]

/** A soft cloud: a few puffs around its middle, the largest in the middle of the ring, sitting on a flattish bottom. */
function softCloud(index: number): THREE.Object3D {
  const cloud = new THREE.Group()
  const puffs = 5 + (index % 3) * 2
  for (let nth = 0; nth < puffs; nth++) {
    const bearing = (nth / puffs) * Math.PI * 2
    const size = 0.55 + 0.45 * Math.abs(Math.sin(nth * 2.1 + index))
    const puff = new THREE.Mesh(PUFF, cloudMaterial)
    puff.scale.set(size, size * 0.8, size)
    puff.position.set(Math.cos(bearing) * (0.9 + size * 0.4), size * 0.35, Math.sin(bearing) * 0.5)
    cloud.add(puff)
  }
  return cloud
}

/** One airship tours the map this high, this far out from its middle, taking this many seconds a round. */
const [AIRSHIP_HEIGHT, AIRSHIP_REACH, AIRSHIP_ROUND_S] = [5.5, 0.32, 80]
/** A balloon is tied above the map, bobbing this high. */
const BALLOON_HEIGHT = 2.6
/** There is one firefly for this much ground, up to this many. */

/** Snow falls around where the player looks: this many flakes, in a box this wide and this high, at this speed. */
const [FLAKES, SNOW_WIDTH, SNOW_HEIGHT, SNOW_SPEED] = [1500, 70, 22, 1.6]
/** From further than this, flakes are too small to see: none are drawn. */
const SNOW_WITHIN = 120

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
/** Rain: this many drops, falling this fast, in a box as wide and high as the snow's. */
const [DROPS, RAIN_SPEED] = [1400, 14]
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
/** Under each cloud by day, a soft shadow drifts over the land with it. */
const cloudShadow = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.12, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
const [BIG_SHADOW, SMALL_SHADOW] = [2.2, 1.3]

const flakeMaterial = new THREE.PointsMaterial({ toneMapped: false, map: glow('255, 255, 255'), size: 0.45, transparent: true, depthWrite: false })
/** In autumn, without snow, a few leaves drift down instead: fewer, larger, slower, in an autumn orange. */
const [LEAVES, LEAF_SPEED, LEAF_DRIFT] = [300, 0.7, 1.2]
const leafMaterial = new THREE.PointsMaterial({ toneMapped: false, map: glow('255, 140, 40'), size: 0.8, transparent: true, depthWrite: false })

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
 * The sky over the map: the wind sways the trees and pushes clouds, whose shadows cross the ground;
 * at night the lamps glow and fireflies come out.
 */
export function addSky(world: World, { min, max }: THREE.Box3) {
  const [wide, deep] = [max.x - min.x, max.z - min.z]
  // Spread over the map by two numbers that never fall in step.
  const spread = (index: number, height: number) => new THREE.Vector3(min.x + ((index * 0.618) % 1) * wide, height, min.z + ((index * 0.381) % 1) * deep)

  const count = THREE.MathUtils.clamp(Math.round((wide * deep) / GROUND_PER_CLOUD), FEWEST_CLOUDS, MOST_CLOUDS)
  const clouds = Array.from({ length: count }, (_, index) => {
    const cloud = world.add(softCloud(index))
    cloud.position.copy(spread(index, CLOUD_HEIGHT + (index % 3) * 0.5))
    // Wide and flat, as seen from above; the small ones smaller.
    const size = CLOUD_SIZE * (index % 2 ? 0.6 : 0.85)
    cloud.scale.set(size, size * CLOUD_FLATNESS * 1.4, size)
    return cloud
  })
  // An airship tours the map, a balloon bobs above it: they come from the same workshops as the village.
  const middle = new THREE.Vector3((min.x + max.x) / 2, 0, (min.z + max.z) / 2)
  const reach = AIRSHIP_REACH * Math.min(wide, deep)
  const airship = world.add(copyOf('airship'))
  const balloon = world.add(copyOf('balloon'))
  balloon.position.copy(spread(7, BALLOON_HEIGHT))
  const shadows = clouds.map((_, index) => {
    const shadow = world.add(new THREE.Mesh(new THREE.CircleGeometry(index % 2 ? SMALL_SHADOW : BIG_SHADOW, 20).rotateX(-Math.PI / 2), cloudShadow))
    shadow.scale.z = 0.7
    return shadow
  })

  // The same box of flakes twice, one above the other: both slide down by one box, then start again, and nothing shows.
  const noise = (index: number, salt: number) => (Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453) % 1
  const flakes = Array.from({ length: FLAKES }, (_, index) => {
    return new THREE.Vector3((noise(index, 1) * SNOW_WIDTH) / 2, Math.abs(noise(index, 2)) * SNOW_HEIGHT, (noise(index, 3) * SNOW_WIDTH) / 2)
  })
  const box = new THREE.BufferGeometry().setFromPoints(flakes)
  const [lower, upper] = [new THREE.Points(box, flakeMaterial), new THREE.Points(box, flakeMaterial)]
  upper.position.y = SNOW_HEIGHT
  const snow = world.add(new THREE.Group().add(lower, upper))
  // The leaves are the first flakes of the same box, drawn in their own colour.
  const leafBox = new THREE.BufferGeometry().setFromPoints(flakes.slice(0, LEAVES))
  const [lowLeaves, highLeaves] = [new THREE.Points(leafBox, leafMaterial), new THREE.Points(leafBox, leafMaterial)]
  highLeaves.position.y = SNOW_HEIGHT
  const leaves = world.add(new THREE.Group().add(lowLeaves, highLeaves))
  const isAutumn = seasonOf(new Date()) === 'autumn'
  const drift = new THREE.Vector3()
  // Rain: streaks in the same kind of box as the snow, twice over, falling fast.
  const shower = new THREE.BufferGeometry().setFromPoints(flakes.slice(0, DROPS))
  const [lowRain, highRain] = [new THREE.Points(shower, rainMaterial), new THREE.Points(shower, rainMaterial)]
  highRain.position.y = SNOW_HEIGHT
  const rain = world.add(new THREE.Group().add(lowRain, highRain))
  // Whether it rains is asked of the clock once in a while: it changes by the hour.
  let [isRainy, askedAt] = [false, -Infinity]

  world.onFrame((running, delta) => {
    // Kept still, the weather hangs in the air as it was: nothing falls, drifts or sways.
    const seconds = isStill() ? 0 : running
    const wind = windAt(seconds)
    snow.visible = world.isSnowing && world.distance < SNOW_WITHIN
    if (running - askedAt > 10 || askedAt > running) [isRainy, askedAt] = [isRaining(new Date()), running]
    // Rain comes and goes over a few seconds; never under snow, nor over an hour replayed, whose light is not the clock's.
    const isWet = isRainy && !world.isSnowing && !world.isLightHeld
    world.wetness = THREE.MathUtils.clamp(world.wetness + (isWet ? delta : -delta) / RAIN_FADE_S, 0, 1)
    rainMaterial.opacity = world.wetness * (1 - 0.7 * world.darkness)
    rain.visible = world.wetness > 0 && world.distance < SNOW_WITHIN
    if (rain.visible) rain.position.copy(world.lookedAt).setY(-((seconds * RAIN_SPEED) % SNOW_HEIGHT))
    snow.position.copy(world.lookedAt).setY(-((seconds * SNOW_SPEED) % SNOW_HEIGHT))
    leaves.visible = isAutumn && !world.isSnowing && world.distance < SNOW_WITHIN
    // They fall slowly and drift with the wind, swaying a little.
    leaves.position.copy(world.lookedAt).add(drift.set(Math.sin(seconds * 0.7) * LEAF_DRIFT * wind, 0, 0)).setY(-((seconds * LEAF_SPEED) % SNOW_HEIGHT))
    sway.uTime.value = seconds
    sway.uWind.value = wind
    clouds.forEach((cloud, index) => {
      if (!isStill()) cloud.position.x += (0.15 + 0.4 * wind) * delta
      if (cloud.position.x > max.x + 3) cloud.position.x = min.x - 3
      shadows[index].position.set(cloud.position.x, 0.04, cloud.position.z)
    })
    // Kept still, they hang where they were at the start.
    {
      const round = (seconds / AIRSHIP_ROUND_S) * Math.PI * 2
      airship.position.set(middle.x + Math.cos(round) * reach, AIRSHIP_HEIGHT + Math.sin(seconds * 0.5) * 0.2, middle.z + Math.sin(round) * reach)
      // It heads along its round: the model faces +z, the round turns anticlockwise seen from above.
      airship.rotation.y = -round
      balloon.position.y = BALLOON_HEIGHT + Math.sin(seconds * 0.8) * 0.25
      balloon.rotation.y = Math.sin(seconds * 0.3) * 0.3
    }
    // Clouds grey under rain and dim at night; windows light up as night falls.
    cloudMaterial.color.copy(CLEAR_CLOUD).lerp(RAIN_CLOUD, world.wetness)
    cloudMaterial.emissiveIntensity = 0.3 * (1 - world.darkness)
    windowsLit.value = world.darkness
    // A cloud casts its shadow by day, and a darker one under rain.
    cloudShadow.visible = world.darkness < 0.5
    cloudShadow.opacity = THREE.MathUtils.lerp(0.12, 0.2, world.wetness)
    // By day the lamps are not drawn at all.
    lampMaterial.visible = world.darkness > 0
    lampMaterial.opacity = 0.55 * world.darkness
    // Garlands show by day and shine at night.
    bulbMaterial.size = BULB_SIZE * (1 + 0.6 * world.darkness)
  })
}

/** A sea of mist lies this high: over the roofs and the trees. Its inner edge thins out over this distance. */
const MIST_HEIGHT = 3.6
export const [MIST_EDGE, MIST_REACH] = [7, 4000]

/**
 * A sea of mist around a clearing: from the village, the edge of the map is out of sight.
 * A flat ring over the roofs, of the colour of the sky, clear at its inner edge and thick a little further out.
 */
export function addMist(world: World, centre: THREE.Vector3, radius: number) {
  const [SIDES, rings] = [48, [radius, radius + MIST_EDGE, MIST_REACH]]
  const [points, shades, faces]: [number[], number[], number[]] = [[], [], []]
  rings.forEach((reach, ring) => {
    for (let side = 0; side < SIDES; side++) {
      const bearing = (side / SIDES) * Math.PI * 2
      points.push(Math.cos(bearing) * reach, 0, Math.sin(bearing) * reach)
      // White, and as thick as the ring is far out: nothing at the inner edge.
      shades.push(1, 1, 1, ring === 0 ? 0 : 1)
      if (ring === 0) continue
      const [here, next] = [ring * SIDES + side, ring * SIDES + ((side + 1) % SIDES)]
      faces.push(here - SIDES, next - SIDES, here, next - SIDES, next, here)
    }
  })
  const shape = new THREE.BufferGeometry()
  shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  shape.setAttribute('color', new THREE.Float32BufferAttribute(shades, 4))
  shape.setIndex(faces)
  const veil = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide })
  const mist = world.add(new THREE.Mesh(shape, veil))
  mist.position.copy(centre).setY(MIST_HEIGHT)
  mist.renderOrder = 2
  // The mist is of the colour of the sky, whatever the hour.
  world.onFrame(() => veil.color.copy(world.skyColor))
}
