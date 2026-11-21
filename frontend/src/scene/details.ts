import * as THREE from 'three'
import { Crowd, heightOf, snowfall, toWorld } from '../art/kit'
import { distance, hexOf, keyOf, neighbours, noise, step, type Hex, type VillageLayout } from '../model/layout'
import { swaying } from './ground'
import { glow } from './sky'
import type { World } from './world'

// What makes the village lived in and the land alive: the small things of the streets and the river, birds, butterflies,
// a fish now and then, a cascade. All drawn in two crowds and a handful of meshes, moved by a few cheap lines a frame.

/** What lies about beside a street: one of these on a side of grass, now and then. */
const CLUTTER = ['barrel', 'crate_A_small', 'crate_B_small', 'crate_long_A', 'sack', 'bucket_water', 'bucket_empty', 'wheelbarrow', 'resource_lumber', 'resource_stone', 'pallet']
/** The share of a street's sides of grass that has something lying there. */
const CLUTTERED = 0.2
/** On a hexagon of river: the share with water lilies, with reeds by a bank; on its banks, the share with a rock. */
const [LILIES, REEDS, BANK_ROCKS] = [0.35, 0.45, 0.12]
const FLAGS = ['flag_blue', 'flag_green', 'flag_red', 'flag_yellow']
/** A flock flies round the village this high, this many birds; this many butterflies over its grass, by day, without snow. */
const [FLIGHT_HEIGHT, BIRDS, BUTTERFLIES] = [6.5, 7, 14]
/** On summer nights, this many fireflies over the river and the meadows by the village, from May to September. */
const [FIREFLIES, FIREFLY_MONTHS] = [40, [4, 5, 6, 7, 8]]
/** A fish jumps out of the river about this often, in seconds. */
const FISH_EVERY = 5
/** The cascade's rock is drawn this much smaller than the pack's mountain. */
const CASCADE_ROCK = 0.85

/** Where the cascade falls: a bank, kept clear of trees, and the reach of river below it. */
export interface Cascade {
  bank: Hex
  river: Hex
}

/** A point on a hexagon, `share` of the way to its neighbour in `direction`, moved `aside` along their common side. */
function towards(hex: Hex, direction: number, share: number, aside = 0): THREE.Vector3 {
  const [at, next] = [toWorld(hex), toWorld(step(hex, direction))]
  const way = next.clone().sub(at)
  return at.add(way.clone().multiplyScalar(share)).add(new THREE.Vector3(-way.z, 0, way.x).normalize().multiplyScalar(aside))
}

/**
 * Where the cascade falls: from the bank of a straight reach of the river, the nearest the village out of it, never by the
 * bridge, `within` of the church. Nothing if no reach will do.
 */
export function cascadeOf({ tiles, rivers, village }: VillageLayout, within: number): Cascade | undefined {
  const reaches = [...rivers]
    .filter(([key, ways]) => tiles.get(key) === 'river' && ways.length === 2 && (ways[0] + 3) % 6 === ways[1])
    .map(([key]) => hexOf(key))
    .filter((hex) => toWorld(hex).length() < within && distance(hex, village.bridge) >= 3 && distance(hex, village.church) > village.reach)
    .sort((one, other) => distance(one, village.church) - distance(other, village.church))
  for (const river of reaches) {
    const bank = [1, 2, 4, 5].map((direction) => step(river, direction)).find((hex) => (tiles.get(keyOf(hex)) ?? 'grass') === 'grass')
    if (bank) return { bank, river }
  }
  return undefined
}

