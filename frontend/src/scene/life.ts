import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { copyOf, kitMaterial, toWorld } from '../art/kit'
import { keyOf, route, type Hex, type Land, type Place } from '../model/layout'
import type { Arrival, Fate } from '../model/rules'
import type { Publish } from '../model/village'
import { play } from '../sound'
import { windAt } from './sky'
import type { Site } from './valley'
import type { World } from './world'

/** Where crates travel: the roads of the map, and the village they belong to. */
export interface Setting {
  world: World
  land: Land
  site: Site
}

/** How far a porter walks in a second, and a crate slides down a zipline: a hexagon is 2 wide. */
const [PORTER_SPEED, ZIPLINE_SPEED] = [1.3, 2.2]
/** The pile of the day's crates is this many crates wide and deep, and this many high. */
const [STOCK_SIDE, STOCK_LAYERS] = [4, 4]
const CRATE_SIZE = 1.6
/** No two crates take quite the same line: each strays this far from the middle of the road, at most. */
const STRAY = 0.28
/** A parachuted crate comes down from this height, in this many seconds. */
const [SKY, FALL_S] = [9, 5]
const WALK_S = 3
const SAIL_S = 9
/** The water of the river lies this far under the grass. */
export const WATER_LEVEL = -0.12
const HARVEST_GOLD = 0xffd75e
const SENT_BACK_RED = 0xff6a55

// The few shapes the pack lacks. Each is made once: a copy shares its form and its colour.
const solid = (color: number) => new THREE.MeshStandardMaterial({ color })
const SHAPES = {
  canopy: new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf4f1e8, side: THREE.DoubleSide })),
  flame: new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 7), new THREE.MeshBasicMaterial({ color: 0xffa62b })),
  pole: new THREE.CylinderGeometry(0.015, 0.015, 0.9).translate(0, 0.45, 0),
  cloth: new THREE.BoxGeometry(0.34, 0.2, 0.02).translate(0.18, 0.78, 0),
  puff: new THREE.SphereGeometry(0.1, 8, 6),
}
const [FUR, COAT, SKIN, LEATHER, BARK] = [0x6b4a2f, 0xc8402f, 0xf1c9a5, 0x4a3524, 0xa8683a]
/** Every figure is drawn in one go: its parts are one shape, each point of which knows its colour. */
const PAINTED = new THREE.MeshStandardMaterial({ vertexColors: true })

/** A figure made of parts, each a shape of one colour at its place: [shape, colour, x, y, z]. */
function figure(parts: [THREE.BufferGeometry, number, number, number, number?][]): THREE.Mesh {
  const shapes = parts.map(([shape, color, x, y, z = 0]) => {
    const [placed, { r, g, b }] = [shape.toNonIndexed().translate(x, y, z), new THREE.Color(color)]
    const colors = new Float32Array(placed.getAttribute('position').count * 3).map((_, index) => [r, g, b][index % 3])
    return placed.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  })
  const whole = new THREE.Mesh(mergeGeometries(shapes), PAINTED)
  whole.castShadow = true
  return whole
}

/** A trapper, facing south: boots, a red coat with a belt, a beard and a fur hat with its tail. */
const TRAPPER = figure([
  [new THREE.BoxGeometry(0.05, 0.12, 0.07), LEATHER, -0.035, 0.06],
  [new THREE.BoxGeometry(0.05, 0.12, 0.07), LEATHER, 0.035, 0.06],
  [new THREE.CylinderGeometry(0.065, 0.095, 0.18, 8), COAT, 0, 0.2],
  [new THREE.CylinderGeometry(0.086, 0.09, 0.03, 8), LEATHER, 0, 0.16],
  [new THREE.BoxGeometry(0.04, 0.14, 0.05), COAT, -0.1, 0.2],
  [new THREE.BoxGeometry(0.04, 0.14, 0.05), COAT, 0.1, 0.2],
  [new THREE.SphereGeometry(0.07, 12, 10), SKIN, 0, 0.345],
  [new THREE.SphereGeometry(0.058, 10, 8), FUR, 0, 0.315, 0.03],
  [new THREE.CylinderGeometry(0.078, 0.074, 0.07, 10), FUR, 0, 0.405],
  [new THREE.BoxGeometry(0.035, 0.1, 0.03), FUR, 0.03, 0.36, -0.075],
])
// Larger than life, to be seen from above the roofs.
TRAPPER.scale.setScalar(1.5)

