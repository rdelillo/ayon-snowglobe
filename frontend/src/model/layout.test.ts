import { describe, expect, it } from 'vitest'
import { hasTree, layoutValley, layoutVillage, valleyGround, villageGround, type Spot } from './layout'

const distance = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y)

/** The smallest distance between any two of the spots. */
function closest(spots: Spot[]): number {
  const gaps = spots.flatMap((spot, index) => spots.slice(index + 1).map((other) => distance(spot, other)))
  return Math.min(...gaps)
}

function taskTypes(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `type${index}`)
}

describe('layoutVillage', () => {
  it('still makes a village when the project has no task yet', () => {
    const layout = layoutVillage([])
    expect(layout.buildings.size).toBe(0)
    expect(layout.radius).toBeGreaterThan(0)
  })

  it.each([1, 2, 8, 16, 30])('keeps %i buildings apart, off the plaza and on dry land', (count) => {
    const layout = layoutVillage(taskTypes(count))
    const spots = [...layout.buildings.values()]

    expect(spots).toHaveLength(count)
    if (count > 1) expect(closest(spots)).toBeGreaterThanOrEqual(2.5)
    // The fire, the tent and the field have their own ground, clear of every building.
    expect(closest([...spots, layout.fire, layout.tent, layout.field])).toBeGreaterThanOrEqual(2.5)
    for (const spot of spots) {
      expect(villageGround(layout, spot)).toBe('grass')
      expect(distance(spot, { x: 0, y: 0 })).toBeGreaterThanOrEqual(4)
    }
  })

  it('lays a pier into the river and a wheat field in the forest', () => {
    const layout = layoutVillage(taskTypes(8))
    expect(villageGround(layout, layout.dock)).toBe('dock')
    expect(villageGround(layout, { x: layout.dock.x + 1, y: layout.dock.y })).toBe('water')
    expect(villageGround(layout, layout.field)).toBe('field')
    expect(villageGround(layout, layout.fire)).toBe('plaza')
    expect(villageGround(layout, layout.tent)).toBe('grass')
  })

  it('puts the river on the +x side and the plaza around the church', () => {
    const layout = layoutVillage(taskTypes(8))
    expect(villageGround(layout, { x: layout.radius, y: 3 })).toBe('water')
    expect(villageGround(layout, { x: layout.radius - 3, y: 3 })).toBe('bank')
    expect(villageGround(layout, { x: 1, y: 1 })).toBe('plaza')
    expect(villageGround(layout, { x: -layout.radius, y: 0 })).toBe('grass')
  })
})

describe('layoutValley', () => {
  it('makes an empty valley for a studio without project', () => {
    expect(layoutValley(0)).toEqual([])
  })

  it.each([1, 2, 12, 100])('places %i villages apart and on dry land', (count) => {
    const villages = layoutValley(count)

    expect(villages).toHaveLength(count)
    if (count > 1) expect(closest(villages)).toBeGreaterThanOrEqual(5)
    for (const village of villages) expect(valleyGround(village)).toBe('grass')
  })

  it('keeps a large valley roughly square instead of one endless line', () => {
    const villages = layoutValley(100)
    const width = Math.max(...villages.map((village) => village.x))
    const height = Math.max(...villages.map((village) => village.y))
    expect(width / height).toBeGreaterThan(0.5)
    expect(width / height).toBeLessThan(2)
  })
})

describe('hasTree', () => {
  it('never grows a tree in a clearing', () => {
    expect(hasTree({ x: 1, y: 1 }, [{ x: 0, y: 0 }], 3, 1)).toBe(false)
  })

  it('grows trees elsewhere according to the density', () => {
    expect(hasTree({ x: 9, y: 9 }, [{ x: 0, y: 0 }], 3, 1)).toBe(true)
    expect(hasTree({ x: 9, y: 9 }, [{ x: 0, y: 0 }], 3, 0)).toBe(false)
  })
})
