import * as THREE from 'three'
import { BLANK_PRESENT, HELPER, IDLE_HELPER, OVERHEAD, present, TRAPPER } from '../art/figures'
import { copyOf, heightOf, kitMaterial, toWorld } from '../art/kit'
import { keyOf, route, type Hex, type Land, type Place } from '../model/layout'
import type { Arrival, Fate } from '../model/rules'
import { cartloads, PILE_SIDE, type Publish } from '../model/village'
import { presents, writePlate } from '../hud/sign'
import { play } from '../sound'
import { sway } from './ground'
import { windAt } from './sky'
import type { Site } from './valley'
import type { World } from './world'

/** Where the work of a village travels: the roads of the map, the village, and what is known of its departments. */
export interface Setting {
  world: World
  land: Land
  site: Site
  /** The colour a department wraps its presents in; a plain one for work that came from none. */
  wrappingOf: (taskType: string | null) => string
  /** The top of each department's building. */
  roofs: Map<string, THREE.Vector3>
}

/** A walker takes this much of the way to come out of a door, or to go in. */
const DOORSTEP = 0.6
/** How far a helper walks in a second, at a stroll and in haste: a hexagon is 2 wide. */
const [STROLL, HASTE] = [1, 1.5]
/** A walker's hop turns by this much per unit walked: a step every 0.45. */
const STEPS = 7
/** No two helpers take quite the same line: each strays this far from the middle of the road, at most. */
const STRAY = 0.28
/** A parachuted present comes down from this height, in this many seconds. */
const [SKY, FALL_S] = [9, 3.5]
/** Once down, a parachute takes this long to fold and blow away. */
const FOLD_S = 0.4
/** Someone walks to another workshop in this many seconds; the canoe takes this many to go down the river, and as many to come back. */
const [WALK_S, SAIL_S] = [3, 12]
/** The rank of the sign that shows before any other. */
const FIRST = 1e9
/** The church springs for this long when a present comes in; its sparks fly from this high. */
const [GULP_S, CHURCH_TOP] = [0.7, 2.4]
/** The water of the river lies this far under the grass. */
export const WATER_LEVEL = -0.12
/** A full cartload waits as a crate in front of the pile: so many in a row, then rows on top; drawn this much larger than the pack's. */
const [CRATES_IN_ROW, CRATE_SCALE] = [6, 2.5]
/** The wrapping of a render from the farm, with its ribbon, and of what is sent back. */
const [HARVEST_GOLD, HARVEST_RIBBON, SENT_BACK_RED] = ['#ffd75e', '#c8402f', '#ff5a45']
/** A workshop at work throws this many sparks, for this many seconds. */
const [SPARKS, SPARKS_S] = [12, 0.8]
/** The church ducks for this long before it springs. */
const DUCK_S = 0.08

const solid = (color: number) => new THREE.MeshStandardMaterial({ color })

