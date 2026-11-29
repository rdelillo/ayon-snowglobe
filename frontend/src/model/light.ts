import { darkness } from './time'

/** The light of an hour of the day, as a photographer would set it over a model: pure, like the rest of the model. */

/** A colour as its red, green and blue, each from 0 to 1. */
export type Tint = [number, number, number]
/** A direction: east, up, south. */
export type Towards = [number, number, number]

/** How the snow globe is lit at a moment. */
export interface Mood {
  /** 0 in daylight, 1 at night: windows, lamps and garlands follow it. */
  darkness: number
  /** Where the key light stands, the sun or the moon, seen from the snow globe: of length 1. */
  from: Towards
  /** The key light: its colour, and how strong. */
  key: Tint
  strength: number
  /** What the sky lends to the shadows, how much of it, and what the ground lends to what faces down. */
  air: Tint
  airStrength: number
  earth: Tint
}

/** The light asked for: that of the hour, as it goes, or always day, or always night. */
export type LightMode = 'live' | 'day' | 'night'
/** Always day is a clear mid-afternoon, the sun in the west; always night, an hour before midnight. */
export const [DAY_HOUR, NIGHT_HOUR] = [15.5, 23]

/** The hour whose light is shown, in the light asked for, when the clock says `hour`. */
export const lightHour = (mode: LightMode, hour: number) => (mode === 'day' ? DAY_HOUR : mode === 'night' ? NIGHT_HOUR : hour)

/** Whether an hour looks like night rather than day: more than half dark. */
export const isDark = (hour: number) => darkness(hour) >= 0.5

/**
 * The light that a press of the button gives: always one that looks unlike what is shown. From the hour's own light,
 * the opposite of what the hour shows; from a light held, the hour's own if that looks different, else the other one held.
 */
export function nextLight(mode: LightMode, hour: number): LightMode {
  const opposite: LightMode = isDark(hour) ? 'day' : 'night'
  if (mode === 'live') return opposite
  return mode === opposite ? 'live' : opposite
}

const tint = (hex: number): Tint => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]

/**
 * The hours of a day, each with the colour and strength of its key light, of its air, and the colour of its earth:
 * night under a pale moon, the blue hour, a pink dawn, a golden morning, the warm white of the day, the golden hour,
 * an amber sunset, the blue hour again. Between two of them the light goes evenly from one to the other.
 */
const HOURS: [hour: number, key: number, strength: number, air: number, airStrength: number, earth: number][] = [
  [0, 0xc2cdee, 0.75, 0x7f8ab0, 0.9, 0x39353d],
  [5, 0xc2cdee, 0.75, 0x7f8ab0, 0.9, 0x39353d],
  [5.7, 0xa9b6e8, 0.35, 0x8f9cc8, 1.0, 0x4a4450],
  [6.4, 0xffb48a, 1.3, 0xb9b3d2, 0.85, 0x9a8573],
  [7.5, 0xffd6a2, 2.5, 0xc6d3ea, 0.7, 0xcdb692],
  [9.5, 0xffecd2, 3, 0xc6d3ea, 0.7, 0xcdb692],
  [12.5, 0xfff4e6, 3.1, 0xc6d3ea, 0.7, 0xcdb692],
  [15.5, 0xffecd2, 3, 0xc6d3ea, 0.7, 0xcdb692],
  [17.3, 0xffd096, 2.7, 0xc9cfe6, 0.7, 0xcdb692],
  [18.4, 0xffa468, 1.8, 0xcbb7d4, 0.78, 0xb89a80],
  [19.3, 0xa9b6e8, 0.35, 0x8f9cc8, 1.0, 0x4a4450],
  [20.5, 0xc2cdee, 0.75, 0x7f8ab0, 0.9, 0x39353d],
  [24, 0xc2cdee, 0.75, 0x7f8ab0, 0.9, 0x39353d],
]

/** The sun is up from the first of these hours to the second; it never stands lower than this over the horizon, as a height for a length of 1 along the ground: shadows stay of a length a model can hold. */
const [SUNRISE, SUNSET, LOWEST_SUN] = [5.5, 19.2, 0.3]
/** The sun passes a little to the south, the side the snow globe is first seen from, and no higher than this, so that midday keeps its shadows; the moon stands high in the north, behind it. */
const [SUN_SOUTH, SUN_HEIGHT] = [0.4, 0.75]
const MOON: Towards = [0, 0.85, -0.5]
/** The moon takes over from the sun, and gives way to it, over this long about sunset and sunrise, while the key light is faint. */
const HANDOVER_H = 1.5

const mix = (from: number, to: number, share: number) => from + (to - from) * share
const mixed = <T extends number[]>(from: T, to: T, share: number) => from.map((value, nth) => mix(value, to[nth], share)) as T
const unit = ([x, y, z]: Towards): Towards => {
  const length = Math.hypot(x, y, z)
  return [x / length, y / length, z / length]
}
const smooth = (share: number) => {
  const held = Math.min(1, Math.max(0, share))
  return held * held * (3 - 2 * held)
}
/** An hour brought back within the day. */
export const ofDay = (hour: number) => ((hour % 24) + 24) % 24

/** Where the sun stands at an hour: rising in the east, high and a little south at midday, setting in the west. */
function sunAt(hour: number): Towards {
  const along = (Math.PI * (hour - SUNRISE)) / (SUNSET - SUNRISE)
  return [Math.cos(along), SUN_HEIGHT * Math.max(0, Math.sin(along)) + LOWEST_SUN, SUN_SOUTH]
}

/** The light of an hour of the day, from 0 to 24. */
export function moodAt(at: number): Mood {
  const hour = ofDay(at)
  const next = Math.max(1, HOURS.findIndex(([from]) => from > hour))
  const [before, after] = [HOURS[next - 1], HOURS[next]]
  const share = (hour - before[0]) / (after[0] - before[0])
  // How much the key light is the moon's: all of it by night, none by day.
  const moon = 1 - smooth((hour - SUNRISE) / HANDOVER_H + 0.5) * (1 - smooth((hour - SUNSET) / HANDOVER_H + 0.5))
  return {
    darkness: darkness(hour),
    from: unit(mixed(sunAt(hour), MOON, moon)),
    key: mixed(tint(before[1]), tint(after[1]), share),
    strength: mix(before[2], after[2], share),
    air: mixed(tint(before[3]), tint(after[3]), share),
    airStrength: mix(before[4], after[4], share),
    earth: mixed(tint(before[5]), tint(after[5]), share),
  }
}

/** The light changes no faster than this many hours a second, and closes this share of what is left a second: a day falls into night in a few seconds, through its sunset. */
const [SWEEP_H_A_S, SWEEP_CLOSING] = [4.5, 3]

/**
 * The hour whose light is shown, `seconds` later, on its way from `shown` to `asked`: by the shorter way round the
 * clock, fast at first and settling softly, never jumping. A day turned to night passes through its sunset.
 */
export function hourTowards(shown: number, asked: number, seconds: number): number {
  const gap = ofDay(asked - shown + 12) - 12
  const step = Math.sign(gap) * Math.min(Math.abs(gap), SWEEP_H_A_S * seconds, Math.max(Math.abs(gap) * (1 - Math.exp(-SWEEP_CLOSING * seconds)), 0.02 * seconds))
  return ofDay(shown + step)
}
