import * as THREE from 'three'
import { Crowd, kitMaterial, roadFor, toWorld } from '../art/kit'
import { hexOf, isWild, noise, roadExits, type Hex, type Land } from '../model/layout'
import type { World } from './world'

/** Share of the wild hexagons that carry a hill, then a wood, then a rock; the rest is bare grass. */
const [HILLS, WOODS, ROCKS] = [0.12, 0.72, 0.82]
/** Mountains close the map to the north: on its first rows, this share of the wild hexagons. */
const [MOUNTAIN_ROWS, MOUNTAINS] = [2, 0.6]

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
      float gust = sin(uTime * 2.0 + instanceMatrix[3].x + instanceMatrix[3].z);
      transformed.x += gust * (0.01 + 0.05 * uWind) * max(position.y, 0.0);`,
    )
  }
  return material
}

/** The rectangle of the 3D world a map covers. */
export function boundsOf(land: Land): THREE.Box3 {
  return new THREE.Box3().setFromPoints([...land.tiles.keys()].map((key) => toWorld(hexOf(key))))
}

/** Lay the hexagons of a map, and grow woods, hills, rocks and mountains on its wild ones. */
export function layLand(world: World, land: Land) {
  const [ground, things, trees] = [new Crowd(false), new Crowd(true), new Crowd(true, swaying())]
  const north = Math.min(...[...land.tiles.keys()].map((key) => hexOf(key).r))

  for (const [key, kind] of land.tiles) {
    const hex = hexOf(key)
    const at = toWorld(hex)
    if (kind === 'road') {
      const { name, turn } = roadFor(roadExits(land, hex))
      ground.add(name, at, turn)
    } else if (kind === 'plaza') {
      // Beaten earth all over: a hub of roads would draw a star.
      ground.add('hex_grass', at)
      ground.add('building_dirt', at)
    } else if (kind === 'river') {
      ground.add('hex_river_A', at)
    } else if (kind === 'bridge') {
      // The road crosses the river from north-east to south-west, as the lanes of the layouts do.
      ground.add('hex_river_crossing_B', at)
      things.add('building_bridge_A', at, -1)
    } else {
      ground.add('hex_grass', at)
      if (kind === 'field') things.add('building_grain', at)
      if (isWild(land, hex)) growOn(hex, hex.r < north + MOUNTAIN_ROWS, things, trees)
    }
  }
  world.add(ground.build())
  world.add(things.build())
  world.add(trees.build())
}

/** One number decides what grows on a wild hexagon, another which of its models and which way it faces. */
function growOn(hex: Hex, isFarNorth: boolean, things: Crowd, trees: Crowd) {
  const [what, which] = [noise(hex), noise({ q: hex.r, r: hex.q })]
  const [at, turn, letter] = [toWorld(hex), Math.floor(which * 6), 'ABC'[Math.floor(which * 3)]]
  if (isFarNorth && what < MOUNTAINS) things.add(`mountain_${letter}_grass_trees`, at, turn)
  else if (what < HILLS) things.add(`hills_${letter}_trees`, at, turn)
  else if (what < WOODS) trees.add(`trees_${which < 0.5 ? 'A' : 'B'}_${what < 0.45 ? 'large' : 'medium'}`, at, turn)
  else if (what < ROCKS) things.add(`rock_single_${'ABCDE'[Math.floor(which * 5)]}`, at, turn, 1.5)
}
