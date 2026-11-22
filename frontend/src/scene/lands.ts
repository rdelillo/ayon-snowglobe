import * as THREE from 'three'
import { distance, keyOf, neighbours, towards, type Hex, type Land as Ground } from '../model/layout'
import { heightOf, toWorld } from '../art/kit'
import { LANDS, quarterOf, type Quarter } from '../model/quarters'
import { courseOf } from './canals'
import { addLamps } from './sky'
import { warehouseAt } from './pile'
import { spireOf } from './site'
import { isStill } from './stillness'
import type { World } from './world'

// The lands of a village and what keeps it alive: each land has its gate, birds fly over, ducks swim.

/** The searchlights of the church and of the warehouse sweep the sky this fast, and their beams are this long. */
const [SWEEP, BEAM] = [0.5, 7]
/** This many birds wheel over the village. */
const BIRDS = 3
const BEAM_SHAPE = new THREE.ConeGeometry(0.6, BEAM, 16, 1, true).translate(0, -BEAM / 2, 0).rotateX(Math.PI)
const BEAM_LIGHT = new THREE.MeshBasicMaterial({ color: 0xfff1b8, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
const BIRD = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.25, 0.06, 0), new THREE.Vector3(0, 0, 0.08), new THREE.Vector3(0, 0, -0.08), new THREE.Vector3(0.25, 0.06, 0), new THREE.Vector3(0, 0, -0.08), new THREE.Vector3(0, 0, 0.08)])
BIRD.computeVertexNormals()
const DARK = new THREE.MeshBasicMaterial({ color: 0x33263a, side: THREE.DoubleSide })
/**
 * The gate of a land: a slim arch of brass over its street, sprung from two slender timber posts on feet of pale stone,
 * a small brass plaque hung under its crown with a band of enamel in the land's roof colour, as faded as an old roof,
 * and a small lamp on each post.
 */
const ROOF_COLOURS = { red: 0x9c4a3a, blue: 0x4c6788, yellow: 0xb8904a, green: 0x5f8358 }
/** The posts stand this far from the middle of the street and this tall; the arch rises this much above them. */
const GATE = { half: 0.85, post: 1.05, rise: 0.5 }
const GATE_POST = new THREE.BoxGeometry(0.075, GATE.post, 0.075).translate(0, GATE.post / 2, 0)
const GATE_FOOT = new THREE.BoxGeometry(0.16, 0.12, 0.16).translate(0, 0.06, 0)
/** A brass collar where the arch springs from a post. */
const GATE_COLLAR = new THREE.BoxGeometry(0.1, 0.05, 0.1).translate(0, GATE.post, 0)
/** Half a ring, flattened: it springs from the top of the posts. */
const GATE_ARCH = new THREE.TorusGeometry(GATE.half, 0.024, 8, 32, Math.PI).scale(1, GATE.rise / GATE.half, 1).translate(0, GATE.post, 0)
/** The plaque hangs under the crown of the arch, the band of enamel let into both its faces. */
const GATE_PLAQUE = new THREE.BoxGeometry(0.34, 0.13, 0.02).translate(0, GATE.post + GATE.rise - 0.115, 0)
const GATE_ENAMEL = new THREE.BoxGeometry(0.27, 0.05, 0.026).translate(0, GATE.post + GATE.rise - 0.115, 0)
/** A small lamp hangs on the outer side of each post, under a brass cap: it lights up at night. */
const GATE_LAMP_AT = new THREE.Vector3(GATE.half + 0.085, GATE.post - 0.2, 0)
const GATE_LAMP = new THREE.BoxGeometry(0.075, 0.1, 0.075)
const GATE_LAMP_CAP = new THREE.ConeGeometry(0.075, 0.05, 4).rotateY(Math.PI / 4).translate(0, 0.075, 0)
const LAMP_GLASS = new THREE.MeshStandardMaterial({ color: 0xffe9a8, emissive: 0xffd9a0, emissiveIntensity: 0.35 })
const POST_WOOD = new THREE.MeshStandardMaterial({ color: 0x9a7248, flatShading: true })
const [GATE_BRASS, GATE_STONE] = [0xc4a05c, 0xd9ccb2].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.6 }))
const DUCK = new THREE.MeshStandardMaterial({ color: 0xfff6e6, flatShading: true })
const BEAK = new THREE.MeshStandardMaterial({ color: 0xff9a3c, flatShading: true })
const [DUCK_BODY, DUCK_HEAD, DUCK_BEAK] = [new THREE.SphereGeometry(0.09, 6, 4).scale(1.3, 0.8, 1), new THREE.SphereGeometry(0.05, 6, 4), new THREE.ConeGeometry(0.02, 0.05, 4).rotateZ(-Math.PI / 2)]
/** A plain material of a colour, made once per colour: the enamel of the gates. */
const plain = new Map<number, THREE.Material>()
const plainOf = (color: number) => {
  if (!plain.has(color)) plain.set(color, new THREE.MeshStandardMaterial({ color, flatShading: true }))
  return plain.get(color)!
}

