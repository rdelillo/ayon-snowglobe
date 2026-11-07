/**
 * Where things stand, in tile coordinates.
 * Pure geometry: the same input always gives the same map.
 */
export interface Spot {
  x: number
  y: number
}

export type Ground = 'grass' | 'plaza' | 'bank' | 'water'

// ---------------------------------------------------------------- village

export interface VillageLayout {
  /** The map is a square from -radius to +radius, with the church at (0, 0). */
  radius: number
  buildings: Map<string, Spot>
}

/** Tiles between neighbouring buildings. */
const SPACING = 3.5
/** Buildings ring the church, except on the river side (+x). */
const ARC = 1.5 * Math.PI
const PLAZA_RADIUS = 2.5

export function layoutVillage(taskTypes: string[]): VillageLayout {
  const ring = Math.max(5, Math.ceil((taskTypes.length * SPACING) / ARC))
  const buildings = new Map<string, Spot>()
  taskTypes.forEach((taskType, index) => {
    const angle = Math.PI / 4 + (ARC * (index + 0.5)) / taskTypes.length
    buildings.set(taskType, {
      x: Math.round(ring * Math.cos(angle)),
      y: Math.round(ring * Math.sin(angle)),
    })
  })
  return { radius: ring + 5, buildings }
}

/** The river runs along the +x edge of the village, behind a sandy bank. */
export function villageGround(layout: VillageLayout, { x, y }: Spot): Ground {
  if (x >= layout.radius - 2) return 'water'
  if (x === layout.radius - 3) return 'bank'
  if (Math.hypot(x, y) <= PLAZA_RADIUS) return 'plaza'
  return 'grass'
}

// ----------------------------------------------------------------- valley

const VILLAGE_GAP = 6
const RIVER_DISTANCE = 5

/** The river meanders along the x axis; this is its centre line. */
function riverAt(x: number): number {
  return Math.round(2 * Math.sin(x / 4))
}

/** Villages line the river, alternating between its two banks. */
export function layoutValley(villageCount: number): Spot[] {
  return Array.from({ length: villageCount }, (_, index) => {
    const x = index * VILLAGE_GAP
    const side = index % 2 === 0 ? -1 : 1
    return { x, y: riverAt(x) + side * RIVER_DISTANCE }
  })
}

export function valleyGround({ x, y }: Spot): Ground {
  const distance = Math.abs(y - riverAt(x))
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
