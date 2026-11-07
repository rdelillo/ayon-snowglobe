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

/** Where every zipline ends: the door of the church. */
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
      // The church takes the crate in with a little bounce.
      scene.tweens.add({ targets: church, scaleY: 1.04, duration: 90, yoyo: true })
    },
  })
}

/** Smoke rises from the chimney of a busy building: the busier, the thicker. */
export class Chimneys {
  private readonly smoke = new Map<string, Phaser.GameObjects.Particles.ParticleEmitter>()

  constructor(private readonly scene: Phaser.Scene) {}

  /** `workload` goes from 0 (no task in progress: no smoke) to 1 (all of them). */
  set(taskType: string, cabin: Image, workload: number) {
    const emitter = this.smoke.get(taskType) ?? this.build(taskType, cabin)
    emitter.frequency = 1800 - 1400 * workload
    emitter.emitting = workload > 0
  }

  private build(taskType: string, cabin: Image) {
    const { x, y } = cabin.getTopCenter()
    const emitter = this.scene.add
      .particles(x + 18, y + 22, 'smoke', {
        lifespan: 2600,
        speedY: { min: -30, max: -18 },
        speedX: { min: -6, max: 6 },
        scale: { start: 0.9, end: 2.6 },
        alpha: { start: 0.6, end: 0 },
      })
      .setDepth(cabin.depth + 0.5)
    this.smoke.set(taskType, emitter)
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

  /** Put everyone where they belong: newcomers appear, the others walk over, the idle leave. */
  update(places: Map<string, string>) {
    const queues = new Map<string, number>()
    for (const [name, taskType] of places) {
      const building = this.spotOf(taskType)
      if (!building) continue
      const rank = queues.get(taskType) ?? 0
      queues.set(taskType, rank + 1)
      // In front of the door, which is on the right wall; latecomers line up along it.
      this.moveTo(name, { x: building.x + 0.8, y: building.y - 1.6 + rank * 0.6 })
    }
    for (const [name, person] of this.people) {
      if (places.has(name)) continue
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
      this.scene.tweens.add({ targets: person, x, y, duration: WALK_MS, onComplete: () => person.setDepth(spot.x + spot.y) })
    }
  }

  private build(name: string) {
    const body = this.scene.add.image(0, 0, 'trapper').setOrigin(0.5, 1)
    const tag = this.scene.add
      .text(0, -46, name, { fontFamily: 'Georgia, serif', fontSize: '13px', color: '#fff6dc', stroke: '#3d2a1a', strokeThickness: 4 })
      .setOrigin(0.5, 1)
    return this.scene.add.container(0, 0, [body, tag])
  }
}