/**
 * Each land of a village has a gate over its street, a slim arch with a lamp on each post: nothing else is hung or thrown
 * about, sparks are kept for a workshop that publishes. Two searchlights sweep the sky: the church's and the
 * warehouse's, no other. `roofs` gives the top of each department's building. Returns the middle of each land's workshops.
 */
export function themeLands(world: World, roofs: Map<string, THREE.Vector3>, ground: Ground, { church, warehouse }: { church: Hex; warehouse: Hex }): Map<Quarter, THREE.Vector3> {
  const shown = new Map<Quarter, THREE.Vector3>()
  searchlight(world, spireOf({ church, warehouse }), 0)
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
  }
  return shown
}

/** A gate over a street, across it, from the plaza at `from`, a lamp on each of its posts. */
function gate(world: World, at: THREE.Vector3, from: THREE.Vector3, colour: number) {
  const arch = new THREE.Group()
  for (const side of [-GATE.half, GATE.half]) for (const [shape, material] of [[GATE_FOOT, GATE_STONE], [GATE_POST, POST_WOOD], [GATE_COLLAR, GATE_BRASS]] as const) arch.add(new THREE.Mesh(shape, material).translateX(side))
  arch.add(new THREE.Mesh(GATE_ARCH, GATE_BRASS), new THREE.Mesh(GATE_PLAQUE, GATE_BRASS), new THREE.Mesh(GATE_ENAMEL, plainOf(colour)))
  const lanterns = [-1, 1].map((side) => new THREE.Group().add(new THREE.Mesh(GATE_LAMP, LAMP_GLASS), new THREE.Mesh(GATE_LAMP_CAP, GATE_BRASS)).translateX(side * GATE_LAMP_AT.x).translateY(GATE_LAMP_AT.y))
  arch.add(...lanterns)
  arch.traverse((part) => (part.castShadow = true))
  // Halfway between the plaza and the street's first hexagon, across the way.
  arch.position.copy(at).lerp(from, 0.45)
  arch.rotation.y = Math.atan2(at.x - from.x, at.z - from.z)
  world.add(arch)
  arch.updateMatrixWorld()
  addLamps(world, lanterns.map((lantern) => lantern.getWorldPosition(new THREE.Vector3())))
}

/** A searchlight on a roof: a pale beam that sweeps round the sky. */
function searchlight(world: World, top: THREE.Vector3, nth: number) {
  const beam = world.add(new THREE.Mesh(BEAM_SHAPE, BEAM_LIGHT))
  world.onFrame((seconds) => {
    beam.position.copy(top)
    beam.rotation.set(0.5 + 0.15 * Math.sin(seconds * 0.7 + nth), seconds * SWEEP + nth * Math.PI, 0, 'YXZ')
  })
}

/** A few birds wheel high over the village, each on its own circle, flapping. */
export function letBirdsFly(world: World, centre: THREE.Vector3, radius: number) {
  for (let nth = 0; nth < BIRDS; nth++) {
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
