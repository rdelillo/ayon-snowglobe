import type Phaser from 'phaser'
import { toScreen } from '../art/iso'
import type { Spot } from '../model/layout'
import { addLabel, place } from './scenery'

type Image = Phaser.GameObjects.Image
type Point = { x: number; y: number }

/** Cables and crates fly over the village, under the name labels. */
const IN_THE_AIR = Number.MAX_SAFE_INTEGER - 1
const CRATE_TRIP_MS = 2600
const WALK_MS = 1500
const SAIL_MS = 5000
const HARVEST_GOLD = 0xffe08a
const SENT_BACK_RED = 0xff8a70

/** Where a building's zipline starts: just under the top of its roof. */
function roofOf(cabin: Image): Point {
  const { x, y } = cabin.getTopCenter()
  return { x, y: y + 14 }
}

/** Where every crate ends up: the door of the church, on its right wall. */
function doorOf(church: Image): Point {
  return { x: church.x + 40, y: church.y - 40 }
}

/** A cable from the roof of each building down to the church: the way crates travel. */
export function stringZiplines(scene: Phaser.Scene, cabins: Iterable<Image>, church: Image) {
  const cables = scene.add.graphics().lineStyle(2, 0x3d2a1a, 0.6).setDepth(IN_THE_AIR)
  const door = doorOf(church)
  for (const cabin of cabins) {
    const roof = roofOf(cabin)
    cables.lineBetween(roof.x, roof.y, door.x, door.y)
  }
}

/** Move a crate in a straight line, then let it go. */
function moveCrate(scene: Phaser.Scene, from: Point, to: Point, tint = 0xffffff, onArrival?: () => void) {
  const crate = scene.add.image(from.x, from.y, 'crate').setOrigin(0.5, 0).setTint(tint).setDepth(IN_THE_AIR)
  scene.tweens.add({
    targets: crate,
    ...to,
    duration: CRATE_TRIP_MS,
    ease: 'Sine.easeInOut',
    onComplete: () => {
      crate.destroy()
      onArrival?.()
    },
  })
}

/** The church takes a crate in with a little bounce, always starting from its true size. */
function bounce(scene: Phaser.Scene, church: Image) {
  scene.tweens.add({ targets: church, scaleY: { from: 1, to: 1.04 }, duration: 90, yoyo: true })
}

/** A publish: a crate rides the zipline of its building to the church, or drops in if it has none. */
export function sendCrate(scene: Phaser.Scene, cabin: Image | undefined, church: Image) {
  const door = doorOf(church)
  moveCrate(scene, cabin ? roofOf(cabin) : { x: door.x, y: door.y - 400 }, door, undefined, () => bounce(scene, church))
}

/** A publish from the render farm: a golden crate is carried in from the wheat field. */
export function harvestCrate(scene: Phaser.Scene, field: Spot, church: Image) {
  moveCrate(scene, toScreen(field), doorOf(church), HARVEST_GOLD, () => bounce(scene, church))
}

/** A version sent back: a red crate rides the zipline up to the building it came from. */
export function returnCrate(scene: Phaser.Scene, cabin: Image, church: Image) {
  moveCrate(scene, doorOf(church), roofOf(cabin), SENT_BACK_RED)
}

/** An ingest: a crate floats down under a parachute, landing at the door of the church. */
export function parachuteCrate(scene: Phaser.Scene, church: Image) {
  const door = doorOf(church)
  const chute = scene.add.image(door.x, door.y - 500, 'parachute').setOrigin(0.5, 1).setDepth(IN_THE_AIR)
  scene.tweens.add({ targets: chute, y: door.y, duration: CRATE_TRIP_MS, onComplete: () => chute.destroy() })
  moveCrate(scene, { x: door.x, y: door.y - 500 }, door, undefined, () => bounce(scene, church))
}

/** The pier and its boat: deliveries leave the village by the river. */
export class Harbour {
  private readonly boat: Image
  private readonly mooring: Point
  private isAway = false

  constructor(
    private readonly scene: Phaser.Scene,
    dock: Spot,
    private readonly church: Image,
  ) {
    // The boat floats beside the end of the pier, half a tile into the river.
    this.boat = place(scene, { x: dock.x + 0.5, y: dock.y + 1 }, 'boat')
    this.mooring = { x: this.boat.x, y: this.boat.y }
  }

  /** A delivery: a crate goes from the church to the pier, and the boat sails away with it. */
  ship() {
    moveCrate(this.scene, doorOf(this.church), { x: this.mooring.x, y: this.mooring.y - 30 }, undefined, () => this.sail())
  }