/** Lay the small things of the village and its river, and set its creatures going: `within` of the church, as the land. */
export function scatterDetails(world: World, layout: VillageLayout, within: number, cascade?: Cascade) {
  const { tiles, village } = layout
  const groundAt = (hex: Hex) => tiles.get(keyOf(hex)) ?? 'grass'
  const [things, swayers] = [new Crowd(true), new Crowd(false, swaying())]

  for (const [key, ground] of tiles) {
    const hex = hexOf(key)
    if (toWorld(hex).length() >= within) continue
    if (ground === 'road' && distance(hex, village.church) <= village.reach) {
      // Beside a street, on its edge of grass: never in a doorway.
      neighbours(hex).forEach((next, direction) => {
        if (groundAt(next) !== 'grass' || noise(hex, 20 + direction) >= CLUTTERED) return
        const name = CLUTTER[Math.floor(noise(hex, 30 + direction) * CLUTTER.length)]
        things.add(name, towards(hex, direction, 0.42, (noise(hex, 40 + direction) - 0.5) * 0.6), noise(hex, 50 + direction) * 6, 0.9)
      })
    } else if (ground === 'river') {
      if (noise(hex, 21) < LILIES) things.add(noise(hex, 22) < 0.5 ? 'waterlily_A' : 'waterlily_B', toWorld(hex).add(new THREE.Vector3(noise(hex, 23) - 0.5, 0, noise(hex, 24) - 0.5)), noise(hex, 25) * 6, 1.5)
      const banks = neighbours(hex).flatMap((next, direction) => (groundAt(next) === 'grass' ? [direction] : []))
      if (banks.length && noise(hex, 26) < REEDS) {
        const bank = banks[Math.floor(noise(hex, 27) * banks.length)]
        swayers.add(`waterplant_${'ABC'[Math.floor(noise(hex, 28) * 3)]}`, towards(hex, bank, 0.4, (noise(hex, 29) - 0.5) * 0.8), noise(hex, 30) * 6, 1.4)
      }
      for (const bank of banks) {
        if (noise(hex, 60 + bank) < BANK_ROCKS) things.add(`rock_single_${'ABCDE'[Math.floor(noise(hex, 70 + bank) * 5)]}`, towards(hex, bank, 0.55, (noise(hex, 80 + bank) - 0.5) * 0.6), noise(hex, 90 + bank) * 6, 0.6)
      }
    }
  }
  // A flag on each small square, at its edge.
  village.squares.forEach((square, nth) => swayers.add(FLAGS[nth % FLAGS.length], towards(square, Math.floor(noise(square, 31) * 6), 0.35), noise(square, 32) * 6))
  if (cascade) things.add('mountain_A_grass', toWorld(cascade.bank), noise(cascade.bank, 33) * 6, CASCADE_ROCK)
  world.add(things.build())
  world.add(swayers.build())

  if (cascade) pourCascade(world, cascade)
  flock(world, village.reach)
  flutter(world, layout)
  jumpingFish(world, layout, within)
  fireflies(world, layout, within)
}

