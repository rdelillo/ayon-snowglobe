import * as THREE from 'three'
import { distance, keyOf, neighbours, type Hex, type Land as Ground } from '../model/layout'
import { toWorld } from '../art/kit'
import { LANDS, quarterOf, type Quarter } from '../model/quarters'
import { courseOf } from './canals'
import { bustle } from './life'
import { play } from '../sound'
import type { World } from './world'

// The lands of a village, as in a theme park, and what keeps it alive: each land shows its theme, birds fly over, ducks swim.

/** A searchlight of Studio Row sweeps the sky this fast, and its beam is this long. */
const [SWEEP, BEAM] = [0.5, 7]
/** A forge of Makers' Hollow throws sparks about this often, in seconds. */
const FORGE_S = 4
/** The pennants of Market Lane, in turn. */
const PENNANTS = [0xe0452f, 0xffd75e, 0x2f8fd8, 0x2fae6a, 0xff8adf]
const BEAM_SHAPE = new THREE.ConeGeometry(0.6, BEAM, 16, 1, true).translate(0, -BEAM / 2, 0).rotateX(Math.PI)
const BEAM_LIGHT = new THREE.MeshBasicMaterial({ color: 0xfff1b8, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
const PENNANT = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.08, 0, 0), new THREE.Vector3(0.08, 0, 0), new THREE.Vector3(0, -0.2, 0)])
PENNANT.computeVertexNormals()
const BIRD = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.25, 0.06, 0), new THREE.Vector3(0, 0, 0.08), new THREE.Vector3(0, 0, -0.08), new THREE.Vector3(0.25, 0.06, 0), new THREE.Vector3(0, 0, -0.08), new THREE.Vector3(0, 0, 0.08)])
BIRD.computeVertexNormals()
const DARK = new THREE.MeshBasicMaterial({ color: 0x33263a, side: THREE.DoubleSide })
/** The gate of a land: two posts and a beam over its street, the beam in the land's roof colour. */
const ROOF_COLOURS = { red: 0xc8402f, blue: 0x3a6fc4, yellow: 0xe8b830, green: 0x4a9a4a }
const GATE_POST = new THREE.BoxGeometry(0.12, 1.5, 0.12).translate(0, 0.75, 0)
const GATE_BEAM = new THREE.BoxGeometry(1.9, 0.22, 0.16)
const POST_WOOD = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, flatShading: true })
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
 * Each land of a village shows its theme: its name over it, searchlights sweeping the sky over Studio Row,
 * sparks flying from the forges of Makers' Hollow, pennants strung between the shops of Market Lane.
 * `roofs` gives the top of each department's building. Returns the sign of each land and the middle of its workshops.
 */
