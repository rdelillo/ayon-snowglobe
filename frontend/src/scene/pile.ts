import * as THREE from 'three'
import { BLANK_PRESENT } from '../art/figures'
import { toWorld } from '../art/kit'
import { writePlate } from '../hud/sign'
import type { Hex } from '../model/layout'
import { CARTLOAD, cartloads, PILE_SIDE } from '../model/village'
import type { World } from './world'

/** The rank of the sign that shows before any other. */
const FIRST = 1e9
/** The presents of the pile are paler than those carried, so that the pile does not shout. */
const PALE = new THREE.Color(0xffffff)

/** The day's presents, piled beside the church, each in the colour of the department that made it. */
export class Stock {
  private readonly pile: THREE.InstancedMesh
  /** How many cartloads were full at the last telling: one more, and the pile is carted away. */
  private full = 0
  private readonly count: HTMLElement

  /** `onCartload` is told each time the pile fills and is carted off to the warehouse. */
  constructor(
    world: World,
    spot: Hex,
    private readonly onCartload: () => void,
  ) {
    const at = toWorld(spot)
    // Layer by layer, each a square smaller than the one below, each present a little out of line, askew, and of its own size.
    const places: THREE.Matrix4[] = []
    for (let layer = 0; layer < PILE_SIDE; layer++) {
      const side = PILE_SIDE - layer
      for (let nth = 0; nth < side * side; nth++) {
        const [stray, salt] = [0.07, places.length]
        const position = new THREE.Vector3(at.x + ((nth % side) - (side - 1) / 2) * 0.4, layer * 0.37, at.z + (Math.floor(nth / side) - (side - 1) / 2) * 0.4)
        position.x += (((salt * 7) % 5) - 2) * (stray / 2)
        position.z += (((salt * 3) % 5) - 2) * (stray / 2)
        const askew = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (((salt * 7) % 5) - 2) * 0.2)
        places.push(new THREE.Matrix4().compose(position, askew, new THREE.Vector3().setScalar(0.8 + (0.25 * ((salt * 13) % 7)) / 6)))
      }
    }
    this.pile = world.add(new THREE.InstancedMesh(BLANK_PRESENT.geometry, BLANK_PRESENT.material, places.length))
    this.pile.castShadow = true
    places.forEach((place, nth) => this.pile.setMatrixAt(nth, place))
    // Measured while every present is there: an empty pile has no size, and would never be drawn again.
    this.pile.computeBoundingSphere()
    // The pile only holds a cartload, and fills as presents come in: its plate says which cartload, and how far it is.
    this.count = world.label('', at.clone().setY(PILE_SIDE * 0.37 + 0.9))
    this.count.classList.add('goal')
    this.show([], 0)
  }

  /**
   * Show the presents that came in, one of each of the colours: the latest ones, those of the cartload
   * being filled, the first at the bottom. The full cartloads before them are in the warehouse.
   * `made` is how many presents the day counts, arrived or on their way: without any, the pile has no plate.
   */
  show(colors: string[], made: number) {
    const { full, loose } = cartloads(colors.length)
    // A pile that just filled is carted off: it starts again, empty.
    if (full > this.full) this.onCartload()
    this.full = full
    colors.slice(colors.length - loose).forEach((color, nth) => this.pile.setColorAt(nth, new THREE.Color(color).lerp(PALE, 0.22)))
    if (this.pile.instanceColor) this.pile.instanceColor.needsUpdate = true
    this.pile.count = loose
    this.count.hidden = made === 0
    // The plate is the goal in sight: the cartload being filled, and how far it is, as a bar that fills.
    // It always shows: no sign stands for more.
    writePlate(this.count, `Cartload ${full + 1} · ${loose} / ${CARTLOAD}`, FIRST)
    this.count.style.setProperty('--share', `${Math.round((loose / CARTLOAD) * 100)}%`)
  }
}
