import * as THREE from 'three'
import { copyOf, kitMaterial, toWorld } from '../art/kit'
import { route, type Hex, type VillageLayout } from '../model/layout'
import type { Arrival, Fate } from '../model/rules'
import { play } from '../sound'
import { windAt } from './sky'
import type { World } from './world'

/** What crates travel between. */
export interface Setting {
  world: World
  layout: VillageLayout
  /** The church: it bounces when a crate comes in. */
  church: THREE.Object3D
  harbour: Harbour
}

/** How far a crate travels in a second along a road: a hexagon is 2 wide. */
const CRATE_SPEED = 4
const CRATE_SIZE = 1.6
/** A parachuted crate comes down from this height, in this many seconds. */
const [SKY, FALL_S] = [9, 2.6]
const WALK_S = 1.5
const SAIL_S = 5
/** The water of the river lies this far under the grass. */
const WATER_LEVEL = -0.12
const HARVEST_GOLD = 0xffd75e
const SENT_BACK_RED = 0xff6a55
/** The review tent is dimmed to this grey when no review is going on. */
const TENT_ASLEEP = 0x8a8a8a

// The few shapes the pack lacks. Each is made once: a copy shares its form and its colour.
const solid = (color: number) => new THREE.MeshStandardMaterial({ color })
const SHAPES = {
  canopy: new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf4f1e8, side: THREE.DoubleSide })),
  hull: new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.7, 4, 10), solid(0xa8683a)),
  flame: new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 7), new THREE.MeshBasicMaterial({ color: 0xffa62b })),
  coat: new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.12, 4, 10), solid(0xc8402f)),
  face: new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), solid(0xf1c9a5)),
  hat: new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), solid(0x6b4a2f)),
  pole: new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.9), solid(0x6b4a2f)),
  cloth: new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.02)),
  puff: new THREE.SphereGeometry(0.1, 8, 6),
}
/** A puff of smoke fades as it rises: the nth puffs of all chimneys are the same age, and share their material. */
const PUFFS = Array.from({ length: 4 }, () => new THREE.MeshBasicMaterial({ color: 0xf2f2f2, transparent: true }))

/** The pack's material in another colour, made once per colour. */
const tinted = new Map<number, THREE.Material>()
function tint(color: number): THREE.Material {
  if (!tinted.has(color)) tinted.set(color, Object.assign(kitMaterial(), { color: new THREE.Color(color) }))
  return tinted.get(color)!
}

/** Move an object through points in a straight line at a steady speed, hopping a little, then call `onArrival`. */
function moveAlong(world: World, object: THREE.Object3D, points: THREE.Vector3[], speed: number, onArrival?: () => void) {
  let [leg, done] = [0, 0]
  object.position.copy(points[0])
  const stop = world.onFrame((seconds, delta) => {
    done += speed * delta
    while (leg < points.length - 1 && done >= points[leg].distanceTo(points[leg + 1])) {
      done -= points[leg].distanceTo(points[leg + 1])
      leg++
    }
    if (leg === points.length - 1) {
      stop()
      onArrival?.()
      return
    }
    const length = points[leg].distanceTo(points[leg + 1])
    object.position.lerpVectors(points[leg], points[leg + 1], done / length)
    object.position.y += Math.abs(Math.sin(seconds * 9)) * 0.04
  })
}

/** Carry a crate out of a building, along the roads, into another, then let it go. */
function carry(setting: Setting, from: { spot: Hex; gate: Hex }, to: { spot: Hex; gate: Hex }, color?: number, onArrival?: () => void) {
  const { world, layout } = setting
  const crate = world.add(copyOf('crate_A_big'))
  crate.scale.setScalar(CRATE_SIZE)
  if (color) (crate as THREE.Mesh).material = tint(color)
  const way = [from.spot, ...route(layout, from.gate, to.gate), to.spot].map((hex) => toWorld(hex))
  moveAlong(world, crate, way, CRATE_SPEED, () => {
    world.remove(crate)
    onArrival?.()
  })
}

/**
 * A new version reaches the church: out of its department and along the road, under a parachute
 * for an ingest, or in gold from the mill for a render from the farm.
 */
export function showArrival(setting: Setting, arrival: Arrival, taskType: string | null) {
  const { world, layout, church } = setting
  const door = { spot: layout.church, gate: layout.church }
  // The church takes the crate in with a knock and a little bounce.
  const bounce = () => {
    play('arrival')
    let age = 0
    const stop = world.onFrame((_seconds, delta) => {
      age += delta
      church.scale.y = 1 + 0.08 * Math.sin(Math.min(1, age / 0.2) * Math.PI)
      if (age >= 0.2) stop()
    })
  }
  const department = layout.departments.get(taskType ?? '')

  if (arrival === 'harvest') {
    carry(setting, layout.mill, door, HARVEST_GOLD, bounce)
  } else if (arrival === 'parachute' || !department) {
    // A version without a department of its own also comes from the sky, onto the plaza.
    parachute(world, toWorld(layout.dock.gate).lerp(toWorld(layout.church), 0.5), bounce)
  } else {
    carry(setting, department, door, undefined, bounce)
  }
}

