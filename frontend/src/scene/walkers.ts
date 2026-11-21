import * as THREE from 'three'
import { TRAPPER } from '../art/figures'
import { toWorld } from '../art/kit'
import { keyOf, route, type Land, type Place } from '../model/layout'
import type { World } from './world'

// Nameless villagers walk the streets between workshops, as in a city builder: the busier a workshop, the more of its people
// are out. They are nobody in particular: no name, no count, never one person shown above another.

/** At most this many walk out of one workshop; one for each this many of its versions of the last hour. */
const [MOST_PER_WORKSHOP, VERSIONS_EACH] = [3, 1]
/** How fast they walk, and how long they stay where they went before walking on. */
const [PACE, STAY_S] = [0.55, 2]
/** They keep to one side of the street. */
const KERB = 0.32
/** Drawn a little smaller than the artists who stand by their workshops. */
const SIZE = 0.8

interface Walker {
  body: THREE.Object3D
  home: Place
  /** Where it is, or is walking to. */
  at: Place
  way?: THREE.CatmullRomCurve3
  length: number
  done: number
  staying: number
  /** Told to go home for good: it vanishes there. */
  isLeaving: boolean
}

export class Walkers {
  private readonly walkers = new Map<string, Walker[]>()

  /**
   * `placeOf` says where a workshop stands; `partners`, the workshops it works with, whom its people visit;
   * `square`, where they go when it works with nobody.
   */
  constructor(
    private readonly world: World,
    private readonly land: Land,
    private readonly placeOf: (taskType: string) => Place | undefined,
    private readonly partners: (taskType: string) => string[],
    private readonly square: Place,
  ) {
    world.onFrame((seconds, delta) => {
      const isOut = world.darkness < 0.7
      for (const [taskType, walkers] of this.walkers) {
        for (const walker of [...walkers]) {
          walker.body.visible = isOut && !!walker.way
          if (walker.staying > 0) {
            walker.staying -= delta
            if (walker.staying <= 0) this.walkOn(taskType, walker)
            continue
          }
          if (!walker.way) continue
          walker.done = Math.min(walker.length, walker.done + PACE * delta)
          const along = walker.done / walker.length
          walker.way.getPointAt(along, walker.body.position)
          // A step: a little bounce.
          walker.body.position.y = Math.abs(Math.sin(seconds * 9 + walker.length)) * 0.03
          const ahead = walker.way.getTangentAt(along)
          walker.body.rotation.y = Math.atan2(ahead.x, ahead.z)
          if (walker.done < walker.length) continue
          if (walker.at === walker.home && walker.isLeaving) {
            this.world.remove(walker.body)
            walkers.splice(walkers.indexOf(walker), 1)
          } else walker.staying = STAY_S
        }
      }
    })
  }

  /** As many out of each workshop as its versions of the last hour call for: none while `counts` is empty. */
  update(counts: Map<string, number>) {
    for (const taskType of new Set([...counts.keys(), ...this.walkers.keys()])) {
      const home = this.placeOf(taskType)
      if (!home) continue
      const wanted = Math.min(MOST_PER_WORKSHOP, Math.ceil((counts.get(taskType) ?? 0) / VERSIONS_EACH))
      const walkers = this.walkers.get(taskType) ?? []
      this.walkers.set(taskType, walkers)
      const staying = walkers.filter((walker) => !walker.isLeaving)
      staying.slice(wanted).forEach((walker) => (walker.isLeaving = true))
      // Those on their way home for good are called back first, before anyone new sets out.
      for (const walker of walkers.filter((each) => each.isLeaving).slice(0, Math.max(0, wanted - staying.length))) {
        walker.isLeaving = false
        staying.push(walker)
      }
      // Someone leaves a workshop a moment after the one before.
      for (let nth = staying.length; nth < wanted; nth++) {
        const body = this.world.add(TRAPPER.clone())
        body.scale.multiplyScalar(SIZE)
        body.visible = false
        walkers.push({ body, home, at: home, length: 1, done: 1, staying: 0.01 + nth * 1.5, isLeaving: false })
      }
    }
  }

  /** Everyone gone at once, as when the history of the village plays: nobody of today is there. */
  clear() {
    for (const walkers of this.walkers.values()) for (const { body } of walkers) this.world.remove(body)
    this.walkers.clear()
  }

  /** From home to a partner or the square; from there, back home: along the roads, keeping to one side. */
  private walkOn(taskType: string, walker: Walker) {
    const from = walker.at
    let to = walker.home
    if (from === walker.home) {
      // Gone home for good: it does not set out again.
      if (walker.isLeaving) {
        this.world.remove(walker.body)
        const walkers = this.walkers.get(taskType)!
        return void walkers.splice(walkers.indexOf(walker), 1)
      }
      const partners = this.partners(taskType).flatMap((other) => this.placeOf(other) ?? [])
      to = partners.length ? partners[Math.floor(Math.random() * partners.length)] : this.square
    }
    const hexes = [from.spot, ...route(this.land, from.gate, to.gate), to.spot].filter((hex, nth, all) => nth === 0 || keyOf(hex) !== keyOf(all[nth - 1]))
    const points = hexes.map((hex) => toWorld(hex))
    if (points.length < 2) return void (walker.staying = STAY_S)
    // Each keeps to the side of the street away from its canal, whichever way they walk: the canals run on the other
    // side of the streets as they leave the plaza, the church being in the middle of the map. They start and end at
    // the door, not in the middle of the building.
    const side = points.map((point, nth) => {
      const ahead = (points[nth + 1] ?? point).clone().sub(points[nth - 1] ?? point)
      if (ahead.dot(point) < 0) ahead.negate()
      return point.clone().add(new THREE.Vector3(ahead.z, 0, -ahead.x).normalize().multiplyScalar(KERB))
    })
    side[0].lerp(side[1], 0.6)
    side[side.length - 1].lerp(side[side.length - 2], 0.6)
    walker.way = new THREE.CatmullRomCurve3(side, false, 'centripetal')
    walker.length = Math.max(0.01, walker.way.getLength())
    walker.done = 0
    walker.at = to
  }
}