/** A parachute: a dome of eight gores, red and cream in turn, and four cords down to what hangs under it. */
function canopy(): THREE.Object3D {
  const [radius, height, gores] = [0.45, 0.6, 8]
  const dome = new THREE.SphereGeometry(radius, gores, 4, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed()
  const points = dome.getAttribute('position')
  // Each triangle takes the colour of the gore its middle lies in.
  const colors = new Float32Array(points.count * 3)
  for (let corner = 0; corner < points.count; corner += 3) {
    const middle = [0, 1, 2].reduce((sum, nth) => sum.add(new THREE.Vector3().fromBufferAttribute(points, corner + nth)), new THREE.Vector3())
    const gore = Math.floor(((Math.atan2(middle.z, middle.x) + Math.PI * 2) / (Math.PI * 2)) * gores) % gores
    for (let nth = 0; nth < 3; nth++) new THREE.Color(gore % 2 ? 0xfff6e6 : 0xe0452f).toArray(colors, (corner + nth) * 3)
  }
  dome.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const cloth = new THREE.Mesh(dome, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }))
  cloth.position.y = height
  cloth.castShadow = true
  const ends = [0, 1, 2, 3].flatMap((nth) => {
    const [x, z] = [Math.cos((nth + 0.5) * (Math.PI / 2)), Math.sin((nth + 0.5) * (Math.PI / 2))]
    return [new THREE.Vector3(x * radius, height, z * radius), new THREE.Vector3(x * 0.15, 0.3, z * 0.15)]
  })
  const cords = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ends), new THREE.LineBasicMaterial({ color: 0x3d2a1a }))
  return new THREE.Group().add(cloth, cords)
}
// The few plain shapes that are neither in the pack nor figures. Each is made once and shared.
const SHAPES = {
  canopy: canopy(),
  flame: new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 7), new THREE.MeshBasicMaterial({ color: 0xffa62b })),
  spark: new THREE.Mesh(new THREE.OctahedronGeometry(0.08), new THREE.MeshBasicMaterial({ color: 0xffe066, toneMapped: false })),
  pole: new THREE.CylinderGeometry(0.015, 0.015, 0.9).translate(0, 0.45, 0),
  // Cut in strips along its length, so that it can wave.
  cloth: new THREE.BoxGeometry(0.34, 0.2, 0.02, 6, 1, 1).translate(0.18, 0.78, 0),
  puff: new THREE.IcosahedronGeometry(0.1, 0),
}
/** A puff of smoke fades as it rises: the nth puffs of all chimneys are the same age, and share their material. */
const PUFFS = Array.from({ length: 4 }, () => new THREE.MeshBasicMaterial({ color: 0xfff4e6, transparent: true }))

/** The pack's material in another colour, made once per colour. */
const tinted = new Map<string, THREE.Material>()
function tint(color: string): THREE.Material {
  if (!tinted.has(color)) tinted.set(color, Object.assign(kitMaterial(), { color: new THREE.Color(color) }))
  return tinted.get(color)!
}

/** A sack of the given colour, large enough to be told from afar: what a workshop sends to another. */
function sack(color: string): THREE.Object3D {
  const bag = copyOf('sack') as THREE.Mesh
  bag.material = tint(color)
  bag.scale.setScalar(2.2)
  return bag
}

/**
 * Walk someone along a line, then call `onArrival`.
 * They set off and arrive slowly, hop at each step and face where they go.
 */
function walkAlong(world: World, object: THREE.Object3D, line: THREE.Curve<THREE.Vector3>, speed: number, onArrival?: () => void) {
  const length = Math.max(0.01, line.getLength())
  let done = 0
  object.position.copy(line.getPointAt(0))
  // A walker turns where it goes first, then leans and rocks about itself.
  object.rotation.order = 'YXZ'
  const stop = world.onFrame((_seconds, delta) => {
    // A walker sets off and arrives slowly.
    const pace = THREE.MathUtils.clamp(Math.min(done, length - done) / DOORSTEP, 0.3, 1)
    done += speed * pace * delta
    if (done >= length) {
      stop()
      onArrival?.()
      return
    }
    line.getPointAt(done / length, object.position)
    // Walkers grow out of the door they leave and shrink into the one they reach.
    const size = Math.max(0.05, Math.min(1, done / DOORSTEP, (length - done) / DOORSTEP))
    const heading = line.getTangentAt(done / length)
    object.rotation.y = Math.atan2(heading.x, heading.z)
    // Each step is a hop, by the distance covered and not by the clock: feet do not slide.
    // The walker stretches as it rises and squashes as it lands, leans forward, and rocks from one foot to the other.
    const [step, hop] = [done * STEPS, Math.abs(Math.sin(done * STEPS))]
    object.position.y += hop * 0.09
    object.scale.set(size * (1.05 - 0.1 * hop), size * (0.9 + 0.2 * hop), size * (1.05 - 0.1 * hop))
    object.rotation.x = 0.06 * speed
    object.rotation.z = Math.sin(step) * 0.07
  })
}

/**
 * A helper carries a load out of a building, along the roads, into another, then walks back
 * empty-handed unless `inHaste`.
 */
