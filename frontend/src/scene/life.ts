import type Phaser from 'phaser'
import { toScreen } from '../art/iso'
import type { Spot } from '../model/layout'

type Image = Phaser.GameObjects.Image

/** Cables and crates fly over the village, under the name labels. */
const IN_THE_AIR = Number.MAX_SAFE_INTEGER - 1
const CRATE_TRIP_MS = 2600
const WALK_MS = 1500

/** Where a building's zipline starts: just under the top of its roof. */
function roofOf(cabin: Image) {
  const { x, y } = cabin.getTopCenter()
  return { x, y: y + 14 }
}

/** Where every zipline ends: the door of the church, on its right wall. */
function doorOf(church: Image) {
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

/** A crate rides the zipline of a building to the church. Without a building, it drops from the sky. */
export function sendCrate(scene: Phaser.Scene, cabin: Image | undefined, church: Image) {
  const door = doorOf(church)
  const start = cabin ? roofOf(cabin) : { x: door.x, y: door.y - 400 }
  const crate = scene.add.image(start.x, start.y, 'crate').setOrigin(0.5, 0).setDepth(IN_THE_AIR)

  scene.tweens.add({
    targets: crate,
    ...door,
    duration: CRATE_TRIP_MS,
    ease: 'Sine.easeInOut',
    onComplete: () => {
      crate.destroy()
      // The church takes the crate in with a little bounce, always starting from its true size.
      scene.tweens.add({ targets: church, scaleY: { from: 1, to: 1.04 }, duration: 90, yoyo: true })
    },
  })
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
