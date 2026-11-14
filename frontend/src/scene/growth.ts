import * as THREE from 'three'
import { LOT } from '../art/figures'
import { copyOf, toWorld } from '../art/kit'
import { lotsFor, sizeFor } from '../model/growth'
import type { Hex } from '../model/layout'
import type { World } from './world'

/** What lies on a lot a workshop spreads onto: the stock of its trade. */
const STOCK = ['pallet', 'resource_lumber', 'crate_B_small', 'barrel']
/** How long a workshop takes to grow or shrink to its new size, with a small overshoot. */
const GROW_S = 0.8

/** The edge of a lot in a department's colour, made once per colour. */
const edges = new Map<string, THREE.Material>()
const edgeOf = (color: string) => {
  if (!edges.has(color)) edges.set(color, new THREE.MeshStandardMaterial({ color, vertexColors: true }))
  return edges.get(color)!
}

/** What a workshop is made of, for it to grow: its building, how to draw it at another size, its lots. */
export interface Workshop {
  /** Draws the building at a size, 1 being the pack's. */
  resize: (size: number) => void
  /** How tall the building is at size 1. */
  height: number
  color: string
  /** The lots beside its own it can spread onto. */
  yard: Hex[]
}

/**
 * The workshops of a village grow with what they made: a larger building, and more lots edged in their colour,
 * stacked with the stock of their trade. `onSize` is told the new top of a building, for its sign to follow.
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
      const [size, lots] = [sizeFor(count, days), Math.min(lotsFor(count, days) - 1, workshop.yard.length)]
      const shown = this.shown.get(taskType) ?? { size: 1, lots: [] }
      this.shown.set(taskType, shown)
      if (size !== shown.size) this.grow(workshop, shown.size, size)
      shown.size = size
      this.onSize(taskType, workshop.height * size)
      // The lots it covers beyond its own: added or taken away, one by one.
      while (shown.lots.length < lots) shown.lots.push(this.lay(workshop, workshop.yard[shown.lots.length], shown.lots.length))
      while (shown.lots.length > lots) this.world.remove(shown.lots.pop()!)
    }
  }

  /** Every building back to the size the valley draws it at. */
  undo() {
    for (const workshop of this.workshops.values()) workshop.resize(1)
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

  /** A lot edged in the workshop's colour, with some of its stock on it. */
  private lay(workshop: Workshop, hex: Hex, nth: number): THREE.Object3D {
    const lot = new THREE.Group()
    lot.position.copy(toWorld(hex))
    lot.add(new THREE.Mesh(LOT.geometry, edgeOf(workshop.color)))
    for (let index = 0; index < 2; index++) {
      const stock = copyOf(STOCK[(nth * 2 + index) % STOCK.length])
      stock.position.set(index ? 0.35 : -0.3, 0, index ? -0.2 : 0.25)
      stock.scale.setScalar(1.4)
      stock.rotation.y = nth + index * 2
      lot.add(stock)
    }
    return this.world.add(lot)
  }
}
