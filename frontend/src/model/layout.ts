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
export type Ground = 'grass' | 'lawn' | 'road' | 'plaza' | 'river' | 'bridge' | 'field' | 'built'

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
export const step = (hex: Hex, direction: number, times = 1): Hex => ({
  q: hex.q + DIRECTIONS[direction].q * times,
  r: hex.r + DIRECTIONS[direction].r * times,
})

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

/**
 * The shapes a road hexagon can be drawn in, by the neighbours it leads to when not turned (see `DIRECTIONS`): every way
 * a road can leave a hexagon, as the 3D pack has them all. Two are each other's mirror: a fork to the left, to the right.
 */
export const ROAD_SHAPES = {
  end: [3],
  straight: [0, 3],
  bend: [1, 3],
  sharp: [2, 3],
  fork: [0, 3, 5],
  forkLeft: [0, 1, 3],
  wye: [1, 3, 5],
  fan: [2, 3, 4],
  four: [0, 2, 3, 4],
  twoPairs: [1, 2, 4, 5],
  fourInARow: [0, 3, 4, 5],
  five: [1, 2, 3, 4, 5],
  all: [0, 1, 2, 3, 4, 5],
}

/** How many sixths to turn a shape so that it leads to these neighbours, if it can. */
export function turnOf(shape: number[], exits: number[]): number | undefined {
  const wanted = [...new Set(exits)].sort().join()
  return [0, 1, 2, 3, 4, 5].find((turn) => shape.map((lead) => (lead + turn) % 6).sort().join() === wanted)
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

// ---------------------------------------------------------------- snow globe

/** Something standing beside a road. */
export interface Place {
  spot: Hex
  /** The road hexagon at its door: where its versions join the road. */
  gate: Hex
}

/**
 * A snow globe grows around its Studio, which stands in the middle of a plaza with the warehouse,
 * the review ground, the pile of the day and the campfire. Streets leave the plaza and wind outwards,
 * branch, and each leads to a door; here and there one opens on a small square; the departments line them,
 * the first ones nearest the Studio. A lane leaves southwards for the bridge, a road westwards for the landing pad and the mill.
 */
export interface SnowGlobePlan {
  studio: Hex
  departments: Map<string, Place>
  /** On the plaza: the campfire, the review ground, the warehouse, and where the day's versions come in: its door. */
  fire: Hex
  tent: Hex
  stock: Hex
  warehouse: Hex
  /** The small squares the streets open on. */
  squares: Hex[]
  /** The canals along the streets that leave the plaza, each from the plaza outwards: work comes in by them. */
  canals: Hex[][]
  /** For each department, the lots beside its own it can spread onto: at most `MOST_LOTS - 1`. */
  yards: Map<string, Hex[]>
  /** The mill, by the wheat fields at the end of the road that leaves the snow globe westwards. */
  mill: Place
  /** The landing pad, on the road to the mill just out of the snow globe, alone on its lawn: what comes from the sky comes down there. */
  pad: Place
  /** Where the canoe moors on the river, and the end of the lane before the bridge. */
  dock: Place
  /** The boathouse of the deliveries: on the bank between that end of the lane and the mooring, on a lawn of its own. */
  boathouse: Hex
  bridge: Hex
  /** How many hexagons the snow globe reaches from its Studio: its farthest street or building. */
  reach: number
}

/** How many steps lie between two hexagons. */
export function distance(a: Hex, b: Hex): number {
  const [q, r] = [a.q - b.q, a.r - b.r]
  return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r))
}

/** The hexagons at `radius` steps from one, in a round: from the east, anticlockwise. */
function ringOf(centre: Hex, radius: number): Hex[] {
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
export const towards = (from: Hex, to: Hex) => DIRECTIONS.findIndex(({ q, r }) => from.q + q === to.q && from.r + r === to.r)
export const neighbours = (hex: Hex) => DIRECTIONS.map((_, direction) => step(hex, direction))

/** A repeatable run of pseudo-random numbers in [0, 1): the same seed, the same snowglobe. */
function randomFrom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}
/** A number for a name, to seed its snowglobe. */
export const seedOf = (name: string) => [...name].reduce((hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619), 2166136261)

