// The season of a date, for the village to dress as the real world does.

export type Season = 'autumn' | 'other'

/** October and November are autumn, when the forests of the north turn red and gold; the rest of the year looks green. */
export const seasonOf = (date: Date): Season => ([9, 10].includes(date.getMonth()) ? 'autumn' : 'other')