/** A crate comes down under its parachute, then both go. */
function parachute(world: World, to: THREE.Vector3, onArrival: () => void) {
  const drop = world.add(new THREE.Group())
  const crate = copyOf('crate_A_big')
  crate.scale.setScalar(CRATE_SIZE)
  const canopy = SHAPES.canopy.clone()
  canopy.position.y = 0.55
  drop.add(crate, canopy)
  moveAlong(world, drop, [to.clone().setY(SKY), to], SKY / FALL_S, () => {
    world.remove(drop)
    onArrival()
  })
}

/** A change of status: a delivered version leaves by canoe, a version sent back returns to its department in red. */
export function showFate(setting: Setting, fate: Fate, taskType: string | null) {
  const { layout, harbour } = setting
  const church = { spot: layout.church, gate: layout.church }
  const department = layout.departments.get(taskType ?? '')
  if (fate === 'delivered') {
    // Down the lane to the last road before the bridge, where the canoe waits.
    carry(setting, church, { spot: layout.dock.gate, gate: layout.dock.gate }, undefined, () => harbour.sail())
  } else if (fate === 'sentBack' && department) {
    play('sentBack')
    carry(setting, church, department, SENT_BACK_RED)
  }
}

/** The canoe moored by the bridge: deliveries leave the village by the river. */
export class Harbour {
  private readonly canoe: THREE.Mesh
  private readonly mooring: THREE.Vector3
  private isAway = false

  constructor(
    private readonly world: World,
    dock: Hex,
  ) {
    // A long, low hull: the pack has no boat.
    this.canoe = world.add(SHAPES.hull.clone())
    this.canoe.rotation.z = Math.PI / 2
    this.canoe.scale.z = 0.55
    this.canoe.castShadow = true
    this.mooring = toWorld(dock, WATER_LEVEL)
    this.canoe.position.copy(this.mooring)
  }

  /** Downriver and out of sight, then back to the bridge. A crate that comes while the canoe is away leaves no second canoe. */
  sail() {
    if (this.isAway) return
    this.isAway = true
    play('delivery')
    let age = 0
    const stop = this.world.onFrame((_seconds, delta) => {
      age += delta
      // Half the time going west and shrinking out of sight, half the time coming back.
      const away = Math.sin(Math.min(1, age / (2 * SAIL_S)) * Math.PI)
      this.canoe.position.x = this.mooring.x - 14 * away
      this.canoe.scale.setScalar(1 - 0.9 * away).setZ(0.55 * (1 - 0.9 * away))
      if (age < 2 * SAIL_S) return
      stop()
      this.isAway = false
    })
  }
}

/** The cloth of the review tent, made once: there is one tent at a time. */
let tentCanvas: THREE.MeshStandardMaterial | undefined

/** The review tent: it brightens and shows its sign while a review session is going on. */
export class ReviewTent {
  private readonly canvas = (tentCanvas ??= kitMaterial())
  private readonly sign: HTMLElement
  private litUntil = 0

  constructor(world: World, spot: Hex) {
    const at = toWorld(spot)
    const tent = world.add(copyOf('tent')) as THREE.Mesh
    tent.material = this.canvas
    tent.scale.setScalar(1.7)
    tent.position.copy(at).add(new THREE.Vector3(-0.15, 0, -0.1))
    // The stage beside it is where the reviews are shown.
    world.add(copyOf('building_stage_A')).position.copy(at).add(new THREE.Vector3(0.5, 0, 0.4))
    this.sign = world.label('Review in progress', at.clone().setY(1.2))
    this.refresh()
  }

  /** Someone just commented or changed the status of a version in a review session. */
  lightUp(forMs: number) {
    this.litUntil = Date.now() + forMs
    this.refresh()
  }

  /** The light goes out by itself when the review has been quiet for long enough. */
  refresh() {
    const isLit = Date.now() < this.litUntil
    this.canvas.color.set(isLit ? 0xffffff : TENT_ASLEEP)
    this.sign.hidden = !isLit
  }
}

/** A campfire that never goes out, and lights the plaza at night. */
export function lightFire(world: World, spot: Hex) {
  const at = toWorld(spot).add(new THREE.Vector3(-0.3, 0, 0.45))
  const flame = world.add(SHAPES.flame.clone())
  flame.position.copy(at).setY(0.15)
  world.add(new THREE.PointLight(0xff9a3c, 3, 5)).position.copy(at).setY(0.5)
  world.onFrame((seconds) => (flame.scale.y = 0.85 + 0.25 * Math.sin(seconds * 13)))
}

