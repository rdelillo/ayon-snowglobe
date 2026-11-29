import { describe, expect, it } from 'vitest'
import { DIRECTIONS, distance, downriver, eastOf, hexOf, isWild, keyOf, layoutSnowGlobe, route, seedOf, type Hex, type Land, type SnowGlobePlan } from './layout'

function taskTypes(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `type${index}`)
}

/** The map of a project of `count` departments. */
function snowGlobe(count: number, seed = 0): { land: Land; snowGlobe: SnowGlobePlan } {
  const land = layoutSnowGlobe(taskTypes(count), seed)
  return { land, snowGlobe: land.snowGlobe }
}

const groundAt = (land: Land, hex: Hex) => land.tiles.get(keyOf(hex))
const areNeighbours = (a: Hex, b: Hex) => DIRECTIONS.some((step) => a.q + step.q === b.q && a.r + step.r === b.r)
const [EAST, WEST] = [0, 3]

describe('a snow globe', () => {
  it('still stands when the project has no task type', () => {
    const { land, snowGlobe: empty } = snowGlobe(0)
    expect(empty.departments.size).toBe(0)
    expect(route(land, empty.mill.gate, empty.dock.gate).length).toBeGreaterThan(2)
  })

  it('has its church in the middle of a plaza, with the fire and the warehouse, where the boxes come in, the review ground a step further', () => {
    const { land, snowGlobe: { church, fire, tent, stock, warehouse } } = snowGlobe(4)
    expect(groundAt(land, church)).toBe('plaza')
    for (const step of DIRECTIONS) expect(groundAt(land, { q: church.q + step.q, r: church.r + step.r })).toBe('plaza')
    for (const place of [fire, stock, warehouse]) expect(areNeighbours(place, church)).toBe(true)
    expect(distance(tent, church)).toBe(2)
    expect(groundAt(land, tent)).toBe('plaza')
    expect(keyOf(stock)).toBe(keyOf(warehouse))
    expect(new Set([fire, tent, warehouse].map(keyOf)).size).toBe(3)
  })

  it.each([0, 1, 2, 3, 4])('keeps a lawn round the review, with no workshop or lot beside it (seed %i)', (seed) => {
    const { land, snowGlobe: plan } = snowGlobe(16, seed)
    const taken = [...plan.departments.values()].map(({ spot }) => spot).concat([...plan.yards.values()].flat())
    for (const hex of taken) expect(distance(hex, plan.tent)).toBeGreaterThan(1)
    for (const step of DIRECTIONS) expect(['lawn', 'plaza']).toContain(groundAt(land, { q: plan.tent.q + step.q, r: plan.tent.r + step.r }))
  })

  it.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])('keeps the ground behind the warehouse and at its back corners free of workshops and streets (seed %i)', (seed) => {
    for (const count of [4, 16, 40]) {
      const { land, snowGlobe: { church, warehouse } } = snowGlobe(count, seed)
      // The three hexagons beside the warehouse's that are not beside the church's.
      const behind = DIRECTIONS.map((step) => ({ q: warehouse.q + step.q, r: warehouse.r + step.r })).filter((hex) => distance(hex, church) === 2)
      expect(behind).toHaveLength(3)
      for (const hex of behind) expect(['lawn', 'plaza']).toContain(groundAt(land, hex))
    }
  })

  it.each([8, 16, 30])('lines %i departments along winding streets, ending at doors and squares', (count) => {
    const { land, snowGlobe: { church, departments, squares, reach } } = snowGlobe(count)
    const roads = [...land.roads.keys()].map(hexOf).filter((hex) => distance(hex, church) > 1 && distance(hex, church) <= reach)
    // A street's end: a hexagon that leads to only one other, at a door.
    expect(roads.some((hex) => land.roads.get(keyOf(hex))!.length === 1)).toBe(true)
    for (const square of squares) expect(groundAt(land, square)).toBe('plaza')
    for (const { spot } of departments.values()) expect(distance(spot, church)).toBeLessThanOrEqual(reach)
  })

  it.each([0, 1, 2, 3, 4, 5, 6, 7])('leads every street somewhere: a door, a square, the plaza, or out of the snow globe (seed %i)', (seed) => {
    const { land, snowGlobe: plan } = snowGlobe(16, seed)
    const doors = new Set([...plan.departments.values(), plan.mill, plan.pad, plan.dock].map(({ gate }) => keyOf(gate)))
    // The lane beyond the bridge leaves the map at its southern edge: it leads out.
    const south = Math.max(...[...land.tiles.keys()].map((key) => hexOf(key).r))
    const ends = [...land.roads].filter(([key, ways]) => ways.length === 1 && !doors.has(key) && groundAt(land, hexOf(key)) !== 'plaza' && hexOf(key).r < south)
    expect(ends).toEqual([])
    // Every canal still runs along a street.
    for (const canal of plan.canals) for (const hex of canal) expect(land.roads.has(keyOf(hex))).toBe(true)
  })

  it.each([0, 1, 2, 3, 4, 5, 6, 7])('gives every road a purpose: no loop nor shortcut, only ways from the plaza (seed %i)', (seed) => {
    const { land, snowGlobe: plan } = snowGlobe(16, seed)
    // Out of the plaza, the roads make a tree hanging from it: as many links as hexagons.
    const plaza = new Set([plan.church, ...DIRECTIONS.map(({ q, r }) => ({ q: plan.church.q + q, r: plan.church.r + r })), plan.tent].map(keyOf))
    const outside = [...land.roads.keys()].filter((key) => !plaza.has(key))
    const links = new Set<string>()
    for (const key of outside) {
      for (const way of land.roads.get(key)!) {
        const next = keyOf({ q: hexOf(key).q + DIRECTIONS[way].q, r: hexOf(key).r + DIRECTIONS[way].r })
        links.add(plaza.has(next) ? `${key}|plaza` : [key, next].sort().join('|'))
      }
    }
    expect(links.size).toBe(outside.length)
  })

  it('opens squares in some snow globes', () => {
    expect([0, 1, 2, 3, 4, 5].some((seed) => snowGlobe(12, seed).snowGlobe.squares.length > 0)).toBe(true)
  })

  it('lays the same snow globe for the same seed, and another for another', () => {
    const lay = (seed: number) => [...layoutSnowGlobe(taskTypes(12), seed).tiles].join(' ')
    expect(lay(7)).toBe(lay(7))
    expect(lay(7)).not.toBe(lay(8))
  })

  it('lays a hundred snow globes of the usual task types without fail, each department on its ground', () => {
    const names = ['Generic', 'Art', 'Edit', 'Modeling', 'Texture', 'Lookdev', 'Rigging', 'Layout', 'Setdress', 'Animation', 'FX', 'Lighting', 'Compositing', 'Roto', 'Matchmove']
    for (let seed = 0; seed < 100; seed++) {
      const { departments } = layoutSnowGlobe(names, seedOf(`project${seed}`)).snowGlobe
      expect(departments.size).toBe(names.length)
    }
  })

  it.each([3, 4, 5])('groups the departments by quarter, the assets on one side of the church, the shots on the other (seed %i)', (seed) => {
    const names = ['Art', 'Modeling', 'Texture', 'Lookdev', 'Rigging', 'Layout', 'Animation', 'FX', 'Lighting', 'Compositing']
    const { departments } = layoutSnowGlobe(names, seed).snowGlobe
    // Each quarter as a whole: the middles of the two groups stand well apart.
    const middleOf = (group: string[]) => group.reduce((sum, name) => ({ x: sum.x + eastOf(departments.get(name)!.spot) / group.length, y: sum.y + departments.get(name)!.spot.r / group.length }), { x: 0, y: 0 })
    const [assets, shots] = [middleOf(names.slice(0, 5)), middleOf(names.slice(5))]
    expect(Math.hypot(assets.x - shots.x, (assets.y - shots.y) * 0.87)).toBeGreaterThan(2)
  })

  it('gives projects snow globes of different shapes', () => {
    const names = ['Modeling', 'Rigging', 'Layout', 'Animation', 'Lighting', 'Compositing']
    const shapes = ['sim_series', 'sim_feature', 'sim_commercial'].map((name) => layoutSnowGlobe(names, seedOf(name)).snowGlobe)
    // Not the same plaza, nor the same reach, nor the same number of squares, for all three.
    const differs = (of: (plan: SnowGlobePlan) => unknown) => new Set(shapes.map((plan) => JSON.stringify(of(plan)))).size > 1
    expect(differs((plan) => [plan.warehouse, plan.fire, plan.stock, plan.tent])).toBe(true)
    expect(differs((plan) => [plan.reach, plan.squares.length])).toBe(true)
  })

  it('keeps the pad and the quarry near the workshops, so that the snow globe fills its globe', () => {
    const names = ['Generic', 'Art', 'Modeling', 'Texture', 'Lookdev', 'Rigging', 'Edit', 'Layout', 'Setdress', 'Animation', 'FX', 'Lighting', 'Paint', 'Compositing', 'Roto', 'Matchmove']
    const seeds = ['sim_series', 'sim_feature', 'sim_commercial'].map(seedOf)
    // How many hexagons further from the church than the farthest lot of a workshop each stands.
    const beyond = seeds.map((seed) => {
      const { church, departments, yards, mill, pad } = layoutSnowGlobe(names, seed).snowGlobe
      const worked = Math.max(...[...departments.values()].map(({ spot }) => spot).concat(...yards.values()).map((lot) => distance(lot, church)))
      return [distance(pad.spot, church) - worked, distance(mill.spot, church) - worked]
    })
    for (const [pad, quarry] of beyond) {
      expect(pad).toBeLessThanOrEqual(2)
      expect(quarry).toBeLessThanOrEqual(3)
    }
  })

  it('leads the carts of the pad and of the quarry to the pile by road, never across the lots', () => {
    const names = ['Generic', 'Art', 'Modeling', 'Texture', 'Lookdev', 'Rigging', 'Edit', 'Layout', 'Setdress', 'Animation', 'FX', 'Lighting', 'Paint', 'Compositing', 'Roto', 'Matchmove']
    for (const seed of ['sim_series', 'sim_feature', 'sim_commercial'].map(seedOf)) {
      const land = layoutSnowGlobe(names, seed)
      const { pad, mill, stock } = land.snowGlobe
      for (const { spot, gate } of [pad, mill]) {
        expect(areNeighbours(spot, gate)).toBe(true)
        const way = route(land, gate, stock)
        // Step by step, on streets and stones only: a way made of two far ends would be a straight line through the houses.
        way.slice(1).forEach((hex, nth) => expect(areNeighbours(way[nth], hex)).toBe(true))
        for (const hex of way) expect(['road', 'plaza', 'bridge']).toContain(groundAt(land, hex))
      }
    }
  })

  it.each([1, 2, 8, 16, 30, 40])('gives each of %i departments its own ground, beside its gate', (count) => {
    const { land, snowGlobe: { departments, mill } } = snowGlobe(count)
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
    const { land, snowGlobe: { departments, yards } } = snowGlobe(count)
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
    const spots = [...layoutSnowGlobe(types, 0).snowGlobe.departments.values()].map(({ spot }) => spot)
    for (const spot of spots) expect(spots.filter((other) => areNeighbours(spot, other))).toEqual([])
  })

  it.each([1, 8, 30])('lays the landing pad of %i departments just out of the snow globe, by road, apart from the mill', (count) => {
    const { land, snowGlobe: { church, mill, pad } } = snowGlobe(count)
    // Nothing built beside it, nor beside its lawn's edge: not the mill either.
    for (const [key, ground] of land.tiles) if (ground === 'built' && key !== keyOf(pad.spot)) expect(distance(hexOf(key), pad.spot)).toBeGreaterThan(1)
    // The quarry stands just past the pad's lawn.
    expect(distance(mill.spot, pad.spot)).toBeGreaterThan(1)
    expect(route(land, church, pad.gate).length).toBeGreaterThan(0)
  })

  it.each([1, 8, 30])('links every one of %i departments to the church, the mill and the canoe by road', (count) => {
    const { land, snowGlobe: { church, departments, mill, dock } } = snowGlobe(count)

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
    const { land, snowGlobe: { bridge, dock } } = snowGlobe(4)
    expect(groundAt(land, bridge)).toBe('bridge')
    expect(land.rivers.get(keyOf(bridge))?.sort()).toEqual([EAST, WEST])
    expect(groundAt(land, dock.spot)).toBe('river')
    expect(groundAt(land, dock.gate)).toBe('road')
  })

  it.each([1, 8, 30])('keeps a lawn for the boathouse between the end of the lane and the mooring (%i departments)', (count) => {
    const { land, snowGlobe: { boathouse, dock } } = snowGlobe(count)
    expect(groundAt(land, boathouse)).toBe('lawn')
    expect(areNeighbours(boathouse, dock.spot)).toBe(true)
    expect(areNeighbours(boathouse, dock.gate)).toBe(true)
  })
})