/** A porter, facing south: one of the village's helpers, in a green coat and a pointed red cap, arms up to carry. */
const PORTER = figure([
  [new THREE.BoxGeometry(0.045, 0.1, 0.06), LEATHER, -0.03, 0.05],
  [new THREE.BoxGeometry(0.045, 0.1, 0.06), LEATHER, 0.03, 0.05],
  [new THREE.CylinderGeometry(0.055, 0.085, 0.15, 8), 0x3f8f4a, 0, 0.17],
  [new THREE.BoxGeometry(0.035, 0.16, 0.04), 0x3f8f4a, -0.085, 0.3],
  [new THREE.BoxGeometry(0.035, 0.16, 0.04), 0x3f8f4a, 0.085, 0.3],
  [new THREE.SphereGeometry(0.06, 12, 10), SKIN, 0, 0.29],
  [new THREE.ConeGeometry(0.06, 0.1, 8), COAT, 0, 0.38],
])
PORTER.scale.setScalar(1.5)
/** Where a porter holds a crate: above the cap. */
const PORTER_HEIGHT = 0.62
const ROPE = new THREE.MeshStandardMaterial({ color: LEATHER })
/** No rope hangs lower than this, however long. */
const LOWEST_ROPE = 0.55

/** A canoe, lying west to east: a bark hull, dark inside, with two thwarts and a paddle across. */
const CANOE = figure([
  [new THREE.SphereGeometry(1, 16, 8).scale(0.5, 0.11, 0.15), BARK, 0, 0.03],
  [new THREE.SphereGeometry(1, 16, 8).scale(0.44, 0.06, 0.11), LEATHER, 0, 0.09],
  [new THREE.BoxGeometry(0.03, 0.02, 0.24), SKIN, -0.18, 0.12],
  [new THREE.BoxGeometry(0.03, 0.02, 0.24), SKIN, 0.18, 0.12],
  [new THREE.BoxGeometry(0.42, 0.015, 0.03), SKIN, 0, 0.135, 0.02],
])

/** A puff of smoke fades as it rises: the nth puffs of all chimneys are the same age, and share their material. */
const PUFFS = Array.from({ length: 4 }, () => new THREE.MeshBasicMaterial({ color: 0xf2f2f2, transparent: true }))

/** The pack's material in another colour, made once per colour. */
const tinted = new Map<number, THREE.Material>()
function tint(color: number): THREE.Material {
  if (!tinted.has(color)) tinted.set(color, Object.assign(kitMaterial(), { color: new THREE.Color(color) }))
  return tinted.get(color)!
}

/**
 * Move an object along a line at a steady speed, then call `onArrival`.
 * `onFoot`, it hops a little and faces where it goes.
 */
function moveAlong(world: World, object: THREE.Object3D, line: THREE.Curve<THREE.Vector3>, speed: number, onFoot: boolean, onArrival?: () => void) {
  const length = Math.max(0.01, line.getLength())
  let done = 0
  object.position.copy(line.getPointAt(0))
  const stop = world.onFrame((seconds, delta) => {
    done += speed * delta
    if (done >= length) {
      stop()
      onArrival?.()
      return
    }
    line.getPointAt(done / length, object.position)
    if (!onFoot) return
    const heading = line.getTangentAt(done / length)
    object.rotation.y = Math.atan2(heading.x, heading.z)
    object.position.y += Math.abs(Math.sin(seconds * 6 + length)) * 0.035
  })
}

/** A crate, in another colour and of another size if given. */
function crateOf(color?: number, size = CRATE_SIZE): THREE.Mesh {
  const crate = copyOf('crate_A_big') as THREE.Mesh
  crate.scale.setScalar(size)
  if (color) crate.material = tint(color)
  return crate
}

