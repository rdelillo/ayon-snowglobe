// Where things stand, on a map of hexagons.
// Pure geometry: the same input always gives the same map.

/**
 * A hexagon of the map. Rows run west to east: `q` grows eastwards along a row,
 * `r` grows southwards, each row shifted half a hexagon east of the one above.
 */
export interface Hex {
  q: number
  r: number
}

/** The steps to the six neighbours of a hexagon, anticlockwise from the east. */
export const DIRECTIONS: Hex[] = [
  { q: 1, r: 0 }, // east
  { q: 1, r: -1 }, // north-east
  { q: 0, r: -1 }, // north-west
  { q: -1, r: 0 }, // west
  { q: -1, r: 1 }, // south-west
  { q: 0, r: 1 }, // south-east
]
const [, NORTH_EAST, NORTH_WEST, WEST, SOUTH_WEST, SOUTH_EAST] = DIRECTIONS

/** What a hexagon is made of. 'built' is grass with something standing on it. */
export type Ground = 'grass' | 'road' | 'plaza' | 'river' | 'bridge' | 'field' | 'built'

/** A map: every hexagon it is made of, and its ground. */
export interface Land {
  tiles: Map<string, Ground>
}

export const keyOf = ({ q, r }: Hex) => `${q},${r}`
export const hexOf = (key: string): Hex => {
  const [q, r] = key.split(',').map(Number)
  return { q, r }
}
const step = (hex: Hex, direction: Hex, times = 1): Hex => ({ q: hex.q + direction.q * times, r: hex.r + direction.r * times })
const neighbours = (hex: Hex): Hex[] => DIRECTIONS.map((direction) => step(hex, direction))

/** A hexagon's distance east of the map's origin, in hexagon widths: rows are shifted by halves. */
const eastOf = ({ q, r }: Hex) => q + r / 2

/** A land of grass: the rows from `north` to `south`, between `west` and `east` hexagon widths. */
function meadow(west: number, east: number, north: number, south: number): Land {
  const tiles = new Map<string, Ground>()
  for (let r = north; r <= south; r++) {
    for (let q = Math.ceil(west - r / 2); eastOf({ q, r }) <= east; q++) tiles.set(keyOf({ q, r }), 'grass')
  }
  return { tiles }
}

/** Change the ground of hexagons, leaving alone those outside the map. */
function lay(land: Land, ground: Ground, ...hexes: Hex[]) {
  for (const hex of hexes) if (land.tiles.has(keyOf(hex))) land.tiles.set(keyOf(hex), ground)
}

/** Every hexagon of a row, from the west edge of the map to the east edge. */
const rowOf = (land: Land, r: number): Hex[] => [...land.tiles.keys()].map(hexOf).filter((hex) => hex.r === r)

const carriesRoad = (land: Land, hex: Hex) => ['road', 'plaza', 'bridge'].includes(land.tiles.get(keyOf(hex)) ?? '')

/** Which neighbours a road leads to, as indices in `DIRECTIONS`: [0, 3] is a road going east and west. */
export function roadExits(land: Land, hex: Hex): number[] {
  return DIRECTIONS.flatMap((direction, index) => (carriesRoad(land, step(hex, direction)) ? [index] : []))
}

/** The shortest way along the roads from one road hexagon to another, both included. */
export function route(land: Land, from: Hex, to: Hex): Hex[] {
  const cameFrom = new Map<string, Hex | undefined>([[keyOf(from), undefined]])
  const toVisit = [from]
  for (const hex of toVisit) {
    if (keyOf(hex) === keyOf(to)) break
    for (const next of neighbours(hex)) {
      if (!carriesRoad(land, next) || cameFrom.has(keyOf(next))) continue
      cameFrom.set(keyOf(next), hex)
      toVisit.push(next)
    }
  }
  // Without a road between the two, the way is a straight line.
  if (!cameFrom.has(keyOf(to))) return [from, to]
  const way: Hex[] = []
  for (let hex: Hex | undefined = to; hex; hex = cameFrom.get(keyOf(hex))) way.unshift(hex)
  return way
}

/** A repeatable pseudo-random number in [0, 1) for a hexagon. */
export function noise({ q, r }: Hex): number {
  const value = Math.sin(q * 127.1 + r * 311.7) * 43758.5453
  return value - Math.floor(value)
}

/** Whether a hexagon is grass surrounded by grass: room for trees, a hill or a rock. */
export function isWild(land: Land, hex: Hex): boolean {
  return [hex, ...neighbours(hex)].every((each) => (land.tiles.get(keyOf(each)) ?? 'grass') === 'grass')
}

// ---------------------------------------------------------------- village

/** Something standing beside a road. */
export interface Place {
  spot: Hex
  /** The road hexagon at its door: where its crates join the road. */
  gate: Hex
}

/**
 * A village is built around its church, which stands in the middle of a small plaza.
 * The main street leaves the plaza westwards and eastwards, with the departments on both
 * sides; a lane leaves the plaza south-westwards, to the bridge over the river.
 */
