import * as THREE from 'three'
import { buildingFor, heightOf, toHex, toWorld } from '../art/kit'
import { fetchBranding, type Branding, fetchChain, fetchCountsUpTo, fetchFirstVersions, fetchFolderPaths, fetchFolderThumbnail, fetchInstance, fetchRules, fetchVersionDetails, fetchThumbnail, fetchWorkfiles, postComment, versionPage, type Instance, type Project } from '../ayon/api'
import { followSnowGlobe, type Change } from '../ayon/follow'
import { clockIn, SPANS, type Span } from '../model/span'
import { openSessions, type Sitting, type Workfile } from '../model/sessions'
import { followFolders, type Session } from '../ayon/session'
import { announce, clearFeed, warn } from '../hud/feed'
import { awaitSpan, moveTimeline, offerLayers, offerReplay, offerTimeline, showLegend, showReplayClock, type Layer } from '../hud/hud'
import { showName, versions, writePlate, writeSign } from '../hud/sign'
import { nameArriving, nameLingers, nameShown } from '../model/view'
import { closeLedger, dismissLedger, fillLedger, openLedger, type Overview } from '../hud/ledger'
import { LOT_STEPS } from '../model/growth'
import { distance, downriver, keyOf, neighbours } from '../model/layout'
import { recall, remember } from '../memory'
import { momentsOf, type Moment } from '../model/moments'
import { arrivalOf, fateOf, tallyOf, type Rules } from '../model/rules'
import { courseOf, hourAt, hourOf, isLive, midnightsOf, replayedTime, replayLength, showDelays, type Course } from '../model/time'
import { inFolder, MOST_PUBLISHES, narrowTo, publishCounts, whereabouts, AT_REVIEW, IDLE_AFTER_MS, SMOKE_WINDOW_MS, type Publish, type SnowGlobe } from '../model/snowglobe'
import { Harbour, WATER_LEVEL } from './harbour'
import { carryIn, showArrival, showFate, stringCables, type Setting } from './life'
import { ANNEXES, Growth } from './growth'
import { heatFor } from '../model/growth'
import { Projection } from './screen'
import { Easels, forgetCards, plaqueOf } from './pictures'
import { hostName, hostsByTask } from '../model/hosts'
import { letBirdsFly, letDucksSwim, themeLands } from './lands'
import { fireworks, letFoxesRoam, watchSecret } from './eggs'
import { versionNote } from '../model/eggs'
import { Inhabitants } from './people'
import { Stock, warehouseAt } from './pile'
import { christmasTree, Chimneys, Windows } from './trimmings'
import { seasonOf } from '../model/season'
import { REVIEW_SCALE, type Site } from './site'
import { outOf } from './globe'
import type { Shape, Target, World } from './world'
import { GOLD, STAGE } from '../art/figures'
import { isTyping } from '../hud/keys'

// The snow globe come to life: the game. It reads AYON for the span shown, replays it, then follows live events, and
// ties what happens to the scene (boxes, people, the review, deliveries) and to the HUD (signs, ledgers, the bar of
// time, the keys). The largest file of the page: the other scene/ files each draw one thing for it.

/** The day so far is replayed in at most this many milliseconds: when entering a snow globe, or on request. */
const REPLAY_MS = 45_000
/** Left alone for this long, a snow globe shows its day again by itself. */
const ALONE_MS = 5 * 60_000
/** At most this many versions are walked to the Studio during the replay, however big the day. */
const MOST_REPLAYED = 25
/** Live versions leave one at a time, at least this far apart: a batch of publishes is not a rush. */
const LIVE_GAP_MS = 1800
/** Live versions queued further ahead than this go straight to the pile: the pile is never minutes behind. */
const LIVE_BACKLOG_MS = 30_000
/** When the replay ends, what became of the day's versions is shown one thing after the other, this far apart. */
const VERDICT_MS = 600
/** The canoe takes a delivery this many hexagons down the river, or as far as the map goes. */
const CANOE_TRIP = 12
/** It turns back this far short of the glass, before the drift of snow. */
const CANOE_SHORT = 5
/** A chimney smokes for the publishes of the last hour; this many make the thickest smoke. */
const THICKEST_SMOKE = 5
/** A review session is considered over when nobody has commented or changed a status for this long. */
const REVIEW_QUIET_MS = 10 * 60_000
/** Inhabitants, smoke and the review tent also change as time passes, without any event. */
const REFRESH_MS = 60_000
/** The workfiles saved lately are read again this often, while the snow globe is open: one small request, for a light of half an hour. */
const SESSIONS_MS = 5 * 60_000
/** The ledger is this wide, with its margin, on the right: what it lists is brought to the middle of the rest of the screen. */
const LEDGER_PX = 452
const ledgerShare = () => Math.min(0.6, LEDGER_PX / Math.max(1, innerWidth))
/** Before the project's rules are known, nothing counts as delivered or sent back. */
const NO_RULES: Rules = { sentBackStatuses: [] }

/** The end of the minute a moment lies in: what a clock showing that minute has seen. */
const minuteEndOf = (time: number) => (Math.floor(time / 60_000) + 1) * 60_000

/** A workshop's overview names this many of the artists there, then says how many more: a long list would hide the rest. */
const MOST_NAMED = 3
/** In the showcase, the eye stays this long on each land, and on the whole snowglobe. */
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


/** During a replay, the signs are written again this often at most. */
const SIGNS_EVERY_MS = 250

/** The Studio stands this tall, its star included: a click on its spire is on it. */
const STUDIO_HEIGHT = 4.5
/** The chapel stands for the studio itself: its ledger is the summary of the project. */
const STUDIO = 'Studio'
/** How tall the quarry of the farm stands, its winding wheel included. */
const QUARRY_HEIGHT = 3

/**
 * The colours a layer of the map lights the ground in: the activity from quiet to busy, sand to amber to the one orange;
 * what was sent back, a brick red; what is in review, brass.
 */
const HEAT_COLORS = [0xd9c9a0, 0xe0a94e, 0xe8641c]
const [SENT_BACK_COLOR, REVIEW_COLOR] = [0xc8452f, 0xd9b25f]

/** A version seen coming in waits on the plaza this long before it goes into the warehouse. */
const HOLD_MS = 15_000
/** The history of the snow globe, since the start, plays in this long; at most this many of its boxes walk to the plaza. */
const [HISTORY_MS, MOST_WALKED] = [45_000, 80]


/** The project's rules, asked once per page: a span changed asks them no more. */
let rulesAsked: Promise<Rules> | undefined
/** What the AYON server says of itself, asked once per page. */
let instanceAsked: Promise<Instance | undefined> | undefined
/** Should the project's rules not come, they are asked again after this long, then twice as long each time, up to the second. */
const [OPEN_RETRY_MS, MOST_OPEN_RETRY_MS] = [3000, 30_000]

/** Said once per visit of the page, in the first snow globe entered: that everything tells more when pointed at. */
let isHintTold = false
/** An easel stands this far out of its workshop's door, and this far to one side of the way. */
const [EASEL_OUT, EASEL_ASIDE] = [0.82, 0.5]
/** The studio's plaque stands this far before the middle of the Studio, and this far to one side of its porch. */
const [PLAQUE_OUT, PLAQUE_ASIDE] = [1.12, 1.02]
/** A sign shows this many applications at most. */
const MOST_APPS = 2
/** The middle of the review's screen is this high over the plaza. */
const SCREEN_HEIGHT = 1.7
/** The pictures of this many versions are kept at most, the latest asked for. */
const PICTURES_KEPT = 96
/** What AYON's server has of the studio, asked once a page. */
let branding: Promise<Branding> | undefined
const brandingOf = (session: Session) => (branding ??= fetchBranding(session))

/** The example boxes are shown once a page: a few, this far apart. */
let areExamplesShown = false
const [EXAMPLES, EXAMPLE_EVERY_MS, EXAMPLES_AFTER_MS] = [3, 1800, 200]
/** They set off as the camera comes down into the globe, this far into its descent, so that they are under way as it lands. */
const EXAMPLES_FROM = 0.2
/** The folders last picked in AYON's tree, and their paths: kept from one span to the next. */
let picked = { ids: '', paths: [] as string[] }

/** What to tell about something that just happened to a version. */
function newsOf(kind: Change['kind'], publish: Publish, rules: Rules): string {
  if (kind === 'commented') return `A comment on ${publish.name}`
  // A delivery is one by who published it, not by its status: a new status on it is only told.
  if (fateOf(publish, rules) === 'sentBack') return `${publish.name} is sent back for a retake (${publish.status})`
  return `${publish.name} is now ${publish.status}`
}

/** The wrapping of a version that came from no department. */
const PLAIN = '#e9e2d0'

/**
 * The life of the project's snow globe: its versions, its smoke, its people.
 * The snow globe itself is built once, and is already there.
 */
