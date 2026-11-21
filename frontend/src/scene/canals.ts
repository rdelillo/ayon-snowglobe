import * as THREE from 'three'
import { WATER, toWorld } from '../art/kit'
import { DIRECTIONS, keyOf, type Hex, type Land, type Place } from '../model/layout'
import type { World } from './world'

/** A canal is this wide, its stone banks included, and its water this wide. */
const [BANKS, FLOW] = [0.7, 0.46]
/** A canal runs this far to one side of its street: the middle of the street stays a road. */
const ASIDE = 0.55
/** A footbridge over a canal, where a street or a door crosses it: planks between two rails. */
const BRIDGE_WOOD = new THREE.MeshStandardMaterial({ color: 0x8a5a33, flatShading: true })
const [DECK, RAIL] = [new THREE.BoxGeometry(0.42, 0.05, 0.86), new THREE.BoxGeometry(0.04, 0.08, 0.86)]
/** A raft glides this far in a second: slower than a box hops, it is a boat. */
const GLIDE = 0.45
const STONE = new THREE.MeshStandardMaterial({ color: 0x9c9586, roughness: 1, flatShading: true })
/** The water shimmers: it is a little brighter than the lake, and lit by itself at night. */
const FLOWING = new THREE.MeshStandardMaterial({ color: WATER, emissive: WATER, emissiveIntensity: 0.15, roughness: 0.3 })
const RAFT = new THREE.MeshStandardMaterial({ color: 0x8a5a33, flatShading: true })
const PLANKS = new THREE.BoxGeometry(0.42, 0.06, 0.3)

/** Along a canal's street, at each of its hexagons, the side the canal runs on, on the ground. */
function sidesOf(canal: Hex[]): THREE.Vector3[] {
  const points = canal.map((hex) => toWorld(hex))
  return points.map((_, nth) => {
    const along = points[Math.min(nth + 1, points.length - 1)].clone().sub(points[Math.max(nth - 1, 0)])
    return new THREE.Vector3(-along.z, 0, along.x).normalize()
  })
}

/**
 * The line a canal follows: from halfway along its first stretch, clear of the plaza, to the end of its street,
 * to the side of the street: carts keep its middle. Only up to its `last` hexagon if given.
 */
export function courseOf(canal: Hex[], last = canal.length - 1): THREE.CatmullRomCurve3 {
  const sides = sidesOf(canal)
  const points = canal.map((hex, nth) => toWorld(hex).addScaledVector(sides[nth], ASIDE))
  points[0] = points[0].clone().lerp(points[1], 0.5)
  return new THREE.CatmullRomCurve3(points.slice(0, last + 1), false, 'centripetal')
}

/**
 * Footbridges over a canal, wherever its water cuts a way: a street that leaves its street on the canal's side,
 * or the door of a place that opens on that side. Each lies along the way it carries, where that way meets the water.
 */
function bridgesOf(canal: Hex[], land: Land, places: Place[]): THREE.Object3D[] {
  const sides = sidesOf(canal)
  const bridges: THREE.Object3D[] = []
  canal.forEach((hex, nth) => {
    // The first hexagon is on the plaza: the canal starts beyond it.
    if (nth === 0) return
    const centre = toWorld(hex)
    const alongCanal = new Set([canal[nth - 1], canal[nth + 1]].filter(Boolean).map((each) => keyOf(each!)))
    const streets = (land.roads.get(keyOf(hex)) ?? []).map((direction) => ({ q: hex.q + DIRECTIONS[direction].q, r: hex.r + DIRECTIONS[direction].r }))
    const doors = places.filter(({ gate }) => keyOf(gate) === keyOf(hex)).map(({ spot }) => spot)
    // At its last hexagon, the water stops at the middle: a way going on ahead never meets it.
    const ahead = nth === canal.length - 1 ? centre.clone().sub(toWorld(canal[nth - 1])).normalize() : undefined
    for (const way of [...streets, ...doors]) {
      if (alongCanal.has(keyOf(way))) continue
      const heading = toWorld(way).sub(centre).normalize()
      if (ahead && heading.dot(ahead) > 0.1) continue
      const towardsCanal = heading.dot(sides[nth])
      // A way leaving on the other side never meets the water.
      if (towardsCanal < 0.25) continue
      const bridge = new THREE.Group()
      bridge.add(new THREE.Mesh(DECK, BRIDGE_WOOD).translateY(0.08))
      for (const side of [-0.2, 0.2]) bridge.add(new THREE.Mesh(RAIL, BRIDGE_WOOD).translateX(side).translateY(0.14))
      bridge.position.copy(centre).addScaledVector(heading, Math.min(0.95, ASIDE / towardsCanal))
      bridge.rotation.y = Math.atan2(heading.x, heading.z)
      bridge.traverse((part) => (part.castShadow = true))
      bridges.push(bridge)
    }
  })
  return bridges
}