describe('isWild', () => {
  it('keeps the woods off the roads, the buildings and the hexagons around them', () => {
    const { land, snowGlobe: { church, mill } } = snowGlobe(4)
    expect(isWild(land, church)).toBe(false)
    expect(isWild(land, mill.spot)).toBe(false)
    const northmost = [...land.tiles.keys()].map(hexOf).sort((a, b) => a.r - b.r)[0]
    expect(isWild(land, northmost)).toBe(true)
  })
})

describe('the map', () => {
  it('keeps the river clear of the snow globe, lays the mill, and never lets two roads share a hexagon, over many snow globes', () => {
    for (const count of [0, 1, 5, 12, 26, 40]) {
      for (let seed = 0; seed < 60; seed++) {
        const map = layoutSnowGlobe(taskTypes(count), seed)
        expect(map.snowGlobe.mill).toBeDefined()
        // The river runs only through its own hexagons and under the bridge.
        for (const key of map.rivers.keys()) expect(['river', 'bridge', undefined]).toContain(map.tiles.get(key))
        // No road leads twice the same way from a hexagon: two roads never run over each other.
        for (const ways of map.roads.values()) expect(new Set(ways).size).toBe(ways.length)
      }
    }
  })

  it.each([1, 8, 16])('holds a whole snow globe of %i departments, in a forest', (count) => {
    const { land, snowGlobe: plan } = snowGlobe(count)
    expect(plan.departments.size).toBe(count)
    for (const { spot } of [...plan.departments.values(), plan.mill]) expect(groundAt(land, spot)).toBe('built')
    expect(groundAt(land, plan.church)).toBe('plaza')
    expect([...land.tiles.values()].filter((ground) => ground === 'grass').length).toBeGreaterThan(land.tiles.size / 3)
  })

  it.each([1, 10, 40])('lays the forest deep enough round %i departments for the mist to close before the edge of the map', (count) => {
    // As the scene draws it: the mist begins 11 units short of the nearest edge, and every place stands clear of it.
    const world = ({ q, r }: Hex) => ({ x: 2 * (q + r / 2), z: Math.sqrt(3) * r })
    for (let seed = 0; seed < 30; seed++) {
      const { land, snowGlobe: plan } = snowGlobe(count, seed)
      const hexes = [...land.tiles.keys()].map(hexOf).map(world)
      const edge = Math.min(...['x', 'z'].flatMap((axis) => [Math.max(...hexes.map((at) => at[axis as 'x' | 'z'])), -Math.min(...hexes.map((at) => at[axis as 'x' | 'z']))]))
      const places = [plan.church, plan.mill.spot, plan.pad.spot, plan.bridge, plan.dock.spot, ...[...plan.departments.values()].map(({ spot }) => spot)]
      for (const at of places.map(world)) expect(Math.hypot(at.x, at.z)).toBeLessThan(edge - 11)
    }
  })

  it('runs a winding river from one edge of the map to the other', () => {
    const { land } = snowGlobe(8)
    const river = [...land.tiles].filter(([, ground]) => ground === 'river' || ground === 'bridge').map(([key]) => hexOf(key))
    const all = [...land.tiles.keys()].map(hexOf).map(eastOf)

    expect(Math.min(...river.map(eastOf))).toBeLessThanOrEqual(Math.min(...all) + 1)
    expect(Math.max(...river.map(eastOf))).toBeGreaterThanOrEqual(Math.max(...all) - 1)
    // The river never runs over a road or a building.
    for (const hex of river) expect(['river', 'bridge']).toContain(groundAt(land, hex))
    for (const [key, ground] of land.tiles) if (ground === 'built' || ground === 'road') expect(land.rivers.has(key)).toBe(false)
  })
})

describe('downriver', () => {
  it('follows the river westwards from the dock, one neighbour at a time', () => {
    const { land, snowGlobe: plan } = snowGlobe(6)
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
    const { land, snowGlobe: plan } = snowGlobe(6)
    expect(downriver(land, plan.dock.spot, 10_000).length).toBeLessThan(10_000)
    expect(downriver(land, plan.church, 8)).toEqual([plan.church])
  })
})
