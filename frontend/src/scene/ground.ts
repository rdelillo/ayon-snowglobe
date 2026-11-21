import * as THREE from 'three'
import { seasonOf } from '../model/season'
import { Crowd, kitMaterial, riverFor, ROAD_HUB, roadFor, snowCapped, toWorld } from '../art/kit'
import { LANTERN_HEIGHT } from '../art/figures'
import { DIRECTIONS, hexOf, isWild, keyOf, noise, type Hex, type Land, type Place } from '../model/layout'
import type { World } from './world'

/** Trees are planted one by one: this many on a wild hexagon, fewer when the whole map would hold more than the limit. */
const [TREES_PER_HEX, MOST_TREES] = [6, 45_000]
/** Up to the first share, a wild hexagon carries a hill instead of trees; from there up to the second, a rock among its trees. */
const [HILLS, ROCKS] = [0.05, 0.12]
/** Mountains close the map to the north: on its first rows, this share of the wild hexagons. */
const [MOUNTAIN_ROWS, MOUNTAINS] = [2, 0.6]
/** A hexagon is 2 wide: trees stay this far from its centre at most, within its own ground. */
const TREE_REACH = 0.8
/** Trees on a hexagon of grass inside a village: a small grove, that leaves the streets and the workshops clear. */
const IN_VILLAGE = 2.6
/** Trees cast shadows only with the camera closer than this to the point it looks at. */
const TREE_SHADOWS_WITHIN = 45
/** The share of the trees of the leafier kind. */
const LEAFY = 0.25

/** What the wind moves: the time in seconds and the strength of the wind, from 0 to 1. Set by the sky. */
export const sway = { uTime: { value: 0 }, uWind: { value: 0 } }

/** What lightens the pack's dark earth into the packed earth of a plaza. */
const PACKED_EARTH = new THREE.Color(1.4, 1.5, 1.45)

/** What tints a tree's own colour: most stay as they are, some turn yellower, bluer or warmer; in autumn, redder, golder or browner. */
const TREE_TINTS = (seasonOf(new Date()) === 'autumn' ? [0xffffff, 0xffb8a8, 0xff9c8c, 0xfff2c0, 0xd8c8a8] : [0xffffff, 0xffffff, 0xf2ffe8, 0xe8f6ff, 0xfff6e0]).map((tint) => new THREE.Color(tint))

