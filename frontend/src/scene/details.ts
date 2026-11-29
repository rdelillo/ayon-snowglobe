import * as THREE from 'three'
import { copyOf, Crowd, heightOf, liftOf, SIXTH, snowfall, toHex, toWorld } from '../art/kit'
import { distance, eastOf, hexOf, keyOf, neighbours, noise, step, type Hex, type SnowGlobeLayout } from '../model/layout'
import { swaying } from './ground'
import { glow } from './sky'
import { morningMist } from '../model/weather'
import { isStill } from './stillness'
import type { World } from './world'

// What makes the snow globe lived in and the land alive: the small things of the river, a few butterflies,
// a fish now and then, a cascade. All drawn in two crowds and a handful of meshes, moved by a few cheap lines a frame.

/** On a hexagon of river: the share with water lilies, with reeds by a bank; on its banks, the share with a rock. */
const [LILIES, REEDS, BANK_ROCKS] = [0.2, 0.3, 0.12]
/** This many butterflies over the snow globe's grass, by day, without snow: a few, pale. */
const BUTTERFLIES = 4
/** The water of the river runs this high: what floats on it floats there. */
const WATER = -0.09
/** A fish jumps out of the river about this often, in seconds: an event, not a habit. */
const FISH_EVERY = 16
/**
 * The cascade's rock is a cliff of warm granite, nearly as tall as the chapel, across the river from the snowglobe. It
 * stands this far back from the middle of its bank, its foot at the water's edge.
 */
const [CASCADE_ROCK, CASCADE_BACK] = ['cascade_rock', 1]
/** The water wells up on the last ledge that stands this high on the rock, of its whole height. */
const SPRING_HIGH = 0.55
/** The sheet of water is this wide where it leaves the rock, and where it lands. */
const FALL_WIDE = [0.8, 1.3]
/** Froth, spray and mist are a pale grey-white, a little blue: never a pure white. */
const FROTH = 0xe6eeee

/** Whether a hexagon is laid: wholly under the glass of the globe. */
type Under = (hex: Hex) => boolean

/** Where the cascade falls: a bank, the reach of river below it, and the ground its rock covers, kept clear of trees. */
export interface Cascade {
  bank: Hex
  river: Hex
  clear: Hex[]
  /** The ground at its foot, from the rock to the water: it stays as low as the river, so that the fall lands in it. */
  low: Hex[]
  /** The way its water falls, when not straight from the bank to the river: turned to the eye. */
  face?: THREE.Vector3
}

/** The fall is turned this much towards the first view at most, so that it is seen, and by less where ground is in the way. */
const HEAD_TURN = Math.PI / 2
/** The rock stands on the ground this far from its middle, to each side and to the front and back; no tree grows there. */
const [ROCK_ASIDE, ROCK_DEEP] = [2.9, 2.5]
/** The ground is kept low under the fall this far to each side of it. */
const FOOT_ASIDE = 1.6

/** The way the cascade falls, from its bank to the river, along the ground. */
const fallOf = ({ bank, river, face }: Pick<Cascade, 'bank' | 'river' | 'face'>) => face?.clone() ?? toWorld(river).sub(toWorld(bank)).setY(0).normalize()

/**
 * Where the rock of a cascade stands: on its bank, back from the river, its foot at the level of the river's banks. A
 * bank that stands higher is a terrace the rock rises through, not a shelf it hangs over.
 */
function rockOf(cascade: Pick<Cascade, 'bank' | 'river' | 'face'>): THREE.Vector3 {
  const [bank, river] = [toWorld(cascade.bank), toWorld(cascade.river)]
  // As far from the water as the bank is, and a little further: along the way the water falls.
  return river.clone().addScaledVector(fallOf(cascade), -(bank.setY(0).distanceTo(river.clone().setY(0)) + CASCADE_BACK)).setY(river.y)
}

/** How far a hexagon is from the middle of a cascade's rock: to the side, and towards the river. */
function fromRock(cascade: Pick<Cascade, 'bank' | 'river' | 'face'>, hex: Hex): [aside: number, out: number] {
  const [from, out] = [toWorld(hex).sub(rockOf(cascade)).setY(0), fallOf(cascade)]
  return [Math.abs(from.x * -out.z + from.z * out.x), from.dot(out)]
}

