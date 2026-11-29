import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { GOLD, PAD_TOP, box } from '../art/figures'
import { copyOf, heightOf, kitMaterial, toWorld } from '../art/kit'
import { distance, hexOf, keyOf, route, type Hex, type Place } from '../model/layout'
import { cardOf } from './pictures'
import type { Arrival, Fate } from '../model/rules'
import type { Publish } from '../model/snowglobe'
import type { Harbour } from './harbour'
import { flyDrone, lineOf, raiseMast, stringCable, zipline } from './transports'
import { pileAt, warehouseAt } from './pile'
import { GARLAND } from './trimmings'
import { floatDown } from './canals'
import type { Site } from './site'
import type { Traveller, World } from './world'

// What happens to a box: it is carried along the roads, comes down from the sky, leaves by canoe or is sent back.

/** Where the work of a snow globe travels: the snow globe and its map, and what is known of its departments. */
export interface Setting {
  world: World
  site: Site
  /** The colour a department wraps its boxes in; a plain one for work that came from none. */
  wrappingOf: (taskType: string | null) => string
  /** The top of each department's building. */
  roofs: Map<string, THREE.Vector3>
}

/** A cart takes this much of the way to come out of a door, or to go in. */
const DOORSTEP = 0.6
/** How far a cart rolls in a second, at its pace and in haste: a hexagon is 2 wide. */
const [STROLL, HASTE] = [0.55, 0.8]
/** The cart from the landing pad comes from out of the snow globe: it takes the road at an express pace. */
const EXPRESS = 1.6
/** What a cart carries sits this high. */
const CART_TOP = 0.12
/** No two loads take quite the same line: each strays this far from the middle of the road, at most. */
const STRAY = 0.28
/** A parachuted box comes down from this height, in this many seconds. */
const [SKY, FALL_S] = [9, 3.5]
/** Once down, a parachute takes this long to fold and blow away. */
const FOLD_S = 0.4
/** Sparks fly from this high over the pile when a box is put down. */
const PILE_TOP = 1.1
/** A box goes in through the warehouse's door in this long, the next one this long after. */
const [GOING_IN_S, GOING_IN_MS] = [0.7, 350]
/** The wrapping of a render from the farm, with its ribbon, and of what is sent back. */
const [HARVEST_RIBBON, SENT_BACK_RED] = ['#b5482f', '#c8452f']
/** A workshop at work throws this many sparks, for this many seconds. */
const [SPARKS, SPARKS_S] = [12, 0.8]


/** The chapel stands this tall, its spire included, and this wide about its middle; a workshop this wide about its own. */
const [STUDIO_TOP, STUDIO_REACH, WORKSHOP_REACH, WAREHOUSE_REACH] = [4.6, 1.7, 0.9, 1.1]
/** The screen of the open-air review stands this tall and this wide about its middle: no cable hangs across the picture. */
const [REVIEW_TOP, REVIEW_REACH] = [2.6, 1.3]
/** A roof lower than this is a workshop not built yet: no cable is strung from it. */
const STRUNG_FROM = 0.5
/** A zipline comes down to the top of a post of the plaza's garlands, or to a mast as tall where none stands. */
const MAST_HEIGHT = GARLAND.post

/**
 * Where a workshop's zipline comes down: the plaza's hexagon nearest it, off the chapel, the warehouse, the review and
 * the campfire. From there a cart takes the box on to the pile.
 */
function landingOf({ site: { snowGlobe, land } }: Setting, taskType: string): Hex | undefined {
  const department = snowGlobe.departments.get(taskType)
  if (!department) return undefined
  const taken = new Set([snowGlobe.studio, snowGlobe.warehouse, snowGlobe.tent, snowGlobe.fire, snowGlobe.stock].map(keyOf))
  const plaza = [...land.tiles].filter(([key, ground]) => ground === 'plaza' && !taken.has(key)).map(([key]) => hexOf(key))
  return plaza.sort((one, other) => distance(one, department.spot) - distance(other, department.spot))[0]
}
/** The post a workshop's zipline comes down to: the corner of the plaza's curb nearest the workshop, shared with the garlands and with its neighbours. */
function postOf({ site: { snowGlobe, posts } }: Setting, taskType: string) {
  const workshop = toWorld(snowGlobe.departments.get(taskType)!.spot)
  return posts.reduce((near, post) => (post.at.distanceTo(workshop) < near.at.distanceTo(workshop) ? post : near))
}
const mastTop = (setting: Setting, taskType: string) => postOf(setting, taskType).at.clone().setY(postOf(setting, taskType).at.y + MAST_HEIGHT)