/** Fireflies blink over the river and the grass near the village, on summer nights. */
function fireflies(world: World, { tiles, village }: VillageLayout, within: number) {
  if (!FIREFLY_MONTHS.includes(new Date().getMonth())) return
  const near = [...tiles]
    .filter(([key, ground]) => (ground === 'river' || ground === 'grass') && toWorld(hexOf(key)).length() < within && distance(hexOf(key), village.church) <= village.reach + 3)
    .map(([key]) => toWorld(hexOf(key)))
  if (!near.length) return
  const homes = Array.from({ length: FIREFLIES }, (_, nth) => near[Math.floor(noise({ q: nth, r: 11 }) * near.length)])
  const geometry = new THREE.BufferGeometry()
  const positions = new Float32Array(FIREFLIES * 3)
  const colors = new Float32Array(FIREFLIES * 3)
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  // Additive: a firefly with its light off is not there at all.
  const material = new THREE.PointsMaterial({ map: glow('210, 255, 120'), size: 0.7, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  const swarm = world.add(new THREE.Points(geometry, material))
  swarm.frustumCulled = false
  world.onFrame((seconds) => {
    swarm.visible = world.darkness > 0.45 && snowfall.value === 0
    if (!swarm.visible) return
    homes.forEach((home, nth) => {
      const t = seconds * 0.35 + nth * 2.1
      positions.set([home.x + Math.sin(t) * 0.8, 0.3 + 0.25 * Math.sin(t * 1.7), home.z + Math.cos(t * 0.8) * 0.8], nth * 3)
      // Each lights up now and then, for a moment.
      const light = Math.max(0, Math.sin(seconds * 1.3 + nth * 4.7)) ** 3
      colors.set([light, light, light], nth * 3)
    })
    geometry.attributes.position.needsUpdate = geometry.attributes.color.needsUpdate = true
  })
}

/** The cascade: a ribbon of water running down from the rock into the river, froth and spray at its foot. */
function pourCascade(world: World, { bank, river }: Cascade) {
  const top = toWorld(bank).lerp(toWorld(river), 0.2).setY(heightOf('mountain_A_grass') * CASCADE_ROCK * 0.62)
  const foot = toWorld(bank).lerp(toWorld(river), 0.5).setY(0.04)
  const across = new THREE.Vector3(foot.z - top.z, 0, top.x - foot.x).normalize().multiplyScalar(0.24)
  const wider = across.clone().multiplyScalar(1.4)
  const ribbon = new THREE.BufferGeometry().setFromPoints([top.clone().add(across), top.clone().sub(across), foot.clone().add(wider), foot.clone().sub(wider)])
  ribbon.setIndex([0, 2, 1, 1, 2, 3]).setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2))
  // Streaks of white on a light blue, running down: the water falling.
  const canvas = Object.assign(document.createElement('canvas'), { width: 16, height: 64 })
  const paint = canvas.getContext('2d')!
  paint.fillStyle = '#9fdcf5'
  paint.fillRect(0, 0, 16, 64)
  for (let streak = 0; streak < 14; streak++) {
    paint.fillStyle = `rgba(255,255,255,${0.5 + 0.5 * noise({ q: streak, r: 1 })})`
    paint.fillRect(Math.floor(noise({ q: streak, r: 2 }) * 14), Math.floor(noise({ q: streak, r: 3 }) * 64), 2, 10 + noise({ q: streak, r: 4 }) * 14)
  }
  const water = new THREE.CanvasTexture(canvas)
  water.wrapT = THREE.RepeatWrapping
  water.colorSpace = THREE.SRGBColorSpace
  world.add(new THREE.Mesh(ribbon, new THREE.MeshBasicMaterial({ map: water, transparent: true, opacity: 0.92, side: THREE.DoubleSide })))
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })
  const froth = world.add(new THREE.Mesh(new THREE.CircleGeometry(0.32, 14).rotateX(-Math.PI / 2), white))
  froth.position.copy(foot).setY(0.05)
  const drops = Array.from({ length: 6 }, (_, nth) => world.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.05 + 0.02 * (nth % 3)), white)))
  world.onFrame((seconds, delta) => {
    water.offset.y += delta * 1.6
    froth.scale.setScalar(1 + 0.08 * Math.sin(seconds * 6))
    drops.forEach((drop, nth) => {
      const age = (seconds * 1.3 + nth / drops.length) % 1
      const angle = nth * 1.05
      drop.position.set(foot.x + Math.cos(angle) * 0.3 * age, 0.05 + Math.sin(age * Math.PI) * 0.28, foot.z + Math.sin(angle) * 0.3 * age)
    })
  })
}

/** A small body with two wings that beat about its middle: a bird, or a butterfly. */
function winged(color: number, span: number): { body: THREE.Group; wings: THREE.Mesh[] } {
  const shape = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, -span * 0.3), new THREE.Vector3(0, 0, span * 0.3), new THREE.Vector3(span, 0, 0)])
  const material = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
  const wings = [new THREE.Mesh(shape, material), new THREE.Mesh(shape, material)]
  wings[1].rotation.y = Math.PI
  return { body: new THREE.Group().add(...wings), wings }
}

/** A flock of birds wheels round the village, high above its roofs, by day. */
function flock(world: World, reach: number) {
  const birds = Array.from({ length: BIRDS }, (_, nth) => ({ ...winged(0x3a3a46, 0.22), lag: nth * 0.09, height: (nth % 3) * 0.35, wide: (nth % 2) * 0.6 }))
  for (const { body } of birds) world.add(body)
  const radius = Math.max(5, reach * 2)
  world.onFrame((seconds) => {
    const isDay = world.darkness < 0.6
    for (const { body, wings, lag, height, wide } of birds) {
      body.visible = isDay
      if (!isDay) continue
      // A slow loop round the church, drifting in and out, each bird a little behind the one before.
      const angle = seconds * 0.12 - lag
      const round = radius + wide + Math.sin(seconds * 0.05) * 3
      body.position.set(Math.cos(angle) * round, FLIGHT_HEIGHT + height + Math.sin(seconds * 0.7 + lag * 9) * 0.25, Math.sin(angle) * round)
      body.rotation.y = -angle
      const beat = Math.sin(seconds * 9 + lag * 20) * 0.6
      wings[0].rotation.z = beat
      wings[1].rotation.z = -beat
    }
  })
}