/** The road to the mill winds westwards: north-west, west or south-west. */
const WESTWARDS = [NORTH_WEST, WEST, SOUTH_WEST]
/** The lane to the bridge winds southwards, and may swing east or west for a step. */
const SOUTHWARDS = [EAST, SOUTH_EAST, SOUTH_WEST, WEST]
/** How often a winding road turns, one sixth of a turn at a time; a street that turns keeps turning the same way so often. */
const [WINDING, SWEEP] = [0.45, 0.7]
/** The sides of the plaza the warehouse, the fire and the pile can take; the review, a step further out, takes a northern one. The east and the south-west are left free: streets leave there. */
const PLAZA_SIDES = [NORTH_EAST, NORTH_WEST, WEST, SOUTH_EAST]
const REVIEW_SIDES = [NORTH_EAST, NORTH_WEST]
/** The sides of a road hexagon a building can stand on: to the north of it, then to the south. */
const SIDES = [
  [NORTH_WEST, NORTH_EAST],
  [SOUTH_WEST, SOUTH_EAST],
]
/** The quarry stands further than this many hexagons from the landing pad, the pad's gate at least as far from the Studio: near enough for the three to fill their globe together. */
const APART = 2
/** A workshop stands on one lot, and spreads onto at most this many in all. */
const MOST_LOTS = 3
/** How far the lane and the road to the mill could ever have to go: their way is kept free that far. */
const KEPT = 60

/** A road laid ahead of time hexagon by hexagon, as the snow globe grows along it: the lane, the road to the mill. */
interface Way {
  from: Hex
  path: Hex[]
  laid: number
}
/**
 * A road that winds within `heading`, a few neighbouring directions in turn: it turns one sixth at a time, so that it
 * curves, never zigzags. Of three directions or more, it stays one step only at either end. It goes where `isClear` lets
 * it, the nearest direction first; where nothing is clear, where `isOpen` at least does.
 */
const wayFrom = (from: Hex, heading: number[], random: () => number, isClear = (_hex: Hex, _nth: number) => true, isOpen = isClear): Way => {
  const path: Hex[] = []
  const isAside = (nth: number) => heading.length >= 3 && (nth === 0 || nth === heading.length - 1)
  let nth = Math.floor(heading.length / 2)
  for (let hex = from; path.length < KEPT; ) {
    if (isAside(nth)) nth += nth === 0 ? 1 : -1
    else if (random() < WINDING) nth = Math.min(heading.length - 1, Math.max(0, nth + (random() < 0.5 ? -1 : 1)))
    const here = hex
    const ways = [nth, nth - 1, nth + 1, nth - 2, nth + 2, nth - 3, nth + 3].filter((each) => each >= 0 && each < heading.length)
    const at = path.length
    nth = ways.find((each) => isClear(step(here, heading[each]), at)) ?? ways.find((each) => isOpen(step(here, heading[each]), at)) ?? nth
    path.push((hex = step(hex, heading[nth])))
  }
  return { from, path, laid: 0 }
}

/** A snow globe laid alone, around the origin, waiting for its lane to be taken to the river (see `bridgeOver`). */
interface Laid {
  land: Land
  snowGlobe: Omit<SnowGlobePlan, 'dock' | 'boathouse' | 'bridge'>
  lane: Way
}

