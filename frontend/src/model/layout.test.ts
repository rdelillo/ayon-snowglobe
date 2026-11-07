import { describe, expect, it } from 'vitest'
import { hasTree, layoutValley, layoutVillage, valleyGround, villageGround, type Spot } from './layout'

const distance = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y)

function taskTypes(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `type${index}`)
}

describe('layoutVillage', () => {
  it('gives every task type its own spot', () => {
    const layout = layoutVillage(['Modeling', 'Rigging', 'Animation'])
    expect([...layout.buildings.keys()]).toEqual(['Modeling', 'Rigging', 'Animation'])
  })

  it('is the same every time', () => {
    expect(layoutVillage(taskTypes(8))).toEqual(layoutVillage(taskTypes(8)))
  })

  it.each([1, 2, 8, 16, 30])('keeps %i buildings apart, off the plaza and on dry land', (count) => {
    const layout = layoutVillage(taskTypes(count))
    const spots = [...layout.buildings.values()]

    for (const spot of spots) {
      expect(villageGround(layout, spot)).toBe('grass')
      expect(distance(spot, { x: 0, y: 0 })).toBeGreaterThanOrEqual(4)
      for (const other of spots) {
        if (other !== spot) expect(distance(spot, other)).toBeGreaterThanOrEqual(2.5)
      }
    }
  })

  it('puts the river on the +x side and the plaza around the church', () => {
    const layout = layoutVillage(taskTypes(8))
    expect(villageGround(layout, { x: layout.radius, y: 0 })).toBe('water')
    expect(villageGround(layout, { x: layout.radius - 3, y: 0 })).toBe('bank')
    expect(villageGround(layout, { x: 1, y: 1 })).toBe('plaza')
    expect(villageGround(layout, { x: -layout.radius, y: 0 })).toBe('grass')
  })
})

describe('layoutValley', () => {
  it('places villages on dry land, apart, on alternating banks', () => {
    const villages = layoutValley(12)

    villages.forEach((village, index) => {
      expect(valleyGround(village)).toBe('grass')
      if (index > 0) expect(distance(village, villages[index - 1])).toBeGreaterThanOrEqual(5)
    })
    expect(villages[0].y).toBeLessThan(0)
    expect(villages[1].y).toBeGreaterThan(0)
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
