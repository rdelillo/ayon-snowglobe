import * as THREE from 'three'
import { liftOf, toHex } from '../art/kit'
import type { World } from './world'

// The ways a box travels besides being carried: down a zipline, under a drone.

/** A zipline sags this much in its middle; a load runs down it in this many seconds, slower at first. */
const [SAG, ZIP_S] = [0.5, 5]
/** A drone flies this high over the village, at this speed; it rises and lands in this many seconds. */
const [DRONE_HEIGHT, DRONE_SPEED, LIFT_S] = [3.2, 1.1, 1]
/** Over the slopes of the valley it keeps this far above the ground, clear of the tallest trees. */
const OVER_FOREST = 2.8

/** A zipline is a fine waxed rope of walnut brown: drawn, not a pipe, and never mistaken for the golden threads of the chain. */
const CABLE = new THREE.MeshBasicMaterial({ color: 0x5e4a36 })
const CABLE_RADIUS = 0.007
const DARK = new THREE.MeshStandardMaterial({ color: 0x3a3a44, flatShading: true })
const ROTOR = new THREE.MeshBasicMaterial({ color: 0xd9e4f0, transparent: true, opacity: 0.55, depthWrite: false })
// The shapes of the pulley and the drone, made once and shared by all.
const PULLEY = new THREE.CylinderGeometry(0.06, 0.06, 0.05, 8).rotateX(Math.PI / 2)
const [DRONE_BODY, DRONE_ARM, DRONE_ROTOR] = [new THREE.BoxGeometry(0.22, 0.08, 0.22), new THREE.BoxGeometry(0.22, 0.025, 0.03), new THREE.CylinderGeometry(0.11, 0.11, 0.01, 10)]
/** Where a moving thing heads, reused from one picture to the next. */
const heading = new THREE.Vector3()

/** The line of a zipline from a roof to the pile, sagging in its middle. */
export function lineOf(from: THREE.Vector3, to: THREE.Vector3): THREE.QuadraticBezierCurve3 {
  const middle = from.clone().lerp(to, 0.5)
  middle.y -= SAG
  return new THREE.QuadraticBezierCurve3(from.clone(), middle, to.clone())
}


/**
 * The cable of a workshop's zipline, strung for good from its roof to the pile, as a real one is: `roof` moves as the
 * building grows, and the cable with it. `isStrung` says, now and then, whether it may hang: not through a building.
 */
export function stringCable(world: World, roof: THREE.Vector3, to: THREE.Vector3, isStrung: () => boolean): THREE.Object3D {
  const cable = world.add(new THREE.Mesh(new THREE.BufferGeometry(), CABLE))
  const strung = new THREE.Vector3(NaN)
  let askedAt = -Infinity
  world.onFrame((seconds) => {
    if (seconds - askedAt > 1 || askedAt > seconds) [askedAt, cable.visible] = [seconds, isStrung()]
    if (strung.equals(roof)) return
    strung.copy(roof)
    cable.geometry.dispose()
    cable.geometry = new THREE.TubeGeometry(lineOf(roof, to), 24, CABLE_RADIUS, 5)
  })
  return cable
}

/** The mast a zipline comes down to, at the edge of the plaza: a slim brass pole, a small cap. */
const MAST_BRASS = new THREE.MeshStandardMaterial({ color: 0xb8945a, metalness: 0.6, roughness: 0.4 })
const [MAST_POLE, MAST_CAP] = [new THREE.CylinderGeometry(0.03, 0.04, 1, 8).translate(0, 0.5, 0), new THREE.SphereGeometry(0.06, 10, 8)]
export function raiseMast(world: World, foot: THREE.Vector3, height: number): THREE.Object3D {
  const pole = new THREE.Mesh(MAST_POLE, MAST_BRASS)
  pole.scale.y = height
  const cap = new THREE.Mesh(MAST_CAP, MAST_BRASS)
  cap.position.y = height
  const mast = world.add(new THREE.Group().add(pole, cap))
  mast.position.copy(foot)
  return mast
}

