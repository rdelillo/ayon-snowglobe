// Where things stand, on a map of hexagons.
// Pure geometry: the same input always gives the same map.
import { quarterOf, type Quarter } from './quarters'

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
  /** The road hexagon at its door: where its versions join the road. */
  gate: Hex
}

/**
 * A village grows around its church, which stands in the middle of a plaza with the warehouse,
 * the review ground, the pile of the day and the campfire. Streets leave the plaza and wind outwards,
 * branch, end in dead ends, and open here and there on a small square; the departments line them,
 * the first ones nearest the church. A lane leaves southwards for the bridge, a road westwards for the mill.
 */
export interface VillagePlan {
  church: Hex
  departments: Map<string, Place>
  /** On the plaza: the campfire, the review ground, the pile of the day's versions, the warehouse. */
  fire: Hex
  tent: Hex
  stock: Hex
  warehouse: Hex
  /** The small squares the streets open on. */
  squares: Hex[]
  /** The canals down the middle of the streets that leave the plaza, each from the plaza outwards: work comes in by them. */
  canals: Hex[][]
  /** For each department, the lots beside its own it can spread onto: at most `MOST_LOTS - 1`. */
  yards: Map<string, Hex[]>
  /** The mill, by the wheat fields at the end of the road that leaves the village westwards. */
  mill: Place
  /** The landing pad, across that road from the mill, out of the village: what comes from the sky comes down there. */
  pad: Place
  /** Where the canoe moors on the river, and the end of the lane before the bridge. */
  dock: Place
  bridge: Hex
  /** How many hexagons the village reaches from its church: its farthest street or building. */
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
export const neighbours = (hex: Hex) => DIRECTIONS.map((_, direction) => step(hex, direction))

/** A repeatable run of pseudo-random numbers in [0, 1): the same seed, the same village. */
function randomFrom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}
/** A number for a name, to seed its village. */
export const seedOf = (name: string) => [...name].reduce((hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619), 2166136261)

/** The road to the mill crosses the village straight, then never runs straight for long: north-west, west, south-west, and again. */
const WESTWARDS = [WEST, WEST, NORTH_WEST, WEST, SOUTH_WEST]
/** The lane to the bridge zigzags southwards. */
const SOUTHWARDS = [SOUTH_EAST, SOUTH_WEST]
/** Around the church: who stands on which side of the plaza (the review, a step further out). The east and the south-west are left free: streets leave there. */
const [WAREHOUSE_SIDE, REVIEW_SIDE, FIRE_SIDE, PILE_SIDE] = [NORTH_EAST, NORTH_WEST, WEST, SOUTH_EAST]
/** The sides of a road hexagon a building can stand on: to the north of it, then to the south. */
const SIDES = [
  [NORTH_WEST, NORTH_EAST],
  [SOUTH_WEST, SOUTH_EAST],
]
/** A street runs this many hexagons at most before it ends; this share of them end on a small square. */
const [LONGEST_STREET, SQUARE_SHARE] = [4, 0.35]
/** A workshop stands on one lot, and spreads onto at most this many in all. */
export const MOST_LOTS = 3
/** How far the lane and the road to the mill could ever have to go: their way is kept free that far. */
const KEPT = 60

/** A road laid ahead of time hexagon by hexagon, as the village grows along it: the lane, the road to the mill. */
interface Way {
  from: Hex
  path: Hex[]
  laid: number
}
const wayFrom = (from: Hex, pattern: number[]): Way => {
  const path: Hex[] = []
  for (let hex = from; path.length < KEPT; ) path.push((hex = step(hex, pattern[path.length % pattern.length])))
  return { from, path, laid: 0 }
}

/** A village laid alone, around the origin, waiting for its lane to be taken to the river (see `bridgeOver`). */
interface Laid {
  land: Land
  village: Omit<VillagePlan, 'dock' | 'bridge'>
  lane: Way
}

