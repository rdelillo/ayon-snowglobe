import * as THREE from 'three'
import { BRASS } from '../art/figures'
import { Crowd, kitMaterial, liftOf, riverFor, roadFor, snowCapped, toWorld } from '../art/kit'
import { seasonOf } from '../model/season'
import { DIRECTIONS, hexOf, isWild, keyOf, noise, type Hex, type Land, type Place } from '../model/layout'
import type { World } from './world'

/** Trees are planted one by one: this many on a wild hexagon, fewer when the whole map would hold more than the limit. */
const [TREES_PER_HEX, MOST_TREES] = [6, 45_000]
/** Up to the first share, a wild hexagon carries a hill instead of trees; from there up to the second, a rock among its trees. */
const [HILLS, ROCKS] = [0.05, 0.12]
/** Mountains close the valley to the north: on the last rows of the ground that way, this share of the wild hexagons. */
const [MOUNTAIN_ROWS, MOUNTAINS] = [4, 0.6]
/** A hexagon is 2 wide: trees stay this far from its centre at most, within its own ground. */
const TREE_REACH = 0.8
/** Trees on a hexagon of grass inside a snow globe: a small grove, that leaves the streets and the workshops clear. */
const IN_SNOW_GLOBE = 2.6
/** Against the glass, where the last hexagons are cut by it, the forest is this many times as thick as its mean. */
const RIM_THICKNESS = 1.4
/**
 * A forest of all ages. Most trees are grown: from the first to the second of these heights, for a tree of the pack
 * drawn at 1. Some are saplings, half as high; a few, deep in the wild, are old giants that stand well over the rest.
 * Each is [lowest, highest].
 */
const [SAPLING, GROWN, GIANT] = [[0.42, 0.72], [0.8, 1.55], [1.8, 2.5]]
/**
 * The share of saplings and of giants, each [at the edge of a clearing, in the heart of a massif]: the young grow
 * where there is light, the old stand where the forest is thick. No giant grows among the workshops.
 */
const [SAPLINGS, GIANTS] = [[0.34, 0.1], [0, 0.14]]
/** A tree is this wide for its height, more or less: slender or stout. The taller, the more slender. */
const [GIRTH, SLENDER] = [[0.86, 1.14], 0.3]
/** Whether a straight reach of river winds in its bed, on this hexagon. */
export const isWinding = (hex: Hex) => noise(hex, 11) < 0.5
/** Trees cast shadows only with the camera closer than this to the point it looks at. */
const TREE_SHADOWS_WITHIN = 45

/** What the wind moves: the time in seconds and the strength of the wind, from 0 to 1. Set by the sky. */
export const sway = { uTime: { value: 0 }, uWind: { value: 0 } }

/** What lightens the pack's dark earth into the packed earth of a plaza. */
const PACKED_EARTH = new THREE.Color(1.4, 1.5, 1.45)
/** The pack's patch of earth is smaller than a hexagon: drawn this much larger, the patches of the plaza run into one another. */
const PLAZA_FILL = 1.2
/** What turns it into the pale stone floor of the quarry, a little greyer than the plaza and as warm, and what lies on that floor. */
const QUARRY_FLOOR = new THREE.Color(1.45, 1.6, 1.62)
const QUARRIED = ['resource_stone', 'rock_single_B', 'rock_single_D']


/** Where the middle of the plaza is, on the ground: its stones are laid in rings about it. Set with the snowglobe. */
export const plazaMiddle = { value: new THREE.Vector2() }

/**
 * The plaza's own stones: pale cream, laid in rings about its middle, each ring cut in stones of about the same length,
 * a darker band every third ring, and a thin ring of brass round the chapel. It replaces the flagstones' cells and
 * colour, and keeps their joints.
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
      // A thin ring of brass is let into the stones round the chapel, where its fifth ring ends.
      float brass = 1.0 - smoothstep(0.06, 0.1, abs(ring - 5.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${new THREE.Color(BRASS).toArray().map((part) => part.toFixed(3))}), brass);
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

/**
 * The forest is all of the pack's low-poly trees, near and far, in the colours of the season. The leafier kind costs
 * four times the triangles of the other: one tree in four, enough to vary the forest.
 */
