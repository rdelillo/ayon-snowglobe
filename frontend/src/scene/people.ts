import * as THREE from 'three'
import { artisan } from '../art/figures'
import { toWorld } from '../art/kit'
import type { Place } from '../model/layout'
import type { World } from './world'

/** Someone walks to another workshop in this many seconds. */
const WALK_S = 3
/** Someone who just published jumps for joy for this long: three hops. */
const CHEER_S = 1.2
/** At most this many stand before one workshop: a few faces, not a crowd. */
const MOST_AT_WORKSHOP = 4
/** How far before the middle of their workshop they stand: at the edge of its lot, by the street, not hidden by its walls. */
const OUT = 1.05

/** The artists who published lately, each standing in front of their department, dressed in its colour. */
export class Inhabitants {
  private readonly people = new Map<string, { body: THREE.Object3D; facing: number; phase: number; floor: number }>()

  /** `colorOf` says the colour of a workshop; `floorAt`, how high the ground is where someone stands: on a stage, they stand on it. */
  constructor(
    private readonly world: World,
    private readonly placeOf: (taskType: string) => Place | undefined,
    private readonly colorOf: (taskType: string) => THREE.ColorRepresentation,
    private readonly floorAt: (at: THREE.Vector3) => number = () => 0,
  ) {
    // Nobody stands like a statue: each looks about, in their own time.
    world.onFrame((seconds) => {
      for (const { body, facing, phase } of this.people.values()) body.rotation.y = facing + 0.35 * Math.sin(seconds * 0.6 + phase)
    })
  }

  /** Put everyone where they belong: newcomers appear, the others walk over, the rest leave. */
  update(places: Map<string, string>) {
    const here = new Set<string>()
    const queues = new Map<string, number>()
    // In name order, so that people keep their place in the queue from one update to the next.
    for (const name of [...places.keys()].sort()) {
      const taskType = places.get(name)!
      const department = this.placeOf(taskType)
      if (!department) continue
      const nth = queues.get(taskType) ?? 0
      if (nth >= MOST_AT_WORKSHOP) continue
      queues.set(taskType, nth + 1)
      // People gather between the building and the street, in one loose row.
      const towardsStreet = toWorld(department.gate).sub(toWorld(department.spot)).normalize()
      const sideways = new THREE.Vector3(-towardsStreet.z, 0, towardsStreet.x)
      const spot = toWorld(department.spot)
        .addScaledVector(towardsStreet, OUT + (nth % 2) * 0.08)
        .addScaledVector(sideways, (nth - 1.5) * 0.3)
      this.moveTo(name, spot, towardsStreet, taskType)
      here.add(name)
    }
    for (const [name, { body }] of this.people) {
      if (here.has(name)) continue
      this.world.remove(body)
      this.people.delete(name)
    }
  }

  /** Someone who just published jumps for joy where they stand. */
  cheer(name: string) {
    const person = this.people.get(name)
    if (!person) return
    let age = 0
    const stop = this.world.onFrame((_, delta) => {
      age = Math.min(CHEER_S, age + delta)
      person.body.position.y = person.floor + Math.abs(Math.sin((age / CHEER_S) * 3 * Math.PI)) * 0.18
      if (age === CHEER_S) stop()
    })
  }

  private moveTo(name: string, spot: THREE.Vector3, towards: THREE.Vector3, taskType: string) {
    const person = this.people.get(name)
    // Wherever they stand, people look down the street.
    const facing = Math.atan2(towards.x, towards.z)
    const floor = this.floorAt(spot)
    spot.y = floor
    if (person) Object.assign(person, { facing, floor })
    if (!person) {
      const body = this.world.add(artisan(this.colorOf(taskType)))
      body.position.copy(spot)
      this.people.set(name, { body, facing, phase: Math.random() * Math.PI * 2, floor })
    } else if (person.body.position.distanceTo(spot) > 0.01) {
      const from = person.body.position.clone()
      let age = 0
      const stop = this.world.onFrame((seconds, delta) => {
        age += delta
        person.body.position.lerpVectors(from, spot, Math.min(1, age / WALK_S))
        // They hop over.
        person.body.position.y += age < WALK_S ? Math.abs(Math.sin(seconds * 6)) * 0.05 : 0
        if (age >= WALK_S) stop()
      })
    }
  }
}
