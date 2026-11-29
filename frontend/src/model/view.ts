/**
 * How far from the middle of the ground the point looked at may be, when the camera stands `distance` away: all of
 * `reach` up to the `home` distance, the view first framed; then less and less as the player steps back, down to
 * nothing at the `farthest`, where the globe is whole in the picture, in its middle.
 */
export function reachAt(distance: number, home: number, farthest: number, reach: number): number {
  if (farthest <= home) return reach
  return reach * (1 - Math.min(1, Math.max(0, (distance - home) / (farthest - home))))
}

/**
 * How wide a stretch the shadows cover about the point looked at, from its middle, for a camera `distance` away. It
 * grows by steps, `steps` to a doubling, so that the shadows' edges do not shimmer while the camera moves; and never
 * past `most`, the whole ground under the glass: from outside the globe the shadows stay, a little softer.
 */
export function shadowReach(distance: number, steps: number, most: number): number {
  return Math.min(most, 2 ** (Math.ceil(Math.log2(distance * 0.7) * steps) / steps))
}

const smoothstep = (value: number, from: number, to: number) => {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return share * share * (3 - 2 * share)
}

/**
 * The name of a workshop shows whole while the camera is within the first of these distances of it, in shares of the
 * distance of the view first framed, and is gone past the second: each name goes at its own distance, the farthest first.
 */
const [NAMED_WITHIN, NAMED_UNTIL] = [0.76, 0.88]
/** How much of a name shows, from 0 to 1, for a camera `distance` from it, `home` being the distance of the view first framed. */
export const nameShown = (distance: number, home: number) => 1 - smoothstep(distance / home, NAMED_WITHIN, NAMED_UNTIL)

/**
 * Once the snow globe is open all the names show for a while, then go one after the other over the second of these
 * lengths of time, the farthest first, each fading over the third. In seconds.
 */
const [NAMES_S, NAMES_GO_OVER_S, NAME_FADES_S] = [10, 2.5, 0.9]
/** How much of a name still shows `seconds` after the snow globe opened: `nearness` is 0 for the farthest name, 1 for the nearest. */
/**
 * How much of a name shows while the camera comes down into the globe, `arrived` from 0 to 1: none from outside, then
 * each fades in over the last part of the descent, the nearest to the camera first, so that none appears all at once.
 */
export const nameArriving = (arrived: number, nearness: number) => smoothstep(arrived, 0.5 + 0.25 * (1 - nearness), 0.72 + 0.23 * (1 - nearness))

export const nameLingers = (seconds: number, nearness: number) => 1 - smoothstep(seconds, NAMES_S + NAMES_GO_OVER_S * nearness, NAMES_S + NAMES_GO_OVER_S * nearness + NAME_FADES_S)

/** Of `sights`, the one the director visited longest ago, the first of those never visited: `visited` says at which visit each last was. */
export function nextSight<Sight extends { name: string }>(sights: Sight[], visited: Map<string, number>): Sight | undefined {
  return sights.reduce<Sight | undefined>((best, sight) => (best && (visited.get(best.name) ?? 0) <= (visited.get(sight.name) ?? 0) ? best : sight), undefined)
}
