import * as THREE from 'three'
import { IDLE_HELPER, present } from '../art/figures'
import { play } from '../sound'
import type { World } from './world'

/** The canoe takes this many seconds to go down the river, and as many to come back. */
const SAIL_S = 12
/** The water of the river lies this far under the grass. */
export const WATER_LEVEL = -0.12

/** The canoe moored by the bridge: deliveries leave the village by the river. */
export class Harbour {
  private readonly river: THREE.Curve<THREE.Vector3>
  /** How the canoe lies at its mooring. */
  private readonly home: number
  private isAway = false
  /** Who rows, there and back, and the present on board on the way out. */
  private rower?: THREE.Object3D
  private load?: THREE.Object3D

  /** `way` is the river from the mooring, downstream. */
  constructor(
    private readonly world: World,
    private readonly boat: THREE.Object3D,
    way: THREE.Vector3[],
  ) {
    this.river = new THREE.CatmullRomCurve3(way, false, 'centripetal')
    this.home = boat.rotation.y
  }

  /**
   * Down the bends of the river with a present of this colour on board, then back empty to the bridge.
   * `reward` is what rises from the mooring as it leaves.
   * A present that comes while the canoe is away leaves no second canoe.
   */
  sail(color: string, reward = '+1') {
    // Every delivery is rewarded where it leaves, also the one that has to wait for the canoe.
    play('delivery')
    this.world.float(reward, this.river.getPointAt(0).setY(1.5), color)
    if (this.isAway) return
    this.isAway = true
    // The canoe is drawn larger than life: who rows it and what it carries are not.
    const board = (thing: THREE.Object3D, x: number) => {
      const seat = new THREE.Group().add(thing)
      seat.position.set(x, 0.1, 0)
      seat.scale.setScalar(1 / this.boat.scale.x)
      this.boat.add(seat)
      return seat
    }
    this.load = board(present(color), 0.25)
    this.rower = board(IDLE_HELPER.clone(), -0.25)
    // The rower looks where the canoe goes: it is drawn lying west to east, and leaves by its eastern end.
    // Turned that way first, the rower then leans forward and back.
    this.rower.rotation.order = 'YXZ'
    this.rower.rotation.y = Math.PI / 2
    let age = 0
    const stop = this.world.onFrame((seconds, delta) => {
      age = Math.min(2 * SAIL_S, age + delta)
      // Half the time going away, half the time coming back: slowly near the bridge and at the far end.
      const away = (1 - Math.cos((age / SAIL_S) * Math.PI)) / 2
      if (age > SAIL_S) this.unload()
      // Both ends of a canoe are alike: it comes back the way it went, without turning round.
      this.river.getPointAt(away, this.boat.position)
      const heading = this.river.getTangentAt(away)
      // The canoe is drawn lying west to east.
      this.boat.rotation.y = Math.atan2(-heading.z, heading.x)
      // It rocks and bobs on the water, and its rower pulls.
      this.boat.rotation.z = Math.sin(seconds * 2.5) * 0.06
      this.boat.position.y += Math.sin(seconds * 2.5) * 0.03
      if (this.rower) this.rower.rotation.x = Math.sin(seconds * 4) * 0.2
      if (age < 2 * SAIL_S) return
      stop()
      this.moor()
    })
  }

  /** Back at the bridge at once, empty, lying as it did: the trip is over, or the player is leaving. */
  moor() {
    this.unload()
    if (this.rower) this.boat.remove(this.rower)
    this.rower = undefined
    this.river.getPointAt(0, this.boat.position)
    this.boat.rotation.set(0, this.home, 0)
    this.isAway = false
  }

  private unload() {
    if (this.load) this.boat.remove(this.load)
    this.load = undefined
  }
}
