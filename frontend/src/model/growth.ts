// How a workshop grows with all it ever made, like a building of a city game; and how warm its ground is, in the activity layer, with what it made lately.

/** A workshop spreads onto a second lot from this many versions published to date, onto a third from this many. */
export const LOT_STEPS = [25, 200]

/** How many lots a workshop covers: one, then one more at each step. */
export const lotsFor = (made: number) => 1 + LOT_STEPS.filter((step) => made >= step).length

/** How large its building is drawn: a little smaller while it has made nothing; it grows by taking more lots, not by swelling. */
export const sizeFor = (made: number) => (made === 0 ? 0.85 : 1)

/** In the activity layer, a workshop's ground warms up from this many versions of a day, then from this many. */
const HEAT_STEPS = [5, 15]

/** How warm a workshop's ground is for what it made over the span shown: 0 for nothing, then 1 to 3, by what a day holds. */
export const heatFor = (made: number, days = 1) => (made ? 1 + HEAT_STEPS.filter((step) => made >= step * days).length : 0)
