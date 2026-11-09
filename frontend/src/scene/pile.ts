import * as THREE from 'three'
import { BLANK_PRESENT, present } from '../art/figures'
import { toWorld } from '../art/kit'
import { writePlate } from '../hud/sign'
import type { Hex } from '../model/layout'
import { CARTLOAD, cartloads, PILE_SIDE } from '../model/village'
import type { World } from './world'

/** The rank of the sign that shows before any other. */
const FIRST = 1e9
/** A full cartload waits as a parcel in front of the pile: so many in a row, two rows deep, then a layer on top; as large as a present. */
const [PARCELS_IN_ROW, PARCEL_ROWS, PARCEL_SCALE] = [6, 2, 1]
/** A parcel is wrapped in brown paper and tied in red; its side, once enlarged. */
const [KRAFT, TWINE, PARCEL_SIDE] = [0xc58a4e, 0xe0452f, 0.36 * PARCEL_SCALE]
/** The presents of the pile are paler than those carried, so that the pile does not shout. */
const PALE = new THREE.Color(0xffffff)

/** The day's presents, piled beside the church, each in the colour of the department that made it. */
export class Stock {
  private readonly pile: THREE.InstancedMesh
  private readonly parcels: THREE.Object3D[] = []
  private readonly count: HTMLElement
  private readonly at: THREE.Vector3

  constructor(
    private readonly world: World,
    spot: Hex,
  ) {
    const at = (this.at = toWorld(spot))
    // Layer by layer, each a square smaller than the one below, each present a little out of line, askew, and of its own size.
    const places: THREE.Matrix4[] = []
    for (let layer = 0; layer < PILE_SIDE; layer++) {
      const side = PILE_SIDE - layer
      for (let nth = 0; nth < side * side; nth++) {
        const [stray, salt] = [0.1, places.length]
        const position = new THREE.Vector3(at.x + ((nth % side) - (side - 1) / 2) * 0.4, layer * 0.37, at.z + (Math.floor(nth / side) - (side - 1) / 2) * 0.4)
        position.x += (((salt * 7) % 5) - 2) * (stray / 2)
        position.z += (((salt * 3) % 5) - 2) * (stray / 2)
        const askew = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (((salt * 7) % 5) - 2) * 0.2)
        places.push(new THREE.Matrix4().compose(position, askew, new THREE.Vector3().setScalar(0.8 + (0.35 * ((salt * 13) % 7)) / 6)))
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
   * Show the presents that came in, one of each of the colours: each full cartload as a parcel,
   * and the latest presents, those of the cartload being filled, in the pile, the first at the bottom.
   * `made` is how many presents the day counts, arrived or on their way: without any, the pile has no plate.
   */
  show(colors: string[], made: number) {
    const { full, loose } = cartloads(colors.length)
    // One parcel for each full cartload, in rows in front of the pile: made as the day fills them.
    while (this.parcels.length < full) {
      const [nth, parcel] = [this.parcels.length, this.world.add(present(KRAFT, TWINE))]
      parcel.scale.setScalar(PARCEL_SCALE)
      // Low and wide, so that the pile shows over them.
      const [column, row, layer] = [nth % PARCELS_IN_ROW, Math.floor(nth / PARCELS_IN_ROW) % PARCEL_ROWS, Math.floor(nth / (PARCELS_IN_ROW * PARCEL_ROWS))]
      const step = PARCEL_SIDE + 0.05
      parcel.position.set(this.at.x + (column - (PARCELS_IN_ROW - 1) / 2) * step, layer * PARCEL_SIDE, this.at.z + 1 + row * step)
      this.parcels.push(parcel)
    }
    this.parcels.forEach((parcel, nth) => (parcel.visible = nth < full))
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