/**
 * Whether a workshop's zipline would hang over open air all the way to its post: never through the chapel, the
 * warehouse, the review's screen or another workshop, as they stand now. Else the workshop sends its work by cart.
 */
function isClear(setting: Setting, taskType: string): boolean {
  const { site, roofs } = setting
  const { snowGlobe } = site
  const roof = roofs.get(taskType)
  if (!roof || roof.y < STRUNG_FROM) return false
  const landing = landingOf(setting, taskType)
  if (!landing) return false
  const line = lineOf(roof, mastTop(setting, taskType))
  const standing = [
    ...[...roofs].filter(([other]) => other !== taskType).map(([, top]) => ({ at: top, top: top.y, reach: WORKSHOP_REACH })),
    { at: toWorld(snowGlobe.studio), top: STUDIO_TOP, reach: STUDIO_REACH },
    { at: warehouseAt(snowGlobe), top: heightOf('warehouse'), reach: WAREHOUSE_REACH },
    { at: toWorld(snowGlobe.tent), top: REVIEW_TOP, reach: REVIEW_REACH },
  ]
  const point = new THREE.Vector3()
  for (let along = 0.05; along <= 0.97; along += 0.04) {
    line.getPoint(along, point)
    if (standing.some(({ at, top, reach }) => Math.hypot(point.x - at.x, point.z - at.z) < reach && point.y < top + 0.15)) return false
  }
  return true
}

/** String the cables of the workshops that send their work down a zipline: there for good, not only while a box rides. */
export function stringCables(setting: Setting) {
  const { world, site, roofs } = setting
  const { snowGlobe } = site
  // Each cable comes down to a post of the plaza. A corner where no garland hangs gets a mast of its own, the same as
  // theirs, standing while a cable comes down to it.
  const masts = new Map<Site['posts'][number], THREE.Object3D[]>()
  for (const [taskType, department] of snowGlobe.departments) {
    const isOnCanal = snowGlobe.canals.some((each) => each.some((hex, nth) => nth > 0 && keyOf(hex) === keyOf(department.gate)))
    const [roof, landing] = [roofs.get(taskType), landingOf(setting, taskType)]
    if (isOnCanal || !roof || !landing) continue
    const cable = stringCable(world, roof, mastTop(setting, taskType), () => isClear(setting, taskType))
    const post = postOf(setting, taskType)
    if (!post.isStanding) masts.set(post, [...(masts.get(post) ?? []), cable])
  }
  for (const [post, cables] of masts) {
    const mast = raiseMast(world, post.at, MAST_HEIGHT)
    world.onFrame(() => void (mast.visible = cables.some((cable) => cable.visible)))
  }
}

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
    for (let nth = 0; nth < 3; nth++) new THREE.Color(gore % 2 ? 0xfff6e6 : 0xe8641c).toArray(colors, (corner + nth) * 3)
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

/**
 * A little cart that runs by itself: a flat bed on four wheels, with a yellow lamp at the front. The bed and its wheels
 * are one shape: many carts run at once during a replay, each drawn twice, the lamp and the rest.
 */
function cart(): THREE.Object3D {
  const metal = new THREE.MeshStandardMaterial({ color: 0x4d5560, flatShading: true })
  const wheel = new THREE.CylinderGeometry(0.05, 0.05, 0.04, 8).rotateZ(Math.PI / 2)
  const wheels = [-1, 1].flatMap((x) => [-1, 1].map((z) => wheel.clone().translate(x * 0.17, 0.05, z * 0.13)))
  const body = new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(0.34, 0.05, 0.4).translate(0, 0.09, 0).toNonIndexed(), ...wheels.map((each) => each.toNonIndexed())]), metal)
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.03), new THREE.MeshBasicMaterial({ color: 0xffdf9a, toneMapped: false }))
  lamp.position.set(0, 0.1, 0.21)
  body.castShadow = true
  return new THREE.Group().add(body, lamp)
}

/** A place on the plaza, where one stands on the very hexagon one walks to. */
const placeOf = (hex: Hex): Place => ({ spot: hex, gate: hex })

