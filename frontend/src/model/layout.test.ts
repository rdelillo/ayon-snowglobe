import { describe, expect, it } from 'vitest'
import { DIRECTIONS, distance, downriver, eastOf, hexOf, isWild, keyOf, layoutValley, route, seedOf, type Hex, type Land, type VillagePlan } from './layout'

function taskTypes(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `type${index}`)
}

/** A valley with a single village of `count` departments. */
function village(count: number): { land: Land; village: VillagePlan } {
  const land = layoutValley([taskTypes(count)])
  return { land, village: land.villages[0] }
}

const groundAt = (land: Land, hex: Hex) => land.tiles.get(keyOf(hex))
const areNeighbours = (a: Hex, b: Hex) => DIRECTIONS.some((step) => a.q + step.q === b.q && a.r + step.r === b.r)
const [EAST, WEST] = [0, 3]

describe('a village', () => {
  it('still stands when the project has no task type', () => {
    const { land, village: empty } = village(0)
    expect(empty.departments.size).toBe(0)
    expect(route(land, empty.mill.gate, empty.dock.gate).length).toBeGreaterThan(2)
  })

  it('has its church in the middle of a plaza, with the fire, the pile and the warehouse, the review ground a step further', () => {
    const { land, village: { church, fire, tent, stock, warehouse } } = village(4)
    expect(groundAt(land, church)).toBe('plaza')
    for (const step of DIRECTIONS) expect(groundAt(land, { q: church.q + step.q, r: church.r + step.r })).toBe('plaza')
    for (const place of [fire, stock, warehouse]) expect(areNeighbours(place, church)).toBe(true)
    expect(distance(tent, church)).toBe(2)
    expect(groundAt(land, tent)).toBe('plaza')
    expect(new Set([fire, tent, stock, warehouse].map(keyOf)).size).toBe(4)
  })

  it.each([8, 16, 30])('lines %i departments along winding streets, with dead ends and squares', (count) => {
    const { land, village: { church, departments, squares, reach } } = village(count)
    const roads = [...land.roads.keys()].map(hexOf).filter((hex) => distance(hex, church) > 1 && distance(hex, church) <= reach)
    // A dead end: a street hexagon that leads to only one other.
    expect(roads.some((hex) => land.roads.get(keyOf(hex))!.length === 1)).toBe(true)
    for (const square of squares) expect(groundAt(land, square)).toBe('plaza')
    for (const { spot } of departments.values()) expect(distance(spot, church)).toBeLessThanOrEqual(reach)
  })

  it('opens squares in some villages', () => {
    const land = layoutValley(Array.from({ length: 6 }, () => taskTypes(12)))
    expect(land.villages.some(({ squares }) => squares.length > 0)).toBe(true)
  })

  it('lays the same village for the same seed, and another for another', () => {
    const lay = (seed: number) => [...layoutValley([taskTypes(12)], [seed]).tiles].join(' ')
    expect(lay(7)).toBe(lay(7))
    expect(lay(7)).not.toBe(lay(8))
  })

  it('lays a hundred villages of the usual task types without fail, each department on its ground', () => {
    const names = ['Generic', 'Art', 'Edit', 'Modeling', 'Texture', 'Lookdev', 'Rigging', 'Layout', 'Setdress', 'Animation', 'FX', 'Lighting', 'Compositing', 'Roto', 'Matchmove']
    for (let seed = 0; seed < 100; seed++) {
      const { departments } = layoutValley([names], [seedOf(`project${seed}`)]).villages[0]
      expect(departments.size).toBe(names.length)
    }
  })

  it('groups the departments by quarter: assets to the north of the church, shots to the south', () => {
    const names = ['Art', 'Modeling', 'Texture', 'Lookdev', 'Rigging', 'Layout', 'Animation', 'FX', 'Lighting', 'Compositing']
    const { departments, church } = layoutValley([names], [3]).villages[0]
    // Each quarter as a whole: the assets stand north of the church, the shots south of it.
    const rowOf = (group: string[]) => group.reduce((sum, name) => sum + departments.get(name)!.spot.r - church.r, 0) / group.length
    expect(rowOf(names.slice(0, 5))).toBeLessThan(-1)
    expect(rowOf(names.slice(5))).toBeGreaterThan(1)
  })

  it.each([1, 2, 8, 16, 30, 40])('gives each of %i departments its own ground, beside its gate', (count) => {
    const { land, village: { departments, mill } } = village(count)
    const places = [...departments.values(), mill]

    expect(departments.size).toBe(count)
    expect(new Set(places.map((place) => keyOf(place.spot))).size).toBe(places.length)
    for (const { spot, gate } of places) {
      expect(groundAt(land, spot)).toBe('built')
      expect(areNeighbours(spot, gate)).toBe(true)
      // A door opens on a street, or on one of its small squares.
      expect(['road', 'plaza']).toContain(groundAt(land, gate))
      expect(land.roads.has(keyOf(gate))).toBe(true)
    }
  })

  it.each([8, 16])('keeps for each of %i workshops lots of its own beside it, to grow onto', (count) => {
    const { land, village: { departments, yards } } = village(count)
    const all = [...yards.values()].flat().map(keyOf)
    expect(new Set(all).size).toBe(all.length)
    for (const [taskType, lots] of yards) {
      expect(lots.length).toBeLessThanOrEqual(2)
      for (const lot of lots) {
        expect(areNeighbours(lot, departments.get(taskType)!.spot)).toBe(true)
        expect(groundAt(land, lot)).toBe('built')
      }
    }
    expect(all.length).toBeGreaterThan(count)
  })

  it.each([8, 16, 40])('never stands two of %i workshops side by side, even across quarters', (count) => {
    const names = ['Modeling', 'Rigging', 'Animation', 'Lighting', 'Compositing', 'Generic']
    const types = taskTypes(count).map((name, nth) => `${names[nth % names.length]} ${name}`)
    const spots = [...layoutValley([types]).villages[0].departments.values()].map(({ spot }) => spot)
    for (const spot of spots) expect(spots.filter((other) => areNeighbours(spot, other))).toEqual([])
  })

  it.each([1, 8, 30])('lays the landing pad of %i departments out of the village, by road, apart from the mill', (count) => {
    const { land, village: { church, mill, pad, reach } } = village(count)
    expect(keyOf(pad.spot)).not.toBe(keyOf(mill.spot))
    expect(distance(pad.spot, church)).toBeGreaterThan(reach - 1)
    expect(route(land, church, pad.gate).length).toBeGreaterThan(0)
  })

  it.each([1, 8, 30])('links every one of %i departments to the church, the mill and the canoe by road', (count) => {
    const { land, village: { church, departments, mill, dock } } = village(count)

    for (const { gate } of [...departments.values(), mill, dock]) {
      const way = route(land, gate, church)
      expect(way[0]).toEqual(gate)
      expect(way.at(-1)).toEqual(church)
      // Step by step along the road, never across the grass.
      way.slice(1).forEach((hex, index) => expect(areNeighbours(hex, way[index])).toBe(true))
      for (const hex of way) expect(['road', 'plaza']).toContain(groundAt(land, hex))
    }
  })

  it('crosses the river by a bridge, where the river runs straight, and moors the canoe on the water', () => {
    const { land, village: { bridge, dock } } = village(4)
    expect(groundAt(land, bridge)).toBe('bridge')
    expect(land.rivers.get(keyOf(bridge))?.sort()).toEqual([EAST, WEST])
    expect(groundAt(land, dock.spot)).toBe('river')
    expect(groundAt(land, dock.gate)).toBe('road')
  })
})

