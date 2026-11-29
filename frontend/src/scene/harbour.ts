import * as THREE from 'three'
import { box } from '../art/figures'
import { cardOf } from './pictures'
import type { Traveller, World } from './world'

/**
 * A delivery, in order: the boxes are put on board, one after the other, this long each; a bell of gold rings from the
 * mooring; the canoe sails down the river for this long, and over the last share of the way dwindles into the outside
 * world, past the glass; it stays away this long, and comes back empty, a little faster.
 */
const [LOAD_S, SAIL_S, GONE_FROM, AWAY_S, BACK_S] = [0.9, 11, 0.86, 3.5, 8]
/** The canoe holds this many boxes at most: what else was delivered meanwhile leaves with the next trip. */
const HOLD = 3
/** The water of the river lies this far under the grass. */
export const WATER_LEVEL = -0.12
/** Under way the canoe leaves a ring on the water this often; each widens and fades over this long. */
const [WAKE_EVERY_S, WAKE_S, WAKES] = [0.38, 2.4, 10]
const RING = new THREE.RingGeometry(0.82, 1, 28).rotateX(-Math.PI / 2)
/** The bell of a departure: rings of gold over the mooring, this many, widening to this far. */
const [BELLS, BELL_S, BELL_WIDE] = [2, 1.4, 1.5]

/** What leaves on a trip: a box of a colour, and the version it is, if it is one. */
interface Cargo {
  color: string
  traveller?: Traveller
}

/** The canoe moored by the bridge: deliveries leave the snow globe by the river, into the outside world. */
export class Harbour {
  private readonly river: THREE.Curve<THREE.Vector3>
  /** How the canoe lies at its mooring, and how large it is drawn. */
  private readonly home: number
  private readonly size: number
  private isAway = false
  /** What waits on the quay for the canoe. */
  private waiting: Cargo[] = []
  /** The boxes on board on the way out. */
  private loads: THREE.Object3D[] = []
  private readonly wakes: { ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; age: number }[] = []
  private stop = () => {}
  private untrack = () => {}
  /** Whether the river is long enough to sail: under a small glass, the canoe stays at its mooring. */
  private readonly canSail: boolean

  /** `way` is the river from the mooring, downstream. */
  constructor(
    private readonly world: World,
    private readonly boat: THREE.Object3D,
    way: THREE.Vector3[],
  ) {
    const mooring = way[0] ?? boat.position.clone()
    this.canSail = way.length > 1
    this.river = new THREE.CatmullRomCurve3(this.canSail ? way : [mooring, mooring.clone().setX(mooring.x + 0.01)], false, 'centripetal')
    this.home = boat.rotation.y
    this.size = boat.scale.x
  }

  /**
   * A delivery: a box of this colour is put on board, and the canoe sails out of the snow globe with it, then comes back
   * empty to the bridge. `reward` is what rises from the mooring as it is delivered; `traveller` is the version, which
   * the canoe answers for when pointed at, and whose picture stands over its box. One that comes while the canoe is
   * away waits on the quay for the next trip.
   */
  sail(color: string, reward = '+1', traveller?: Traveller) {
    this.world.float(reward, this.river.getPointAt(0).setY(1.5), color)
    this.waiting.push({ color, traveller })
    if (!this.isAway) this.leave()
  }