/** The material of the trees, made once: the higher a point of a tree, the more the wind pushes it. */
let swayingMaterial: THREE.Material | undefined
function swaying(): THREE.Material {
  if (swayingMaterial) return swayingMaterial
  const material = (swayingMaterial = snowCapped(kitMaterial()))
  // On top of what the snow already does to its shader.
  const letSnowLie = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    letSnowLie.call(material, shader, renderer)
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

/** A way the pack's road hexagons cannot draw: beaten earth as the roads', from the middle of the hexagon to one of its sides. */
const PATH_EARTH = new THREE.MeshStandardMaterial({ color: 0xd8b98a, roughness: 1, flatShading: true })
const [PATH_WIDTH, PATH_HEIGHT] = [0.42, 0.012]
const PATH = new THREE.PlaneGeometry(PATH_WIDTH, 1).rotateX(-Math.PI / 2).translate(0, PATH_HEIGHT, 0.5)
/** Where paths of beaten earth meet, in the middle of a hexagon: a round, so that they join without a seam. */
const PATH_HUB = new THREE.CircleGeometry(PATH_WIDTH / 2, 12).rotateX(-Math.PI / 2).translate(0, PATH_HEIGHT, 0)
function pathTo(at: THREE.Vector3, way: number): THREE.Object3D {
  const path = new THREE.Mesh(PATH, PATH_EARTH)
  path.position.copy(at)
  // From the middle of the hexagon to the middle of its side towards the door.
  const side = towards(at, way, 1).sub(at)
  path.rotation.y = Math.atan2(side.x, side.z)
  path.scale.z = side.length()
  path.receiveShadow = true
  return path
}

/** Share of the road hexagons that have a lantern. */
const LANTERNS = 0.5

/** The point of a hexagon this far from its middle towards a neighbour: 1 is their common side. */
function towards(at: THREE.Vector3, direction: number, reach: number): THREE.Vector3 {
  const bearing = (direction * Math.PI) / 3
  return new THREE.Vector3(at.x + Math.cos(bearing) * reach, 0, at.z - Math.sin(bearing) * reach)
}

/**
 * Lay the hexagons of a map, and grow trees, hills, rocks and mountains on its grass: only within `within` of the middle
 * of the map, beyond which the mist is thick and nothing would be seen. A road leads on to the door of each of `places`
 * that opens on it, when the pack has the shape. Returns where the lanterns of its roads shine.
 */
export function layLand(world: World, land: Land, within: number, places: Place[] = []): THREE.Vector3[] {
  // Which way each door lies from the road it opens on.
  const doors = new Map<string, number[]>()
  for (const { spot, gate } of places) {
    const way = DIRECTIONS.findIndex(({ q, r }) => gate.q + q === spot.q && gate.r + r === spot.r)
    if (way >= 0) doors.set(keyOf(gate), [...(doors.get(keyOf(gate)) ?? []), way])
  }
  const lamps: THREE.Vector3[] = []
  // The ground, what stands on it, and its trees.
  const [ground, things, trees] = [new Crowd(false), new Crowd(true), new Crowd(true, swaying())]
  const paths: THREE.Object3D[] = []
  let [north, grass] = [Infinity, 0]
  const seen = [...land.tiles].filter(([key]) => toWorld(hexOf(key)).length() <= within)
  for (const [key, kind] of seen) {
    north = Math.min(north, hexOf(key).r)
    if (kind === 'grass') grass++
  }
  const treesPerHex = Math.min(TREES_PER_HEX, MOST_TREES / Math.max(1, grass))

  for (const [key, kind] of seen) {
    const hex = hexOf(key)
    const at = toWorld(hex)
    if (kind === 'road') {
      // The road goes on to the doors that open on it. Where the pack lacks the shape, the street is drawn alone and a path
      // of beaten earth leads on to each door; where it lacks even the street's shape, the hexagon is grass, with a path to
      // each side the road truly leads to: never a hub open on every side, with ways to nowhere.
      const [exits, doorways] = [land.roads.get(key) ?? [], doors.get(key) ?? []]
      let piece = roadFor([...new Set([...exits, ...doorways])])
      let paved = doorways.filter(() => piece.name === ROAD_HUB)
      if (piece.name === ROAD_HUB) piece = roadFor(exits)
      if (piece.name === ROAD_HUB) {
        piece = { name: 'hex_grass', turn: 0 }
        paved = [...new Set([...exits, ...doorways])]
        paths.push(new THREE.Mesh(PATH_HUB, PATH_EARTH).translateX(at.x).translateZ(at.z))
      }
      ground.add(piece.name, at, piece.turn)
      for (const way of paved) paths.push(pathTo(at, way))
      // A lantern on one road hexagon out of two, on a side where there is only grass: never in a doorway.
      const side = [1, 4, 2, 5, 0, 3].find((direction) => land.tiles.get(keyOf({ q: hex.q + DIRECTIONS[direction].q, r: hex.r + DIRECTIONS[direction].r })) === 'grass')
      if (side !== undefined && noise(hex, 7) < LANTERNS) {
        const post = towards(at, side, 0.8)
        things.add('lantern', post)
        lamps.push(post.setY(LANTERN_HEIGHT))
      }
    } else if (kind === 'river') {
      const { name, turn } = riverFor(land.rivers.get(key) ?? [])
      ground.add(name, at, turn)
    } else if (kind === 'bridge') {
      // The river runs west to east under the road, which crosses from north-east to south-west.
      ground.add('hex_river_crossing_B', at)
      things.add('building_bridge_A', at, -1)
    } else {
      // No two meadows are quite as bright: the land is a patchwork, not a wallpaper.
      ground.add('hex_grass', at, 0, 1, new THREE.Color().setScalar(0.95 + 0.1 * noise(hex, 9)))
      // Beaten earth all over the plaza: a hub of roads would draw a star.
      // The plaza is packed earth, lighter than the pack's: of a kind with the roads.
      if (kind === 'plaza') ground.add('building_dirt', at, 0, 1, PACKED_EARTH)
      if (kind === 'field') {
        things.add('building_grain', at)
        // A fence on every side that is not another field: the pack's fence stands on the west side, and is turned to the others.
        DIRECTIONS.forEach((step, direction) => {
          if (land.tiles.get(keyOf({ q: hex.q + step.q, r: hex.r + step.r })) !== 'field') things.add('fence_wood_straight', at, direction - 3)
        })
      }
      if (kind !== 'grass') continue
      const isOpen = isWild(land, hex)
      const what = noise(hex)
      if (isOpen && hex.r < north + MOUNTAIN_ROWS && what < MOUNTAINS) things.add(`mountain_${'ABC'[Math.floor(noise(hex, 1) * 3)]}_grass_trees`, at, Math.floor(noise(hex, 2) * 6))
      else if (isOpen && what < HILLS) things.add(`hills_${'ABC'[Math.floor(noise(hex, 1) * 3)]}_trees`, at, Math.floor(noise(hex, 2) * 6))
      else {
        if (isOpen && what < ROCKS) things.add(`rock_single_${'ABCDE'[Math.floor(noise(hex, 1) * 5)]}`, at, noise(hex, 2) * 6, 1.5)
        // The forest is thick in the wild; in the village, a grove between the streets and the workshops.
        plant(trees, hex, at, isOpen ? treesPerHex : Math.min(treesPerHex, IN_VILLAGE))
      }
    }
  }
  world.add(ground.build())
  if (paths.length) world.add(new THREE.Group().add(...paths))
  world.add(things.build())
  const forest = world.add(trees.build())
  // Seen from high above, the shadows of the trees cannot be told apart, and would cost as much again to draw:
  // the trees cast them only close up, in a village.
  let isShadowed = true
  world.onFrame(() => {
    // A little room either side of the threshold, so that a zoom that hovers there does not make them flicker.
    const { distance } = world
    if (isShadowed ? distance < TREE_SHADOWS_WITHIN + 5 : distance > TREE_SHADOWS_WITHIN - 5) return
    isShadowed = !isShadowed
    forest.children.forEach((piece) => (piece.castShadow = isShadowed))
  })
  return lamps
}

/**
 * Plant `count` trees on a hexagon, each at its own place, of its own kind, size, bearing and green.
 * A count of 2.3 plants two trees, and a third on three hexagons out of ten.
 */
function plant(trees: Crowd, hex: Hex, at: THREE.Vector3, count: number) {
  const whole = Math.floor(count) + (noise(hex, 5) < count % 1 ? 1 : 0)
  for (let tree = 0; tree < whole; tree++) {
    const salt = 10 * (tree + 1)
    const [bearing, reach] = [noise(hex, salt) * Math.PI * 2, TREE_REACH * Math.sqrt(noise(hex, salt + 1))]
    const spot = new THREE.Vector3(at.x + Math.cos(bearing) * reach, 0, at.z + Math.sin(bearing) * reach)
    // No two trees are quite the same green, nor as bright.
    const tint = TREE_TINTS[Math.floor(noise(hex, salt + 5) * TREE_TINTS.length)].clone().multiplyScalar(0.88 + 0.2 * noise(hex, salt + 6))
    // The leafier kind costs four times the triangles of the other: one tree in four, enough to vary the forest.
    trees.add(noise(hex, salt + 2) < LEAFY ? 'tree_single_B' : 'tree_single_A', spot, noise(hex, salt + 3) * 6, 0.8 + 0.7 * noise(hex, salt + 4), tint)
  }
}
