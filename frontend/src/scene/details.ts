import * as THREE from 'three'
import { copyOf, Crowd, heightOf, SIXTH, snowfall, toWorld } from '../art/kit'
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
/**
 * The cascade's rock is one of the pack's mountains drawn this much larger: a crag nearly as tall as the chapel, across
 * the river from the village. It stands this far back from the middle of its bank, its foot at the water's edge.
 */
const [CASCADE_ROCK, CASCADE_BACK] = [2.3, 0.6]
/**
 * Two lesser rocks shoulder it, so that it reads as a small massif and not as one block: how far to the side, how far
 * back, and how large.
 */
const SHOULDERS: [aside: number, back: number, size: number][] = [
  [1.75, 0.7, 1.5],
  [-1.6, 1.1, 1.2],
]
/** The water wells up on the last ledge that stands this high on the rock, of its whole height. */
const SPRING_HIGH = 0.55
/** The sheet of water is this wide where it leaves the rock, and where it lands. */
const FALL_WIDE = [1, 1.6]
/** Froth, spray and mist are a pale grey-white, a little blue: never a pure white. */
const FROTH = 0xe6eeee

/** Whether a hexagon is laid: wholly under the glass of the globe. */
type Under = (hex: Hex) => boolean

/** Where the cascade falls: a bank, the reach of river below it, and the ground its rock covers, kept clear of trees. */
export interface Cascade {
  bank: Hex
  river: Hex
  clear: Hex[]
}

/** How the rock of a cascade is turned, in sixths. */
const turnOf = (bank: Hex) => Math.floor(noise(bank, 33) * 6)

/**
 * Where the rock of a cascade stands: on its bank, back from the river, its foot at the level of the river's banks. A
 * bank that stands higher is a terrace the rock rises through, not a shelf it hangs over.
 */
function rockOf({ bank, river }: Pick<Cascade, 'bank' | 'river'>): THREE.Vector3 {
  const at = toWorld(bank)
  return at.addScaledVector(toWorld(river).sub(at).setY(0).normalize(), -CASCADE_BACK).setY(toWorld(river).y)
}

/** A point on a hexagon, `share` of the way to its neighbour in `direction`, moved `aside` along their common side. */
function towards(hex: Hex, direction: number, share: number, aside = 0): THREE.Vector3 {
  const [at, next] = [toWorld(hex), toWorld(step(hex, direction))]
  const way = next.clone().sub(at).setY(0)
  // On the ground of whichever of the two it lies on: a bank may stand high over its river.
  return at.add(way.clone().multiplyScalar(share)).add(new THREE.Vector3(-way.z, 0, way.x).normalize().multiplyScalar(aside)).setY(share < 0.5 ? at.y : next.y)
}

/**
 * Where the cascade falls: from the far bank of a reach of the river, a straight one if any will do: the side away from
 * the village, so that it faces the village across the water; never by the bridge or the mooring, where `isUnder` says: well under the
 * glass, the rock too. Its bank and the ground behind it are wild grass, no street or yard near. Of the reaches that
 * will do, the one most squarely behind the village as it is first seen, from the chapel's side looking to the
 * warehouse; if the river runs on the near side only, the one furthest to the side. Nothing if no reach will do.
 */
