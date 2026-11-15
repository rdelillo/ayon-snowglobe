import * as THREE from 'three'
import { buildingFor, heightOf, toHex, toWorld } from '../art/kit'
import { fetchRules, fetchThumbnail, fetchWorkfiles, postComment, versionPage, type Project } from '../ayon/api'
import { followVillage, type Change } from '../ayon/follow'
import { clockIn, SPANS, type Span } from '../model/span'
import { openSessions, type Sitting, type Workfile } from '../model/sessions'
import type { Session } from '../ayon/session'
import { announce, clearFeed } from '../hud/feed'
import { moveTimeline, offerFolders, offerReplay, offerTimeline, pulseScore, showPlaque, showScore } from '../hud/hud'
import { versions, writePlate, writeSign } from '../hud/sign'
import { closeLedger, dismissLedger, fillLedger, openLedger } from '../hud/ledger'
import { hideRecap, showRecap } from '../hud/recap'
import { distance, downriver, keyOf, neighbours, type Land } from '../model/layout'
import { recall, remember } from '../memory'
import { momentsOf, type Moment } from '../model/moments'
import { arrivalOf, fateOf, tallyOf, type Rules } from '../model/rules'
import { busiestDay, busiestHour, twoDigits, courseOf, darkness, hourAt, hourOf, isLive, midnightsOf, replayedTime, replayLength, showDelays, type Course } from '../model/time'
import { activeFolders, CARTLOAD, cartloads, countByDepartment, inFolder, MOST_PUBLISHES, narrowTo, publishCounts, whereabouts, AT_REVIEW, IDLE_AFTER_MS, SMOKE_WINDOW_MS, type Publish, type Village } from '../model/village'
import { Harbour, WATER_LEVEL } from './harbour'
import { cartOff, showArrival, showFate, type Setting } from './life'
import { Growth } from './growth'
import { Projection } from './screen'
import { letBirdsFly, letDucksSwim, themeLands } from './lands'
import { countByLand, LANDS, quarterOf, type Quarter } from '../model/quarters'
import { fireworks, letFoxesRoam, watchSecret } from './eggs'
import { versionNote } from '../model/eggs'
import { Villagers } from './people'
import { Stock } from './pile'
import { christmasTree, Chimneys, Windows } from './trimmings'
import { play, setAmbience, type Ambience } from '../sound'
import { seasonOf } from '../model/season'
import type { Site } from './valley'
import type { Target, World } from './world'
import { GOLD } from '../art/figures'
import { isTyping } from '../hud/keys'

/** The day so far is replayed in at most this many milliseconds: when entering a village, or on request. */
const REPLAY_MS = 45_000
/** Left alone for this long, a village shows its day again by itself. */
const ALONE_MS = 5 * 60_000
/** At most this many versions are walked to the church during the replay, however big the day. */
const MOST_REPLAYED = 25
/** Live versions leave one at a time, at least this far apart: a batch of publishes is not a rush. */
const LIVE_GAP_MS = 1800
/** Live versions queued further ahead than this go straight to the pile: the pile is never minutes behind. */
const LIVE_BACKLOG_MS = 30_000
/** When the replay ends, what became of the day's versions is shown one thing after the other, this far apart. */
const VERDICT_MS = 600
/** The canoe that takes the whole day's deliveries away rises its count in this colour. */
/** Two presses of Escape closer than this are one gesture. */
const SAME_GESTURE_MS = 700
/** The canoe takes a delivery this many hexagons down the river, or as far as the map goes. */
const CANOE_TRIP = 12
/** A chimney smokes for the publishes of the last hour; this many make the thickest smoke. */
const THICKEST_SMOKE = 5
/** A review session is considered over when nobody has commented or changed a status for this long. */
const REVIEW_QUIET_MS = 10 * 60_000
/** Villagers, smoke and the review tent also change as time passes, without any event. */
const REFRESH_MS = 60_000
/** The workfiles saved lately are read again this often, while the village is open: one small request. */
const SESSIONS_MS = 60_000
/** The ledger is this wide, with its margin, on the right: what it lists is brought to the middle of the rest of the screen. */
const LEDGER_PX = 452
const ledgerShare = () => Math.min(0.6, LEDGER_PX / Math.max(1, innerWidth))
/** Before the project's rules are known, nothing counts as delivered or sent back. */
const NO_RULES: Rules = { ingestTaskTypes: [], deliveredStatuses: [], sentBackStatuses: [], farmMachines: '', endOfDay: 24 }

/** The end of the minute a moment lies in: what a clock showing that minute has seen. */
const minuteEndOf = (time: number) => (Math.floor(time / 60_000) + 1) * 60_000

/** A workshop pointed at names this many of the artists before it, then says how many more: a long list would hide the rest. */
const MOST_NAMED = 3
/** In the showcase, the eye stays this long on each land, and on the whole village. */
const SHOWCASE_STEP_MS = 12_000
/** An arrow key moves a replay by this share of it. */
const ARROW_STEP = 0.05
/** A version of a replay that is due this far behind the clock, as after a jump or a hidden tab, goes straight to the pile. */
const OVERDUE_MS = 2000

/** A version of a replay: when it leaves, in milliseconds into the replay, and whether it is walked or goes straight to the pile. */
interface Replayed {
  publish: Publish
  delay: number
  isShown: boolean
}

/**
 * A day replayed: its course, from `began` back to its first version; how long the replay lasts; up to when its moments were told;
 * its versions in the order they leave, `next` the first still to. The replay is `paused` there while the player holds its bar,
 * else it is as far along as the time since `from`, times its `speed`.
 */
interface Timelapse {
  course: Course
  began: number
  lasts: number
  told: number
  queue: Replayed[]
  next: number
  from: number
  paused?: number
  /** How many times faster than its own pace the replay runs: the player can speed it up. */
  speed: number
  /** How far along the replay was at the last picture: a long leap since means the tab was hidden. */
  at: number
}

/** What each land sounds like, heard within this many units of where the camera looks. */
const AMBIENCES: Record<Quarter, Ambience> = { assets: 'fire', shots: 'hum', others: 'murmur' }
const HEARD_WITHIN = 9

/** Said once per visit of the page, in the first village entered: that everything tells more when pointed at. */
let isHintTold = false

/** What to tell about something that just happened to a version. */
function newsOf(kind: Change['kind'], publish: Publish, rules: Rules): string {
  if (kind === 'commented') return `A comment on ${publish.name}`
  const fate = fateOf(publish.status, rules)
  if (fate === 'delivered') return `${publish.name} was delivered`
  if (fate === 'sentBack') return `${publish.name} was sent back`
  return `${publish.name} is now ${publish.status}`
}

/** The wrapping of a version that came from no department. */
const PLAIN = '#e9e2d0'
/** The folder choice lists folders down to this depth: /sequence/shot. */
const FOLDER_DEPTH = 2

/**
 * The life of one village, while the player is in it: its versions, its smoke, its people.
 * The village itself is part of the valley, and is already there.
 */
