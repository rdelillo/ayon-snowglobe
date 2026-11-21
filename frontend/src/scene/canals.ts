import * as THREE from 'three'
import { WATER, toWorld } from '../art/kit'
import { DIRECTIONS, keyOf, type Hex, type Land, type Place } from '../model/layout'
import type { World } from './world'

/** A canal's water is this wide, between its walls. */
const FLOW = 0.24
/** A canal runs this far to one side of its street: the middle of the street stays a road. */
const ASIDE = 0.55
/** A footbridge over a canal, where a street or a door crosses it: planks between two rails. */
const BRIDGE_WOOD = new THREE.MeshStandardMaterial({ color: 0x8a5a33, flatShading: true })
const [DECK, RAIL] = [new THREE.BoxGeometry(0.42, 0.05, 0.86), new THREE.BoxGeometry(0.04, 0.08, 0.86)]
/** A raft glides this far in a second: slower than a box hops, it is a boat. */
const GLIDE = 0.45
/** The banks are low walls of hand-cut stones, each a little different in size and grey, along both sides of the water. */
const STONE = new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true })
const BLOCK = new THREE.BoxGeometry(1, 1, 1)
/** A stone is this long along the canal, this wide, and about this high: low enough to pass under the footbridges. */
const [STONE_LENGTH, STONE_WIDTH, STONE_HEIGHT] = [0.11, 0.07, 0.065]
/**
 * The water: deep in the middle, lighter by the walls, with ripples running downstream and glints of light.
 * At night it darkens, keeping a warm glimmer of the lamps.
 */