describe('isWild', () => {
  it('keeps the woods off the roads, the buildings and the hexagons around them', () => {
    const { land, village: { church, mill } } = village(4)
    expect(isWild(land, church)).toBe(false)
    expect(isWild(land, mill.spot)).toBe(false)
    const northmost = [...land.tiles.keys()].map(hexOf).sort((a, b) => a.r - b.r)[0]
    expect(isWild(land, northmost)).toBe(true)
  })
})

describe('the valley', () => {
  it('is a forest when there is no project', () => {
    const land = layoutValley([])
    expect(land.villages).toEqual([])
    expect(land.tiles.size).toBeGreaterThan(0)
    expect(new Set(land.tiles.values())).toEqual(new Set(['grass']))
  })

  it.each([2, 5, 40, 100])('holds %i whole villages, apart from each other', (count) => {
    const sizes = Array.from({ length: count }, (_, index) => taskTypes(1 + (index % 16)))
    const land = layoutValley(sizes)

    expect(land.villages).toHaveLength(count)
    const taken = new Set<string>()
    land.villages.forEach((each, index) => {
      expect(each.departments.size).toBe(sizes[index].length)
      for (const { spot } of [...each.departments.values(), each.mill]) {
        expect(groundAt(land, spot)).toBe('built')
        expect(taken.has(keyOf(spot))).toBe(false)
        taken.add(keyOf(spot))
      }
      expect(groundAt(land, each.church)).toBe('plaza')
      expect(groundAt(land, each.bridge)).toBe('bridge')
      expect(land.rivers.get(keyOf(each.bridge))?.sort()).toEqual([EAST, WEST])
    })
  })

  it('runs a winding river from one edge of the map to the other', () => {
    const land = layoutValley([taskTypes(8), taskTypes(8)])
    const river = [...land.tiles].filter(([, ground]) => ground === 'river' || ground === 'bridge').map(([key]) => hexOf(key))
    const all = [...land.tiles.keys()].map(hexOf).map(eastOf)

    expect(Math.min(...river.map(eastOf))).toBeLessThanOrEqual(Math.min(...all) + 1)
    expect(Math.max(...river.map(eastOf))).toBeGreaterThanOrEqual(Math.max(...all) - 1)
    expect(new Set(river.map((hex) => hex.r)).size).toBe(2)
    // The river never runs over a road or a building.
    for (const hex of river) expect(['river', 'bridge']).toContain(groundAt(land, hex))
    for (const [key, ground] of land.tiles) if (ground === 'built' || ground === 'road') expect(land.rivers.has(key)).toBe(false)
  })

  it('keeps a hundred villages in a roughly square valley', () => {
    const hexes = [...layoutValley(Array.from({ length: 100 }, () => taskTypes(8))).tiles.keys()].map(hexOf)
    const [easts, souths] = [hexes.map(eastOf), hexes.map((hex) => hex.r * 0.87)]
    const [wide, deep] = [Math.max(...easts) - Math.min(...easts), Math.max(...souths) - Math.min(...souths)]
    expect(Math.max(wide, deep) / Math.min(wide, deep)).toBeLessThan(1.6)
  })
})

describe('downriver', () => {
  it('follows the river westwards from the dock, one neighbour at a time', () => {
    const { land, village: plan } = village(6)
    const way = downriver(land, plan.dock.spot, 8)
    expect(way[0]).toEqual(plan.dock.spot)
    expect(way.length).toBeGreaterThan(3)
    way.slice(1).forEach((hex, index) => {
      expect(land.rivers.has(keyOf(hex))).toBe(true)
      expect(eastOf(hex)).toBeLessThan(eastOf(way[index]))
      expect(DIRECTIONS.some(({ q, r }) => way[index].q + q === hex.q && way[index].r + r === hex.r)).toBe(true)
    })
  })

  it('stops where the river ends, and goes nowhere from dry land', () => {
    const { land, village: plan } = village(6)
    expect(downriver(land, plan.dock.spot, 10_000).length).toBeLessThan(10_000)
    expect(downriver(land, plan.church, 8)).toEqual([plan.church])
  })
})
