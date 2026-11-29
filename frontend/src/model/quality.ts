// The snow globe must run on every screen: a workstation, a laptop without a graphics card, a 4K screen on a small chip,
// a browser that draws in software. How finely it is drawn is picked on opening, from what the machine says of itself,
// then followed: a screen that draws too slowly for a few seconds is drawn a step lighter, and a step finer again later
// if it has room. Every step keeps the look: the same light, the same lens, the same snow, a little less of each.

/** What a machine is good for: a graphics card, a chip shared with the processor, or less. */
export type Tier = 'high' | 'medium' | 'low'

/** How finely the snow globe is drawn. */
export interface Level {
  /** The most points the picture is drawn with, and the most of them per pixel of the page. */
  pixels: number
  sharpest: number
  /** How wide the picture of the shadows is, in points, and one picture in how many it is drawn again while nothing but the snow globe's life moves. */
  shadowPoints: number
  shadowEvery: number
  /** How many times each point of the picture is taken, to smooth its edges: 0 for once, unsmoothed. */
  smoothing: number
  /** The most points the blur of the lens is gathered from, and at how many it looks for what spills from in front. */
  taps: number
  spills: number
  /** The share of the snowflakes in the air. */
  snow: number
  /** Whether the director's lamp is lit. */
  hasLamp: boolean
}

/** The steps, from the finest down. Two neighbours differ by little: a step taken is not seen as one. */
export const LEVELS: Level[] = [
  { pixels: 5_000_000, sharpest: 2, shadowPoints: 2048, shadowEvery: 3, smoothing: 4, taps: 64, spills: 12, snow: 1, hasLamp: true },
  { pixels: 3_200_000, sharpest: 1.5, shadowPoints: 2048, shadowEvery: 3, smoothing: 4, taps: 48, spills: 12, snow: 1, hasLamp: true },
  { pixels: 2_300_000, sharpest: 1.25, shadowPoints: 1024, shadowEvery: 3, smoothing: 4, taps: 32, spills: 10, snow: 0.8, hasLamp: true },
  { pixels: 1_600_000, sharpest: 1, shadowPoints: 1024, shadowEvery: 4, smoothing: 2, taps: 24, spills: 8, snow: 0.7, hasLamp: true },
  { pixels: 1_100_000, sharpest: 1, shadowPoints: 1024, shadowEvery: 6, smoothing: 2, taps: 16, spills: 6, snow: 0.55, hasLamp: true },
  { pixels: 700_000, sharpest: 1, shadowPoints: 512, shadowEvery: 8, smoothing: 0, taps: 12, spills: 4, snow: 0.4, hasLamp: false },
]
/** The step each kind of machine starts on, and never goes finer than. Any may go down to the last. */
export const STARTS: Record<Tier, number> = { high: 0, medium: 2, low: 4 }
/** The picture is never drawn with fewer points than this share of the page's pixels, each way. */
const COARSEST = 0.5

/** What a machine says of itself: any of it may be missing. */
export interface Machine {
  /** The name of what draws, as the browser tells it: 'ANGLE (Intel, Intel(R) UHD Graphics 620 ...)'. */
  renderer?: string
  /** The widest picture it can hold, in points. */
  maxTextureSize?: number
  /** How many threads its processor runs, and how much memory it has, in gigabytes. */
  cores?: number
  memory?: number
}

/** The kind of machine this is. A name not known is taken for a chip shared with the processor: the snow globe then follows how it draws. */
export function tierOf({ renderer = '', maxTextureSize = 16384, cores = 8, memory = 8 }: Machine): Tier {
  const named = renderer.toLowerCase()
  const byName = ((): Tier => {
    // Drawn by the processor itself: no graphics chip, or one the browser does not trust.
    if (/swiftshader|llvmpipe|softpipe|software|basic render|warp/.test(named)) return 'low'
    // Phones and tablets.
    if (/mali|adreno|powervr|videocore|apple a\d/.test(named)) return 'low'
    if (/nvidia|geforce|quadro|rtx|gtx|radeon (rx|pro)|radeon\(tm\) (rx|pro)|firepro|intel\(r\) arc|arc\(tm\)|apple m\d/.test(named)) return 'high'
    // The oldest chips shared with the processor: 'HD Graphics 4000', not 'UHD Graphics'.
    if (/(^|[^u])hd graphics|mesa dri/.test(named)) return 'low'
    return 'medium'
  })()
  const order: Tier[] = ['low', 'medium', 'high']
  const most: Tier = maxTextureSize < 4096 || cores <= 2 || memory <= 2 ? 'low' : maxTextureSize < 8192 || cores <= 4 || memory <= 4 ? 'medium' : 'high'
  return order[Math.min(order.indexOf(byName), order.indexOf(most))]
}

