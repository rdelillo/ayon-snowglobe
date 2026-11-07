import Phaser from 'phaser'
import { toScreen } from '../art/iso'
import { createTextures } from '../art/textures'
import { fetchDepartments, fetchRules, postComment, versionPage } from '../ayon/api'
import { followVillage, type Change } from '../ayon/follow'
import type { Session } from '../ayon/session'
import { offerFolders, showPlaque } from '../hud/hud'
import { closeLedger, fillLedger, openLedger } from '../hud/ledger'
import { layoutVillage, villageGround, type Spot } from '../model/layout'
import { arrivalOf, fateOf, type Rules } from '../model/rules'
import { showDelays } from '../model/time'
import {
  activeFolders,
  inFolder,
  narrowTo,
  publishCounts,
  whereabouts,
  type Department,
  type Publish,
  type Village,
} from '../model/village'
import { enablePanZoom, onClick } from './camera'
import { Chimneys, Harbour, lightFire, ReviewTent, showArrival, showFate, stringZiplines, Villagers, type Stage } from './life'
import { addLabel, layGround, place, plantForest } from './scenery'

const CHURCH: Spot = { x: 0, y: 0 }
/** The middle of the ground the church occupies: with its door, what the forest keeps away from. */
const CHURCH_MIDDLE: Spot = { x: -1.5, y: -1.5 }

/** The day so far is replayed in this many milliseconds when entering a village. */
const REPLAY_MS = 15_000
/** An artist who has not published for this long has left the village. */
const IDLE_AFTER_MS = 4 * 3_600_000
/** A chimney smokes for the publishes of the last hour; this many make the thickest smoke. */
const SMOKE_WINDOW_MS = 3_600_000
const THICKEST_SMOKE = 5
/** A review session is considered over when nobody has commented or changed a status for this long. */
const REVIEW_QUIET_MS = 10 * 60_000
/** Villagers, smoke and the review tent also change as time passes, without any event. */
const REFRESH_MS = 60_000
/** The folder choice lists folders down to this depth: /sequence/shot. */
const FOLDER_DEPTH = 2

/** One project: a building per department around the church, by the river. */
export class VillageScene extends Phaser.Scene {
  private village!: Village
  private rules!: Rules
  private stage!: Stage
  private chimneys!: Chimneys
  private villagers!: Villagers
  private tent!: ReviewTent
  /** The folder the view is narrowed to; empty for the whole project. */
  private folder = ''
  /** Crates of the day that are still waiting for their turn in the replay. */
  private replaying = 0
  /** The open ledger, if any: the building it belongs to and the crates that building holds. */
  private ledger?: { building: string; holds: (publish: Publish) => boolean }

  constructor() {
    super('village')
  }

  create({ project }: { project: string }) {
    createTextures(this)
    this.village = { project, since: new Date().setHours(0, 0, 0, 0), publishes: [] }
    this.folder = ''
    this.replaying = 0
    this.ledger = undefined
    this.events.once('shutdown', () => {
      offerFolders([])
      closeLedger()
    })
    this.updateHud()
    void this.open(this.registry.get('session'))
  }

  /** Ask AYON what the village is made of, build it, then follow it live until the player leaves. */
  private async open(session: Session) {
    const { project } = this.village
    let left = false
    this.events.once('shutdown', () => (left = true))
    try {
      const [departments, rules] = await Promise.all([fetchDepartments(session, project), fetchRules(session, project)])
      if (left) return
      this.rules = rules
      this.build(departments)
      this.events.once('shutdown', followVillage(session, this.village, (changes) => this.onChange(changes)))
      this.time.addEvent({ delay: REFRESH_MS, loop: true, callback: () => this.showLife() })
    } catch (error) {
      if (!left) showPlaque(`${project} could not load: ${(error as Error).message}`, this.wayBack())
    }
  }

  private wayBack() {
    return { label: 'Valley', onClick: () => this.scene.start('valley') }
  }

  /** The plaque and the open ledger say what the village holds today. */
  private updateHud() {
    const { project, publishes } = narrowTo(this.village, this.folder)
    const replay = this.replaying ? ' · replaying the day' : ''
    showPlaque(`${project} · ${publishes.length} crates today${replay}`, this.wayBack())
    offerFolders(activeFolders(this.village, FOLDER_DEPTH), (folder) => {
      this.folder = folder
      this.updateHud()
      this.showLife()
    })
    if (this.ledger) {
      const crates = publishes.filter(this.ledger.holds).reverse()
      fillLedger(`${this.ledger.building} · ${crates.length} crates today`, crates)
    }
  }

