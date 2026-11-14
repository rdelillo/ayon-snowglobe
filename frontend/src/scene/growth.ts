import * as THREE from 'three'
import { copyOf, toWorld } from '../art/kit'
import { lotsFor, sizeFor } from '../model/growth'
import type { Hex } from '../model/layout'
import type { Shape, World } from './world'

/** On a large parcel, the workshop's own building grows a little: on two lots, on three. */
const MAIN = [1, 1.15, 1.25]
/** The other buildings of a large parcel are smaller, and not all alike: the first, the second. */
const ANNEXES = [0.8, 0.62]
/** How long a building takes to grow or shrink to its new size, with a small overshoot. */
const GROW_S = 0.8
/** A hexagon is 2 wide between two sides: this far from its middle to a corner. The edge of a parcel is this thick. */
const [CORNER, EDGE] = [2 / Math.sqrt(3), 0.13]
/** A whole hexagon of ground, its corners where the pack's tiles have theirs. */
const HEXAGON = new THREE.CircleGeometry(CORNER, 6, Math.PI / 6).rotateX(-Math.PI / 2)

/** A plain material of a colour, made once per colour: the ground of a land, the edge of a parcel. */
const plain = new Map<string, THREE.Material>()
const plainOf = (color: string | number) => {
  const key = String(color)
  if (!plain.has(key)) plain.set(key, new THREE.MeshStandardMaterial({ color, flatShading: true, side: THREE.DoubleSide }))
  return plain.get(key)!
}

/** What a workshop is made of, for it to grow: its building, how to draw it at another size, its lots. */
export interface Workshop {
  /** Draws the building at a size, 1 being the pack's. */
  resize: (size: number) => void
  /** Shows the edge and the things of the lot it stands on, or hides them under a large parcel. */
  own: (isShown: boolean) => void
  /** The pack's name of its building, where it stands and which way it faces. */
  building: string
  at: THREE.Vector3
  /** The buildings of its land it adds on a large parcel, in turn: of other kinds, under the same roofs. */
  annexes: string[]
  spot: Hex
  turn: number
  /** How tall the building is at size 1. */
  height: number
  /** The colour of the department, and of the ground of its land. */
  color: string
  ground: number
  /** The lots beside its own it can spread onto, each beside the others. */
  yard: Hex[]
  /** Clear the trees off the nth of those lots as it spreads onto it, or let them grow back. */
  clear: (lot: number, isCleared: boolean) => void
}

/** The corners of a hexagon around its middle, in turn. */
const cornersOf = (middle: THREE.Vector3) =>
  Array.from({ length: 6 }, (_, nth) => {
    const angle = Math.PI / 6 + (nth * Math.PI) / 3
    return new THREE.Vector3(middle.x + Math.cos(angle) * CORNER, 0.035, middle.z - Math.sin(angle) * CORNER)
  })

/** The edge around hexagons taken together: only their sides that face no other of them, as one band. */
function outline(middles: THREE.Vector3[]): THREE.BufferGeometry {
  const points: number[] = []
  for (const middle of middles) {
    const corners = cornersOf(middle)
    corners.forEach((corner, nth) => {
      const next = corners[(nth + 1) % 6]
      // Across this side lies the hexagon whose middle is twice as far as the side's own middle.
      const across = corner.clone().add(next).multiplyScalar(0.5).sub(middle).multiplyScalar(2).add(middle)
      if (middles.some((other) => Math.hypot(other.x - across.x, other.z - across.z) < 0.2)) return
      // A band along the side, as thick as the edge of a lot, on its inner side.
      const [inner, innerNext] = [corner, next].map((point) => point.clone().lerp(middle.clone().setY(point.y), EDGE / CORNER))
      points.push(...corner.toArray(), ...innerNext.toArray(), ...next.toArray(), ...corner.toArray(), ...inner.toArray(), ...innerNext.toArray())
    })
  }
  const band = new THREE.BufferGeometry()
  band.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  band.computeVertexNormals()
  return band
}

/**
 * The workshops of a village grow with what they made, as in a city builder: a busy workshop takes the lots beside
 * its own into one large parcel, edged in its colour on the ground of its land. Its own building grows a little,
 * and smaller buildings of its land, each of its own size, stand on the lots it took.
 * `onSize` is told where the top of its building now is, for its sign to follow.
 */
export class Growth {
  private readonly shown = new Map<string, { size: number; lots: number; parcel?: THREE.Object3D }>()

  constructor(
    private readonly world: World,
    private readonly workshops: Map<string, Workshop>,
    private readonly onSize: (taskType: string, top: THREE.Vector3) => void,
  ) {}

