// Where things stand, in tile coordinates.
// Pure geometry: the same input always gives the same map.

/** A place on the map: a tile, or a point between tiles. */
export interface Spot {
  x: number
  y: number
}

/** What a tile is made of. 'built' is grass with something standing on it. */
export type Ground = 'grass' | 'road' | 'river' | 'bridge' | 'field' | 'built'

/** A rectangular map. Every tile is grass unless `ground` says otherwise. */
export interface Land {
  from: Spot
  to: Spot
  ground: Map<string, Ground>
}

const keyOf = ({ x, y }: Spot) => `${x},${y}`

export function groundAt(land: Land, spot: Spot): Ground {
  return land.ground.get(keyOf(spot)) ?? 'grass'
}

/** Mark tiles on a map being drawn. */
function lay(ground: Map<string, Ground>, kind: Ground, ...spots: Spot[]) {
  for (const spot of spots) ground.set(keyOf(spot), kind)
}

/** The four neighbours of a tile, towards -y, +x, +y and -x: the order road pictures are named in. */
function neighbours({ x, y }: Spot): Spot[] {
  return [{ x, y: y - 1 }, { x: x + 1, y }, { x, y: y + 1 }, { x: x - 1, y }]
}

const carriesRoad = (land: Land, spot: Spot) => ['road', 'bridge'].includes(groundAt(land, spot))

/** Which neighbours a road tile leads to, as four digits: '1010' is a road going towards -y and +y. */
export function roadShape(land: Land, spot: Spot): string {
  return neighbours(spot).map((neighbour) => (carriesRoad(land, neighbour) ? '1' : '0')).join('')
}

/** The shortest way along the roads from one road tile to another, both included. */
export function route(land: Land, from: Spot, to: Spot): Spot[] {
  const cameFrom = new Map<string, Spot | undefined>([[keyOf(from), undefined]])
  const toVisit = [from]
  for (const spot of toVisit) {
    if (keyOf(spot) === keyOf(to)) break
    for (const next of neighbours(spot)) {
      if (!carriesRoad(land, next) || cameFrom.has(keyOf(next))) continue
      cameFrom.set(keyOf(next), spot)
      toVisit.push(next)
    }
  }
  // Without a road between the two, the way is a straight line.
  if (!cameFrom.has(keyOf(to))) return [from, to]
  const way: Spot[] = []
  for (let spot: Spot | undefined = to; spot; spot = cameFrom.get(keyOf(spot))) way.unshift(spot)
  return way
}

/** A repeatable pseudo-random number in [0, 1) for a tile. */
export function noise({ x, y }: Spot): number {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return value - Math.floor(value)
}

/** Whether a tile is grass surrounded by grass: room for a tree or a rock. */
export function isWild(land: Land, { x, y }: Spot): boolean {
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      if (groundAt(land, { x: x + dx, y: y + dy }) !== 'grass') return false
    }
  }
  return true
}

// ---------------------------------------------------------------- village

/** Something standing beside a road. */
export interface Place {
  spot: Spot
  /** The road tile at its door: where its crates leave from and arrive. */
  gate: Spot
}

/**
 * A village grows along its main street, which runs along x from the wheat field to the bridge.
 * The church stands at its middle, and each department at the end of a lane off the street.
 */
export interface VillageLayout extends Land {
  church: Place
  departments: Map<string, Place>
  /** The campfire, across the street from the church. */
  fire: Spot
  /** The review tent, beside the fire. */
  tent: Spot
  /** The mill, by the wheat field at the west end of the street. */
  mill: Place
  /** Where the canoe moors on the river, and the end of the street before the bridge. */
  dock: Place
}

/** The river crosses the street this many tiles east of the church. */
const RIVER_X = 5
/** Lanes are not all the same length, so that the village does not look like a comb. */
const LANE_LENGTHS = [2, 3, 1, 3, 2, 1]
/** Tiles of forest around the village. */
const OUTSKIRTS = 4