function carry({ world, land }: Setting, from: Place, to: Place, load: THREE.Object3D, inHaste: boolean, onArrival?: () => void) {
  // The load is carried overhead.
  load.position.y = OVERHEAD
  const body = HELPER.clone()
  const helper = world.add(new THREE.Group().add(body, load))
  // A smooth line through the middle of each hexagon of the way, a little to one side or the other.
  const hexes = [from.spot, ...route(land, from.gate, to.gate), to.spot].filter((hex, index, all) => index === 0 || keyOf(hex) !== keyOf(all[index - 1]))
  const way = hexes.map((hex) => toWorld(hex).add(new THREE.Vector3((Math.random() - 0.5) * 2 * STRAY, 0, (Math.random() - 0.5) * 2 * STRAY)))
  const there = new THREE.CatmullRomCurve3(way, false, 'centripetal')
  const speed = inHaste ? HASTE : STROLL
  walkAlong(world, helper, there, speed, () => {
    helper.remove(load)
    onArrival?.()
    if (inHaste) return world.remove(helper)
    // Empty-handed, it walks back with its arms down.
    helper.remove(body)
    helper.add(IDLE_HELPER.clone())
    const back = new THREE.CatmullRomCurve3([...way].reverse(), false, 'centripetal')
    walkAlong(world, helper, back, speed, () => world.remove(helper))
  })
}

/** Sparks fly from a roof: a workshop at work, or the church when a cartload is full. */
export function bustle(world: World, roof: THREE.Vector3) {
  const sparks = Array.from({ length: SPARKS }, () => world.add(SHAPES.spark.clone()))
  let age = 0
  const stop = world.onFrame((_seconds, delta) => {
    age += delta / SPARKS_S
    sparks.forEach((spark, index) => {
      // Each spark leaves in its own direction, rises, falls back and shrinks away.
      const bearing = (index / SPARKS) * Math.PI * 2
      // Every other one flies further.
      const reach = 0.7 + 0.5 * (index % 2)
      spark.position.set(roof.x + Math.cos(bearing) * age * reach, roof.y + Math.sin(age * Math.PI) * reach, roof.z + Math.sin(bearing) * age * reach)
      spark.scale.setScalar(1 - age * age)
      spark.rotation.y = age * 6
    })
    if (age < 1) return
    stop()
    for (const spark of sparks) world.remove(spark)
  })
}

/**
 * A new version reaches the church, as a present wrapped in the colour of its department.
 * First, helpers bring a sack from each department whose work it was made from: the production line.
 * Then the workshop throws sparks, and a helper carries the present along the road.
 * An ingest comes down under a parachute; a render from the farm leaves the mill, in gold.
 * `inHaste`, as when the day is replayed, there are no sacks, no sparks, and helpers do not walk back.
 */
export function showArrival(setting: Setting, arrival: Arrival, { taskType, inputs }: Pick<Publish, 'taskType' | 'inputs'>, inHaste: boolean, onArrival: () => void) {
  const { world, site, wrappingOf, roofs } = setting
  const { village, church } = site
  const door = { spot: village.church, gate: village.church }
  // The church takes the present in with a knock: it springs, and unless in haste, throws sparks.
  const bounce = () => {
    play('arrival')
    onArrival()
    if (!inHaste) bustle(world, toWorld(village.church, CHURCH_TOP))
    // One spring at a time: a present that comes during another's joins it.
    if (church.scale.y !== 1) return
    let age = 0
    const stop = world.onFrame((_seconds, delta) => {
      age += delta
      // It ducks for an instant, then springs up and settles.
      const spring = age < DUCK_S ? -0.35 : Math.exp(-6 * (age - DUCK_S)) * Math.cos(18 * (age - DUCK_S))
      church.scale.set(1 - 0.09 * spring, 1 + 0.22 * spring, 1 - 0.09 * spring)
      if (age < GULP_S) return
      stop()
      church.scale.setScalar(1)
    })
  }
  const department = village.departments.get(taskType ?? '')

  if (arrival === 'parachute' || !department) {
    // A version without a department of its own also comes from the sky, onto the plaza.
    parachute(world, toWorld(village.dock.gate).lerp(toWorld(village.church), 0.6), present(wrappingOf(taskType)), bounce)
    return
  }
  // The work only leaves once everything it is made from has come in to its workshop.
  // In haste, the present goes alone: a day seen again would otherwise be a crowd.
  const suppliers = inHaste ? [] : inputs.filter((input) => village.departments.has(input) && input !== taskType)
  let awaited = suppliers.length
  const send = () => {
    if (arrival === 'harvest') return carry(setting, village.mill, door, present(HARVEST_GOLD, HARVEST_RIBBON), inHaste, bounce)
    if (!inHaste) bustle(world, roofs.get(taskType!)!)
    carry(setting, department, door, present(wrappingOf(taskType)), inHaste, bounce)
  }
  for (const input of suppliers) carry(setting, village.departments.get(input)!, department, sack(wrappingOf(input)), inHaste, () => --awaited === 0 && send())
  if (!suppliers.length) send()
}

