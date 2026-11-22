import * as THREE from 'three'
import { seasonOf } from '../model/season'
import { Crowd, kitMaterial, liftOf, riverFor, roadFor, snowCapped, toWorld } from '../art/kit'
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
/** The side of a road hexagon its lantern stands on, if it has one: one road hexagon out of two, on a side where there
 * is only grass, never in a doorway. Nothing else is put there. */
export function lanternSideOf(land: Land, hex: Hex): number | undefined {
  if (noise(hex, 7) >= LANTERNS) return undefined
  return [1, 4, 2, 5, 0, 3].find((direction) => (land.tiles.get(keyOf({ q: hex.q + DIRECTIONS[direction].q, r: hex.r + DIRECTIONS[direction].r })) ?? 'grass') === 'grass')
}

/** Whether a straight reach of river winds in its bed, on this hexagon. */
export const isWinding = (hex: Hex) => noise(hex, 11) < 0.5
/** The share of the village's grass that holds a clump of trees instead. */
const CLUMPS = 0.35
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

/** Where the middle of the plaza is, on the ground: its stones are laid in rings about it. Set with the village. */
export const plazaMiddle = { value: new THREE.Vector2() }

/**
 * The plaza's own stones: pale cream, laid in rings about its middle, each ring cut in stones of about the same length,
 * a darker band every third ring. It replaces the flagstones' cells and colour, and keeps their joints.
 */
const PLAZA_RINGS = `
      {
      vec2 fromMiddle = vGround - uPlazaMiddle;
      float ring = length(fromMiddle) * 3.2;
      float around = (atan(fromMiddle.y, fromMiddle.x) / 6.2832 + 0.5) * max(6.0, floor(ring) * 6.0);
      vec2 inRing = vec2(fract(around), fract(ring));
      float seam = min(min(inRing.x, 1.0 - inRing.x) * 1.6, min(inRing.y, 1.0 - inRing.y));
      vec2 own = flagHash(vec2(floor(ring), floor(around)));
      vec3 cream = mix(vec3(0.93, 0.87, 0.76), vec3(0.85, 0.78, 0.66), own.x) * (mod(floor(ring), 3.0) == 2.0 ? 0.82 : 1.0);
      vec3 joints = cream * 0.62;
      diffuseColor.rgb = mix(joints, cream, smoothstep(0.03, 0.09, seam));
      }
`

/**
 * Flagstones: large stones of uneven shapes, of the road's own sand a little lighter or darker each, with thin joints,
 * drawn on the ground itself so that they run on from one hexagon to the next. On a road they lie on the pack's
 * sandy earth only, which leaves the grass of its edges; on the plaza they cover all of it.
 */
const pavedMaterials = new Map<boolean, THREE.Material>()
function paved(isPlaza: boolean): THREE.Material {
  if (pavedMaterials.has(isPlaza)) return pavedMaterials.get(isPlaza)!
  const material = kitMaterial()
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec2 vGround;
${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec4 onGround = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        onGround = instanceMatrix * onGround;
      #endif
      vGround = (modelMatrix * onGround).xz;`,
    )
    shader.uniforms.uPlazaMiddle = plazaMiddle
    shader.fragmentShader = `varying vec2 vGround;
uniform vec2 uPlazaMiddle;
vec2 flagHash(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
${shader.fragmentShader}`.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      // The pack paints its roads a light sand: much more red than blue, and bright.
      float earth = ${isPlaza ? '1.0' : 'smoothstep(0.22, 0.3, diffuseColor.r - diffuseColor.b) * smoothstep(0.6, 0.75, diffuseColor.r) * step(diffuseColor.g, diffuseColor.r)'};
      // The stone this point lies on: the nearest of points scattered one to a cell; the joint is where two are as near.
      vec2 at = vGround * 3.6, cell = floor(at);
      float nearest = 8.0, second = 8.0;
      vec2 which = vec2(0.0);
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 other = cell + vec2(x, y);
        float far = length(other + 0.15 + 0.7 * flagHash(other) - at);
        if (far < nearest) { second = nearest; nearest = far; which = other; } else if (far < second) second = far;
      }
      float joint = 1.0 - smoothstep(0.03, 0.08, second - nearest);
      // The sand of the road, or of the plaza, a little lighter or darker from one stone to the next, rounded at its rim.
      vec3 sand = ${isPlaza ? 'vec3(0.86, 0.72, 0.55)' : 'diffuseColor.rgb'};
      // Stones are not all of the sand: some reddish, some grey, some cooler; and the ground is worn darker in patches.
      vec2 own = flagHash(which);
      vec3 tone = sand;
      tone = mix(tone, sand * vec3(1.08, 0.82, 0.7), step(0.72, own.x));
      tone = mix(tone, vec3(dot(sand, vec3(0.33))) * vec3(0.95, 0.97, 1.02), step(0.86, own.y));
      float worn = 0.88 + 0.12 * sin(vGround.x * 1.3 + sin(vGround.y * 0.9) * 2.0) * sin(vGround.y * 1.1);
      vec3 flag = tone * (0.74 + 0.4 * own.y) * worn * (1.0 - 0.1 * smoothstep(0.0, 0.25, 0.25 - (second - nearest)));
      // Moss grows in some of the joints.
      vec3 mortar = mix(sand * 0.55, vec3(0.32, 0.42, 0.2), step(0.55, flagHash(which + 7.0).x));
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(flag, mortar, joint), earth);
      ${isPlaza ? PLAZA_RINGS : ''}`,
    )
  }
  material.customProgramCacheKey = () => (isPlaza ? 'plaza' : 'road')
  pavedMaterials.set(isPlaza, material)
  return material
}

