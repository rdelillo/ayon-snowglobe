import type * as THREE from 'three'
import { buildingFor, copyOf, SIXTH, toWorld } from '../art/kit'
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
import { boundsOf, layLand } from './ground'
import { Chimneys, flag, Harbour, lightFire, ReviewTent, showArrival, showFate, Villagers, type Setting } from './life'
import { addSky } from './sky'
import type { World } from './world'

/** Share of the map's width in view when the village opens: the street, without the far ends of the forest. */
const IN_VIEW = 0.75
/** The village is first seen from this many times further, as the end of the dive from the valley. */
const ARRIVAL = 2.5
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

/** One project: the church on its plaza, a building per department along the street, the river. */
export class VillageView {
  private readonly village: Village
  private rules!: Rules
  private setting!: Setting
  /** The building of each department. */
  private readonly buildings = new Map<string, THREE.Object3D>()
  private chimneys!: Chimneys
  private villagers!: Villagers
  private tent!: ReviewTent
  /** The folder the view is narrowed to; empty for the whole project. */
  private folder = ''
  /** Crates of the day that are still waiting for their turn in the replay. */
  private replaying = 0
  /** The open ledger, if any: the building it belongs to and the crates that building holds. */
  private ledger?: { building: string; holds: (publish: Publish) => boolean }
  /** What to undo when the player leaves. */
  private readonly undo: (() => void)[] = [() => offerFolders([]), closeLedger]
  private hasLeft = false

  /** `onLeave` takes the player back to the valley. */
  constructor(
    private readonly world: World,
    private readonly session: Session,
    project: string,
    private readonly onLeave: () => void,
  ) {
    this.village = { project, since: new Date().setHours(0, 0, 0, 0), publishes: [] }
    this.updateHud()
    void this.open()
  }

  /** Ask AYON what the village is made of, build it, then follow it live until the player leaves. */
  private async open() {
    const { session, village } = this
    try {
      const [departments, rules] = await Promise.all([fetchDepartments(session, village.project), fetchRules(session, village.project)])
      if (this.hasLeft) return
      this.rules = rules
      this.build(departments)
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
  private opensLedger(model: THREE.Object3D, building: string, holds: (publish: Publish) => boolean) {
    const { session, village } = this
    this.world.onClick(model, () => {
      this.ledger = { building, holds }
      openLedger({
        pageOf: (publish) => versionPage(village.project, publish.id),
        comment: (publish, text) => postComment(session, village.project, publish.id, text),
        onClose: () => (this.ledger = undefined),
      })
      this.updateHud()
    })
  }

  private build(departments: Department[]) {
    const { world } = this
    const layout = layoutVillage(departments.map((department) => department.taskType))
    layLand(world, layout)

    // Every crate ends up in the church, whatever building it came from.
    const church = world.add(copyOf('building_church_blue'))
    church.position.copy(toWorld(layout.church))
    this.opensLedger(church, 'Church', () => true)

    departments.forEach(({ taskType, color }, index) => {
      const { spot, gate } = layout.departments.get(taskType)!
      const [at, towardsStreet] = [toWorld(spot), toWorld(gate).sub(toWorld(spot))]
      // The building is the closest the pack has to the colour AYON gives the task type; the flag wears it exactly.
      const building = world.add(copyOf(buildingFor(index, color)))
      building.position.copy(at)
      // Models face south: those south of the street turn round to face it.
      building.rotation.y = towardsStreet.z < 0 ? 3 * SIXTH : 0
      world.add(flag(color)).position.set(at.x + 0.75, 0, at.z + towardsStreet.z * 0.4)
      world.label(taskType, toWorld(spot, 1.9))
      this.opensLedger(building, taskType, (publish) => publish.taskType === taskType)
      this.buildings.set(taskType, building)
    })

    const mill = world.add(copyOf('building_windmill_yellow'))
    mill.position.copy(toWorld(layout.mill.spot))
    const fan = mill.getObjectByName('building_windmill_top_fan_yellow')!
    world.onFrame((_seconds, delta) => (fan.rotation.z += delta * 1.2))

    lightFire(world, layout.fire)
    this.setting = { world, layout, church, harbour: new Harbour(world, layout.dock.spot) }
    this.tent = new ReviewTent(world, layout.tent)
    this.chimneys = new Chimneys(world)
    this.villagers = new Villagers(world, (taskType) => layout.departments.get(taskType))
    const lamps = [layout.church, ...[...layout.departments.values()].map((place) => place.spot)]
    addSky(world, layout, lamps.map((hex) => toWorld(hex, 0.6)))

    const { min, max } = boundsOf(layout)
    world.frame(toWorld(layout.church), (max.x - min.x) * IN_VIEW)
    world.arriveFrom(toWorld(layout.church), ARRIVAL)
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
      if (kind === 'statusChanged') showFate(this.setting, fateOf(publish.status, this.rules), publish.taskType)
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
      this.world.after(delays[index], () => {
        // The plaque stops saying that the day is being replayed after its last crate.
        if (isReplayed && --this.replaying === 0) this.updateHud()
        // A hidden tab only keeps count: crates would pile up and all leave at once on return.
        if (!document.hidden && inFolder(publish, this.folder)) {
          showArrival(this.setting, arrivalOf(publish, this.rules), publish.taskType)
        }
      })
    })
  }
}