const LEAFY = 0.25
/**
 * What tints a tree's own colour, so that no two neighbours are quite the same. In autumn the pack's picture turns
 * every tree orange: the leafy ones are tinted rust, russet, gold or brown, and most of the pointed ones, the firs,
 * back to a deep green, as on the slopes of Mont-Tremblant; a fir in five is a larch, and turns with the leaves.
 */
const isAutumn = seasonOf(new Date()) === 'autumn'
const colours = (...tints: number[][]) => tints.map(([red, green, blue]) => new THREE.Color(red, green, blue))
const LEAF_TINTS = isAutumn ? colours([1, 1, 1], [0.84, 0.8, 0.76], [1, 1.14, 0.9], [0.9, 0.95, 0.85], [0.78, 0.86, 0.8]) : colours([1, 1, 1], [1, 1, 1], [0.95, 1, 0.91], [0.91, 0.96, 1], [1, 0.96, 0.88])
const FIR_TINTS = isAutumn ? colours([0.46, 0.98, 0.8], [0.42, 0.9, 0.9], [0.5, 1.02, 0.7], [0.44, 0.94, 0.84], [1, 1.1, 0.9]) : LEAF_TINTS

/**
 * How thick the forest grows here, from 0 to about 1: in broad massifs with clearings between, which wander over the
 * map, never in a grid.
 */
const massif = ({ x, z }: THREE.Vector3) => 0.5 + 0.5 * Math.sin(x * 0.21 + Math.sin(z * 0.13) * 2.1) * Math.cos(z * 0.17 + x * 0.05)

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

/**
 * Lay the hexagons of a map, and grow trees, hills, rocks and mountains on its grass: only those `isUnder` the glass of
 * the globe, beyond which nothing is. A road leads on to the door of each of `places`
 * that opens on it, when the pack has the shape. Nothing is strewn along the streets: they are left clear.
 * Between the last whole hexagon and the glass the forest goes on, tree by tree, wherever `isInside`: no bare rim.
 */
export function layLand(world: World, land: Land, isUnder: (hex: Hex) => boolean, places: Place[] = [], bare = new Set<string>(), isInside?: (at: THREE.Vector3) => boolean) {
  // Which way each door lies from the road it opens on.
  const doors = new Map<string, number[]>()
  for (const { spot, gate } of places) {
    const way = DIRECTIONS.findIndex(({ q, r }) => gate.q + q === spot.q && gate.r + r === spot.r)
    if (way >= 0) doors.set(keyOf(gate), [...(doors.get(keyOf(gate)) ?? []), way])
  }
  // The ground, what stands on it, and its trees, which sway.
  const [ground, things, trees] = [new Crowd(false), new Crowd(true), new Crowd(true, swaying())]
  // Roads and the plaza are paved with flagstones.
  const [roads, plaza] = [new Crowd(false, paved(false)), new Crowd(false, paved(true))]
  const seen = [...land.tiles].filter(([key]) => isUnder(hexOf(key)))
  const grass = seen.filter(([, kind]) => kind === 'grass').length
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
      // The plaza is packed earth, lighter than the pack's: of a kind with the roads. Its patches are laid a little
      // large, so that they meet: one floor of stone from curb to curb, no grass between its hexagons.
      if (kind === 'plaza') plaza.add('building_dirt', at, 0, PLAZA_FILL, PACKED_EARTH)
      // The fields at the end of the road are the floor of the quarry: bare stone where the mountain was cut away,
      // and on each a block or a pile of cut stone, waiting for the cart.
      if (kind === 'field') {
        plaza.add('building_dirt', at, 0, 1, QUARRY_FLOOR)
        things.add(QUARRIED[Math.floor(noise(hex, 71) * QUARRIED.length)], at.clone().add(new THREE.Vector3(noise(hex, 72) - 0.5, 0, noise(hex, 73) - 0.5)), Math.floor(noise(hex, 74) * 6), 1.3)
      }
      // Nothing grows on ground kept bare, as the rock of the cascade.
      if (kind !== 'grass' || bare.has(key)) continue
      const isOpen = isWild(land, hex)
      const what = noise(hex)
      if (isOpen && !isUnder({ q: hex.q + MOUNTAIN_ROWS / 2, r: hex.r - MOUNTAIN_ROWS }) && what < MOUNTAINS) things.add(`mountain_${'ABC'[Math.floor(noise(hex, 1) * 3)]}_grass_trees`, at, Math.floor(noise(hex, 2) * 6))
      else if (isOpen && what < HILLS) things.add(`hills_${'ABC'[Math.floor(noise(hex, 1) * 3)]}_trees`, at, Math.floor(noise(hex, 2) * 6))
      else {
        if (isOpen && what < ROCKS) things.add(`rock_single_${'ABCDE'[Math.floor(noise(hex, 1) * 5)]}`, at, noise(hex, 2) * 6, 1.5)
        // The forest is thick in the wild; in the snow globe, a grove between the streets and the workshops.
        // Thick in the massifs, thin in the clearings; thicker up the slopes of the valley.
        const heart = massif(at)
        const thickness = (0.3 + 1.4 * heart) * (1 + 0.25 * Math.max(0, at.y))
        plant(trees, hex, at, (isOpen ? treesPerHex : Math.min(treesPerHex, IN_SNOW_GLOBE)) * thickness, heart, isOpen)
      }
    }
  }
  // The trees of the rim: those of the hexagons cut by the glass that stand inside it, thick as a massif.
  if (isInside) {
    for (const [key, kind] of land.tiles) {
      const hex = hexOf(key)
      if (kind === 'grass' && !isUnder(hex) && !bare.has(key)) plant(trees, hex, toWorld(hex), treesPerHex * RIM_THICKNESS, 1, false, isInside)
    }
  }
  world.add(ground.build())
  world.add(roads.build())
  world.add(plaza.build())
  world.add(things.build())
  const forest = world.add(trees.build())
  // Seen from high above, the shadows of the trees cannot be told apart, and would cost as much again to draw:
  // the trees cast them only close up, in a snowglobe.
  let isShadowed = true
  world.onFrame(() => {
    // A little room either side of the threshold, so that a zoom that hovers there does not make them flicker.
    const { distance } = world
    if (isShadowed ? distance < TREE_SHADOWS_WITHIN + 5 : distance > TREE_SHADOWS_WITHIN - 5) return
    isShadowed = !isShadowed
    forest.children.forEach((piece) => (piece.castShadow = isShadowed))
  })
}