/** A present comes down under its parachute, then both go. */
function parachute(world: World, to: THREE.Vector3, load: THREE.Object3D, onArrival: () => void) {
  const chute = SHAPES.canopy.clone()
  const drop = world.add(new THREE.Group().add(load, chute))
  let age = 0
  const stop = world.onFrame((seconds, delta) => {
    age += delta
    // It falls fast at first and slows as it comes down, swinging less and less under its canopy.
    const fallen = Math.min(1, age / FALL_S)
    const left = (1 - fallen) ** 2
    drop.position.set(to.x + 0.5 * left * Math.sin(seconds * 1.4), to.y + SKY * left, to.z)
    drop.rotation.z = 0.25 * left * Math.sin(seconds * 2.8)
    if (age < FALL_S) return
    // Once down, the canopy folds and blows away.
    const folded = (age - FALL_S) / FOLD_S
    chute.scale.setScalar(Math.max(0.01, 1 - folded))
    chute.position.x = folded * 0.6
    if (folded < 1) return
    stop()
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
    // The present goes down the lane to the last road before the bridge, where the canoe waits.
    carry(setting, church, { spot: village.dock.gate, gate: village.dock.gate }, present(setting.wrappingOf(taskType)), false, () => harbour.sail(setting.wrappingOf(taskType)))
  } else if (fate === 'sentBack' && department) {
    play('sentBack')
    carry(setting, church, department, present(SENT_BACK_RED), false)
  }
}

/** The canoe moored by the bridge: deliveries leave the village by the river. */
export class Harbour {
  private readonly river: THREE.Curve<THREE.Vector3>
  /** How the canoe lies at its mooring. */
  private readonly home: number
  private isAway = false
  /** Who rows, there and back, and the present on board on the way out. */
  private rower?: THREE.Object3D
  private load?: THREE.Object3D

  /** `way` is the river from the mooring, downstream. */
  constructor(
    private readonly world: World,
    private readonly boat: THREE.Object3D,
    way: THREE.Vector3[],
  ) {
    this.river = new THREE.CatmullRomCurve3(way, false, 'centripetal')
    this.home = boat.rotation.y
  }

  /**
   * Down the bends of the river with a present of this colour on board, then back empty to the bridge.
   * `reward` is what rises from the mooring as it leaves.
   * A present that comes while the canoe is away leaves no second canoe.
   */
  sail(color: string, reward = '+1') {
    // Every delivery is rewarded where it leaves, also the one that has to wait for the canoe.
    play('delivery')
    this.world.float(reward, this.river.getPointAt(0).setY(1.5), color)
    if (this.isAway) return
    this.isAway = true
    // The canoe is drawn larger than life: who rows it and what it carries are not.
    const board = (thing: THREE.Object3D, x: number) => {
      const seat = new THREE.Group().add(thing)
      seat.position.set(x, 0.1, 0)
      seat.scale.setScalar(1 / this.boat.scale.x)
      this.boat.add(seat)
      return seat
    }
    this.load = board(present(color), 0.25)
    this.rower = board(IDLE_HELPER.clone(), -0.25)
    // The rower looks where the canoe goes: it is drawn lying west to east, and leaves by its eastern end.
    // Turned that way first, the rower then leans forward and back.
    this.rower.rotation.order = 'YXZ'
    this.rower.rotation.y = Math.PI / 2
    let age = 0
    const stop = this.world.onFrame((seconds, delta) => {
      age = Math.min(2 * SAIL_S, age + delta)
      // Half the time going away, half the time coming back: slowly near the bridge and at the far end.
      const away = (1 - Math.cos((age / SAIL_S) * Math.PI)) / 2
      if (age > SAIL_S) this.unload()
      // Both ends of a canoe are alike: it comes back the way it went, without turning round.
      this.river.getPointAt(away, this.boat.position)
      const heading = this.river.getTangentAt(away)
      // The canoe is drawn lying west to east.
      this.boat.rotation.y = Math.atan2(-heading.z, heading.x)
      // It rocks and bobs on the water, and its rower pulls.
      this.boat.rotation.z = Math.sin(seconds * 2.5) * 0.06
      this.boat.position.y += Math.sin(seconds * 2.5) * 0.03
      if (this.rower) this.rower.rotation.x = Math.sin(seconds * 4) * 0.2
      if (age < 2 * SAIL_S) return
      stop()
      this.moor()
    })
  }

  /** Back at the bridge at once, empty, lying as it did: the trip is over, or the player is leaving. */
  moor() {
    this.unload()
    if (this.rower) this.boat.remove(this.rower)
    this.rower = undefined
    this.river.getPointAt(0, this.boat.position)
    this.boat.rotation.set(0, this.home, 0)
    this.isAway = false
  }

  private unload() {
    if (this.load) this.boat.remove(this.load)
    this.load = undefined
  }
}

/** The day's presents, piled beside the church, each in the colour of the department that made it. */
export class Stock {
  private readonly pile: THREE.InstancedMesh
  private readonly crates: THREE.Object3D[] = []
  private readonly count: HTMLElement
  private readonly at: THREE.Vector3
  private readonly crateHeight = heightOf('crate_B_small') * CRATE_SCALE

  constructor(
    private readonly world: World,
    spot: Hex,
  ) {
    const at = (this.at = toWorld(spot))
    // Layer by layer, each a square smaller than the one below, each present a little out of line and askew.
    const places: THREE.Matrix4[] = []
    for (let layer = 0; layer < PILE_SIDE; layer++) {
      const side = PILE_SIDE - layer
      for (let nth = 0; nth < side * side; nth++) {
        const [stray, salt] = [0.06, places.length]
        const position = new THREE.Vector3(at.x + ((nth % side) - (side - 1) / 2) * 0.4, layer * 0.37, at.z + (Math.floor(nth / side) - (side - 1) / 2) * 0.4)
        position.x += (((salt * 7) % 5) - 2) * (stray / 2)
        position.z += (((salt * 3) % 5) - 2) * (stray / 2)
        const askew = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (((salt * 7) % 5) - 2) * 0.2)
        places.push(new THREE.Matrix4().compose(position, askew, new THREE.Vector3(1, 1, 1)))
      }
    }
    this.pile = world.add(new THREE.InstancedMesh(BLANK_PRESENT.geometry, BLANK_PRESENT.material, places.length))
    this.pile.castShadow = true
    places.forEach((place, nth) => this.pile.setMatrixAt(nth, place))
    // Measured while every present is there: an empty pile has no size, and would never be drawn again.
    this.pile.computeBoundingSphere()
    // The pile only holds a cartload, and fills as presents come in: how many the day really made is written over it.
    this.count = world.label('', at.clone().setY(PILE_SIDE * 0.37 + 0.5))
    this.show([], 0)
  }

  /**
   * Show the presents that came in, one of each of the colours: each full cartload as a crate,
   * and the latest presents, those of the cartload being filled, in the pile, the first at the bottom.
   * `made` is how many presents the day counts, arrived or on their way.
   */
  show(colors: string[], made: number) {
    const { full, loose } = cartloads(colors.length)
    // One crate for each full cartload, in rows in front of the pile: made as the day fills them.
    const height = this.crateHeight
    while (this.crates.length < full) {
      const [nth, crate] = [this.crates.length, this.world.add(copyOf('crate_B_small'))]
      crate.scale.setScalar(CRATE_SCALE)
      crate.position.set(this.at.x + ((nth % CRATES_IN_ROW) - (CRATES_IN_ROW - 1) / 2) * 0.42, Math.floor(nth / CRATES_IN_ROW) * height, this.at.z + 0.95)
      this.crates.push(crate)
    }
    this.crates.forEach((crate, nth) => (crate.visible = nth < full))
    colors.slice(colors.length - loose).forEach((color, nth) => this.pile.setColorAt(nth, new THREE.Color(color)))
    if (this.pile.instanceColor) this.pile.instanceColor.needsUpdate = true
    this.pile.count = loose
    this.count.hidden = made === 0
    // While presents are on their way, the pile says how far it is; then, how many cartloads the day has filled.
    // It always shows: no sign stands for more.
    const day = cartloads(made)
    const filled = day.full ? ` · ${day.full} cartload${day.full === 1 ? '' : 's'} + ${day.loose}` : ''
    writePlate(this.count, colors.length < made ? `${colors.length} / ${presents(made)}` : `${presents(made)} today${filled}`, FIRST)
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
        puff.scale.setScalar(0.5 + age * 1.9)
        puff.rotation.y = age * 2 + index
        // It thins fast once it has left the chimney.
        puff.material.opacity = 0.8 * (1 - age) ** 2
      })
    })
    this.smoke.set(key, smoke)
    return smoke
  }
}