/** The ground a cascade's rock stands on, but for its reach of river. */
function footprint(cascade: Pick<Cascade, 'bank' | 'river' | 'face'>, tiles: SnowGlobeLayout['tiles']): Hex[] {
  return [...tiles.keys()].map(hexOf).filter((hex) => {
    const [aside, out] = fromRock(cascade, hex)
    return keyOf(hex) !== keyOf(cascade.river) && aside < ROCK_ASIDE && Math.abs(out) < ROCK_DEEP
  })
}

/** Whether a hexagon lies at the foot of a cascade, under its fall. */
function isAtFoot(cascade: Pick<Cascade, 'bank' | 'river' | 'face'>, hex: Hex): boolean {
  const [aside, out] = fromRock(cascade, hex)
  return aside < FOOT_ASIDE && out > 0
}

/**
 * The mountain the cascade comes out of: the ground about its rock rises steeply, highest behind it, less to its sides,
 * not at all before it where the water runs; as high as this share of the rock at its heart, fading over this many
 * hexagons. So the rock stands in a slope, the fall springs from the hillside, not from a tap on flat ground.
 */
const [MASSIF_HIGH, MASSIF_REACH] = [0.8, 3]
export function massifOf(cascade: Cascade): Map<string, number> {
  const [rock, out] = [rockOf(cascade), fallOf(cascade)]
  const peak = heightOf(CASCADE_ROCK) * MASSIF_HIGH
  const heights = new Map<string, number>()
  const near = new Set([keyOf(cascade.bank)])
  // Every hexagon within reach of the bank, counted outwards.
  let ring = [cascade.bank]
  for (let steps = 1; steps <= MASSIF_REACH; steps++) {
    ring = ring.flatMap(neighbours).filter((hex) => !near.has(keyOf(hex)) && near.add(keyOf(hex)))
    for (const hex of ring) {
      const towards = toWorld(hex).sub(rock).setY(0).normalize()
      // Behind the rock and beside it, nearly all; before it, towards the river, nothing.
      const behind = THREE.MathUtils.clamp(0.9 - 1.2 * Math.max(0, towards.dot(out)) + 0.1 * Math.max(0, -towards.dot(out)), 0, 1)
      const fading = 1 - (0.7 * (steps - 1)) / MASSIF_REACH
      if (behind > 0.05) heights.set(keyOf(hex), peak * behind * fading)
    }
  }
  return heights
}

/** What of a cascade the first view must hold: the top of its rock, from side to side, and where its water lands. */
export function sightsOf(cascade: Cascade): THREE.Vector3[] {
  const [rock, out, tall] = [rockOf(cascade), fallOf(cascade), heightOf(CASCADE_ROCK)]
  const across = new THREE.Vector3(-out.z, 0, out.x)
  return [rock.clone().addScaledVector(across, 1.6).setY(rock.y + tall), rock.clone().addScaledVector(across, -1.6).setY(rock.y + tall), toWorld(cascade.river)]
}

/**
 * The river springs from the cascade: what ran above it, east of its reach, is dry land. Its reach comes from the rock:
 * as it is, when the rock stands on the reach above or beside it (the rock, three hexagons wide, covers where the water
 * would end); else turned to come from the rock, straight or in a bend. Returns the reaches above and the ways of the
 * reach, without changing anything; `dryUp` changes the map.
 */
function aboveOf({ rivers, tiles }: SnowGlobeLayout, river: Hex, bank: number): { above: Hex[]; exits: number[] } | undefined {
  const exits = rivers.get(keyOf(river)) ?? []
  const downstream = exits.find((direction) => eastOf(step(river, direction)) < eastOf(river))
  const upstream = exits.find((direction) => eastOf(step(river, direction)) > eastOf(river))
  if (downstream === undefined || bank === downstream) return undefined
  const isOver = upstream !== undefined && [0, 1, 5].includes((bank - upstream + 6) % 6)
  if (!isOver && ![2, 3, 4].includes((bank - downstream + 6) % 6)) return undefined
  const above: Hex[] = []
  for (let here = river; ; ) {
    const next = (rivers.get(keyOf(here)) ?? []).map((direction) => step(here, direction)).find((hex) => eastOf(hex) > eastOf(here))
    if (!next || !rivers.has(keyOf(next))) break
    // A bridge or a mooring above would be left high and dry.
    if (tiles.get(keyOf(next)) !== undefined && tiles.get(keyOf(next)) !== 'river') return undefined
    above.push(next)
    here = next
  }
  return { above, exits: isOver ? exits : [downstream, bank] }
}

