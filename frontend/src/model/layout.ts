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
  { q: 1, r: 0 }, // 0: east
  { q: 1, r: -1 }, // 1: north-east
  { q: 0, r: -1 }, // 2: north-west
  { q: -1, r: 0 }, // 3: west
  { q: -1, r: 1 }, // 4: south-west
  { q: 0, r: 1 }, // 5: south-east
]
const [EAST, NORTH_EAST, NORTH_WEST, WEST, SOUTH_WEST, SOUTH_EAST] = [0, 1, 2, 3, 4, 5]

/** What a hexagon is made of. 'built' is grass with something standing on it. */
export type Ground = 'grass' | 'road' | 'plaza' | 'river' | 'bridge' | 'field' | 'built'

/** A map: every hexagon it is made of, and where its roads and rivers lead. */
export interface Land {
  tiles: Map<string, Ground>
  /** For a hexagon of road, the neighbours the road leads to, as indices in `DIRECTIONS`. */
  roads: Map<string, number[]>
  /** The same for a hexagon of river. A bridge has both. */
  rivers: Map<string, number[]>
}

export const keyOf = ({ q, r }: Hex) => `${q},${r}`
export const hexOf = (key: string): Hex => {
  const [q, r] = key.split(',').map(Number)
  return { q, r }
}
const step = (hex: Hex, direction: number, times = 1): Hex => ({
  q: hex.q + DIRECTIONS[direction].q * times,
  r: hex.r + DIRECTIONS[direction].r * times,
})
const add = (hex: Hex, by: Hex): Hex => ({ q: hex.q + by.q, r: hex.r + by.r })

/** A hexagon's distance east of the map's origin, in hexagon widths: rows are shifted by halves. */
export const eastOf = ({ q, r }: Hex) => q + r / 2

const emptyLand = (): Land => ({ tiles: new Map(), roads: new Map(), rivers: new Map() })

/**
 * Walk from a hexagon, one step per direction given, laying a road or a river on the way.
 * The starting hexagon keeps its ground but is joined to the way. Returns the hexagons walked on.
 */
function trace(land: Land, kind: 'road' | 'river', from: Hex, steps: number[]): Hex[] {
  const ways = kind === 'road' ? land.roads : land.rivers
  const join = (hex: Hex, direction: number) => ways.set(keyOf(hex), [...(ways.get(keyOf(hex)) ?? []), direction])
  let here = from
  return steps.map((direction) => {
    join(here, direction)
    here = step(here, direction)
    join(here, (direction + 3) % 6)
    if (!land.tiles.has(keyOf(here)) || land.tiles.get(keyOf(here)) === 'grass') land.tiles.set(keyOf(here), kind)
    return here
  })
}

/** The first `count` steps of a pattern repeated for ever. */
const repeat = (pattern: number[], count: number) => Array.from({ length: count }, (_, index) => pattern[index % pattern.length])

