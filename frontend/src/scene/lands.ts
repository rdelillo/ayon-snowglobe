import * as THREE from 'three'
import { distance, keyOf, neighbours, towards, type Hex, type Land as Ground } from '../model/layout'
import { BRUSHED_BRASS as GATE_BRASS } from '../art/figures'
import { heightOf, toWorld } from '../art/kit'
import { LANDS, quarterOf, type Quarter } from '../model/quarters'
import { courseOf } from './canals'
import { addLamps } from './sky'
import { warehouseAt } from './pile'
import { spireOf } from './site'
import { isStill } from './stillness'
import type { World } from './world'

// The lands of a snow globe and what keeps it alive: each land has its gate, birds fly over, ducks swim.

/**
 * The searchlights of the Studio and of the warehouse turn about the sky this slowly, and their beams are this long:
 * slim, pale, gone before their end, and lit only as night falls, this bright at most.
 */
const [SWEEP, BEAM, BEAM_GLOW] = [0.09, 7, 0.085]
/** This many birds wheel over the snow globe; one that comes this near the camera dwindles to nothing, from this far: never a dark shape across the picture. */
const [BIRDS, BIRD_TOO_NEAR, BIRD_WHOLE_FROM] = [3, 5, 11]
const BEAM_SHAPE = fading(new THREE.ConeGeometry(0.34, BEAM, 24, 6, true).translate(0, -BEAM / 2, 0).rotateX(Math.PI))
const BEAM_LIGHT = new THREE.MeshBasicMaterial({ color: 0xfff0d2, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
/** A beam is brightest where it leaves its lamp and fades away into the sky. */
function fading(beam: THREE.BufferGeometry): THREE.BufferGeometry {
  const points = beam.getAttribute('position')
  const lights = new Float32Array(points.count * 3)
  for (let nth = 0; nth < points.count; nth++) lights.fill((1 - points.getY(nth) / BEAM) ** 2, nth * 3, nth * 3 + 3)
  return beam.setAttribute('color', new THREE.BufferAttribute(lights, 3))
}
/** A bird, seen from above as from below: two slim wings swept back from where they meet, flying towards +z. */
const BIRD = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.25, 0.06, -0.08), new THREE.Vector3(0, 0, 0.05), new THREE.Vector3(0, 0, -0.025), new THREE.Vector3(0.25, 0.06, -0.08), new THREE.Vector3(0, 0, -0.025), new THREE.Vector3(0, 0, 0.05)])
BIRD.computeVertexNormals()
const DARK = new THREE.MeshBasicMaterial({ color: 0x33291f, side: THREE.DoubleSide })
/**
 * The gate of a land: a slim arch of brass over its street, sprung from two slender timber posts on feet of pale stone,
 * a small brass plaque hung under its crown with a band of enamel in the land's roof colour, as faded as an old roof,
 * and a small lamp on each post.
 */
const ROOF_COLOURS = { red: 0x9c4a3a, blue: 0x4c6788, yellow: 0xb8904a, green: 0x5f8358 }
/**
 * The posts stand this far from the middle of the street and this tall; the arch rises this much above them. The gate
 * stands this much of the way back from its street's first hexagon to the plaza: well off the plaza's own posts.
 */
const GATE = { half: 0.85, post: 1.05, rise: 0.5, back: 0.2 }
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
const LAMP_GLASS = new THREE.MeshStandardMaterial({ color: 0xffe9a8, emissive: 0xffd9a0, emissiveIntensity: 0.5 })
const POST_WOOD = new THREE.MeshStandardMaterial({ color: 0x9a7248, flatShading: true })
const GATE_STONE = new THREE.MeshStandardMaterial({ color: 0xd9ccb2, roughness: 0.6 })
/**
 * A duck is a carved decoy, as one set on a shelf: a body of pale lacquered wood with a raised tail, a head of fawn
 * leather, a brass bill. It heads east (+x) as drawn.
 */
const [DUCK_WOOD, DUCK_LEATHER] = [0xe9dcc0, 0xa87444].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.55 }))
/** A duck turns back this far after the start of its canal and this far before its end, where the water stops under the paving of a square. */
const [DUCK_CLEAR, DUCK_SHORT] = [0.3, 1.1]
const DUCK_BODY = new THREE.SphereGeometry(0.085, 14, 10).scale(1.45, 0.72, 0.9)
const DUCK_TAIL = new THREE.ConeGeometry(0.04, 0.1, 10).scale(1, 1, 0.6).rotateZ(1.05).translate(-0.115, 0.04, 0)
const DUCK_HEAD = new THREE.SphereGeometry(0.043, 12, 8).translate(0.085, 0.09, 0)
const DUCK_BILL = new THREE.ConeGeometry(0.02, 0.06, 8).scale(1, 1, 1.5).rotateZ(-Math.PI / 2).translate(0.145, 0.083, 0)
/** A plain material of a colour, made once per colour: the enamel of the gates. */
const plain = new Map<number, THREE.Material>()
const plainOf = (color: number) => {
  if (!plain.has(color)) plain.set(color, new THREE.MeshStandardMaterial({ color, flatShading: true }))
  return plain.get(color)!
}

