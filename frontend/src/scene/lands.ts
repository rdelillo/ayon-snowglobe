import * as THREE from 'three'
import type { Hex } from '../model/layout'
import { LANDS, quarterOf, type Quarter } from '../model/quarters'
import { courseOf } from './canals'
import { bustle } from './life'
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
const DUCK = new THREE.MeshStandardMaterial({ color: 0xfff6e6, flatShading: true })
const BEAK = new THREE.MeshStandardMaterial({ color: 0xff9a3c, flatShading: true })

/**
 * Each land of a village shows its theme: its name over it, searchlights sweeping the sky over Studio Row,
 * sparks flying from the forges of Makers' Hollow, pennants strung between the shops of Market Lane.
 * `roofs` gives the top of each department's building. Returns the sign of each land and the middle of its workshops.
 */
export function themeLands(world: World, roofs: Map<string, THREE.Vector3>): Map<Quarter, { sign: HTMLElement; middle: THREE.Vector3 }> {
  const shown = new Map<Quarter, { sign: HTMLElement; middle: THREE.Vector3 }>()
  const lands = new Map<Quarter, THREE.Vector3[]>()
  for (const [taskType, roof] of roofs) lands.set(quarterOf(taskType), [...(lands.get(quarterOf(taskType)) ?? []), roof])
  for (const [land, tops] of lands) {
    // Its name stands high over the workshop nearest the middle of the land: a land round the plaza has its middle on it.
    const middle = tops.reduce((sum, top) => sum.add(top), new THREE.Vector3()).divideScalar(tops.length)
    const heart = tops.reduce((best, top) => (top.distanceTo(middle) < best.distanceTo(middle) ? top : best))
    // It is shown before any sign: it is what tells the village apart at a glance.
    const sign = world.label(LANDS[land].name, heart.clone().setY(heart.y + 1.4), 'land')
    sign.dataset.rank = '1000000'
    shown.set(land, { sign, middle: middle.setY(0) })
    if (land === 'shots') tops.slice(0, 2).forEach((top, nth) => searchlight(world, top, nth))
    if (land === 'assets') tops.forEach((top, nth) => forge(world, top, nth))
    if (land === 'others') for (let nth = 1; nth < tops.length; nth++) if (tops[nth].distanceTo(tops[nth - 1]) < 7) bunting(world, tops[nth - 1], tops[nth])
  }
  return shown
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
  beam.position.copy(top)
  world.onFrame((seconds) => beam.rotation.set(0.5 + 0.15 * Math.sin(seconds * 0.7 + nth), seconds * SWEEP + nth * Math.PI, 0, 'YXZ'))
}

/** A string of pennants from one roof to another, sagging between them and fluttering in the wind. */
function bunting(world: World, from: THREE.Vector3, to: THREE.Vector3) {
  const sag = from.clone().lerp(to, 0.5).setY(Math.min(from.y, to.y) - 0.4)
  const line = new THREE.QuadraticBezierCurve3(from, sag, to)
  const pennants = Array.from({ length: Math.max(4, Math.round(line.getLength() * 2.5)) }, (_, nth) => nth)
  const flags = pennants.map((nth) => {
    const flag = world.add(new THREE.Mesh(PENNANT, new THREE.MeshBasicMaterial({ color: PENNANTS[nth % PENNANTS.length], side: THREE.DoubleSide })))
    line.getPointAt((nth + 0.5) / pennants.length, flag.position)
    flag.rotation.y = Math.atan2(to.x - from.x, to.z - from.z) + Math.PI / 2
    return flag
  })
  world.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(line.getPoints(16)), new THREE.LineBasicMaterial({ color: 0x3d2a1a })))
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
    const duck = world.add(new THREE.Group().add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 4).scale(1.3, 0.8, 1), DUCK)))
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), DUCK)
    head.position.set(0.1, 0.08, 0)
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.05, 4).rotateZ(-Math.PI / 2), BEAK)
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
