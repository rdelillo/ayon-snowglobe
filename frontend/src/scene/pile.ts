import * as THREE from 'three'
import { BLANK_PRESENT } from '../art/figures'
import { copyOf, heightOf, toWorld } from '../art/kit'
import { writePlate } from '../hud/sign'
import type { Hex } from '../model/layout'
import { CARTLOAD, cartloads, PILE_SIDE } from '../model/village'
import type { World } from './world'

/** The rank of the sign that shows before any other. */
const FIRST = 1e9
/** A full cartload waits as a crate in front of the pile: so many in a row, then rows on top; drawn this much larger than the pack's. */
const [CRATES_IN_ROW, CRATE_SCALE] = [6, 2.5]

/** The day's presents, piled beside the church, each in the colour of the department that made it. */
export class Stock {
  private readonly pile: THREE.InstancedMesh
  private readonly crates: THREE.Object3D[] = []
  private readonly count: HTMLElement
  private readonly at: THREE.Vector3
  private readonly crateHeight = heightOf('crate_B_small') * CRATE_SCALE

  constructor(
    private readonly world: World,
    spot: Hex,
  ) {
    const at = (this.at = toWorld(spot))
    // Layer by layer, each a square smaller than the one below, each present a little out of line and askew.
    const places: THREE.Matrix4[] = []
    for (let layer = 0; layer < PILE_SIDE; layer++) {
      const side = PILE_SIDE - layer
      for (let nth = 0; nth < side * side; nth++) {
        const [stray, salt] = [0.06, places.length]
        const position = new THREE.Vector3(at.x + ((nth % side) - (side - 1) / 2) * 0.4, layer * 0.37, at.z + (Math.floor(nth / side) - (side - 1) / 2) * 0.4)
        position.x += (((salt * 7) % 5) - 2) * (stray / 2)
        position.z += (((salt * 3) % 5) - 2) * (stray / 2)
        const askew = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (((salt * 7) % 5) - 2) * 0.2)
        places.push(new THREE.Matrix4().compose(position, askew, new THREE.Vector3(1, 1, 1)))
      }
    }
    this.pile = world.add(new THREE.InstancedMesh(BLANK_PRESENT.geometry, BLANK_PRESENT.material, places.length))
    this.pile.castShadow = true
    places.forEach((place, nth) => this.pile.setMatrixAt(nth, place))
    // Measured while every present is there: an empty pile has no size, and would never be drawn again.
    this.pile.computeBoundingSphere()
    // The pile only holds a cartload, and fills as presents come in: its plate says which cartload, and how far it is.
    this.count = world.label('', at.clone().setY(PILE_SIDE * 0.37 + 0.5))
    this.count.classList.add('goal')
    this.show([], 0)
  }

  /**
   * Show the presents that came in, one of each of the colours: each full cartload as a crate,
   * and the latest presents, those of the cartload being filled, in the pile, the first at the bottom.
   * `made` is how many presents the day counts, arrived or on their way: without any, the pile has no plate.
   */
  show(colors: string[], made: number) {
    const { full, loose } = cartloads(colors.length)
    // One crate for each full cartload, in rows in front of the pile: made as the day fills them.
    const height = this.crateHeight
    while (this.crates.length < full) {
      const [nth, crate] = [this.crates.length, this.world.add(copyOf('crate_B_small'))]
      crate.scale.setScalar(CRATE_SCALE)
      crate.position.set(this.at.x + ((nth % CRATES_IN_ROW) - (CRATES_IN_ROW - 1) / 2) * 0.42, Math.floor(nth / CRATES_IN_ROW) * height, this.at.z + 0.95)
      this.crates.push(crate)
    }
    this.crates.forEach((crate, nth) => (crate.visible = nth < full))
    colors.slice(colors.length - loose).forEach((color, nth) => this.pile.setColorAt(nth, new THREE.Color(color)))
    if (this.pile.instanceColor) this.pile.instanceColor.needsUpdate = true
    this.pile.count = loose
    this.count.hidden = made === 0
    // The plate is the goal in sight: the cartload being filled, and how far it is, as a bar that fills.
    // It always shows: no sign stands for more.
    writePlate(this.count, `Cartload ${full + 1} · ${loose} / ${CARTLOAD}`, FIRST)
    this.count.style.setProperty('--share', `${Math.round((loose / CARTLOAD) * 100)}%`)
  }
}