export function layoutVillage(taskTypes: string[]): VillageLayout {
  const ground = new Map<string, Ground>()
  const departments = new Map<string, Place>()

  // The first lane leaves the street east of the church, the others further and further west,
  // by turns on the north side (-y) and on the south side.
  taskTypes.forEach((taskType, index) => {
    const x = index === 0 ? 2 : -2 * index
    const side = index % 2 === 0 ? -1 : 1
    const length = LANE_LENGTHS[index % LANE_LENGTHS.length]
    for (let step = 1; step <= length; step++) lay(ground, 'road', { x, y: side * step })
    const spot = { x, y: side * (length + 1) }
    lay(ground, 'built', spot)
    departments.set(taskType, { spot, gate: { x, y: side * length } })
  })

  const west = Math.min(-2, -2 * (taskTypes.length - 1)) - 2
  const reach = Math.max(...LANE_LENGTHS) + 1 + OUTSKIRTS
  const from = { x: west - 2 - OUTSKIRTS, y: -reach }
  const to = { x: RIVER_X + OUTSKIRTS, y: reach }

  for (let y = from.y; y <= to.y; y++) lay(ground, 'river', { x: RIVER_X, y })
  for (let x = west; x <= to.x; x++) lay(ground, 'road', { x, y: 0 })
  lay(ground, 'bridge', { x: RIVER_X, y: 0 })

  const church = { spot: { x: 0, y: -1 }, gate: { x: 0, y: 0 } }
  const [fire, tent] = [{ x: 0, y: 1 }, { x: 1, y: 1 }]
  const mill = { spot: { x: west - 1, y: 1 }, gate: { x: west, y: 0 } }
  lay(ground, 'built', church.spot, fire, tent, mill.spot)
  lay(ground, 'field', { x: west - 1, y: 0 }, { x: west - 2, y: 0 }, { x: west - 1, y: -1 }, { x: west - 2, y: -1 })

  const dock = { spot: { x: RIVER_X, y: 1 }, gate: { x: RIVER_X - 1, y: 0 } }
  return { from, to, ground, church, departments, fire, tent, mill, dock }
}

// ----------------------------------------------------------------- valley

/**
 * The studio's valley: rivers run along y, like the river of each village, and villages
 * line their west bank. A village is its church and a few houses on a street that crosses
 * the river by a bridge, to the road that follows the east bank.
 */
export interface ValleyLayout extends Land {
  /** The church of each village, in the order of the projects. */
  villages: Spot[]
}

/** The houses of a village seen from afar, as offsets from its church. */
export const HAMLET: Spot[] = [{ x: -1, y: 0 }, { x: 1, y: 2 }, { x: -2, y: 2 }]

/** Tiles between two villages along a river. */
const VILLAGE_GAP = 6
/** Tiles between two rivers. */
const RIVER_GAP = 12
/** Tiles from a church east to its river: closer than in the village itself, which is seen from afar. */
const RIVER_DISTANCE = 3
/** Tiles of forest around the outermost villages. */
const WILDERNESS = 6

export function layoutValley(villageCount: number): ValleyLayout {
  // The number of villages per river keeps the valley roughly square.
  const perRiver = Math.max(1, Math.ceil(Math.sqrt((villageCount * RIVER_GAP) / VILLAGE_GAP)))
  const rivers = Math.max(1, Math.ceil(villageCount / perRiver))
  const villages = Array.from({ length: villageCount }, (_, index) => ({
    x: Math.floor(index / perRiver) * RIVER_GAP,
    y: (index % perRiver) * VILLAGE_GAP,
  }))

  const from = { x: -WILDERNESS, y: -WILDERNESS }
  const to = {
    x: (rivers - 1) * RIVER_GAP + RIVER_DISTANCE + 1 + WILDERNESS,
    y: (Math.min(perRiver, Math.max(1, villageCount)) - 1) * VILLAGE_GAP + 1 + WILDERNESS,
  }

  const ground = new Map<string, Ground>()
  for (let river = 0; river < rivers; river++) {
    const x = river * RIVER_GAP + RIVER_DISTANCE
    for (let y = from.y; y <= to.y; y++) lay(ground, 'river', { x, y })
    for (let y = from.y; y <= to.y; y++) lay(ground, 'road', { x: x + 1, y })
  }
  for (const church of villages) {
    // The street runs just south of the church, from two tiles west of it to the road across the river.
    for (let step = -2; step <= RIVER_DISTANCE; step++) lay(ground, 'road', { x: church.x + step, y: church.y + 1 })
    lay(ground, 'bridge', { x: church.x + RIVER_DISTANCE, y: church.y + 1 })
    lay(ground, 'built', church, ...HAMLET.map((house) => ({ x: church.x + house.x, y: church.y + house.y })))
  }
  return { from, to, ground, villages }
}
