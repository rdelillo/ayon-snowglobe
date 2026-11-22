import * as THREE from 'three'
import { distance, keyOf, neighbours, towards, type Hex, type Land as Ground } from '../model/layout'
import { heightOf, toWorld } from '../art/kit'
import { LANDS, quarterOf, type Quarter } from '../model/quarters'
import { courseOf } from './canals'
import { bustle } from './life'
import { warehouseAt } from './pile'
import { CHURCH_SCALE } from './site'
import { isStill } from './stillness'
import type { World } from './world'

// The lands of a village, as in a theme park, and what keeps it alive: each land shows its theme, birds fly over, ducks swim.

/** The searchlights of the church and of the warehouse sweep the sky this fast, and their beams are this long. */
const [SWEEP, BEAM] = [0.5, 7]
/** A forge of the assets throws sparks about this often, in seconds. */
const FORGE_S = 4
/** The pennants of the other shops, in turn. */
const PENNANTS = [0xe0452f, 0xffd75e, 0x2f8fd8, 0x2fae6a, 0xff8adf]
const BEAM_SHAPE = new THREE.ConeGeometry(0.6, BEAM, 16, 1, true).translate(0, -BEAM / 2, 0).rotateX(Math.PI)
const BEAM_LIGHT = new THREE.MeshBasicMaterial({ color: 0xfff1b8, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
const PENNANT = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.08, 0, 0), new THREE.Vector3(0.08, 0, 0), new THREE.Vector3(0, -0.2, 0)])
PENNANT.computeVertexNormals()
const BIRD = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.25, 0.06, 0), new THREE.Vector3(0, 0, 0.08), new THREE.Vector3(0, 0, -0.08), new THREE.Vector3(0.25, 0.06, 0), new THREE.Vector3(0, 0, -0.08), new THREE.Vector3(0, 0, 0.08)])
BIRD.computeVertexNormals()
const DARK = new THREE.MeshBasicMaterial({ color: 0x33263a, side: THREE.DoubleSide })
/**
 * The gate of a land: a timber gate over its street, two stout posts, a lintel, and a small pitched roof of shingles
 * in the land's roof colour, as faded as an old roof.
 */
const ROOF_COLOURS = { red: 0x9c4a3a, blue: 0x4c6788, yellow: 0xb8904a, green: 0x5f8358 }
const GATE_POST = new THREE.BoxGeometry(0.16, 1.45, 0.16).translate(0, 0.725, 0)
const GATE_LINTEL = new THREE.BoxGeometry(2.1, 0.12, 0.14).translate(0, 1.4, 0)
/** The braces that hold the lintel, slanting from each post. */
const GATE_BRACE = new THREE.BoxGeometry(0.07, 0.42, 0.07)
/** The roof: a long prism lying across the street, its ridge up, wider than the lintel. */
const GATE_ROOF = new THREE.CylinderGeometry(0.3, 0.3, 2.3, 3).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).scale(1, 0.75, 1).translate(0, 1.575, 0)
const POST_WOOD = new THREE.MeshStandardMaterial({ color: 0x7a5636, flatShading: true })
const DUCK = new THREE.MeshStandardMaterial({ color: 0xfff6e6, flatShading: true })
const BEAK = new THREE.MeshStandardMaterial({ color: 0xff9a3c, flatShading: true })
const [DUCK_BODY, DUCK_HEAD, DUCK_BEAK] = [new THREE.SphereGeometry(0.09, 6, 4).scale(1.3, 0.8, 1), new THREE.SphereGeometry(0.05, 6, 4), new THREE.ConeGeometry(0.02, 0.05, 4).rotateZ(-Math.PI / 2)]
const CORD = new THREE.LineBasicMaterial({ color: 0x3d2a1a })
const PENNANT_CLOTHS = PENNANTS.map((color) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }))
/** A plain material of a colour, made once per colour: the beams of the gates. */
const plain = new Map<number, THREE.Material>()
const plainOf = (color: number) => {
  if (!plain.has(color)) plain.set(color, new THREE.MeshStandardMaterial({ color, flatShading: true }))
  return plain.get(color)!
}

