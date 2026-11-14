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

const [FUR, RED, GREEN, SKIN, LEATHER, BARK, GOLD] = [0x6b4a2f, 0xe0452f, 0x2fae6a, 0xf1c9a5, 0x4a3524, 0xa8683a, 0xffd75e]
const [EYE, NOSE, CREAM] = [0x2a1c14, 0xe89a7a, 0xfff3d6]
/** People are larger than life, to be seen from above the roofs. */
const TALL = 2.1

/** A face looking south on a head of this radius, at this height: two eyes and a nose. */
function face(radius: number, y: number): Part[] {
  return [
    [new THREE.SphereGeometry(0.013, 6, 5), EYE, -0.032, y + 0.008, radius * 0.92],
    [new THREE.SphereGeometry(0.013, 6, 5), EYE, 0.032, y + 0.008, radius * 0.92],
    [new THREE.SphereGeometry(0.015, 6, 5), NOSE, 0, y - 0.012, radius],
  ]
}

/** A trapper, facing south: boots, a red coat with a belt, a large head with a beard, a fur hat with its tail. */
export const TRAPPER = figure([
  [new THREE.BoxGeometry(0.05, 0.12, 0.07), LEATHER, -0.035, 0.06],
  [new THREE.BoxGeometry(0.05, 0.12, 0.07), LEATHER, 0.035, 0.06],
  [new THREE.CylinderGeometry(0.065, 0.095, 0.16, 8), RED, 0, 0.19],
  [new THREE.CylinderGeometry(0.086, 0.09, 0.03, 8), LEATHER, 0, 0.16],
  [new THREE.BoxGeometry(0.04, 0.13, 0.05), RED, -0.1, 0.2],
  [new THREE.BoxGeometry(0.04, 0.13, 0.05), RED, 0.1, 0.2],
  [new THREE.SphereGeometry(0.09, 12, 10), SKIN, 0, 0.35],
  ...face(0.09, 0.36),
  [new THREE.SphereGeometry(0.07, 10, 8), FUR, 0, 0.305, 0.035],
  [new THREE.CylinderGeometry(0.098, 0.094, 0.08, 10), FUR, 0, 0.44],
  [new THREE.BoxGeometry(0.04, 0.11, 0.03), FUR, 0.03, 0.38, -0.095],
])
TRAPPER.scale.setScalar(TALL)

/**
 * A helper of the workshops, facing south: a green coat with a cream belt, a large head, a red cap with a pompom.
 * Its arms are up to carry, or down by its sides.
 */
function helper(armsUp: boolean): THREE.Mesh {
  const [armLength, armAt] = armsUp ? [0.26, 0.38] : [0.13, 0.18]
  const whole = figure([
    [new THREE.BoxGeometry(0.045, 0.1, 0.06), LEATHER, -0.03, 0.05],
    [new THREE.BoxGeometry(0.045, 0.1, 0.06), LEATHER, 0.03, 0.05],
    [new THREE.CylinderGeometry(0.055, 0.085, 0.13, 8), GREEN, 0, 0.16],
    [new THREE.CylinderGeometry(0.076, 0.08, 0.025, 8), CREAM, 0, 0.135],
    [new THREE.BoxGeometry(0.05, armLength, 0.05), GREEN, -0.105, armAt],
    [new THREE.BoxGeometry(0.05, armLength, 0.05), GREEN, 0.105, armAt],
    [new THREE.SphereGeometry(0.085, 12, 10), SKIN, 0, 0.3],
    ...face(0.085, 0.3),
    [new THREE.CylinderGeometry(0.088, 0.088, 0.025, 10), CREAM, 0, 0.36],
    [new THREE.ConeGeometry(0.08, 0.1, 8), RED, 0, 0.42],
    [new THREE.SphereGeometry(0.026, 6, 5), CREAM, 0, 0.475],
  ])
  whole.scale.setScalar(TALL)
  return whole
}
/** A helper carrying, and one empty-handed. */
export const [HELPER, IDLE_HELPER] = [helper(true), helper(false)]
/** How high a helper holds what it carries: at the end of its arms, on the pompom of its cap. */
export const OVERHEAD = 0.5 * TALL

/**
 * A warehouse, its doors to the south: timber walls, a wide red roof, two tall doors and a hoist beam over them.
 * It is as large as a hexagon allows: the largest building of the plaza after the church.
 */
export const WAREHOUSE = figure([
  [new THREE.BoxGeometry(1.5, 0.75, 1.1), BARK, 0, 0.375],
  [new THREE.CylinderGeometry(0.72, 0.72, 1.6, 3, 1).rotateZ(Math.PI / 2).rotateX(Math.PI / 2).scale(1, 0.7, 1), RED, 0, 0.99],
  [new THREE.BoxGeometry(0.32, 0.55, 0.04), LEATHER, -0.18, 0.275, 0.56],
  [new THREE.BoxGeometry(0.32, 0.55, 0.04), LEATHER, 0.18, 0.275, 0.56],
  [new THREE.BoxGeometry(0.06, 0.06, 0.5), LEATHER, 0, 0.95, 0.7],
  [new THREE.BoxGeometry(1.56, 0.08, 1.16), LEATHER, 0, 0.04],
])

/**
 * The edge of a workshop's lot: a flat white band just inside its hexagon, coloured per copy in its department's colour,
 * as zones are on the ground of a city game: one sees at once whose ground it is.
 */
