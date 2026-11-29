import * as THREE from 'three'
import { appMark, type App } from '../hud/sign'
import { nextSight } from '../model/view'
import { isStill } from './stillness'
import type { Traveller, World } from './world'

/**
 * The cinematic mode, for a screen on a wall: a director takes the camera and cuts from shot to shot, as a film would.
 * The snow globe whole, a workshop from close, a lane at the height of the passers-by, the river, the plaza, the chapel:
 * each a short slow move, and between two of them, whatever sets off across the snow globe, followed for a while.
 * Kept apart from the world, so that it can be told otherwise without touching the camera's own code.
 */

/** A place the director may cut to: what it is called, where it stands, what its card says. */
export interface Sight {
  name: string
  at: THREE.Vector3
  caption?: string
  /** The applications at work there: their marks on the card. */
  apps?: App[]
  /** The side it faces, as a heading: the camera stands before it. */
  facing?: number
}

/** What the director can show of the snow globe: told by the snow globe, asked again at each shot. */
export interface Script {
  /** The workshops, those that made the most first. */
  workshops: () => Sight[]
  chapel?: Sight
  plaza?: () => Sight
  /** The review's screen, while it shows the picture of a version: none otherwise. */
  screen?: () => Sight | undefined
  /** The river, from upstream to downstream, along the snowglobe. */
  river: THREE.Vector3[]
}

/** Where a shot holds the camera at a moment of it: looking at `target`, from `heading`, `tilt` from the vertical, `distance` (a share of the home view's) away. */
interface Pose {
  target: THREE.Vector3
  heading: number
  tilt: number
  distance: number
}

interface Shot {
  kind: 'whole' | 'workshop' | 'lane' | 'river' | 'plaza' | 'chapel' | 'screen' | 'box'
  seconds: number
  /** The pose at `t`, from 0 to 1 of the shot, `delta` seconds after the last. */
  at: (t: number, delta: number) => Pose
  caption?: { title: string; line?: string; apps?: App[]; picture?: () => Promise<ImageBitmap | null> }
  /** Whether the shot has nothing more to show: what it followed has arrived. */
  isDone?: () => boolean
  /** The shot of a delivery's canoe on the river: no other canoe cuts in on it. */
  isAfloat?: boolean
}

/** Left alone this long, mouse and keys untouched, the snow globe plays as a screen saver. */
const ALONE_MS = 60_000
/** A cut dips to the dark of the room and back: this long down (as #dip in hud.css says), and up again more slowly. */
const DIP_DOWN_MS = 320
/** What sets off may interrupt a shot this long after it started, not before: the eye has time to settle. */
const SETTLED_S = 3
/** A box is followed this long at most; once it has arrived, the shot stays on it this long. */
const [BOX_MOST_S, BOX_AFTER_S] = [8, 1.5]
/**
 * A delivery is one story told whole: its cart is followed from the warehouse to the mooring however long it takes, up
 * to this; the shot then waits there, at most this long, for the canoe to be loaded, and the canoe is followed out.
 */
const [DELIVERY_MOST_S, LOADING_MOST_S] = [60, 8]
/** Where a delivery's cart sets off from, as its traveller says. */
const DELIVERY_FROM = 'Warehouse'
/** The shots between two boxes come in this order; a workshop between each two of the others. */
const ROUND: Shot['kind'][] = ['whole', 'workshop', 'screen', 'lane', 'workshop', 'river', 'workshop', 'plaza', 'screen', 'workshop', 'chapel', 'workshop']
/** The camera's tilt from the vertical: as the player sees the map, from rather low, from the height of the passers-by. */
const [HIGH, LOW, LOWEST] = [0.72, 1.0, 1.12]

/** A delivery under way on the river, as the harbour names it, is shown from this tilt and distance. */
const AFLOAT = { from: 'Deliveries', tilt: 0.6, distance: 0.26 }

const ease = (t: number) => t * t * (3 - 2 * t)
const lerp = THREE.MathUtils.lerp

