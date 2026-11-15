// The season of a date, for the village to dress as the real world does.

export type Season = 'autumn' | 'christmas' | 'other'

/** October and November are autumn, when the forests of the north turn red and gold; December is for Christmas; the rest of the year looks green. */
export const seasonOf = (date: Date): Season => ([9, 10].includes(date.getMonth()) ? 'autumn' : date.getMonth() === 11 ? 'christmas' : 'other')
