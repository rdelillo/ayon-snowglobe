import Phaser from 'phaser'
import { toScreen } from '../art/iso'
import { createTextures, loadTextures, roofFor } from '../art/textures'
import { fetchDepartments, fetchRules, postComment, versionPage } from '../ayon/api'
import { followVillage, type Change } from '../ayon/follow'
import type { Session } from '../ayon/session'
import { offerFolders, showPlaque } from '../hud/hud'
import { closeLedger, fillLedger, openLedger } from '../hud/ledger'
import { layoutVillage } from '../model/layout'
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
import { addNight, addWind } from './atmosphere'
import { arriveFrom, enablePanZoom, onClick } from './camera'
import { Chimneys, Harbour, lightFire, ReviewTent, showArrival, showFate, Villagers, type Stage } from './life'
import { addLabel, growWilderness, layGround, place } from './scenery'

/** Share of the map's width in view when the village opens: the street, without the far corners of the forest. */
const IN_VIEW = 0.7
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

/** One project: the church on the main street, a building per department at the end of a lane, the river. */
export class VillageScene extends Phaser.Scene {
  private village!: Village
  private rules!: Rules
  private stage!: Stage
  /** The building of each department. */
  private readonly buildings = new Map<string, Phaser.GameObjects.Image>()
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

  preload() {
    loadTextures(this)
  }

  create({ project }: { project: string }) {
    createTextures(this)
    this.buildings.clear()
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
    return { label: 'Valley', onClick: () => this.scene.start('valley', { from: this.village.project }) }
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
    layGround(this, layout)
    const trees = growWilderness(this, layout)

    // The church: a steeple behind its nave. Every crate ends up there, whatever building it came from.
    const church = layout.church.spot
    const steeple = place(this, { x: church.x - 0.25, y: church.y - 0.25 }, 'tower-red')
    const nave = place(this, { x: church.x + 0.2, y: church.y + 0.2 }, 'house-red')
    for (const picture of [steeple, nave]) this.opensLedger(picture, 'Church', () => true)

    for (const { taskType, color } of departments) {
      const { spot } = layout.departments.get(taskType)!
      // The roof is the closest the pack has to the colour AYON gives the task type; the flag wears it exactly.
      const building = place(this, spot, `forge-${roofFor(color)}`)
      place(this, { x: spot.x - 0.45, y: spot.y + 0.1 }, 'pennant').setTint(Phaser.Display.Color.HexStringToColor(color).color)
      addLabel(this, building, taskType)
      this.opensLedger(building, taskType, (publish) => publish.taskType === taskType)
      this.buildings.set(taskType, building)
    }

    const mill = place(this, layout.mill.spot, 'tower-wood')
    // The hub of the blades is on the front of the tower, under its roof.
    const blades = this.add.image(mill.x + 8, mill.getTopCenter().y + 40, 'blades-1').setDepth(mill.depth + 0.1)

    lightFire(this, layout.fire)
    this.stage = { scene: this, layout, steeple, harbour: new Harbour(this, layout.dock.spot) }
    this.tent = new ReviewTent(this, layout.tent)
    this.chimneys = new Chimneys(this)
    this.villagers = new Villagers(this, (taskType) => layout.departments.get(taskType)?.spot)

    addWind(this, layout, trees, blades)
    const lamps = [steeple, ...this.buildings.values()].map((picture) => picture.getCenter())
    addNight(this, layout, [...lamps, toScreen(layout.fire)])

    const street = toScreen({ x: (layout.mill.gate.x + layout.dock.gate.x) / 2, y: 0 })
    const width = toScreen({ x: layout.to.x, y: layout.from.y }).x - toScreen({ x: layout.from.x, y: layout.to.y }).x
    enablePanZoom(this, street, width * IN_VIEW)
    arriveFrom(this, toScreen(church), 'far')
  }

  /** Who stands where, which chimneys smoke, whether a review is on: all follow the events and the passing time. */
  private showLife() {
    const now = Date.now()
    const village = narrowTo(this.village, this.folder)
    this.villagers.update(whereabouts(village, now, IDLE_AFTER_MS))
    this.tent.refresh()
    const counts = publishCounts(village, now, SMOKE_WINDOW_MS)
    for (const [taskType, building] of this.buildings) {
      this.chimneys.set(building, Math.min(1, (counts.get(taskType) ?? 0) / THICKEST_SMOKE))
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