export class SnowGlobeLife {
  private readonly snowGlobe: SnowGlobe
  private readonly setting: Setting
  /** How the project reads statuses and machines; nothing counts as delivered or sent back until it is known. */
  private rules = NO_RULES
  /** The AYON server, once it said what it is. */
  private instance?: Instance
  private chimneys!: Chimneys
  private windows!: Windows
  /** Whether a workshop that grows from now on is news: not those already grown on arriving or on narrowing the view. */
  private isGrowthTold = false
  /** What the pointer was last over, worked out once per hexagon; forgotten whenever the day changes. */
  private pointed?: { key: string; target: Target | undefined }
  /** When the next live version may leave its workshop. */
  private nextLive = 0
  private stock?: Stock
  /** The versions of the day that have reached the Studio. */
  private readonly stocked = new Set<string>()
  /** The versions seen coming in that wait on the plaza, and since when: they go into the warehouse after a while. */
  private readonly waiting = new Map<string, number>()
  private inhabitants!: Inhabitants
  /** The plate of the review, shown only while reviewers are at work. */
  private reviewPlate!: HTMLElement
  /** The review is live until then: someone just acted on a version in review. */
  private reviewLiveUntil = 0
  /** The open-air review, the version on its screen, and the thumbnails AYON answered (null: it has none). */
  private projection!: Projection
  private onScreen?: string
  private readonly thumbnails = new Map<string, ImageBitmap | null>()
  /** The pictures of folders asked for, once each: what stands for their versions that have none. */
  private readonly folderPictures = new Map<string, Promise<ImageBitmap | null>>()
  /** The thumbnails asked for, each asked once: answered by the image, or none. */
  private readonly thumbnailAsks = new Map<string, Promise<ImageBitmap | null>>()
  /** The latest picture of each workshop, framed on an easel by its door. */
  private easels!: Easels
  /** What AYON's server has of the studio and of the applications: their icons, the studio's logo. */
  private branding?: Branding
  /** Whether AYON told only the latest part of the span, as it tells at most so many at once: then every count is at least so many. */
  private isCut = false
  /** Whether AYON has told the day: until then, nothing is counted. */
  private isTold = false
  /** Why AYON has not told the span yet, if it failed to: said on the bar of time until it answers. */
  private trouble = ''
  private harbour!: Harbour
  /** The top of each department's building, where its smoke rises from. */
  private readonly roofs = new Map<string, THREE.Vector3>()
  /** The stretch of time shown: today live, the last day or week; since the start is today, after the history of the snowglobe. */
  private readonly span: Span
  /** Whether the snow globe is shown since the start: its history plays first, from its first version. */
  private readonly isFromTheStart: boolean
  /** The history of the snow globe while it plays: its milestones, how far it has gone, how fast, and each workshop's count by then. */
  private history?: { moments: { at: number; taskType: string; count: number }[]; next: number; elapsed: number; length: number; shown: string; speed: number; isPaused: boolean; counts: Map<string, number>; seek: (fraction: number) => void }
  /** The layer of the map shown: the ground of the workshops is lit by what it counts. */
  private layer: Layer = ''
  /** The folders the view is narrowed to, as picked in AYON's tree beside the tab; none for the whole project. */
  private folders: string[] = []
  /** The same folders, as AYON names them. */
  private folderIds: string[] = []
  /** How the counts to date were last asked: asked again when the folders in view change. */
  private counting?: () => Promise<void>
  /** The workfiles of the folders in view: who is at work there. */
  private get workfilesInView(): Workfile[] {
    const folders = this.folders
    return folders.length ? this.workfiles.filter(({ folderPath }) => folders.some((folder) => folderPath === folder || folderPath.startsWith(`${folder}/`))) : this.workfiles
  }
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
   * What counts on the signs, the replay clock and the hints: what was published before this moment.
   * Everything, except while the day is replayed: then, the end of the minute its clock has reached, read once per picture.
   */
  private upTo = Infinity
  /** The hour the replay bar shows, while the clock of a timelapse runs. */
  private shownClock = ''
  /** Whether what became of the day's versions is still to be shown, once the replay ends. */
  private isVerdictDue = false
  /** The open ledger, if any: its title (a building, a land, a counter, a version) and the versions it lists. */
  private ledger?: { title: string; holds: (publish: Publish) => boolean; isPlace: boolean; isWorkshop: boolean }
  /** What to undo when the player leaves. */
  private readonly undo: (() => void)[] = [closeLedger, clearFeed, () => offerReplay(), () => offerTimeline()]
  /** The name over each department's building. */
  private readonly signs = new Map<string, HTMLElement>()
  /** How many versions each workshop had published before the span shown, once AYON has said: it is as large as all it ever made. */
  private madeBefore?: Map<string, number>
  /** Raised at each count asked of AYON: an answer to an older one is let go. */
  private countAsks = 0
  /** The workfiles of the project saved last: who works where. */
  private workfiles: Workfile[] = []
  /** The chain of the workshops as AYON's latest versions tell it, whatever their day: each task type, and those it used. */
  private chain = new Map<string, Set<string>>()
  /** Where each sign floats: over its building, which grows. */
  private readonly signSpots = new Map<string, THREE.Vector3>()
  private growth!: Growth
  private hasLeft = false

  constructor(
    private readonly world: World,
    private readonly session: Session,
    private readonly project: Project,
    site: Site,
    /** The stretch of time shown: today as it goes, or the last day or week seen again, or since the start; `onSpan` shows another. */
    picked: Span = 'live',
    private readonly onSpan: (span: Span) => void = () => {},
  ) {
    this.span = picked === 'all' ? 'live' : picked
    this.isFromTheStart = picked === 'all'
    this.snowGlobe = { project: project.name, since: SPANS[this.span].startAt(Date.now()), publishes: [] }
    const colors = new Map(project.departments.map(({ taskType, color }) => [taskType, color]))
    this.setting = { world, site, roofs: this.roofs, wrappingOf: (taskType) => colors.get(taskType ?? '') ?? PLAIN }
    this.updateHud()
    // Escape closes the open ledger: once per press, and never over a comment being written.
    const onKey = (event: KeyboardEvent) => {
      const isWriting = isTyping(event) && (event.target as HTMLInputElement).value !== ''
      if (event.key === 'Escape' && !event.repeat && !isWriting && this.ledger) dismissLedger()
    }
    window.addEventListener('keydown', onKey)
    this.undo.push(() => window.removeEventListener('keydown', onKey))
    // So does a click on the map beside everything.
    world.onClickAside = () => this.ledger && dismissLedger()
    this.undo.push(() => (world.onClickAside = () => {}))
    // Closing the page is leaving too.
    const onPageHide = () => this.rememberSeen()
    window.addEventListener('pagehide', onPageHide)
    this.undo.push(() => window.removeEventListener('pagehide', onPageHide))
    // The bar of time says at once which stretch was asked for, until AYON has told it.
    awaitSpan(picked)
    void this.open()
  }

  /** How many times in a row the snow globe could not be opened. */
  private failures = 0