/** A flat strip of a given width along a line, at a given height. */
function strip(line: THREE.Curve<THREE.Vector3>, width: number, height: number): THREE.BufferGeometry {
  const steps = Math.max(8, Math.ceil(line.getLength() * 6))
  const [corners, faces] = [[] as number[], [] as number[]]
  for (let nth = 0; nth <= steps; nth++) {
    const [at, along] = [line.getPointAt(nth / steps), line.getTangentAt(nth / steps)]
    const side = new THREE.Vector3(-along.z, 0, along.x).normalize().multiplyScalar(width / 2)
    corners.push(at.x + side.x, height, at.z + side.z, at.x - side.x, height, at.z - side.z)
    if (nth) faces.push(2 * nth - 2, 2 * nth, 2 * nth - 1, 2 * nth - 1, 2 * nth, 2 * nth + 1)
  }
  const shape = new THREE.BufferGeometry()
  shape.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3))
  shape.setIndex(faces)
  shape.computeVertexNormals()
  return shape
}

/** The canals of a village: water between stone banks, along their streets, and a footbridge wherever a way crosses one. */
export function digCanals(world: World, canals: Hex[][], land: Land, places: Place[]) {
  for (const canal of canals) {
    const line = courseOf(canal)
    const banks = new THREE.Mesh(strip(line, BANKS, 0.03), STONE)
    const water = new THREE.Mesh(strip(line, FLOW, 0.045), FLOWING)
    banks.receiveShadow = water.receiveShadow = true
    world.add(new THREE.Group().add(banks, water, ...bridgesOf(canal, land, places)))
  }
}

/**
 * A load floats down a canal on a raft, from the hexagon `from` of the canal to the plaza, bobbing as it goes,
 * then `onArrival` is called where the canal meets the plaza.
 */
export function floatDown(world: World, canal: Hex[], from: number, load: THREE.Object3D, inHaste: boolean, onArrival: () => void) {
  const line = new THREE.CatmullRomCurve3(courseOf(canal, Math.max(1, from)).points.reverse(), false, 'centripetal')
  load.position.y = 0.06
  const raft = world.add(new THREE.Group().add(new THREE.Mesh(PLANKS, RAFT), load))
  const [length, speed] = [Math.max(0.01, line.getLength()), inHaste ? GLIDE * 2 : GLIDE]
  const heading = new THREE.Vector3()
  let done = 0
  const stop = world.onFrame((seconds, delta) => {
    done = Math.min(length, done + speed * delta)
    line.getPointAt(done / length, raft.position)
    line.getTangentAt(done / length, heading)
    raft.position.y = 0.05 + Math.sin(seconds * 3) * 0.015
    raft.rotation.set(0, Math.atan2(heading.x, heading.z), Math.sin(seconds * 2.2) * 0.05)
    if (done < length) return
    stop()
    world.remove(raft)
    onArrival()
  })
}