/** Make the river spring from the cascade: the reaches above it become wild grass, and its own reach comes from the rock. */
export function dryUp(layout: SnowGlobeLayout, { bank, river }: Cascade) {
  const towardsBank = [0, 1, 2, 3, 4, 5].find((direction) => keyOf(step(river, direction)) === keyOf(bank))!
  const found = aboveOf(layout, river, towardsBank)
  if (!found) return
  for (const hex of found.above) {
    layout.rivers.delete(keyOf(hex))
    if (layout.tiles.has(keyOf(hex))) layout.tiles.set(keyOf(hex), 'grass')
  }
  layout.rivers.set(keyOf(river), found.exits)
}

/** A point on a hexagon, `share` of the way to its neighbour in `direction`, moved `aside` along their common side. */
function towards(hex: Hex, direction: number, share: number, aside = 0): THREE.Vector3 {
  const [at, next] = [toWorld(hex), toWorld(step(hex, direction))]
  const way = next.clone().sub(at).setY(0)
  // On the ground of whichever of the two it lies on: a bank may stand high over its river.
  return at.add(way.clone().multiplyScalar(share)).add(new THREE.Vector3(-way.z, 0, way.x).normalize().multiplyScalar(aside)).setY(share < 0.5 ? at.y : next.y)
}

/**
 * Where the cascade falls: from the far bank of the river, the side away from the snow globe, so that it is seen from the
 * snow globe across the water; never by the bridge or the mooring, and where `isUnder` says: well under the glass, the rock
 * too. Its bank and the ground behind it are wild grass, no street or yard near. Of the banks that will do, the one
 * that faces the eye of the first view most squarely and lies best in its picture: `eye` is the side that view looks
 * from, `stage` what it frames. Nothing if no bank will do.
 */
export function cascadeOf({ tiles, rivers, snowGlobe }: SnowGlobeLayout, isUnder: Under, eye: THREE.Vector3, stage: { centre: THREE.Vector3; width: number }): Cascade | undefined {
  const groundAt = (hex: Hex) => tiles.get(keyOf(hex)) ?? 'grass'
  // The snow globe's side of the river: all that is reached from the church without crossing the water.
  const near = new Set([keyOf(snowGlobe.church)])
  for (const key of near) for (const next of neighbours(hexOf(key))) if (tiles.has(keyOf(next)) && !['river', 'bridge'].includes(groundAt(next))) near.add(keyOf(next))
  const reaches = [...rivers.keys()].map(hexOf).filter((hex) => groundAt(hex) === 'river' && isUnder(hex) && distance(hex, snowGlobe.bridge) >= 3 && distance(hex, snowGlobe.dock.spot) >= 3)
  const [towardsEye, sideways] = [eye.clone().setY(0).normalize(), new THREE.Vector3(-eye.z, 0, eye.x).normalize()]
  let best: { cascade: Cascade; cost: number } | undefined
  for (const river of reaches) {
    for (const direction of [0, 1, 2, 3, 4, 5]) {
      const [bank, behind] = [step(river, direction), step(step(river, direction), direction)]
      const around = [...neighbours(bank), ...neighbours(behind)].filter((hex) => keyOf(hex) !== keyOf(bank))
      // Either on a bank of its reach, or at its head: the reach above becomes the rock's ground, and the river springs
      // from it in its own bed.
      const isHead = rivers.get(keyOf(river))?.includes(direction) && eastOf(bank) > eastOf(river)
      if (!isUnder(bank)) continue
      if (!isHead && (near.has(keyOf(bank)) || ![bank, behind].every((hex) => groundAt(hex) === 'grass'))) continue
      // The river must be able to spring from it: nothing of the snow globe above it, a turn the pieces can draw.
      const found = aboveOf({ tiles, rivers, snowGlobe } as SnowGlobeLayout, river, direction)
      if (!found || found.above.some((hex) => distance(hex, snowGlobe.dock.spot) < 2)) continue
      // Nothing but wild grass and water about the rock, if it can be.
      const isAlone = around.every((hex) => ['grass', 'river'].includes(groundAt(hex)) || found.above.some((dry) => keyOf(dry) === keyOf(hex)))
      // The reaches dried next to the rock are its ground too: no tree grows there.
      const dried = found.above.filter((hex) => distance(hex, bank) <= 1 && keyOf(hex) !== keyOf(bank))
      // The river springs from the rock: the fall is turned towards the eye, so that it is seen, and still lands in the
      // river; by less, or not at all, where the rock would then stand on anything but wild ground.
      const along = fallOf({ bank, river })
      const turn = Math.atan2(towardsEye.x, towardsEye.z) - Math.atan2(along.x, along.z)
      const wrapped = THREE.MathUtils.clamp(turn > Math.PI ? turn - 2 * Math.PI : turn < -Math.PI ? turn + 2 * Math.PI : turn, -HEAD_TURN, HEAD_TURN)
      const isWild = (hex: Hex) => keyOf(hex) !== keyOf(river) && (groundAt(hex) === 'grass' || found.above.some((dry) => keyOf(dry) === keyOf(hex)))
      const turned = [1, 2 / 3, 1 / 3].flatMap((share) => {
        const heading = Math.atan2(along.x, along.z) + wrapped * share
        const face = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading))
        const under = footprint({ bank, river, face }, tiles)
        return Math.abs(wrapped * share) > 0.05 && under.every(isWild) ? [{ face, under }] : []
      })[0]
      const face = turned?.face
      const under = turned?.under ?? footprint({ bank, river }, tiles).filter(isWild)
      // No tree on its ground, nor about its bank when it stands there, nor round the pool it falls into: nothing hides it.
      const pool = neighbours(river).filter((hex) => groundAt(hex) === 'grass')
      const clear = [bank, ...under, ...pool, ...(turned ? [] : [...around.filter((hex) => groundAt(hex) === 'grass'), ...dried])]
      const cascade = { bank, river, face, clear, low: under.filter((hex) => isAtFoot({ bank, river, face }, hex)) }
      const from = rockOf(cascade).sub(stage.centre)
      // How far it is turned away from the eye; how far beyond the picture it lies, in depth and to the side; and
      // never on the eye's own side of the snow globe, where it would stand before everything.
      const [away, deep, aside] = [1 - fallOf(cascade).dot(towardsEye), -from.dot(towardsEye), Math.abs(from.dot(sideways))]
      const cost = (isAlone ? 0 : 50) + 8 * away + Math.max(0, deep - 0.3 * stage.width) + 2 * Math.max(0, aside - 0.4 * stage.width) + (deep < -0.2 * stage.width ? 100 : 0)
      if (!best || cost < best.cost) best = { cascade, cost }
    }
  }
  return best?.cascade
}