  /** Clicking a building opens its ledger: the crates it sent today, latest first. */
  private opensLedger(picture: Phaser.GameObjects.Image, building: string, holds: (publish: Publish) => boolean) {
    const session: Session = this.registry.get('session')
    const { project } = this.village
    onClick(picture, () => {
      this.ledger = { building, holds }
      openLedger({
        pageOf: (publish) => versionPage(project, publish.id),
        comment: (publish, text) => postComment(session, project, publish.id, text),
        onClose: () => (this.ledger = undefined),
      })
      this.updateHud()
    })
  }

  private build(departments: Department[]) {
    const layout = layoutVillage(departments.map((department) => department.taskType))
    const [from, to] = [{ x: -layout.radius, y: -layout.radius }, { x: layout.radius, y: layout.radius }]
    const groundAt = (spot: Spot) => villageGround(layout, spot)
    const keepFree = [CHURCH, CHURCH_MIDDLE, layout.tent, layout.field, ...layout.buildings.values()]

    layGround(this, from, to, groundAt)
    plantForest(this, from, to, groundAt, keepFree)
    // Three quarters of the map's width: the buildings, without the far corners of the forest.
    enablePanZoom(this, toScreen(CHURCH), (toScreen({ x: to.x, y: from.y }).x - toScreen({ x: from.x, y: to.y }).x) * 0.75)

    const church = place(this, CHURCH, 'church')
    // Every crate ends up in the church, whatever building it came from.
    this.opensLedger(church, 'Church', () => true)
    const cabins = new Map<string, Phaser.GameObjects.Image>()
    for (const { taskType, color } of departments) {
      const spot = layout.buildings.get(taskType)!
      const cabin = place(this, spot, 'cabin')
      // The roof wears the colour AYON gives the task type.
      place(this, spot, 'cabin-roof').setTint(Phaser.Display.Color.HexStringToColor(color).color)
      addLabel(this, cabin, taskType)
      this.opensLedger(cabin, taskType, (publish) => publish.taskType === taskType)
      cabins.set(taskType, cabin)
    }

    stringZiplines(this, cabins.values(), church)
    lightFire(this, layout.fire)
    this.stage = { scene: this, church, cabins, field: layout.field, harbour: new Harbour(this, layout.dock) }
    this.tent = new ReviewTent(this, layout.tent)
    this.chimneys = new Chimneys(this)
    this.villagers = new Villagers(this, (taskType) => layout.buildings.get(taskType))
  }

  /** Who stands where, which chimneys smoke, whether a review is on: all follow the events and the passing time. */
  private showLife() {
    const now = Date.now()
    const village = narrowTo(this.village, this.folder)
    this.villagers.update(whereabouts(village, now, IDLE_AFTER_MS))
    this.tent.refresh()
    const counts = publishCounts(village, now, SMOKE_WINDOW_MS)
    for (const [taskType, cabin] of this.stage.cabins) {
      this.chimneys.set(cabin, Math.min(1, (counts.get(taskType) ?? 0) / THICKEST_SMOKE))
    }
  }

  private onChange(changes: Change[]) {
    const fresh = changes.filter((change) => change.kind === 'new').map((change) => change.publish)
    this.showArrivals(fresh)

    for (const { kind, publish } of changes) {
      const isMoment = kind === 'statusChanged' || kind === 'commented'
      // A hidden tab shows nothing; a version that just arrived is already on its way in.
      if (!isMoment || document.hidden || !inFolder(publish, this.folder) || fresh.includes(publish)) continue
      if (publish.inReview) this.tent.lightUp(REVIEW_QUIET_MS)
      if (kind === 'statusChanged') showFate(this.stage, fateOf(publish.status, this.rules), publish.taskType)
    }
    this.updateHud()
    this.showLife()
  }

  /** New publishes become crates: at once when live, in a quick replay when they are from earlier today. */
  private showArrivals(fresh: Publish[]) {
    const delays = showDelays(fresh.map((publish) => publish.publishedAt), Date.now(), REPLAY_MS)
    fresh.forEach((publish, index) => {
      const isReplayed = delays[index] > 0
      if (isReplayed) this.replaying++
      this.time.delayedCall(delays[index], () => {
        // The plaque stops saying that the day is being replayed after its last crate.
        if (isReplayed && --this.replaying === 0) this.updateHud()
        // A hidden tab only keeps count: crates would pile up and all fly at once on return.
        if (!document.hidden && inFolder(publish, this.folder)) {
          showArrival(this.stage, arrivalOf(publish, this.rules), publish.taskType)
        }
      })
    })
  }
}