/**
 * Each land of a snow globe has a gate over its street, a slim arch with a lamp on each post: nothing else is hung or thrown
 * about, sparks are kept for a workshop that publishes. Two searchlights sweep the sky: the Studio's and the
 * warehouse's, no other. `roofs` gives the top of each department's building. Returns the middle of each land's workshops.
 */
export function themeLands(world: World, roofs: Map<string, THREE.Vector3>, ground: Ground, { studio, warehouse }: { studio: Hex; warehouse: Hex }): Map<Quarter, THREE.Vector3> {
  const shown = new Map<Quarter, THREE.Vector3>()
  searchlight(world, spireOf({ studio, warehouse }), 0)
  searchlight(world, warehouseAt({ studio, warehouse }).setY(toWorld(warehouse, heightOf('warehouse')).y), 1)
  // The streets that leave the plaza: where a land's gate can stand, each used once.
  const entrances = neighbours(studio).flatMap((side) => neighbours(side).filter((hex) => distance(hex, studio) === 2 && ground.tiles.get(keyOf(hex)) === 'road' && ground.roads.get(keyOf(side))?.includes(towards(side, hex))).map((hex) => ({ hex, from: side })))
  const taken = new Set<string>()
  const lands = new Map<Quarter, THREE.Vector3[]>()
  for (const [taskType, roof] of roofs) lands.set(quarterOf(taskType), [...(lands.get(quarterOf(taskType)) ?? []), roof])
  for (const [land, tops] of lands) {
    const middle = tops.reduce((sum, top) => sum.add(top), new THREE.Vector3()).divideScalar(tops.length)
    // Its gate stands on the street leaving the plaza that points the most towards it, if one is free.
    const centre = toWorld(studio)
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
  // Across the way, near the street's first hexagon.
  arch.position.copy(at).lerp(from, GATE.back)
  arch.rotation.y = Math.atan2(at.x - from.x, at.z - from.z)
  world.add(arch)
  arch.updateMatrixWorld()
  addLamps(world, lanterns.map((lantern) => lantern.getWorldPosition(new THREE.Vector3())))
}

/** A searchlight on a roof: a slim pale beam that turns slowly about the sky, at night. */
function searchlight(world: World, top: THREE.Vector3, nth: number) {
  const beam = world.add(new THREE.Mesh(BEAM_SHAPE, BEAM_LIGHT))
  beam.position.copy(top)
  world.onFrame((running) => {
    // Kept still, the beams stand where they were.
    const seconds = isStill() ? 0 : running
    BEAM_LIGHT.opacity = BEAM_GLOW * world.darkness
    beam.visible = world.darkness > 0
    beam.rotation.set(0.42 + 0.06 * Math.sin(seconds * 0.11 + nth), seconds * SWEEP + nth * Math.PI, 0, 'YXZ')
  })
}

/** A few birds wheel high over the snow globe, each on its own circle, flapping. */
export function letBirdsFly(world: World, centre: THREE.Vector3, radius: number) {
  for (let nth = 0; nth < BIRDS; nth++) {
    const bird = world.add(new THREE.Mesh(BIRD, DARK))
    const [round, height, speed] = [radius * (0.4 + 0.12 * nth), 5 + nth * 0.6, 0.18 + 0.04 * nth]
    world.onFrame((seconds) => {
      // Birds sleep at night, and keep away from a snow globe kept still.
      bird.visible = world.darkness < 0.6 && !isStill()
      const angle = seconds * speed + nth * 1.3
      bird.position.set(centre.x + Math.cos(angle) * round, height + Math.sin(seconds + nth) * 0.3, centre.z + Math.sin(angle) * round)
      bird.rotation.set(0, -angle, 0)
      // A slow beat of the wings: they glide more than they flap.
      const whole = THREE.MathUtils.smoothstep(bird.position.distanceTo(world.camera.position), BIRD_TOO_NEAR, BIRD_WHOLE_FROM)
      bird.scale.set(whole, (0.4 + Math.abs(Math.sin(seconds * 2.6 + nth)) * 1.6) * whole, whole)
    })
  }
}

/** A duck swims up and down each canal. */
export function letDucksSwim(world: World, canals: Hex[][]) {
  canals.forEach((canal, nth) => {
    const line = courseOf(canal)
    const duck = world.add(new THREE.Group().add(new THREE.Mesh(DUCK_BODY, DUCK_WOOD), new THREE.Mesh(DUCK_TAIL, DUCK_WOOD), new THREE.Mesh(DUCK_HEAD, DUCK_LEATHER), new THREE.Mesh(DUCK_BILL, GATE_BRASS)))
    const [length, heading] = [line.getLength(), new THREE.Vector3()]
    world.onFrame((running) => {
      const seconds = isStill() ? 0 : running
      // There and back along the canal, slowly.
      const along = THREE.MathUtils.lerp(DUCK_CLEAR / length, 1 - DUCK_SHORT / length, (Math.sin(seconds * (0.25 / Math.max(1, length / 4)) + nth * 2) + 1) / 2)
      line.getPointAt(along, duck.position)
      line.getTangentAt(along, heading)
      const goingOut = Math.cos(seconds * (0.25 / Math.max(1, length / 4)) + nth * 2) > 0
      duck.position.y = 0.05 + Math.sin(seconds * 1.2 + nth) * 0.006
      duck.rotation.y = Math.atan2(-heading.z, heading.x) + (goingOut ? 0 : Math.PI)
    })
  })
}
