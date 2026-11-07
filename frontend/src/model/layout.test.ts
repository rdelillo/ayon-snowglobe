import { describe, expect, it } from 'vitest'
import { DIRECTIONS, HAMLET, isWild, keyOf, layoutValley, layoutVillage, roadExits, route, type Hex, type Land } from './layout'

function taskTypes(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `type${index}`)
}

const groundAt = (land: Land, hex: Hex) => land.tiles.get(keyOf(hex))
const areNeighbours = (a: Hex, b: Hex) => DIRECTIONS.some((step) => a.q + step.q === b.q && a.r + step.r === b.r)
const [EAST, , , WEST, SOUTH_WEST] = [0, 1, 2, 3, 4]

describe('layoutVillage', () => {
  it('still makes a village when the project has no task yet', () => {
    const layout = layoutVillage([])
    expect(layout.departments.size).toBe(0)
    expect(route(layout, layout.mill.gate, layout.dock.gate).length).toBeGreaterThan(2)
  })

  it('stands the church in the middle of a plaza', () => {
    const layout = layoutVillage(taskTypes(4))
    expect(groundAt(layout, layout.church)).toBe('plaza')
    for (const step of DIRECTIONS) expect(groundAt(layout, { q: layout.church.q + step.q, r: layout.church.r + step.r })).toBe('plaza')
    expect(areNeighbours(layout.fire, layout.church)).toBe(true)
    expect(areNeighbours(layout.tent, layout.church)).toBe(true)
  })

  it.each([1, 2, 8, 16, 30])('gives each of %i departments its own ground, beside its gate', (count) => {
    const layout = layoutVillage(taskTypes(count))
    const places = [...layout.departments.values(), layout.mill]

    expect(layout.departments.size).toBe(count)
    expect(new Set(places.map((place) => keyOf(place.spot))).size).toBe(places.length)
    for (const { spot, gate } of places) {
      expect(groundAt(layout, spot)).toBe('built')
      expect(areNeighbours(spot, gate)).toBe(true)
      expect(['road', 'plaza']).toContain(groundAt(layout, gate))
    }
  })

  it.each([1, 8, 30])('links every one of %i departments to the church, the mill and the canoe by road', (count) => {
    const layout = layoutVillage(taskTypes(count))
    const gates = [...layout.departments.values(), layout.mill, layout.dock].map((place) => place.gate)

    for (const gate of gates) {
      const way = route(layout, gate, layout.church)
      expect(way[0]).toEqual(gate)
      expect(way.at(-1)).toEqual(layout.church)
      // Step by step along the road, never across the grass.
      way.slice(1).forEach((hex, index) => expect(areNeighbours(hex, way[index])).toBe(true))
      for (const hex of way) expect(['road', 'plaza']).toContain(groundAt(layout, hex))
    }
  })

  it('crosses the river by a bridge and moors the canoe on the water', () => {
    const layout = layoutVillage(taskTypes(4))
    const bridge = { q: layout.dock.gate.q - 1, r: layout.dock.gate.r + 1 }

    expect(groundAt(layout, bridge)).toBe('bridge')
    expect(groundAt(layout, layout.dock.spot)).toBe('river')
    // The river runs the whole width of the map.
    const row = [...layout.tiles.keys()].filter((key) => key.endsWith(`,${bridge.r}`))
    for (const key of row) expect(['river', 'bridge']).toContain(layout.tiles.get(key))
  })
})

describe('roadExits', () => {
  const layout = layoutVillage(taskTypes(2))

  it('tells which neighbours a road leads to', () => {
    expect(roadExits(layout, { q: -3, r: 0 })).toEqual([EAST, WEST])
    // The end of the street, before the wheat fields.
    expect(roadExits(layout, layout.mill.gate)).toEqual([EAST])
  })

  it('finds the lane to the bridge', () => {
    const [first, second] = route(layout, layout.dock.gate, layout.church)
    expect(roadExits(layout, first)).toContain(SOUTH_WEST)
    expect(groundAt(layout, second)).toBe('plaza')
  })
})

describe('route', () => {
  it('goes straight when there is no road between two hexagons', () => {
    const layout = layoutVillage([])
    const [from, to] = [{ q: 0, r: 0 }, { q: 3, r: -3 }]
    expect(route(layout, from, to)).toEqual([from, to])
  })
})

describe('isWild', () => {
  const layout = layoutVillage(taskTypes(4))

  it('keeps the forest off the roads, the buildings and the hexagons around them', () => {
    expect(isWild(layout, layout.church)).toBe(false)
    expect(isWild(layout, { q: -3, r: -2 })).toBe(false)
    expect(isWild(layout, { q: 0, r: -4 })).toBe(true)
  })
})

describe('layoutValley', () => {
  it('keeps an empty valley: a street and a river', () => {
    const layout = layoutValley(0)
    expect(layout.villages).toEqual([])
    expect([...layout.tiles.values()]).toContain('river')
  })

  it.each([1, 5, 40, 100])('gives each of %i villages its own ground, a street and a bridge', (count) => {
    const layout = layoutValley(count)
    expect(layout.villages).toHaveLength(count)
    expect(new Set(layout.villages.map(keyOf)).size).toBe(count)

    for (const church of layout.villages) {
      for (const hex of [church, ...HAMLET.map((house) => ({ q: church.q + house.q, r: church.r + house.r }))]) {
        expect(groundAt(layout, hex)).toBe('built')
      }
      const street = { q: church.q, r: church.r + 1 }
      const bridge = { q: church.q - 3, r: church.r + 4 }
      expect(groundAt(layout, street)).toBe('road')
      expect(groundAt(layout, bridge)).toBe('bridge')
      // From under the church, down the lane, to the far bank.
      expect(route(layout, street, { q: bridge.q - 1, r: bridge.r + 1 })).toHaveLength(5)
    }
  })

  it('keeps a hundred villages in a roughly square valley', () => {
    const hexes = [...layoutValley(100).tiles.keys()].map((key) => key.split(',').map(Number))
    const easts = hexes.map(([q, r]) => q + r / 2)
    const souths = hexes.map(([, r]) => r * 0.87)
    const [wide, deep] = [Math.max(...easts) - Math.min(...easts), Math.max(...souths) - Math.min(...souths)]
    expect(Math.max(wide, deep) / Math.min(wide, deep)).toBeLessThan(1.5)
  })
})