/**
 * Plant `count` trees on a hexagon, each at its own place, of its own kind, age, girth, bearing and tint.
 * A count of 2.3 plants two trees, and a third on three hexagons out of ten. `heart` says how deep in a massif the
 * hexagon is, from 0 to 1; `isWild`, whether it is out in the forest, where the giants are.
 */
function plant(trees: Crowd, hex: Hex, at: THREE.Vector3, count: number, heart: number, isWild: boolean, isKept = (_spot: THREE.Vector3) => true) {
  const between = ([low, high]: number[], share: number) => low + (high - low) * share
  const whole = Math.floor(count) + (noise(hex, 5) < count % 1 ? 1 : 0)
  for (let tree = 0; tree < whole; tree++) {
    const salt = 10 * (tree + 1)
    const [bearing, reach] = [noise(hex, salt) * Math.PI * 2, TREE_REACH * Math.sqrt(noise(hex, salt + 1))]
    const spot = new THREE.Vector3(at.x + Math.cos(bearing) * reach, at.y, at.z + Math.sin(bearing) * reach)
    if (!isKept(spot)) continue
    const isLeafy = noise(hex, salt + 2) < LEAFY
    // No two trees are quite the same colour, nor as bright.
    const tints = isLeafy ? LEAF_TINTS : FIR_TINTS
    const tint = tints[Math.floor(noise(hex, salt + 5) * tints.length)].clone().multiplyScalar(0.9 + 0.16 * noise(hex, salt + 6))
    // A sapling, a grown tree or a giant; taller low in the valley, smaller up the slopes.
    const [age, grown] = [noise(hex, salt + 7), noise(hex, salt + 4)]
    const span = age < between(SAPLINGS, heart) ? SAPLING : isWild && age > 1 - between(GIANTS, heart) ? GIANT : GROWN
    const height = between(span, grown) * (1 - 0.06 * Math.max(0, at.y))
    // Neither a twig nor a ball: a tree keeps its shape, the tall ones a little more slender for their height.
    const girth = height ** (1 - SLENDER) * between(GIRTH, noise(hex, salt + 8))
    trees.add(isLeafy ? 'tree_single_B' : 'tree_single_A', spot, noise(hex, salt + 3) * 6, new THREE.Vector3(girth, height, girth), tint)
  }
}