export function themeLands(world: World, roofs: Map<string, THREE.Vector3>, ground: Ground, church: Hex): Map<Quarter, { sign: HTMLElement; middle: THREE.Vector3; gate?: Hex }> {
  const shown = new Map<Quarter, { sign: HTMLElement; middle: THREE.Vector3; gate?: Hex }>()
  // The streets that leave the plaza: where a land's gate can stand, each used once.
  const entrances = neighbours(church).flatMap((side) => neighbours(side).filter((hex) => distance(hex, church) === 2 && ground.tiles.get(keyOf(hex)) === 'road' && ground.roads.get(keyOf(side))).map((hex) => ({ hex, from: side })))
  const taken = new Set<string>()
  const lands = new Map<Quarter, THREE.Vector3[]>()
  for (const [taskType, roof] of roofs) lands.set(quarterOf(taskType), [...(lands.get(quarterOf(taskType)) ?? []), roof])
  for (const [land, tops] of lands) {
    const middle = tops.reduce((sum, top) => sum.add(top), new THREE.Vector3()).divideScalar(tops.length)
    // Its gate stands on the street leaving the plaza that points the most towards it, its name on the beam;
    // without a free street, its name stands high over the workshop nearest its middle.
    const centre = toWorld(church)
    const bearing = (at: THREE.Vector3) => Math.atan2(at.z - centre.z, at.x - centre.x)
    const gap = (one: number, other: number) => Math.abs(Math.atan2(Math.sin(one - other), Math.cos(one - other)))
    const entrance = entrances.filter(({ hex }) => !taken.has(keyOf(hex))).sort((one, other) => gap(bearing(toWorld(one.hex)), bearing(middle)) - gap(bearing(toWorld(other.hex)), bearing(middle)))[0]
    let signAt: THREE.Vector3
    if (entrance) {
      taken.add(keyOf(entrance.hex))
      signAt = gate(world, toWorld(entrance.hex), toWorld(entrance.from), ROOF_COLOURS[LANDS[land].roof])
    } else {
      const heart = tops.reduce((best, top) => (top.distanceTo(middle) < best.distanceTo(middle) ? top : best))
      signAt = heart.clone().setY(heart.y + 1.4)
    }
    // It is shown before any sign: it is what tells the village apart at a glance.
    const sign = world.label(LANDS[land].name, signAt, 'land')
    sign.dataset.rank = '1000000'
    shown.set(land, { sign, middle: middle.setY(0), gate: entrance?.hex })
    if (land === 'shots') tops.slice(0, 2).forEach((top, nth) => searchlight(world, top, nth))
    if (land === 'assets') tops.forEach((top, nth) => forge(world, top, nth))
    if (land === 'others') for (let nth = 1; nth < tops.length; nth++) if (tops[nth].distanceTo(tops[nth - 1]) < 7) bunting(world, tops[nth - 1], tops[nth])
  }
  return shown
}

/** A gate over a street, across it, from the plaza at `from`; returns where its name goes, over its beam. */
function gate(world: World, at: THREE.Vector3, from: THREE.Vector3, colour: number): THREE.Vector3 {
  const arch = new THREE.Group()
  for (const side of [-0.85, 0.85]) arch.add(new THREE.Mesh(GATE_POST, POST_WOOD).translateX(side))
  const beam = new THREE.Mesh(GATE_BEAM, plainOf(colour))
  beam.position.y = 1.5
  arch.add(beam)
  arch.traverse((part) => (part.castShadow = true))
  // Halfway between the plaza and the street's first hexagon, across the way.
  arch.position.copy(at).lerp(from, 0.45)
  arch.rotation.y = Math.atan2(at.x - from.x, at.z - from.z)
  world.add(arch)
  return arch.position.clone().setY(1.75)
}

/** A forge throws sparks from its roof now and then, each in its own time. */
function forge(world: World, top: THREE.Vector3, nth: number) {
  let next = -1
  world.onFrame((seconds) => {
    if (next < 0) next = seconds + nth * 1.3
    if (seconds < next) return
    next = seconds + FORGE_S * (0.7 + Math.random() * 0.6)
    bustle(world, top)
    play('forge')
  })
}

/** A searchlight on a roof: a pale beam that sweeps round the sky. */
function searchlight(world: World, top: THREE.Vector3, nth: number) {
  const beam = world.add(new THREE.Mesh(BEAM_SHAPE, BEAM_LIGHT))
  // On the roof as it is: a workshop grows and shrinks.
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
  world.onFrame((seconds) => flags.forEach((flag, nth) => (flag.rotation.x = Math.sin(seconds * 3 + nth) * 0.35)))
}

/** A few birds wheel high over the village, each on its own circle, flapping. */
export function letBirdsFly(world: World, centre: THREE.Vector3, radius: number) {
  for (let nth = 0; nth < 5; nth++) {
    const bird = world.add(new THREE.Mesh(BIRD, DARK))
    const [round, height, speed] = [radius * (0.4 + 0.12 * nth), 5 + nth * 0.6, 0.18 + 0.04 * nth]
    world.onFrame((seconds) => {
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
    world.onFrame((seconds) => {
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