/** Rodin's trees, of many kinds, grow among the pack's in the forest about the village, as far out as this. */
const RODIN_TREES = ['oak', 'pine', 'birch', 'poplar', 'willow', 'spruce', 'bush', 'umbrellapine', 'oak', 'pine', ...(seasonOf(new Date()) === 'autumn' ? ['maple', 'goldtree'] : [])]
/** Within this of the middle, every tree is one of Rodin's: the pack's, of another hand, only grow further out. */
const RODIN_TREES_WITHIN = 30

/** A material of its own made to sway in the wind, as the pack's trees do: once only. */
function swayed(material: THREE.Material): THREE.Material {
  if (material.userData.sways) return material
  material.userData.sways = true
  const before = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    Object.assign(shader.uniforms, sway)
    shader.vertexShader = 'uniform float uTime;\nuniform float uWind;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float gust = sin(uTime * 1.2 + instanceMatrix[3].x + instanceMatrix[3].z);
      transformed.x += gust * (0.01 + 0.05 * uWind) * max(position.y, 0.0);`,
    )
  }
  return material
}

/** The material of the trees, made once: the higher a point of a tree, the more the wind pushes it. */
let swayingMaterial: THREE.Material | undefined
export function swaying(): THREE.Material {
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

/** Share of the road hexagons with something of the street beside them, and what. */
const STREET_THINGS = 0.35
const STREET = ['bench', 'signpost', 'postbox', 'flower_cart', 'barrel', 'crate_B_small', 'well']

/** Share of the road hexagons that have a lantern. */
const LANTERNS = 0.5

/** The point of a hexagon this far from its middle towards a neighbour: 1 is their common side. */
function towards(at: THREE.Vector3, direction: number, reach: number): THREE.Vector3 {
  const bearing = (direction * Math.PI) / 3
  return new THREE.Vector3(at.x + Math.cos(bearing) * reach, at.y, at.z - Math.sin(bearing) * reach)
}

/**
 * Lay the hexagons of a map, and grow trees, hills, rocks and mountains on its grass: only within `within` of the middle
 * of the map, beyond which the mist is thick and nothing would be seen. A road leads on to the door of each of `places`
 * that opens on it, when the pack has the shape. Returns where the lanterns of its roads shine.
 */
export function layLand(world: World, land: Land, within: number, places: Place[] = [], bare = new Set<string>()): THREE.Vector3[] {
  // Which way each door lies from the road it opens on.
  const doors = new Map<string, number[]>()
  for (const { spot, gate } of places) {
    const way = DIRECTIONS.findIndex(({ q, r }) => gate.q + q === spot.q && gate.r + r === spot.r)
    if (way >= 0) doors.set(keyOf(gate), [...(doors.get(keyOf(gate)) ?? []), way])
  }
  const lamps: THREE.Vector3[] = []
  // The ground, what stands on it, and its trees.
  const [ground, things, trees] = [new Crowd(false), new Crowd(true), new Crowd(true, swaying())]
  // Rodin's trees: each kind keeps its own picture, and sways.
  const rodinTrees = new Crowd(true, swayed)
  // Roads and the plaza are paved with flagstones.
  const [roads, plaza] = [new Crowd(false, paved(false)), new Crowd(false, paved(true))]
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
    // A hexagon is a slab one deep: above a lower neighbour, slabs of rock fill the cliff down to it.
    const lowest = Math.min(...DIRECTIONS.map(({ q, r }) => (land.tiles.has(keyOf({ q: hex.q + q, r: hex.r + r })) ? liftOf({ q: hex.q + q, r: hex.r + r }) : at.y)))
    for (let under = 1; at.y - under > lowest - 1; under++) ground.add('hex_grass', at.clone().setY(at.y - under))
    if (kind === 'road') {
      // The road goes on to the doors that open on it, in the one shape that leads to them all.
      const { name, turn } = roadFor([...new Set([...(land.roads.get(key) ?? []), ...(doors.get(key) ?? [])])])
      roads.add(name, at, turn)
      const side = lanternSideOf(land, hex)
      if (side !== undefined) {
        const post = towards(at, side, 0.8)
        things.add('lantern', post)
        lamps.push(post.clone().setY(post.y + LANTERN_HEIGHT))
      }
      // Now and then, on another grassy side, something of the street, facing the road.
      const aside = [4, 1, 5, 2, 3, 0].find((direction) => direction !== side && (land.tiles.get(keyOf({ q: hex.q + DIRECTIONS[direction].q, r: hex.r + DIRECTIONS[direction].r })) ?? 'grass') === 'grass')
      if (aside !== undefined && noise(hex, 61) < STREET_THINGS) things.add(STREET[Math.floor(noise(hex, 62) * STREET.length)], towards(at, aside, 0.78), aside - 3, 1.4)
    } else if (kind === 'river') {
      // A straight reach of river winds in its bed one time in two.
      const { name, turn } = riverFor(land.rivers.get(key) ?? [])
      ground.add(name === 'hex_river_A' && isWinding(hex) ? 'hex_river_A_curvy' : name, at, turn)
    } else if (kind === 'bridge') {
      // The river runs west to east under the road, which crosses from north-east to south-west.
      ground.add('hex_river_crossing_B', at)
      things.add('building_bridge_A', at, -1)
    } else {
      // No two meadows are quite as bright: the land is a patchwork, not a wallpaper.
      ground.add('hex_grass', at, 0, 1, new THREE.Color().setScalar(0.95 + 0.1 * noise(hex, 9)))
      // Beaten earth all over the plaza: a hub of roads would draw a star.
      // The plaza is packed earth, lighter than the pack's: of a kind with the roads.
      if (kind === 'plaza') plaza.add('building_dirt', at, 0, 1, PACKED_EARTH)
      if (kind === 'field') {
        things.add('building_grain', at)
        // A fence on every side that is not another field: the pack's fence stands on the west side, and is turned to the others.
        DIRECTIONS.forEach((step, direction) => {
          if (land.tiles.get(keyOf({ q: hex.q + step.q, r: hex.r + step.r })) !== 'field') things.add('fence_wood_straight', at, direction - 3)
        })
      }
      // Nothing grows on ground kept bare, as the rock of the cascade.
      if (kind !== 'grass' || bare.has(key)) continue
      const isOpen = isWild(land, hex)
      const what = noise(hex)
      if (isOpen && hex.r < north + MOUNTAIN_ROWS && what < MOUNTAINS) things.add(`mountain_${'ABC'[Math.floor(noise(hex, 1) * 3)]}_grass_trees`, at, Math.floor(noise(hex, 2) * 6))
      else if (isOpen && what < HILLS) things.add(`hills_${'ABC'[Math.floor(noise(hex, 1) * 3)]}_trees`, at, Math.floor(noise(hex, 2) * 6))
      else {
        if (isOpen && what < ROCKS) things.add(`rock_single_${'ABCDE'[Math.floor(noise(hex, 1) * 5)]}`, at, noise(hex, 2) * 6, 1.5)
        // The forest is thick in the wild; in the village, a grove between the streets and the workshops: now and then
        // one of the pack's, a clump of trees grown together.
        if (!isOpen && noise(hex, 13) < CLUMPS && at.length() >= RODIN_TREES_WITHIN) trees.add(`trees_${noise(hex, 14) < 0.5 ? 'A' : 'B'}_${noise(hex, 15) < 0.7 ? 'medium' : 'large'}`, at, noise(hex, 16) * 6, 0.85)
        else plant(at.length() < RODIN_TREES_WITHIN ? rodinTrees : undefined, trees, hex, at, isOpen ? treesPerHex : Math.min(treesPerHex, IN_VILLAGE))
      }
    }
  }
  world.add(ground.build())
  world.add(roads.build())
  world.add(plaza.build())
  world.add(things.build())
  world.add(rodinTrees.build())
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
/** Near the village (`rodin` given), half the trees are of Rodin's kinds. */
function plant(rodin: Crowd | undefined, trees: Crowd, hex: Hex, at: THREE.Vector3, count: number) {
  const whole = Math.floor(count) + (noise(hex, 5) < count % 1 ? 1 : 0)
  for (let tree = 0; tree < whole; tree++) {
    const salt = 10 * (tree + 1)
    const [bearing, reach] = [noise(hex, salt) * Math.PI * 2, TREE_REACH * Math.sqrt(noise(hex, salt + 1))]
    const spot = new THREE.Vector3(at.x + Math.cos(bearing) * reach, at.y, at.z + Math.sin(bearing) * reach)
    // No two trees are quite the same green, nor as bright.
    const tint = TREE_TINTS[Math.floor(noise(hex, salt + 5) * TREE_TINTS.length)].clone().multiplyScalar(0.88 + 0.2 * noise(hex, salt + 6))
    if (rodin) {
      rodin.add(RODIN_TREES[Math.floor(noise(hex, salt + 8) * RODIN_TREES.length)], spot, noise(hex, salt + 3) * 6, 0.8 + 0.5 * noise(hex, salt + 4))
      continue
    }
    // The leafier kind costs four times the triangles of the other: one tree in four, enough to vary the forest.
    trees.add(noise(hex, salt + 2) < LEAFY ? 'tree_single_B' : 'tree_single_A', spot, noise(hex, salt + 3) * 6, 0.8 + 0.7 * noise(hex, salt + 4), tint)
  }
}
