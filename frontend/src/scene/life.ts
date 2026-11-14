import * as THREE from 'three'
import { HELPER, IDLE_HELPER, OVERHEAD, present } from '../art/figures'
import { copyOf, kitMaterial, toWorld } from '../art/kit'
import { keyOf, route, type Hex, type Land, type Place } from '../model/layout'
import type { Arrival, Fate } from '../model/rules'
import type { Publish } from '../model/village'
import { play } from '../sound'
import type { Harbour } from './harbour'
import { beltOf, convey, flyDrone, zipline } from './transports'
import type { Site } from './valley'
import type { World } from './world'

// What happens to a present: it is carried along the roads, comes down from the sky, leaves by canoe or is sent back.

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
/** Sparks fly from this high over the pile when a present is put down. */
const PILE_TOP = 1.4
/** The ways a workshop sends its presents to the pile, given to the workshops in turn. */
const WAYS = ['walk', 'cart', 'zipline'] as const
/** A cartload is wrapped in brown paper and tied in red. */
const [KRAFT, TWINE] = [0xc58a4e, 0xe0452f]
/** The wrapping of a render from the farm, with its ribbon, and of what is sent back. */
const [HARVEST_GOLD, HARVEST_RIBBON, SENT_BACK_RED] = ['#ffd75e', '#c8402f', '#ff5a45']
/** A workshop at work throws this many sparks, for this many seconds. */
const [SPARKS, SPARKS_S] = [12, 0.8]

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

/** A place on the plaza, where one stands on the very hexagon one walks to. */
const placeOf = (hex: Hex): Place => ({ spot: hex, gate: hex })

// The plain shapes that are neither in the pack nor figures. Each is made once and shared.
const SHAPES = {
  canopy: canopy(),
  spark: new THREE.Mesh(new THREE.OctahedronGeometry(0.08), new THREE.MeshBasicMaterial({ color: 0xffe066, toneMapped: false })),
}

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
 * empty-handed unless `inHaste`. `inCart`, the helper pushes it in a wheelbarrow instead of carrying it overhead.
 */
function carry({ world, land }: Setting, from: Place, to: Place, load: THREE.Object3D, inHaste: boolean, onArrival?: () => void, inCart = false) {
  const body = inCart ? IDLE_HELPER.clone() : HELPER.clone()
  const helper = world.add(new THREE.Group().add(body, load))
  if (inCart) {
    // The wheelbarrow goes before the helper, the load in it.
    const barrow = copyOf('wheelbarrow')
    barrow.scale.setScalar(1.6)
    barrow.position.z = 0.4
    barrow.rotation.y = Math.PI
    load.position.set(0, 0.3, 0.42)
    // It stays with the helper, empty, on the way back.
    helper.add(barrow)
  } else {
    load.position.y = OVERHEAD
  }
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
 * A new version reaches the pile of the day, as a present wrapped in the colour of its department.
 * First, helpers pull from the warehouse a sack of each department whose work it was made from: the production line.
 * Then the workshop throws sparks, and a helper carries the present along the road.
 * An ingest comes down under a parachute; a render from the farm leaves the mill, in gold.
 * `inHaste`, as when the day is replayed, there are no sacks, no sparks, and helpers do not walk back.
 */
export function showArrival(setting: Setting, arrival: Arrival, { taskType, inputs }: Pick<Publish, 'taskType' | 'inputs'>, inHaste: boolean, onArrival: () => void) {
  const { world, site, wrappingOf, roofs } = setting
  const { village } = site
  // A present is put down on the pile of the day, on the plaza; from the warehouse come the works it was made from.
  const door = placeOf(village.stock)
  const bounce = () => {
    play('arrival')
    onArrival()
    if (!inHaste) bustle(world, toWorld(village.stock, PILE_TOP))
  }
  const department = village.departments.get(taskType ?? '')
  const pileTop = () => toWorld(village.stock, PILE_TOP)

  if (arrival === 'parachute' || !department) {
    // A version without a department of its own also comes from the sky, onto the plaza.
    parachute(world, toWorld(village.stock).lerp(toWorld(village.church), 0.5), present(wrappingOf(taskType)), bounce)
    return
  }
  // The work only leaves once everything it is made from has come in to its workshop.
  // In haste, the present goes alone: a day seen again would otherwise be a crowd.
  const suppliers = inHaste ? [] : inputs.filter((input) => village.departments.has(input) && input !== taskType)
  let awaited = suppliers.length
  const send = () => {
    // A render from the farm flies in under a drone.
    if (arrival === 'harvest') return flyDrone(world, toWorld(village.mill.spot, 1), pileTop(), present(HARVEST_GOLD, HARVEST_RIBBON), inHaste, bounce)
    const roof = roofs.get(taskType!)!
    if (!inHaste) bustle(world, roof)
    // Each workshop has its own way to the pile, always the same: on foot, in a wheelbarrow, or down a zipline from its roof.
    const way = WAYS[[...village.departments.keys()].indexOf(taskType!) % WAYS.length]
    if (way === 'zipline') return zipline(world, roof, pileTop(), present(wrappingOf(taskType)), inHaste, bounce)
    carry(setting, department, door, present(wrappingOf(taskType)), inHaste, bounce, way === 'cart')
  }
  // What a workshop loads is pulled from the warehouse, in the colour of the department that made it.
  for (const input of suppliers) carry(setting, placeOf(village.warehouse), department, sack(wrappingOf(input)), inHaste, () => --awaited === 0 && send(), true)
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

/** A full pile goes into the warehouse along the conveyor belt, as one parcel in brown paper tied in red. */
export function cartOff(setting: Setting) {
  const parcel = present(KRAFT, TWINE)
  parcel.scale.setScalar(1.3)
  convey(setting.world, beltOf(setting.site.village), parcel)
}

/** A change of status: a delivered version leaves the warehouse by canoe, a version sent back returns to its department in red. */
export function showFate(setting: Setting, fate: Fate, taskType: string | null, harbour: Harbour) {
  const { village } = setting.site
  const warehouse = placeOf(village.warehouse)
  const department = village.departments.get(taskType ?? '')
  if (fate === 'delivered') {
    // The present leaves the warehouse and goes down the lane to the last road before the bridge, where the canoe waits.
    carry(setting, warehouse, placeOf(village.dock.gate), present(setting.wrappingOf(taskType)), false, () => harbour.sail(setting.wrappingOf(taskType)))
  } else if (fate === 'sentBack' && department) {
    play('sentBack')
    carry(setting, warehouse, department, present(SENT_BACK_RED), false)
  }
}