  /** Show each workshop at the size of what it made; `made` gives the count of each. */
  show(made: Map<string, number>, days = 1) {
    for (const [taskType, workshop] of this.workshops) {
      const count = made.get(taskType) ?? 0
      const lots = Math.min(lotsFor(count, days) - 1, workshop.yard.length)
      const shown = this.shown.get(taskType) ?? { size: 1, lots: 0 }
      this.shown.set(taskType, shown)
      if (lots !== shown.lots) {
        // The lots it covers are cleared of their trees; those it leaves grow them back.
        workshop.yard.forEach((_, lot) => workshop.clear(lot, lot < lots))
        if (shown.parcel) {
          this.world.remove(shown.parcel)
          ;(shown.parcel.userData.edge as THREE.Mesh).geometry.dispose()
        }
        shown.parcel = lots ? this.lay(workshop, lots) : undefined
        workshop.own(!lots)
        shown.lots = lots
      }
      const size = lots ? MAIN[lots] : sizeFor(count)
      if (size !== shown.size) this.grow(workshop.resize, shown.size, size)
      shown.size = size
      this.onSize(taskType, toWorld(workshop.spot, workshop.height * size))
    }
  }

  /** How many lots beyond its own a workshop covers now. */
  spread(taskType: string): number {
    return this.shown.get(taskType)?.lots ?? 0
  }

  /** The middle of a workshop's parcel as it is now: its own lot and those it took. */
  middleOf(taskType: string): THREE.Vector3 {
    const workshop = this.workshops.get(taskType)!
    const hexes = [workshop.spot, ...workshop.yard.slice(0, this.spread(taskType))]
    return hexes.reduce((sum, hex) => sum.add(toWorld(hex)), new THREE.Vector3()).divideScalar(hexes.length)
  }

  /** The buildings a workshop stands in now: its own, and those on the lots it took. */
  shapesOf(taskType: string): Shape[] {
    const workshop = this.workshops.get(taskType)
    if (!workshop) return []
    const { size, lots } = this.shown.get(taskType) ?? { size: 1, lots: 0 }
    const annexes = workshop.yard.slice(0, lots).map((hex, nth) => ({ name: workshop.annexes[nth % workshop.annexes.length], at: toWorld(hex), turn: workshop.turn, size: ANNEXES[nth] }))
    return [{ name: workshop.building, at: workshop.at, turn: workshop.turn, size }, ...annexes]
  }

  /** Every building back to the size the valley draws it at, and the lots it spread onto back to woods. */
  undo() {
    for (const workshop of this.workshops.values()) {
      workshop.resize(1)
      workshop.own(true)
      workshop.yard.forEach((_, lot) => workshop.clear(lot, false))
    }
  }

  /** Something grows from one size to another, overshooting a little, as if it sprang up. */
  private grow(resize: (size: number) => void, from: number, to: number) {
    let age = 0
    const stop = this.world.onFrame((_seconds, delta) => {
      age = Math.min(1, age + delta / GROW_S)
      const spring = 1 + Math.sin(age * Math.PI) * 0.25 * Math.sign(to - from) * (1 - age)
      resize(Math.max(0.01, (from + (to - from) * age) * spring))
      if (age === 1) stop()
    })
  }

  /** One large parcel over a workshop's lot and `lots` more: the ground of its land, its edge, a building on each lot taken. */
  private lay(workshop: Workshop, lots: number): THREE.Object3D {
    const middles = [workshop.spot, ...workshop.yard.slice(0, lots)].map((hex) => toWorld(hex))
    const parcel = new THREE.Group()
    for (const middle of middles) {
      const ground = new THREE.Mesh(HEXAGON, plainOf(workshop.ground))
      ground.position.set(middle.x, 0.025, middle.z)
      ground.receiveShadow = true
      parcel.add(ground)
    }
    parcel.add(new THREE.Mesh(outline(middles), plainOf(workshop.color)))
    // Its edge is its own shape: let go of when the parcel is.
    parcel.userData.edge = parcel.children.at(-1)
    workshop.yard.slice(0, lots).forEach((hex, nth) => {
      // Facing the way the workshop does: one place of work, not neighbours.
      const annex = copyOf(workshop.annexes[nth % workshop.annexes.length])
      annex.position.copy(toWorld(hex))
      annex.rotation.y = workshop.turn
      parcel.add(annex)
      this.grow((size) => annex.scale.setScalar(size), 0.01, ANNEXES[nth])
    })
    return this.world.add(parcel)
  }
}