  /** Ask AYON how the project is set up, wake the snow globe, then follow it live until the player leaves. */
  private async open() {
    const { session, snowGlobe } = this
    try {
      // Asked once per page; a failure is forgotten, to be asked again.
      rulesAsked ??= fetchRules(session, snowGlobe.project).catch((error) => {
        rulesAsked = undefined
        throw error
      })
      this.rules = await rulesAsked
      this.failures = 0
      // The server's own words, for the Studio: never in the way of the snowglobe.
      instanceAsked ??= fetchInstance(session).catch(() => undefined)
      void instanceAsked.then((instance) => (this.instance = instance))
      // The chain of the workshops is known even on a day nobody published: its arcs show all the same.
      void fetchChain(session, snowGlobe.project)
        .then((chain) => {
          this.chain = chain
          this.pointed = undefined
        })
        .catch(() => {})
      if (this.hasLeft) return
      // How many versions each workshop made up to the span, those the span lists after it: its size is all it ever made.
      void this.countUpTo('lte', snowGlobe.since)
      this.wake()
      this.followFolders()
      offerLayers((layer) => {
        this.layer = layer
        this.showSigns()
      })
      this.undo.push(() => {
        offerLayers(() => {})
        showLegend('')
      })
      this.undo.push(
        followSnowGlobe(session, snowGlobe, (changes) => this.onChange(changes), (error) => {
          // Before the day is told, the bar of time is still waiting: it says why, as when the project does not load.
          this.trouble = `The versions of ${snowGlobe.project} could not load: ${error.message}. Trying again in a few seconds.`
          this.updateHud()
        }),
      )
      // Who works where, in which application: the workfiles saved lately, read again every five minutes.
      // Only for today, and never for a tab nobody looks at: a session is news of the moment.
      const watch = () => {
        if (this.span !== 'live' || document.hidden) return
        fetchWorkfiles(session, snowGlobe.project)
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
      if (this.hasLeft) return
      // Said in the news, and on the bar of time, which shows even when the news are hidden. Each failure in a row waits twice as long.
      const trouble = `${snowGlobe.project} could not load: ${(error as Error).message}. Trying again in a few seconds.`
      if (!this.failures) warn(trouble)
      awaitSpan(this.isFromTheStart ? 'all' : this.span, trouble)
      const again = window.setTimeout(() => !this.hasLeft && void this.open(), Math.min(MOST_OPEN_RETRY_MS, OPEN_RETRY_MS * 2 ** this.failures++))
      this.undo.push(() => clearTimeout(again))
    }
  }

  /**
   * Examples on a quiet day, so that the principle is seen at once: a few workshops built and fed by others publish a
   * version each, in turn. What they were made from rolls in from the warehouse, then the box goes to the pile. Nothing
   * is counted: they are said to be examples.
   */
  private showExamples() {
    if (areExamplesShown) return
    areExamplesShown = true
    const start = () => {
      if (this.hasLeft) return
      if (this.world.isArriving && this.world.arrived < EXAMPLES_FROM) return void this.world.after(150, start)
      const built = [...this.roofs].filter(([, roof]) => roof.y > 0.5).map(([taskType]) => taskType)
      // Those fed by others first: their suppliers' sacks show the chain.
      const fed = built.filter((taskType) => (this.chain.get(taskType)?.size ?? 0) > 0)
      const chosen = [...fed, ...built.filter((taskType) => !fed.includes(taskType))].slice(0, EXAMPLES)
      if (!chosen.length) return
      announce('Example: each version published leaves its workshop for the pile on the plaza, with what it was made from.')
      chosen.forEach((taskType, nth) =>
        this.world.after(nth * EXAMPLE_EVERY_MS, () => {
          if (this.hasLeft) return
          showArrival(this.setting, 'road', { taskType, inputs: [...(this.chain.get(taskType) ?? [])], name: `${taskType} · example` }, false, () => {})
        }),
      )
    }
    this.world.after(EXAMPLES_AFTER_MS, start)
  }

  /** Remember how the snow globe stood when the player last saw it, to replay only what is new on coming back: once AYON has told the day. */
  private rememberSeen() {
    const { project, since, publishes } = this.snowGlobe
    // Not a day that is over, as in a tab left open past midnight; nor one whose replay the player did not see through.
    const isToday = since === new Date().setHours(0, 0, 0, 0)
    if (!this.isTold || this.hasLeft || !isToday || this.replaying || this.isFromTheStart) return
    remember(project, { at: Date.now(), upTo: publishes.at(-1)?.publishedAt ?? 0 })
  }

  /** Leave the snow globe as it is, then show it over another span. */
  private leave(then: () => void) {
    this.rememberSeen()
    this.hasLeft = true
    // Whatever fails to be put back, the snow globe is left all the same: the span picked is shown.
    for (const undo of this.undo) {
      try {
        undo()
      } catch (error) {
        console.error(error)
      }
    }
    then()
  }

  /** A span picked in the replay menu: the one shown is seen again from its start, another is shown instead. */
  private pickSpan(span: Span) {
    // Live during the history: the snow globe of today is there already.
    if (this.history && span === 'live') return this.endHistory()
    // Since the start is played again from its start, as any other span.
    if (span !== this.shownSpan || span === 'all') return this.leave(() => this.onSpan(span))
    if (this.timelapse) return this.seek(0, this.timelapse.paused !== undefined)
    if (this.snowGlobe.publishes.length > 1) return this.replayDay()
    warn(`Not enough versions ${this.words} to replay.`)
  }

  /** The span the bar of time shows: since the start while the history plays, then today. */
  private get shownSpan(): Span {
    return this.history ? 'all' : this.span
  }

  /** The span shown, in words: 'today', 'in the last 7 days'. */
  private get words(): string {
    // The last day or week runs from when it was opened, and the tab may stay open for hours: said from its true start.
    return this.span === 'live' ? SPANS.live.words : `since ${clockIn('week', this.snowGlobe.since)}`
  }

  /**
   * Ask AYON how many versions each workshop published up to a moment, less those of `told` (counted, and listed too).
   * Until it answers, and if it fails, nothing is said of what was made to date: no number rather than a wrong one.
   * The workshops take their size from it without a word.
   */
  private async countUpTo(operator: 'lt' | 'lte', time: number, told: Publish[] = []) {
    const ask = ++this.countAsks
    this.madeBefore = undefined
    const taskTypes = this.project.departments.map(({ taskType }) => taskType)
    // Asked again as it was, when the folders in view change.
    this.counting = () => this.countUpTo(operator, time, told)
    const made = await fetchCountsUpTo(this.session, this.snowGlobe.project, taskTypes, operator, time, this.folderIds).catch(() => undefined)
    if (!made || this.hasLeft || ask !== this.countAsks) return
    for (const { taskType } of told.filter((publish) => inFolder(publish, this.folders))) if (taskType && made.has(taskType)) made.set(taskType, made.get(taskType)! - 1)
    this.madeBefore = made
    this.isGrowthTold = false
    this.showSigns()
    // An open ledger says the new counts too.
    if (this.ledger) this.refillLedger()
  }

  /**
   * How many versions a workshop has published to date, in the folders in view (the whole project without any): those
   * before the span, and those of the span published by the hour replayed. Not known until AYON has counted.
   */
  private madeToDate(taskType: string): number | undefined {
    if (!this.madeBefore) return undefined
    const made = this.inView.publishes.filter((publish) => publish.taskType === taskType && publish.publishedAt < this.upTo).length
    return (this.madeBefore.get(taskType) ?? 0) + made
  }

  /** The day of the snow globe, narrowed to the folders in view. */
  private get inView(): SnowGlobe {
    return narrowTo(this.snowGlobe, this.folders)
  }

  /**
   * Follow the folders picked in AYON's tree: the view narrows to them. Their paths are kept for the page, so that
   * another span starts narrowed at once, without asking again. A pick AYON cannot name leaves the view as it was, and says so.
   */
  private followFolders() {
    let ask = 0
    const narrow = (paths: string[], ids: string[]) => {
      if (paths.join() === this.folders.join()) return
      this.folders = paths
      this.folderIds = paths.length ? ids : []
      // What the workshops made to date is of these folders: counted again.
      void this.counting?.()
        this.isGrowthTold = false
        // The review of other folders is not known to be live.
        this.reviewLiveUntil = 0
      this.updateHud()
      this.showLife()
    }
    this.undo.push(
      followFolders(async (ids) => {
        const asked = ++ask
        if (ids.join() === picked.ids) return narrow(picked.paths, ids)
        const paths = await fetchFolderPaths(this.session, this.snowGlobe.project, ids).catch(() => undefined)
        if (asked !== ask || this.hasLeft) return
        if (!paths) return warn('The folders picked in AYON could not be read: the snow globe shows what it showed.')
        picked = { ids: ids.join(), paths }
        narrow(paths, ids)
      }),
    )
  }

  /** The replay's clock and the open ledger say what the snow globe holds. */
  private updateHud() {
    // A snow globe that was left shows nothing any more.
    if (this.hasLeft) return
    if (this.timelapse) {
      this.shownClock = ''
      this.showClock()
    }
    // Once the snow globe is awake, the day can be seen again: one replay at a time (a day of one version is refused when picked).
    // Until AYON has told the span, the bar says which one was asked for, and that it waits.
    if (this.stock) offerReplay((span) => this.pickSpan(span), this.isFromTheStart && !this.isTold ? 'all' : this.shownSpan, this.replaying > 0 || !!this.history, !this.isTold)
    if (this.stock && !this.isTold && this.trouble) awaitSpan(this.isFromTheStart ? 'all' : this.span, this.trouble)
    if (this.ledger) this.refillLedger()
  }

  /** When the open ledger was last filled. */
  private ledgerFilledAt = 0

  /** Fill the open ledger with what it holds: by the hour replayed, during a replay, as the signs count. */
  private refillLedger() {
    if (this.ledger) {
      this.ledgerFilledAt = Date.now()
      const listed = this.inView.publishes.filter((publish) => this.ledger!.holds(publish) && publish.publishedAt < this.upTo).reverse()
      const { title, isPlace, isWorkshop } = this.ledger
      // What became of the versions sorts them, once it is told: not during a replay, which would spoil its end.
      const sorts = !this.areFatesTold
        ? []
        : [
            { label: 'In review', holds: (publish: Publish) => publish.inReview },
            { label: 'Retakes', holds: (publish: Publish) => fateOf(publish, this.rules) === 'sentBack' },
            { label: 'Delivered', holds: (publish: Publish) => fateOf(publish, this.rules) === 'delivered' },
          ]
      fillLedger(`${title} · ${this.counted(listed.length)} ${this.words}${this.where()}`, listed, sorts, isPlace ? (title === STUDIO ? this.summaryOf(listed) : this.overviewOf(title, listed, isWorkshop)) : undefined)
    }
  }

  /**
   * The overview of a place: its counts as tiles, its versions by hour (by day over a week), its latest version,
   * and for a workshop, who is there now. Never a ranking of people: artists are named only as being there.
   */
  /**
   * The Studio's overview: the project and the AYON server it lives on. How much it made, to date and over the span
   * shown, how many workshops, how many people at work now: never who.
   */
  private summaryOf(listed: Publish[]): Overview {
    const plus = this.isCut ? '+' : ''
    const counts = [...this.signs.keys()].map((taskType) => this.madeToDate(taskType))
    const toDate = counts.every((count) => count !== undefined) ? counts.reduce<number>((sum, count) => sum + count!, 0) : undefined
    const atWork = new Set([...openSessions(this.workfilesInView, Date.now()).values()].flat().map((sitting) => sitting.author)).size
    const day = (time: number) => new Date(time).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })
    const { version, uptime } = this.instance ?? { version: '…', uptime: 0 }
    const up = uptime >= 86_400 ? `${Math.floor(uptime / 86_400)} d` : `${Math.floor(uptime / 3_600)} h`
    return {
      name: this.project.name,
      period: `Project ${this.project.code} · since ${day(this.project.createdAt)}`,
      tiles: [
        ...(toDate === undefined ? [] : [{ value: String(toDate), label: 'versions to date', tone: 'gold' as const }]),
        { value: `${listed.length}${plus}`, label: this.words },
        { value: String(this.signs.size), label: 'workshops' },
        { value: String(atWork), label: 'at work now' },
      ],
      lines: [`AYON ${version}${this.instance ? ` · up ${up}` : ''} · Snow Globe ${this.session.addonVersion}`],
      isAtLeast: this.isCut,
    }
  }

  private overviewOf(name: string, all: Publish[], isWorkshop: boolean): Overview {
    const plus = this.isCut ? '+' : ''
    // While the day is replayed, what was published by the hour replayed, as the signs count.
    const listed = all.filter((publish) => publish.publishedAt < this.upTo)
    const toDate = isWorkshop ? this.madeToDate(name) : undefined
    const count = (holds: (publish: Publish) => boolean) => `${listed.filter(holds).length}${plus}`
    const tiles: Overview['tiles'] = [
      ...(toDate === undefined ? [] : [{ value: String(toDate), label: 'to date, whole project', tone: 'gold' as const }]),
      { value: `${listed.length}${plus}`, label: this.words },
      // What became of the versions is told once the replay has played it.
      ...(this.areFatesTold
        ? [
            { value: count((publish) => publish.inReview), label: 'in review' },
            { value: count((publish) => fateOf(publish, this.rules) === 'sentBack'), label: 'retakes', tone: 'red' as const },
          ]
        : []),
    ]
    const latest = listed[0]
    const lines = [
      ...(latest ? [`Latest: ${latest.name} at ${clockIn(this.span, latest.publishedAt)}`] : []),
      ...(isWorkshop && !this.timelapse ? this.presence(name) : []),
    ]
    const period = `${this.span === 'live' ? 'Today' : SPANS[this.span].label}${this.where()}`
    // A span AYON cut short has no chart: its first hours would show nothing where there was something.
    return { name, period, tiles, bars: this.isCut ? undefined : this.barsOf(listed), lines, isAtLeast: this.isCut }
  }

  /**
   * The versions by the clock: today, hour by hour of the day; over the last day, hour by hour up to now;
   * over a week, day by day of the calendar. Each version in the bar of its own hour or day, by this computer's clock.
   */
  private barsOf(listed: Publish[]): Overview['bars'] {
    const now = Date.now()
    if (this.span === 'live') {
      const values = Array<number>(24).fill(0)
      for (const { publishedAt } of listed) values[new Date(publishedAt).getHours()]++
      return { values, from: '00:00', to: '23:00', label: 'Versions by hour' }
    }
    const isByDay = this.span === 'week'
    const startOf = (time: number) => (isByDay ? new Date(time).setHours(0, 0, 0, 0) : new Date(time).setMinutes(0, 0, 0))
    const first = startOf(this.snowGlobe.since)
    // Rounded: a day of the calendar is 23 or 25 hours long when the clocks change.
    const nth = (time: number) => Math.round((startOf(time) - first) / (isByDay ? 86_400_000 : 3_600_000))
    const values = Array<number>(nth(now) + 1).fill(0)
    // A version stamped by a clock ahead of this one counts in the last bar.
    for (const { publishedAt } of listed) values[Math.min(values.length - 1, nth(publishedAt))]++
    const weekday = (time: number) => new Date(time).toLocaleDateString('en', { weekday: 'short' })
    return isByDay
      ? { values, from: weekday(first), to: weekday(now), label: 'Versions by day' }
      : { values, from: hourAt(first), to: hourAt(startOf(now)), label: 'Versions by hour' }
  }

  /** Who is at a workshop now: at most a few names, then how many more; and the applications open there, counted. */
  private presence(taskType: string): string[] {
    const now = Date.now()
    const artists = [...whereabouts(this.inView, now, IDLE_AFTER_MS)].filter(([, where]) => where === taskType).map(([name]) => name)
    const byApp = new Map<string, number>()
    for (const { app } of openSessions(this.workfilesInView, now).get(taskType) ?? []) byApp.set(app, (byApp.get(app) ?? 0) + 1)
    return [
      ...(artists.length ? [`Here now: ${artists.slice(0, MOST_NAMED).join(', ')}${artists.length > MOST_NAMED ? ` and ${artists.length - MOST_NAMED} more` : ''}`] : []),
      ...(byApp.size ? [`Working: ${[...byApp].map(([app, count]) => `${count} in ${app}`).join(', ')}`] : []),
      ...(this.hosts.get(taskType)?.length ? [`Made in ${this.hosts.get(taskType)!.map(hostName).join(', ')}`] : []),
    ]
  }

  /** ' in /sq01', ' in 3 folders' when the view is narrowed: what follows a count that is not the whole day's. */
  private where(): string {
    const { folders } = this
    return folders.length === 0 ? '' : ` in ${folders.length === 1 ? folders[0] : `${folders.length} folders`}`
  }

  /**
   * The picture of a version, asked of AYON once per visit and kept, for the review's screen and the ledger alike:
   * its thumbnail, else its reviewable's, else its shot's; none if AYON has none of them. An ask that fails is forgotten: the next one asks again.
   */
  private thumbnailOf(publish: Publish): Promise<ImageBitmap | null> {
    const { id } = publish
    // The ask itself is kept: whoever asks second waits for the same answer, the ledger or the screen.
    let ask = this.thumbnailAsks.get(id)
    if (!ask) {
      // Without a picture of its own, the picture of its folder, asked once for all its versions.
      const ofFolder = () => this.folderPictureOf(publish)
      ask = fetchThumbnail(this.session, this.snowGlobe.project, publish)
        .then((image) => image ?? ofFolder())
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
      // On a long busy day the oldest pictures are let go, to be asked again if ever wanted: memory stays level.
      for (const old of this.thumbnailAsks.keys()) {
        if (this.thumbnailAsks.size <= PICTURES_KEPT) break
        this.thumbnailAsks.delete(old)
        this.thumbnails.delete(old)
      }
    }
    return ask
  }

  /** The picture of a folder, a shot's or an asset's, asked once for all its versions: what a replay's many boxes carry. */
  private folderPictureOf({ folderId, hasFolderPicture }: Publish): Promise<ImageBitmap | null> {
    // A folder AYON says has no picture is not asked for one.
    if (hasFolderPicture === false) return Promise.resolve(null)
    if (!this.folderPictures.has(folderId)) {
      this.folderPictures.set(
        folderId,
        fetchFolderThumbnail(this.session, this.snowGlobe.project, folderId).then(
          (image) => {
            if (image) this.undo.push(() => image.close())
            return image
          },
          () => null,
        ),
      )
    }
    return this.folderPictures.get(folderId)!
  }

  /** The picture a box carries, or an easel shows: the version's own while the day goes; in a replay, with its many boxes, its folder's. */
  private pictureOf(publish: Publish): Promise<ImageBitmap | null> {
    return this.timelapse || this.history ? this.folderPictureOf(publish) : this.thumbnailOf(publish)
  }

  /** The applications of a workshop, as its sign and the director's card show them: a name, and its icon if AYON serves one. */
  private appsOf(taskType: string): { name: string; host: string; icon?: string }[] {
    return (this.hosts.get(taskType) ?? []).slice(0, MOST_APPS).map((host) => ({ name: hostName(host), host, icon: this.branding?.iconOf(host) }))
  }
  private hosts = new Map<string, string[]>()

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
  private lights({ taskType }: Pick<Publish, 'taskType'>): (isOn: boolean) => void {
    return (isOn) => this.world.outline(isOn && taskType ? this.growth.shapesOf(taskType) : [])
  }

  /** What a click on the news of a version does: open a ledger on it alone, if it is one of the day's versions. */
  private showing({ id, name, taskType }: Publish): (() => void) | undefined {
    const isThere = () => this.inView.publishes.some((publish) => publish.id === id)
    // By the time of the click, it may be gone or out of the folder in view: then nothing opens. Its workshop heads the ledger.
    const workshop = () => (taskType && this.roofs.has(taskType) ? this.growth.middleOf(taskType) : undefined)
    return isThere() ? () => isThere() && this.openLedger(name, (publish) => publish.id === id, workshop()) : undefined
  }

  /**
   * Open a ledger under a title: those of the day's versions it holds, latest first; a picture of the place `at` heads it,
   * the Studio by default. The ledger of a place opens on its overview.
   */
  private openLedger(title: string, holds: (publish: Publish) => boolean, at = toWorld(this.setting.site.snowGlobe.studio), isPlace = false, isWorkshop = false, gilded: Shape[] = []) {
    const { session, snowGlobe } = this
    this.ledger = { title, holds, isPlace, isWorkshop }
    openLedger({
      picture: this.world.portrait(at),
      pageOf: (publish) => versionPage(snowGlobe.project, publish.id),
      comment: (publish, text) => postComment(session, snowGlobe.project, publish.id, text),
      onClose: () => {
        this.ledger = undefined
        this.world.gild([])
      },
      colorOf: (publish) => this.setting.wrappingOf(publish.taskType),
      thumbnailOf: (publish) => this.thumbnailOf(publish),
      detailsOf: (publish) => fetchVersionDetails(session, snowGlobe.project, publish.id),
      statusColorOf: (status) => this.project.statusColors.get(status),
      // A version pointed at in the list lights up its workshop's buildings.
      onPoint: (publish) => this.world.outline(publish?.taskType ? this.growth.shapesOf(publish.taskType) : []),
    })
    // What was clicked stays gilded while its ledger is open, whatever else is pointed at meanwhile.
    this.world.gild(gilded)
    this.updateHud()
  }

  /** Name the buildings, let them be clicked, and bring in what moves. */
  private wake() {
    const { world } = this
    const { snowGlobe: place, canoe } = this.setting.site

    // What the player can point at: each says how it stands now, and opens its ledger.
    // While the day is replayed, what can be pointed at counts like its sign: what was published by the hour replayed.
    const today = () => {
      const snowGlobe = this.inView
      return { ...snowGlobe, publishes: snowGlobe.publishes.filter((publish) => publish.publishedAt < this.upTo) }
    }
    const targets = new Map<string, () => Target | undefined>()
    /**
     * Something at `hex` that holds some of the day's versions: `say` tells how many, a click opens its card.
     * `isThere` tells whether it stands there now: a lot answers only once its workshop has spread onto it.
     */
    const offer = (hex: { q: number; r: number }, name: string, holds: (publish: Publish) => boolean, say: (count: number) => string, isThere = () => true, onPick = () => {}, more = (): Pick<Target, 'shapes' | 'links' | 'height'> => ({}), isWorkshop = false, isPlace = true) => {
      targets.set(keyOf(hex), () => {
        if (!isThere()) return undefined
        const count = today().publishes.filter(holds).length
        // Every place opens, also with nothing of the span: its card still says what it is, what it made to date, who is there.
        // Clicked, what it is stays gilded while its ledger is open.
        const shown = more()
        return { hint: say(count), at: toWorld(hex), onClick: () => (this.openLedger(name, holds, toWorld(hex), isPlace, isWorkshop, shown.shapes), onPick()), ...shown }
      })
    }
    // The chapel in the middle of the plaza is the studio's own: it says the project's name, and opens on its summary.
    const { chapel, quarry, pad, review } = this.setting.site
    offer(place.studio, STUDIO, () => true, () => `${STUDIO} · ${this.project.name}`, undefined, undefined, () => ({ shapes: [chapel], height: STUDIO_HEIGHT }))
    // The warehouse, with its pile in front: it opens on the list of the day's versions, those still waiting included.
    // Pointed at, it is gilded as a workshop is, the whole of it: it says it can be opened.
    const [store, middle] = [toWorld(place.warehouse), toWorld(place.studio)]
    const warehouse = { name: 'warehouse', at: warehouseAt(place), turn: Math.atan2(middle.x - store.x, middle.z - store.z), size: 1 }
    offer(place.warehouse, 'Warehouse', () => true, (count) => {
      const waiting = this.inView.publishes.filter(({ id }) => this.waiting.has(id)).length
      return `Warehouse · ${this.counted(count - waiting)}${waiting ? ` · ${waiting} waiting` : ''}`
    }, undefined, undefined, () => ({ shapes: [warehouse], height: heightOf(warehouse.name) }), false, false)
    offer(place.tent, 'Review', (publish) => publish.inReview, (count) => {
      return `Review · ${this.counted(count)}`
    }, undefined, undefined, () => ({ shapes: [review], height: 2.6 }))
    offer(place.pad.spot, 'Ingest', (publish) => fateOf(publish, this.rules) !== 'delivered' && (arrivalOf(publish) === 'parachute' || !this.setting.site.snowGlobe.departments.has(publish.taskType ?? '')), (count) => `Ingest · ${this.counted(count)}`, undefined, undefined, () => ({ shapes: [pad] }))
    // A render with no workshop of its own comes down on the pad, as any version without one: the farm does not count it.
    offer(place.mill.spot, 'Farm', (publish) => fateOf(publish, this.rules) !== 'delivered' && arrivalOf(publish) === 'harvest' && this.setting.site.snowGlobe.departments.has(publish.taskType ?? ''), (count) => `Farm · ${this.counted(count)}`, undefined, undefined, () => ({ shapes: [quarry], height: QUARRY_HEIGHT }))
    // The deliveries: the canoe at its mooring and the boathouse on the bank, one place.
    const { boathouse } = this.setting.site
    for (const hex of [place.dock.spot, place.boathouse]) {
      offer(hex, 'Deliveries', (publish) => fateOf(publish, this.rules) === 'delivered', (count) => `Deliveries · ${this.counted(count)}`, undefined, undefined, () => ({ shapes: [boathouse], height: hex === place.boathouse ? heightOf(boathouse.name) : undefined }))
    }
    this.projection = new Projection(world, place)
    this.easels = new Easels(world)
    for (const [taskType, { spot, gate }] of place.departments) {
      // By the door, a little to one side of the way out, turned to the street.
      const [door, street] = [toWorld(spot), toWorld(gate)]
      const out = street.clone().sub(door).normalize()
      const at = door.clone().addScaledVector(out, EASEL_OUT).addScaledVector(new THREE.Vector3(-out.z, 0, out.x), EASEL_ASIDE)
      this.easels.stand(taskType, at, at.clone().add(out))
    }
    // The studio's plaque stands before the Studio's porch, a little to one side, once AYON has told what it has.
    void brandingOf(this.session).then((branding) => {
      if (this.hasLeft) return
      this.branding = branding
      const { at, turn } = this.setting.site.chapel
      const [front, aside] = [new THREE.Vector3(Math.sin(turn), 0, Math.cos(turn)), new THREE.Vector3(Math.cos(turn), 0, -Math.sin(turn))]
      plaqueOf(world, this.project.name, branding, at.clone().addScaledVector(front, PLAQUE_OUT).addScaledVector(aside, PLAQUE_ASIDE), turn)
      this.showSigns()
    })
    this.undo.push(
      () => this.easels.dispose(),
      forgetCards,
      () => this.projection.dispose(),
      () => this.thumbnails.forEach((image) => image?.close()),
    )
    // The review's plate stands low, before its stage, under the screen rather than over it.
    this.reviewPlate = world.label('', toWorld(place.tent, 0.3).lerp(toWorld(place.studio, 0.3), 0.25))
    this.project.departments.forEach(({ taskType }, nth) => {
      const { spot } = place.departments.get(taskType)!
      const roof = toWorld(spot, heightOf(buildingFor(this.project.departments.map((each) => each.taskType), nth)))
      this.roofs.set(taskType, roof)
      const above = roof.clone().setY(roof.y + 0.4)
      this.signs.set(taskType, world.label(taskType, above))
      // Its name waits for the camera to land.
      showName(this.signs.get(taskType)!, 0)
      // Its name said when pointed at, also while the sign shows only an icon.
      this.signs.get(taskType)!.title = taskType
      this.signSpots.set(taskType, above)
      const holds = (publish: Publish) => publish.taskType === taskType
      // Pointed at, a workshop says its name and one number; the rest is in its ledger.
      const say = (made: number) => {
        const toDate = this.madeToDate(taskType)
        return `${taskType} · ${toDate === undefined ? `${this.counted(made)} ${this.words}` : `${versions(toDate)} to date`}`
      }
      // A click on a workshop also takes the eye a little closer to it, beside its ledger.
      const closer = () => this.world.lookCloser(this.growth.middleOf(taskType), undefined, ledgerShare())
      // Pointed at, all the buildings of the workshop light up, wherever on its parcel the pointer is, and moving lines
      // show its place in the chain: from the workshops whose work it used, to those that used its work, over the span shown.
      const shapes = () => {
        const { publishes } = today()
        // The chain as the span tells it, and as the latest versions told it: the arcs show even on a day without versions.
        const suppliers = new Set([...publishes.filter(holds).flatMap((publish) => publish.inputs), ...(this.chain.get(taskType) ?? [])])
        const users = new Set([...publishes.filter((publish) => publish.inputs.includes(taskType)).map((publish) => publish.taskType ?? ''), ...[...this.chain].filter(([, used]) => used.has(taskType)).map(([user]) => user)])
        const others = (taskTypes: Set<string>) => [...taskTypes].filter((other) => other !== taskType && this.roofs.has(other))
        const link = (from: string, to: string) => ({ from: this.roofs.get(from)!, to: this.roofs.get(to)! })
        // As tall as its roof, which grows with it: a click on it is on the workshop.
        const height = this.roofs.get(taskType)!.y
        return { shapes: this.growth.shapesOf(taskType), links: [...others(suppliers).map((input) => link(input, taskType)), ...others(users).map((user) => link(taskType, user))], height }
      }
      offer(spot, taskType, holds, say, undefined, closer, shapes, true)
      // Its sign answers a click as its buildings do: its ledger, and the eye a little closer.
      const sign = this.signs.get(taskType)!
      this.world.clickable(sign, () => {
        this.openLedger(taskType, holds, this.growth.middleOf(taskType), true, true, this.growth.shapesOf(taskType))
        closer()
      })
      // Pointed at, or come to by the keyboard, it lights up its buildings, as they do themselves.
      // The light goes once neither the pointer nor the keyboard is on it.
      sign.onpointerenter = sign.onfocus = () => this.world.outline(this.growth.shapesOf(taskType))
      sign.onpointerleave = () => document.activeElement !== sign && this.world.outline([])
      sign.onblur = () => !sign.matches(':hover') && this.world.outline([])
      // The lots it spread onto answer as its own does, as high as the annex on them: what is behind a low annex can be clicked over it.
      place.yards.get(taskType)?.forEach((hex, lot) => offer(hex, taskType, holds, say, () => this.growth.spread(taskType) > lot, closer, () => ({ ...shapes(), height: shapes().height * ANNEXES[lot] }), true))
    })
    // What the pointer is over is worked out again only when it moves onto another hexagon, or the day changes.
    world.pick = (point) => {
      const key = keyOf(toHex(point))
      if (this.pointed?.key !== key) this.pointed = { key, target: targets.get(key)?.() }
      return this.pointed.target
    }

    // Each land shows its theme; birds wheel over the snow globe and ducks swim the canals.
    const lands = themeLands(world, this.roofs, this.setting.site.land, place)
    // The keyboard, as in any game on a computer (Escape is handled above): R replays, the space bar shows the whole snow globe again,
    // the arrows move a replay back or forth, D starts the showcase. Not while something is being typed or chosen.
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event)) return
      // On a button, the space bar is the button's; the arrows are the period menu's, moving through it.
      if (event.target instanceof HTMLButtonElement && (event.key === ' ' || (event.key.startsWith('Arrow') && event.target.closest('.spans')))) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const key = event.key.toLowerCase()
      // Any key but D hands the snow globe back from the showcase.
      if (key !== 'd' && showing) stopShowcase()
      if (key === 'r' && this.replaying === 0 && !this.history && this.stock) this.pickSpan(this.span)
      else if ((key === 'arrowleft' || key === 'arrowright') && (this.timelapse || this.history)) {
        const step = key === 'arrowleft' ? -ARROW_STEP : ARROW_STEP
        if (this.history) this.history.seek(Math.min(1, Math.max(0, this.history.elapsed / this.history.length + step)))
        else {
          const { at, lasts } = this.timelapse!
          this.seek(Math.min(1, Math.max(0, at / lasts + step)), this.timelapse!.paused !== undefined)
        }
      } else if (key === ' ') {
        event.preventDefault()
        if (this.ledger) dismissLedger()
        world.travelTo(this.setting.site.stage.centre, this.setting.site.stage.width, this.setting.site.width)
      } else if (key === 'd' && !event.repeat) showcase()
    }
    addEventListener('keydown', onKey)
    this.undo.push(() => removeEventListener('keydown', onKey))
    // D: the showcase, for a screen in the studio's hall. The eye goes from land to land, then the whole snow globe replays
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
    const showcase = () => {
      if (showing) return stopShowcase()
      const middles = [...lands.values()]
      let step = 0
      const next = () => {
        banner.textContent = `${this.project.name} · ${hourAt(Date.now())}`
        // Not for a tab nobody looks at; and the whole snow globe stays in view while its day is replayed.
        if (document.hidden || this.replaying) return
        if (this.ledger) dismissLedger()
        // Each land in turn, then the whole snow globe, which replays its day if it is not already.
        if (step % (middles.length + 1) < middles.length) world.lookCloser(middles[step % (middles.length + 1)], 0.6)
        else {
          world.travelTo(this.setting.site.stage.centre, this.setting.site.stage.width, this.setting.site.width)
          if (!this.replaying && this.snowGlobe.publishes.length > 1) this.replayDay()
        }
        step++
      }
      next()
      showing = window.setInterval(next, SHOWCASE_STEP_MS)
      // A screen in a hall needs no tools: they fade away until the showcase stops.
      document.body.classList.add('showcase')
      // A banner says which snow globe this is, and the time, as a hall's screen should.
      document.body.append(banner)
      addEventListener('pointerdown', stopShowcase)
      announce('Showcase: the lands in turn, then the day replayed. Press D or touch anything to stop.')
    }
    this.undo.push(stopShowcase)
    letBirdsFly(world, toWorld(place.studio), place.reach * 2)
    letDucksSwim(world, place.canals)

    this.harbour = new Harbour(world, canoe, downriver(this.setting.site.land, place.dock.spot, CANOE_TRIP).filter((hex) => this.setting.site.land.tiles.has(keyOf(hex)) && outOf(this.setting.site.dome, toWorld(hex)) < this.setting.site.dome.ground - CANOE_SHORT).map((hex) => toWorld(hex, WATER_LEVEL)))
    // What the map lent is given back as it was, for another span: the canoe at its mooring, the Studio at its own height, the light of the real hour.
    this.undo.push(() => this.harbour.leaveOff(), () => this.releaseLight(), () => (this.history = undefined))
    world.onFrame(() => this.followClock())
    this.chimneys = new Chimneys(world, this.roofs.size)
    this.windows = new Windows(world)
    // In December, a lit Christmas tree stands on the free side of the plaza, on the way to the review.
    if (seasonOf(new Date()) === 'christmas') {
      const forecourt = neighbours(place.studio).find((hex) => distance(hex, place.tent) === 1) ?? place.studio
      christmasTree(world, toWorld(forecourt).lerp(toWorld(place.studio), 0.3))
    }
    // A full pile is carted off into the warehouse.
    this.stock = new Stock(world, place)
    // The plaza is a holding area: what came in waits there a while, then goes into the warehouse by itself, all that
    // is due at once. Out of sight, it goes without being seen.
    let checkedAt = 0
    world.onFrame((seconds) => {
      if (seconds - checkedAt < 0.5) return
      checkedAt = seconds
      const now = Date.now()
      const due = [...this.waiting].filter(([, at]) => now - at >= HOLD_MS).map(([id]) => id)
      if (!due.length) return
      for (const id of due) this.waiting.delete(id)
      const colors = this.inView.publishes.filter(({ id }) => due.includes(id)).map(({ taskType }) => this.setting.wrappingOf(taskType))
      if (colors.length && !document.hidden) carryIn(this.setting, colors)
      this.stockUp()
    })
    // A workshop's sign, sparks and zipline follow the top of its building as it grows.
    this.growth = new Growth(world, this.setting.site.workshops, (taskType, top) => {
      this.roofs.get(taskType)?.copy(top)
      this.signSpots.get(taskType)?.copy(top).setY(top.y + 0.4)
    })
    this.undo.push(() => this.growth.undo())
    // The ziplines' cables are strung for good, from each roof as it grows.
    stringCables(this.setting)
    // What the director's camera shows: the workshops, built ones only, those that made the most in the span first;
    // the chapel, the plaza and its warehouse, the river.
    const { site } = this.setting
    const madeOf = () => {
      const made = new Map<string, number>()
      for (const { taskType } of this.inView.publishes) if (taskType) made.set(taskType, (made.get(taskType) ?? 0) + 1)
      return made
    }
    this.world.script = {
      workshops: () => {
        const made = madeOf()
        return [...this.roofs]
          .filter(([, roof]) => roof.y > 0.5)
          .sort(([one], [other]) => (made.get(other) ?? 0) - (made.get(one) ?? 0))
          .map(([taskType, roof]) => ({ name: taskType, at: this.growth.middleOf(taskType).setY(roof.y / 2), caption: made.has(taskType) ? versions(made.get(taskType)!) : undefined, apps: this.appsOf(taskType) }))
      },
      chapel: { name: this.snowGlobe.project, at: site.chapel.at.clone().setY(0.6), caption: `${this.roofs.size} workshops` },
      plaza: () => ({ name: 'Warehouse', at: warehouseAt(site.snowGlobe).setY(0.3), caption: versions(this.inView.publishes.length) }),
      river: downriver(site.land, site.snowGlobe.dock.spot, 7).map((hex) => toWorld(hex, WATER_LEVEL)),
      // The review's screen, when a version is on it: the picture is the shot.
      screen: () => {
        const publish = this.history ? undefined : this.onTheScreen()
        if (!publish || !this.thumbnails.get(publish.id)) return undefined
        return { name: publish.name, at: site.review.at.clone().setY(SCREEN_HEIGHT), caption: `In review · ${[publish.folderPath, publish.taskType].filter(Boolean).join(' · ')}`, facing: site.review.turn }
      },
    }
    this.undo.push(() => (this.world.script = { workshops: () => [], river: [] }))
    // The secrets: fireworks for who types the code, and now and then a fox in the streets.
    this.undo.push(
      watchSecret(() => {
        fireworks(world, toWorld(place.studio))
        announce('You found a secret: fireworks over the studio!')
      }),
      letFoxesRoam(world, this.setting.site.land, place),
    )
    // Who is in review stands between the plaza and the screen, facing it.
    const atReview = { spot: neighbours(place.tent).sort((one, other) => distance(one, place.studio) - distance(other, place.studio))[0], gate: place.tent }
    // The reviewers stand on the review's stage, where they are over it: its place in the review's own space, at its scale.
    const [tent, towardsStudio] = [toWorld(place.tent), toWorld(place.studio).sub(toWorld(place.tent)).normalize()]
    const onStage = (at: THREE.Vector3) => {
      const offset = at.clone().sub(tent)
      const [along, across] = [offset.dot(towardsStudio), Math.abs(offset.x * towardsStudio.z - offset.z * towardsStudio.x)]
      const isOn = Math.abs(along - STAGE.z * REVIEW_SCALE) <= (STAGE.depth * REVIEW_SCALE) / 2 && across <= (STAGE.width * REVIEW_SCALE) / 2
      return isOn ? STAGE.height * REVIEW_SCALE : 0
    }
    this.inhabitants = new Inhabitants(world, (taskType) => (taskType === AT_REVIEW ? atReview : place.departments.get(taskType)), (taskType) => this.setting.wrappingOf(taskType === AT_REVIEW ? null : taskType), onStage)
    // The signs show at once, also on a day without a version yet.
    this.showLife()
    this.updateHud()
    // The names of the workshops show for a while, then only from close (or with a layer of the map): the map speaks by itself.
    // Each comes and goes on its own, little by little, the farthest from the camera first: never all at once.
    // Seen whole from outside, the globe is an object: its names wait for the camera to come down into the snowglobe.
    let landedAt: number | undefined
    world.onFrame((seconds) => {
      if (!world.isArriving) landedAt ??= seconds
      const eye = world.camera.position
      const far = [...this.signSpots.values()].map((spot) => spot.distanceTo(eye))
      const [nearest, farthest] = [Math.min(...far), Math.max(...far)]
      let nth = 0
      for (const taskType of this.signSpots.keys()) {
        const distance = far[nth++]
        const nearness = farthest > nearest ? (farthest - distance) / (farthest - nearest) : 1
        // Coming down, the names fade in one by one; landed, they linger a while, then show only from close.
        const shown = landedAt === undefined ? nameArriving(world.arrived, nearness) : Math.max(nameShown(distance, world.homeDistance), nameLingers(seconds - landedAt, nearness))
        showName(this.signs.get(taskType)!, shown)
      }
    })
    if (!isHintTold) announce('Point at anything to learn more; point at the clock for the keys.')
    isHintTold = true
  }

  /** A snow globe nobody touched for a while, where nothing is being published, shows its day again: something to watch on a screen left open. */
  private replayIfAlone() {
    const isAlone = Date.now() - this.lastStirAt > ALONE_MS
    if (!isAlone || this.replaying || this.ledger || document.hidden || this.snowGlobe.publishes.length < 2) return
    this.lastStirAt = Date.now()
    this.replayDay()
  }

  /** See the day again from its start: the pile empties, and the versions of the day come in once more. */
  private replayDay() {
    // The clock of a replay has run out, its last boxes still on their way: it says so rather than nothing.
    if (this.replaying && !this.timelapse) return warn('The last boxes of the replay are still on their way.')
    if (this.replaying || this.history) return
    // The day was seen through once: leaving in the middle of seeing it again must not forget that.
    this.rememberSeen()
    clearFeed()
    this.stocked.clear()
    this.waiting.clear()
    this.stockUp()
    // The whole day, not only the folder looked at: what is outside it goes straight back to the pile.
    this.showArrivals(this.snowGlobe.publishes, 'again')
    this.updateHud()
  }

  /** A version has come in: the pile shows those of the day, in the folder the view is narrowed to. */
  private stockUp(publish?: Publish, isSeen = false, isWaiting = isSeen) {
    if (publish && isSeen) {
      // The reward of a version seen arriving as it is made: a +1 in its department's colour rises from the pile.
      this.world.float('+1', toWorld(this.setting.site.snowGlobe.stock, 2.4), this.setting.wrappingOf(publish.taskType))
    }
    if (publish) this.stocked.add(publish.id)
    // Seen coming in, it waits on the plaza a while; else it went into the warehouse already.
    if (publish && isWaiting) this.waiting.set(publish.id, Date.now())
    const waiting = this.inView.publishes.filter(({ id }) => this.waiting.has(id) && this.stocked.has(id))
    this.stock?.show(this.history ? [] : waiting.map(({ taskType }) => this.setting.wrappingOf(taskType)))
  }

  /**
   * Every workshop says how many versions of the day are its own, and how many were sent back.
   * The tent, the mill and the canoe wear their counts: once AYON has told the day.
   * While the day is replayed, the workshops and the mill count what was published by the hour replayed, and nothing
   * says yet what became of the versions, sent back, in review or delivered: that has no hour, and is for the end.
   */
  private showSigns() {
    this.signsShownAt = Date.now()
    this.pointed = undefined
    const snowGlobe = this.inView
    const publishes = snowGlobe.publishes.filter((publish) => publish.publishedAt < this.upTo)
    const isOver = this.areFatesTold
    const { inReview } = tallyOf(publishes, this.rules)
    if (this.isTold) {
      const isLive = inReview > 0 && Date.now() < this.reviewLiveUntil
      // The review's plate shows only while reviewers are at work: how many are in review is told when it is pointed at.
      writePlate(this.reviewPlate, 'Review · live', 1)
      this.reviewPlate.hidden = !(isOver && isLive)
      // What is in review is told at the end of a replay: until then, the screen shows what it showed.
      if (isOver && !this.history) this.showScreen(inReview, isLive)
      else if (this.history) this.projection.show(undefined)
    }
    this.hosts = hostsByTask(this.workfiles)
    // The sessions are of now: none is shown while the clock of a replay runs.
    const sessions = this.timelapse ? new Map<string, Sitting[]>() : openSessions(this.workfilesInView, Date.now())
    // The more a workshop ever made, the larger it is drawn, on more lots: the whole project's versions, by the hour replayed.
    // A workshop that grows while one watches live is news, greeted on its new parcel; not on arriving, nor during a replay.
    const grown = (taskType: string, lots: number, count: number) => {
      if (!this.isGrowthTold || this.timelapse) return
      announce(`The ${taskType} workshop grows onto ${lots} lots: ${versions(count)} to date.`)
      this.world.float('▲', this.growth.middleOf(taskType).setY(2.4), this.setting.wrappingOf(taskType))
    }
    // While the history plays, each workshop is as it was then, not built before its first version.
    // Otherwise, until AYON has counted, the workshops stay as they are.
    if (this.history) this.growth.show(this.history.counts, grown, true)
    else if (this.madeBefore) this.growth.show(new Map([...this.signs.keys()].map((taskType) => [taskType, this.madeToDate(taskType)!])), grown)
    // The growth seen while the history plays is the history's: it tells it itself.
    this.isGrowthTold = this.isTold && !!this.madeBefore && !this.history
    const cut = this.isCut ? '+' : ''
    const { layer } = this
    // What each workshop counts for the layer shown, and the colour its ground is lit in, if any.
    for (const [taskType, sign] of this.signs) {
      const ofIt = publishes.filter((publish) => publish.taskType === taskType)
      const made = ofIt.length
      // What was sent back, or is in review, is told once the day's fates are known: during a replay, not yet.
      const sentBack = isOver ? ofIt.filter((publish) => fateOf(publish, this.rules) === 'sentBack').length : 0
      const inReview = isOver ? ofIt.filter((publish) => publish.inReview).length : 0
      const value = layer === 'sentBack' ? sentBack : layer === 'review' ? inReview : made
      const heat = heatFor(made, SPANS[this.span].days)
      // While the history plays, the snow globe is as it was then: nothing of today shows on it.
      const color = !value || this.history ? undefined : layer === 'activity' ? HEAT_COLORS[heat - 1] : layer === 'sentBack' ? SENT_BACK_COLOR : layer === 'review' ? REVIEW_COLOR : undefined
      this.growth.light(taskType, color)
      // Where work was sent back, a repair site stands by the workshop: told with the day's fates, never in the history.
      this.growth.mend(taskType, this.history ? 0 : sentBack)
      // Someone at work there now: its door glows warm, as a lit window.
      const { spot, gate } = this.setting.site.snowGlobe.departments.get(taskType)!
      this.windows.set(taskType, toWorld(spot, 0.45).lerp(toWorld(gate, 0.45), 0.4), !this.history && !!sessions.get(taskType)?.length)
      writeSign(sign, { name: taskType, color: this.setting.wrappingOf(taskType), made, value, isBusy: !!sessions.get(taskType)?.length, sentBack, isCut: !!cut, apps: this.appsOf(taskType) })
      // On its easel, the picture of the latest version it made: asked for once a version.
      const latest = ofIt.at(-1)
      if (latest && !this.history && !this.easels.shows(taskType, latest.id)) {
        this.easels.show(taskType, latest.id, null)
        void this.pictureOf(latest).then((image) => !this.hasLeft && this.easels.shows(taskType, latest.id) && this.easels.show(taskType, latest.id, image))
      }
      // While the history plays, the signs, which say today, give way to it.
      sign.hidden = !!this.history
    }
    // The whole count, also of versions of no workshop; what became of the versions is told at the end of a replay.
    const tally = tallyOf(publishes, this.rules)
    const fate = (count: number) => (isOver ? ` · ${count}${cut}` : ' · told at the end of the replay')
    showLegend(
      this.history
        ? ''
        : layer === 'activity'
        ? `Activity · versions ${this.words}${this.where()}`
        : layer === 'sentBack'
          ? `Retakes: versions set to ${this.rules.sentBackStatuses.join(', ') || 'a retake status'} ${this.words}${this.where()}${fate(tally.sentBack)}`
          : layer === 'review'
            ? `In review, of the versions published ${this.words}${this.where()}${fate(tally.inReview)}`
            : '',
    )
  }

  /**
   * The review screen shows the version the reviewers last acted on, else the latest in review: its thumbnail
   * when AYON has one, else its name on the colour of its department. Each thumbnail is asked for once.
   */
  private showScreen(inReview: number, isLive: boolean) {
    const publish = this.onTheScreen()
    if (!publish) return this.projection.show(undefined)
    // Asked once; until it comes, the screen shows the version's name on its colour.
    void this.thumbnailOf(publish)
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
    const snowGlobe = this.inView
    // People wear their name only: colleagues are not ranked. While the history plays, nobody of today is there, nor today's smoke.
    this.inhabitants.update(this.history ? new Map() : whereabouts(snowGlobe, now, IDLE_AFTER_MS))
    this.showSigns()
    this.stockUp()
    const counts = this.history ? new Map<string, number>() : publishCounts(snowGlobe, now, SMOKE_WINDOW_MS)
    for (const [taskType, roof] of this.roofs) {
      this.chimneys.set(taskType, roof, Math.min(1, (counts.get(taskType) ?? 0) / THICKEST_SMOKE))
    }
  }

  private onChange(changes: Change[]) {
    const fresh = changes.filter((change) => change.kind === 'new').map((change) => change.publish)
    // Known before the day is shown: its replay already says whether AYON cut it short.
    if (!this.isTold) this.isCut = this.snowGlobe.publishes.length >= MOST_PUBLISHES
    // Cut short, the span's oldest versions are not told: the workshops count all those up to the oldest told instead.
    // AYON gives the time to the microsecond, the page to the millisecond: all of that millisecond is counted, less those told.
    if (!this.isTold && this.isCut) {
      const oldest = this.snowGlobe.publishes[0].publishedAt
      void this.countUpTo('lt', oldest + 1, this.snowGlobe.publishes.filter((publish) => publish.publishedAt === oldest))
    }
    if (this.isTold) this.showArrivals(fresh, 'news')
    else this.showDay(fresh)
    if (!this.isTold && !this.snowGlobe.publishes.length) announce(this.span === 'live' ? 'No version yet today: the first publish wakes the snowglobe.' : `No version ${this.words}.`)
    // A quiet day: as the camera comes down, a few example boxes show how the snow globe works.
    if (!this.isTold && !this.snowGlobe.publishes.length && this.span === 'live') this.showExamples()
    // Over a long span, AYON is asked for no more than its latest versions at once: said, not hidden.
    if (!this.isTold && this.isCut) warn(`Only the latest ${MOST_PUBLISHES} versions ${this.words} are shown.`)
    const isFirst = !this.isTold
    this.isTold = true
    // The bar of time stops saying that it waits.
    if (isFirst) this.updateHud()
    const live = fresh.filter((publish) => isLive(publish.publishedAt, Date.now()) && inFolder(publish, this.folders))
    if (live.length) this.lastStirAt = Date.now()
    for (const publish of live) {
      const told = fateOf(publish, this.rules) === 'delivered' ? `${publish.name} was delivered` : `${publish.author} published ${publish.name}`
      announce(told, this.showing(publish), undefined, this.lights(publish))
      // A few version numbers are worth a word.
      const note = versionNote(publish.name)
      if (note) announce(`${publish.name}: ${note}`, this.showing(publish), undefined, this.lights(publish))
    }
    // A live version that makes a moment of the day is told as one, too: unless a replay is on its way to telling it.
    const made = this.timelapse ? [] : this.moments().filter(({ id }) => live.some((publish) => publish.id === id))
    if (made.length) announce(made.map(({ text }) => text).join(' · '))

    for (const { kind, publish } of changes) {
      const isAct = kind === 'statusChanged' || kind === 'commented'
      if (!isAct || !inFolder(publish, this.folders)) continue
      if (publish.inReview) {
        this.reviewLiveUntil = Date.now() + REVIEW_QUIET_MS
        // What the reviewers just acted on is what is on the screen.
        this.onScreen = publish.id
      }
      // A hidden tab shows nothing; a version that just arrived is already on its way in.
      if (document.hidden || fresh.includes(publish)) continue
      announce(newsOf(kind, publish, this.rules), this.showing(publish), undefined, this.lights(publish))
      // A delivery left by canoe when it was published: a new status on it does not send the canoe off again.
      const isSentBack = fateOf(publish, this.rules) === 'sentBack'
      if (kind === 'statusChanged' && isSentBack) showFate(this.setting, 'sentBack', publish.taskType, this.harbour, { name: publish.name, onOpen: this.showing(publish), picture: () => this.thumbnailOf(publish) })
      // Any new status rises over its workshop as a small flag of its colour in AYON: what became of the work, at a glance.
      // A status the project gives no colour raises none.
      const color = this.project.statusColors.get(publish.status)
      // Not over a box already going back: one sign of it is enough.
      if (kind === 'statusChanged' && color && !isSentBack && this.roofs.has(publish.taskType ?? '')) {
        this.world.float('⚑', this.growth.middleOf(publish.taskType!).setY(2.4), color)
      }
      // A comment on a version in review rises as a speech bubble over the review's screen.
      if (kind === 'commented' && publish.inReview) this.world.float('“…”', toWorld(this.setting.site.snowGlobe.tent, 2.2), this.setting.wrappingOf(publish.taskType))
    }
    this.updateHud()
    this.showLife()
    // Whoever just published jumps for joy.
    for (const publish of live) this.inhabitants.cheer(publish.author)
  }

  /** While the day is replayed, its bar says the hour replayed, and what was published by the end of that minute. */
  private showClock() {
    const hour = clockIn(this.span, this.upTo - 1)
    // Written only when the minute changes.
    if (hour === this.shownClock) return
    this.shownClock = hour
    const published = this.inView.publishes.filter((publish) => publish.publishedAt < this.upTo).length
    // An open ledger counts by the hour replayed too, twice a second at most: its list is rebuilt each time.
    if (this.ledger && Date.now() - this.ledgerFilledAt > 500) this.refillLedger()
    showReplayClock(hour, `${this.counted(published)} published by ${hour}${this.where()}`)
    // The signs follow the clock four times a second at most: a fast replay passes many minutes a second.
    if (Date.now() - this.signsShownAt > SIGNS_EVERY_MS) this.showSigns()
  }

  /** When the signs were last written. */
  private signsShownAt = 0

  /** While a day is replayed, the light and the replay bar follow its clock; then the real hour takes over again. */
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
      // Held to the end, then let go: no box is left to arrive and end the replay, so it ends here.
      if (!this.replaying && this.isVerdictDue) return this.endReplay()
      return this.showSigns()
    }
    this.upTo = minuteEndOf(clock)
    this.world.setHour(hourOf(clock))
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
    return this.span !== 'live' || this.folders.length || this.isCut ? [] : momentsOf(this.snowGlobe.publishes)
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
    this.world.setHour(hourOf(Date.now()))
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
    const sentBack = publishes.filter((publish) => fateOf(publish, this.rules) === 'sentBack')
    const sentBackFrom = [...new Set(sentBack.map((publish) => publish.taskType))].filter((taskType) => this.signs.has(taskType ?? ''))
    sentBackFrom.forEach((taskType, nth) => this.world.after(nth * VERDICT_MS, () => showFate(this.setting, 'sentBack', taskType, this.harbour)))
    // The canoe leaves once the verdict is played; then the signs tell it.
    this.world.after(sentBackFrom.length * VERDICT_MS, () => {
      if (delivered) this.harbour.sail(GOLD, `${delivered}${this.isCut ? '+' : ''} delivered`)
      this.tellFates()
    })
  }

  /** What became of the day's versions shows again: on the signs and the plates. */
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
    // Since the start, the history of the snow globe plays instead of the day: today's versions are in the pile already.
    if (this.isFromTheStart) {
      for (const publish of day) this.stocked.add(publish.id)
      this.stockUp()
      return void this.playHistory()
    }
    // What the player last saw counts for today only: another span is replayed whole.
    const seen = this.span === 'live' ? recall()[this.snowGlobe.project] : undefined
    const isNew = (publish: Publish) => publish.publishedAt > (seen?.upTo ?? 0)
    for (const publish of day) if (!isNew(publish)) this.stocked.add(publish.id)
    const news = day.filter(isNew)
    if (seen) announce(news.length ? `Since your last look at ${hourAt(seen.at)}: ${versions(news.length)}` : `Nothing new since your last look at ${hourAt(seen.at)}.`)
    this.showArrivals(news, 'day')
  }

  /**
   * The history of the snow globe since its first version, played as a replay of its whole life: each version known of each
   * workshop's beginnings, up to its 200th, in order, the long quiet stretches between them squeezed away. Workshops are
   * built with their first version and grow onto more lots at their 25th and 200th; boxes leave them for the plaza.
   * AYON is asked for those dates only, each time: a workshop under its 200th version may have published since.
   */
  private async playHistory() {
    const taskTypes = this.project.departments.map(({ taskType }) => taskType)
    const firsts = await fetchFirstVersions(this.session, this.snowGlobe.project, taskTypes, LOT_STEPS.at(-1)!).catch(() => undefined)
    // Left meanwhile, or the day replayed instead (as from the showcase): no history over it.
    if (this.hasLeft || this.timelapse) return
    if (!firsts) return warn('The history of the snow globe could not be read.')
    const moments = [...firsts].flatMap(([taskType, times]) => times.map((at, nth) => ({ at, taskType, count: nth + 1 }))).sort((one, other) => one.at - other.at)
    if (!moments.length) return announce('No version yet: the snow globe is still to be built.')
    // Squeezed as a day is: a long gap counts for a few minutes only.
    const course = courseOf(moments.map(({ at }) => at), moments.at(-1)!.at + 1)
    const total = course.marks.at(-1) || 1
    // A snow globe of few versions has a short history.
    const length = replayLength(moments.length, HISTORY_MS)
    const delays = moments.map((_, nth) => (course.marks[nth] / total) * length)
    // Only so many boxes walk to the plaza: the others are counted all the same.
    const oneIn = Math.ceil(moments.length / MOST_WALKED)
    const isMilestone = (count: number) => count === 1 || LOT_STEPS.includes(count)
    const history = { moments, next: 0, elapsed: 0, length, shown: '', speed: 1, isPaused: false, counts: new Map<string, number>(), seek: (fraction: number) => seekTo(fraction, history.isPaused) }
    this.history = history
    this.isGrowthTold = false
    const dateOf = (time: number) => new Date(time).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })
    /** A box of the history leaves its workshop as a version of the day would: on its road, its raft, its parachute. */
    const walk = (taskType: string, count: number) => {
      const version = { taskType, machine: null, host: null, inputs: [], name: `${taskType} · version ${count}` }
      showArrival(this.setting, arrivalOf(version), version, true, () => {})
    }
    /** The snow globe up to its first `upTo` moments; those newly passed while it plays are seen happening. */
    const reach = (upTo: number, isSeen: boolean) => {
      // Going back, the counts start again from nothing.
      if (upTo < history.next) [history.counts, history.next] = [new Map(), 0]
      let hasGrown = false
      for (let nth = history.next; nth < upTo; nth++) {
        const { at, taskType, count } = moments[nth]
        history.counts.set(taskType, count)
        hasGrown ||= isMilestone(count)
        if (!isSeen) continue
        if (nth % oneIn === 0) walk(taskType, count)
        if (isMilestone(count)) {
          announce(`${dateOf(at)} · The ${taskType} workshop ${count === 1 ? 'opens' : `reaches ${versions(count)}`}`, undefined, at, this.lights({ taskType }))
          this.world.float('▲', this.growth.middleOf(taskType).setY(2.4), this.setting.wrappingOf(taskType))
        }
      }
      history.next = upTo
      // Written only when it changes: not at every frame.
      const told = dateOf(replayedTime(course, history.elapsed, length))
      if (`${told}|${upTo}` !== history.shown) showReplayClock(told, `${versions(upTo)} of the first versions of the workshops`)
      history.shown = `${told}|${upTo}`
      // The signs give way to the history: only a workshop that opens or grows changes the snowglobe.
      if (hasGrown) this.showSigns()
    }
    /** How many moments are due by a time into the history: found by halves. */
    const dueBy = (elapsed: number) => {
      let [low, high] = [0, delays.length]
      while (low < high) {
        const middle = (low + high) >> 1
        if (delays[middle] <= elapsed) low = middle + 1
        else high = middle
      }
      return low
    }
    const seekTo = (fraction: number, isHeld: boolean) => {
      history.elapsed = fraction * length
      history.isPaused = isHeld
      moveTimeline(fraction)
      reach(dueBy(history.elapsed), false)
      this.showSigns()
      if (!isHeld && fraction >= 1) this.endHistory()
    }
    offerTimeline({
      onSeek: seekTo,
      onSpeed: (speed) => (history.speed = speed),
      onPause: (isPaused) => (history.isPaused = isPaused),
      // On the rail, the moments the snow globe changed: a workshop opening or growing.
      versions: moments.flatMap(({ taskType, count }, nth) => (isMilestone(count) ? [{ at: delays[nth] / length, color: this.setting.wrappingOf(taskType), name: `${taskType} · ${versions(count)}`, taskType }] : [])),
      onPoint: (taskType) => this.world.outline(taskType ? this.growth.shapesOf(taskType) : []),
      days: [],
      hourAt: (fraction) => dateOf(replayedTime(course, fraction * length, length)),
    })
    this.updateHud()
    // At its very start, the snow globe is bare at once: its workshops do not shrink away before rising.
    this.growth.show(history.counts, undefined, true, true)
    reach(0, false)
    this.showSigns()
    const stop = this.world.onFrame((_seconds, delta) => {
      if (this.history !== history) return stop()
      // A hidden tab waits: a history is to be seen.
      if (history.isPaused || document.hidden) return
      history.elapsed = Math.min(length, history.elapsed + delta * 1000 * history.speed)
      reach(dueBy(history.elapsed), true)
      moveTimeline(history.elapsed / length)
      if (history.elapsed >= length) this.endHistory()
    })
  }

  /** The history has played: the snow globe is today's, live. */
  private endHistory() {
    if (!this.history) return
    // Today comes back: its people, its smoke, its pile.
    // Without the count to date from AYON, the snow globe stays as its history left it, every workshop built.
    if (!this.madeBefore) this.growth.show(this.history.counts)
    this.history = undefined
    // The snow globe of today, after its history, is no growth seen live.
    this.isGrowthTold = false
    offerTimeline()
    this.world.outline([])
    this.updateHud()
    this.showLife()
  }

  /**
   * New publishes are drawn as boxes: at once when live, in a quick replay when they are from earlier today.
   * `as` says what `fresh` is: the 'day' as AYON first tells it, the day seen 'again' on request, or 'news'.
   */
  private showArrivals(fresh: Publish[], as: 'day' | 'again' | 'news') {
    const now = Date.now()
    // Seen again on request, even a version of this very minute is no news.
    const isOld = (publish: Publish) => as === 'again' || !isLive(publish.publishedAt, now)
    // After a big day, only one version in so many is walked to the Studio: the others go straight to the pile.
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
      onPause: (isPaused) => this.hold(isPaused),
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
    // Seen coming in, live or replayed, a box waits on the plaza; the reward of a +1 is for one seen live.
    const arrive = (isSeen: boolean, isWaiting = isSeen) => {
      if (round !== undefined && round !== this.round) return
      this.stockUp(publish, isSeen, isWaiting)
      if (round !== undefined && --this.replaying === 0) this.endReplay()
    }
    // While the history plays, today's versions go straight to the pile: their workshops are not built yet.
    const isSeen = isWalked && !document.hidden && inFolder(publish, this.folders) && !this.history
    if (!isSeen) return arrive(false)
    // Whatever goes wrong setting it off, the version is counted in: a replay must end.
    try {
      const about = { about: [publish.folderPath, publish.taskType].filter(Boolean).join(' · '), picture: () => this.thumbnailOf(publish), card: () => this.pictureOf(publish) }
      // A delivery made by Batch Delivery leaves by canoe at once; a replay's deliveries leave together at its end.
      if (fateOf(publish, this.rules) === 'delivered') {
        if (!isReplayed) showFate(this.setting, 'delivered', publish.taskType, this.harbour, { name: publish.name, onOpen: this.showing(publish), picture: () => this.thumbnailOf(publish) })
        return arrive(false)
      }
      showArrival(this.setting, arrivalOf(publish), publish, isReplayed, () => arrive(!isReplayed, true), this.showing(publish), about)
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

  /** The player paused the replay, or let it go on: from where it is, nothing else moves. */
  private hold(isPaused: boolean) {
    const timelapse = this.timelapse
    if (!timelapse) return
    if (isPaused) timelapse.paused = timelapse.at
    else {
      timelapse.paused = undefined
      timelapse.from = Date.now() - timelapse.at / timelapse.speed
    }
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
    // A jump in time is no time passing: what had come in is in the warehouse already.
    this.waiting.clear()
    this.replaying = timelapse.queue.length - timelapse.next
    timelapse.told = this.upTo = minuteEndOf(replayedTime(timelapse.course, elapsed, timelapse.lasts))
    this.shownClock = ''
    this.stockUp()
    this.showClock()
    // Held still, the clock would not show the signs again: they show where the replay now is.
    this.showSigns()
    if (!this.replaying && !isHeld) this.endReplay()
  }
}