export class VillageLife {
  private readonly village: Village
  private readonly setting: Setting
  /** How the project reads statuses and machines; nothing counts as delivered or sent back until it is known. */
  private rules = NO_RULES
  private chimneys!: Chimneys
  private windows!: Windows
  /** Whether the card of the day was shown at the end of the working day: once. */
  private isEveningTold = false
  /** The hour the village was opened at: opened after the working day, it waits for no evening. */
  private readonly openedAt = new Date().getHours()
  /** Whether a workshop that grows from now on is news: not those already grown on arriving or on narrowing the view. */
  private isGrowthTold = false
  /** What the pointer was last over, worked out once per hexagon; forgotten whenever the day changes. */
  private pointed?: { key: string; target: Target | undefined }
  /** When the next live version may leave its workshop. */
  private nextLive = 0
  private stock?: Stock
  /** The versions of the day that have reached the church. */
  private readonly stocked = new Set<string>()
  private villagers!: Villagers
  /** The plate of the review, shown only while reviewers are at work. */
  private reviewPlate!: HTMLElement
  /** The review is live until then: someone just acted on a version in review. */
  private reviewLiveUntil = 0
  /** The open-air review, the version on its screen, and the thumbnails AYON answered (null: it has none). */
  private projection!: Projection
  private onScreen?: string
  private readonly thumbnails = new Map<string, ImageBitmap | null>()
  /** The thumbnails asked for, each asked once: answered by the image, or none. */
  private readonly thumbnailAsks = new Map<string, Promise<ImageBitmap | null>>()
  /** Whether AYON told only the latest part of the span, as it tells at most so many at once: then every count is at least so many. */
  private isCut = false
  /** Whether AYON has told the day: until then, nothing is counted. */
  private isTold = false
  private harbour!: Harbour
  /** The top of each department's building, where its smoke rises from. */
  private readonly roofs = new Map<string, THREE.Vector3>()
  /** The folder the view is narrowed to; empty for the whole project. */
  private folder = ''
  /** Versions of earlier in the day that have not come in yet: waiting for their turn, or on their way. */
  private replaying = 0
  /**
   * The day being replayed as a timelapse: the course of its versions up to when the replay began,
   * the moment of the day up to which its moments were told, and the versions leaving as its clock runs.
   */
  private timelapse?: Timelapse
  /** Raised each time the player moves a replay along its bar: versions still on their way from before count for nothing. */
  private round = 0
  /**
   * Whether what became of the day's versions is told: sent back, in review, delivered.
   * Not during a replay, nor before its verdict has played: a number told early would spoil it.
   */
  private areFatesTold = true
  /** When the player last did something, or a version was last published live. */
  private lastStirAt = Date.now()
  /**
   * What counts on the signs, the plaque and the hints: what was published before this moment.
   * Everything, except while the day is replayed: then, the end of the minute its clock has reached, read once per picture.
   */
  private upTo = Infinity
  /** The hour the plaque shows, while the clock of a timelapse runs. */
  private shownClock = ''
  /** Whether what became of the day's versions is still to be shown, once the replay ends. */
  private isVerdictDue = false
  /** The open ledger, if any: its title (a building, a land, a counter, a line of the day's card, a version) and the versions it lists. */
  private ledger?: { title: string; holds: (publish: Publish) => boolean }
  /** What to undo when the player leaves. */
  private readonly undo: (() => void)[] = [() => offerFolders([]), closeLedger, hideRecap, clearFeed, () => showScore(), () => offerReplay(), () => offerTimeline()]
  /** The name over each department's building. */
  private readonly signs = new Map<string, HTMLElement>()
  /** The count each land's name shows in the info view. */
  private readonly landCounts = new Map<Quarter, HTMLElement>()
  /** The workfiles of the project saved last: who works where. */
  private workfiles: Workfile[] = []
  /** Where each sign floats: over its building, which grows. */
  private readonly signSpots = new Map<string, THREE.Vector3>()
  private growth!: Growth
  private hasLeft = false

  /** `onLeave` takes the player back to the valley. */
  constructor(
    private readonly world: World,
    private readonly session: Session,
    private readonly project: Project,
    land: Land,
    site: Site,
    private readonly onLeave: () => void,
    /** The stretch of time shown: today as it goes, or the last day or week seen again; `onSpan` shows another. */
    private readonly span: Span = 'live',
    private readonly onSpan: (span: Span) => void = () => {},
  ) {
    this.village = { project: project.name, since: SPANS[span].startAt(Date.now()), publishes: [] }
    const colors = new Map(project.departments.map(({ taskType, color }) => [taskType, color]))
    this.setting = { world, land, site, roofs: this.roofs, wrappingOf: (taskType) => colors.get(taskType ?? '') ?? PLAIN }
    this.updateHud()
    // Escape closes the open ledger, or takes the player back to the valley: once per press, and never over a comment being written.
    let ledgerClosedAt = 0
    const onKey = (event: KeyboardEvent) => {
      const isWriting = isTyping(event) && (event.target as HTMLInputElement).value !== ''
      if (event.key !== 'Escape' || event.repeat || isWriting) return
      // A second press right after the one that closed a ledger is the same gesture: it does not leave the village.
      if (this.ledger) {
        dismissLedger()
        ledgerClosedAt = Date.now()
      } else if (Date.now() - ledgerClosedAt > SAME_GESTURE_MS) this.wayBack().onClick()
    }
    window.addEventListener('keydown', onKey)
    this.undo.push(() => window.removeEventListener('keydown', onKey))
    // Closing the page is leaving too.
    const onPageHide = () => this.rememberSeen()
    window.addEventListener('pagehide', onPageHide)
    this.undo.push(() => window.removeEventListener('pagehide', onPageHide))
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
      // Who works where, in which application: the workfiles saved lately, read again every minute.
      // Only for today, and never for a tab nobody looks at: a session is news of the moment.
      const watch = () => {
        if (this.span !== 'live' || document.hidden) return
        fetchWorkfiles(session, village.project)
          .then((workfiles) => {
            if (this.hasLeft) return
            this.workfiles = workfiles
            this.showSigns()
          })
          .catch(() => {})
      }
      watch()
      const watching = setInterval(watch, SESSIONS_MS)
      this.undo.push(() => clearInterval(watching))
      // A hidden tab draws no pictures: its replay's clock still runs, once a second, and ends out of sight.
      const unseen = setInterval(() => document.hidden && this.followClock(), 1000)
      this.undo.push(() => clearInterval(unseen))
      const refresh = setInterval(() => {
        // At the end of the working day, the card of the day comes by itself, once: as a game sums up its period.
        const hour = new Date().getHours()
        const { endOfDay } = this.rules
        if (this.span === 'live' && hour >= endOfDay && this.openedAt < endOfDay && !this.isEveningTold && this.isTold && !this.timelapse && !this.replaying && this.areFatesTold && !document.hidden) {
          this.isEveningTold = true
          this.showDayCard()
        }
        this.updateHud()
        this.showLife()
        this.replayIfAlone()
      }, REFRESH_MS)
      this.undo.push(() => clearInterval(refresh))
      // Anything the player does counts as company.
      const stir = () => (this.lastStirAt = Date.now())
      for (const doing of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(doing, stir)
      this.undo.push(() => ['pointerdown', 'keydown', 'wheel'].forEach((doing) => window.removeEventListener(doing, stir)))
    } catch (error) {
      if (!this.hasLeft) showPlaque(`${village.project} could not load: ${(error as Error).message}`, this.wayBack())
    }
  }

  /** The valley will say how the village stood when the player last saw it: once AYON has told the day. */
  private rememberSeen() {
    const { project, since, publishes } = this.village
    // Not a day that is over, as in a tab left open past midnight; nor one whose replay the player did not see through.
    const isToday = since === new Date().setHours(0, 0, 0, 0)
    if (!this.isTold || this.hasLeft || !isToday || this.replaying) return
    remember(project, { at: Date.now(), made: publishes.length, upTo: publishes.at(-1)?.publishedAt ?? 0 })
  }

  private wayBack() {
    return { label: 'Valley', onClick: () => this.leave(this.onLeave) }
  }

  /** Start the showcase, as the D key does: for a tour of the valley's villages. Asked before the village is awake, it starts once it is. */
  showcase = () => {
    this.isShowcaseDue = true
  }
  private isShowcaseDue = false

  /** Go back to the valley, as the plaque's button does. */
  goBack() {
    if (!this.hasLeft) this.wayBack().onClick()
  }

