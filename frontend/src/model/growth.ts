// How a workshop grows with what it made today, like a building of a city game.

/** A workshop spreads onto a second lot from this many versions of the day, onto a third from this many. */
export const LOT_STEPS = [5, 15]

/** How many lots a workshop covers: one, then one more at each step; the steps are of a day, as many times over as `days`. */
export const lotsFor = (made: number, days = 1) => 1 + LOT_STEPS.filter((step) => made >= step * days).length

/** How large its building is drawn: a little smaller while it has made nothing; it grows by taking more lots, not by swelling. */
export const sizeFor = (made: number) => (made === 0 ? 0.85 : 1)
