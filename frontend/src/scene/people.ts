import * as THREE from 'three'
import { TRAPPER } from '../art/figures'
import { toWorld } from '../art/kit'
import type { Place } from '../model/layout'
import type { World } from './world'

/** Someone walks to another workshop in this many seconds. */
const WALK_S = 3

/** The artists who published lately, each standing in front of their department. */
export class Villagers {
  private readonly people = new Map<string, { body: THREE.Object3D; tag: HTMLElement; facing: number; phase: number }>()

  constructor(
    private readonly world: World,
    private readonly placeOf: (taskType: string) => Place | undefined,
    /** What a click on someone's name does. */
    private readonly onPick: (name: string) => void,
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
      queues.set(taskType, nth + 1)
      // People gather between the building and the street, in loose rows of four.
      const towardsStreet = toWorld(department.gate).sub(toWorld(department.spot)).normalize()
      const sideways = new THREE.Vector3(-towardsStreet.z, 0, towardsStreet.x)
      const spot = toWorld(department.spot)
        .addScaledVector(towardsStreet, 0.75 + Math.floor(nth / 4) * 0.25 + (nth % 2) * 0.08)
        .addScaledVector(sideways, ((nth % 4) - 1.5) * 0.3)
      this.moveTo(name, spot, towardsStreet)
      here.add(name)
    }
    for (const [name, { body, tag }] of this.people) {
      if (here.has(name)) continue
      this.world.remove(body)
      tag.remove()
      this.people.delete(name)
    }
  }

  private moveTo(name: string, spot: THREE.Vector3, towards: THREE.Vector3) {
    const person = this.people.get(name)
    // Wherever they stand, people look down the street.
    const facing = Math.atan2(towards.x, towards.z)
    if (person) person.facing = facing
    if (!person) {
      // The pack has no people: a trapper.
      const body = this.world.add(TRAPPER.clone())
      body.position.copy(spot)
      // The name tag follows the body: it is given the body's own position.
      const tag = this.world.label(name, body.position, 'person')
      tag.classList.add('clickable')
      tag.onclick = () => this.onPick(name)
      this.people.set(name, { body, tag, facing, phase: Math.random() * Math.PI * 2 })
    } else if (person.body.position.distanceTo(spot) > 0.01) {
      const from = person.body.position.clone()
      let age = 0
      const stop = this.world.onFrame((seconds, delta) => {
        age += delta
        person.body.position.lerpVectors(from, spot, Math.min(1, age / WALK_S))
        // They hop over.
        person.body.position.y = age < WALK_S ? Math.abs(Math.sin(seconds * 6)) * 0.05 : 0
        if (age >= WALK_S) stop()
      })
    }
  }
}
