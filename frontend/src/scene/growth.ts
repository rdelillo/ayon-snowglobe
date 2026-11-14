import * as THREE from 'three'
import { LOT } from '../art/figures'
import { copyOf, toWorld } from '../art/kit'
import { lotsFor, sizeFor } from '../model/growth'
import type { Hex } from '../model/layout'
import type { World } from './world'

/** An annex is drawn a little smaller than the workshop it belongs to. */
const ANNEX = 0.85
/** The covered passage joining an annex to its workshop: its width and height. */
const [PASSAGE_WIDE, PASSAGE_HIGH] = [0.3, 0.28]
const PASSAGE = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
/** How long a workshop takes to grow or shrink to its new size, with a small overshoot. */
const GROW_S = 0.8

/** The edge of a lot, and the roof of a passage, in a department's colour: made once per colour. */
const edges = new Map<string, THREE.Material>()
const edgeOf = (color: string) => {
  if (!edges.has(color)) edges.set(color, new THREE.MeshStandardMaterial({ color, vertexColors: true }))
  return edges.get(color)!
}
const roofs = new Map<string, THREE.Material>()
const roofOf = (color: string) => {
  if (!roofs.has(color)) roofs.set(color, new THREE.MeshStandardMaterial({ color, flatShading: true }))
  return roofs.get(color)!
}

/** What a workshop is made of, for it to grow: its building, how to draw it at another size, its lots. */
export interface Workshop {
  /** Draws the building at a size, 1 being the pack's. */
  resize: (size: number) => void
  /** The pack's name of its building, where it stands and which way it faces. */
  building: string
  spot: Hex
  turn: number
  /** How tall the building is at size 1. */
  height: number
  color: string
  /** The lots beside its own it can spread onto. */
  yard: Hex[]
  /** Clear the trees off the nth of those lots as it spreads onto it, or let them grow back. */
  clear: (lot: number, isCleared: boolean) => void
}

/**
 * The workshops of a village grow with what they made, as in a city builder: onto more lots, edged in their colour,
 * each with an annex of the same building joined to the workshop by a covered passage.
 * `onSize` is told the new top of a building, for its sign to follow.
 */
export class Growth {
  private readonly shown = new Map<string, { size: number; lots: THREE.Object3D[] }>()

  constructor(
    private readonly world: World,
    private readonly workshops: Map<string, Workshop>,
    private readonly onSize: (taskType: string, top: number) => void,
  ) {}

  /** Show each workshop at the size of what it made; `made` gives the count of each. */
  show(made: Map<string, number>, days = 1) {
    for (const [taskType, workshop] of this.workshops) {
      const count = made.get(taskType) ?? 0
      const [size, lots] = [sizeFor(count), Math.min(lotsFor(count, days) - 1, workshop.yard.length)]
      const shown = this.shown.get(taskType) ?? { size: 1, lots: [] }
      this.shown.set(taskType, shown)
      if (size !== shown.size) this.grow(workshop, shown.size, size)
      shown.size = size
      this.onSize(taskType, workshop.height * size)
      // The lots it covers beyond its own: added or taken away, one by one.
      while (shown.lots.length < lots) {
        workshop.clear(shown.lots.length, true)
        shown.lots.push(this.lay(workshop, workshop.yard[shown.lots.length]))
      }
      while (shown.lots.length > lots) {
        this.world.remove(shown.lots.pop()!)
        workshop.clear(shown.lots.length, false)
      }
    }
  }

  /** How many lots beyond its own a workshop covers now. */
  spread(taskType: string): number {
    return this.shown.get(taskType)?.lots.length ?? 0
  }

  /** Every building back to the size the valley draws it at, and the lots it spread onto back to woods. */
  undo() {
    for (const workshop of this.workshops.values()) {
      workshop.resize(1)
      workshop.yard.forEach((_, lot) => workshop.clear(lot, false))
    }
  }

  /** A building grows from one size to another, overshooting a little, as if it sprang up. */
  private grow(workshop: Workshop, from: number, to: number) {
    let age = 0
    const stop = this.world.onFrame((_seconds, delta) => {
      age = Math.min(1, age + delta / GROW_S)
      const spring = 1 + Math.sin(age * Math.PI) * 0.25 * Math.sign(to - from) * (1 - age)
      workshop.resize((from + (to - from) * age) * spring)
      if (age === 1) stop()
    })
  }

  /** A lot edged in the workshop's colour, an annex of its building on it, joined to the workshop by a covered passage. */
  private lay(workshop: Workshop, hex: Hex): THREE.Object3D {
    const lot = new THREE.Group()
    const [at, home] = [toWorld(hex), toWorld(workshop.spot)]
    lot.position.copy(at)
    lot.add(new THREE.Mesh(LOT.geometry, edgeOf(workshop.color)))
    // The annex faces the way its workshop does: one building over two or three lots, not a neighbour.
    const annex = copyOf(workshop.building)
    annex.rotation.y = workshop.turn
    lot.add(annex)
    // The passage runs from the annex towards the workshop, under a roof of its colour.
    const towards = home.clone().sub(at)
    const passage = new THREE.Mesh(PASSAGE, roofOf(workshop.color))
    passage.scale.set(PASSAGE_WIDE, PASSAGE_HIGH, towards.length())
    passage.position.copy(towards).multiplyScalar(0.5)
    passage.rotation.y = Math.atan2(towards.x, towards.z)
    passage.castShadow = passage.receiveShadow = true
    lot.add(passage)
    // It springs up like the workshop does.
    let age = 0
    const stop = this.world.onFrame((_seconds, delta) => {
      age = Math.min(1, age + delta / GROW_S)
      annex.scale.setScalar(ANNEX * Math.max(0.01, age + Math.sin(age * Math.PI) * 0.2 * (1 - age)))
      passage.scale.y = PASSAGE_HIGH * Math.max(0.01, age)
      if (age === 1) stop()
    })
    return this.world.add(lot)
  }
}