const flow = { uTime: { value: 0 }, uNight: { value: 0 }, uWater: { value: new THREE.Color(WATER) } }
const FLOWING = new THREE.ShaderMaterial({
  uniforms: flow,
  vertexShader: `varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `varying vec2 vUv;
    uniform float uTime; uniform float uNight; uniform vec3 uWater;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main() {
      float across = abs(vUv.x - 0.5) * 2.0;
      float along = vUv.y * 4.0 - uTime * 0.6;
      float ripple = sin(along * 6.0 + sin(vUv.x * 9.0 + uTime) * 1.5) * 0.5 + 0.5;
      vec3 colour = mix(uWater * vec3(0.35, 0.75, 0.8), uWater * 1.25, across * across * 0.8 + ripple * 0.18);
      vec2 cell = floor(vec2(vUv.x * 5.0, along * 4.0));
      colour += vec3(1.0, 0.95, 0.8) * step(0.97, hash(cell)) * (0.5 + 0.5 * sin(uTime * 6.0 + hash(cell + 3.0) * 6.28)) * 0.5;
      colour = mix(colour, colour * vec3(0.18, 0.22, 0.45) + vec3(0.10, 0.06, 0.0) * ripple, uNight);
      gl_FragColor = vec4(colour, 1.0);
      #include <colorspace_fragment>
    }`,
})
const RAFT = new THREE.MeshStandardMaterial({ color: 0x8a5a33, flatShading: true })
const PLANKS = new THREE.BoxGeometry(0.42, 0.06, 0.3)

/** Along a canal's street, at each of its hexagons, the side the canal runs on, on the ground. */
function sidesOf(canal: Hex[]): THREE.Vector3[] {
  const points = canal.map((hex) => toWorld(hex))
  return points.map((_, nth) => {
    const along = points[Math.min(nth + 1, points.length - 1)].clone().sub(points[Math.max(nth - 1, 0)])
    return new THREE.Vector3(-along.z, 0, along.x).normalize()
  })
}

/**
 * The line a canal follows: from halfway along its first stretch, clear of the plaza, to the end of its street,
 * to the side of the street: carts keep its middle. Only up to its `last` hexagon if given.
 */
export function courseOf(canal: Hex[], last = canal.length - 1): THREE.CatmullRomCurve3 {
  const sides = sidesOf(canal)
  const points = canal.map((hex, nth) => toWorld(hex).addScaledVector(sides[nth], ASIDE))
  points[0] = points[0].clone().lerp(points[1], 0.5)
  return new THREE.CatmullRomCurve3(points.slice(0, last + 1), false, 'centripetal')
}

/**
 * Footbridges over a canal, wherever its water cuts a way: a street that leaves its street on the canal's side,
 * or the door of a place that opens on that side. Each lies along the way it carries, where that way meets the water.
 */
function bridgesOf(canal: Hex[], land: Land, places: Place[]): THREE.Object3D[] {
  const sides = sidesOf(canal)
  const bridges: THREE.Object3D[] = []
  canal.forEach((hex, nth) => {
    // The first hexagon is on the plaza: the canal starts beyond it.
    if (nth === 0) return
    const centre = toWorld(hex)
    const alongCanal = new Set([canal[nth - 1], canal[nth + 1]].filter(Boolean).map((each) => keyOf(each!)))
    const streets = (land.roads.get(keyOf(hex)) ?? []).map((direction) => ({ q: hex.q + DIRECTIONS[direction].q, r: hex.r + DIRECTIONS[direction].r }))
    const doors = places.filter(({ gate }) => keyOf(gate) === keyOf(hex)).map(({ spot }) => spot)
    // At its last hexagon, the water stops at the middle: a way going on ahead never meets it.
    const ahead = nth === canal.length - 1 ? centre.clone().sub(toWorld(canal[nth - 1])).normalize() : undefined
    for (const way of [...streets, ...doors]) {
      if (alongCanal.has(keyOf(way))) continue
      const heading = toWorld(way).sub(centre).normalize()
      if (ahead && heading.dot(ahead) > 0.1) continue
      const towardsCanal = heading.dot(sides[nth])
      // A way leaving on the other side never meets the water.
      if (towardsCanal < 0.25) continue
      const bridge = new THREE.Group()
      bridge.add(new THREE.Mesh(DECK, BRIDGE_WOOD).translateY(0.08))
      for (const side of [-0.2, 0.2]) bridge.add(new THREE.Mesh(RAIL, BRIDGE_WOOD).translateX(side).translateY(0.14))
      bridge.position.copy(centre).addScaledVector(heading, Math.min(0.95, ASIDE / towardsCanal))
      bridge.rotation.y = Math.atan2(heading.x, heading.z)
      bridge.traverse((part) => (part.castShadow = true))
      bridges.push(bridge)
    }
  })
  return bridges
}

/** A flat strip of a given width along a line, at a given height. */
function strip(line: THREE.Curve<THREE.Vector3>, width: number, height: number): THREE.BufferGeometry {
  const steps = Math.max(8, Math.ceil(line.getLength() * 6))
  const [corners, faces, lengths] = [[] as number[], [] as number[], [] as number[]]
  for (let nth = 0; nth <= steps; nth++) {
    const [at, along] = [line.getPointAt(nth / steps), line.getTangentAt(nth / steps)]
    const side = new THREE.Vector3(-along.z, 0, along.x).normalize().multiplyScalar(width / 2)
    corners.push(at.x + side.x, height, at.z + side.z, at.x - side.x, height, at.z - side.z)
    // Across the strip from 0 to 1, and along it in units of length.
    const walked = (nth / steps) * line.getLength()
    lengths.push(0, walked, 1, walked)
    if (nth) faces.push(2 * nth - 2, 2 * nth, 2 * nth - 1, 2 * nth - 1, 2 * nth, 2 * nth + 1)
  }
  const shape = new THREE.BufferGeometry()
  shape.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3))
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(lengths, 2))
  shape.setIndex(faces)
  shape.computeVertexNormals()
  return shape
}

/** The two walls of a canal: a row of stones on each side of its water, each its own size and grey, all drawn together. */
function wallsOf(line: THREE.Curve<THREE.Vector3>): THREE.InstancedMesh {
  const length = line.getLength()
  const count = 2 * Math.ceil(length / STONE_LENGTH)
  const stones = new THREE.InstancedMesh(BLOCK, STONE, count)
  const [placing, turn, grey, up] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Color(), new THREE.Vector3(0, 1, 0)]
  let nth = 0
  for (let walked = STONE_LENGTH / 2; walked < length && nth < count - 1; walked += STONE_LENGTH) {
    const [at, along] = [line.getPointAt(walked / length), line.getTangentAt(walked / length)]
    const side = new THREE.Vector3(-along.z, 0, along.x).normalize()
    turn.setFromAxisAngle(up, Math.atan2(along.x, along.z))
    for (const sign of [-1, 1]) {
      // A stone is told from its neighbours by a number of its own, the same on every visit.
      const own = Math.sin(walked * 91 + sign * 7) * 0.5 + 0.5
      const height = STONE_HEIGHT * (0.85 + 0.3 * own)
      placing.compose(at.clone().addScaledVector(side, sign * (FLOW + STONE_WIDTH) / 2).setY(height / 2), turn, new THREE.Vector3(STONE_WIDTH, height, STONE_LENGTH * 0.94))
      stones.setMatrixAt(nth, placing)
      stones.setColorAt(nth++, grey.setHSL(0.08, 0.12, 0.42 + own * 0.16))
    }
  }
  stones.count = nth
  stones.castShadow = stones.receiveShadow = true
  return stones
}

/** The canals of a village: water between stone walls, along their streets, and a footbridge wherever a way crosses one. */
export function digCanals(world: World, canals: Hex[][], land: Land, places: Place[]) {
  for (const canal of canals) {
    const line = courseOf(canal)
    const water = new THREE.Mesh(strip(line, FLOW, 0.045), FLOWING)
    world.add(new THREE.Group().add(wallsOf(line), water, ...bridgesOf(canal, land, places)))
  }
  // The water runs, and darkens with the night.
  world.onFrame((seconds) => {
    flow.uTime.value = seconds
    flow.uNight.value = world.darkness
  })
}

/**
 * A load floats down a canal on a raft, from the hexagon `from` of the canal to the plaza, bobbing as it goes,
 * then `onArrival` is called where the canal meets the plaza.
 */
export function floatDown(world: World, canal: Hex[], from: number, load: THREE.Object3D, inHaste: boolean, onArrival: () => void) {
  const line = new THREE.CatmullRomCurve3(courseOf(canal, Math.max(1, from)).points.reverse(), false, 'centripetal')
  load.position.y = 0.06
  const raft = world.add(new THREE.Group().add(new THREE.Mesh(PLANKS, RAFT), load))
  const [length, speed] = [Math.max(0.01, line.getLength()), inHaste ? GLIDE * 2 : GLIDE]
  const heading = new THREE.Vector3()
  let done = 0
  const stop = world.onFrame((seconds, delta) => {
    done = Math.min(length, done + speed * delta)
    line.getPointAt(done / length, raft.position)
    line.getTangentAt(done / length, heading)
    raft.position.y = 0.05 + Math.sin(seconds * 3) * 0.015
    raft.rotation.set(0, Math.atan2(heading.x, heading.z), Math.sin(seconds * 2.2) * 0.05)
    if (done < length) return
    stop()
    world.remove(raft)
    onArrival()
  })
}
