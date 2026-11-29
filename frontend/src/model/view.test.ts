import { describe, expect, it } from 'vitest'
import { nameLingers, nameShown, nextSight, reachAt, shadowReach } from './view'

describe('reachAt', () => {
  it('leaves the whole ground to a camera at home or closer', () => {
    expect(reachAt(40, 60, 200, 30)).toBe(30)
    expect(reachAt(60, 60, 200, 30)).toBe(30)
  })

  it('narrows evenly as the camera steps back, to the middle at the farthest', () => {
    expect(reachAt(130, 60, 200, 30)).toBe(15)
    expect(reachAt(200, 60, 200, 30)).toBe(0)
    expect(reachAt(500, 60, 200, 30)).toBe(0)
  })

  it('never jumps: a small step of the camera is a small step of the reach', () => {
    for (let distance = 20; distance < 220; distance++) {
      expect(Math.abs(reachAt(distance + 1, 60, 200, 30) - reachAt(distance, 60, 200, 30))).toBeLessThan(0.25)
    }
  })

  it('lets a zoom towards any point of the ground go there, from the farthest', () => {
    // Zooming to a point keeps it where it is on the screen: the point looked at goes to it in proportion to the distance.
    const [home, farthest, reach] = [60, 200, 30]
    for (let distance = farthest; distance >= home; distance -= 5) expect(reach * (1 - distance / farthest)).toBeLessThanOrEqual(reachAt(distance, home, farthest, reach) + 1e-9)
  })

  it('leaves the whole ground where there is no stepping back', () => {
    expect(reachAt(80, 60, 60, 30)).toBe(30)
  })
})

describe('shadowReach', () => {
  it('grows by steps with the distance', () => {
    expect(shadowReach(40, 4, 1000)).toBe(shadowReach(41, 4, 1000))
    expect(shadowReach(80, 4, 1000)).toBeCloseTo(2 * shadowReach(40, 4, 1000))
    expect(shadowReach(40, 4, 1000)).toBeGreaterThanOrEqual(28)
  })

  it('stops at the whole ground: the shadows stay from outside the globe', () => {
    expect(shadowReach(400, 4, 45)).toBe(45)
    expect(shadowReach(4000, 4, 45)).toBe(45)
  })
})

describe('nextSight', () => {
  const sights = [{ name: 'Comp' }, { name: 'Lighting' }, { name: 'Animation' }]

  it('visits each in turn, the busiest first, then round again', () => {
    const visited = new Map<string, number>()
    const order = [1, 2, 3, 4].map((visit) => {
      const sight = nextSight(sights, visited)!
      visited.set(sight.name, visit)
      return sight.name
    })
    expect(order).toEqual(['Comp', 'Lighting', 'Animation', 'Comp'])
  })

  it('has nothing to visit in an empty snow globe', () => {
    expect(nextSight([], new Map())).toBeUndefined()
  })
})

describe('the names of the workshops', () => {
  it('show whole from close, not at all from the view first framed, and in part between', () => {
    expect(nameShown(40, 66)).toBe(1)
    expect(nameShown(66, 66)).toBe(0)
    expect(nameShown(54, 66)).toBeGreaterThan(0)
    expect(nameShown(54, 66)).toBeLessThan(1)
  })

  it('go little by little as the camera steps back, the farthest first', () => {
    for (let distance = 30; distance < 80; distance++) {
      expect(nameShown(distance + 1, 66)).toBeLessThanOrEqual(nameShown(distance, 66))
      expect(nameShown(distance, 66) - nameShown(distance + 1, 66)).toBeLessThan(0.2)
    }
    expect(nameShown(56, 66)).toBeLessThan(nameShown(52, 66))
  })

  it('all show once the snow globe is open, then go one after the other, the farthest first', () => {
    expect(nameLingers(9, 0)).toBe(1)
    expect(nameLingers(9, 1)).toBe(1)
    // The farthest is going while the nearest still shows whole.
    expect(nameLingers(10.5, 0)).toBeLessThan(0.5)
    expect(nameLingers(10.5, 1)).toBe(1)
    expect(nameLingers(14, 1)).toBe(0)
  })
})

describe('names while arriving', () => {
  it('shows none from outside, all by landing, the nearest first', async () => {
    const { nameArriving } = await import('./view')
    expect(nameArriving(0, 1)).toBe(0)
    expect(nameArriving(0, 0)).toBe(0)
    expect(nameArriving(0.95, 0)).toBe(1)
    expect(nameArriving(0.7, 1)).toBeGreaterThan(nameArriving(0.7, 0))
  })
})