/** A porter carries a crate out of a building, along the roads, into another, then both go. */
function carry({ world, land }: Setting, from: Place, to: Place, color?: number, onArrival?: () => void) {
  // The crate is carried overhead.
  const crate = crateOf(color)
  crate.position.y = PORTER_HEIGHT
  const porter = world.add(new THREE.Group().add(PORTER.clone(), crate))
  // A smooth line through the middle of each hexagon of the way, a little to one side or the other.
  const hexes = [from.spot, ...route(land, from.gate, to.gate), to.spot].filter((hex, index, all) => index === 0 || keyOf(hex) !== keyOf(all[index - 1]))
  const way = hexes.map((hex) => toWorld(hex).add(new THREE.Vector3((Math.random() - 0.5) * 2 * STRAY, 0, (Math.random() - 0.5) * 2 * STRAY)))
  moveAlong(world, porter, new THREE.CatmullRomCurve3(way, false, 'centripetal'), PORTER_SPEED, true, () => {
    world.remove(porter)
    onArrival?.()
  })
}

/**
 * The production lines of the village: a rope from the roof of one department to the roof of another,
 * strung the first time work goes that way, down which what one makes slides to the other.
 */
export class Ziplines {
  private readonly ropes = new Map<string, THREE.Curve<THREE.Vector3>>()

  constructor(
    private readonly world: World,
    /** The top of each department's building. */
    private readonly roofs: Map<string, THREE.Vector3>,
  ) {}

  /** Slide a crate from a department to another. Returns how long the ride takes, in milliseconds: 0 when there is none. */
  send(from: string, to: string): number {
    const [start, end] = [this.roofs.get(from), this.roofs.get(to)]
    if (!start || !end || from === to) return 0
    const rope = this.ropes.get(`${from}>${to}`) ?? this.string(from, to, start, end)
    const crate = this.world.add(crateOf(undefined, CRATE_SIZE * 0.8))
    moveAlong(this.world, crate, rope, ZIPLINE_SPEED, false, () => this.world.remove(crate))
    return (rope.getLength() / ZIPLINE_SPEED) * 1000
  }

  /** A rope hangs from just under one roof to just under the other, sagging with its length but never down to the ground. */
  private string(from: string, to: string, start: THREE.Vector3, end: THREE.Vector3) {
    const [a, b] = [start.clone().setY(start.y - 0.25), end.clone().setY(end.y - 0.25)]
    const middle = a.clone().lerp(b, 0.5).setY(Math.max(LOWEST_ROPE, Math.min(a.y, b.y) - 0.05 * a.distanceTo(b)))
    const rope = new THREE.QuadraticBezierCurve3(a, middle, b)
    const shape = new THREE.TubeGeometry(rope, 24, 0.014, 5)
    shape.userData.isOwn = true
    this.world.add(new THREE.Mesh(shape, ROPE))
    this.ropes.set(`${from}>${to}`, rope)
    return rope
  }
}

/** The day's crates, piled beside the church: the pile grows with each crate that comes in. */
export class Stock {
  private readonly pile: THREE.InstancedMesh

  constructor(world: World, spot: Hex) {
    const crate = copyOf('crate_A_big') as THREE.Mesh
    this.pile = world.add(new THREE.InstancedMesh(crate.geometry, crate.material, STOCK_SIDE * STOCK_SIDE * STOCK_LAYERS))
    this.pile.castShadow = true
    const at = toWorld(spot)
    for (let nth = 0; nth < this.pile.count; nth++) {
      // Layer by layer, each a square, each crate a little askew.
      const [column, row, layer] = [nth % STOCK_SIDE, Math.floor(nth / STOCK_SIDE) % STOCK_SIDE, Math.floor(nth / STOCK_SIDE ** 2)]
      const place = new THREE.Matrix4().compose(
        new THREE.Vector3(at.x + (column - (STOCK_SIDE - 1) / 2) * 0.3, layer * 0.2, at.z + (row - (STOCK_SIDE - 1) / 2) * 0.3),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (((nth * 7) % 5) - 2) * 0.12),
        new THREE.Vector3(CRATE_SIZE, CRATE_SIZE, CRATE_SIZE).multiplyScalar(0.85),
      )
      this.pile.setMatrixAt(nth, place)
    }
    // Measured while every crate is there: an empty pile has no size, and would never be drawn again.
    this.pile.computeBoundingSphere()
    this.set(0)
  }

  /** Show `count` crates, or as many as the pile can hold. */
  set(count: number) {
    this.pile.count = Math.min(count, STOCK_SIDE * STOCK_SIDE * STOCK_LAYERS)
  }
}