/** Butterflies flit over the grass of the village, by day and when there is no snow. */
function flutter(world: World, { tiles, village }: VillageLayout) {
  const meadows = [...tiles].filter(([key, ground]) => ground === 'grass' && distance(hexOf(key), village.church) <= village.reach).map(([key]) => toWorld(hexOf(key)))
  if (!meadows.length) return
  const colors = [0xffd75e, 0xffffff, 0xff9cc2, 0x9fd8ff, 0xffa04a]
  const butterflies = Array.from({ length: BUTTERFLIES }, (_, nth) => ({ ...winged(colors[nth % colors.length], 0.07), home: meadows[Math.floor(noise({ q: nth, r: 7 }) * meadows.length)], phase: nth * 1.7 }))
  for (const { body } of butterflies) world.add(body)
  world.onFrame((seconds) => {
    const isOut = world.darkness < 0.5 && snowfall.value === 0
    for (const { body, wings, home, phase } of butterflies) {
      body.visible = isOut
      if (!isOut) continue
      const t = seconds * 0.6 + phase
      body.position.set(home.x + Math.sin(t) * 0.7 + Math.sin(t * 2.3) * 0.2, 0.35 + 0.15 * Math.sin(t * 3.1), home.z + Math.cos(t * 0.8) * 0.7)
      body.rotation.y = t
      const beat = Math.sin(seconds * 22 + phase) * 1.1
      wings[0].rotation.z = beat
      wings[1].rotation.z = -beat
    }
  })
}

/** Now and then a fish leaps out of the river near the village, in an arc, and a ring spreads where it falls back. */
function jumpingFish(world: World, { tiles, village }: VillageLayout, within: number) {
  const waters = [...tiles]
    .filter(([key, ground]) => ground === 'river' && toWorld(hexOf(key)).length() < within && distance(hexOf(key), village.church) <= village.reach + 6)
    .map(([key]) => toWorld(hexOf(key)))
  if (!waters.length) return
  const fish = world.add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6).scale(1, 0.7, 2.4), new THREE.MeshStandardMaterial({ color: 0xc0ccd4, metalness: 0.4, roughness: 0.4 })))
  const ringLook = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true })
  const ring = world.add(new THREE.Mesh(new THREE.RingGeometry(0.08, 0.11, 20).rotateX(-Math.PI / 2), ringLook))
  fish.visible = ring.visible = false
  let [leap, next, landed] = [-1, FISH_EVERY, -1]
  let [from, to] = [new THREE.Vector3(), new THREE.Vector3()]
  world.onFrame((seconds) => {
    if (leap < 0 && seconds > next && !document.hidden) {
      const water = waters[Math.floor(Math.random() * waters.length)]
      const heading = Math.random() * Math.PI * 2
      const half = new THREE.Vector3(Math.cos(heading) * 0.25, 0, Math.sin(heading) * 0.25)
      ;[from, to] = [water.clone().add(half), water.clone().sub(half)]
      leap = seconds
      fish.visible = true
    }
    if (leap >= 0) {
      const age = (seconds - leap) / 0.7
      if (age >= 1) {
        ;[leap, landed, next] = [-1, seconds, seconds + FISH_EVERY * (0.5 + Math.random())]
        fish.visible = false
        ring.position.copy(to).setY(0.06)
      } else {
        fish.position.lerpVectors(from, to, age).setY(0.02 + Math.sin(age * Math.PI) * 0.4)
        fish.lookAt(to.x, fish.position.y + Math.cos(age * Math.PI) * 0.4, to.z)
      }
    }
    // Where it fell back, a ring spreads and fades.
    const spread = landed >= 0 ? (seconds - landed) / 1.2 : 1
    ring.visible = spread < 1
    if (ring.visible) {
      ring.scale.setScalar(1 + spread * 3)
      ringLook.opacity = 0.8 * (1 - spread)
    }
  })
}
