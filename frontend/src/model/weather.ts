// The weather of the snow globe: it has nothing to do with the work, only with the day, the same for every project.

/** One day in this many is rainy; on a rainy day, it rains this share of the hours, in showers. */
const [RAINY_ONE_IN, SHOWERS] = [5, 0.45]

/** A number in [0, 1) for a whole number: the same every time. */
function chance(value: number): number {
  const mixed = Math.sin(value * 12.9898) * 43758.5453
  return mixed - Math.floor(mixed)
}

/** Whether it rains at this moment, by the clock of the one looking. */
export function isRaining(at: Date): boolean {
  const day = Math.floor(new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime() / 86_400_000)
  if (chance(day) >= 1 / RAINY_ONE_IN) return false
  return chance(day * 24 + at.getHours() + 0.5) < SHOWERS
}

/** How thick the mist over the river is, from 0 to 1: at dawn, thinning away by mid-morning. */
export function morningMist(hour: number): number {
  if (hour < 4 || hour >= 10.5) return 0
  if (hour < 6) return (hour - 4) / 2
  return Math.max(0, 1 - (hour - 6) / 4.5)
}
