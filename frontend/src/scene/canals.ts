import * as THREE from 'three'
import { WATER, toWorld } from '../art/kit'
import type { Hex } from '../model/layout'
import type { World } from './world'

/** A canal is this wide, its stone banks included, and its water this wide. */
const [BANKS, FLOW] = [0.7, 0.46]
/** A raft glides this far in a second: slower than a present hops, it is a boat. */
const GLIDE = 0.45
const STONE = new THREE.MeshStandardMaterial({ color: 0x9c9586, roughness: 1, flatShading: true })
/** The water shimmers: it is a little brighter than the lake, and lit by itself at night. */
const FLOWING = new THREE.MeshStandardMaterial({ color: WATER, emissive: WATER, emissiveIntensity: 0.15, roughness: 0.3 })
const RAFT = new THREE.MeshStandardMaterial({ color: 0x8a5a33, flatShading: true })
const PLANKS = new THREE.BoxGeometry(0.42, 0.06, 0.3)

/** The line a canal follows: from halfway along its first stretch, clear of the plaza, to the end of its street. */
export function courseOf(canal: Hex[]): THREE.CatmullRomCurve3 {
  const points = canal.map((hex) => toWorld(hex))
  points[0] = points[0].clone().lerp(points[1], 0.5)
  return new THREE.CatmullRomCurve3(points, false, 'centripetal')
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

/** The canals of a village: water between stone banks, down the middle of their streets. */
export function digCanals(world: World, canals: Hex[][]) {
  for (const canal of canals) {
    const line = courseOf(canal)
    const banks = new THREE.Mesh(strip(line, BANKS, 0.03), STONE)
    const water = new THREE.Mesh(strip(line, FLOW, 0.045), FLOWING)
    banks.receiveShadow = water.receiveShadow = true
    world.add(new THREE.Group().add(banks, water))
  }
}

/**
 * A load floats down a canal on a raft, from the hexagon `from` of the canal to the plaza, bobbing as it goes,
 * then `onArrival` is called where the canal meets the plaza.
 */
export function floatDown(world: World, canal: Hex[], from: number, load: THREE.Object3D, inHaste: boolean, onArrival: () => void) {
  const points = canal.slice(0, from + 1).map((hex) => toWorld(hex))
  points[0] = points[0].clone().lerp(points[1], 0.5)
  const line = new THREE.CatmullRomCurve3(points.reverse(), false, 'centripetal')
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
