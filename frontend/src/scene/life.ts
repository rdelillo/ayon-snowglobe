import Phaser from 'phaser'
import { HALF_H, HALF_W, toScreen, type Point } from '../art/iso'
import { route, type Spot, type VillageLayout } from '../model/layout'
import type { Arrival, Fate } from '../model/rules'
import { play } from '../sound'
import { addLabel, LABEL_STYLE, LAYER, place } from './scenery'

type Image = Phaser.GameObjects.Image

/** What crates travel between. */
export interface Stage {
  scene: Phaser.Scene
  layout: VillageLayout
  /** The steeple of the church: it bounces when a crate comes in. */
  steeple: Image
  harbour: Harbour
}

/** Pixels a crate travels in a second along a road. */
const CRATE_SPEED = 150
const FALL_MS = 2600
const WALK_MS = 1500
const SAIL_MS = 5000
/** Pixels above its landing point from which a parachuted crate comes down. */
const SKY = 450
/** The bed of a road lies this many pixels under the grass. */
const ROAD_BED = 6
const HARVEST_GOLD = 0xffe08a
const SENT_BACK_RED = 0xff8a70
/** The review tent is dimmed to this grey when no review is going on. */
const TENT_ASLEEP = 0x9a9a9a

/** Where a crate is when on a road tile. */
function onRoad(spot: Spot): Point {
  const { x, y } = toScreen(spot)
  return { x, y: y + ROAD_BED }
}

/** Carry a crate along the roads from one gate to another, then let it go. */
function carry(stage: Stage, from: Spot, to: Spot, tint = 0xffffff, onArrival?: () => void) {
  const [start, ...rest] = route(stage.layout, from, to).map(onRoad)
  const path = new Phaser.Curves.Path(start.x, start.y)
  for (const point of rest) path.lineTo(point.x, point.y)
  const crate = stage.scene.add.follower(path, start.x, start.y, 'crate').setOrigin(0.5, 1).setTint(tint).setDepth(LAYER.travellers)
  crate.startFollow({
    // Never instant, even between two neighbouring gates.
    duration: Math.max(400, ((path.getLength() || 0) / CRATE_SPEED) * 1000),
    onComplete: () => {
      crate.destroy()
      onArrival?.()
    },
  })
}

/** Drop a picture straight down from the sky, then let it go. */
function drop(scene: Phaser.Scene, texture: string, to: Point, onArrival?: () => void) {
  const faller = scene.add.image(to.x, to.y - SKY, texture).setOrigin(0.5, 1).setDepth(LAYER.travellers)
  scene.tweens.add({
    targets: faller,
    y: to.y,
    duration: FALL_MS,
    ease: 'Sine.easeOut',
    onComplete: () => {
      faller.destroy()
      onArrival?.()
    },
  })
}

/**
 * A new version reaches the church: along the road from its department, under a parachute
 * for an ingest, or in gold from the mill for a render from the farm.
 */
export function showArrival(stage: Stage, arrival: Arrival, taskType: string | null) {
  const { scene, layout, steeple } = stage
  // The church takes the crate in with a knock and a little bounce, always starting from its true size.
  const bounce = () => {
    play('arrival')
    scene.tweens.add({ targets: steeple, scaleY: { from: 1, to: 1.06 }, duration: 90, yoyo: true })
  }
  const department = layout.departments.get(taskType ?? '')

  if (arrival === 'harvest') {
    carry(stage, layout.mill.gate, layout.church.gate, HARVEST_GOLD, bounce)
  } else if (arrival === 'parachute' || !department) {
    // A version without a department of its own also comes from the sky.
    const door = onRoad(layout.church.gate)
    drop(scene, 'crate', door, bounce)
    drop(scene, 'parachute', { x: door.x, y: door.y - 20 })
  } else {
    carry(stage, department.gate, layout.church.gate, undefined, bounce)
  }
}

/** A change of status: a delivered version leaves by canoe, a version sent back returns to its department in red. */
export function showFate(stage: Stage, fate: Fate, taskType: string | null) {
  const { layout, harbour } = stage
  const department = layout.departments.get(taskType ?? '')
  if (fate === 'delivered') {
    carry(stage, layout.church.gate, layout.dock.gate, undefined, () => harbour.sail())
  } else if (fate === 'sentBack' && department) {
    play('sentBack')
    carry(stage, layout.church.gate, department.gate, SENT_BACK_RED)
  }
}

/** The canoe moored by the bridge: deliveries leave the village by the river. */
export class Harbour {
  private readonly canoe: Image
  private readonly mooring: Point
  private isAway = false

  constructor(
    private readonly scene: Phaser.Scene,
    dock: Spot,
  ) {
    this.canoe = place(scene, dock, 'canoe')
    this.mooring = { x: this.canoe.x, y: this.canoe.y }
  }

  /** Downriver and out of sight, then back to the bridge. A crate that comes while the canoe is away leaves no second canoe. */
  sail() {
    if (this.isAway) return
    this.isAway = true
    play('delivery')
    const { x, y } = this.mooring
    // The river runs along the tiles' y axis; the canoe goes eight tiles down it.
    const [far, fall] = [8 * HALF_W, 8 * HALF_H]
    this.scene.tweens.chain({
      targets: this.canoe,
      tweens: [
        { x: x - far, y: y + fall, alpha: 0, duration: SAIL_MS, ease: 'Sine.easeIn' },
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

/** Smoke rises from the chimney of a busy department and leans with the wind: the busier, the thicker. */
export class Chimneys {
  private readonly smoke = new Map<Image, Phaser.GameObjects.Particles.ParticleEmitter>()

  constructor(private readonly scene: Phaser.Scene) {}

  /** `thickness` goes from 0 (no smoke) to 1 (a puff every 400 ms). */
  set(forge: Image, thickness: number) {
    const emitter = this.smoke.get(forge) ?? this.build(forge)
    emitter.frequency = 1800 - 1400 * thickness
    emitter.emitting = thickness > 0
  }

  private build(forge: Image) {
    // The chimney is the stone stack on the right of the 'forge' pictures.
    const { x, y } = forge.getTopCenter()
    const emitter = this.scene.add
      .particles(x + 12, y + 6, 'smoke', {
        lifespan: 2600,
        speedY: { min: -30, max: -18 },
        speedX: { min: 4, max: 22 },
        scale: { start: 0.4, end: 1.1 },
        alpha: { start: 0.9, end: 0 },
      })
      .setDepth(forge.depth + 0.5)
    this.smoke.set(forge, emitter)
    return emitter
  }
}

/** The artists who published lately, each standing beside their department. */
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
      const department = this.spotOf(taskType)
      if (!department) continue
      const rank = queues.get(taskType) ?? 0
      queues.set(taskType, rank + 1)
      // People queue on the grass west of the building, past its flag, in rows of four.
      this.moveTo(name, { x: department.x - 0.9 - (rank % 4) * 0.4, y: department.y + Math.floor(rank / 4) * 0.4 })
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