/** Two helpers busy themselves in the yard of each workshop that produced lately, and go when it falls quiet. */
export class Workers {
  private readonly teams = new Map<string, THREE.Object3D[]>()

  constructor(private readonly world: World) {
    // Each helper hops at its own pace, as if hammering.
    world.onFrame((seconds) => {
      for (const team of this.teams.values()) team.forEach((helper, nth) => (helper.position.y = Math.abs(Math.sin(seconds * (4 + nth) + helper.position.x)) * 0.06))
    })
  }

  /** The workshop named `key` stands at `place`; `isBusy` tells whether it produced lately. */
  set(key: string, place: Place, isBusy: boolean) {
    const team = this.teams.get(key)
    if (isBusy === !!team) return
    if (team) {
      for (const helper of team) this.world.remove(helper)
      this.teams.delete(key)
      return
    }
    // One on each side of the way to the door, out of the building and clear of the queue, turned towards each other.
    const [at, ahead] = [toWorld(place.spot), toWorld(place.gate).sub(toWorld(place.spot)).normalize()]
    const across = new THREE.Vector3(-ahead.z, 0, ahead.x)
    this.teams.set(key, [-1, 1].map((side) => {
      const helper = this.world.add(IDLE_HELPER.clone())
      helper.position.copy(at).addScaledVector(ahead, 0.95).addScaledVector(across, side * 0.8)
      helper.rotation.y = Math.atan2(-side * across.x, -side * across.z)
      return helper
    }))
  }
}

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

/** The cloth of the flags: a wave runs along it, wider towards its free end and in a gust. Each flag flies in its own time. */
function waving(): THREE.Material {
  const material = solid(0xffffff)
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sway)
    shader.vertexShader = `uniform float uTime;\nuniform float uWind;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      transformed.z += sin(uTime * 6.0 - position.x * 14.0 + instanceMatrix[3].x) * 0.2 * position.x * (0.4 + uWind);`,
    )
  }
  return material
}

/** Flags on their poles, each in the exact colour of a department: all drawn together. */
export function flags(all: { at: THREE.Vector3; color: string }[]): THREE.Group {
  const poles = new THREE.InstancedMesh(SHAPES.pole, solid(0x6b4a2f), all.length)
  const cloths = new THREE.InstancedMesh(SHAPES.cloth, waving(), all.length)
  all.forEach(({ at, color }, index) => {
    const place = new THREE.Matrix4().setPosition(at)
    poles.setMatrixAt(index, place)
    cloths.setMatrixAt(index, place)
    cloths.setColorAt(index, new THREE.Color(color))
  })
  // The shadow of a waving cloth would stand still: only the pole casts one.
  poles.castShadow = true
  return new THREE.Group().add(poles, cloths)
}