export class Director {
  isOn = false
  /** Told each time the mode starts or ends, also when the player's hand ends it. */
  onChange: (isOn: boolean) => void = () => {}

  private shot?: Shot
  private since = 0
  private turn = 0
  /** The kinds of the last two shots, the latest first. */
  private recent: (Shot['kind'] | undefined)[] = []
  private readonly visited = new Map<string, number>()
  private visits = 0
  private readonly shownFrom = new Map<string, number>()
  private isDipping = false
  /** How many cuts were started, or called off by ending the mode: a cut still in the dark knows whether it is still wanted. */
  private cuts = 0
  private readonly dip = document.createElement('div')
  private readonly cartel = document.createElement('figure')
  private isAlone = false
  /** The plaza shot that awaits a box still on its way: no other box cuts in on it. */
  private awaiting?: Shot

  constructor(private readonly world: World) {
    this.dip.id = 'dip'
    this.cartel.id = 'cartel'
    this.cartel.hidden = true
    document.body.append(this.dip, this.cartel)
    // A hand on the map, or a journey of the player's, takes the camera back.
    // Before the map itself hears of it: the same press already drags, the same turn of the wheel already zooms.
    for (const doing of ['pointerdown', 'wheel'] as const) {
      for (const surface of world.surfaces) surface.addEventListener(doing, (event) => event.isTrusted && this.set(false, doing === 'pointerdown'), true)
    }
    world.onTakeBack = () => this.set(false)
    // Come on by itself, it ends as soon as the mouse moves again over the map.
    for (const surface of world.surfaces) surface.addEventListener('pointermove', () => this.isAlone && this.set(false))
    // Or as soon as a key is pressed. After the tools have heard the key: C has then already ended it, and does not start it again.
    window.addEventListener('keydown', (event) => this.isAlone && event.isTrusted && this.set(false))
    let stirredAt = performance.now()
    for (const doing of ['pointermove', 'pointerdown', 'wheel', 'keydown']) window.addEventListener(doing, () => (stirredAt = performance.now()))
    // A delivery's canoe is the end of a story: it cuts in on a box too, and on the plaza where another is awaited.
    world.onSetOff = (_thing, traveller) => {
      if (!this.isOn || traveller.from === undefined) return
      if (traveller.from === AFLOAT.from) this.cutToBoxSoon(AFLOAT.from)
      else if (this.shot?.kind !== 'box') this.cutToBoxSoon()
    }
    world.keep(() =>
      world.onFrame((_seconds, delta) => {
        const isReading = !!document.querySelector('#ledger:not([hidden])')
        if (!this.isOn && !world.isArriving && !isReading && performance.now() - stirredAt > ALONE_MS) {
          this.set(true)
          this.isAlone = true
        }
        if (this.isOn && !world.isArriving && !isReading) this.play(delta)
      }),
    )
  }

  /** Start or end the cinematic mode. Ended, the camera is the player's where it is, at once; `byPress` when a press on the map ended it. */
  set(isOn: boolean, byPress = false) {
    this.isAlone = false
    if (isOn === this.isOn) return
    this.isOn = isOn
    this.onChange(isOn)
    document.body.classList.toggle('cinema', isOn)
    if (isOn) return
    this.shot = undefined
    this.showCaption(undefined)
    this.dip.classList.remove('down')
    this.isDipping = false
    this.cuts++
    this.world.handBack(byPress)
  }

  /** One picture of the shot under way; at its end, the next. */
  private play(delta: number) {
    // The film opens as it cuts, through the dark: the camera does not leap from the player's view to the first shot.
    if (!this.shot) return void (!this.isDipping && this.cut(this.next()))
    this.since += delta
    const shot = this.shot
    // Held still, as the system asks: each shot is a still picture, its middle.
    const t = isStill() ? 0.5 : Math.min(1, this.since / shot.seconds)
    const pose = shot.at(t, delta)
    const { distance } = this.world.home
    this.world.pose(pose.target, pose.heading, pose.tilt, pose.distance * distance, false, shot.kind !== 'whole')
    // Not while a cut is under way: what comes next is asked for once, or the round would skip ahead at each picture of the dip.
    if (!this.isDipping && (this.since >= shot.seconds || shot.isDone?.())) this.cut(this.next())
  }