/**
 * Each land of a village shows its theme: a gate over its street, sparks flying from the forges of the assets,
 * pennants strung between the other shops. Two searchlights sweep the sky: the church's and the warehouse's, no other.
 * `roofs` gives the top of each department's building. Returns the middle of each land's workshops.
 */
export function themeLands(world: World, roofs: Map<string, THREE.Vector3>, ground: Ground, { church, warehouse }: { church: Hex; warehouse: Hex }): Map<Quarter, THREE.Vector3> {
  const shown = new Map<Quarter, THREE.Vector3>()
  searchlight(world, toWorld(church, heightOf('chapel') * CHURCH_SCALE), 0)
  searchlight(world, warehouseAt({ church, warehouse }).setY(toWorld(warehouse, heightOf('warehouse')).y), 1)
  // The streets that leave the plaza: where a land's gate can stand, each used once.
  const entrances = neighbours(church).flatMap((side) => neighbours(side).filter((hex) => distance(hex, church) === 2 && ground.tiles.get(keyOf(hex)) === 'road' && ground.roads.get(keyOf(side))?.includes(towards(side, hex))).map((hex) => ({ hex, from: side })))
  const taken = new Set<string>()
  const lands = new Map<Quarter, THREE.Vector3[]>()
  for (const [taskType, roof] of roofs) lands.set(quarterOf(taskType), [...(lands.get(quarterOf(taskType)) ?? []), roof])
  for (const [land, tops] of lands) {
    const middle = tops.reduce((sum, top) => sum.add(top), new THREE.Vector3()).divideScalar(tops.length)
    // Its gate stands on the street leaving the plaza that points the most towards it, if one is free.
    const centre = toWorld(church)
    const bearing = (at: THREE.Vector3) => Math.atan2(at.z - centre.z, at.x - centre.x)
    const gap = (one: number, other: number) => Math.abs(Math.atan2(Math.sin(one - other), Math.cos(one - other)))
    const entrance = entrances.filter(({ hex }) => !taken.has(keyOf(hex))).sort((one, other) => gap(bearing(toWorld(one.hex)), bearing(middle)) - gap(bearing(toWorld(other.hex)), bearing(middle)))[0]
    if (entrance) {
      taken.add(keyOf(entrance.hex))
      gate(world, toWorld(entrance.hex), toWorld(entrance.from), ROOF_COLOURS[LANDS[land].roof])
    }
    shown.set(land, middle.setY(0))
    if (land === 'assets') tops.forEach((top, nth) => forge(world, top, nth))
    if (land === 'others') for (let nth = 1; nth < tops.length; nth++) if (tops[nth].distanceTo(tops[nth - 1]) < 7) bunting(world, tops[nth - 1], tops[nth])
  }
  return shown
}

/** A gate over a street, across it, from the plaza at `from`. */
function gate(world: World, at: THREE.Vector3, from: THREE.Vector3, colour: number) {
  const arch = new THREE.Group()
  for (const side of [-0.85, 0.85]) {
    const brace = new THREE.Mesh(GATE_BRACE, POST_WOOD)
    brace.position.set(side * 0.83, 1.22, 0)
    brace.rotation.z = side > 0 ? -0.8 : 0.8
    arch.add(new THREE.Mesh(GATE_POST, POST_WOOD).translateX(side), brace)
  }
  arch.add(new THREE.Mesh(GATE_LINTEL, POST_WOOD), new THREE.Mesh(GATE_ROOF, plainOf(colour)))
  arch.traverse((part) => (part.castShadow = true))
  // Halfway between the plaza and the street's first hexagon, across the way.
  arch.position.copy(at).lerp(from, 0.45)
  arch.rotation.y = Math.atan2(at.x - from.x, at.z - from.z)
  world.add(arch)
}

/** A forge throws sparks from its roof now and then, each in its own time. */
function forge(world: World, top: THREE.Vector3, nth: number) {
  let next = -1
  world.onFrame((seconds) => {
    if (next < 0) next = seconds + nth * 1.3
    if (seconds < next) return
    next = seconds + FORGE_S * (0.7 + Math.random() * 0.6)
    bustle(world, top)
  })
}