export const LOT = figure([[new THREE.RingGeometry(0.96, 1.08, 6, 1, Math.PI / 6).rotateX(-Math.PI / 2), 0xffffff, 0, 0.03]])

/**
 * The open-air review: a screen on two posts at the back, a low stage before it where the version is presented,
 * two benches for the audience and the projector at the front. It faces south, as the pack's models do.
 * The canvas is at `CANVAS` (its middle, in the figure's own space) and `CANVAS_SIZE` wide and high.
 */
export const CANVAS = new THREE.Vector3(0, 0.98, -0.43)
export const CANVAS_SIZE: [number, number] = [1.16, 0.66]
export const SCREEN = figure([
  [new THREE.BoxGeometry(0.06, 1.38, 0.06), LEATHER, -0.63, 0.69, -0.47],
  [new THREE.BoxGeometry(0.06, 1.38, 0.06), LEATHER, 0.63, 0.69, -0.47],
  [new THREE.BoxGeometry(1.32, 0.06, 0.06), LEATHER, 0, 1.35, -0.47],
  [new THREE.BoxGeometry(1.22, 0.72, 0.03), CREAM, 0, 0.98, -0.47],
  [new THREE.BoxGeometry(1.2, 0.14, 0.42), BARK, 0, 0.07, -0.18],
  [new THREE.BoxGeometry(0.9, 0.07, 0.13), BARK, 0, 0.16, 0.3],
  [new THREE.BoxGeometry(0.9, 0.07, 0.13), BARK, 0, 0.16, 0.55],
  [new THREE.BoxGeometry(0.05, 0.13, 0.1), LEATHER, -0.4, 0.06, 0.3],
  [new THREE.BoxGeometry(0.05, 0.13, 0.1), LEATHER, 0.4, 0.06, 0.3],
  [new THREE.BoxGeometry(0.05, 0.13, 0.1), LEATHER, -0.4, 0.06, 0.55],
  [new THREE.BoxGeometry(0.05, 0.13, 0.1), LEATHER, 0.4, 0.06, 0.55],
  [new THREE.CylinderGeometry(0.025, 0.03, 0.5, 6), LEATHER, 0, 0.25, 0.8],
  [new THREE.BoxGeometry(0.16, 0.12, 0.2), 0x3a3a44, 0, 0.56, 0.8],
])

/**
 * A stretch of raised conveyor belt, running north to south: a dark belt between two rails, on two posts.
 * The belt is at `BELT_HEIGHT`, `BELT_LENGTH` long: walkers pass under it.
 */
export const [BELT_HEIGHT, BELT_LENGTH] = [0.8, 1.3]
export const BELT = figure([
  [new THREE.BoxGeometry(0.3, 0.05, BELT_LENGTH), 0x3a3a44, 0, BELT_HEIGHT - 0.03],
  [new THREE.BoxGeometry(0.04, 0.09, BELT_LENGTH), BARK, -0.17, BELT_HEIGHT - 0.02],
  [new THREE.BoxGeometry(0.04, 0.09, BELT_LENGTH), BARK, 0.17, BELT_HEIGHT - 0.02],
  [new THREE.BoxGeometry(0.06, BELT_HEIGHT, 0.06), LEATHER, -0.17, BELT_HEIGHT / 2, -BELT_LENGTH / 2 + 0.1],
  [new THREE.BoxGeometry(0.06, BELT_HEIGHT, 0.06), LEATHER, 0.17, BELT_HEIGHT / 2, BELT_LENGTH / 2 - 0.1],
])

/** A fox, facing south: orange body, white-tipped tail, pointed ears. It is rarely seen. */
export const FOX = figure([
  [new THREE.BoxGeometry(0.14, 0.12, 0.3), 0xe0702a, 0, 0.16],
  [new THREE.BoxGeometry(0.12, 0.11, 0.12), 0xe0702a, 0, 0.24, 0.18],
  [new THREE.ConeGeometry(0.04, 0.09, 4).rotateX(Math.PI / 2), 0xfff3d6, 0, 0.22, 0.27],
  [new THREE.ConeGeometry(0.025, 0.07, 4), 0x3d2a1a, -0.035, 0.32, 0.17],
  [new THREE.ConeGeometry(0.025, 0.07, 4), 0x3d2a1a, 0.035, 0.32, 0.17],
  [new THREE.ConeGeometry(0.05, 0.22, 5).rotateX(-Math.PI / 2.6), 0xe0702a, 0, 0.2, -0.24],
  [new THREE.SphereGeometry(0.035, 6, 4), 0xfff3d6, 0, 0.25, -0.34],
  [new THREE.BoxGeometry(0.03, 0.1, 0.03), 0x3d2a1a, -0.05, 0.05, 0.1],
  [new THREE.BoxGeometry(0.03, 0.1, 0.03), 0x3d2a1a, 0.05, 0.05, 0.1],
  [new THREE.BoxGeometry(0.03, 0.1, 0.03), 0x3d2a1a, -0.05, 0.05, -0.1],
  [new THREE.BoxGeometry(0.03, 0.1, 0.03), 0x3d2a1a, 0.05, 0.05, -0.1],
])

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
  const key = `${new THREE.Color(color).getHexString()} ${new THREE.Color(ribbon).getHexString()}`
  if (!presents.has(key)) presents.set(key, wrapped(color, ribbon))
  return presents.get(key)!.clone()
}

/** A present in white and grey: drawn many at a time, each tinted with its own colour. */
export const BLANK_PRESENT = wrapped(0xffffff, 0xc9c9c9)