/** Lay a snow globe on a land, around the origin. The river is not its own: see `layoutSnowGlobe`. */
function laySnowGlobe(taskTypes: string[], seed: number): Laid {
  const land = emptyLand()
  const random = randomFrom(seed)
  const pick = <T>(items: T[]): T => items[Math.floor(random() * items.length)]
  /**
   * What makes the snow globe its own, drawn once from its seed: how long its streets run, how often they turn,
   * how many end on a square, how tightly it keeps round its Studio, how many streets it has, which way its quarters face,
   * and where things stand on its plaza.
   */
  const character = {
    longest: 3 + Math.floor(random() * 4),
    squares: 0.15 + random() * 0.4,
    straight: 0.15 + random() * 0.3,
    tight: 2 + Math.floor(random() * 4),
    streets: 8 + Math.floor(random() * 11),
    facing: random() * 2 * Math.PI,
  }
  const reviewSide = pick(REVIEW_SIDES)
  // Drawn one by one, never by a shuffling sort, whose order differs from one browser to another.
  const free = PLAZA_SIDES.filter((side) => side !== reviewSide)
  // A third side is still drawn, as when the pile had its own: each project keeps the plaza it had.
  const [warehouseSide, fireSide] = [0, 1, 2].map(() => free.splice(Math.floor(random() * free.length), 1)[0])
  const studio = { q: 0, r: 0 }
  const plaza = ringOf(studio, 1)
  // The open-air review stands back from the Studio, one hexagon beyond the plaza, at the end of its own path.
  const review = step(plaza[reviewSide], reviewSide)
  for (const hex of [studio, ...plaza, review]) land.tiles.set(keyOf(hex), 'plaza')
  // Around the review, a lawn: no workshop, lot, street nor tree comes close, so that it stands out.
  for (const hex of neighbours(review)) if (!land.tiles.has(keyOf(hex))) land.tiles.set(keyOf(hex), 'lawn')
  // Behind the warehouse, a lawn too, three hexagons of it: the largest house of the plaza is wider than its hexagon
  // and stands back on it. No workshop, lot nor street at its back or at its back corners.
  for (const turn of [5, 0, 1]) {
    const behind = step(plaza[warehouseSide], (warehouseSide + turn) % 6)
    if (!land.tiles.has(keyOf(behind))) land.tiles.set(keyOf(behind), 'lawn')
  }
  trace(land, 'road', plaza[reviewSide], [reviewSide])
  // Every side of the plaza leads to the Studio, and to the sides next to it: one walks round the Studio, not through it.
  plaza.forEach((hex, side) => {
    trace(land, 'road', hex, [towards(hex, studio)])
    trace(land, 'road', hex, [towards(hex, plaza[(side + 1) % plaza.length])])
  })

  /** Every road hexagon off the plaza: where a street may branch, and what a building may stand beside. */
  const streets: Hex[] = []
  const squares: Hex[] = []
  const canals: Hex[][] = []
  // The lane and the road to the mill both leave the plaza by its south-west; their way is kept free from the start.
  const exit = plaza[SOUTH_WEST]
  // Neither crosses the plaza, the review or its lawn. The lane leaves southwards at first, leaving the west to the mill road.
  const isLaid = (hex: Hex) => land.tiles.has(keyOf(hex))
  // Its first step leaves the road to the mill a way out of the plaza: the warehouse's lawn may have taken the others.
  const leavesWayWest = (first: Hex) => WESTWARDS.map((direction) => step(exit, direction)).some((hex) => !isLaid(hex) && keyOf(hex) !== keyOf(first))
  const lane = wayFrom(exit, SOUTHWARDS, random, (hex, nth) => !isLaid(hex) && (nth >= 2 || eastOf(hex) > eastOf(exit) - 1) && (nth > 0 || leavesWayWest(hex)))
  // The road to the mill never meets the lane, nor comes within two hexagons of it once out of the plaza: no two roads side by side.
  const laneKeys = new Set(lane.path.map(keyOf))
  const isOffLane = (hex: Hex) => !isLaid(hex) && !laneKeys.has(keyOf(hex))
  const millRoad = wayFrom(exit, WESTWARDS, random, (hex, nth) => isOffLane(hex) && (nth < 2 || [...laneKeys].every((key) => distance(hexOf(key), hex) > 2)), isOffLane)
  const kept = new Set([...lane.path, ...millRoad.path].map(keyOf))
  // Along which axis each hexagon of the lane and the mill road runs: a street keeps from running alongside them too.
  const keptAxes = new Map<string, number[]>()
  for (const way of [lane, millRoad]) way.path.forEach((hex, nth) => keptAxes.set(keyOf(hex), [...(keptAxes.get(keyOf(hex)) ?? []), towards(way.path[nth - 1] ?? way.from, hex) % 3]))
  /**
   * How many roads a street would run alongside, one hexagon away, going on from `to` along `heading`: two streets side
   * by side look like a grid, not a snowglobe. Its own street does not count.
   */
  const alongside = (to: Hex, heading: number, own: Set<string>) => {
    const axis = heading % 3
    let count = 0
    for (const side of [(axis + 1) % 3, (axis + 2) % 3]) {
      for (const direction of [side, side + 3]) {
        const far = keyOf(step(to, direction, 2))
        if (own.has(far)) continue
        if ((land.roads.get(far) ?? []).some((way) => way % 3 === axis) || keptAxes.get(far)?.includes(axis)) count++
      }
    }
    return count
  }
  const isFree = (hex: Hex) => !land.tiles.has(keyOf(hex)) && !kept.has(keyOf(hex))
  const lengthen = (way: Way) => {
    // Its way is kept free only so far.
    if (way.laid >= way.path.length) return
    const [from, to] = [way.path[way.laid - 1] ?? way.from, way.path[way.laid++]]
    trace(land, 'road', from, [towards(from, to)])
    streets.push(to)
  }

  /**
   * Whether a street may go on from one hexagon to the next: onto free ground, never back towards the Studio,
   * and touching no other street, so that there is room for buildings between two streets. Its first hexagon may touch
   * the street it leaves, beside the corner it turns; and the street it leaves must stay a shape the pack can draw.
   */
  const isRoad = (hex: Hex) => land.roads.has(keyOf(hex))
  const canGo = (from: Hex, to: Hex, isFirst: boolean) =>
    isFree(to) &&
    distance(to, studio) >= Math.max(2, distance(from, studio)) &&
    neighbours(to).every((hex) => keyOf(hex) === keyOf(from) || !isRoad(hex) || (isFirst && distance(hex, from) === 1))

  /** A new street from a road hexagon: it winds a little, runs until it is blocked or long enough, and may end on a square. */
  /** The way a new street leaves a road: one it may take, of those alongside the fewest other roads. */
  const leaving = (from: Hex) => {
    const ways = DIRECTIONS.map((_, direction) => direction).filter((each) => canGo(from, step(from, each), true))
    const fewest = Math.min(...ways.map((each) => alongside(step(from, each), each, new Set([keyOf(from)]))))
    // Where it could only leave alongside another road, no street starts.
    return fewest > 0 ? undefined : pick(ways.filter((each) => alongside(step(from, each), each, new Set([keyOf(from)])) === fewest))
  }
  const branch = (from: Hex, leaves = leaving(from)) => {
    if (leaves === undefined) return false
    let heading = leaves
    const length = 2 + Math.floor(random() * (character.longest - 1))
    let [here, laid] = [from, 0]
    const path = [from]
    // It curves: a turn mostly goes the way the last one went, so that the street sweeps round rather than zigzags.
    let lean = random() < 0.5 ? 1 : 5
    for (; laid < length; laid++) {
      if (random() > SWEEP) lean = 6 - lean
      const turns = random() < character.straight ? [0, lean, 6 - lean] : [lean, 0, 6 - lean]
      // Of the ways it may go, the one that runs alongside the fewest other roads; the first of them, as it was going to.
      const own = new Set(path.map(keyOf))
      const allowed = (laid ? turns : [0]).filter((each) => canGo(here, step(here, (heading + each) % 6), laid === 0))
      const turn = allowed.reduce<number | undefined>((best, each) => {
        if (best === undefined) return each
        const score = (choice: number) => alongside(step(here, (heading + choice) % 6), (heading + choice) % 6, own)
        return score(each) < score(best) ? each : best
      }, undefined)
      // A street that could only go on alongside another road stops there.
      if (turn === undefined || (laid > 0 && alongside(step(here, (heading + turn) % 6), (heading + turn) % 6, own) >= 1)) break
      heading = (heading + turn) % 6
      const [next] = trace(land, 'road', here, [heading])
      streets.push((here = next))
      path.push(here)
    }
    // A street that leaves the plaza has a canal down its middle.
    if (laid >= 2 && distance(from, studio) === 1) canals.push(path)
    if (laid >= 2 && random() < character.squares) {
      land.tiles.set(keyOf(here), 'plaza')
      squares.push(here)
    }
    return laid > 0
  }

  // Each hexagon gets its place in the queue for building ground once: nearer the Studio first, ties shuffled.
  const queue = new Map<string, number>()
  /**
   * The ground the departments would take: free hexagons beside a street, nearest the Studio first,
   * never two side by side, so that every workshop stands out.
   */
  const grounds = () => {
    const found = new Map<string, Hex>()
    const isBesideWorkshop = (hex: Hex) => neighbours(hex).some((each) => land.tiles.get(keyOf(each)) === 'built')
    for (const street of streets) for (const hex of neighbours(street)) if (isFree(hex) && !isBesideWorkshop(hex)) found.set(keyOf(hex), hex)
    for (const [key, hex] of found) if (!queue.has(key)) queue.set(key, distance(hex, studio) + random() * 0.9)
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
  // Each quarter takes an arc round the plaza as wide as its share of the departments: the assets centred on the way
  // the snow globe faces, the others before them anticlockwise, the shots after them.
  const share = (quarter: Quarter) => (2 * Math.PI * members(quarter).length) / Math.max(1, taskTypes.length)
  const assetsFrom = character.facing - share('assets') / 2
  const QUARTERS: [Quarter, number, number][] = [
    ['others', assetsFrom - share('others'), share('others')],
    ['assets', assetsFrom, share('assets')],
    ['shots', assetsFrom + share('assets'), share('shots')],
  ]
  /** How far round anticlockwise from a bearing a hexagon stands, seen from the Studio: from 0 up to a full turn. */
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
  // The snow globe grows until every quarter has ground for its departments, and a few streets at least.
  // Its ground is measured again only when a street was laid: a try that laid nothing changed nothing.
  for (let [tries, failed, isGrown] = [0, 0, true]; tries < 5000; tries++) {
    if (isGrown && isRoomy() && streets.length >= character.streets) break
    // A new street from anywhere; when none will go, the lane or the road to the mill goes one hexagon further.
    // Of a few streets or sides of the plaza drawn by lot, the new one leaves the nearest the Studio: the more drawn, the rounder and tighter the snowglobe.
    const starts = [...plaza, ...streets]
    const from = Array.from({ length: character.tight }, () => pick(starts)).sort((one, other) => distance(one, studio) - distance(other, studio))[0]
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
    // The quarter's ground nearest the Studio, then taken round the plaza anticlockwise, in the project's order.
    const ground = grounds()
      .filter((hex) => quarterAt(hex) === quarter)
      .slice(0, members(quarter).length)
      .sort((one, other) => turnFrom(from, one) - turnFrom(from, other))
    // Should a quarter still lack ground, its last departments take the free ground nearest the Studio, wherever it is.
    members(quarter).forEach((taskType, nth) => settleDepartment(taskType, ground[nth] ?? grounds()[0]))
  }
  function settleDepartment(taskType: string, spot: Hex | undefined) {
    if (!spot) return
    const gate = neighbours(spot)
      .filter((hex) => streets.some((street) => keyOf(street) === keyOf(hex)))
      .sort((a, b) => distance(a, studio) - distance(b, studio))[0]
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
  // A street that leads nowhere is taken away, from its end back: every way ends at a door, a square or the plaza.
  // The lane and the road to the mill, laid ahead of time, are kept: they lead out of the snowglobe.
  const prune = () => {
    const doors = new Set([...departments.values()].map(({ gate }) => keyOf(gate)))
    const leadsSomewhere = (key: string) => doors.has(key) || kept.has(key) || land.tiles.get(key) === 'plaza'
    for (let isPruned = true; isPruned; ) {
      isPruned = false
      for (const [key, [way, ...others]] of land.roads) {
        if (others.length || leadsSomewhere(key)) continue
        const next = keyOf(step(hexOf(key), way))
        land.roads.set(next, land.roads.get(next)!.filter((direction) => direction !== (way + 3) % 6))
        land.roads.delete(key)
        land.tiles.delete(key)
        isPruned = true
      }
    }
  }
  prune()
  // Each door opens on the road beside it nearest the Studio: no road stops short of its building. Doors on the plaza or
  // a square need no road. A street a door left is taken away again if it now leads nowhere.
  for (const [taskType, { spot, gate }] of departments) {
    const roads = neighbours(spot).filter((hex) => land.roads.has(keyOf(hex)))
    const door = roads.sort((a, b) => distance(a, studio) - distance(b, studio))[0] ?? gate
    departments.set(taskType, { spot, gate: door })
  }
  prune()
  // Every road has a purpose: it is on the way from the plaza to a door, or out of the snow globe by the lane or the road to
  // the mill. A road that is only a way round, a passage nobody needs, is taken away, and a square no way leads to with it.
  const plazaKeys = new Set([studio, ...plaza, review].map(keyOf))
  const cameFrom = new Map<string, string | undefined>([...plazaKeys].map((key) => [key, undefined]))
  const toVisit = [...plazaKeys]
  for (const key of toVisit) {
    for (const way of land.roads.get(key) ?? []) {
      const next = keyOf(step(hexOf(key), way))
      if (cameFrom.has(next) || !land.roads.has(next)) continue
      cameFrom.set(next, key)
      toVisit.push(next)
    }
  }
  const linkOf = (one: string, other: string) => [one, other].sort().join('|')
  const used = new Set<string>()
  const destinations = [...[...departments.values()].map(({ gate }) => gate), lane.path[lane.laid - 1], millRoad.path[millRoad.laid - 1]].filter(Boolean)
  for (const destination of destinations) {
    for (let key = keyOf(destination), from = cameFrom.get(key); from; key = from, from = cameFrom.get(key)) used.add(linkOf(from, key))
  }
  for (const [key, ways] of land.roads) {
    const kept = ways.filter((way) => {
      const next = keyOf(step(hexOf(key), way))
      return used.has(linkOf(key, next)) || (plazaKeys.has(key) && plazaKeys.has(next))
    })
    if (kept.length) land.roads.set(key, kept)
    else {
      land.roads.delete(key)
      if (!plazaKeys.has(key)) land.tiles.delete(key)
    }
  }
  const squaresKept = squares.filter((square) => land.roads.has(keyOf(square)))
  // A canal ends where its street stops going on; one left too short is no canal.
  const canalsKept = canals
    .map((canal) => {
      const end = canal.findIndex((hex, nth) => nth > 0 && !used.has(linkOf(keyOf(canal[nth - 1]), keyOf(hex))))
      return end < 0 ? canal : canal.slice(0, end)
    })
    .filter((canal) => canal.length >= 3)
  const reach = Math.max(3, ...[...land.tiles.keys()].map((key) => distance(hexOf(key), studio)))

  // The road to the mill goes on to where the buildings beside it stop: there the landing pad stands apart, as the
  // review does, on a lawn of its own with nothing built beside it. Never further than its way is kept.
  const roadEnd = () => millRoad.path[millRoad.laid - 1]
  const isBuilt = (hex: Hex) => land.tiles.get(keyOf(hex)) === 'built'
  // The free ground on the sides of a road hexagon, never on the way the road will go on: the nearest the Studio first.
  const sidesOf = (gate: Hex) =>
    SIDES.flat()
      .map((direction) => step(gate, direction))
      .filter((hex) => !land.tiles.has(keyOf(hex)) && !kept.has(keyOf(hex)))
      .sort((one, other) => distance(one, studio) - distance(other, studio))
  // Out of the snow globe on its side: no building much further out than it, that way.
  const isOut = (gate: Hex) => {
    const far = distance(gate, studio)
    // Within a sixth of a turn either side of it: the same side of the snowglobe.
    const isAhead = (hex: Hex) => Math.cos(bearing(hex) - bearing(gate)) > 0.5
    return far >= APART && [...land.tiles].every(([key, kind]) => kind !== 'built' || !isAhead(hexOf(key)) || distance(hexOf(key), studio) <= far + 1)
  }
  const padBy = (gate: Hex) => (isOut(gate) ? sidesOf(gate).find((spot) => !neighbours(spot).some(isBuilt)) : undefined)
  // The first such place along the road, were it already laid further: the quarry is at its end either way.
  const nearest = millRoad.path.findIndex(padBy)
  while (millRoad.laid < millRoad.path.length && millRoad.laid <= (nearest < 0 ? KEPT : nearest)) lengthen(millRoad)
  const padGate = millRoad.path[nearest] ?? roadEnd()
  const pad = { spot: padBy(padGate) ?? sidesOf(padGate)[0], gate: padGate }
  land.tiles.set(keyOf(pad.spot), 'built')
  for (const hex of neighbours(pad.spot)) if (!land.tiles.has(keyOf(hex)) && !kept.has(keyOf(hex))) land.tiles.set(keyOf(hex), 'lawn')
  // Then on, just past the pad's lawn, to the quarry, which closes it: its floor of bare stone about the end of the road.
  const quarryBy = (gate: Hex) => sidesOf(gate).find((spot) => distance(spot, pad.spot) >= APART)
  while (millRoad.laid < millRoad.path.length && (keyOf(roadEnd()) === keyOf(padGate) || !quarryBy(roadEnd()))) lengthen(millRoad)
  const end = roadEnd()
  const mill = { spot: quarryBy(end) ?? sidesOf(end)[0], gate: end }
  land.tiles.set(keyOf(mill.spot), 'built')
  for (const hex of [step(end, WEST), step(end, SOUTH_WEST), step(end, NORTH_WEST)]) {
    if (!land.tiles.has(keyOf(hex))) land.tiles.set(keyOf(hex), 'field')
  }
  const snowGlobe = { studio, departments, yards, fire: plaza[fireSide], tent: review, stock: plaza[warehouseSide], warehouse: plaza[warehouseSide], squares: squaresKept, canals: canalsKept, mill, pad, reach }
  return { land, snowGlobe, lane }
}

/** How many hexagons a snow globe's lane needs to be south of all of it, the pad, the mill and its fields too: the river runs there. */
const laneOut = ({ land, lane }: Laid) => {
  const south = Math.max(...[...land.tiles.keys()].map((key) => hexOf(key).r))
  return lane.path.findIndex((hex) => hex.r > south) + 1
}

/**
 * Take the lane to the river, `length` hexagons from the plaza, and cross it two steps further: the bridge is the first of them.
 */
function bridgeOver(laid: Laid, length: number): SnowGlobePlan {
  const { land, lane } = laid
  const end = lane.path[length - 1]
  trace(land, 'road', lane.path[lane.laid - 1] ?? lane.from, lane.path.slice(lane.laid, length).map((hex, nth, rest) => towards(rest[nth - 1] ?? lane.path[lane.laid - 1] ?? lane.from, hex)))
  const [bridge] = trace(land, 'road', end, [SOUTH_WEST, SOUTH_WEST])
  land.tiles.set(keyOf(bridge), 'bridge')
  // The boathouse stands on the bank west of the lane's end, the mooring at its feet: the lane comes down to the river
  // south of everything, so that bank is free.
  const boathouse = step(bridge, NORTH_WEST)
  land.tiles.set(keyOf(boathouse), 'lawn')
  return { ...laid.snowGlobe, dock: { spot: step(bridge, WEST), gate: step(bridge, NORTH_EAST) }, boathouse, bridge }
}

// ----------------------------------------------------------------- map

/** The map of a project: its snow globe, exactly as it is seen from close, in a forest, a river winding under its bridge. */
export interface SnowGlobeLayout extends Land {
  snowGlobe: SnowGlobePlan
}

/** Hexagons of forest around the snow globe: deep enough for the mist to close over it before the edge of the map. */
const FOREST = 10
/** The river goes two hexagons east, the first being straight enough for a bridge, then winds south and back. */
const RIVERWARDS = [EAST, EAST, SOUTH_EAST, EAST, NORTH_EAST]
/** How far east the river is after each round of its pattern. */
const RIVER_PERIOD = 4

/** `taskTypes` gives the project's departments; `seed`, what makes its snow globe its own. */
export function layoutSnowGlobe(taskTypes: string[], seed: number): SnowGlobeLayout {
  const laid = laySnowGlobe(taskTypes, seed)
  const snowGlobe = bridgeOver(laid, laneOut(laid))
  const map: SnowGlobeLayout = { ...laid.land, snowGlobe }

  // The forest fills the rest: a rectangle centred on the Studio, as the mist is, as deep beyond the farthest of the snow globe on every side.
  const around = Math.max(0, ...[...map.tiles.keys()].map((key) => distance(hexOf(key), snowGlobe.studio))) + FOREST
  const [west, east, north, south] = [-around, around, -around, around]
  for (let r = north; r <= south; r++) {
    for (let q = Math.ceil(west - r / 2); eastOf({ q, r }) <= east; q++) {
      if (!map.tiles.has(keyOf({ q, r }))) map.tiles.set(keyOf({ q, r }), 'grass')
    }
  }

  // The river, from the west edge to the east edge, straight under the bridge.
  const rounds = Math.ceil((east - west) / RIVER_PERIOD) + 2
  // It starts west of the map, a whole number of rounds before the hexagon west of the bridge.
  const source = step(snowGlobe.bridge, WEST, 1 + RIVER_PERIOD * Math.ceil((eastOf(snowGlobe.bridge) - west) / RIVER_PERIOD))
  for (const hex of trace(map, 'river', source, repeat(RIVERWARDS, rounds * RIVERWARDS.length))) {
    // Beyond the edges, the river leaves the map.
    if (eastOf(hex) < west || eastOf(hex) > east) map.tiles.delete(keyOf(hex))
  }
  // Beyond the bridge, the lane goes on south through the forest to the edge of the map, into the mist: it leads out of the
  // valley, not into the woods.
  const beyond = step(snowGlobe.bridge, SOUTH_WEST)
  const way = wayFrom(beyond, [SOUTH_EAST, SOUTH_WEST], randomFrom(seed + 1)).path.filter((hex) => hex.r <= south)
  trace(map, 'road', beyond, way.map((hex, nth) => towards(way[nth - 1] ?? beyond, hex)))
  return map
}