  /** Load what waits, as much as the canoe holds, and go. */
  private leave() {
    const cargo = this.waiting.splice(0, HOLD)
    if (!cargo.length) return
    this.isAway = true
    const { boat, world, river } = this
    // The canoe is drawn larger than life: what it carries is not.
    const seats = cargo.map(({ color, traveller }, nth) => {
      const load = box(color)
      void traveller?.picture?.().then((image) => image && load.parent && load.add(cardOf(image)), () => {})
      const seat = new THREE.Group().add(load)
      seat.scale.setScalar(0.001)
      seat.userData.x = (nth - (cargo.length - 1) / 2) * 0.26
      boat.add(seat)
      return seat
    })
    this.loads = seats
    const loading = cargo.length * LOAD_S
    const mooring = river.getPointAt(0)
    let [age, wakeIn, isRung, isTracked] = [0, 0, false, false]
    this.stop = world.onFrame((seconds, delta) => {
      age += delta
      // Each box in turn: from the quay, in a hop, down onto its seat.
      seats.forEach((seat, nth) => {
        const put = THREE.MathUtils.clamp((age - nth * LOAD_S) / LOAD_S, 0, 1)
        const eased = put * put * (3 - 2 * put)
        seat.scale.setScalar(Math.max(0.001, eased) / this.size)
        seat.position.set(seat.userData.x / this.size, (0.02 + Math.sin(put * Math.PI) * 0.45) / this.size, ((1 - eased) * 0.5) / this.size)
      })
      if (age < loading) return
      if (!isRung) {
        isRung = true
        this.ring(mooring)
      }
      const sailed = age - loading
      const first = cargo[0].traveller
      if (!isTracked && this.canSail) {
        isTracked = true
        // Followed as any box on its way: the director may make a shot of it.
        this.untrack = world.track(boat, { name: first?.name ?? 'Delivery', about: cargo.length > 1 ? `Delivered, with ${cargo.length - 1} more` : 'Delivered', onOpen: first?.onOpen, picture: first?.picture, from: 'Deliveries' })
      }
      // Out, slowly at first; gone; then back, empty.
      const out = Math.min(1, sailed / SAIL_S)
      const back = THREE.MathUtils.clamp((sailed - SAIL_S - AWAY_S) / BACK_S, 0, 1)
      const isBack = sailed > SAIL_S + AWAY_S
      const away = this.canSail ? (isBack ? 1 - back * back * (3 - 2 * back) : out * out * (2 - out)) : 0
      if (sailed > SAIL_S) {
        this.unload()
        this.untrack()
      }
      river.getPointAt(away, boat.position)
      const heading = river.getTangentAt(away)
      // The canoe is drawn lying west to east; both its ends are alike: it comes back the way it went, without turning round.
      boat.rotation.y = Math.atan2(-heading.z, heading.x)
      // It rocks and bobs on the water, slowly.
      boat.rotation.z = Math.sin(seconds * 1.1) * 0.05
      boat.position.y += Math.sin(seconds * 1.1) * 0.02
      // Past the last bend it dwindles away, into the world outside the glass; and grows back as it returns.
      const gone = THREE.MathUtils.smoothstep(away, GONE_FROM, 1)
      boat.scale.setScalar(this.size * Math.max(0.001, 1 - gone))
      boat.visible = gone < 0.995
      // A ring on the water behind it, now and then, while it moves.
      wakeIn -= delta
      if (wakeIn <= 0 && boat.visible && away > 0.01 && away < 0.99) {
        wakeIn = WAKE_EVERY_S
        this.wake(boat.position, 1 - gone)
      }
      if (sailed < SAIL_S + AWAY_S + BACK_S) return
      this.moor()
      // What was delivered meanwhile leaves in turn.
      if (this.waiting.length) this.leave()
    })
    if (!this.wakesStop) this.wakesStop = world.onFrame((_seconds, delta) => this.spread(delta))
  }
  private wakesStop?: () => void

  /** A ring left on the water at `at`. */
  private wake(at: THREE.Vector3, size: number) {
    let wake = this.wakes.find(({ age }) => age >= 1)
    if (!wake && this.wakes.length < WAKES) {
      const ring = this.world.add(new THREE.Mesh(RING, new THREE.MeshBasicMaterial({ color: 0xf2f8ff, transparent: true, depthWrite: false })))
      this.wakes.push((wake = { ring, age: 1 }))
    }
    if (!wake) return
    wake.age = 0
    wake.ring.position.set(at.x, WATER_LEVEL + 0.03, at.z)
    wake.ring.userData.size = size
  }

  /** The rings on the water widen and fade. */
  private spread(delta: number) {
    for (const wake of this.wakes) {
      wake.age = Math.min(1, wake.age + delta / WAKE_S)
      wake.ring.visible = wake.age < 1
      wake.ring.scale.setScalar((0.12 + 0.5 * wake.age) * (wake.ring.userData.size ?? 1))
      wake.ring.material.opacity = 0.5 * (1 - wake.age) ** 2
    }
  }

  /** The bell of a departure: rings of gold widen over the mooring, one after the other. */
  private ring(at: THREE.Vector3) {
    for (let nth = 0; nth < BELLS; nth++) {
      const bell = this.world.add(new THREE.Mesh(RING, new THREE.MeshBasicMaterial({ color: 0xffe6b0, transparent: true, depthWrite: false, toneMapped: false })))
      bell.position.set(at.x, 0.12, at.z)
      let age = -nth * 0.35
      const stop = this.world.onFrame((_seconds, delta) => {
        age += delta / BELL_S
        bell.visible = age > 0
        bell.scale.setScalar(0.2 + BELL_WIDE * Math.max(0, age))
        bell.material.opacity = 0.8 * (1 - Math.max(0, age)) ** 2
        if (age < 1) return
        stop()
        this.world.remove(bell)
        bell.material.dispose()
      })
    }
  }

  /** Back at the bridge at once, empty, lying as it did: the trip is over, or the player is leaving. */
  moor() {
    this.stop()
    this.stop = () => {}
    this.untrack()
    this.unload()
    this.river.getPointAt(0, this.boat.position)
    this.boat.rotation.set(0, this.home, 0)
    this.boat.scale.setScalar(this.size)
    this.boat.visible = true
    this.isAway = false
  }

  /** Leaving the snow globe: the canoe at its mooring, nothing waiting, no ring left on the water. */
  leaveOff() {
    this.waiting = []
    this.moor()
    this.wakesStop?.()
    this.wakesStop = undefined
    for (const { ring } of this.wakes) {
      this.world.remove(ring)
      ring.material.dispose()
    }
    this.wakes.length = 0
  }

  private unload() {
    for (const load of this.loads) this.boat.remove(load)
    this.loads = []
  }
}