  /** Leave the village as it is, then do what comes next: back to the valley, or the village over another span. */
  private leave(then: () => void) {
    this.rememberSeen()
    this.hasLeft = true
    for (const undo of this.undo) undo()
    then()
  }

  /** A span picked in the replay menu: the one shown is seen again from its start, another is shown instead. */
  private pickSpan(span: Span) {
    if (span !== this.span) return this.leave(() => this.onSpan(span))
    if (this.village.publishes.length > 1) return this.replayDay()
    announce(`Not enough versions ${this.words} to replay.`)
  }

  /** The span shown, in words: 'today', 'in the last 7 days'. */
  private get words(): string {
    return SPANS[this.span].words
  }

  /** What the plaque adds to the village's name over a span other than today. */
  private get spanTag(): string {
    return this.span === 'live' ? '' : ` · ${SPANS[this.span].label.toLowerCase()}`
  }

  /** The day of the village, narrowed to the folder in view. */
  private get inView(): Village {
    return narrowTo(this.village, this.folder)
  }

  /** The plaque and the open ledger say what the village holds today. */
  private updateHud() {
    // A village that was left shows nothing any more.
    if (this.hasLeft) return
    const { project, publishes } = this.inView
    if (this.timelapse) {
      this.shownClock = ''
      this.showClock()
    } else {
      // The score of the day; before the rules are known, only what was published.
      const { made } = tallyOf(publishes, this.rules)
      showPlaque(`${this.named(project)}${this.spanTag}`, this.wayBack())
      const published = { name: 'published', count: `${made}${this.isCut ? '+' : ''}`, about: `Versions published ${this.words}`, onClick: () => this.openLedger('Published', () => true) }
      // A single count on the plaque: what became of the versions is told by the review, the canoe, and when pointed at.
      showScore(!this.isTold ? [] : [published])
    }
    // Once the village is awake, the day can be seen again: one replay at a time (a day of one version is refused when picked).
    if (this.stock) offerReplay((span) => this.pickSpan(span), this.span, this.replaying > 0)
    offerFolders(activeFolders(this.village, FOLDER_DEPTH), (folder) => {
      this.folder = folder
      this.isGrowthTold = false
      // The review of another folder is not known to be live.
      this.reviewLiveUntil = 0
      this.updateHud()
      this.showLife()
    })
    if (this.ledger) {
      const listed = publishes.filter(this.ledger.holds).reverse()
      const { title } = this.ledger
      // What became of the versions sorts them, once it is told: not during a replay, which would spoil its end.
      const sorts = !this.areFatesTold
        ? []
        : [
            { label: 'In review', holds: (publish: Publish) => publish.inReview },
            { label: 'Sent back', holds: (publish: Publish) => fateOf(publish.status, this.rules) === 'sentBack' },
            { label: 'Delivered', holds: (publish: Publish) => fateOf(publish.status, this.rules) === 'delivered' },
          ]
      fillLedger(`${title} · ${this.counted(listed.length)} ${this.words}${this.where()}`, listed, sorts)
    }
  }

  /** A name, with the folder the view is narrowed to: so that no narrowed number passes for the whole day's. */
  private named(name: string): string {
    return this.folder ? `${name} · ${this.folder}` : name
  }

  /** ' in /sq01' when the view is narrowed to a folder: what follows a count that is not the whole day's. */
  private where(): string {
    return this.folder ? ` in ${this.folder}` : ''
  }

  /**
   * The thumbnail of a version, asked of AYON once per visit and kept, for the review's screen and the ledger alike;
   * none if AYON has none. An ask that fails is forgotten: the next one asks again.
   */
  private thumbnailOf(id: string): Promise<ImageBitmap | null> {
    // The ask itself is kept: whoever asks second waits for the same answer, the ledger or the screen.
    let ask = this.thumbnailAsks.get(id)
    if (!ask) {
      ask = fetchThumbnail(this.session, this.village.project, id)
        .then((image) => {
          if (this.hasLeft) {
            image?.close()
            return null
          }
          this.thumbnails.set(id, image)
          // The screen shows it as soon as it comes.
          if (image) this.showSigns()
          return image
        })
        .catch(() => {
          this.thumbnailAsks.delete(id)
          return null
        })
      this.thumbnailAsks.set(id, ask)
    }
    return ask
  }

  /** The version the review's screen shows: the one the reviewers last acted on, else the latest in review. */
  private onTheScreen(): Publish | undefined {
    const reviewed = this.inView.publishes.filter((publish) => publish.inReview)
    return reviewed.find(({ id }) => id === this.onScreen) ?? reviewed.at(-1)
  }

  /**
   * A count of versions, as AYON calls them: '12 versions'. Past what AYON tells at once, the day holds more
   * than it says: then every count is at least so many, '12+ versions'.
   */
  private counted(count: number): string {
    // At least one is still 'versions': '1+ versions'.
    return this.isCut ? `${count}+ versions` : versions(count)
  }

  /** What pointing at the news of a version does: light up its workshop's buildings, as from a ledger. */
  private lights({ taskType }: Publish): (isOn: boolean) => void {
    return (isOn) => this.world.outline(isOn && taskType ? this.growth.shapesOf(taskType) : [])
  }

  /** What a click on the news of a version does: open a ledger on it alone, if it is one of the day's versions. */
  private showing({ id, name }: Publish): (() => void) | undefined {
    const isThere = () => this.inView.publishes.some((publish) => publish.id === id)
    // By the time of the click, it may be gone or out of the folder in view: then nothing opens.
    return isThere() ? () => isThere() && this.openLedger(name, (publish) => publish.id === id) : undefined
  }

  /** Open a ledger under a title: those of the day's versions it holds, latest first. */
  private openLedger(title: string, holds: (publish: Publish) => boolean) {
    const { session, village } = this
    this.ledger = { title, holds }
    openLedger({
      pageOf: (publish) => versionPage(village.project, publish.id),
      comment: (publish, text) => postComment(session, village.project, publish.id, text),
      onClose: () => (this.ledger = undefined),
      colorOf: (publish) => this.setting.wrappingOf(publish.taskType),
      thumbnailOf: (publish) => this.thumbnailOf(publish.id),
      statusColorOf: (status) => this.project.statusColors.get(status),
      // A version pointed at in the list lights up its workshop's buildings.
      onPoint: (publish) => this.world.outline(publish?.taskType ? this.growth.shapesOf(publish.taskType) : []),
    })
    this.updateHud()
  }

