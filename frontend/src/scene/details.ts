import * as THREE from 'three'
import { Crowd, heightOf, snowfall, toWorld } from '../art/kit'
import { distance, hexOf, keyOf, neighbours, noise, step, type Hex, type VillageLayout } from '../model/layout'
import { isWinding, swaying } from './ground'
import { glow } from './sky'
import { morningMist } from '../model/weather'
import { isStill } from './stillness'
import type { World } from './world'

// What makes the village lived in and the land alive: the small things of the river, a few butterflies,
// a fish now and then, a cascade. All drawn in two crowds and a handful of meshes, moved by a few cheap lines a frame.

/** On a hexagon of river: the share with water lilies, with reeds by a bank; on its banks, the share with a rock. */
const [LILIES, REEDS, BANK_ROCKS] = [0.2, 0.3, 0.12]
/** This many butterflies over the village's grass, by day, without snow: a few, pale. */
const BUTTERFLIES = 4
/** The water of the river runs this high: what floats on it floats there. */
const WATER = -0.09
/** A fish jumps out of the river about this often, in seconds. */
const FISH_EVERY = 5
/** The cascade's rock is drawn this much smaller than the pack's mountain. */
const CASCADE_ROCK = 0.85

/** Whether a hexagon is laid: wholly under the glass of the globe. */
type Under = (hex: Hex) => boolean

/** Where the cascade falls: a bank, kept clear of trees, and the reach of river below it. */
export interface Cascade {
  bank: Hex
  river: Hex
}

/** A point on a hexagon, `share` of the way to its neighbour in `direction`, moved `aside` along their common side. */
function towards(hex: Hex, direction: number, share: number, aside = 0): THREE.Vector3 {
  const [at, next] = [toWorld(hex), toWorld(step(hex, direction))]
  const way = next.clone().sub(at).setY(0)
  // On the ground of whichever of the two it lies on: a bank may stand high over its river.
  return at.add(way.clone().multiplyScalar(share)).add(new THREE.Vector3(-way.z, 0, way.x).normalize().multiplyScalar(aside)).setY(share < 0.5 ? at.y : next.y)
}

/**
 * Where the cascade falls: from the bank of a straight reach of the river, the nearest the village out of it, never by the
 * bridge, where `isUnder` says: well under the glass. Nothing if no reach will do.
 */
export function cascadeOf({ tiles, rivers, village }: VillageLayout, isUnder: Under): Cascade | undefined {
  const reaches = [...rivers]
    .filter(([key, ways]) => tiles.get(key) === 'river' && ways.length === 2 && (ways[0] + 3) % 6 === ways[1] && !isWinding(hexOf(key)))
    .map(([key]) => hexOf(key))
    .filter((hex) => isUnder(hex) && distance(hex, village.bridge) >= 3 && distance(hex, village.church) > village.reach)
    .sort((one, other) => distance(one, village.church) - distance(other, village.church))
  for (const river of reaches) {
    const bank = [1, 2, 4, 5].map((direction) => step(river, direction)).find((hex) => (tiles.get(keyOf(hex)) ?? 'grass') === 'grass')
    if (bank) return { bank, river }
  }
  return undefined
}

