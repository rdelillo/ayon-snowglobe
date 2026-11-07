import Phaser from 'phaser'
import { toScreen } from '../art/iso'
import { fetchBuildings } from '../ayon/api'
import { followVillage, type Change } from '../ayon/follow'
import type { Session } from '../ayon/session'
import { showPlaque } from '../hud/hud'
import { layoutVillage, villageGround, type Spot } from '../model/layout'
import { showDelays } from '../model/time'
import { whereabouts, type Building, type Village } from '../model/village'
import { enablePanZoom } from './camera'
import { Chimneys, sendCrate, stringZiplines, Villagers } from './life'
import { addLabel, layGround, place, plantForest } from './scenery'

const CHURCH: Spot = { x: 0, y: 0 }
/** The middle of the ground the church occupies: with its door, what the forest keeps away from. */
const CHURCH_MIDDLE: Spot = { x: -1.5, y: -1.5 }

/** The day so far is replayed in this many milliseconds when entering a village. */
const REPLAY_MS = 15_000
/** An artist who has not published for this long has left the village. */
const IDLE_AFTER_MS = 4 * 3_600_000
const WORKLOAD_REFRESH_MS = 5 * 60_000
const MINUTE = 60_000

type Image = Phaser.GameObjects.Image

/** One project: a building per department around the church, by the river. */
export class VillageScene extends Phaser.Scene {
  private village!: Village
  private church!: Image
  private cabins!: Map<string, Image>
  private chimneys!: Chimneys
  private villagers!: Villagers
  /** Crates of the day that are still waiting for their turn in the replay. */
  private replaying = 0

  constructor() {
    super('village')
  }

  create({ project }: { project: string }) {
    const session: Session = this.registry.get('session')
    let left = false
    this.events.once('shutdown', () => (left = true))
    this.village = { project, since: new Date().setHours(0, 0, 0, 0), publishes: [] }
    this.replaying = 0
    this.showPlaque()

    fetchBuildings(session, project).then(
      (buildings) => {
        if (left) return
        this.build(buildings)
        this.events.once('shutdown', followVillage(session, this.village, (changes) => this.onChange(changes)))

        const refreshWorkload = () => fetchBuildings(session, project).then((fresh) => !left && this.showWorkload(fresh))
        this.time.addEvent({ delay: WORKLOAD_REFRESH_MS, loop: true, callback: refreshWorkload })
        this.time.addEvent({ delay: MINUTE, loop: true, callback: () => this.showVillagers() })
      },
      (error: Error) => {
        if (!left) showPlaque(`${project} could not load: ${error.message}`, this.wayBack())
      },
    )
  }

  private wayBack() {
    return { label: 'Valley', onClick: () => this.scene.start('valley') }
  }

  private showPlaque() {
    const replay = this.replaying ? ' · replaying the day' : ''
    showPlaque(`${this.village.project} · ${this.village.publishes.length} crates today${replay}`, this.wayBack())
  }

  private build(buildings: Building[]) {
    const layout = layoutVillage(buildings.map((building) => building.taskType))
    const [from, to] = [{ x: -layout.radius, y: -layout.radius }, { x: layout.radius, y: layout.radius }]
    const groundAt = (spot: Spot) => villageGround(layout, spot)

    layGround(this, from, to, groundAt)
    plantForest(this, from, to, groundAt, [CHURCH, CHURCH_MIDDLE, ...layout.buildings.values()])
    // Three quarters of the map's width: the buildings, without the far corners of the forest.
    enablePanZoom(this, toScreen(CHURCH), (toScreen({ x: to.x, y: from.y }).x - toScreen({ x: from.x, y: to.y }).x) * 0.75)

    this.church = place(this, CHURCH, 'church')
    this.cabins = new Map()
    for (const building of buildings) {
      const spot = layout.buildings.get(building.taskType)!
      const cabin = place(this, spot, 'cabin')
      // The roof wears the colour AYON gives the task type.
      place(this, spot, 'cabin-roof').setTint(Phaser.Display.Color.HexStringToColor(building.color).color)
      addLabel(this, cabin, building.taskType)
      this.cabins.set(building.taskType, cabin)
    }

    stringZiplines(this, this.cabins.values(), this.church)
    this.chimneys = new Chimneys(this)
    this.villagers = new Villagers(this, (taskType) => layout.buildings.get(taskType))
    this.showWorkload(buildings)
  }

  private showWorkload(buildings: Building[]) {
    for (const { taskType, workload } of buildings) {
      const cabin = this.cabins.get(taskType)
      if (cabin) this.chimneys.set(taskType, cabin, workload)
    }
  }

  private showVillagers() {
    this.villagers.update(whereabouts(this.village, Date.now(), IDLE_AFTER_MS))
  }

  /** New publishes become crates: at once when live, in a quick replay when they are from earlier today. */
  private onChange(changes: Change[]) {
    const fresh = changes.filter((change) => change.kind === 'new').map((change) => change.publish)
    const delays = showDelays(fresh.map((publish) => publish.publishedAt), Date.now(), REPLAY_MS)

    fresh.forEach((publish, index) => {
      const send = () => sendCrate(this, this.cabins.get(publish.taskType ?? ''), this.church)
      if (delays[index] === 0) return send()
      this.replaying++
      this.time.delayedCall(delays[index], () => {
        this.replaying--
        send()
        this.showPlaque()
      })
    })
    this.showPlaque()
    this.showVillagers()
  }
}