/** What was asked for by hand, to try a kind of machine on another: `?quality=low` in the address, or kept by the browser. 'plain' is the low kind without the lens. */
export function askedQuality(...asks: (string | null | undefined)[]): { tier: Tier; isPlain: boolean } | undefined {
  for (const ask of asks) {
    const word = (ask ?? '').trim().toLowerCase()
    if (word === 'high' || word === 'medium' || word === 'low') return { tier: word, isPlain: false }
    if (word === 'plain') return { tier: 'low', isPlain: true }
  }
  return undefined
}

/** How many points of the picture per pixel of the page, for a page `width` by `height` pixels on a screen of `screen` points per pixel. */
export function sharpnessFor(level: Level, width: number, height: number, screen: number): number {
  const fits = Math.sqrt(level.pixels / Math.max(1, width * height))
  return Math.max(Math.min(COARSEST, screen), Math.min(screen, level.sharpest, fits))
}

/**
 * Pictures further apart than the first of these, half of those of the last few seconds, are too slow: a step down.
 * Closer than the second, there may be room: a step back up, but a step found too slow is only tried again after a
 * while, twice as long each time it fails, so that a machine that cannot hold it settles. In milliseconds. A screen
 * held to 30 pictures a second is not slow.
 */
export const [SLOW_FRAME_MS, FAST_FRAME_MS] = [36, 20]
/**
 * A picture this long after the last is no slow picture but a pause: a tab that was hidden, a page the browser holds
 * back to a picture or two a second. Shorter, it is a machine that draws slowly, down to four pictures a second.
 */
export const PAUSE_MS = 250
/** The pictures judged together: this many, or those of this long if they come slowly, but never fewer than the last number. */
const [FRAMES_JUDGED, JUDGED_MS, FEWEST_JUDGED] = [120, 4000, 12]
const [RETRY_MS, MOST_RETRY_MS] = [30_000, 16 * 60_000]

/** Follows how fast the screen draws, and says on which step the snow globe is drawn. */
export class Governor {
  /** The step drawn now. */
  level: number
  private frames: number[] = []
  /** How long the pictures counted took together. */
  private judged = 0
  /** How many times each step was found too slow, and when it was last left. */
  private readonly failed = new Map<number, { times: number; at: number }>()

  /** `best` is the finest step this machine may be drawn on; `isHeld` when the step was asked for by hand: it then stays. */
  constructor(
    private readonly best: number,
    private readonly isHeld = false,
  ) {
    this.level = best
  }

  /** Told how long each picture took after the last, in milliseconds, at the moment `now`: whether the step changed. A pause is not counted. */
  judge(frameMs: number, now: number): boolean {
    if (this.isHeld || frameMs >= PAUSE_MS) return false
    this.frames.push(frameMs)
    this.judged += frameMs
    if (this.frames.length < FRAMES_JUDGED && (this.judged < JUDGED_MS || this.frames.length < FEWEST_JUDGED)) return false
    const typical = this.frames.sort((a, b) => a - b)[this.frames.length >> 1]
    this.forget()
    if (typical > SLOW_FRAME_MS && this.level < LEVELS.length - 1) {
      this.failed.set(this.level, { times: (this.failed.get(this.level)?.times ?? 0) + 1, at: now })
      this.level++
      return true
    }
    if (typical < FAST_FRAME_MS && this.level > this.best) {
      const tried = this.failed.get(this.level - 1)
      if (tried && now - tried.at < Math.min(MOST_RETRY_MS, RETRY_MS * 2 ** (tried.times - 1))) return false
      this.level--
      return true
    }
    return false
  }

  /** Forget the pictures counted so far: they were drawn on another step. */
  forget() {
    this.frames = []
    this.judged = 0
  }
}
