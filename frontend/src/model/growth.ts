// How a workshop grows with what it made today, like a building of a city game.

/** A workshop spreads onto a second lot from this many presents of the day, onto a third from this many. */
export const LOT_STEPS = [5, 15]

/** How many lots a workshop covers: one, then one more at each step. */
export const lotsFor = (made: number) => 1 + LOT_STEPS.filter((step) => made >= step).length

/** How large its building is drawn: a little smaller while it has made nothing today, larger with each lot. */
export const sizeFor = (made: number) => (made === 0 ? 0.8 : 1 + 0.25 * (lotsFor(made) - 1))
