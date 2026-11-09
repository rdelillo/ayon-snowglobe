import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// What the pack lacks, made of a few simple shapes in its style: people, a canoe, presents, a lantern.
// Each figure is one shape, each point of which knows its colour: it is drawn in one go.

const PAINTED = new THREE.MeshStandardMaterial({ vertexColors: true })

type Paint = THREE.ColorRepresentation
/** A part of a figure: [shape, colour, x, y, z]. */
type Part = [THREE.BufferGeometry, Paint, number, number, number?]

function figure(parts: Part[]): THREE.Mesh {
  const shapes = parts.map(([shape, color, x, y, z = 0]) => {
    const [placed, { r, g, b }] = [shape.toNonIndexed().translate(x, y, z), new THREE.Color(color)]
    const colors = new Float32Array(placed.getAttribute('position').count * 3).map((_, index) => [r, g, b][index % 3])
    return placed.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  })
  const whole = new THREE.Mesh(mergeGeometries(shapes), PAINTED)
  whole.castShadow = true
  return whole
}

const [FUR, RED, GREEN, SKIN, LEATHER, BARK, GOLD] = [0x6b4a2f, 0xc8402f, 0x3f8f4a, 0xf1c9a5, 0x4a3524, 0xa8683a, 0xffd75e]
/** People are larger than life, to be seen from above the roofs. */
const TALL = 2.1

/** A trapper, facing south: boots, a red coat with a belt, a beard and a fur hat with its tail. */
export const TRAPPER = figure([
  [new THREE.BoxGeometry(0.05, 0.12, 0.07), LEATHER, -0.035, 0.06],
  [new THREE.BoxGeometry(0.05, 0.12, 0.07), LEATHER, 0.035, 0.06],
  [new THREE.CylinderGeometry(0.065, 0.095, 0.18, 8), RED, 0, 0.2],
  [new THREE.CylinderGeometry(0.086, 0.09, 0.03, 8), LEATHER, 0, 0.16],
  [new THREE.BoxGeometry(0.04, 0.14, 0.05), RED, -0.1, 0.2],
  [new THREE.BoxGeometry(0.04, 0.14, 0.05), RED, 0.1, 0.2],
  [new THREE.SphereGeometry(0.07, 12, 10), SKIN, 0, 0.345],
  [new THREE.SphereGeometry(0.058, 10, 8), FUR, 0, 0.315, 0.03],
  [new THREE.CylinderGeometry(0.078, 0.074, 0.07, 10), FUR, 0, 0.405],
  [new THREE.BoxGeometry(0.035, 0.1, 0.03), FUR, 0.03, 0.36, -0.075],
])
TRAPPER.scale.setScalar(TALL)

/** A helper of the workshops, facing south: a green coat, a pointed red cap, arms up to carry. */
export const HELPER = figure([
  [new THREE.BoxGeometry(0.045, 0.1, 0.06), LEATHER, -0.03, 0.05],
  [new THREE.BoxGeometry(0.045, 0.1, 0.06), LEATHER, 0.03, 0.05],
  [new THREE.CylinderGeometry(0.055, 0.085, 0.15, 8), GREEN, 0, 0.17],
  [new THREE.BoxGeometry(0.035, 0.16, 0.04), GREEN, -0.085, 0.3],
  [new THREE.BoxGeometry(0.035, 0.16, 0.04), GREEN, 0.085, 0.3],
  [new THREE.SphereGeometry(0.06, 12, 10), SKIN, 0, 0.29],
  [new THREE.ConeGeometry(0.06, 0.1, 8), RED, 0, 0.38],
])
HELPER.scale.setScalar(TALL)
/** How high a helper holds what it carries: above its cap. */
export const OVERHEAD = 0.42 * TALL

/** A canoe, lying west to east: a bark hull, dark inside, with two thwarts and a paddle across. */
export const CANOE = figure([
  [new THREE.SphereGeometry(1, 16, 8).scale(0.5, 0.11, 0.15), BARK, 0, 0.03],
  [new THREE.SphereGeometry(1, 16, 8).scale(0.44, 0.06, 0.11), LEATHER, 0, 0.09],
  [new THREE.BoxGeometry(0.03, 0.02, 0.24), SKIN, -0.18, 0.12],
  [new THREE.BoxGeometry(0.03, 0.02, 0.24), SKIN, 0.18, 0.12],
  [new THREE.BoxGeometry(0.42, 0.015, 0.03), SKIN, 0, 0.135, 0.02],
])

/** A lantern on its post: the lamp is at `LANTERN_HEIGHT`. */
export const LANTERN = figure([
  [new THREE.CylinderGeometry(0.02, 0.028, 0.7, 6), LEATHER, 0, 0.35],
  [new THREE.BoxGeometry(0.1, 0.11, 0.1), 0xffe9a8, 0, 0.75],
  [new THREE.ConeGeometry(0.095, 0.07, 4).rotateY(Math.PI / 4), LEATHER, 0, 0.84],
])
export const LANTERN_HEIGHT = 0.75

/** A wrapped present: a box of the wrapping's colour, a ribbon round it both ways, a bow on top. */
function wrapped(wrapping: Paint, ribbon: Paint): THREE.Mesh {
  const side = 0.36
  return figure([
    [new THREE.BoxGeometry(side, side, side), wrapping, 0, side / 2],
    [new THREE.BoxGeometry(side + 0.012, side + 0.012, 0.05), ribbon, 0, side / 2],
    [new THREE.BoxGeometry(0.05, side + 0.012, side + 0.012), ribbon, 0, side / 2],
    [new THREE.SphereGeometry(0.045, 8, 6), ribbon, -0.04, side + 0.03],
    [new THREE.SphereGeometry(0.045, 8, 6), ribbon, 0.04, side + 0.03],
  ])
}

/** Presents already wrapped, by colour: a present is wrapped once, then copied. */
const presents = new Map<string, THREE.Mesh>()

/** A present wrapped in the given colour, with a golden ribbon unless told otherwise: what a workshop sends out. */
export function present(color: Paint, ribbon: Paint = GOLD): THREE.Mesh {
  const key = new THREE.Color(color).getHexString()
  if (!presents.has(key)) presents.set(key, wrapped(color, ribbon))
  return presents.get(key)!.clone()
}

/** A present in white and grey: drawn many at a time, each tinted with its own colour. */
export const BLANK_PRESENT = wrapped(0xffffff, 0xc9c9c9)