/**
 * A new version reaches the church. What it was made from first slides down the ziplines from
 * the departments it came from; then a porter carries the crate out of its department and along
 * the road. An ingest comes under a parachute, a render from the farm in gold from the mill.
 */
export function showArrival(setting: Setting, ziplines: Ziplines, arrival: Arrival, { taskType, inputs }: Pick<Publish, 'taskType' | 'inputs'>, onArrival: () => void) {
  const { world, site } = setting
  const { village, church } = site
  const door = { spot: village.church, gate: village.church }
  // The church takes the crate in with a knock and a little bounce.
  const bounce = () => {
    play('arrival')
    onArrival()
    let age = 0
    const stop = world.onFrame((_seconds, delta) => {
      age += delta
      church.scale.y = 1 + 0.08 * Math.sin(Math.min(1, age / 0.3) * Math.PI)
      if (age >= 0.3) stop()
    })
  }
  const department = village.departments.get(taskType ?? '')

  if (arrival === 'parachute' || !department) {
    // A version without a department of its own also comes from the sky, onto the plaza.
    parachute(world, toWorld(village.dock.gate).lerp(toWorld(village.church), 0.6), bounce)
    return
  }
  // The work only leaves once everything it is made from has come in to its department.
  const wait = Math.max(0, ...inputs.map((input) => ziplines.send(input, taskType!)))
  world.after(wait, () => {
    if (arrival === 'harvest') carry(setting, village.mill, door, HARVEST_GOLD, bounce)
    else carry(setting, department, door, undefined, bounce)
  })
}

/** A crate comes down under its parachute, then both go. */
function parachute(world: World, to: THREE.Vector3, onArrival: () => void) {
  const drop = world.add(new THREE.Group())
  const canopy = SHAPES.canopy.clone()
  canopy.position.y = 0.55
  drop.add(crateOf(), canopy)
  moveAlong(world, drop, new THREE.LineCurve3(to.clone().setY(SKY), to), SKY / FALL_S, false, () => {
    world.remove(drop)
    onArrival()
  })
}

/** A change of status: a delivered version leaves by canoe, a version sent back returns to its department in red. */
export function showFate(setting: Setting, fate: Fate, taskType: string | null, harbour: Harbour) {
  const { village } = setting.site
  const church = { spot: village.church, gate: village.church }
  const department = village.departments.get(taskType ?? '')
  if (fate === 'delivered') {
    // Down the lane to the last road before the bridge, where the canoe waits.
    carry(setting, church, { spot: village.dock.gate, gate: village.dock.gate }, undefined, () => harbour.sail())
  } else if (fate === 'sentBack' && department) {
    play('sentBack')
    carry(setting, church, department, SENT_BACK_RED)
  }
}

/** A canoe: the pack has no boat. */
export const canoe = (): THREE.Object3D => CANOE.clone()

/** The canoe moored by the bridge: deliveries leave the village by the river. */
export class Harbour {
  private readonly mooring: THREE.Vector3
  private isAway = false

  constructor(
    private readonly world: World,
    private readonly boat: THREE.Object3D,
  ) {
    this.mooring = boat.position.clone()
  }

  /** Downriver and out of sight, then back to the bridge. A crate that comes while the canoe is away leaves no second canoe. */
  sail() {
    if (this.isAway) return
    this.isAway = true
    play('delivery')
    let age = 0
    const stop = this.world.onFrame((_seconds, delta) => {
      age = Math.min(2 * SAIL_S, age + delta)
      // Half the time going west and shrinking out of sight, half the time coming back.
      const away = Math.sin((age / (2 * SAIL_S)) * Math.PI)
      this.boat.position.x = this.mooring.x - 6 * away
      this.boat.scale.setScalar(1 - 0.9 * away)
      if (age < 2 * SAIL_S) return
      stop()
      this.isAway = false
    })
  }

  /** Back at the bridge at once: the player is leaving. */
  moor() {
    this.boat.position.copy(this.mooring)
    this.boat.scale.setScalar(1)
  }
}

/** The review tent shows its sign while a review session is going on. */
export class ReviewTent {
  private readonly sign: HTMLElement
  private litUntil = 0

  constructor(world: World, spot: Hex) {
    this.sign = world.label('Review in progress', toWorld(spot, 1.3))
    this.refresh()
  }

