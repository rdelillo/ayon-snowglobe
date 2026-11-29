import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import * as THREE from 'three'
import { copyOf, toWorld } from '../art/kit'
import { lotsFor, sizeFor } from '../model/growth'
import type { Hex } from '../model/layout'
import type { Shape, World } from './world'

/** On a large parcel, the workshop's own building grows a little: on two lots, on three. */
const MAIN = [1, 1.15, 1.25]
/** The other buildings of a large parcel are smaller, and not all alike: the first, the second. */
export const ANNEXES = [0.8, 0.62]
/** How long a building takes to grow or shrink to its new size, with a small overshoot. */
const GROW_S = 0.8
/** A hexagon is 2 wide between two sides: this far from its middle to a corner. The edge of a parcel is this thick. */
const [CORNER, EDGE] = [2 / Math.sqrt(3), 0.13]
/** A whole hexagon of ground, its corners where the pack's tiles have theirs. */
const HEXAGON = new THREE.CircleGeometry(CORNER, 6, Math.PI / 6).rotateX(-Math.PI / 2)

/**
 * A lit parcel, for a layer of the map: its ground glows over the paving, edged in white, a little wider than the parcel
 * so that the colour shows around its buildings.
 */
const [TINT_HEIGHT, TINT_OPACITY, TINT_WIDER] = [0.1, 0.8, 1.12]
const TINT_EDGE = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
const tints = new Map<number, THREE.Material>()
const tintOf = (color: number) => {
  if (!tints.has(color)) tints.set(color, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: TINT_OPACITY, depthWrite: false, toneMapped: false }))
  return tints.get(color)!
}

/** A building rises behind scaffolding for this long, before it shows. */
const SITE_S = 1.8
const WOOD = new THREE.MeshStandardMaterial({ color: 0x9a6a3a, flatShading: true })
const POLE = new THREE.BoxGeometry(0.05, 1, 0.05).translate(0, 0.5, 0)
const PLANK = new THREE.BoxGeometry(1, 0.04, 0.06)

/** A building site: four poles with planks between them. */
function buildingSite(): THREE.Group {
  const site = new THREE.Group()
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const pole = new THREE.Mesh(POLE, WOOD)
    pole.position.set(x * 0.45, 0, z * 0.45)
    pole.scale.y = 1.1
    site.add(pole)
  }
  for (const height of [0.4, 0.8]) {
    for (const side of [0, 1, 2, 3]) {
      const plank = new THREE.Mesh(PLANK, WOOD)
      plank.rotation.y = (side * Math.PI) / 2
      plank.position.set(side % 2 ? (side === 1 ? 0.45 : -0.45) : 0, height, side % 2 ? 0 : side === 0 ? 0.45 : -0.45)
      plank.scale.x = 0.9
      site.add(plank)
    }
  }
  site.traverse((part) => (part.castShadow = true))
  return site
}

/**
 * Work being mended, for a workshop with versions sent back for a retake: a red and white barrier with an orange light
 * blinking on it, beside the building; from `SCAFFOLDED` retakes on, a scaffold against its side too. No count, no name:
 * only where the work is held up.
 */