/** The shortest way along the roads from one road hexagon to another, both included. */
export function route(land: Land, from: Hex, to: Hex): Hex[] {
  const cameFrom = new Map<string, Hex | undefined>([[keyOf(from), undefined]])
  const toVisit = [from]
  for (const hex of toVisit) {
    if (keyOf(hex) === keyOf(to)) break
    for (const direction of land.roads.get(keyOf(hex)) ?? []) {
      const next = step(hex, direction)
      if (cameFrom.has(keyOf(next))) continue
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

/** The hexagons a river runs through westwards from one of its own, that one included: at most `most` of them. */
export function downriver(land: Land, from: Hex, most: number): Hex[] {
  const way = [from]
  while (way.length < most) {
    const here = way[way.length - 1]
    const next = (land.rivers.get(keyOf(here)) ?? []).map((direction) => step(here, direction)).find((hex) => eastOf(hex) < eastOf(here))
    if (!next) break
    way.push(next)
  }
  return way
}

/** A repeatable pseudo-random number in [0, 1) for a hexagon; `salt` gives other numbers for the same one. */
export function noise({ q, r }: Hex, salt = 0): number {
  const value = Math.sin(q * 127.1 + r * 311.7 + salt * 74.7) * 43758.5453
  return value - Math.floor(value)
}

/** Whether a hexagon is grass surrounded by grass: room for a wood, a hill or a rock. */
export function isWild(land: Land, hex: Hex): boolean {
  return [hex, ...DIRECTIONS.map((_, direction) => step(hex, direction))].every((each) => (land.tiles.get(keyOf(each)) ?? 'grass') === 'grass')
}

// ---------------------------------------------------------------- village

/** Something standing beside a road. */
export interface Place {
  spot: Hex
  /** The road hexagon at its door: where its presents join the road. */
  gate: Hex
}

/**
 * A village is built around its church, which stands in the middle of a small plaza.
 * The main street winds away from the plaza westwards and eastwards, with the departments
 * on both sides; a lane leaves the plaza for the bridge over the river.
 */
export interface VillagePlan {
  church: Hex
  departments: Map<string, Place>
  /** The campfire, the review tent and the pile of the day's presents, on the plaza. */
  fire: Hex
  tent: Hex
  stock: Hex
  /** The mill, by the wheat fields at the west end of the street. */
  mill: Place
  /** Where the canoe moors on the river, and the end of the lane before the bridge. */
  dock: Place
  bridge: Hex
}

/** The street never runs straight for long: west, north-west, west, south-west, and again. */
const WESTWARDS = [WEST, NORTH_WEST, WEST, SOUTH_WEST]
const EASTWARDS = [EAST, NORTH_EAST, EAST, SOUTH_EAST]
/** The lane from the plaza to the far bank: the second step crosses the bridge. */
const LANE = [SOUTH_EAST, SOUTH_WEST, SOUTH_WEST]
/** The sides of a street hexagon a building can stand on: to the north of it, then to the south. */
const SIDES = [
  [NORTH_WEST, NORTH_EAST],
  [SOUTH_WEST, SOUTH_EAST],
]

/** Lay a village on a land, around the origin. The river is not its own: see `layoutValley`. */
function layVillage(land: Land, taskTypes: string[]): VillagePlan {
  const church = { q: 0, r: 0 }
  const ring = DIRECTIONS.map((_, direction) => step(church, direction))
  for (const hex of [church, ...ring]) land.tiles.set(keyOf(hex), 'plaza')
  // Every side of the plaza leads to the church.
  ring.forEach((hex, direction) => trace(land, 'road', hex, [(direction + 3) % 6]))

  const [, bridge] = trace(land, 'road', ring[SOUTH_WEST], LANE)
  land.tiles.set(keyOf(bridge), 'bridge')

  // A street hexagon has room for a building on each side, less where the street bends:
  // both streets are made long enough for three buildings out of four places, and two to spare.
  const length = Math.ceil(taskTypes.length / 3) + 2
  const streets = [trace(land, 'road', ring[WEST], repeat(WESTWARDS, length)), trace(land, 'road', ring[EAST], repeat(EASTWARDS, length))]

  /** Take the first free hexagon on a side of a street hexagon, if any. */
  const settle = (gate: Hex, side: number[]): Place | undefined => {
    const spot = side.map((direction) => step(gate, direction)).find((hex) => !land.tiles.has(keyOf(hex)))
    if (spot) land.tiles.set(keyOf(spot), 'built')
    return spot && { spot, gate }
  }

  // Departments settle from the plaza outwards: by turns on the west and east streets, north then south.
  const slots = streets[0].flatMap((_, along) => SIDES.flatMap((side) => streets.map((street) => ({ gate: street[along], side }))))
  const departments = new Map<string, Place>()
  let next = 0
  for (const taskType of taskTypes) {
    let place: Place | undefined
    while (!place && next < slots.length) place = settle(slots[next].gate, slots[next++].side)
    if (place) departments.set(taskType, place)
  }

  // The mill and its wheat fields close the west street.
  const end = streets[0].at(-1)!
  const mill = settle(end, SIDES[0]) ?? settle(end, SIDES[1])!
  for (const hex of [step(end, WEST), step(end, WEST, 2), step(end, SOUTH_WEST), step(step(end, WEST), NORTH_WEST)]) {
    if (!land.tiles.has(keyOf(hex))) land.tiles.set(keyOf(hex), 'field')
  }

  return {
    church,
    departments,
    fire: ring[NORTH_EAST],
    tent: ring[NORTH_WEST],
    stock: ring[SOUTH_EAST],
    mill,
    dock: { spot: step(bridge, WEST), gate: step(bridge, NORTH_EAST) },
    bridge,
  }
}

// ----------------------------------------------------------------- valley

/**
 * The studio's valley: one map that holds every village, each exactly as it is seen from close.
 * Villages stand in rows; a river winds along each row, under the bridge of every village.
 */
export interface ValleyLayout extends Land {
  /** The village of each project, in the order given. */
  villages: VillagePlan[]
}

/** Hexagons of forest between two villages, and around the outermost ones. */
const FOREST = 4
/** The river goes two hexagons east, the first being straight enough for a bridge, then winds south and back. */
const RIVERWARDS = [EAST, EAST, SOUTH_EAST, EAST, NORTH_EAST]
/** How far east the river is after each round of its pattern: bridges must stand that far apart. */
const RIVER_PERIOD = 4

const moved = (place: Place, by: Hex): Place => ({ spot: add(place.spot, by), gate: add(place.gate, by) })

/** `villages` gives the task types of each project: one village each. */
export function layoutValley(villages: string[][]): ValleyLayout {
  // Each village is first laid alone, around the origin, to learn how much room the largest needs.
  const alone = villages.map((taskTypes) => {
    const land = emptyLand()
    return { land, village: layVillage(land, taskTypes) }
  })
  const hexes = alone.flatMap(({ land }) => [...land.tiles.keys()].map(hexOf))
  const span = (values: number[]) => (values.length ? Math.max(...values) - Math.min(...values) : 0)
  const width = Math.ceil((span(hexes.map(eastOf)) + FOREST) / RIVER_PERIOD) * RIVER_PERIOD
  // An even number of rows keeps the villages of all rows in line.
  const depth = Math.ceil((span(hexes.map((hex) => hex.r)) + FOREST) / 2) * 2
  // The number of villages per row keeps the valley roughly square: a row is 0.87 hexagon widths deep.
  const perRow = Math.max(1, Math.ceil(Math.sqrt((villages.length * depth * 0.87) / Math.max(1, width))))

  const valley: ValleyLayout = { ...emptyLand(), villages: [] }
  alone.forEach(({ land, village }, index) => {
    const r = Math.floor(index / perRow) * depth
    const by = { q: (index % perRow) * width - r / 2, r }
    for (const [key, ground] of land.tiles) valley.tiles.set(keyOf(add(hexOf(key), by)), ground)
    for (const [key, leads] of land.roads) valley.roads.set(keyOf(add(hexOf(key), by)), leads)
    valley.villages.push({
      church: add(village.church, by),
      departments: new Map([...village.departments].map(([taskType, place]) => [taskType, moved(place, by)])),
      fire: add(village.fire, by),
      tent: add(village.tent, by),
      stock: add(village.stock, by),
      mill: moved(village.mill, by),
      dock: moved(village.dock, by),
      bridge: add(village.bridge, by),
    })
  })

  // The forest fills the rest: a rectangle around all villages, or around the origin of an empty valley.
  const built = [...valley.tiles.keys()].map(hexOf)
  const [easts, rows] = [built.map(eastOf), built.map((hex) => hex.r)]
  const [west, east] = [Math.min(0, ...easts) - FOREST, Math.max(0, ...easts) + FOREST]
  const [north, south] = [Math.min(0, ...rows) - FOREST, Math.max(0, ...rows) + FOREST]
  for (let r = north; r <= south; r++) {
    for (let q = Math.ceil(west - r / 2); eastOf({ q, r }) <= east; q++) {
      if (!valley.tiles.has(keyOf({ q, r }))) valley.tiles.set(keyOf({ q, r }), 'grass')
    }
  }

  // One river per row of villages, from the west edge to the east edge, straight under each bridge.
  const rounds = Math.ceil((east - west) / RIVER_PERIOD) + 2
  for (let index = 0; index < valley.villages.length; index += perRow) {
    const { bridge } = valley.villages[index]
    // The river starts west of the map, a whole number of rounds before the hexagon west of the first bridge.
    const source = step(bridge, WEST, 1 + RIVER_PERIOD * Math.ceil((eastOf(bridge) - west) / RIVER_PERIOD))
    for (const hex of trace(valley, 'river', source, repeat(RIVERWARDS, rounds * RIVERWARDS.length))) {
      // Beyond the edges, the river leaves the map.
      if (eastOf(hex) < west || eastOf(hex) > east) valley.tiles.delete(keyOf(hex))
    }
  }
  return valley
}