/** Lay the small things of the snow globe and its river, and set its creatures going: under the glass, as the land. */
export function scatterDetails(world: World, layout: SnowGlobeLayout, isUnder: Under, cascade?: Cascade) {
  const { tiles } = layout
  const groundAt = (hex: Hex) => tiles.get(keyOf(hex)) ?? 'grass'
  const [things, swayers] = [new Crowd(true), new Crowd(false, swaying())]

  for (const [key, ground] of tiles) {
    const hex = hexOf(key)
    if (!isUnder(hex)) continue
    if (ground === 'river') {
      if (noise(hex, 21) < LILIES) things.add(noise(hex, 22) < 0.5 ? 'waterlily_A' : 'waterlily_B', toWorld(hex, WATER).add(new THREE.Vector3((noise(hex, 23) - 0.5) * 0.5, 0, (noise(hex, 24) - 0.5) * 0.5)), noise(hex, 25) * 6, 1.5)
      // Not at the foot of the cascade's rock.
      const banks = neighbours(hex).flatMap((next, direction) => (groundAt(next) === 'grass' && !cascade?.clear.some((bare) => keyOf(bare) === keyOf(next)) ? [direction] : []))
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
    // The rock faces the river: its channel is cut down its front.
    const out = fallOf(cascade)
    things.add(CASCADE_ROCK, rockOf(cascade), Math.atan2(out.x, out.z) / SIXTH)
  }
  world.add(things.build())
  world.add(swayers.build())

  if (cascade) pourCascade(world, cascade)
  flutter(world, layout)
  jumpingFish(world, layout, isUnder)
  mistOverTheRiver(world, layout, isUnder)
}

/** At dawn a mist lies over the river, and thins away by mid-morning: soft white, drifting slowly downstream. */
function mistOverTheRiver(world: World, { tiles }: SnowGlobeLayout, isUnder: Under) {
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
function pourCascade(world: World, cascade: Cascade) {
  const { river } = cascade
  const rock = rockOf(cascade)
  const out = fallOf(cascade)
  const across = new THREE.Vector3(-out.z, 0, out.x)
  const tall = heightOf(CASCADE_ROCK)
  // The rock as it stands, to feel its ledges: how high it is `far` out towards the river, under the width of the sheet.
  const crag = copyOf(CASCADE_ROCK)
  crag.position.copy(rock)
  crag.rotation.y = Math.atan2(out.x, out.z)
  crag.updateMatrixWorld(true)
  const feel = new THREE.Raycaster()
  const down = new THREE.Vector3(0, -1, 0)
  // Never lower than the ground it runs over.
  const heightAt = (far: number) =>
    Math.max(
      ...[-0.35, 0, 0.35].map((side) => {
        feel.set(rock.clone().addScaledVector(out, far).addScaledVector(across, side * FALL_WIDE[0]).setY(rock.y + tall + 1), down)
        return Math.max(liftOf(toHex(feel.ray.origin)), feel.intersectObject(crag, true)[0]?.point.y ?? rock.y)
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
  const pale = new THREE.MeshBasicMaterial({ color: FROTH, transparent: true, opacity: 0.6, depthWrite: false })
  const froth = world.add(new THREE.Mesh(new THREE.CircleGeometry(FALL_WIDE[1] * 0.62, 20).rotateX(-Math.PI / 2), pale))
  froth.position.copy(foot).setY(WATER + 0.01)
  const drops = Array.from({ length: 9 }, (_, nth) => world.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.04 + 0.015 * (nth % 3), 1), pale)))
  // The mist: a few soft puffs that hang over the foot, and drift a little.
  const puffs = Array.from({ length: 7 }, (_, nth) => new THREE.Vector3(Math.cos(nth * 2.4) * 0.5, 0.25 + 0.16 * nth, Math.sin(nth * 2.4) * 0.5))
  const haze = new THREE.PointsMaterial({ map: glow('244, 248, 246', [0.5, 0.22]), size: 10, transparent: true, depthWrite: false })
  const mist = world.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(puffs), haze))
  mist.position.copy(foot)
  world.onFrame((running, delta) => {
    const seconds = isStill() ? 0 : running
    if (!isStill()) water.offset.y += delta * 0.6
    // Water has no light of its own: at night it is as dim as the river.
    const lit = 1 - 0.6 * world.darkness
    falling.color.setScalar(lit)
    pale.color.set(FROTH).multiplyScalar(lit)
    haze.opacity = 0.32 * lit
    froth.scale.setScalar(1 + 0.05 * Math.sin(seconds * 1.1))
    mist.position.y = foot.y + 0.06 * Math.sin(seconds * 0.5)
    mist.rotation.y = seconds * 0.05
    drops.forEach((drop, nth) => {
      const age = (seconds * 0.4 + nth / drops.length) % 1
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

/** Butterflies flit over the grass of the snow globe, by day and when there is no snow. */
function flutter(world: World, { tiles, snowGlobe }: SnowGlobeLayout) {
  const meadows = [...tiles].filter(([key, ground]) => ground === 'grass' && distance(hexOf(key), snowGlobe.church) <= snowGlobe.reach).map(([key]) => toWorld(hexOf(key)))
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
      const t = seconds * 0.35 + phase
      body.position.set(home.x + Math.sin(t) * 0.7 + Math.sin(t * 2.3) * 0.2, 0.35 + 0.15 * Math.sin(t * 3.1), home.z + Math.cos(t * 0.8) * 0.7)
      body.rotation.y = t
      const beat = Math.sin(seconds * 11 + phase) * 1.1
      wings[0].rotation.z = beat
      wings[1].rotation.z = -beat
    }
  })
}

/** Now and then a fish leaps out of the river near the snow globe, in an arc, and a ring spreads where it falls back. */
function jumpingFish(world: World, { tiles, snowGlobe }: SnowGlobeLayout, isUnder: Under) {
  const waters = [...tiles]
    .filter(([key, ground]) => ground === 'river' && isUnder(hexOf(key)) && distance(hexOf(key), snowGlobe.church) <= snowGlobe.reach + 6)
    .map(([key]) => toWorld(hexOf(key)))
  if (!waters.length) return
  const fish = world.add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6).scale(1, 0.7, 2.4), new THREE.MeshStandardMaterial({ color: 0xc0ccd4, metalness: 0.4, roughness: 0.4 })))
  const ringLook = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false })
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
