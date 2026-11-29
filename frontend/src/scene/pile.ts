import * as THREE from 'three'
import { BLANK_BOX, lighter } from '../art/figures'
import { toWorld } from '../art/kit'
import type { Hex } from '../model/layout'
import { PILE_MOST } from '../model/snowglobe'
import type { World } from './world'

/**
 * The warehouse, the largest house of the plaza, stands this far behind the middle of its hexagon, away from the
 * Studio, on the lawn kept at its back: its front wall, half its depth before it, is just behind that middle, where the
 * carts stop. In front of its doors, this far before that middle, is the doorstep where a box comes down.
 */
const [BACK, HALF_DEPTH, FRONT] = [1.15, 1.1, 0.36]
/**
 * The boxes wait in two stacks against the front wall, one on each side of the doors: each this far from the middle
 * of the doors, two boxes wide and two deep, a box every so far and a layer every so high. The way in stays clear,
 * and so does the chapel's wall.
 */
const STACK = { aside: 0.6, apart: 0.37, high: 0.37, layers: 4 }

/** Where the warehouse of a snow globe stands, and where its doorstep is, between the two stacks of its pile. */
export function warehouseAt({ warehouse, studio }: { warehouse: Hex; studio: Hex }): THREE.Vector3 {
  return toWorld(warehouse).lerp(toWorld(studio), -BACK / 2)
}
export function pileAt({ warehouse, studio }: { warehouse: Hex; studio: Hex }): THREE.Vector3 {
  return toWorld(warehouse).lerp(toWorld(studio), FRONT / 2)
}

/** The boxes waiting in front of the warehouse before they go in, each in the colour of the department that made it. */
export class Stock {
  private readonly pile: THREE.InstancedMesh

  constructor(world: World, snowGlobe: { warehouse: Hex; studio: Hex }) {
    // Away from the Studio, and along the front wall.
    const back = toWorld(snowGlobe.warehouse).sub(toWorld(snowGlobe.studio)).normalize()
    const along = new THREE.Vector3(-back.z, 0, back.x)
    const wall = toWorld(snowGlobe.warehouse).addScaledVector(back, BACK - HALF_DEPTH)
    const turn = Math.atan2(back.x, back.z)
    // Layer by layer, a box on one side of the doors then on the other, the row against the wall first: each box a
    // little out of line, askew, and of its own size.
    const places: THREE.Matrix4[] = []
    for (let layer = 0; layer < STACK.layers; layer++) {
      for (let nth = 0; nth < 8 && places.length < PILE_MOST; nth++) {
        const [stray, salt] = [0.05, places.length]
        const [side, row, column] = [nth % 2 ? 1 : -1, Math.floor(nth / 4), Math.floor(nth / 2) % 2]
        const position = wall.clone().addScaledVector(back, -0.2 - row * STACK.apart).addScaledVector(along, side * (STACK.aside + column * STACK.apart))
        position.x += (((salt * 7) % 5) - 2) * (stray / 2)
        position.z += (((salt * 3) % 5) - 2) * (stray / 2)
        position.y = layer * STACK.high
        const askew = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn + (((salt * 7) % 5) - 2) * 0.12)
        places.push(new THREE.Matrix4().compose(position, askew, new THREE.Vector3().setScalar(0.8 + (0.2 * ((salt * 13) % 7)) / 6)))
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
