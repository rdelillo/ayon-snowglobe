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
 * A village is built in rounds around its church, which stands in the middle of a small plaza
 * with the warehouse, the review ground, the pile of the day and the campfire.
 * A round street circles the plaza, and the departments stand in a crown around that street;
 * a large village has a second street and a second crown around the first. A lane leaves southwards
 * for the bridge over the river, and a road westwards for the mill.
 */
export interface VillagePlan {
  church: Hex
  departments: Map<string, Place>
  /** On the plaza: the campfire, the review ground, the pile of the day's presents, the warehouse. */
  fire: Hex
  tent: Hex
  stock: Hex
  warehouse: Hex
  /** The mill, by the wheat fields at the end of the road that leaves the village westwards. */
  mill: Place
  /** Where the canoe moors on the river, and the end of the lane before the bridge. */
  dock: Place
  bridge: Hex
  /** How many hexagons the village reaches from its church: its last crown. */
  reach: number
}

/** How many steps lie between two hexagons. */
export function distance(a: Hex, b: Hex): number {
  const [q, r] = [a.q - b.q, a.r - b.r]
  return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r))
}

/** The hexagons at `radius` steps from one, in a round: from the east, anticlockwise. */
export function ringOf(centre: Hex, radius: number): Hex[] {
  const ring: Hex[] = []
  let hex = step(centre, EAST, radius)
  for (const direction of [NORTH_WEST, WEST, SOUTH_WEST, SOUTH_EAST, EAST, NORTH_EAST]) {
    for (let nth = 0; nth < radius; nth++) {
      ring.push(hex)
      hex = step(hex, direction)
    }
  }
  return ring
}

/** The direction that leads from a hexagon to a neighbour of it. */
const towards = (from: Hex, to: Hex) => DIRECTIONS.findIndex(({ q, r }) => from.q + q === to.q && from.r + r === to.r)

/** The road to the mill crosses the crown straight, then never runs straight for long: north-west, west, south-west, and again. */
const WESTWARDS = [WEST, WEST, NORTH_WEST, WEST, SOUTH_WEST]
/** The lane to the bridge zigzags southwards. */
const SOUTHWARDS = [SOUTH_EAST, SOUTH_WEST]
/** Around the church: who stands on which side of the plaza. The east and the south-west are left free to walk through. */
const [WAREHOUSE_SIDE, REVIEW_SIDE, FIRE_SIDE, PILE_SIDE] = [NORTH_EAST, NORTH_WEST, WEST, SOUTH_EAST]
/** The sides of a road hexagon a building can stand on: to the north of it, then to the south. */
const SIDES = [
  [NORTH_WEST, NORTH_EAST],
  [SOUTH_WEST, SOUTH_EAST],
]

/** Lay a village on a land, around the origin. The river is not its own: see `layoutValley`. */
function layVillage(land: Land, taskTypes: string[]): VillagePlan {
  const church = { q: 0, r: 0 }
  const plaza = ringOf(church, 1)
  for (const hex of [church, ...plaza]) land.tiles.set(keyOf(hex), 'plaza')
  // Every side of the plaza leads to the church.
  plaza.forEach((hex) => trace(land, 'road', hex, [towards(hex, church)]))

  // As many crowns as the departments need. A street runs round at every even distance from the church,
  // a crown of buildings at every odd one after it: six hexagons per step from the church, less the two
  // that the lane and the road to the mill cross. The first crown holds 16, the second 28.
  let [crowns, room] = [1, 16]
  while (room < taskTypes.length) room += 12 * ++crowns + 4
  const reach = 2 * crowns + 1
  const streets = Array.from({ length: crowns }, (_, nth) => ringOf(church, 2 * nth + 2))
  for (const street of streets) {
    trace(land, 'road', street[0], street.map((hex, nth) => towards(hex, street[(nth + 1) % street.length])))
  }

  // The first street is joined to the plaza where the plaza is free: from its east and from its south-west.
  const first = streets[0]
  for (const [nth, side] of [[1, EAST], [11, EAST], [7, SOUTH_WEST], [9, SOUTH_WEST]]) trace(land, 'road', first[nth], [towards(first[nth], plaza[side])])

  /** A road that leaves the first street outwards, crossing the crowns and the streets, until it is out of the village. */
  const leave = (from: Hex, pattern: number[]): Hex[] => {
    const steps: number[] = []
    for (let hex = from; distance(hex, church) <= reach; hex = step(hex, steps.at(-1)!)) steps.push(pattern[steps.length % pattern.length])
    return trace(land, 'road', from, steps)
  }

  // The lane leaves by the south, and crosses the river two steps further: the bridge is the first of them.
  const lane = leave(first[9], SOUTHWARDS)
  const [bridge] = trace(land, 'road', lane.at(-1)!, [SOUTH_WEST, SOUTH_WEST])
  land.tiles.set(keyOf(bridge), 'bridge')
  // The road to the mill leaves by the west.
  const end = leave(first[7], WESTWARDS).at(-1)!

  // Departments settle around each street, spread evenly round the crown: the first crown first.
  const departments = new Map<string, Place>()
  let settled = 0
  streets.forEach((street, nth) => {
    const crown = ringOf(church, 2 * nth + 3).filter((hex) => !land.tiles.has(keyOf(hex)))
    const here = Math.min(crown.length, taskTypes.length - settled)
    for (let slot = 0; slot < here; slot++) {
      const spot = crown[Math.floor((slot * crown.length) / here)]
      const gate = street.find((hex) => towards(spot, hex) >= 0)!
      land.tiles.set(keyOf(spot), 'built')
      departments.set(taskTypes[settled++], { spot, gate })
    }
  })

  /** Take the first free hexagon on a side of a road hexagon, if any. */
  const settle = (gate: Hex, side: number[]): Place | undefined => {
    const spot = side.map((direction) => step(gate, direction)).find((hex) => !land.tiles.has(keyOf(hex)))
    if (spot) land.tiles.set(keyOf(spot), 'built')
    return spot && { spot, gate }
  }
  // The mill and its wheat fields close the road to the west.
  const mill = settle(end, SIDES[0]) ?? settle(end, SIDES[1])!
  for (const hex of [step(end, WEST), step(end, WEST, 2), step(end, SOUTH_WEST), step(step(end, WEST), NORTH_WEST)]) {
    if (!land.tiles.has(keyOf(hex))) land.tiles.set(keyOf(hex), 'field')
  }

  return {
    church,
    departments,
    fire: plaza[FIRE_SIDE],
    tent: plaza[REVIEW_SIDE],
    stock: plaza[PILE_SIDE],
    warehouse: plaza[WAREHOUSE_SIDE],
    mill,
    dock: { spot: step(bridge, WEST), gate: step(bridge, NORTH_EAST) },
    bridge,
    reach,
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
const FOREST = 6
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
      warehouse: add(village.warehouse, by),
      mill: moved(village.mill, by),
      dock: moved(village.dock, by),
      bridge: add(village.bridge, by),
      reach: village.reach,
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
