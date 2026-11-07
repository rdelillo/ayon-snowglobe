// Where things stand, in tile coordinates.
// Pure geometry: the same input always gives the same map.

/** A place on the map: a tile, or a point between tiles. */
export interface Spot {
  x: number
  y: number
}

export type Ground = 'grass' | 'plaza' | 'bank' | 'water' | 'field' | 'dock'

// ---------------------------------------------------------------- village

export interface VillageLayout {
  /** The map is a square from -radius to +radius, with the church at (0, 0). */
  radius: number
  buildings: Map<string, Spot>
  /** The campfire, on the plaza in front of the church. */
  fire: Spot
  /** The review tent, beside the church on the river side. */
  tent: Spot
  /** Where the boat moors: the end of the pier, on the river. */
  dock: Spot
  /** The middle of the wheat field, in the corner farthest from the river. */
  field: Spot
}

/** Tiles between neighbouring buildings. */
const SPACING = 3.5
/** Buildings ring the church, except on the river side (+x). */
const ARC = 1.5 * Math.PI
const SMALLEST_RING = 5
/** Tiles of forest between the ring of buildings and the edge of the map. */
const OUTSKIRTS = 5
const PLAZA_RADIUS = 2.5

export function layoutVillage(taskTypes: string[]): VillageLayout {
  const ring = Math.max(SMALLEST_RING, Math.ceil((taskTypes.length * SPACING) / ARC))
  const buildings = new Map<string, Spot>()
  taskTypes.forEach((taskType, index) => {
    const angle = Math.PI / 4 + (ARC * (index + 0.5)) / taskTypes.length
    buildings.set(taskType, {
      x: Math.round(ring * Math.cos(angle)),
      y: Math.round(ring * Math.sin(angle)),
    })
  })
  const radius = ring + OUTSKIRTS
  return {
    radius,
    buildings,
    fire: { x: 1, y: 2 },
    tent: { x: 4, y: 1 },
    dock: { x: radius - 2, y: 0 },
    field: { x: -ring - 2, y: ring + 2 },
  }
}

/** The river fills the last three tiles of the +x edge, behind a one-tile sandy bank. */
export function villageGround(layout: VillageLayout, { x, y }: Spot): Ground {
  // The pier crosses the bank and reaches one tile into the river; the field is three tiles wide.
  if (y === layout.dock.y && (x === layout.dock.x || x === layout.dock.x - 1)) return 'dock'
  if (Math.max(Math.abs(x - layout.field.x), Math.abs(y - layout.field.y)) <= 1) return 'field'
  if (x >= layout.radius - 2) return 'water'
  if (x === layout.radius - 3) return 'bank'
  if (Math.hypot(x, y) <= PLAZA_RADIUS) return 'plaza'
  return 'grass'
}

// ----------------------------------------------------------------- valley

/** Tiles between two villages along a river. */
const VILLAGE_GAP = 6
/** Tiles from a village to the middle of its river. */
const RIVER_DISTANCE = 5
/** Tiles between two rivers. */
const RIVER_GAP = 16

/** Each river meanders around its own line; this is how far it strays at `x`. */
function meander(x: number): number {
  return Math.round(2 * Math.sin(x / 4))
}

/**
 * Villages line parallel rivers, alternating between the two banks.
 * The number of villages per river keeps the valley roughly square.
 */
export function layoutValley(villageCount: number): Spot[] {
  const perRiver = Math.max(1, Math.ceil(Math.sqrt((villageCount * RIVER_GAP) / VILLAGE_GAP)))
  return Array.from({ length: villageCount }, (_, index) => {
    const column = index % perRiver
    const river = Math.floor(index / perRiver)
    const side = column % 2 === 0 ? -1 : 1
    const x = column * VILLAGE_GAP
    return { x, y: river * RIVER_GAP + meander(x) + side * RIVER_DISTANCE }
  })
}

export function valleyGround({ x, y }: Spot): Ground {
  const river = Math.round(y / RIVER_GAP)
  const distance = Math.abs(y - river * RIVER_GAP - meander(x))
  if (distance <= 1) return 'water'
  if (distance === 2) return 'bank'
  return 'grass'
}

// ------------------------------------------------------------------ trees

/** A repeatable pseudo-random number in [0, 1) for a tile. */
function noise({ x, y }: Spot): number {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return value - Math.floor(value)
}

/** Whether a tree grows on a grass tile: none within `clearing` tiles of a spot to keep free. */
export function hasTree(spot: Spot, keepFree: Spot[], clearing: number, density: number): boolean {
  const isClear = keepFree.every((free) => Math.hypot(free.x - spot.x, free.y - spot.y) > clearing)
  return isClear && noise(spot) < density
}