  /**
   * What comes next: a box on its way after any other shot, if there is one; else the next of the round. A box still
   * on its way when its shot ends is awaited on the plaza, where it is going; then the round goes on.
   */
  private next(): Shot {
    // A delivery's cart has reached the mooring, or its canoe left while something else was shown: the canoe comes next, before anything else.
    if (!this.shot?.isAfloat) {
      const canoe = this.boxShot(AFLOAT.from)
      if (canoe) return canoe
    }
    if (this.shot?.kind === 'box' && !this.shot.isDone?.()) {
      this.awaiting = this.shotOf('plaza')
      if (this.awaiting) return this.awaiting
    }
    if (this.shot?.kind !== 'box' && this.shot !== this.awaiting) {
      const box = this.boxShot()
      if (box) return box
    }
    for (let tries = 0; tries < ROUND.length; tries++) {
      const kind = ROUND[this.turn++ % ROUND.length]
      // Not the place just shown, as the plaza where a box was awaited: the round moves on to its next.
      if (kind !== 'workshop' && this.recent.includes(kind)) continue
      const shot = this.shotOf(kind)
      if (shot) return shot
    }
    return this.whole()
  }

  /** A box sets off, or the canoe of the deliveries (`only`): the shot under way gives way to it once it has been seen a little. */
  private cutToBoxSoon(only?: string) {
    const cuts = this.cuts
    const waiting = Math.max(0, SETTLED_S - this.since)
    window.setTimeout(() => {
      if (!this.isOn || this.shot?.isAfloat) return
      // In the dark of a cut: a box is left to the round, which comes to it by itself; the canoe is asked for again, it will not wait.
      if (this.isDipping) return void (only !== undefined && window.setTimeout(() => this.cutToBoxSoon(only), DIP_DOWN_MS + 100))
      // The film ended and started again meanwhile, or the director cut to something else.
      if (this.cuts !== cuts) return
      if (only === undefined && (this.shot?.kind === 'box' || this.shot === this.awaiting)) return
      const box = this.boxShot(only)
      if (box) this.cut(box)
    }, waiting * 1000)
  }

  /** Cut to `shot`: down to the dark of the room, the camera moved, and up again. */
  private cut(shot: Shot) {
    if (this.isDipping) return
    const start = () => {
      this.shot = shot
      this.since = 0
      this.recent = [shot.kind, this.recent[0]]
      // The first picture of the shot is posed before the screen shows it.
      const pose = shot.at(isStill() ? 0.5 : 0, 0)
      this.world.pose(pose.target, pose.heading, pose.tilt, pose.distance * this.world.home.distance, true, shot.kind !== 'whole')
      this.showCaption(shot.caption)
    }
    this.isDipping = true
    this.dip.classList.add('down')
    this.showCaption(undefined)
    const cut = ++this.cuts
    window.setTimeout(() => {
      // The mode ended meanwhile, and perhaps started again: that film has its own first shot.
      if (cut !== this.cuts) return
      this.isDipping = false
      start()
      this.dip.classList.remove('down')
    }, DIP_DOWN_MS)
  }

