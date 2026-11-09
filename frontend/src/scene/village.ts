import * as THREE from 'three'
import { buildingFor, heightOf, toHex, toWorld } from '../art/kit'
import { fetchRules, postComment, versionPage, type Project } from '../ayon/api'
import { followVillage, type Change } from '../ayon/follow'
import type { Session } from '../ayon/session'
import { announce, clearFeed } from '../hud/feed'
import { offerFolders, offerReplay, pulseScore, showPlaque, showScore } from '../hud/hud'
import { stars, writeSign } from '../hud/sign'
import { closeLedger, dismissLedger, fillLedger, openLedger } from '../hud/ledger'
import { downriver, keyOf, type Land } from '../model/layout'
import { arrivalOf, fateOf, tallyOf, type Rules } from '../model/rules'
import { isLive, showDelays } from '../model/time'
import { activeFolders, countBy, inFolder, levelOf, narrowTo, publishCounts, whereabouts, type Publish, type Village } from '../model/village'
import { bustle, Chimneys, Harbour, ReviewTent, showArrival, showFate, Stock, Villagers, WATER_LEVEL, Workers, type Setting } from './life'
import type { Site } from './valley'
import type { Target, World } from './world'

/** The day so far is replayed in this many milliseconds when entering a village. */
const REPLAY_MS = 30_000
/** At most this many presents are walked to the church during the replay, however big the day. */
const MOST_REPLAYED = 120
/** The canoe takes a delivery this many hexagons down the river, or as far as the map goes. */
const CANOE_TRIP = 12
/** An artist who has not published for this long has left the village. */
const IDLE_AFTER_MS = 4 * 3_600_000
/** A chimney smokes for the publishes of the last hour; this many make the thickest smoke. */
const SMOKE_WINDOW_MS = 3_600_000
const THICKEST_SMOKE = 5
/** A review session is considered over when nobody has commented or changed a status for this long. */
const REVIEW_QUIET_MS = 10 * 60_000
/** Villagers, smoke and the review tent also change as time passes, without any event. */
const REFRESH_MS = 60_000
/** Before the project's rules are known, nothing counts as delivered or sent back. */
const NO_RULES: Rules = { ingestTaskTypes: [], deliveredStatuses: [], sentBackStatuses: [], farmMachines: '' }