export interface VillageLayout extends Land {
  church: Hex
  departments: Map<string, Place>
  /** The campfire and the review tent, on the plaza. */
  fire: Hex
  tent: Hex
  /** The mill, by the wheat fields at the west end of the street. */
  mill: Place
  /** Where the canoe moors on the river, and the end of the lane before the bridge. */
  dock: Place
}

const CHURCH: Hex = { q: 0, r: 0 }
/** The river flows along this row, south of the village. */
const RIVER_ROW = 3
/** Hexagons of forest around the village: east and west of it, and north and south of it. */
const [OUTSKIRTS, DEPTH] = [3, 5]

/**
 * Where the nth building of a side of the street stands: by turns west and east of the plaza,
 * further and further out. The plaza takes more room on the north side than on the south side.
 */
function alongStreet(nth: number, isNorth: boolean): number {
  const out = Math.floor(nth / 2)
  if (nth % 2 === 0) return -2 - out
  return (isNorth ? 2 : 1) + out
}

export function layoutVillage(taskTypes: string[]): VillageLayout {
  // Departments go by turns north and south of the street, facing it.
  const departments = new Map<string, Place>()
  taskTypes.forEach((taskType, index) => {
    const isNorth = index % 2 === 0
    const q = alongStreet(Math.floor(index / 2), isNorth)
    departments.set(taskType, { spot: { q, r: isNorth ? -1 : 1 }, gate: { q, r: 0 } })
  })

  const gates = [...departments.values()].map((place) => place.gate.q)
  const west = Math.min(-3, ...gates) - 1
  const east = Math.max(3, ...gates) + 1
  const land = meadow(west - 2 - OUTSKIRTS, east + OUTSKIRTS, -DEPTH, RIVER_ROW + OUTSKIRTS)

  lay(land, 'river', ...rowOf(land, RIVER_ROW))
  lay(land, 'road', ...rowOf(land, 0).filter((hex) => hex.q >= west))
  // The lane to the bridge leaves the plaza by its south-west corner: the way the pack's junctions branch.
  const lane = [1, 2, 3, 4].map((steps) => step(CHURCH, SOUTH_WEST, steps))
  lay(land, 'road', ...lane)
  lay(land, 'bridge', lane[2])
  lay(land, 'plaza', CHURCH, ...neighbours(CHURCH))

  const mill = { spot: { q: west, r: -1 }, gate: { q: west, r: 0 } }
  // The wheat fields close the street: two beyond its end, one on each side of them.
  lay(land, 'field', { q: west - 1, r: 0 }, { q: west - 2, r: 0 }, { q: west - 1, r: -1 }, { q: west - 2, r: 1 })
  lay(land, 'built', mill.spot, ...[...departments.values()].map((place) => place.spot))

  return {
    ...land,
    church: CHURCH,
    departments,
    fire: step(CHURCH, NORTH_EAST),
    tent: step(CHURCH, NORTH_WEST),
    mill,
    dock: { spot: step(lane[2], WEST), gate: lane[1] },
  }
}

// ----------------------------------------------------------------- valley

/**
 * The studio's valley: a street and a river run west to east below each row of villages,
 * as they do in a village. A village is its church and two houses; a lane leaves the
 * street for a bridge over the river.
 */
export interface ValleyLayout extends Land {
  /** The church of each village, in the order of the projects. */
  villages: Hex[]
}

/** The houses of a village seen from afar, as steps from its church. */
export const HAMLET: Hex[] = [WEST, NORTH_EAST]

/** Hexagons between two villages along a street, and rows between two streets. */
const [VILLAGE_GAP, STREET_GAP] = [4, 8]
/** Hexagons of forest around the outermost villages. */
const WILDERNESS = 4

export function layoutValley(villageCount: number): ValleyLayout {
  // The number of villages per street keeps the valley roughly square: a row is 0.87 hexagon widths deep.
  const perStreet = Math.max(1, Math.ceil(Math.sqrt((villageCount * STREET_GAP * 0.87) / VILLAGE_GAP)))
  const streets = Math.max(1, Math.ceil(villageCount / perStreet))
  const villages = Array.from({ length: villageCount }, (_, index) => {
    const r = Math.floor(index / perStreet) * STREET_GAP
    return { q: (index % perStreet) * VILLAGE_GAP - r / 2, r }
  })

  const columns = Math.min(perStreet, Math.max(1, villageCount))
  const land = meadow(-WILDERNESS, (columns - 1) * VILLAGE_GAP + WILDERNESS, -WILDERNESS, (streets - 1) * STREET_GAP + RIVER_ROW + 1 + WILDERNESS)
  for (let street = 0; street < streets; street++) {
    lay(land, 'road', ...rowOf(land, street * STREET_GAP + 1))
    lay(land, 'river', ...rowOf(land, street * STREET_GAP + 1 + RIVER_ROW))
  }
  for (const church of villages) {
    // The street passes south-east of the church; from there a lane goes south-west to the bridge.
    const lane = [1, 2, 3, 4].map((steps) => step(step(church, SOUTH_EAST), SOUTH_WEST, steps))
    lay(land, 'road', ...lane)
    lay(land, 'bridge', lane[2])
    lay(land, 'built', church, ...HAMLET.map((house) => step(church, house)))
  }
  return { ...land, villages }
}
