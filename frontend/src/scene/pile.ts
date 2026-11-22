import * as THREE from 'three'
import { BLANK_BOX, lighter } from '../art/figures'
import { toWorld } from '../art/kit'
import type { Hex } from '../model/layout'
import { PILE_MOST, PILE_SIDE } from '../model/village'
import type { World } from './world'

/**
 * The warehouse, the largest house of the plaza, stands well back on its hexagon, this far from its middle, away from
 * the church: its doors are where they were when it was smaller. Its pile is in front of them.
 */
const [BACK, FRONT] = [0.7, 0.42]

/** Where the warehouse of a village stands, and where the pile in front of its door does. */
export function warehouseAt({ warehouse, church }: { warehouse: Hex; church: Hex }): THREE.Vector3 {
  return toWorld(warehouse).lerp(toWorld(church), -BACK / 2)
}
export function pileAt({ warehouse, church }: { warehouse: Hex; church: Hex }): THREE.Vector3 {
  return toWorld(warehouse).lerp(toWorld(church), FRONT / 2)
}

/** The boxes waiting in front of the warehouse before they go in, each in the colour of the department that made it. */
export class Stock {
  private readonly pile: THREE.InstancedMesh

  constructor(world: World, at: THREE.Vector3) {
    // Layer by layer, each a square smaller than the one below, each box a little out of line, askew, and of its own size.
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
    this.pile = world.add(new THREE.InstancedMesh(BLANK_BOX.geometry, BLANK_BOX.material, places.length))
    this.pile.castShadow = true
    // Its colours exist from the start: made only when the first box comes, after the pile was first drawn without them,
    // they would never reach the screen, and every box would be black.
    this.pile.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(places.length * 3).fill(1), 3)
    places.forEach((place, nth) => this.pile.setMatrixAt(nth, place))
    // Measured while every box is there: an empty pile has no size, and would never be drawn again.
    this.pile.computeBoundingSphere()
    this.show([])
  }

  /** Show the boxes waiting, one of each of the colours, the first at the bottom: as many as the pile holds, the latest. */
  show(colors: string[]) {
    const shown = colors.slice(-PILE_MOST)
    shown.forEach((color, nth) => this.pile.setColorAt(nth, lighter(color)))
    if (this.pile.instanceColor) this.pile.instanceColor.needsUpdate = true
    this.pile.count = shown.length
  }
}