export function cascadeOf({ tiles, rivers, village }: VillageLayout, isUnder: Under): Cascade | undefined {
  const isStraight = new Map([...rivers].map(([key, ways]) => [key, ways.length === 2 && (ways[0] + 3) % 6 === ways[1] && !isWinding(hexOf(key))]))
  const reaches = [...rivers]
    .filter(([key, ways]) => tiles.get(key) === 'river' && ways.length === 2)
    .map(([key]) => hexOf(key))
    .filter((hex) => isUnder(hex) && distance(hex, village.bridge) >= 3 && distance(hex, village.church) > village.reach)
  // How far a reach lies to the side of the line of sight of the first view. One on the eye's own side of the village
  // comes after all those beyond it, and the further to the side the better: its fall, which faces the village, is then
  // seen from the side, not from behind.
  const [eye, sight] = [toWorld(village.church), toWorld(village.warehouse).sub(toWorld(village.church)).setY(0).normalize()]
  const aside = (hex: Hex) => {
    const from = toWorld(hex).sub(eye)
    const offLine = Math.abs(from.x * sight.z - from.z * sight.x)
    return from.dot(sight) > 0 ? offLine : 1000 - offLine
  }
  // A straight reach before a bend: the water lands in the middle of the stream.
  const rank = (hex: Hex) => (isStraight.get(keyOf(hex)) ? 0 : 10_000) + aside(hex)
  reaches.sort((one, other) => rank(one) - rank(other))
  const groundAt = (hex: Hex) => tiles.get(keyOf(hex)) ?? 'grass'
  // First where nothing but wild grass and water is about the bank; failing that, where the bank and the ground behind are.
  for (const isAlone of [true, false]) {
    for (const river of reaches) {
      if (distance(river, village.dock.spot) < 3) continue
      for (const direction of [0, 1, 2, 3, 4, 5]) {
        const [bank, behind] = [step(river, direction), step(step(river, direction), direction)]
        const around = neighbours(bank)
        const isFar = distance(bank, village.church) > distance(river, village.church)
        const isWild = isUnder(bank) && [bank, behind].every((hex) => groundAt(hex) === 'grass') && (!isAlone || around.every((hex) => ['grass', 'river'].includes(groundAt(hex))))
        if (isFar && isWild) return { bank, river, clear: [bank, ...around.filter((hex) => groundAt(hex) === 'grass')] }
      }
    }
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
  if (cascade) {
    const rock = rockOf(cascade)
    const out = toWorld(cascade.river).sub(toWorld(cascade.bank)).setY(0).normalize()
    things.add('mountain_A_grass', rock, turnOf(cascade.bank), CASCADE_ROCK)
    for (const [aside, back, size] of SHOULDERS) things.add('mountain_A_grass', rock.clone().addScaledVector(new THREE.Vector3(-out.z, 0, out.x), aside).addScaledVector(out, -back), Math.floor(noise(cascade.bank, 34 + size) * 6), size)
  }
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

/**
 * The cascade: a broad sheet of water that wells up high on the rock, runs over its ledges and falls from each to the
 * next, then into the river: a ring of froth where it lands, a few drops thrown up and a soft mist over its foot.
 * Pale, never white; dim at night, as the river.
 */
function pourCascade(world: World, { bank, river }: Cascade) {
  const rock = rockOf({ bank, river })
  const out = toWorld(river).sub(toWorld(bank)).setY(0).normalize()
  const across = new THREE.Vector3(-out.z, 0, out.x)
  const tall = heightOf('mountain_A_grass') * CASCADE_ROCK
  // The rock as it stands, to feel its ledges: how high it is `far` out towards the river, under the width of the sheet.
  const crag = copyOf('mountain_A_grass')
  crag.position.copy(rock)
  crag.rotation.y = turnOf(bank) * SIXTH
  crag.scale.setScalar(CASCADE_ROCK)
  crag.updateMatrixWorld(true)
  const feel = new THREE.Raycaster()
  const down = new THREE.Vector3(0, -1, 0)
  // Never lower than the ground of the bank, which may be a terrace the rock rises through.
  const heightAt = (far: number) =>
    Math.max(
      toWorld(bank).y,
      ...[-0.35, 0, 0.35].map((side) => {
        feel.set(rock.clone().addScaledVector(out, far).addScaledVector(across, side * FALL_WIDE[0]).setY(rock.y + tall + 1), down)
        return feel.intersectObject(crag, true)[0]?.point.y ?? rock.y
      }),
    )
  // The water lands in the river just off the bank, past the edge of the bank's hexagon.
  const shore = toWorld(river).sub(rock).setY(0).length() - 1
  const [pace, heights] = [0.1, [] as number[]]
  for (let far = 0; far < shore; far += pace) heights.push(heightAt(far))
  // It never runs uphill: at each step it is as high as the highest rock still before it.
  for (let nth = heights.length - 2; nth >= 0; nth--) heights[nth] = Math.max(heights[nth], heights[nth + 1])
  // It wells up on the last ledge that stands high on the rock, runs over each ledge below and falls from one to the
  // next, then from the bank into the river.
  let spring = 0
  heights.forEach((height, nth) => height - rock.y > SPRING_HIGH * tall && (spring = Math.max(0, nth - 2)))
  const course = heights.slice(spring).map((height, nth) => rock.clone().addScaledVector(out, (spring + nth) * pace).setY(height + 0.05))
  const foot = rock.clone().addScaledVector(out, shore + 0.45).setY(WATER)
  course.push(rock.clone().addScaledVector(out, shore + 0.12).setY(course.at(-1)!.y), foot.clone().addScaledVector(out, -0.1).setY((course.at(-1)!.y + WATER) / 2), foot)
  // A sheet along that course, wider as it falls; its streaks run with it.
  const [corners, faces, laps] = [[] as number[], [] as number[], [] as number[]]
  let run = 0
  course.forEach((at, step) => {
    if (step) run += at.distanceTo(course[step - 1])
    const half = across.clone().multiplyScalar(THREE.MathUtils.lerp(FALL_WIDE[0], FALL_WIDE[1], step / (course.length - 1)) / 2)
    corners.push(at.x + half.x, at.y, at.z + half.z, at.x - half.x, at.y, at.z - half.z)
    laps.push(0, -run / 1.6, 1, -run / 1.6)
    if (step) faces.push(2 * step - 2, 2 * step, 2 * step - 1, 2 * step - 1, 2 * step, 2 * step + 1)
  })
  const sheet = new THREE.BufferGeometry()
  sheet.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(laps, 2)).setIndex(faces)
  // Soft pale streaks on the blue of the river, running down: the water falling.
  const canvas = Object.assign(document.createElement('canvas'), { width: 32, height: 64 })
  const paint = canvas.getContext('2d')!
  paint.fillStyle = '#a3cbd9'
  paint.fillRect(0, 0, 32, 64)
  for (let streak = 0; streak < 22; streak++) {
    paint.fillStyle = `rgba(240, 246, 244, ${0.2 + 0.4 * noise({ q: streak, r: 1 })})`
    paint.fillRect(Math.floor(noise({ q: streak, r: 2 }) * 30), Math.floor(noise({ q: streak, r: 3 }) * 64), 2, 12 + noise({ q: streak, r: 4 }) * 20)
  }
  const water = new THREE.CanvasTexture(canvas)
  water.wrapT = THREE.RepeatWrapping
  water.colorSpace = THREE.SRGBColorSpace
  const falling = new THREE.MeshBasicMaterial({ map: water, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
  world.add(new THREE.Mesh(sheet, falling))
  const pale = new THREE.MeshBasicMaterial({ color: FROTH, transparent: true, opacity: 0.6 })
  const froth = world.add(new THREE.Mesh(new THREE.CircleGeometry(FALL_WIDE[1] * 0.62, 20).rotateX(-Math.PI / 2), pale))
  froth.position.copy(foot).setY(WATER + 0.01)
  const drops = Array.from({ length: 9 }, (_, nth) => world.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.07 + 0.03 * (nth % 3)), pale)))
  // The mist: a few soft puffs that hang over the foot, and drift a little.
  const puffs = Array.from({ length: 7 }, (_, nth) => new THREE.Vector3(Math.cos(nth * 2.4) * 0.5, 0.25 + 0.16 * nth, Math.sin(nth * 2.4) * 0.5))
  const haze = new THREE.PointsMaterial({ map: glow('244, 248, 246', [0.5, 0.22]), size: 10, transparent: true, depthWrite: false })
  const mist = world.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(puffs), haze))
  mist.position.copy(foot)
  world.onFrame((running, delta) => {
    const seconds = isStill() ? 0 : running
    if (!isStill()) water.offset.y += delta * 0.9
    // Water has no light of its own: at night it is as dim as the river.
    const lit = 1 - 0.6 * world.darkness
    falling.color.setScalar(lit)
    pale.color.set(FROTH).multiplyScalar(lit)
    haze.opacity = 0.5 * lit
    froth.scale.setScalar(1 + 0.06 * Math.sin(seconds * 3))
    mist.position.y = foot.y + 0.06 * Math.sin(seconds * 0.5)
    mist.rotation.y = seconds * 0.05
    drops.forEach((drop, nth) => {
      const age = (seconds * 0.8 + nth / drops.length) % 1
      const angle = nth * 1.05
      drop.position.set(foot.x + Math.cos(angle) * 0.7 * age, WATER + Math.sin(age * Math.PI) * 0.5, foot.z + Math.sin(angle) * 0.7 * age)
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