// The plain shapes that are neither in the pack nor figures. Each is made once and shared.
const SHAPES = {
  canopy: canopy(),
  spark: new THREE.Mesh(new THREE.OctahedronGeometry(0.08), new THREE.MeshBasicMaterial({ color: 0xffe066, toneMapped: false })),
  cart: cart(),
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
 * Roll a cart along a line, then call `onArrival`: the chain runs by itself.
 * It sets off and arrives slowly, comes out of the door it leaves and goes into the one it reaches, and faces where it goes.
 */
function rollAlong(world: World, object: THREE.Object3D, line: THREE.Curve<THREE.Vector3>, speed: number, onArrival?: () => void) {
  const length = Math.max(0.01, line.getLength())
  const heading = new THREE.Vector3()
  let done = 0
  const stop = world.onFrame((seconds, delta) => {
    const pace = THREE.MathUtils.clamp(Math.min(done, length - done) / DOORSTEP, 0.3, 1)
    done += speed * pace * delta
    if (done >= length) {
      stop()
      onArrival?.()
      return
    }
    line.getPointAt(done / length, object.position)
    object.scale.setScalar(Math.max(0.05, Math.min(1, done / DOORSTEP, (length - done) / DOORSTEP)))
    line.getTangentAt(done / length, heading)
    object.rotation.set(0, Math.atan2(heading.x, heading.z), Math.sin(seconds * 9) * 0.02)
  })
}

/**
 * A load rolls by itself on a little cart out of a building, along the roads, and into another.
 * Given a `name`, it can be pointed at and followed on its way.
 */
function carry({ world, site: { land } }: Setting, from: Place, to: Place, load: THREE.Object3D, inHaste: boolean, onArrival?: () => void, traveller?: Traveller, speed = inHaste ? HASTE : STROLL) {
  load.position.y = CART_TOP
  const cart = world.add(new THREE.Group().add(SHAPES.cart.clone(), load))
  const untrack = traveller ? world.track(cart, traveller) : () => {}
  // A smooth line through the middle of each hexagon of the way, a little to one side or the other.
  const hexes = [from.spot, ...route(land, from.gate, to.gate), to.spot].filter((hex, index, all) => index === 0 || keyOf(hex) !== keyOf(all[index - 1]))
  const way = hexes.map((hex) => toWorld(hex).add(new THREE.Vector3((Math.random() - 0.5) * 2 * STRAY, 0, (Math.random() - 0.5) * 2 * STRAY)))
  // Already there (the raft lands at the door itself): a curve needs two points, so the cart rolls on the spot.
  if (way.length < 2) way.push(way[0].clone())
  rollAlong(world, cart, new THREE.CatmullRomCurve3(way, false, 'centripetal'), speed, () => {
    untrack()
    world.remove(cart)
    onArrival?.()
  })
}

/** Sparks fly from a point: a workshop at work, the pile as a box comes in, a forge. */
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
 * A new version reaches the pile of the day, as a box wrapped in the colour of its department.
 * First, a sack of each department whose work it was made from rolls in from the warehouse: the production line.
 * Then the workshop throws sparks, and the box floats down its canal, rolls along the street, or slides down a zipline.
 * An ingest comes down under a parachute; a render from the farm leaves the quarry, in gold.
 * `inHaste`, as when the day is replayed, there are no sacks and no sparks.
 */
export function showArrival(setting: Setting, arrival: Arrival, { taskType, inputs, name }: Pick<Publish, 'taskType' | 'inputs' | 'name'>, inHaste: boolean, onArrival: () => void, onOpen?: () => void, { card, ...more }: Pick<Traveller, 'about' | 'picture'> & { card?: () => Promise<ImageBitmap | null> } = {}) {
  const { world, site, wrappingOf, roofs } = setting
  const { snowGlobe } = site
  // A box is put down on the pile of the day, on the plaza; from the warehouse come the works it was made from.
  const door = placeOf(snowGlobe.stock)
  const pileTop = () => pileAt(snowGlobe).setY(PILE_TOP)
  // The box answers the pointer all the way, whatever carries it: a click follows it and opens its version.
  let untrack = () => {}
  // One that leaves a workshop says which: the director's camera goes to those first, and to each workshop in turn.
  const tracked = (load: THREE.Object3D, from?: string) => {
    untrack = world.track(load, { name, onOpen, from, ...more })
    // The picture of the version stands over its box, once AYON has given it.
    void card?.().then((image) => image && load.add(cardOf(image)), () => {})
    return load
  }
  const bounce = () => {
    untrack()
    onArrival()
    if (!inHaste) bustle(world, pileTop())
  }
  const department = snowGlobe.departments.get(taskType ?? '')

  if (arrival === 'parachute' || !department) {
    // A version without a department of its own also comes from the sky: onto the landing pad, out of the snow globe,
    // and a cart brings it in to the pile.
    const load = tracked(box(wrappingOf(taskType)))
    // It comes down in the middle of the pad: the windsock stands at its edge.
    parachute(world, toWorld(snowGlobe.pad.spot, PAD_TOP), load, () => carry(setting, snowGlobe.pad, door, load, inHaste, bounce, undefined, EXPRESS))
    return
  }
  // The work only leaves once everything it is made from has come in to its workshop.
  // In haste, the box goes alone: a day seen again would otherwise be a crowd.
  const suppliers = inHaste ? [] : inputs.filter((input) => snowGlobe.departments.has(input) && input !== taskType)
  let awaited = suppliers.length
  const send = () => {
    // A render from the farm flies in under a drone.
    if (arrival === 'harvest') return flyDrone(world, toWorld(snowGlobe.mill.spot, 1), pileTop(), tracked(box(GOLD, HARVEST_RIBBON)), inHaste, bounce)
    const roof = roofs.get(taskType!)!
    if (!inHaste) bustle(world, roof)
    // Each workshop has its own way to the pile, always the same: on a cart, or down a zipline from its roof.
    // A workshop on a canal sends its work down the water on a raft, then a cart takes it across the plaza.
    const canal = snowGlobe.canals.find((each) => each.some((hex, nth) => nth > 0 && keyOf(hex) === keyOf(department.gate)))
    if (canal) {
      const at = canal.findIndex((hex) => keyOf(hex) === keyOf(department.gate))
      const load = tracked(box(wrappingOf(taskType)), taskType!)
      return floatDown(world, canal, at, load, inHaste, () => carry(setting, placeOf(canal[0]), door, load, inHaste, bounce))
    }
    // Down its zipline whenever its cable hangs over open air; else on a cart.
    const landing = landingOf(setting, taskType!)
    if (landing && isClear(setting, taskType!)) {
      const load = tracked(box(wrappingOf(taskType)), taskType!)
      return zipline(world, roof, mastTop(setting, taskType!), load, inHaste, () => carry(setting, placeOf(landing), door, load, inHaste, bounce))
    }
    carry(setting, department, door, tracked(box(wrappingOf(taskType)), taskType!), inHaste, bounce)
  }
  // What a workshop loads rolls in from the warehouse, in the colour of the department that made it.
  for (const input of suppliers) carry(setting, placeOf(snowGlobe.warehouse), department, sack(wrappingOf(input)), inHaste, () => --awaited === 0 && send())
  if (!suppliers.length) send()
}

/** A box comes down under its parachute, then both go. */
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
    // What it brought goes on, before the rest is taken away.
    onArrival()
    world.remove(drop)
  })
}

