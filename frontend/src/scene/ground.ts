import * as THREE from 'three'
import { Crowd, kitMaterial, riverFor, roadFor, toWorld } from '../art/kit'
import { hexOf, isWild, noise, type Hex, type Land } from '../model/layout'
import type { World } from './world'

/** The map is drawn in square pieces of this side, so that those out of view cost nothing. */
const PIECE = 48
/** Trees are planted one by one: this many on a wild hexagon, fewer when the whole map would hold more than the limit. */
const [TREES_PER_HEX, MOST_TREES] = [6, 45_000]
/** Share of the wild hexagons that carry a hill instead of trees, then a rock among the trees. */
const [HILLS, ROCKS] = [0.05, 0.12]
/** Mountains close the map to the north: on its first rows, this share of the wild hexagons. */
const [MOUNTAIN_ROWS, MOUNTAINS] = [2, 0.6]
/** A hexagon is 2 wide: trees stay this far from its centre at most, within its own ground. */
const TREE_REACH = 0.8

/** What the wind moves: the time in seconds and the strength of the wind, from 0 to 1. Set by the sky. */
export const sway = { uTime: { value: 0 }, uWind: { value: 0 } }

/** The material of the trees, made once: the higher a point of a tree, the more the wind pushes it. */
let swayingMaterial: THREE.Material | undefined
function swaying(): THREE.Material {
  if (swayingMaterial) return swayingMaterial
  const material = (swayingMaterial = kitMaterial())
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sway)
    shader.vertexShader = `uniform float uTime;\nuniform float uWind;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      // Each tree sways in its own time, told apart by where it stands.
      float gust = sin(uTime * 1.2 + instanceMatrix[3].x + instanceMatrix[3].z);
      transformed.x += gust * (0.01 + 0.05 * uWind) * max(position.y, 0.0);`,
    )
  }
  return material
}

/** The rectangle of the 3D world that hexagons cover. */
export function boundsOf(hexes: Hex[]): THREE.Box3 {
  return new THREE.Box3().setFromPoints(hexes.map((hex) => toWorld(hex)))
}

/** The three crowds of a piece of the map: its ground, what stands on it, and its trees. */
interface Piece {
  ground: Crowd
  things: Crowd
  trees: Crowd
}

/** Lay the hexagons of a map, and grow trees, hills, rocks and mountains on its grass. */
export function layLand(world: World, land: Land) {
  const pieces = new Map<string, Piece>()
  const pieceAt = ({ x, z }: THREE.Vector3): Piece => {
    const key = `${Math.floor(x / PIECE)},${Math.floor(z / PIECE)}`
    if (!pieces.has(key)) pieces.set(key, { ground: new Crowd(false), things: new Crowd(true), trees: new Crowd(true, swaying()) })
    return pieces.get(key)!
  }
  let [north, grass] = [Infinity, 0]
  for (const [key, kind] of land.tiles) {
    north = Math.min(north, hexOf(key).r)
    if (kind === 'grass') grass++
  }
  const treesPerHex = Math.min(TREES_PER_HEX, MOST_TREES / Math.max(1, grass))

  for (const [key, kind] of land.tiles) {
    const hex = hexOf(key)
    const at = toWorld(hex)
    const { ground, things, trees } = pieceAt(at)
    if (kind === 'road') {
      const { name, turn } = roadFor(land.roads.get(key) ?? [])
      ground.add(name, at, turn)
    } else if (kind === 'river') {
      const { name, turn } = riverFor(land.rivers.get(key) ?? [])
      ground.add(name, at, turn)
    } else if (kind === 'bridge') {
      // The river runs west to east under the road, which crosses from north-east to south-west.
      ground.add('hex_river_crossing_B', at)
      things.add('building_bridge_A', at, -1)
    } else {
      ground.add('hex_grass', at)
      // Beaten earth all over the plaza: a hub of roads would draw a star.
      if (kind === 'plaza') ground.add('building_dirt', at)
      if (kind === 'field') things.add('building_grain', at)
      if (kind !== 'grass') continue
      const isOpen = isWild(land, hex)
      const what = noise(hex)
      if (isOpen && hex.r < north + MOUNTAIN_ROWS && what < MOUNTAINS) things.add(`mountain_${'ABC'[Math.floor(noise(hex, 1) * 3)]}_grass_trees`, at, Math.floor(noise(hex, 2) * 6))
      else if (isOpen && what < HILLS) things.add(`hills_${'ABC'[Math.floor(noise(hex, 1) * 3)]}_trees`, at, Math.floor(noise(hex, 2) * 6))
      else {
        if (isOpen && what < ROCKS) things.add(`rock_single_${'ABCDE'[Math.floor(noise(hex, 1) * 5)]}`, at, noise(hex, 2) * 6, 1.5)
        // The forest is thick in the wild, and thins out to a tree or two beside roads and buildings.
        plant(trees, hex, at, isOpen ? treesPerHex : Math.min(treesPerHex, 2))
      }
    }
  }
  for (const { ground, things, trees } of pieces.values()) for (const crowd of [ground, things, trees]) world.add(crowd.build())
}

/**
 * Plant `count` trees on a hexagon, each at its own place, of its own kind, size and bearing.
 * A count of 2.3 plants two trees, and a third on three hexagons out of ten.
 */
function plant(trees: Crowd, hex: Hex, at: THREE.Vector3, count: number) {
  const whole = Math.floor(count) + (noise(hex, 5) < count % 1 ? 1 : 0)
  for (let tree = 0; tree < whole; tree++) {
    const salt = 10 * (tree + 1)
    const [bearing, reach] = [noise(hex, salt) * Math.PI * 2, TREE_REACH * Math.sqrt(noise(hex, salt + 1))]
    const spot = new THREE.Vector3(at.x + Math.cos(bearing) * reach, 0, at.z + Math.sin(bearing) * reach)
    trees.add(noise(hex, salt + 2) < 0.6 ? 'tree_single_A' : 'tree_single_B', spot, noise(hex, salt + 3) * 6, 0.8 + 0.7 * noise(hex, salt + 4))
  }
}