/** Lay the small things of the village and its river, and set its creatures going: under the glass, as the land. */
export function scatterDetails(world: World, layout: VillageLayout, isUnder: Under, cascade?: Cascade) {
  const { tiles } = layout
  const groundAt = (hex: Hex) => tiles.get(keyOf(hex)) ?? 'grass'
  const [things, swayers] = [new Crowd(true), new Crowd(false, swaying())]

  for (const [key, ground] of tiles) {
    const hex = hexOf(key)
    if (!isUnder(hex)) continue
    if (ground === 'river') {
      if (noise(hex, 21) < LILIES) things.add(noise(hex, 22) < 0.5 ? 'waterlily_A' : 'waterlily_B', toWorld(hex, WATER).add(new THREE.Vector3((noise(hex, 23) - 0.5) * 0.5, 0, (noise(hex, 24) - 0.5) * 0.5)), noise(hex, 25) * 6, 1.5)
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
  if (cascade) things.add('mountain_A_grass', toWorld(cascade.bank), noise(cascade.bank, 33) * 6, CASCADE_ROCK)
  world.add(things.build())
  world.add(swayers.build())

  if (cascade) pourCascade(world, cascade)
  flutter(world, layout)
  jumpingFish(world, layout, isUnder)
  mistOverTheRiver(world, layout, isUnder)
}

/** At dawn a mist lies over the river, and thins away by mid-morning: soft white, drifting slowly downstream. */
function mistOverTheRiver(world: World, { tiles }: VillageLayout, isUnder: Under) {
  const waters = [...tiles].filter(([key, ground]) => (ground === 'river' || ground === 'bridge') && isUnder(hexOf(key))).map(([key]) => toWorld(hexOf(key)))
  if (!waters.length) return
  // A few puffs over each hexagon of river.
  const puffs = waters.flatMap((water, nth) => [0, 1, 2].map((salt) => water.clone().add(new THREE.Vector3(noise({ q: nth, r: salt }) - 0.5, 0.25 + 0.2 * noise({ q: nth, r: salt + 5 }), noise({ q: nth, r: salt + 9 }) - 0.5))))
  const geometry = new THREE.BufferGeometry().setFromPoints(puffs)
  const material = new THREE.PointsMaterial({ map: glow('255, 255, 255', [0.8, 0.5]), size: 4.5, transparent: true, depthWrite: false, opacity: 0 })
  const mist = world.add(new THREE.Points(geometry, material))
  let hourAskedAt = -Infinity
  let thickness = 0
  world.onFrame((seconds) => {
    if (seconds - hourAskedAt > 10) {
      const now = new Date()
      ;[thickness, hourAskedAt] = [morningMist(now.getHours() + now.getMinutes() / 60), seconds]
    }
    // Not over an hour replayed, whose light is not the clock's; and dimmed by the night, as all that is not lit.
    mist.visible = thickness > 0 && !world.isLightHeld
    material.opacity = 0.85 * thickness * (1 - 0.8 * world.darkness)
    mist.position.x = Math.sin(seconds * 0.05) * 0.4
  })
}

/** The cascade: a ribbon of water running down from the rock into the river, froth and spray at its foot. */
function pourCascade(world: World, { bank, river }: Cascade) {
  // It springs from the rock, which stands on its bank, however high that bank is.
  const top = toWorld(bank).lerp(toWorld(river), 0.2).setY(toWorld(bank, heightOf('mountain_A_grass') * CASCADE_ROCK * 0.62).y)
  const foot = toWorld(bank).lerp(toWorld(river), 0.8).setY(WATER)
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
  froth.position.copy(foot).setY(WATER + 0.01)
  const drops = Array.from({ length: 6 }, (_, nth) => world.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.05 + 0.02 * (nth % 3)), white)))
  world.onFrame((running, delta) => {
    const seconds = isStill() ? 0 : running
    if (!isStill()) water.offset.y += delta * 1.6
    froth.scale.setScalar(1 + 0.08 * Math.sin(seconds * 6))
    drops.forEach((drop, nth) => {
      const age = (seconds * 1.3 + nth / drops.length) % 1
      const angle = nth * 1.05
      drop.position.set(foot.x + Math.cos(angle) * 0.3 * age, WATER + Math.sin(age * Math.PI) * 0.28, foot.z + Math.sin(angle) * 0.3 * age)
    })
  })
}

/** A small body with two wings that beat about its middle, of a shape and colour shared by all of its kind. */
function winged(shape: THREE.BufferGeometry, material: THREE.Material): { body: THREE.Group; wings: THREE.Mesh[] } {
  const wings = [new THREE.Mesh(shape, material), new THREE.Mesh(shape, material)]
  wings[1].rotation.y = Math.PI
  return { body: new THREE.Group().add(...wings), wings }
}

/** Butterflies flit over the grass of the village, by day and when there is no snow. */
function flutter(world: World, { tiles, village }: VillageLayout) {
  const meadows = [...tiles].filter(([key, ground]) => ground === 'grass' && distance(hexOf(key), village.church) <= village.reach).map(([key]) => toWorld(hexOf(key)))
  if (!meadows.length) return
  const wing = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, -0.03), new THREE.Vector3(0, 0, 0.03), new THREE.Vector3(0.09, 0, 0)])
  const colors = [0xf6ecd2, 0xf0d9a0].map((color) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }))
  const butterflies = Array.from({ length: BUTTERFLIES }, (_, nth) => ({ ...winged(wing, colors[nth % colors.length]), home: meadows[Math.floor(noise({ q: nth, r: 7 }) * meadows.length)], phase: nth * 1.7 }))
  for (const { body } of butterflies) world.add(body)
  world.onFrame((seconds) => {
    const isOut = world.darkness < 0.5 && snowfall.value === 0 && !isStill()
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
function jumpingFish(world: World, { tiles, village }: VillageLayout, isUnder: Under) {
  const waters = [...tiles]
    .filter(([key, ground]) => ground === 'river' && isUnder(hexOf(key)) && distance(hexOf(key), village.church) <= village.reach + 6)
    .map(([key]) => toWorld(hexOf(key)))
  if (!waters.length) return
  const fish = world.add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6).scale(1, 0.7, 2.4), new THREE.MeshStandardMaterial({ color: 0xc0ccd4, metalness: 0.4, roughness: 0.4 })))
  const ringLook = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true })
  const ring = world.add(new THREE.Mesh(new THREE.RingGeometry(0.08, 0.11, 20).rotateX(-Math.PI / 2), ringLook))
  fish.visible = ring.visible = false
  let [leap, next, landed] = [-1, FISH_EVERY, -1]
  let [from, to] = [new THREE.Vector3(), new THREE.Vector3()]
  world.onFrame((seconds) => {
    if (leap < 0 && seconds > next && !document.hidden && !isStill()) {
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
        ring.position.copy(to).setY(WATER + 0.01)
      } else {
        fish.position.lerpVectors(from, to, age).setY(WATER + Math.sin(age * Math.PI) * 0.4)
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
