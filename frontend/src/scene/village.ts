import * as THREE from 'three'
import { buildingFor, heightOf, toHex, toWorld } from '../art/kit'
import { fetchRules, postComment, versionPage, type Project } from '../ayon/api'
import { followVillage, type Change } from '../ayon/follow'
import type { Session } from '../ayon/session'
import { offerFolders, showPlaque } from '../hud/hud'
import { closeLedger, fillLedger, openLedger } from '../hud/ledger'
import { keyOf, type Land } from '../model/layout'
import { arrivalOf, fateOf, type Rules } from '../model/rules'
import { showDelays } from '../model/time'
import { activeFolders, inFolder, narrowTo, publishCounts, whereabouts, type Publish, type Village } from '../model/village'
import { Chimneys, Harbour, ReviewTent, showArrival, showFate, Stock, Villagers, Workers, type Setting } from './life'
import type { Site } from './valley'
import type { World } from './world'

/** The day so far is replayed in this many milliseconds when entering a village. */
const REPLAY_MS = 30_000
/** An artist who has not published for this long has left the village. */
const IDLE_AFTER_MS = 4 * 3_600_000
/** A chimney smokes for the publishes of the last hour; this many make the thickest smoke. */
const SMOKE_WINDOW_MS = 3_600_000
const THICKEST_SMOKE = 5
/** A review session is considered over when nobody has commented or changed a status for this long. */
const REVIEW_QUIET_MS = 10 * 60_000
/** Villagers, smoke and the review tent also change as time passes, without any event. */
const REFRESH_MS = 60_000
/** The wrapping of a present that came from no department. */
const PLAIN = '#e9e2d0'
/** The folder choice lists folders down to this depth: /sequence/shot. */
const FOLDER_DEPTH = 2

/**
 * The life of one village, while the player is in it: its presents, its smoke, its people.
 * The village itself is part of the valley, and is already there.
 */
export class VillageLife {
  private readonly village: Village
  private readonly setting: Setting
  private rules!: Rules
  private chimneys!: Chimneys
  private workers!: Workers
  private stock?: Stock
  /** The presents of the day that have reached the church. */
  private readonly stocked = new Set<string>()
  private villagers!: Villagers
  private tent!: ReviewTent
  private harbour!: Harbour
  /** The top of each department's building, where its smoke rises from. */
  private readonly roofs = new Map<string, THREE.Vector3>()
  /** The folder the view is narrowed to; empty for the whole project. */
  private folder = ''
  /** Presents of the day that are still waiting for their turn in the replay. */
  private replaying = 0
  /** The open ledger, if any: the building it belongs to and the presents that building holds. */
  private ledger?: { building: string; holds: (publish: Publish) => boolean }
  /** What to undo when the player leaves. */
  private readonly undo: (() => void)[] = [() => offerFolders([]), closeLedger]
  private hasLeft = false

  /** `onLeave` takes the player back to the valley. */
  constructor(
    private readonly world: World,
    private readonly session: Session,
    private readonly project: Project,
    land: Land,
    site: Site,
    private readonly onLeave: () => void,
  ) {
    this.village = { project: project.name, since: new Date().setHours(0, 0, 0, 0), publishes: [] }
    const colors = new Map(project.departments.map(({ taskType, color }) => [taskType, color]))
    this.setting = { world, land, site, roofs: this.roofs, wrappingOf: (taskType) => colors.get(taskType ?? '') ?? PLAIN }
    this.updateHud()
    void this.open()
  }

  /** Ask AYON how the project is set up, wake the village, then follow it live until the player leaves. */
  private async open() {
    const { session, village } = this
    try {
      this.rules = await fetchRules(session, village.project)
      if (this.hasLeft) return
      this.wake()
      this.undo.push(followVillage(session, village, (changes) => this.onChange(changes)))
      const refresh = setInterval(() => this.showLife(), REFRESH_MS)
      this.undo.push(() => clearInterval(refresh))
    } catch (error) {
      if (!this.hasLeft) showPlaque(`${village.project} could not load: ${(error as Error).message}`, this.wayBack())
    }
  }

  private wayBack() {
    return {
      label: 'Valley',
      onClick: () => {
        this.hasLeft = true
        for (const undo of this.undo) undo()
        this.onLeave()
      },
    }
  }