/** A load slides down its workshop's cable from the roof to the pile, hanging under its pulley. */
export function zipline(world: World, from: THREE.Vector3, to: THREE.Vector3, load: THREE.Object3D, inHaste: boolean, onArrival: () => void) {
  const line = lineOf(from, to)
  const pulley = new THREE.Mesh(PULLEY, DARK)
  load.position.y = -0.42
  const rider = world.add(new THREE.Group().add(pulley, load))
  let age = 0
  const stop = world.onFrame((_seconds, delta) => {
    age = Math.min(1, age + delta / (inHaste ? ZIP_S / 2 : ZIP_S))
    // It gathers speed down the cable, swinging forward under it.
    const along = age * age
    line.getPointAt(along, rider.position)
    line.getTangentAt(along, heading)
    rider.rotation.y = Math.atan2(heading.x, heading.z)
    load.rotation.x = -0.35 * Math.sin(age * Math.PI)
    if (age < 1) return
    stop()
    world.remove(rider)
    onArrival()
  })
}

/** A small drone: a body, four arms, and four rotors that spin. */
function drone(): { body: THREE.Group; rotors: THREE.Object3D[] } {
  const body = new THREE.Group().add(new THREE.Mesh(DRONE_BODY, DARK))
  const rotors = [0, 1, 2, 3].map((nth) => {
    const bearing = Math.PI / 4 + (nth * Math.PI) / 2
    const [x, z] = [Math.cos(bearing) * 0.22, Math.sin(bearing) * 0.22]
    const arm = new THREE.Mesh(DRONE_ARM, DARK)
    arm.position.set(x / 2, 0.02, z / 2)
    arm.rotation.y = -bearing
    const rotor = new THREE.Mesh(DRONE_ROTOR, ROTOR)
    rotor.position.set(x, 0.06, z)
    body.add(arm, rotor)
    return rotor
  })
  return { body, rotors }
}

/** A drone lifts a load off, flies high over the village and sets it down. */
export function flyDrone(world: World, from: THREE.Vector3, to: THREE.Vector3, load: THREE.Object3D, inHaste: boolean, onArrival: () => void) {
  const { body, rotors } = drone()
  load.position.y = -0.4
  const flyer = world.add(body.add(load))
  // As high as the highest ground on its way calls for: the forest climbs the sides of the valley.
  const highest = Math.max(...Array.from({ length: 33 }, (_, nth) => liftOf(toHex(from.clone().lerp(to, nth / 32)))))
  const height = Math.max(DRONE_HEIGHT, highest + OVER_FOREST)
  // Straight up out of where it stands, level over the forest, straight down: a slope may rise right beside either end.
  const way = new THREE.CatmullRomCurve3([from, from.clone().setY(height), to.clone().setY(height), to], false, 'centripetal')
  const seconds = 2 * LIFT_S + way.getLength() / (inHaste ? DRONE_SPEED * 2 : DRONE_SPEED)
  let age = 0
  const stop = world.onFrame((_clock, delta) => {
    age = Math.min(1, age + delta / seconds)
    // Smooth off, smooth down, and a steady pace between the two: it gathers speed, and loses it, in the time of a lift.
    const gathering = LIFT_S / seconds
    const flown = age < gathering ? (age * age) / (2 * gathering) : age > 1 - gathering ? 1 - gathering - (1 - age) ** 2 / (2 * gathering) : age - gathering / 2
    way.getPointAt(flown / (1 - gathering), flyer.position)
    flyer.position.y += 0.4
    flyer.rotation.z = 0.15 * Math.sin(age * Math.PI)
    for (const rotor of rotors) rotor.rotation.y += delta * 40
    if (age < 1) return
    stop()
    world.remove(flyer)
    onArrival()
  })
}