  /** Downriver and out of sight, then back to the pier from upriver. A boat already away takes the next crate too. */
  private sail() {
    if (this.isAway) return
    this.isAway = true
    const { x, y } = this.mooring
    this.scene.tweens.chain({
      targets: this.boat,
      tweens: [
        { x: x - 700, y: y + 350, alpha: 0, duration: SAIL_MS, ease: 'Sine.easeIn' },
        { x: x + 700, y: y - 350, duration: 0 },
        { x, y, alpha: 1, duration: SAIL_MS, ease: 'Sine.easeOut' },
      ],
      onComplete: () => (this.isAway = false),
    })
  }
}

/** The review tent: it brightens and shows its sign while a review session is going on. */
export class ReviewTent {
  private readonly tent: Image
  private readonly sign: Phaser.GameObjects.Text
  private litUntil = 0

  constructor(scene: Phaser.Scene, spot: Spot) {
    this.tent = place(scene, spot, 'tent')
    this.sign = addLabel(scene, this.tent, 'Review in progress')
    this.refresh()
  }

  /** Someone just commented or changed the status of a version in a review session. */
  lightUp(forMs: number) {
    this.litUntil = Date.now() + forMs
    this.refresh()
  }

  /** The light goes out by itself when the review has been quiet for long enough. */
  refresh() {
    const isLit = Date.now() < this.litUntil
    this.tent.setTint(isLit ? 0xffffff : 0x9a9a9a)
    this.sign.setVisible(isLit)
  }
}

/** A campfire that never goes out. */
export function lightFire(scene: Phaser.Scene, spot: Spot) {
  const fire = place(scene, spot, 'fire')
  scene.tweens.add({ targets: fire, scaleY: { from: 0.9, to: 1.1 }, duration: 260, yoyo: true, repeat: -1 })
}

/** Smoke rises from the chimney of a busy building: the busier, the thicker. */
export class Chimneys {
  private readonly smoke = new Map<Image, Phaser.GameObjects.Particles.ParticleEmitter>()

  constructor(private readonly scene: Phaser.Scene) {}

  /** `activity` goes from 0 (no smoke) to 1 (a puff every 400 ms). */
  set(cabin: Image, activity: number) {
    const emitter = this.smoke.get(cabin) ?? this.build(cabin)
    emitter.frequency = 1800 - 1400 * activity
    emitter.emitting = activity > 0
  }

  private build(cabin: Image) {
    const roof = roofOf(cabin)
    const emitter = this.scene.add
      .particles(roof.x + 18, roof.y + 8, 'smoke', {
        lifespan: 2600,
        speedY: { min: -30, max: -18 },
        speedX: { min: -6, max: 6 },
        scale: { start: 0.9, end: 2.6 },
        alpha: { start: 0.6, end: 0 },
      })
      .setDepth(cabin.depth + 0.5)
    this.smoke.set(cabin, emitter)
    return emitter
  }
}

/** The artists who published lately, each standing by the door of a building. */
export class Villagers {
  private readonly people = new Map<string, Phaser.GameObjects.Container>()

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly spotOf: (taskType: string) => Spot | undefined,
  ) {}

  /** Put everyone where they belong: newcomers appear, the others walk over, the rest leave. */
  update(places: Map<string, string>) {
    const present = new Set<string>()
    const queues = new Map<string, number>()
    // In name order, so that people keep their place in the queue from one update to the next.
    for (const name of [...places.keys()].sort()) {
      const taskType = places.get(name)!
      const building = this.spotOf(taskType)
      if (!building) continue
      const rank = queues.get(taskType) ?? 0
      queues.set(taskType, rank + 1)
      // The door is in the middle of the right wall; people queue along that wall.
      this.moveTo(name, { x: building.x + 0.8, y: building.y - 1.6 + rank * 0.6 })
      present.add(name)
    }
    for (const [name, person] of this.people) {
      if (present.has(name)) continue
      this.scene.tweens.killTweensOf(person)
      person.destroy()
      this.people.delete(name)
    }
  }

  private moveTo(name: string, spot: Spot) {
    const { x, y } = toScreen(spot)
    const person = this.people.get(name)
    if (!person) {
      this.people.set(name, this.build(name).setPosition(x, y).setDepth(spot.x + spot.y))
    } else if (person.x !== x || person.y !== y) {
      this.scene.tweens.killTweensOf(person)
      this.scene.tweens.add({ targets: person, x, y, duration: WALK_MS, onComplete: () => person.setDepth(spot.x + spot.y) })
    }
  }

  private build(name: string) {
    const body = this.scene.add.image(0, 0, 'trapper').setOrigin(0.5, 1)
    const tag = this.scene.add
      .text(0, -body.height, name, {
        fontFamily: 'Georgia, serif',
        fontSize: '13px',
        color: '#fff6dc',
        stroke: '#3d2a1a',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 1)
    return this.scene.add.container(0, 0, [body, tag])
  }
}