  /** Name the buildings, let them be clicked, and bring in what moves. */
  private wake() {
    const { world } = this
    const { village: place, canoe } = this.setting.site

    // What the player can point at: each says how it stands now, and opens its ledger.
    // While the day is replayed, what can be pointed at counts like its sign: what was published by the hour replayed.
    const today = () => {
      const village = this.inView
      return { ...village, publishes: village.publishes.filter((publish) => publish.publishedAt < this.upTo) }
    }
    const targets = new Map<string, () => Target | undefined>()
    /**
     * Something at `hex` that holds some of the day's versions: `say` tells how many, a click lists them.
     * `isThere` tells whether it stands there now: a lot answers only once its workshop has spread onto it.
     */
    const offer = (hex: { q: number; r: number }, name: string, holds: (publish: Publish) => boolean, say: (count: number) => string, isThere = () => true, onPick = () => {}, more = (): Pick<Target, 'shapes' | 'links'> => ({})) => {
      targets.set(keyOf(hex), () => {
        if (!isThere()) return undefined
        const count = today().publishes.filter(holds).length
        // Nothing to list is not offered as a list.
        return count ? { hint: `${say(count)} · click to list`, at: toWorld(hex), onClick: () => (this.openLedger(name, holds), onPick()), ...more() } : { hint: say(count), at: toWorld(hex), ...more() }
      })
    }
    offer(place.church, 'Church', () => true, (count) => `Church · all ${this.words}${this.where()}: ${this.counted(count)}`)
    offer(place.stock, 'Pile', () => true, (count) => {
      const { full, loose, toNext } = cartloads(count)
      const filled = full ? `: ${full} cartload${full === 1 ? '' : 's'} + ${loose}` : ''
      // Which lands they came from, the busiest first: the pile's colours, told.
      // Past what AYON tells, the counts are at least so many, and the cartloads are not known.
      const { isCut } = this
      const lands = countByLand(today().publishes.map(({ taskType }) => taskType)).map(([land, made]) => `${LANDS[land].name} ${made}${isCut ? '+' : ''}`)
      if (isCut) return [`Pile · ${this.counted(count)} ${this.words}`, ...lands].join(' · ')
      return [`Pile · ${this.counted(count)} ${this.words}${filled}, ${toNext} more to cartload ${full + 1}`, ...lands].join(' · ')
    })
    offer(place.warehouse, 'Warehouse', () => true, (count) => {
      const { full } = cartloads(count)
      return `Warehouse · ${full}${this.isCut ? '+' : ''} cartload${full === 1 ? '' : 's'} put away ${this.words} (${this.counted(full * CARTLOAD)})`
    })
    offer(place.tent, 'Review', (publish) => publish.inReview, (count) => {
      // What its screen shows, once what became of the versions is told: not during a replay, which would spoil its end.
      const shown = this.areFatesTold ? this.onTheScreen() : undefined
      return `Open-air review · ${this.counted(count)} in a review session${shown ? ` · on screen: ${shown.name}, ${shown.status}` : ''}`
    })
    offer(place.pad.spot, 'Landing pad', (publish) => arrivalOf(publish, this.rules) === 'parachute' || !this.setting.site.village.departments.has(publish.taskType ?? ''), (count) => `Landing pad · ${this.counted(count)} dropped ${this.words}`)
    // A render with no workshop of its own comes down on the pad, as any version without one: the farm does not count it.
    offer(place.mill.spot, 'Farm', (publish) => arrivalOf(publish, this.rules) === 'harvest' && this.setting.site.village.departments.has(publish.taskType ?? ''), (count) => `Farm · ${this.counted(count)} rendered ${this.words}`)
    offer(place.dock.spot, 'Canoe', (publish) => fateOf(publish.status, this.rules) === 'delivered', (count) => `Canoe · ${count}${this.isCut ? '+' : ''} of the versions published ${this.words} delivered`)
    this.projection = new Projection(world, place.tent, place.church)
    this.undo.push(
      () => this.projection.dispose(),
      () => this.thumbnails.forEach((image) => image?.close()),
    )
    // The review's plate stands low, before its stage, under the screen rather than over it.
    this.reviewPlate = world.label('', toWorld(place.tent, 0.3).lerp(toWorld(place.church, 0.3), 0.25))
    this.project.departments.forEach(({ taskType }, nth) => {
      const { spot } = place.departments.get(taskType)!
      const roof = toWorld(spot, heightOf(buildingFor(this.project.departments.map((each) => each.taskType), nth)))
      this.roofs.set(taskType, roof)
      const above = roof.clone().setY(roof.y + 0.4)
      this.signs.set(taskType, world.label(taskType, above))
      this.signSpots.set(taskType, above)
      const holds = (publish: Publish) => publish.taskType === taskType
      const say = (made: number) => {
        const artists = [...whereabouts(today(), Date.now(), IDLE_AFTER_MS)].filter(([, where]) => where === taskType).map(([name]) => name)
        // Who works there now, counted by application: a long list of names would hide the rest.
        const sittings = this.timelapse ? [] : (openSessions(this.workfiles, Date.now()).get(taskType) ?? [])
        const byApp = new Map<string, number>()
        for (const { app } of sittings) byApp.set(app, (byApp.get(app) ?? 0) + 1)
        const working = [...byApp].map(([app, count]) => `${count} in ${app}`)
        const sentBack = this.areFatesTold ? today().publishes.filter((publish) => publish.taskType === taskType && fateOf(publish.status, this.rules) === 'sentBack').length : 0
        // Its latest version, by the hour replayed during a replay: what it is on now.
        const latest = today().publishes.filter(holds).at(-1)
        return [`${taskType} workshop`, `${this.counted(made)} ${this.words}`, ...(latest ? [`latest: ${latest.name} at ${hourAt(latest.publishedAt)}`] : []), ...(sentBack ? [`${sentBack} sent back`] : []), ...(artists.length ? [`here now: ${artists.slice(0, MOST_NAMED).join(', ')}${artists.length > MOST_NAMED ? ` and ${artists.length - MOST_NAMED} more` : ''}`] : []), ...(working.length ? [`working: ${working.join(', ')}`] : [])].join(' · ')
      }
      // A click on a workshop also takes the eye a little closer to it, beside its ledger.
      const closer = () => this.world.lookCloser(this.growth.middleOf(taskType), undefined, ledgerShare())
      // Pointed at, all the buildings of the workshop light up, wherever on its parcel the pointer is,
      // and moving lines come to it from the workshops whose work it used today: its place in the chain.
      const shapes = () => {
        const suppliers = new Set(today().publishes.filter(holds).flatMap((publish) => publish.inputs))
        const links = [...suppliers].filter((input) => input !== taskType && this.roofs.has(input)).map((input) => ({ from: this.roofs.get(input)!, to: this.roofs.get(taskType)! }))
        return { shapes: this.growth.shapesOf(taskType), links }
      }
      offer(spot, taskType, holds, say, undefined, closer, shapes)
      // Its sign answers a click as its buildings do: its ledger, and the eye a little closer.
      const sign = this.signs.get(taskType)!
      this.world.clickable(sign, () => {
        this.openLedger(taskType, holds)
        closer()
      })
      // Pointed at, or come to by the keyboard, it lights up its buildings, as they do themselves.
      // The light goes once neither the pointer nor the keyboard is on it.
      sign.onpointerenter = sign.onfocus = () => this.world.outline(this.growth.shapesOf(taskType))
      sign.onpointerleave = () => document.activeElement !== sign && this.world.outline([])
      sign.onblur = () => !sign.matches(':hover') && this.world.outline([])
      // The lots it spread onto answer as its own does.
      place.yards.get(taskType)?.forEach((hex, lot) => offer(hex, taskType, holds, say, () => this.growth.spread(taskType) > lot, closer, shapes))
    })
    // What the pointer is over is worked out again only when it moves onto another hexagon, or the day changes.
    world.pick = (point) => {
      const key = keyOf(toHex(point))
      if (this.pointed?.key !== key) this.pointed = { key, target: targets.get(key)?.() }
      return this.pointed.target
    }

    // Each land shows its theme; birds wheel over the village and ducks swim the canals.
    // A land's sign lists what the land made, and takes the eye a little closer to it.
    const lands = themeLands(world, this.roofs, this.setting.land, place.church)
    for (const [land, { sign }] of lands) this.landCounts.set(land, sign.appendChild(Object.assign(document.createElement('small'), { className: 'count' })))
    // With the sound on, each land is heard as the camera comes to it: the forges, the studio, the market. Twice a second.
    let heardAt = 0
    world.onFrame((seconds) => {
      if (seconds - heardAt < 0.5) return
      heardAt = seconds
      const levels: Partial<Record<Ambience, number>> = {}
      for (const [land, { middle }] of lands) levels[AMBIENCES[land]] = Math.max(0, 1 - world.lookedAt.distanceTo(middle) / HEARD_WITHIN)
      setAmbience(levels)
    })
    this.undo.push(() => setAmbience({}))
    for (const [land, { sign, middle, gate }] of lands) {
      // The gate over the street answers as the name on it does.
      if (gate && !targets.has(keyOf(gate))) targets.set(keyOf(gate), () => ({ hint: `${LANDS[land].name} · click to list`, at: toWorld(gate), onClick: () => sign.click() }))
      world.clickable(sign, () => {
        this.openLedger(LANDS[land].name, (publish) => !!publish.taskType && quarterOf(publish.taskType) === land)
        world.lookCloser(middle, undefined, ledgerShare())
      })
    }
    // The keyboard, as in any game on a computer (Escape is handled above): 1, 2 and 3 go to the lands,
    // R replays, the space bar shows the whole village again, the arrows move a replay back or forth, D starts the showcase.
    // Not while something is being typed or chosen.
    const LAND_KEYS: Record<string, Quarter> = { '1': 'assets', '2': 'shots', '3': 'others' }
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event)) return
      // On a button, the space bar and the arrows are the button's: pressing it, moving through a menu.
      if (event.target instanceof HTMLButtonElement && (event.key === ' ' || event.key.startsWith('Arrow'))) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const key = event.key.toLowerCase()
      // Any key but D hands the village back from the showcase.
      if (key !== 'd' && showing) stopShowcase()
      if (LAND_KEYS[key]) lands.get(LAND_KEYS[key])?.sign.click()
      else if (key === 'r' && this.replaying === 0 && this.stock) this.pickSpan(this.span)
      else if ((key === 'arrowleft' || key === 'arrowright') && this.timelapse) {
        const { at, lasts } = this.timelapse
        this.seek(Math.min(1, Math.max(0, at / lasts + (key === 'arrowleft' ? -ARROW_STEP : ARROW_STEP))), false)
      } else if (key === ' ') {
        event.preventDefault()
        if (this.ledger) dismissLedger()
        world.travelTo(this.setting.site.stage.centre, this.setting.site.stage.width, this.setting.site.width)
      } else if (key === 'd' && !event.repeat) showcase()
    }
    addEventListener('keydown', onKey)
    this.undo.push(() => removeEventListener('keydown', onKey))
    // D: the showcase, for a screen in the studio's hall. The eye goes from land to land, then the whole village replays
    // its day, and again, until anything is touched.
    let showing = 0
    const banner = Object.assign(document.createElement('div'), { id: 'banner' })
    const stopShowcase = () => {
      if (!showing) return
      clearInterval(showing)
      showing = 0
      document.body.classList.remove('showcase')
      banner.remove()
      removeEventListener('pointerdown', stopShowcase)
      if (!this.hasLeft) announce('Showcase stopped.')
    }
    const showcase = (this.showcase = () => {
      if (showing) return stopShowcase()
      const middles = [...lands.values()].map(({ middle }) => middle)
      let step = 0
      const next = () => {
        banner.textContent = `${this.project.name} · ${hourAt(Date.now())}`
        // Not for a tab nobody looks at; and the whole village stays in view while its day is replayed.
        if (document.hidden || this.replaying) return
        if (this.ledger) dismissLedger()
        // Each land in turn, then the whole village, which replays its day if it is not already.
        if (step % (middles.length + 1) < middles.length) world.lookCloser(middles[step % (middles.length + 1)], 0.6)
        else {
          world.travelTo(this.setting.site.stage.centre, this.setting.site.stage.width, this.setting.site.width)
          if (!this.replaying && this.village.publishes.length > 1) this.replayDay()
        }
        step++
      }
      next()
      showing = window.setInterval(next, SHOWCASE_STEP_MS)
      // A screen in a hall needs no plaque nor tools: they fade away until the showcase stops.
      document.body.classList.add('showcase')
      // Without the plaque, a banner says which village this is, and the time, as a hall's screen should.
      document.body.append(banner)
      addEventListener('pointerdown', stopShowcase)
      announce('Showcase: the lands in turn, then the day replayed. Press D or touch anything to stop.')
    })
    this.undo.push(stopShowcase)
    if (this.isShowcaseDue) showcase()
    letBirdsFly(world, toWorld(place.church), place.reach * 2)
    letDucksSwim(world, place.canals)
    // The campfire lights the plaza.
    world.add(new THREE.PointLight(0xff9a3c, 3, 5)).position.copy(toWorld(place.fire, 0.5))

    this.harbour = new Harbour(world, canoe, downriver(this.setting.land, place.dock.spot, CANOE_TRIP).filter((hex) => this.setting.land.tiles.has(keyOf(hex))).map((hex) => toWorld(hex, WATER_LEVEL)))
    // What the valley lent is given back as it was: the canoe at its mooring, the church at its own height, the light of the real hour.
    this.undo.push(() => this.harbour.moor(), () => this.setting.site.church.scale.setScalar(1), () => this.releaseLight())
    world.onFrame(() => this.followClock())
    this.chimneys = new Chimneys(world)
    this.windows = new Windows(world)
    // In December, a lit Christmas tree stands on the free side of the plaza, on the way to the review.
    if (seasonOf(new Date()) === 'christmas') {
      const forecourt = neighbours(place.church).find((hex) => distance(hex, place.tent) === 1) ?? place.church
      christmasTree(world, toWorld(forecourt).lerp(toWorld(place.church), 0.3))
    }
    // A full pile is carted off into the warehouse.
    this.stock = new Stock(world, place.stock, () => cartOff(this.setting))
    // A workshop's sign, sparks and zipline follow the top of its building as it grows.
    this.growth = new Growth(world, this.setting.site.workshops, (taskType, top) => {
      this.roofs.get(taskType)?.copy(top)
      this.signSpots.get(taskType)?.copy(top).setY(top.y + 0.4)
    })
    this.undo.push(() => this.growth.undo())
    // The secrets: fireworks for who types the code, and now and then a fox in the streets.
    this.undo.push(
      watchSecret(() => {
        fireworks(world, toWorld(place.church))
        announce('You found a secret: fireworks over the church!')
      }),
      letFoxesRoam(world, this.setting.land, place),
    )
    // Who is in review stands between the plaza and the screen, facing it.
    const atReview = { spot: neighbours(place.tent).sort((one, other) => distance(one, place.church) - distance(other, place.church))[0], gate: place.tent }
    this.villagers = new Villagers(world, (taskType) => (taskType === AT_REVIEW ? atReview : place.departments.get(taskType)))
    // The signs show at once, also on a day without a version yet.
    this.showLife()
    this.updateHud()
    if (!isHintTold) announce('Point at anything to learn more; point at the plaque for the keys.')
    isHintTold = true
  }

  /** A village nobody touched for a while, where nothing is being published, shows its day again: something to watch on a screen left open. */
  private replayIfAlone() {
    const isAlone = Date.now() - this.lastStirAt > ALONE_MS
    if (!isAlone || this.replaying || this.ledger || document.hidden || this.village.publishes.length < 2) return
    this.lastStirAt = Date.now()
    this.replayDay()
  }

  /** See the day again from its start: the pile empties, and the versions of the day come in once more. */
  private replayDay() {
    if (this.replaying) return
    // The day was seen through once: leaving in the middle of seeing it again must not forget that.
    this.rememberSeen()
    clearFeed()
    this.stocked.clear()
    this.stockUp()
    // The whole day, not only the folder looked at: what is outside it goes straight back to the pile.
    this.showArrivals(this.village.publishes, 'again')
    this.updateHud()
  }

  /** A version has come in: the pile shows those of the day, in the folder the view is narrowed to. */
  private stockUp(publish?: Publish, isSeen = false) {
    if (publish && isSeen) {
      // The reward of a version seen arriving as it is made: a +1 in its department's colour rises from the pile, and the score jumps.
      this.world.float('+1', toWorld(this.setting.site.village.stock, 2.4), this.setting.wrappingOf(publish.taskType))
      pulseScore()
    }
    if (publish) this.stocked.add(publish.id)
    const { publishes } = this.inView
    const stocked = publishes.filter(({ id }) => this.stocked.has(id))
    this.stock?.show(stocked.map(({ taskType }) => this.setting.wrappingOf(taskType)))
    // The version seen arriving that fills the pile is told: the cartload is full. Not while the day is replayed,
    // when the pile is behind the day; nor for a version of another folder than the one in view.
    const { full, loose } = cartloads(stocked.length)
    if (isSeen && publish && !this.replaying && !this.isCut && inFolder(publish, this.folder) && full && !loose) {
      announce(`Cartload ${full} is full: ${this.counted(stocked.length)} ${this.words}`, () => this.openLedger('Church', () => true))
    }
  }

  /**
   * Every workshop says how many versions of the day are its own, and how many were sent back.
   * The tent, the mill and the canoe wear their counts: once AYON has told the day.
   * While the day is replayed, the workshops and the mill count what was published by the hour replayed, and nothing
   * says yet what became of the versions, sent back, in review or delivered: that has no hour, and is for the end.
   */
  private showSigns() {
    this.pointed = undefined
    const village = this.inView
    const publishes = village.publishes.filter((publish) => publish.publishedAt < this.upTo)
    const isOver = this.areFatesTold
    const { inReview } = tallyOf(publishes, this.rules)
    if (this.isTold) {
      const isLive = inReview > 0 && Date.now() < this.reviewLiveUntil
      // The review's plate shows only while reviewers are at work: how many are in review is told when it is pointed at.
      writePlate(this.reviewPlate, 'Review · live', 1)
      this.reviewPlate.hidden = !(isOver && isLive)
      // What is in review is told at the end of a replay: until then, the screen shows what it showed.
      if (isOver) this.showScreen(inReview, isLive)
    }
    const byDepartment = countByDepartment({ ...village, publishes })
    // The sessions are of now: none is shown while the clock of a replay runs.
    const sessions = this.timelapse ? new Map<string, Sitting[]>() : openSessions(this.workfiles, Date.now())
    // The busier a workshop, the larger it is drawn, on more lots: by what a day holds, over a longer span too.
    // A workshop that grows while one watches live is news, greeted on its new parcel; not on arriving, nor during a replay.
    const grown = (taskType: string, lots: number, count: number) => {
      if (!this.isGrowthTold || this.timelapse) return
      announce(`The ${taskType} workshop grows onto ${lots} lots: ${this.counted(count)}${this.where()} ${this.words}.`)
      this.world.float('▲', this.growth.middleOf(taskType).setY(2.4), this.setting.wrappingOf(taskType))
    }
    this.growth.show(byDepartment, SPANS[this.span].days, grown)
    this.isGrowthTold = this.isTold
    // In the info view, each land's name says how many its workshops made, as their signs do.
    const cut = this.isCut ? '+' : ''
    for (const [land, count] of this.landCounts) count.textContent = ` · ${[...byDepartment].filter(([taskType]) => quarterOf(taskType) === land).reduce((sum, [, made]) => sum + made, 0)}${cut}`
    for (const [taskType, sign] of this.signs) {
      // What was sent back is told once the day's fates are known: during a replay, not yet.
      const sentBack = isOver ? publishes.filter((publish) => publish.taskType === taskType && fateOf(publish.status, this.rules) === 'sentBack').length : 0
      // Someone at work there now: its door glows warm, as a lit window.
      const { spot, gate } = this.setting.site.village.departments.get(taskType)!
      this.windows.set(taskType, toWorld(spot, 0.45).lerp(toWorld(gate, 0.45), 0.4), !!sessions.get(taskType)?.length)
      writeSign(sign, { name: taskType, color: this.setting.wrappingOf(taskType), made: byDepartment.get(taskType) ?? 0, isBusy: !!sessions.get(taskType)?.length, sentBack, days: SPANS[this.span].days, isCut: !!cut })
    }
  }

  /**
   * The review screen shows the version the reviewers last acted on, else the latest in review: its thumbnail
   * when AYON has one, else its name on the colour of its department. Each thumbnail is asked for once.
   */
  private showScreen(inReview: number, isLive: boolean) {
    const publish = this.onTheScreen()
    if (!publish) return this.projection.show(undefined)
    // Asked once; until it comes, the screen shows the version's name on its colour.
    void this.thumbnailOf(publish.id)
    this.projection.show({
      heading: isLive ? `Review on now · ${this.counted(inReview)} in review` : `Last in review · ${this.counted(inReview)} ${this.words}`,
      title: publish.name,
      subtitle: `${publish.author} · ${publish.taskType ?? 'no task'} · ${publish.status}`,
      statusColor: this.project.statusColors.get(publish.status),
      color: this.setting.wrappingOf(publish.taskType),
      image: this.thumbnails.get(publish.id) ?? null,
      isLive,
    })
  }

  /** Who stands where, which chimneys smoke, whether a review is on: all follow the events and the passing time. */
  private showLife() {
    const now = Date.now()
    const village = this.inView
    // People wear their name only: colleagues are not ranked.
    this.villagers.update(whereabouts(village, now, IDLE_AFTER_MS))
    this.showSigns()
    this.stockUp()
    const counts = publishCounts(village, now, SMOKE_WINDOW_MS)
    for (const [taskType, roof] of this.roofs) {
      this.chimneys.set(taskType, roof, Math.min(1, (counts.get(taskType) ?? 0) / THICKEST_SMOKE))
    }
  }

  private onChange(changes: Change[]) {
    const fresh = changes.filter((change) => change.kind === 'new').map((change) => change.publish)
    // Known before the day is shown: its replay already says whether AYON cut it short.
    if (!this.isTold) this.isCut = this.village.publishes.length >= MOST_PUBLISHES
    if (this.isTold) this.showArrivals(fresh, 'news')
    else this.showDay(fresh)
    if (!this.isTold && !this.village.publishes.length) announce(this.span === 'live' ? 'No version yet today: the first publish wakes the village.' : `No version ${this.words}.`)
    // Over a long span, AYON is asked for no more than its latest versions at once: said, not hidden.
    if (!this.isTold && this.isCut) announce(`Only the latest ${MOST_PUBLISHES} versions ${this.words} are shown.`)
    this.isTold = true
    const live = fresh.filter((publish) => isLive(publish.publishedAt, Date.now()) && inFolder(publish, this.folder))
    if (live.length) this.lastStirAt = Date.now()
    for (const publish of live) {
      announce(`${publish.author} published ${publish.name}`, this.showing(publish), undefined, this.lights(publish))
      // A few version numbers are worth a word.
      const note = versionNote(publish.name)
      if (note) announce(`${publish.name}: ${note}`, this.showing(publish), undefined, this.lights(publish))
    }
    // A live version that makes a moment of the day is told as one, too: unless a replay is on its way to telling it.
    const made = this.timelapse ? [] : this.moments().filter(({ id }) => live.some((publish) => publish.id === id))
    if (made.length) announce(made.map(({ text }) => text).join(' · '))

    for (const { kind, publish } of changes) {
      const isAct = kind === 'statusChanged' || kind === 'commented'
      if (!isAct || !inFolder(publish, this.folder)) continue
      if (publish.inReview) {
        this.reviewLiveUntil = Date.now() + REVIEW_QUIET_MS
        // What the reviewers just acted on is what is on the screen.
        this.onScreen = publish.id
      }
      // A hidden tab shows nothing; a version that just arrived is already on its way in.
      if (document.hidden || fresh.includes(publish)) continue
      announce(newsOf(kind, publish, this.rules), this.showing(publish), undefined, this.lights(publish))
      if (kind === 'statusChanged') showFate(this.setting, fateOf(publish.status, this.rules), publish.taskType, this.harbour, publish.name)
      // Any new status rises over its workshop as a small flag of its colour in AYON: what became of the work, at a glance.
      // A status the project gives no colour raises none.
      const color = this.project.statusColors.get(publish.status)
      // Not over a box already going back or leaving by canoe: one sign of it is enough.
      if (kind === 'statusChanged' && color && fateOf(publish.status, this.rules) === 'kept' && this.roofs.has(publish.taskType ?? '')) {
        this.world.float('⚑', this.growth.middleOf(publish.taskType!).setY(2.4), color)
        play('status')
      }
      // A comment on a version in review rises as a speech bubble over the review's screen.
      if (kind === 'commented' && publish.inReview) this.world.float('“…”', toWorld(this.setting.site.village.tent, 2.2), this.setting.wrappingOf(publish.taskType))
    }
    this.updateHud()
    this.showLife()
    // Whoever just published jumps for joy.
    for (const publish of live) this.villagers.cheer(publish.author)
  }

  /**
   * While the day is replayed, the plaque is at the hour replayed, and counts what was published by the end of that minute.
   * What became of each version has no hour: the rest of the score shows when the clock stops.
   */
  private showClock() {
    const hour = clockIn(this.span, this.upTo - 1)
    // Written only when the minute changes.
    if (hour === this.shownClock) return
    this.shownClock = hour
    const { project, publishes } = this.inView
    showPlaque(`${this.named(project)}${this.spanTag} · ${hour}`, this.wayBack())
    showScore([{ name: 'published', count: publishes.filter((publish) => publish.publishedAt < this.upTo).length, about: `Versions published by ${hour}` }])
    this.showSigns()
  }

  /** While a day is replayed, the light and the plaque follow its clock; then the real hour takes over again. */
  private followClock() {
    if (!this.timelapse) return
    const { course, began, lasts, queue, from, paused, at, speed } = this.timelapse
    const elapsed = paused ?? (Date.now() - from) * speed
    this.timelapse.at = elapsed
    // The versions whose time has come leave their workshops; one long overdue, as after a hidden tab, goes straight to the pile.
    while (this.timelapse.next < queue.length && queue[this.timelapse.next].delay <= elapsed) {
      const { publish, delay, isShown } = queue[this.timelapse.next++]
      this.send(publish, isShown && elapsed - delay < OVERDUE_MS, true, this.round)
    }
    moveTimeline(Math.min(1, elapsed / lasts))
    const clock = replayedTime(course, elapsed, lasts)
    // The moments a hidden tab slept through are not told all at once on return.
    if (elapsed - at > OVERDUE_MS) this.timelapse.told = minuteEndOf(clock)
    // Held at the very end, the replay waits for the knob to be let go: that ends it.
    if (clock >= began && paused === undefined) {
      this.tellMoments(this.timelapse.told, Infinity)
      this.releaseLight()
      this.updateHud()
      return this.showSigns()
    }
    this.upTo = minuteEndOf(clock)
    this.world.darkness = darkness(hourOf(clock))
    this.showClock()
    // Once per minute of the clock: the moments it has just passed.
    if (this.upTo === this.timelapse.told) return
    this.tellMoments(this.timelapse.told, this.upTo)
    this.timelapse.told = this.upTo
  }

  /**
   * The moments of the day: of the whole day, so none is told while the view is narrowed to a folder.
   * A day too long for AYON to tell whole has none: its true first version, and so the rank of every other, are not known.
   */
  private moments(): Moment[] {
    // The moments are those of a day: over another span, there are none.
    return this.span !== 'live' || this.folder || this.isCut ? [] : momentsOf(this.village.publishes)
  }

  /** Tell the moments of the day that happened from one moment up to another, at the hour of the first: in one line, so that the news is not flooded. */
  private tellMoments(from: number, upTo: number) {
    const passed = this.moments().filter(({ at }) => at >= from && at < upTo)
    if (passed.length) announce(passed.map(({ text }) => text).join(' · '), undefined, passed[0].at)
  }

  /** The timelapse is over, or the player is leaving: the light is that of the real hour again. */
  private releaseLight() {
    this.timelapse = undefined
    // A workshop lit from the bar goes dark with it.
    this.world.outline([])
    // The full count that follows a replay is no growth seen live.
    this.isGrowthTold = false
    offerTimeline()
    this.upTo = Infinity
    this.world.isLightHeld = false
    this.world.darkness = darkness(hourOf(Date.now()))
  }

  /**
   * The last version of a replay has come in: what became of the day's versions is shown.
   * A red box goes back to each workshop that had some sent back, then the canoe leaves with the deliveries.
   */
  private endReplay() {
    this.updateHud()
    // A verdict nobody could see is not kept for later.
    const isDue = this.isVerdictDue && !document.hidden
    this.isVerdictDue = false
    if (!isDue) return this.tellFates()
    const { publishes } = this.inView
    const { delivered } = tallyOf(publishes, this.rules)
    const sentBack = publishes.filter((publish) => fateOf(publish.status, this.rules) === 'sentBack')
    const sentBackFrom = [...new Set(sentBack.map((publish) => publish.taskType))].filter((taskType) => this.signs.has(taskType ?? ''))
    sentBackFrom.forEach((taskType, nth) => this.world.after(nth * VERDICT_MS, () => showFate(this.setting, 'sentBack', taskType, this.harbour)))
    // The numbers come with the canoe: the verdict is played, then told.
    this.world.after(sentBackFrom.length * VERDICT_MS, () => {
      if (delivered) this.harbour.sail(GOLD, `${delivered}${this.isCut ? '+' : ''} delivered`)
      this.showDayCard()
      this.tellFates()
    })
  }

  /** The card of the day: what happened, and the land that made the most; never a person. */
  private showDayCard() {
    if (new Date().getHours() >= this.rules.endOfDay) this.isEveningTold = true
    const { publishes } = this.inView
    const { made, inReview, delivered } = tallyOf(publishes, this.rules)
    const sentBack = publishes.filter((publish) => fateOf(publish.status, this.rules) === 'sentBack')
    // A land is the busiest only if it made more than every other; and only on a whole count: past what AYON tells,
    // the versions left out could make another land, or another day, the busiest.
    const isWhole = !this.isCut
    const plus = this.isCut ? '+' : ''
    const [busiest, next] = countByLand(publishes.map(({ taskType }) => taskType))
    const isBusiest = isWhole && busiest && (!next || busiest[1] > next[1])
    const peak = busiestHour(publishes.map((publish) => publish.publishedAt))
    // Over several days, the busiest of them.
    const peakDay = isWhole && SPANS[this.span].days > 1 ? busiestDay(publishes.map((publish) => publish.publishedAt)) : undefined
    showRecap(`${this.village.project} · ${this.span === 'live' ? 'today so far' : SPANS[this.span].words}${this.where()}`, [
      // AYON tells at most so many: beyond, the count is that and more.
      // Each line opens the ledger of what it counts.
      [`${made}${plus}`, made === 1 && !plus ? 'version' : 'versions', () => this.openLedger('Published', () => true)],
      [`${inReview}${plus}`, 'in review', () => this.openLedger('In review', (publish) => publish.inReview)],
      [`${sentBack.length}${plus}`, 'sent back', () => this.openLedger('Sent back', (publish) => fateOf(publish.status, this.rules) === 'sentBack')],
      [`${delivered}${plus}`, 'delivered', () => this.openLedger('Delivered', (publish) => fateOf(publish.status, this.rules) === 'delivered')],
      ...(isBusiest ? [[busiest[1], `from ${LANDS[busiest[0]].name}, the busiest land`, () => this.openLedger(LANDS[busiest[0]].name, (publish) => !!publish.taskType && quarterOf(publish.taskType) === busiest[0])] as [number, string, () => void]] : []),
      // The peak of a day, as the clock showed it; over several days, hours of different days would be mixed up.
      ...(peakDay ? [[peakDay.count, `on ${new Date(peakDay.day).toLocaleDateString('en', { weekday: 'long' })}, the busiest day`] as [number, string]] : []),
      ...(peak && isWhole && this.span === 'live' ? [[peak.count, `between ${twoDigits(peak.hour)}:00 and ${twoDigits(peak.hour + 1)}:00, the busiest hour`] as [number, string]] : []),
    ])
  }

  /** What became of the day's versions shows again: on the plaque, the signs and the plates. */
  private tellFates() {
    this.areFatesTold = true
    this.updateHud()
    this.showSigns()
  }

  /**
   * The day as AYON first tells it. On a first visit today, all of it is replayed.
   * On a later one, what was published by then is already in the pile: only what is new since is replayed.
   */
  private showDay(day: Publish[]) {
    // What the player last saw counts for today only: another span is replayed whole.
    const seen = this.span === 'live' ? recall()[this.village.project] : undefined
    const isNew = (publish: Publish) => publish.publishedAt > (seen?.upTo ?? 0)
    for (const publish of day) if (!isNew(publish)) this.stocked.add(publish.id)
    const news = day.filter(isNew)
    if (seen) announce(news.length ? `Since your last look at ${hourAt(seen.at)}: ${versions(news.length)}` : `Nothing new since your last look at ${hourAt(seen.at)}.`)
    this.showArrivals(news, 'day')
  }

  /**
   * New publishes are drawn as boxes: at once when live, in a quick replay when they are from earlier today.
   * `as` says what `fresh` is: the 'day' as AYON first tells it, the day seen 'again' on request, or 'news'.
   */
  private showArrivals(fresh: Publish[], as: 'day' | 'again' | 'news') {
    const now = Date.now()
    // Seen again on request, even a version of this very minute is no news.
    const isOld = (publish: Publish) => as === 'again' || !isLive(publish.publishedAt, now)
    // After a big day, only one version in so many is walked to the church: the others go straight to the pile.
    const old = fresh.filter(isOld)
    // A replay lasts as long as its versions deserve: a few seconds for a handful, half a minute for a full day.
    const lasts = replayLength(old.length, REPLAY_MS)
    const delays = showDelays(fresh.map((publish) => publish.publishedAt), now, lasts, as === 'again')
    const oneIn = Math.ceil(old.length / MOST_REPLAYED)
    // The day as AYON first tells it, or seen again, is replayed by its clock, with its verdict at the end.
    // News that comes late, as after a lost connection, only walks in.
    const isTimelapse = as !== 'news' && old.length > 1
    // A single version from earlier is no day to replay: what it made of the day is told at once.
    if (as !== 'news' && old.length === 1) this.tellMoments(old[0].publishedAt, old[0].publishedAt + 1)
    const queue: Replayed[] = []
    fresh.forEach((publish, index) => {
      const isReplayed = isOld(publish)
      const isShown = !isReplayed || index % oneIn === 0
      // A day replayed by its clock leaves as the clock runs, and the player can move it: see followClock.
      if (isTimelapse && isReplayed) return void queue.push({ publish, delay: delays[index], isShown })
      // Live, versions queue up instead of all leaving at once; in a hidden tab, or behind a long queue, they go straight to the pile.
      let [delay, isWalked] = [delays[index], isShown]
      if (!isReplayed && isShown) {
        const leaves = Math.max(now, this.nextLive)
        if (document.hidden || leaves - now > LIVE_BACKLOG_MS) isWalked = false
        else {
          this.nextLive = leaves + LIVE_GAP_MS
          delay = leaves - now
        }
      }
      this.world.after(delay, () => this.send(publish, isWalked, isReplayed))
    })
    if (!isTimelapse) return
    const course = courseOf(old.map((publish) => publish.publishedAt), now)
    // The moments of the day are told as the clock passes them: those of what is replayed, not of what was seen before.
    this.timelapse = { course, began: now, lasts, told: course.times[0], queue: queue.sort((one, other) => one.delay - other.delay), next: 0, from: now, at: 0, speed: 1 }
    // The day is being replayed until its last version has come in.
    this.replaying = queue.length
    this.upTo = minuteEndOf(course.times[0])
    this.world.isLightHeld = true
    this.isVerdictDue = true
    this.areFatesTold = false
    offerTimeline({
      onSeek: (fraction, isHeld) => this.seek(fraction, isHeld),
      onSpeed: (speed) => this.pace(speed),
      // A span AYON cut short began before its oldest version told: '…' says there was more before.
      from: `${this.isCut ? '… ' : ''}${clockIn(this.span, course.times[0])}`,
      to: clockIn(this.span, now),
      versions: queue.map(({ publish, delay }) => ({ at: delay / lasts, color: this.setting.wrappingOf(publish.taskType), name: publish.name, taskType: publish.taskType })),
      onPoint: (taskType) => this.world.outline(taskType ? this.growth.shapesOf(taskType) : []),
      hourAt: (fraction) => clockIn(this.span, replayedTime(course, fraction * lasts, lasts)),
      days: midnightsOf(course).map(({ at, share }) => ({ at: share, label: new Date(at).toLocaleDateString('en', { weekday: 'short' }) })),
    })
  }

  /**
   * A version sets off from its workshop to the pile, or goes straight into it when not `isWalked` or in a hidden tab,
   * where versions would pile up and all leave at once on return. One sent by the clock of a replay, in its `round`,
   * counts towards the replay's end: unless the player has moved the replay since.
   */
  private send(publish: Publish, isWalked: boolean, isReplayed: boolean, round?: number) {
    const arrive = (isSeen: boolean) => {
      if (round !== undefined && round !== this.round) return
      this.stockUp(publish, isSeen)
      if (round !== undefined && --this.replaying === 0) this.endReplay()
    }
    const isSeen = isWalked && !document.hidden && inFolder(publish, this.folder)
    if (!isSeen) return arrive(false)
    // Whatever goes wrong setting it off, the version is counted in: a replay must end.
    try {
      showArrival(this.setting, arrivalOf(publish, this.rules), publish, isReplayed, () => arrive(!isReplayed))
    } catch (error) {
      console.error(error)
      arrive(false)
    }
  }

  /** The player changed how fast the replay runs: it goes on from where it is. */
  private pace(speed: number) {
    const timelapse = this.timelapse
    if (!timelapse) return
    timelapse.from = Date.now() - timelapse.at / speed
    timelapse.speed = speed
  }

  /**
   * The player moved the replay along its bar: the pile holds what came in by then, and the versions after it leave in turn.
   * The moments the move passes over are not told: a jump is no time passing. Held at the very end, the replay ends on release.
   */
  private seek(fraction: number, isHeld: boolean) {
    const timelapse = this.timelapse
    if (!timelapse) return
    const elapsed = fraction * timelapse.lasts
    timelapse.from = Date.now() - elapsed / timelapse.speed
    timelapse.at = elapsed
    timelapse.paused = isHeld ? elapsed : undefined
    this.round++
    const next = timelapse.queue.findIndex(({ delay }) => delay > elapsed)
    timelapse.next = next < 0 ? timelapse.queue.length : next
    timelapse.queue.forEach(({ publish }, nth) => (nth < timelapse.next ? this.stocked.add(publish.id) : this.stocked.delete(publish.id)))
    this.replaying = timelapse.queue.length - timelapse.next
    timelapse.told = this.upTo = minuteEndOf(replayedTime(timelapse.course, elapsed, timelapse.lasts))
    this.shownClock = ''
    this.stockUp()
    this.showClock()
    if (!this.replaying && !isHeld) this.endReplay()
  }
}