const BEACON = new THREE.MeshBasicMaterial({ color: 0xff9a1f, toneMapped: false })
const [BAR, POST, LAMP] = [new THREE.BoxGeometry(0.14, 0.06, 0.05), new THREE.BoxGeometry(0.05, 0.32, 0.05).translate(0, 0.16, 0), new THREE.SphereGeometry(0.045, 8, 6)]
const SCAFFOLDED = 3
/** The repairs are drawn this much larger than life, to be seen from above the roofs, as the people are. */
const REPAIRS_SIZE = 1.7
/** The barrier, and the scaffold if any, as one shape coloured part by part: drawn at once, made once for each. */
const REPAIRS = new Map<boolean, THREE.BufferGeometry>()
const PAINTED = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true })
function repairsShape(isScaffolded: boolean): THREE.BufferGeometry {
  if (REPAIRS.has(isScaffolded)) return REPAIRS.get(isScaffolded)!
  const parts: [THREE.BufferGeometry, number][] = []
  const part = (shape: THREE.BufferGeometry, color: number, x: number, y: number, z: number, scale = new THREE.Vector3(1, 1, 1)) =>
    parts.push([shape.clone().scale(scale.x, scale.y, scale.z).translate(x, y, z), color])
  // Two posts, a bar of orange and cream stripes between them.
  for (const x of [-0.35, 0.35]) part(POST, 0x9a6a3a, x, 0, 0)
  for (let stripe = 0; stripe < 5; stripe++) part(BAR, stripe % 2 ? 0xf4efe6 : 0xe8641c, -0.28 + stripe * 0.14, 0.26, 0)
  if (isScaffolded) {
    // Behind the barrier, two poles and three planks against the wall.
    for (const x of [-0.3, 0.3]) part(POLE, 0x9a6a3a, x, 0, -0.32, new THREE.Vector3(1, 0.9, 1))
    for (const height of [0.3, 0.6, 0.88]) part(PLANK, 0x9a6a3a, 0, height, -0.32, new THREE.Vector3(0.7, 1, 1))
  }
  const shapes = parts.map(([shape, color]) => {
    const flat = shape.index ? shape.toNonIndexed() : shape
    const { r, g, b } = new THREE.Color(color)
    const colors = new Float32Array(flat.getAttribute('position').count * 3).map((_, index) => [r, g, b][index % 3])
    flat.deleteAttribute('uv')
    return flat.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  })
  REPAIRS.set(isScaffolded, mergeGeometries(shapes))
  return REPAIRS.get(isScaffolded)!
}
function repairs(isScaffolded: boolean): { site: THREE.Group; lamp: THREE.Mesh } {
  const body = new THREE.Mesh(repairsShape(isScaffolded), PAINTED)
  body.castShadow = true
  // The light, on the end of the bar: apart, to blink.
  const lamp = new THREE.Mesh(LAMP, BEACON).translateX(0.35).translateY(0.36)
  return { site: new THREE.Group().add(body, lamp), lamp }
}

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
  /** The fence round its parcel, spread over these lots with these buildings on them: of its land's kind, open to the street. */
  fence: (hexes: Hex[], shapes: Shape[]) => THREE.Object3D
  /** The pack's name of its building, where it stands and which way it faces. */
  building: string
  at: THREE.Vector3
  /** The buildings of its land it adds on a large parcel, in turn: of other kinds, under the same roofs. */
  annexes: string[]
  spot: Hex
  turn: number
  /** How tall the building is at size 1. */
  height: number
  /** The colour of the department, the same softened for the edge of its ground, and the ground of its land. */
  color: string
  edge: number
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
    return new THREE.Vector3(middle.x + Math.cos(angle) * CORNER, middle.y + 0.035, middle.z - Math.sin(angle) * CORNER)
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
 * The workshops of a snow globe grow with what they made, as in a city builder: a busy workshop takes the lots beside
 * its own into one large parcel, edged in its colour on the ground of its land. Its own building grows a little,
 * and smaller buildings of its land, each of its own size, stand on the lots it took.
 * `onSize` is told where the top of its building now is, for its sign to follow.
 */
export class Growth {
  private readonly shown = new Map<string, { size: number; lots: number; isBuilt: boolean; parcel?: THREE.Object3D }>()
  /** The repairs shown at each workshop with retakes, and whether with a scaffold. */
  private readonly mending = new Map<string, { site: THREE.Group; isScaffolded: boolean; stop: () => void }>()
  /** The parcels lit for a layer of the map, in which colour, over how many lots. */
  private readonly lit = new Map<string, { color: number; lots: number; ground: THREE.Object3D }>()

  constructor(
    private readonly world: World,
    private readonly workshops: Map<string, Workshop>,
    private readonly onSize: (taskType: string, top: THREE.Vector3) => void,
  ) {}