/** Smoke rises from a busy building and leans with the wind: the busier, the thicker. */
export class Chimneys {
  private readonly smoke = new Map<THREE.Object3D, { thickness: number }>()

  constructor(private readonly world: World) {}

  /** `thickness` goes from 0 (no smoke) to 1 (four puffs at a time). */
  set(building: THREE.Object3D, thickness: number) {
    // A building that never smoked gets no chimney.
    if (!thickness && !this.smoke.has(building)) return
    const smoke = this.smoke.get(building) ?? this.build(building)
    smoke.thickness = thickness
  }

  private build(building: THREE.Object3D) {
    const smoke = { thickness: 0 }
    const top = new THREE.Box3().setFromObject(building).max.y
    const puffs = PUFFS.map((material) => this.world.add(new THREE.Mesh(SHAPES.puff, material)))
    this.world.onFrame((seconds) => {
      const wind = windAt(seconds)
      puffs.forEach((puff, index) => {
        // Each puff rises for four seconds, one after the other; a thin smoke shows only the first ones.
        const age = (seconds / 4 + index / puffs.length) % 1
        puff.visible = index < Math.ceil(smoke.thickness * puffs.length)
        puff.position.set(building.position.x + age * (0.3 + wind), top + age * 1.3, building.position.z)
        puff.scale.setScalar(0.6 + age * 1.6)
        puff.material.opacity = 0.75 * (1 - age)
      })
    })
    this.smoke.set(building, smoke)
    return smoke
  }
}

/** The artists who published lately, each standing in front of their department. */
export class Villagers {
  private readonly people = new Map<string, { body: THREE.Group; tag: HTMLElement }>()

  constructor(
    private readonly world: World,
    private readonly placeOf: (taskType: string) => { spot: Hex; gate: Hex } | undefined,
  ) {}

  /** Put everyone where they belong: newcomers appear, the others walk over, the rest leave. */
  update(places: Map<string, string>) {
    const present = new Set<string>()
    const queues = new Map<string, number>()
    // In name order, so that people keep their place in the queue from one update to the next.
    for (const name of [...places.keys()].sort()) {
      const taskType = places.get(name)!
      const department = this.placeOf(taskType)
      if (!department) continue
      const rank = queues.get(taskType) ?? 0
      queues.set(taskType, rank + 1)
      // People queue between the building and the street, in rows of four.
      const towardsStreet = toWorld(department.gate).sub(toWorld(department.spot)).normalize()
      const sideways = new THREE.Vector3(-towardsStreet.z, 0, towardsStreet.x)
      const spot = toWorld(department.spot)
        .addScaledVector(towardsStreet, 0.75 + Math.floor(rank / 4) * 0.25)
        .addScaledVector(sideways, ((rank % 4) - 1.5) * 0.3)
      this.moveTo(name, spot)
      present.add(name)
    }
    for (const [name, { body, tag }] of this.people) {
      if (present.has(name)) continue
      this.world.remove(body)
      tag.remove()
      this.people.delete(name)
    }
  }

  private moveTo(name: string, spot: THREE.Vector3) {
    const person = this.people.get(name)
    if (!person) {
      const body = this.world.add(trapper())
      body.position.copy(spot)
      // The name tag follows the body: it is given the body's own position.
      this.people.set(name, { body, tag: this.world.label(name, body.position, 'person') })
    } else if (person.body.position.distanceTo(spot) > 0.01) {
      const from = person.body.position.clone()
      let age = 0
      const stop = this.world.onFrame((_seconds, delta) => {
        age += delta
        person.body.position.lerpVectors(from, spot, Math.min(1, age / WALK_S))
        if (age >= WALK_S) stop()
      })
    }
  }
}

/** A trapper in a red coat and a fur hat: the pack has no people. */
function trapper(): THREE.Group {
  const person = new THREE.Group()
  const [coat, face, hat] = [SHAPES.coat.clone(), SHAPES.face.clone(), SHAPES.hat.clone()]
  coat.position.y = 0.13
  face.position.y = 0.3
  hat.position.y = 0.31
  person.add(coat, face, hat)
  person.traverse((part) => (part.castShadow = true))
  return person
}

/** The cloth of the flags, made once per colour. */
const cloths = new Map<string, THREE.Material>()

/** A flag on its pole, in the exact colour of a department. */
export function flag(color: string): THREE.Group {
  if (!cloths.has(color)) cloths.set(color, new THREE.MeshStandardMaterial({ color }))
  const group = new THREE.Group()
  const [pole, cloth] = [SHAPES.pole.clone(), SHAPES.cloth.clone()]
  cloth.material = cloths.get(color)!
  pole.position.y = 0.45
  cloth.position.set(0.18, 0.78, 0)
  group.add(pole, cloth)
  group.traverse((part) => (part.castShadow = true))
  return group
}