/** Lay a village on a land, around the origin. The river is not its own: see `layoutValley`. */
function layVillage(taskTypes: string[], seed: number): Laid {
  const land = emptyLand()
  const random = randomFrom(seed)
  const pick = <T>(items: T[]): T => items[Math.floor(random() * items.length)]
  const church = { q: 0, r: 0 }
  const plaza = ringOf(church, 1)
  // The open-air review stands back from the church, one hexagon beyond the plaza, at the end of its own path.
  const review = step(plaza[REVIEW_SIDE], REVIEW_SIDE)
  for (const hex of [church, ...plaza, review]) land.tiles.set(keyOf(hex), 'plaza')
  trace(land, 'road', plaza[REVIEW_SIDE], [REVIEW_SIDE])
  // Every side of the plaza leads to the church, and to the sides next to it: one walks round the church, not through it.
  plaza.forEach((hex, side) => {
    trace(land, 'road', hex, [towards(hex, church)])
    trace(land, 'road', hex, [towards(hex, plaza[(side + 1) % plaza.length])])
  })

  /** Every road hexagon off the plaza: where a street may branch, and what a building may stand beside. */
  const streets: Hex[] = []
  const squares: Hex[] = []
  const canals: Hex[][] = []
  // The lane and the road to the mill both leave the plaza by its south-west; their way is kept free from the start.
  const exit = plaza[SOUTH_WEST]
  const [lane, millRoad] = [wayFrom(exit, SOUTHWARDS), wayFrom(exit, WESTWARDS)]
  const kept = new Set([...lane.path, ...millRoad.path].map(keyOf))
  const isFree = (hex: Hex) => !land.tiles.has(keyOf(hex)) && !kept.has(keyOf(hex))
  const lengthen = (way: Way) => {
    // Its way is kept free only so far.
    if (way.laid >= way.path.length) return
    const [from, to] = [way.path[way.laid - 1] ?? way.from, way.path[way.laid++]]
    trace(land, 'road', from, [towards(from, to)])
    streets.push(to)
  }

  /**
   * Whether a street may go on from one hexagon to the next: onto free ground, never back towards the church,
   * and touching no other street, so that there is room for buildings between two streets.
   * Its first hexagon may touch the street it leaves, beside the corner it turns.
   */
  const canGo = (from: Hex, to: Hex, isFirst: boolean) =>
    isFree(to) &&
    distance(to, church) >= Math.max(2, distance(from, church)) &&
    neighbours(to).every((hex) => keyOf(hex) === keyOf(from) || !land.roads.has(keyOf(hex)) || (isFirst && distance(hex, from) === 1))

  /** A new street from a road hexagon: it winds a little, runs until it is blocked or long enough, and may end on a square. */
  const branch = (from: Hex, heading = pick(DIRECTIONS.map((_, direction) => direction).filter((each) => canGo(from, step(from, each), true)))) => {
    if (heading === undefined) return false
    const length = 2 + Math.floor(random() * (LONGEST_STREET - 1))
    let [here, laid] = [from, 0]
    const path = [from]
    for (; laid < length; laid++) {
      // Mostly straight on, sometimes a turn to one side or the other.
      const turns = random() < 0.6 ? [0, 1, 5] : random() < 0.5 ? [1, 0, 5] : [5, 0, 1]
      const turn = (laid ? turns : [0]).find((each) => canGo(here, step(here, (heading + each) % 6), laid === 0))
      if (turn === undefined) break
      heading = (heading + turn) % 6
      const [next] = trace(land, 'road', here, [heading])
      streets.push((here = next))
      path.push(here)
    }
    // A street that leaves the plaza has a canal down its middle.
    if (laid >= 2 && distance(from, church) === 1) canals.push(path)
    if (laid >= 2 && random() < SQUARE_SHARE) {
      land.tiles.set(keyOf(here), 'plaza')
      squares.push(here)
    }
    return laid > 0
  }

  // Each hexagon gets its place in the queue for building ground once: nearer the church first, ties shuffled.
  const queue = new Map<string, number>()
  /**
   * The ground the departments would take: free hexagons beside a street, nearest the church first,
   * never two side by side, so that every workshop stands out.
   */
  const grounds = () => {
    const found = new Map<string, Hex>()
    const isBesideWorkshop = (hex: Hex) => neighbours(hex).some((each) => land.tiles.get(keyOf(each)) === 'built')
    for (const street of streets) for (const hex of neighbours(street)) if (isFree(hex) && !isBesideWorkshop(hex)) found.set(keyOf(hex), hex)
    for (const [key, hex] of found) if (!queue.has(key)) queue.set(key, distance(hex, church) + random() * 0.9)
    const taken: Hex[] = []
    for (const key of [...found.keys()].sort((a, b) => queue.get(a)! - queue.get(b)!)) {
      if (taken.every((hex) => distance(hex, found.get(key)!) > 1)) taken.push(found.get(key)!)
    }
    return taken
  }

  // The high street leaves the plaza eastwards; the lane and the road to the mill start off.
  branch(plaza[EAST], EAST)
  lengthen(lane)
  lengthen(millRoad)
  const bearing = (hex: Hex) => Math.atan2(-hex.r * Math.sqrt(3), 2 * eastOf(hex))
  const members = (quarter: Quarter) => taskTypes.filter((taskType) => quarterOf(taskType) === quarter)
  // Each quarter takes an arc round the plaza as wide as its share of the departments: the assets centred on the north,
  // the others before them anticlockwise (to the east), the shots after them (to the west and the south).
  const share = (quarter: Quarter) => (2 * Math.PI * members(quarter).length) / Math.max(1, taskTypes.length)
  const assetsFrom = Math.PI / 2 - share('assets') / 2
  const QUARTERS: [Quarter, number, number][] = [
    ['others', assetsFrom - share('others'), share('others')],
    ['assets', assetsFrom, share('assets')],
    ['shots', assetsFrom + share('assets'), share('shots')],
  ]
  /** How far round anticlockwise from a bearing a hexagon stands, seen from the church: from 0 up to a full turn. */
  const turnFrom = (from: number, hex: Hex) => (((bearing(hex) - from) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
  /**
   * The one quarter a hexagon lies in: the first whose arc holds it. A hexagon right on the line between two arcs
   * could be counted in both by rounding: it is given to the first only. One in none, by rounding too, goes to the last.
   */
  const quarterAt = (hex: Hex) => (QUARTERS.find(([, from, width]) => turnFrom(from, hex) < width) ?? QUARTERS[QUARTERS.length - 1])[0]
  /** Whether there is ground enough in each quarter's arc for its departments. */
  const isRoomy = () => {
    const ground = grounds()
    return QUARTERS.every(([quarter]) => ground.filter((hex) => quarterAt(hex) === quarter).length >= members(quarter).length)
  }
  // The village grows until every quarter has ground for its departments, and a few streets at least.
  // Its ground is measured again only when a street was laid: a try that laid nothing changed nothing.
  for (let [tries, failed, isGrown] = [0, 0, true]; tries < 5000; tries++) {
    if (isGrown && isRoomy() && streets.length >= 12) break
    // A new street from anywhere; when none will go, the lane or the road to the mill goes one hexagon further.
    // Of four streets or sides of the plaza drawn by lot, the new one leaves the nearest the church: the village stays round and compact.
    const starts = [...plaza, ...streets]
    const from = [pick(starts), pick(starts), pick(starts), pick(starts)].sort((one, other) => distance(one, church) - distance(other, church))[0]
    isGrown = branch(from)
    failed = isGrown ? 0 : failed + 1
    if (failed > 12) {
      lengthen(pick([lane, millRoad]))
      ;[failed, isGrown] = [0, true]
    }
  }

  // The departments take their ground by quarters (see above).
  const departments = new Map<string, Place>()
  for (const [quarter, from] of QUARTERS) {
    // The quarter's ground nearest the church, then taken round the plaza anticlockwise, in the project's order.
    const ground = grounds()
      .filter((hex) => quarterAt(hex) === quarter)
      .slice(0, members(quarter).length)
      .sort((one, other) => turnFrom(from, one) - turnFrom(from, other))
    // Should a quarter still lack ground, its last departments take the free ground nearest the church, wherever it is.
    members(quarter).forEach((taskType, nth) => settleDepartment(taskType, ground[nth] ?? grounds()[0]))
  }
  function settleDepartment(taskType: string, spot: Hex | undefined) {
    if (!spot) return
    const gate = neighbours(spot)
      .filter((hex) => streets.some((street) => keyOf(street) === keyOf(hex)))
      .sort((a, b) => distance(a, church) - distance(b, church))[0]
    land.tiles.set(keyOf(spot), 'built')
    departments.set(taskType, { spot, gate })
  }
  // Each workshop keeps up to two lots of free ground beside its own, one each in turn: it spreads onto them as it grows busy.
  // Each lot it keeps touches its own and the one kept before: together they make one parcel, never a row.
  const yards = new Map<string, Hex[]>([...departments.keys()].map((taskType) => [taskType, []]))
  for (let round = 1; round < MOST_LOTS; round++) {
    for (const [taskType, { spot }] of departments) {
      const kept = yards.get(taskType)!
      const lot = neighbours(spot).find((hex) => isFree(hex) && kept.every((other) => distance(other, hex) === 1))
      if (!lot) continue
      land.tiles.set(keyOf(lot), 'built')
      yards.get(taskType)!.push(lot)
    }
  }
  const reach = Math.max(3, ...[...land.tiles.keys()].map((key) => distance(hexOf(key), church)))

  // The road to the mill goes on until it is out of the village; the mill and its wheat fields close it.
  while (distance(millRoad.path[millRoad.laid - 1], church) <= reach) lengthen(millRoad)
  const end = millRoad.path[millRoad.laid - 1]
  /** Take the first free hexagon on a side of a road hexagon, if any. */
  const settle = (gate: Hex, side: number[]): Place | undefined => {
    const spot = side.map((direction) => step(gate, direction)).find((hex) => !land.tiles.has(keyOf(hex)))
    if (spot) land.tiles.set(keyOf(spot), 'built')
    return spot && { spot, gate }
  }
  const mill = settle(end, SIDES[0]) ?? settle(end, SIDES[1])!
  // Across the road from the mill, or by the hexagon of road before; the mill's own place if there is no room at all.
  const before = millRoad.path[millRoad.laid - 2] ?? end
  const [across, beside] = SIDES[0].some((direction) => keyOf(step(end, direction)) === keyOf(mill.spot)) ? [SIDES[1], SIDES[0]] : SIDES
  const pad = settle(end, across) ?? settle(end, beside) ?? settle(before, across) ?? settle(before, beside) ?? mill
  for (const hex of [step(end, WEST), step(end, WEST, 2), step(end, SOUTH_WEST), step(step(end, WEST), NORTH_WEST)]) {
    if (!land.tiles.has(keyOf(hex))) land.tiles.set(keyOf(hex), 'field')
  }
  const village = { church, departments, yards, fire: plaza[FIRE_SIDE], tent: review, stock: plaza[PILE_SIDE], warehouse: plaza[WAREHOUSE_SIDE], squares, canals, mill, pad, reach }
  return { land, village, lane }
}

/** How many hexagons a village's lane needs to be out of the village. */
const laneOut = ({ village, lane }: Laid) => lane.path.findIndex((hex) => distance(hex, village.church) > village.reach) + 1

/**
 * Take the lane to the river, `length` hexagons from the plaza, and cross it two steps further: the bridge is the first of them.
 * Every village of the valley takes its lane as far, so that their bridges stand on one line.
 */
function bridgeOver(laid: Laid, length: number): VillagePlan {
  const { land, lane } = laid
  const end = lane.path[length - 1]
  trace(land, 'road', lane.path[lane.laid - 1] ?? lane.from, lane.path.slice(lane.laid, length).map((hex, nth, rest) => towards(rest[nth - 1] ?? lane.path[lane.laid - 1] ?? lane.from, hex)))
  const [bridge] = trace(land, 'road', end, [SOUTH_WEST, SOUTH_WEST])
  land.tiles.set(keyOf(bridge), 'bridge')
  return { ...laid.village, dock: { spot: step(bridge, WEST), gate: step(bridge, NORTH_EAST) }, bridge }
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

/** `villages` gives the task types of each project: one village each; `seeds`, what makes each village its own. */
export function layoutValley(villages: string[][], seeds: number[] = villages.map((_, index) => index)): ValleyLayout {
  // Each village is first laid alone, around the origin, to learn how much room the largest needs.
  const laid = villages.map((taskTypes, index) => layVillage(taskTypes, seeds[index]))
  const lane = Math.max(0, ...laid.map(laneOut))
  const alone = laid.map((each) => ({ land: each.land, village: bridgeOver(each, lane) }))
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
      squares: village.squares.map((hex) => add(hex, by)),
      canals: village.canals.map((canal) => canal.map((hex) => add(hex, by))),
      yards: new Map([...village.yards].map(([taskType, lots]) => [taskType, lots.map((hex) => add(hex, by))])),
      mill: moved(village.mill, by),
      pad: moved(village.pad, by),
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