  /** The shot of a kind, made of what the snow globe has now; none if it has nothing of the kind. */
  private shotOf(kind: Shot['kind']): Shot | undefined {
    const { script } = this.world
    const { heading } = this.world.looking
    const home = this.world.home.centre
    switch (kind) {
      case 'whole':
        return this.whole()
      case 'workshop': {
        const sight = nextSight(script.workshops(), this.visited)
        if (!sight) return undefined
        this.visited.set(sight.name, ++this.visits)
        // From its front, the side of the plaza, coming slowly closer and round a little.
        const front = Math.atan2(home.x - sight.at.x, home.z - sight.at.z)
        return {
          kind,
          seconds: 7,
          at: (t) => ({ target: sight.at, heading: front + lerp(-0.3, 0.3, ease(t)), tilt: lerp(0.95, LOW, t), distance: lerp(0.42, 0.3, ease(t)) }),
          caption: { title: sight.name, line: sight.caption, apps: sight.apps },
        }
      }
      case 'screen': {
        const screen = script.screen?.()
        if (!screen) return undefined
        // From before it, low, as one of the audience: the picture of the version fills the shot, the camera barely moving in.
        const front = screen.facing ?? heading
        return {
          kind,
          seconds: 7,
          at: (t) => ({ target: screen.at, heading: front + lerp(-0.12, 0.08, ease(t)), tilt: LOWEST, distance: lerp(0.21, 0.17, ease(t)) }),
          caption: { title: screen.name, line: screen.caption },
        }
      }
      case 'lane': {
        // Along the way from the plaza to a workshop, at the height of the passers-by, seen from its side.
        const [from, to] = [script.plaza?.().at, script.workshops()[this.turn % Math.max(1, script.workshops().length)]?.at]
        if (!from || !to) return undefined
        const side = Math.atan2(to.x - from.x, to.z - from.z) + Math.PI / 2
        return {
          kind,
          seconds: 7,
          at: (t) => ({ target: from.clone().lerp(to, lerp(0.15, 0.85, t)).setY(0.2), heading: side, tilt: LOW + 0.04, distance: 0.3 }),
        }
      }
      case 'river': {
        if (script.river.length < 3) return undefined
        const curve = new THREE.CatmullRomCurve3(script.river)
        const across = Math.atan2(home.x - script.river[1].x, home.z - script.river[1].z)
        return {
          kind,
          seconds: 8,
          // A crane: high over the water, coming down as it goes along it, not so low that the firs of the bank hide it.
          at: (t) => ({ target: curve.getPointAt(lerp(0.1, 0.9, t)), heading: across, tilt: lerp(HIGH, 0.88, ease(t)), distance: lerp(0.4, 0.28, ease(t)) }),
        }
      }
      case 'plaza': {
        const plaza = script.plaza?.()
        if (!plaza) return undefined
        const aside = (script.chapel ? Math.atan2(script.chapel.at.x - plaza.at.x, script.chapel.at.z - plaza.at.z) : heading) + 1.15
        return {
          kind,
          seconds: 6,
          // From its side and from above the roofs: the Studio stands before its doors, and would hide the pile.
          at: (t) => ({ target: plaza.at, heading: aside + lerp(0, 0.3, t), tilt: HIGH + 0.08, distance: lerp(0.32, 0.27, ease(t)) }),
          caption: { title: plaza.name, line: plaza.caption },
        }
      }
      case 'chapel': {
        const chapel = script.chapel
        if (!chapel) return undefined
        // From its side, a quarter round from the warehouse: from the plaza's side the warehouse's roof stands in the way.
        const plaza = script.plaza?.().at
        const front = plaza ? Math.atan2(plaza.x - chapel.at.x, plaza.z - chapel.at.z) + Math.PI / 2 : heading
        // From rather low, going round it slowly.
        return {
          kind,
          seconds: 6,
          at: (t) => ({ target: chapel.at, heading: front + lerp(-0.25, 0.25, t), tilt: LOW, distance: lerp(0.3, 0.26, t) }),
          caption: { title: chapel.name, line: chapel.caption },
        }
      }
      case 'box':
        return this.boxShot()
    }
  }

  /** The snow globe whole, as the player first saw it, turning slowly. */
  private whole(): Shot {
    const { heading } = this.world.looking
    const centre = this.world.home.centre
    return { kind: 'whole', seconds: 9, at: (t) => ({ target: centre, heading: heading + lerp(0, 0.4, t), tilt: lerp(HIGH + 0.05, HIGH - 0.03, t), distance: lerp(1.1, 1, ease(t)) }) }
  }

