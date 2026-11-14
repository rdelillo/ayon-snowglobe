import * as THREE from 'three'
import { BELT_HEIGHT } from '../art/figures'
import { toWorld } from '../art/kit'
import type { VillagePlan } from '../model/layout'
import type { World } from './world'

// The ways a present travels besides being carried: down a zipline, under a drone, along a conveyor belt.

/** A zipline sags this much in its middle; a load runs down it in this many seconds, slower at first. */
const [SAG, ZIP_S] = [0.5, 1.6]
/** A drone flies this high over the village, at this speed; it rises and lands in this many seconds. */
const [DRONE_HEIGHT, DRONE_SPEED, LIFT_S] = [3.2, 2.2, 0.6]
/** A conveyor belt carries a load at this speed. */
const BELT_SPEED = 0.9

const CABLE = new THREE.MeshBasicMaterial({ color: 0x2a1c14 })
const DARK = new THREE.MeshStandardMaterial({ color: 0x3a3a44, flatShading: true })
const ROTOR = new THREE.MeshBasicMaterial({ color: 0xd9e4f0, transparent: true, opacity: 0.55, depthWrite: false })
// The shapes of the pulley and the drone, made once and shared by all.
const PULLEY = new THREE.CylinderGeometry(0.06, 0.06, 0.05, 8).rotateX(Math.PI / 2)
const [DRONE_BODY, DRONE_ARM, DRONE_ROTOR] = [new THREE.BoxGeometry(0.22, 0.08, 0.22), new THREE.BoxGeometry(0.22, 0.025, 0.03), new THREE.CylinderGeometry(0.11, 0.11, 0.01, 10)]
/** Where a moving thing heads, reused from one picture to the next. */
const heading = new THREE.Vector3()

/** A load slides down a cable from a roof to the pile, hanging under its pulley; the cable is gone once it has arrived. */
export function zipline(world: World, from: THREE.Vector3, to: THREE.Vector3, load: THREE.Object3D, inHaste: boolean, onArrival: () => void) {
  const middle = from.clone().lerp(to, 0.5)
  middle.y -= SAG
  const line = new THREE.QuadraticBezierCurve3(from, middle, to)
  const cable = world.add(new THREE.Mesh(new THREE.TubeGeometry(line, 16, 0.015, 4), CABLE))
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
    world.remove(cable)
    cable.geometry.dispose()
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
  const way = new THREE.CubicBezierCurve3(from, from.clone().setY(DRONE_HEIGHT), to.clone().setY(DRONE_HEIGHT), to)
  const seconds = 2 * LIFT_S + way.getLength() / (inHaste ? DRONE_SPEED * 2 : DRONE_SPEED)
  let age = 0
  const stop = world.onFrame((_clock, delta) => {
    age = Math.min(1, age + delta / seconds)
    // Smooth off, smooth down.
    way.getPoint(age * age * (3 - 2 * age), flyer.position)
    flyer.position.y += 0.4
    flyer.rotation.z = 0.15 * Math.sin(age * Math.PI)
    for (const rotor of rotors) rotor.rotation.y += delta * 40
    if (age < 1) return
    stop()
    world.remove(flyer)
    onArrival()
  })
}

/**
 * Where the conveyor belt of a village runs, at its height: from beside the pile, over the east side of the plaza,
 * to beside the warehouse. Full cartloads ride it into the warehouse.
 */
export function beltOf({ church, stock, warehouse }: Pick<VillagePlan, 'church' | 'stock' | 'warehouse'>): THREE.Vector3[] {
  const east = toWorld({ q: church.q + 1, r: church.r }, BELT_HEIGHT)
  return [toWorld(stock, BELT_HEIGHT).lerp(east, 0.35), east, toWorld(warehouse, BELT_HEIGHT).lerp(east, 0.35)]
}

/** A load rides a conveyor belt along `stops`, at the belt's height. */
export function convey(world: World, stops: THREE.Vector3[], load: THREE.Object3D, onArrival?: () => void) {
  const way = new THREE.CurvePath<THREE.Vector3>()
  stops.slice(1).forEach((stop, nth) => way.add(new THREE.LineCurve3(stops[nth], stop)))
  const length = way.getLength()
  const rider = world.add(load)
  let done = 0
  const stop = world.onFrame((_seconds, delta) => {
    done = Math.min(length, done + BELT_SPEED * delta)
    way.getPointAt(done / length, rider.position)
    if (done < length) return
    stop()
    world.remove(rider)
    onArrival?.()
  })
}