/** A searchlight on a roof: a pale beam that sweeps round the sky. */
function searchlight(world: World, top: THREE.Vector3, nth: number) {
  const beam = world.add(new THREE.Mesh(BEAM_SHAPE, BEAM_LIGHT))
  world.onFrame((seconds) => {
    beam.position.copy(top)
    beam.rotation.set(0.5 + 0.15 * Math.sin(seconds * 0.7 + nth), seconds * SWEEP + nth * Math.PI, 0, 'YXZ')
  })
}

/** A string of pennants from one roof to another, sagging between them and fluttering in the wind. */
function bunting(world: World, from: THREE.Vector3, to: THREE.Vector3) {
  const sag = from.clone().lerp(to, 0.5).setY(Math.min(from.y, to.y) - 0.4)
  const line = new THREE.QuadraticBezierCurve3(from, sag, to)
  const pennants = Array.from({ length: Math.max(4, Math.round(line.getLength() * 2.5)) }, (_, nth) => nth)
  const flags = pennants.map((nth) => {
    const flag = world.add(new THREE.Mesh(PENNANT, PENNANT_CLOTHS[nth % PENNANT_CLOTHS.length]))
    line.getPointAt((nth + 0.5) / pennants.length, flag.position)
    flag.rotation.y = Math.atan2(to.x - from.x, to.z - from.z) + Math.PI / 2
    return flag
  })
  world.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(line.getPoints(16)), CORD))
  world.onFrame((seconds) => flags.forEach((flag, nth) => (flag.rotation.x = isStill() ? 0 : Math.sin(seconds * 3 + nth) * 0.35)))
}

/** A few birds wheel high over the village, each on its own circle, flapping. */
export function letBirdsFly(world: World, centre: THREE.Vector3, radius: number) {
  for (let nth = 0; nth < 5; nth++) {
    const bird = world.add(new THREE.Mesh(BIRD, DARK))
    const [round, height, speed] = [radius * (0.4 + 0.12 * nth), 5 + nth * 0.6, 0.18 + 0.04 * nth]
    world.onFrame((seconds) => {
      // Birds sleep at night, and keep away from a village kept still.
      bird.visible = world.darkness < 0.6 && !isStill()
      const angle = seconds * speed + nth * 1.3
      bird.position.set(centre.x + Math.cos(angle) * round, height + Math.sin(seconds + nth) * 0.3, centre.z + Math.sin(angle) * round)
      bird.rotation.set(0, -angle, 0)
      bird.scale.y = 0.4 + Math.abs(Math.sin(seconds * 6 + nth)) * 1.6
    })
  }
}

/** A duck swims up and down each canal. */
export function letDucksSwim(world: World, canals: Hex[][]) {
  canals.forEach((canal, nth) => {
    const line = courseOf(canal)
    const duck = world.add(new THREE.Group().add(new THREE.Mesh(DUCK_BODY, DUCK)))
    const head = new THREE.Mesh(DUCK_HEAD, DUCK)
    head.position.set(0.1, 0.08, 0)
    const beak = new THREE.Mesh(DUCK_BEAK, BEAK)
    beak.position.set(0.16, 0.08, 0)
    duck.add(head, beak)
    const [length, heading] = [line.getLength(), new THREE.Vector3()]
    world.onFrame((running) => {
      const seconds = isStill() ? 0 : running
      // There and back along the canal, slowly.
      const along = (Math.sin(seconds * (0.25 / Math.max(1, length / 4)) + nth * 2) + 1) / 2
      line.getPointAt(along, duck.position)
      line.getTangentAt(along, heading)
      const goingOut = Math.cos(seconds * (0.25 / Math.max(1, length / 4)) + nth * 2) > 0
      duck.position.y = 0.06 + Math.sin(seconds * 3 + nth) * 0.01
      duck.rotation.y = Math.atan2(-heading.z, heading.x) + (goingOut ? 0 : Math.PI)
    })
  })
}