  /**
   * Of what travels, a box that left a workshop, of the workshop shown longest ago; followed from close, its picture
   * on the card, for a few seconds at most, and a moment after it arrived.
   */
  private boxShot(only?: string): Shot | undefined {
    let [best, shown]: [[THREE.Object3D, Traveller] | undefined, number] = [undefined, Infinity]
    for (const [thing, traveller] of this.world.travellers) {
      if (!thing.parent || traveller.from === undefined || (only !== undefined && traveller.from !== only)) continue
      // A delivery goes before any other box: it is the end of the story.
      const isStory = traveller.from === DELIVERY_FROM || traveller.from === AFLOAT.from
      const was = isStory ? -1 : (this.shownFrom.get(traveller.from) ?? 0)
      if (was <= shown) [best, shown] = [[thing, traveller], was]
    }
    if (!best) return undefined
    const [thing, traveller] = best
    this.shownFrom.set(traveller.from!, ++this.visits)
    const heading = this.world.looking.heading
    const [target, seen] = [new THREE.Vector3(), new THREE.Vector3()]
    thing.getWorldPosition(target).setY(0)
    // How high it flies, a drone or a zipline's box: the camera steps back for it to stay in the picture.
    let [arrivedFor, height] = [0, 0]
    const isAfloat = traveller.from === AFLOAT.from
    const isDelivery = traveller.from === DELIVERY_FROM
    const isCanoeOut = () => [...this.world.travellers.values()].some((each) => each.from === AFLOAT.from)
    return {
      kind: 'box',
      seconds: isDelivery || isAfloat ? DELIVERY_MOST_S : BOX_MOST_S,
      isAfloat,
      // The camera glides after it along the ground, a little behind: a drone or a zipline's box is in its picture too.
      at: (t, delta) => {
        if (thing.parent && this.world.travellers.has(thing)) {
          thing.getWorldPosition(seen)
          height = seen.y
          target.lerp(seen.setY(0), 1 - Math.exp(-2.5 * delta))
        } else arrivedFor += delta
        // A delivery on the river is seen from higher: its banks and their firs would hide the canoe.
        return { target, heading: heading + lerp(0, 0.2, t), tilt: isAfloat ? AFLOAT.tilt : 0.95, distance: isAfloat ? AFLOAT.distance : Math.max(0.3, (height * 4.4) / this.world.home.distance) }
      },
      isDone: () => (isDelivery ? arrivedFor > BOX_AFTER_S && (isCanoeOut() || arrivedFor > LOADING_MOST_S) : arrivedFor > BOX_AFTER_S),
      caption: { title: traveller.name, line: traveller.about, picture: traveller.picture },
    }
  }

  /** The card of the shot, at the bottom left: what it shows, and the picture of a version. */
  private showCaption(caption: Shot['caption']) {
    const card = this.cartel
    if (!caption) {
      card.classList.remove('shown')
      return
    }
    const [title, line] = [document.createElement('strong'), document.createElement('span')]
    title.textContent = caption.title
    line.textContent = caption.line ?? ''
    if (caption.apps?.length) {
      const marks = Object.assign(document.createElement('span'), { className: 'apps' })
      marks.append(...caption.apps.map(appMark))
      title.append(marks)
    }
    const words = document.createElement('figcaption')
    words.append(title, ...(caption.line ? [line] : []))
    card.replaceChildren(words)
    card.hidden = false
    card.classList.add('shown')
    // The picture comes when AYON has given it; a version without one has its words alone.
    const shot = this.shot
    caption.picture?.().then(
      (image) => {
        if (!image || this.shot !== shot || !this.isOn) return
        const picture = document.createElement('canvas')
        ;[picture.width, picture.height] = [image.width, image.height]
        picture.getContext('2d')!.drawImage(image, 0, 0)
        card.prepend(picture)
      },
      () => {},
    )
  }
}