/** What to tell about something that just happened to a version. */
function newsOf(kind: Change['kind'], publish: Publish, rules: Rules): string {
  if (kind === 'commented') return `A comment on ${publish.name}`
  const fate = fateOf(publish.status, rules)
  if (fate === 'delivered') return `${publish.name} was delivered`
  if (fate === 'sentBack') return `${publish.name} was sent back`
  return `${publish.name} is now ${publish.status}`
}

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
  /** How the project reads statuses and machines; nothing counts as delivered or sent back until it is known. */
  private rules = NO_RULES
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
  /** The open ledger, if any: whose it is (a building, an artist) and the presents it lists. */
  private ledger?: { building: string; holds: (publish: Publish) => boolean }
  /** What to undo when the player leaves. */
  private readonly undo: (() => void)[] = [() => offerFolders([]), closeLedger, clearFeed, () => showScore(), () => offerReplay()]
  /** The level each department had at the last look, to tell when one earns the next. */
  private readonly levels = new Map<string, number>()
  /** The name over each department's building. */
  private readonly signs = new Map<string, HTMLElement>()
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
    // Escape closes the open ledger, or takes the player back to the valley: once per press, and never over a comment being written.
    const onKey = (event: KeyboardEvent) => {
      const isWriting = event.target instanceof HTMLTextAreaElement && event.target.value !== ''
      if (event.key !== 'Escape' || event.repeat || isWriting) return
      if (this.ledger) dismissLedger()
      else this.wayBack().onClick()
    }
    window.addEventListener('keydown', onKey)
    this.undo.push(() => window.removeEventListener('keydown', onKey))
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
    // The score of the day; before the rules are known, only what was made.
    const { made, inReview, sentBack, delivered } = tallyOf(publishes, this.rules)
    showPlaque(`${project}${replay}`, this.wayBack())
    showScore([
      { name: 'made', count: made, about: 'Presents made today' },
      { name: 'in review', count: inReview, about: 'In a review session' },
      { name: 'sent back', count: sentBack, about: 'Sent back to their workshop' },
      { name: 'delivered', count: delivered, about: 'Delivered' },
    ])
    offerFolders(activeFolders(this.village, FOLDER_DEPTH), (folder) => {
      this.folder = folder
      // Levels are those of the folder in view: changing it is no reason to celebrate.
      this.levels.clear()
      this.updateHud()
      this.showLife()
    })
    if (this.ledger) {
      const presents = publishes.filter(this.ledger.holds).reverse()
      fillLedger(`${this.ledger.building} · ${presents.length} present${presents.length === 1 ? '' : 's'} today`, presents)
    }
  }

  /** What a click on the news of a version does: open a ledger on it alone, if it is one of the day's presents. */
  private showing({ id, name }: Publish): (() => void) | undefined {
    const isThere = () => narrowTo(this.village, this.folder).publishes.some((publish) => publish.id === id)
    // By the time of the click, it may be gone or out of the folder in view: then nothing opens.
    return isThere() ? () => isThere() && this.openLedger(name, (publish) => publish.id === id) : undefined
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
    // What the player can point at: each says how it stands now, and opens its ledger.
    const today = () => narrowTo(this.village, this.folder)
    const targets = new Map<string, () => Target>()
    /** Something at `hex` that holds some of the day's presents: `say` tells how many, a click lists them. */
    const offer = (hex: { q: number; r: number }, name: string, holds: (publish: Publish) => boolean, say: (count: number) => string) => {
      targets.set(keyOf(hex), () => ({ hint: say(today().publishes.filter(holds).length), at: toWorld(hex), onClick: () => this.openLedger(name, holds) }))
    }
    offer(place.church, 'Church', () => true, (count) => `Church · ${count} presents today`)
    offer(place.stock, 'Stock', () => true, (count) => `The day's presents · ${count}`)
    offer(place.tent, 'Review tent', (publish) => publish.inReview, (count) => `Review tent · ${count} in review`)
    offer(place.mill.spot, 'Mill', (publish) => arrivalOf(publish, this.rules) === 'harvest', (count) => `Mill · ${count} renders from the farm`)
    offer(place.dock.spot, 'Canoe', (publish) => fateOf(publish.status, this.rules) === 'delivered', (count) => `Canoe · ${count} delivered`)
    this.project.departments.forEach(({ taskType, color }, nth) => {
      const { spot } = place.departments.get(taskType)!
      const roof = toWorld(spot, heightOf(buildingFor(nth, color)))
      this.roofs.set(taskType, roof)
      this.signs.set(taskType, world.label(taskType, roof.clone().setY(roof.y + 0.4)))
      offer(spot, taskType, (publish) => publish.taskType === taskType, (made) => {
        const artists = [...whereabouts(today(), Date.now(), IDLE_AFTER_MS)].filter(([, where]) => where === taskType).map(([name]) => name)
        return [taskType, `level ${levelOf(made)}`, `${made} presents today`, ...(artists.length ? [artists.join(', ')] : [])].join(' · ')
      })
    })
    world.pick = (point) => targets.get(keyOf(toHex(point)))?.()

    // The campfire lights the plaza.
    world.add(new THREE.PointLight(0xff9a3c, 3, 5)).position.copy(toWorld(place.fire, 0.5))

    this.harbour = new Harbour(world, canoe, downriver(this.setting.land, place.dock.spot, CANOE_TRIP).filter((hex) => this.setting.land.tiles.has(keyOf(hex))).map((hex) => toWorld(hex, WATER_LEVEL)))
    // What the valley lent is given back as it was: the canoe at its mooring, the church at its own height.
    this.undo.push(() => this.harbour.moor(), () => this.setting.site.church.scale.setScalar(1))
    this.tent = new ReviewTent(world, place.tent)
    this.chimneys = new Chimneys(world)
    offerReplay(() => this.replayDay())
    this.workers = new Workers(world)
    this.stock = new Stock(world, place.stock)
    // A click on an artist's name lists what they made today.
    this.villagers = new Villagers(world, (taskType) => place.departments.get(taskType), (name) => this.openLedger(name, (publish) => publish.author === name))
    // The signs show at once, also on a day without a present yet.
    this.showLife()
  }

  /** See the day again from its start: the pile empties, and the presents of the day come in once more. */
  private replayDay() {
    if (this.replaying) return
    this.stocked.clear()
    this.stockUp()
    // The whole day, not only the folder looked at: what is outside it goes straight back to the pile.
    this.showArrivals(this.village.publishes, true)
    this.updateHud()
  }

  /** A present has come in: the pile shows those of the day, in the folder the view is narrowed to. */
  private stockUp(publish?: Publish, isSeen = false) {
    if (publish && isSeen) {
      // The reward of a present seen arriving as it is made: a +1 in its department's colour rises from the church, and the score jumps.
      this.world.float('+1', toWorld(this.setting.site.village.church, 3.6), this.setting.wrappingOf(publish.taskType))
      pulseScore()
    }
    if (publish) this.stocked.add(publish.id)
    const { publishes } = narrowTo(this.village, this.folder)
    const stocked = publishes.filter(({ id }) => this.stocked.has(id))
    this.stock?.show(stocked.map(({ taskType }) => this.setting.wrappingOf(taskType)), publishes.length)
  }

  /** Who stands where, which chimneys smoke, whether a review is on: all follow the events and the passing time. */
  private showLife() {
    const now = Date.now()
    const village = narrowTo(this.village, this.folder)
    // Everyone and every workshop wears the stars of the level its presents of the day have earned.
    const [byArtist, byDepartment] = [countBy(village, 'author'), countBy(village, 'taskType')]
    this.villagers.update(whereabouts(village, now, IDLE_AFTER_MS), (name) => `${name} ${stars(levelOf(byArtist.get(name) ?? 0))}`)
    for (const [taskType, sign] of this.signs) {
      const made = byDepartment.get(taskType) ?? 0
      const level = levelOf(made)
      // Bad news shows discreetly: how many of its presents were sent back.
      const sentBack = village.publishes.filter((publish) => publish.taskType === taskType && fateOf(publish.status, this.rules) === 'sentBack').length
      writeSign(sign, { name: taskType, color: this.setting.wrappingOf(taskType), made, sentBack })
      // A workshop that earns a level while the player watches celebrates it.
      const before = this.levels.get(taskType)
      if (before !== undefined && level > before && !this.replaying && !document.hidden) {
        bustle(this.world, this.roofs.get(taskType)!)
        announce(`${taskType} reached level ${level}`, () => this.openLedger(taskType, (publish) => publish.taskType === taskType))
      }
      this.levels.set(taskType, level)
    }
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
    for (const publish of fresh) if (isLive(publish.publishedAt, Date.now()) && inFolder(publish, this.folder)) announce(`${publish.author} published ${publish.name}`, this.showing(publish))

    for (const { kind, publish } of changes) {
      const isMoment = kind === 'statusChanged' || kind === 'commented'
      // A hidden tab shows nothing; a version that just arrived is already on its way in.
      if (!isMoment || document.hidden || !inFolder(publish, this.folder) || fresh.includes(publish)) continue
      if (publish.inReview) this.tent.lightUp(REVIEW_QUIET_MS)
      announce(newsOf(kind, publish, this.rules), this.showing(publish))
      if (kind === 'statusChanged') showFate(this.setting, fateOf(publish.status, this.rules), publish.taskType, this.harbour)
    }
    this.updateHud()
    this.showLife()
  }

  /** New publishes become presents: at once when live, in a quick replay when they are from earlier today. */
  private showArrivals(fresh: Publish[], isReplay = false) {
    const now = Date.now()
    const delays = showDelays(fresh.map((publish) => publish.publishedAt), now, REPLAY_MS)
    // After a big day, only one present in so many is walked to the church: the others go straight to the pile.
    // Seen again on request, even a present of this very minute is no news.
    const isOld = (publish: Publish) => isReplay || !isLive(publish.publishedAt, now)
    const oneIn = Math.ceil(fresh.filter(isOld).length / MOST_REPLAYED)
    fresh.forEach((publish, index) => {
      const isReplayed = isOld(publish)
      const isShown = !isReplayed || index % oneIn === 0
      if (isReplayed) this.replaying++
      this.world.after(delays[index], () => {
        // The plaque stops saying that the day is being replayed after its last present.
        if (isReplayed && --this.replaying === 0) this.updateHud()
        // A hidden tab only keeps count: presents would pile up and all leave at once on return.
        if (isShown && !document.hidden && inFolder(publish, this.folder)) {
          showArrival(this.setting, arrivalOf(publish, this.rules), publish, isReplayed, () => this.stockUp(publish, !isReplayed))
        } else {
          this.stockUp(publish)
        }
      })
    })
  }
}