  /** The plaque and the open ledger say what the village holds today. */
  private updateHud() {
    const { project, publishes } = narrowTo(this.village, this.folder)
    const replay = this.replaying ? ' · replaying the day' : ''
    showPlaque(`${project} · ${publishes.length} presents today${replay}`, this.wayBack())
    offerFolders(activeFolders(this.village, FOLDER_DEPTH), (folder) => {
      this.folder = folder
      this.updateHud()
      this.showLife()
    })
    if (this.ledger) {
      const presents = publishes.filter(this.ledger.holds).reverse()
      fillLedger(`${this.ledger.building} · ${presents.length} presents today`, presents)
    }
  }

  /** Open the ledger of a building: the presents it sent today, latest first. */
  private openLedger(building: string, holds: (publish: Publish) => boolean) {
    const { session, village } = this
    this.ledger = { building, holds }
    openLedger({
      pageOf: (publish) => versionPage(village.project, publish.id),
      comment: (publish, text) => postComment(session, village.project, publish.id, text),
      onClose: () => (this.ledger = undefined),
    })
    this.updateHud()
  }

  /** Name the buildings, let them be clicked, and bring in what moves. */
  private wake() {
    const { world } = this
    const { village: place, canoe } = this.setting.site

    // Every present ends up in the church, whatever building it came from.
    const ledgers = new Map<string, () => void>([[keyOf(place.church), () => this.openLedger('Church', () => true)]])
    this.project.departments.forEach(({ taskType, color }, nth) => {
      const { spot } = place.departments.get(taskType)!
      const roof = toWorld(spot, heightOf(buildingFor(nth, color)))
      this.roofs.set(taskType, roof)
      world.label(taskType, roof.clone().setY(roof.y + 0.4))
      ledgers.set(keyOf(spot), () => this.openLedger(taskType, (publish) => publish.taskType === taskType))
    })
    world.pick = (point) => ledgers.get(keyOf(toHex(point)))

    // The campfire lights the plaza.
    world.add(new THREE.PointLight(0xff9a3c, 3, 5)).position.copy(toWorld(place.fire, 0.5))

    this.harbour = new Harbour(world, canoe)
    // What the valley lent is given back as it was: the canoe at its mooring, the church at its own height.
    this.undo.push(() => this.harbour.moor(), () => this.setting.site.church.scale.setScalar(1))
    this.tent = new ReviewTent(world, place.tent)
    this.chimneys = new Chimneys(world)
    this.workers = new Workers(world)
    this.stock = new Stock(world, place.stock)
    this.villagers = new Villagers(world, (taskType) => place.departments.get(taskType))
  }

  /** A present has come in: the pile shows those of the day, in the folder the view is narrowed to. */
  private stockUp(publish?: Publish) {
    if (publish) this.stocked.add(publish.id)
    const stocked = narrowTo(this.village, this.folder).publishes.filter(({ id }) => this.stocked.has(id))
    this.stock?.show(stocked.map(({ taskType }) => this.setting.wrappingOf(taskType)))
  }

  /** Who stands where, which chimneys smoke, whether a review is on: all follow the events and the passing time. */
  private showLife() {
    const now = Date.now()
    const village = narrowTo(this.village, this.folder)
    this.villagers.update(whereabouts(village, now, IDLE_AFTER_MS))
    this.stockUp()
    this.tent.refresh()
    const counts = publishCounts(village, now, SMOKE_WINDOW_MS)
    for (const [taskType, roof] of this.roofs) {
      this.chimneys.set(taskType, roof, Math.min(1, (counts.get(taskType) ?? 0) / THICKEST_SMOKE))
      this.workers.set(taskType, this.setting.site.village.departments.get(taskType)!, counts.has(taskType))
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
      if (kind === 'statusChanged') showFate(this.setting, fateOf(publish.status, this.rules), publish.taskType, this.harbour)
    }
    this.updateHud()
    this.showLife()
  }

  /** New publishes become presents: at once when live, in a quick replay when they are from earlier today. */
  private showArrivals(fresh: Publish[]) {
    const delays = showDelays(fresh.map((publish) => publish.publishedAt), Date.now(), REPLAY_MS)
    fresh.forEach((publish, index) => {
      const isReplayed = delays[index] > 0
      if (isReplayed) this.replaying++
      this.world.after(delays[index], () => {
        // The plaque stops saying that the day is being replayed after its last present.
        if (isReplayed && --this.replaying === 0) this.updateHud()
        // A hidden tab only keeps count: presents would pile up and all leave at once on return.
        if (!document.hidden && inFolder(publish, this.folder)) {
          showArrival(this.setting, arrivalOf(publish, this.rules), publish, isReplayed, () => this.stockUp(publish))
        } else {
          this.stockUp(publish)
        }
      })
    })
  }
}
