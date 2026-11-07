import { describe, expect, it } from 'vitest'
import { groundAt, HAMLET, isWild, layoutValley, layoutVillage, roadShape, route, type Land, type Spot } from './layout'

const distance = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y)

/** The smallest distance between any two of the spots. */
function closest(spots: Spot[]): number {
  const gaps = spots.flatMap((spot, index) => spots.slice(index + 1).map((other) => distance(spot, other)))
  return Math.min(...gaps)
}

function taskTypes(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `type${index}`)
}

const isInside = (land: Land, { x, y }: Spot) => x >= land.from.x && x <= land.to.x && y >= land.from.y && y <= land.to.y

describe('layoutVillage', () => {
  it('still makes a village when the project has no task yet', () => {
    const layout = layoutVillage([])
    expect(layout.departments.size).toBe(0)
    expect(route(layout, layout.mill.gate, layout.dock.gate).length).toBeGreaterThan(2)
  })

  it.each([1, 2, 8, 16, 30])('gives each of %i departments its own ground, inside the map', (count) => {
    const layout = layoutVillage(taskTypes(count))
    const spots = [...layout.departments.values()].map((place) => place.spot)
    const all = [...spots, layout.church.spot, layout.fire, layout.tent, layout.mill.spot]

    expect(spots).toHaveLength(count)
    expect(closest(all)).toBeGreaterThanOrEqual(1)
    // Buildings on the same side of the street leave room for their names.
    for (const side of [-1, 1]) {
      const row = spots.filter((spot) => Math.sign(spot.y) === side)
      if (row.length > 1) expect(closest(row)).toBeGreaterThanOrEqual(3)
    }
    for (const spot of all) {
      expect(groundAt(layout, spot)).toBe('built')
      expect(isInside(layout, spot)).toBe(true)
    }
  })

  it.each([1, 8, 30])('links every one of %i departments to the church, the mill and the canoe by road', (count) => {
    const layout = layoutVillage(taskTypes(count))
    const gates = [...layout.departments.values(), layout.mill, layout.dock].map((place) => place.gate)

    for (const gate of gates) {
      const way = route(layout, gate, layout.church.gate)
      expect(way[0]).toEqual(gate)
      expect(way.at(-1)).toEqual(layout.church.gate)
      // Step by step along the road, never across the grass.
      way.slice(1).forEach((spot, index) => expect(distance(spot, way[index])).toBe(1))
      for (const spot of way) expect(groundAt(layout, spot)).toBe('road')
    }
  })

  it('stands every building beside its gate', () => {
    const layout = layoutVillage(taskTypes(8))
    for (const place of [...layout.departments.values(), layout.church, layout.mill]) {
      expect(distance(place.spot, place.gate)).toBeLessThan(2)
    }
  })

  it('crosses the river by a bridge and moors the canoe on the water', () => {
    const layout = layoutVillage(taskTypes(4))
    const bridge = { x: layout.dock.gate.x + 1, y: 0 }

    expect(groundAt(layout, bridge)).toBe('bridge')
    expect(groundAt(layout, layout.dock.spot)).toBe('river')
    // The river runs the whole length of the map.
    expect(groundAt(layout, { x: bridge.x, y: layout.from.y })).toBe('river')
    expect(groundAt(layout, { x: bridge.x, y: layout.to.y })).toBe('river')
  })
})

describe('roadShape', () => {
  const layout = layoutVillage(taskTypes(1))

  it('names a road tile after the neighbours it leads to: -y, +x, +y, -x', () => {
    // The first lane leaves the street northwards at x = 2.
    expect(roadShape(layout, { x: 2, y: 0 })).toBe('1101')
    expect(roadShape(layout, { x: 1, y: 0 })).toBe('0101')
    expect(roadShape(layout, { x: 2, y: -1 })).toBe('1010')
    expect(roadShape(layout, { x: 2, y: -2 })).toBe('0010')
  })

  it('joins the street to the bridge', () => {
    expect(roadShape(layout, layout.dock.gate)).toBe('0101')
  })
})

describe('route', () => {
  it('goes straight when there is no road between two tiles', () => {
    const layout = layoutVillage([])
    const [from, to] = [{ x: 0, y: 0 }, { x: 0, y: 5 }]
    expect(route(layout, from, to)).toEqual([from, to])
  })
})

describe('isWild', () => {
  const layout = layoutVillage(taskTypes(4))

  it('keeps trees off the roads, the buildings and the tiles around them', () => {
    expect(isWild(layout, { x: 0, y: 0 })).toBe(false)
    expect(isWild(layout, { x: -1, y: -1 })).toBe(false)
    expect(isWild(layout, layout.from)).toBe(true)
  })
})

describe('layoutValley', () => {
  it('keeps an empty valley: a river and its road', () => {
    const layout = layoutValley(0)
    expect(layout.villages).toEqual([])
    expect([...layout.ground.values()]).toContain('river')
  })

  it.each([1, 5, 40, 100])('gives each of %i villages its own ground, a street and a bridge', (count) => {
    const layout = layoutValley(count)
    expect(layout.villages).toHaveLength(count)
    if (count > 1) expect(closest(layout.villages)).toBeGreaterThanOrEqual(6)

    for (const church of layout.villages) {
      const houses = HAMLET.map((house) => ({ x: church.x + house.x, y: church.y + house.y }))
      for (const spot of [church, ...houses]) {
        expect(groundAt(layout, spot)).toBe('built')
        expect(isInside(layout, spot)).toBe(true)
      }
      const street = { x: church.x, y: church.y + 1 }
      const bridge = { x: church.x + 3, y: church.y + 1 }
      expect(groundAt(layout, bridge)).toBe('bridge')
      // From under the church, over the bridge, to the road on the other bank.
      expect(route(layout, street, { x: bridge.x + 1, y: bridge.y })).toHaveLength(5)
    }
  })

  it('keeps a hundred villages in a roughly square valley', () => {
    const { from, to } = layoutValley(100)
    const [wide, deep] = [to.x - from.x, to.y - from.y]
    expect(Math.max(wide, deep) / Math.min(wide, deep)).toBeLessThan(1.5)
  })
})