  /** Someone just commented or changed the status of a version in a review session. */
  lightUp(forMs: number) {
    this.litUntil = Date.now() + forMs
    this.refresh()
  }

  /** The sign goes by itself when the review has been quiet for long enough. */
  refresh() {
    this.sign.hidden = Date.now() >= this.litUntil
  }
}

/** A campfire: its flame, a little off the middle of its ground. */
export function flame(at: THREE.Vector3): THREE.Object3D {
  const fire = SHAPES.flame.clone()
  fire.position.set(at.x - 0.3, 0.15, at.z + 0.45)
  return fire
}

/** Smoke rises from a busy building and leans with the wind: the busier, the thicker. */
export class Chimneys {
  private readonly smoke = new Map<string, { thickness: number }>()

  constructor(private readonly world: World) {}

  /** The chimney named `key` is at `top`; `thickness` goes from 0 (no smoke) to 1 (four puffs at a time). */
  set(key: string, top: THREE.Vector3, thickness: number) {
    // A building that never smoked gets no chimney.
    if (!thickness && !this.smoke.has(key)) return
    const smoke = this.smoke.get(key) ?? this.build(key, top)
    smoke.thickness = thickness
  }

  private build(key: string, top: THREE.Vector3) {
    const smoke = { thickness: 0 }
    const puffs = PUFFS.map((material) => this.world.add(new THREE.Mesh(SHAPES.puff, material)))
    this.world.onFrame((seconds) => {
      const wind = windAt(seconds)
      puffs.forEach((puff, index) => {
        // Each puff rises for eight seconds, one after the other; a thin smoke shows only the first ones.
        const age = (seconds / 8 + index / puffs.length) % 1
        puff.visible = index < Math.ceil(smoke.thickness * puffs.length)
        puff.position.set(top.x + age * (0.3 + wind), top.y + age * 1.3, top.z)
        puff.scale.setScalar(0.6 + age * 1.6)
        puff.material.opacity = 0.75 * (1 - age)
      })
    })
    this.smoke.set(key, smoke)
    return smoke
  }
}

/** The artists who published lately, each standing in front of their department. */
export class Villagers {
  private readonly people = new Map<string, { body: THREE.Object3D; tag: HTMLElement }>()

  constructor(
    private readonly world: World,
    private readonly placeOf: (taskType: string) => Place | undefined,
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
      // People gather between the building and the street, in loose rows of four.
      const towardsStreet = toWorld(department.gate).sub(toWorld(department.spot)).normalize()
      const sideways = new THREE.Vector3(-towardsStreet.z, 0, towardsStreet.x)
      const spot = toWorld(department.spot)
        .addScaledVector(towardsStreet, 0.75 + Math.floor(rank / 4) * 0.25 + (rank % 2) * 0.08)
        .addScaledVector(sideways, ((rank % 4) - 1.5) * 0.3)
      this.moveTo(name, spot, towardsStreet)
      present.add(name)
    }
    for (const [name, { body, tag }] of this.people) {
      if (present.has(name)) continue
      this.world.remove(body)
      tag.remove()
      this.people.delete(name)
    }
  }

  private moveTo(name: string, spot: THREE.Vector3, towards: THREE.Vector3) {
    const person = this.people.get(name)
    // Wherever they stand, people look down the street.
    if (person) person.body.rotation.y = Math.atan2(towards.x, towards.z)
    if (!person) {
      // The pack has no people: a trapper.
      const body = this.world.add(TRAPPER.clone())
      body.position.copy(spot)
      body.rotation.y = Math.atan2(towards.x, towards.z)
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

/** Flags on their poles, each in the exact colour of a department: all drawn together. */
export function flags(all: { at: THREE.Vector3; color: string }[]): THREE.Group {
  const poles = new THREE.InstancedMesh(SHAPES.pole, solid(0x6b4a2f), all.length)
  const cloths = new THREE.InstancedMesh(SHAPES.cloth, solid(0xffffff), all.length)
  all.forEach(({ at, color }, index) => {
    const place = new THREE.Matrix4().setPosition(at)
    poles.setMatrixAt(index, place)
    cloths.setMatrixAt(index, place)
    cloths.setColorAt(index, new THREE.Color(color))
  })
  poles.castShadow = cloths.castShadow = true
  return new THREE.Group().add(poles, cloths)
}