  /**
   * Show each workshop at the size of what it made to date; `made` gives the count of each. `onGrown` is told of each
   * that takes more lots. `isFromNothing`: a workshop that made nothing is not built yet, as at the start of its history.
   */
  show(made: Map<string, number>, onGrown: (taskType: string, lots: number, count: number) => void = () => {}, isFromNothing = false, isAtOnce = false) {
    for (const [taskType, workshop] of this.workshops) {
      const count = made.get(taskType) ?? 0
      const isBuilt = !isFromNothing || count > 0
      const lots = isBuilt ? Math.min(lotsFor(count) - 1, workshop.yard.length) : 0
      // Shown for the first time, a workshop is as it is: it does not grow in front of the one arriving.
      const isFirst = !this.shown.has(taskType)
      const shown = this.shown.get(taskType) ?? { size: 1, lots: 0, isBuilt: true }
      this.shown.set(taskType, shown)
      if (lots !== shown.lots || isBuilt !== shown.isBuilt) {
        // The lots it covers are cleared of their trees; those it leaves grow them back.
        workshop.yard.forEach((_, lot) => workshop.clear(lot, lot < lots))
        if (shown.parcel) {
          this.world.remove(shown.parcel)
          shown.parcel.traverse((part) => void ((part as THREE.InstancedMesh).isInstancedMesh && (part as THREE.InstancedMesh).dispose()))
          ;(shown.parcel.userData.edge as THREE.Mesh).geometry.dispose()
        }
        shown.parcel = lots ? this.lay(workshop, lots, isFirst ? lots : shown.lots) : undefined
        // A workshop not built yet has nothing on its lot either.
        workshop.own(isBuilt && !lots)
        if (lots > shown.lots) onGrown(taskType, lots + 1, count)
        shown.lots = lots
        shown.isBuilt = isBuilt
      }
      const size = !isBuilt ? 0.01 : lots ? MAIN[lots] : sizeFor(count)
      if (size !== shown.size) {
        if (isAtOnce || isFirst) workshop.resize(size)
        else this.grow(workshop.resize, shown.size, size)
      }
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
    const hexes = this.hexesOf(taskType)
    return hexes.reduce((sum, hex) => sum.add(toWorld(hex)), new THREE.Vector3()).divideScalar(hexes.length)
  }

  /** The lots a workshop stands on now: its own, and those it took. */
  private hexesOf(taskType: string): Hex[] {
    const workshop = this.workshops.get(taskType)!
    return [workshop.spot, ...workshop.yard.slice(0, this.spread(taskType))]
  }

  /** Show that a workshop has `retakes` versions sent back: a repair site beside it, larger past a few; none at 0. */
  mend(taskType: string, retakes: number) {
    const workshop = this.workshops.get(taskType)
    const was = this.mending.get(taskType)
    const isScaffolded = retakes >= SCAFFOLDED
    if (was && retakes > 0 && was.isScaffolded === isScaffolded) return
    if (was) {
      was.stop()
      this.world.remove(was.site)
      this.mending.delete(taskType)
    }
    if (!workshop || retakes <= 0) return
    const { site, lamp } = repairs(isScaffolded)
    // Beside the building, on the side away from the street, facing out.
    const door = toWorld(workshop.spot).add(new THREE.Vector3(Math.sin(workshop.turn), 0, Math.cos(workshop.turn)))
    const across = new THREE.Vector3(Math.cos(workshop.turn), 0, -Math.sin(workshop.turn))
    site.position.copy(workshop.at).addScaledVector(across, 0.9).add(door.sub(toWorld(workshop.spot)).multiplyScalar(0.15))
    site.rotation.y = workshop.turn + Math.PI / 2
    site.scale.setScalar(REPAIRS_SIZE)
    this.world.add(site)
    // The light blinks, as on any roadworks: slowly, once every three seconds.
    const stop = this.world.onFrame((seconds) => (lamp.visible = Math.sin(seconds * 2.1) > -0.2))
    this.mending.set(taskType, { site, isScaffolded, stop })
  }

  /** Light the ground of a workshop's parcel in a colour, for a layer of the map; without one, its ground is its own again. */
  light(taskType: string, color?: number) {
    const lots = this.spread(taskType)
    const was = this.lit.get(taskType)
    if (was?.color === color && was?.lots === lots) return
    if (was) this.unlight(was.ground)
    this.lit.delete(taskType)
    if (color === undefined) return
    const middles = this.hexesOf(taskType).map((hex) => toWorld(hex))
    const ground = new THREE.Group()
    for (const middle of middles) ground.add(new THREE.Mesh(HEXAGON, tintOf(color)).translateX(middle.x).translateZ(middle.z))
    // The edge is drawn after the plates, whichever is nearer the camera.
    const edge = ground.add(new THREE.Mesh(outline(middles), TINT_EDGE)).children.at(-1)!
    edge.renderOrder = 1
    // Wider than the parcel, around its middle: the colour shows on the grass around it as well.
    const middle = middles.reduce((sum, at) => sum.add(at), new THREE.Vector3()).divideScalar(middles.length)
    ground.position.copy(middle).multiplyScalar(1 - TINT_WIDER)
    ground.scale.set(TINT_WIDER, 1, TINT_WIDER)
    ground.position.y = TINT_HEIGHT
    this.lit.set(taskType, { color, lots, ground: this.world.add(ground) })
  }

  private unlight(ground: THREE.Object3D) {
    this.world.remove(ground)
    ;(ground.children.at(-1) as THREE.Mesh).geometry.dispose()
  }

  /** The buildings a workshop stands in now: its own, and those on the lots it took. */
  shapesOf(taskType: string): Shape[] {
    const workshop = this.workshops.get(taskType)
    if (!workshop) return []
    const { size, lots } = this.shown.get(taskType) ?? { size: 1, lots: 0 }
    const annexes = workshop.yard.slice(0, lots).map((hex, nth) => ({ name: workshop.annexes[nth % workshop.annexes.length], at: toWorld(hex), turn: workshop.turn, size: ANNEXES[nth] }))
    return [{ name: workshop.building, at: workshop.at, turn: workshop.turn, size }, ...annexes]
  }

  /** Every building back to the size the map draws it at, and the lots it spread onto back to woods. */
  undo() {
    for (const { parcel } of this.shown.values()) (parcel?.userData.edge as THREE.Mesh | undefined)?.geometry.dispose()
    for (const { ground } of this.lit.values()) this.unlight(ground)
    this.lit.clear()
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

  /**
   * One large parcel over a workshop's lot and `lots` more: the ground of its land, its edge, a building on each lot taken.
   * The buildings beyond the `had` it had before rise on a building site; the others stand as they were.
   */
  private lay(workshop: Workshop, lots: number, had: number): THREE.Object3D {
    const middles = [workshop.spot, ...workshop.yard.slice(0, lots)].map((hex) => toWorld(hex))
    const parcel = new THREE.Group()
    for (const middle of middles) {
      const ground = new THREE.Mesh(HEXAGON, plainOf(workshop.ground))
      ground.position.set(middle.x, 0.025, middle.z)
      ground.receiveShadow = true
      parcel.add(ground)
    }
    parcel.add(new THREE.Mesh(outline(middles), plainOf(workshop.edge)))
    // Its edge is its own shape: let go of when the parcel is.
    parcel.userData.edge = parcel.children.at(-1)
    // Its fence goes round all of it, clear of its buildings at the size they will be.
    const hexes = [workshop.spot, ...workshop.yard.slice(0, lots)]
    const annexes = hexes.slice(1).map((hex, nth) => ({ name: workshop.annexes[nth % workshop.annexes.length], at: toWorld(hex), turn: workshop.turn, size: ANNEXES[nth] }))
    parcel.add(workshop.fence(hexes, [{ name: workshop.building, at: workshop.at, turn: workshop.turn, size: MAIN[lots] }, ...annexes]))
    workshop.yard.slice(0, lots).forEach((hex, nth) => {
      // Facing the way the workshop does: one place of work, not neighbours.
      const annex = copyOf(workshop.annexes[nth % workshop.annexes.length])
      annex.position.copy(toWorld(hex))
      annex.rotation.y = workshop.turn
      parcel.add(annex)
      if (nth < had) return void annex.scale.setScalar(ANNEXES[nth])
      annex.scale.setScalar(0.01)
      const site = buildingSite()
      site.position.copy(annex.position)
      parcel.add(site)
      let age = 0
      const stop = this.world.onFrame((_seconds, delta) => {
        age += delta
        if (age < SITE_S) return
        stop()
        parcel.remove(site)
        this.grow((size) => annex.scale.setScalar(size), 0.01, ANNEXES[nth])
      })
    })
    return this.world.add(parcel)
  }
}