/** What waited in front of the warehouse goes in through its door, one box after the other. */
export function carryIn({ world, site: { snowGlobe } }: Setting, colors: string[]) {
  const [from, door] = [pileAt(snowGlobe).setY(PILE_TOP * 0.6), warehouseAt(snowGlobe).lerp(pileAt(snowGlobe), 0.35).setY(0.15)]
  colors.forEach((color, nth) =>
    world.after(nth * GOING_IN_MS, () => {
      const load = world.add(box(color))
      let age = 0
      const stop = world.onFrame((_seconds, delta) => {
        age = Math.min(1, age + delta / GOING_IN_S)
        // Off the pile, a little hop, and in through the door, smaller as it goes.
        load.position.lerpVectors(from, door, age).y += Math.sin(age * Math.PI) * 0.25
        load.scale.setScalar(1 - 0.6 * age)
        if (age < 1) return
        stop()
        world.remove(load)
      })
    }),
  )
}

/**
 * What became of a version: a delivered version leaves the warehouse by canoe, a version sent back returns to its department in red.
 * `traveller`, the version, is what its box answers when pointed at on its way, as any box does.
 */
export function showFate(setting: Setting, fate: Fate, taskType: string | null, harbour: Harbour, traveller?: Traveller) {
  const { snowGlobe } = setting.site
  const warehouse = placeOf(snowGlobe.warehouse)
  const department = snowGlobe.departments.get(taskType ?? '')
  if (fate === 'delivered') {
    // The box leaves the warehouse and goes down the lane to the last road before the bridge, where the canoe waits.
    const load = box(setting.wrappingOf(taskType))
    void traveller?.picture?.().then((image) => image && load.add(cardOf(image)), () => {})
    carry(setting, warehouse, placeOf(snowGlobe.dock.gate), load, false, () => harbour.sail(setting.wrappingOf(taskType), '+1', traveller), traveller && { ...traveller, from: 'Warehouse', about: 'Out for delivery' })
  } else if (fate === 'sentBack' && department) {
    carry(setting, warehouse, department, box(SENT_BACK_RED), false, undefined, traveller)
  }
}
