import type Phaser from 'phaser'
import { toScreen } from '../art/iso'
import type { Spot } from '../model/layout'
import type { Arrival, Fate } from '../model/rules'
import { play } from '../sound'
import { addLabel, LABEL_STYLE, place } from './scenery'

type Image = Phaser.GameObjects.Image
type Point = { x: number; y: number }

/** What crates travel between. */
export interface Stage {
  scene: Phaser.Scene
  church: Image
  /** The building of each task type. */
  cabins: Map<string, Image>
  field: Spot
  harbour: Harbour
}

/** Cables and crates fly over the village, under the name labels. */
const IN_THE_AIR = Number.MAX_SAFE_INTEGER - 1
const CRATE_TRIP_MS = 2600
const WALK_MS = 1500
const SAIL_MS = 5000
/** Pixels above the church from which a crate without a zipline comes down. */
const SKY = 450
const HARVEST_GOLD = 0xffe08a
const SENT_BACK_RED = 0xff8a70
/** The review tent is dimmed to this grey when no review is going on. */
const TENT_ASLEEP = 0x9a9a9a

// The two functions below know where the roof of the 'cabin' picture and the door of the 'church'
// picture are. Replace those pictures with others, and these offsets must follow.

/** Where a building's zipline starts: just under the top of its roof. */
function roofOf(cabin: Image): Point {
  const { x, y } = cabin.getTopCenter()
  return { x, y: y + 14 }
}

/** Where every crate ends up: the door of the church, in the middle of its right wall. */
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

/** Move a picture in a straight line, then let it go. */
function fly(scene: Phaser.Scene, texture: string, from: Point, to: Point, tint = 0xffffff, onArrival?: () => void) {
  const flyer = scene.add.image(from.x, from.y, texture).setTint(tint).setDepth(IN_THE_AIR)
  // A crate hangs under its cable; a parachute floats above its crate.
  flyer.setOrigin(0.5, texture === 'crate' ? 0 : 1)
  scene.tweens.add({
    targets: flyer,
    ...to,
    duration: CRATE_TRIP_MS,
    ease: 'Sine.easeInOut',
    onComplete: () => {
      flyer.destroy()
      onArrival?.()
    },
  })
}

/**
 * A new version reaches the church: down the zipline of its building, under a parachute for an ingest,
 * or carried in gold from the wheat field for a render from the farm.
 */
export function showArrival({ scene, church, cabins, field }: Stage, arrival: Arrival, taskType: string | null) {
  const door = doorOf(church)
  const sky = { x: door.x, y: door.y - SKY }
  // The church takes the crate in with a knock and a little bounce, always starting from its true size.
  const bounce = () => {
    play('arrival')
    scene.tweens.add({ targets: church, scaleY: { from: 1, to: 1.04 }, duration: 90, yoyo: true })
  }
  const cabin = cabins.get(taskType ?? '')

  if (arrival === 'harvest') {
    fly(scene, 'crate', toScreen(field), door, HARVEST_GOLD, bounce)
  } else if (arrival === 'parachute' || !cabin) {
    // A version without a building of its own also comes from the sky.
    fly(scene, 'parachute', sky, door)
    fly(scene, 'crate', sky, door, undefined, bounce)
  } else {
    fly(scene, 'crate', roofOf(cabin), door, undefined, bounce)
  }
}

/** A change of status: a delivered version leaves by boat, a version sent back returns to its building in red. */
export function showFate({ scene, church, cabins, harbour }: Stage, fate: Fate, taskType: string | null) {
  const cabin = cabins.get(taskType ?? '')
  if (fate === 'delivered') {
    harbour.ship(doorOf(church))
  } else if (fate === 'sentBack' && cabin) {
    play('sentBack')
    fly(scene, 'crate', doorOf(church), roofOf(cabin), SENT_BACK_RED)
  }
}

/** The pier and its boat: deliveries leave the village by the river. */
export class Harbour {
  private readonly boat: Image
  private readonly mooring: Point
  private isAway = false

  constructor(
    private readonly scene: Phaser.Scene,
    dock: Spot,
  ) {
    // The boat floats beside the end of the pier.
    this.boat = place(scene, { x: dock.x + 0.5, y: dock.y + 1 }, 'boat')
    this.mooring = { x: this.boat.x, y: this.boat.y }
  }

  /** A crate goes to the pier and the boat sails away with it. If the boat is already away, the crate waits for the next one, out of sight. */
  ship(from: Point) {
    fly(this.scene, 'crate', from, { x: this.mooring.x, y: this.mooring.y - 30 }, undefined, () => this.sail())
  }

  /** Downriver and out of sight, then back to the pier from upriver. */
  private sail() {
    if (this.isAway) return
    this.isAway = true
    play('delivery')
    const { x, y } = this.mooring
    // The river runs along the tiles' y axis: two pixels sideways for one down.
    const [far, fall] = [700, 350]
    this.scene.tweens.chain({
      targets: this.boat,
      tweens: [
        { x: x - far, y: y + fall, alpha: 0, duration: SAIL_MS, ease: 'Sine.easeIn' },
        { x: x + far, y: y - fall, duration: 0 },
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
    this.tent.setTint(isLit ? 0xffffff : TENT_ASLEEP)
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

  /** `thickness` goes from 0 (no smoke) to 1 (a puff every 400 ms). */
  set(cabin: Image, thickness: number) {
    const emitter = this.smoke.get(cabin) ?? this.build(cabin)
    emitter.frequency = 1800 - 1400 * thickness
    emitter.emitting = thickness > 0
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
    const tag = this.scene.add.text(0, -body.height, name, { ...LABEL_STYLE, fontSize: '13px' }).setOrigin(0.5, 1)
    return this.scene.add.container(0, 0, [body, tag])
  }
}
