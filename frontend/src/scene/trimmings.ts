import * as THREE from 'three'
import { BRUSHED_BRASS } from '../art/figures'
import { sway } from './ground'
import { windAt } from './sky'
import type { World } from './world'

// What dresses the snow globe and moves by itself: the campfire, the smoke of the chimneys, the flags.

const solid = (color: number) => new THREE.MeshStandardMaterial({ color })

/** Of a department's colour, cloth and enamel keep this much of its strength, and are never lighter or darker than this. */
const DYE = { keeps: 0.7, dark: 0.3, light: 0.5 }
/**
 * A department's colour as cloth dyed in it, or enamel fired in it: its own hue, told from the others, but soft and
 * deep. Only what lives is bright.
 */
export function dyed(color: THREE.ColorRepresentation): THREE.Color {
  const { h, s, l } = new THREE.Color(color).getHSL({ h: 0, s: 0, l: 0 })
  return new THREE.Color().setHSL(h, s * DYE.keeps, THREE.MathUtils.clamp(l, DYE.dark, DYE.light))
}

// The few plain shapes they are made of. Each is made once and shared.
const SHAPES = {
  flame: new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 7), new THREE.MeshBasicMaterial({ color: 0xffa62b })),
  stone: new THREE.IcosahedronGeometry(0.06, 0),
  // A log lying along x: leant, one end is on the ground, the other over the middle of the fire.
  log: new THREE.CylinderGeometry(0.024, 0.024, 0.24, 6).rotateZ(Math.PI / 2),
  pole: new THREE.CylinderGeometry(0.015, 0.015, 0.9).translate(0, 0.45, 0),
  // Cut in strips along its length, so that it can wave.
  cloth: new THREE.BoxGeometry(0.34, 0.2, 0.02, 6, 1, 1).translate(0.18, 0.78, 0),
  puff: new THREE.IcosahedronGeometry(0.16, 0),
}
/**
 * A puff of smoke fades as it rises: the nth puffs of all chimneys are the same age, and share their material. The
 * lens does not take it for a thing to focus on, nor to blur what is seen through it by.
 */
const PUFFS = Array.from({ length: 4 }, () => new THREE.MeshBasicMaterial({ color: 0xfff4e6, transparent: true, depthWrite: false }))
/** Over snow, white smoke would not show: it turns grey, as wood smoke in winter. */
export const greySmoke = (isSnowy: boolean) => PUFFS.forEach((puff) => puff.color.set(isSnowy ? 0x8a8794 : 0xfff4e6))

/** A campfire: its flame, a little off the middle of its ground. */
export function flame(at: THREE.Vector3): THREE.Object3D {
  const fire = SHAPES.flame.clone()
  fire.position.set(at.x - 0.3, 0.15, at.z + 0.45)
  return fire
}

/** The hearth under that flame: a ring of stones, and three logs leaning together. */
export function hearth(): THREE.Object3D {
  const [stone, log] = [0xa89a84, 0x5a3d26].map((color) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 1 }))
  const hearth = new THREE.Group()
  for (let nth = 0; nth < 8; nth++) {
    const around = (nth / 8) * Math.PI * 2
    // No two stones quite alike.
    const each = new THREE.Mesh(SHAPES.stone, stone)
    each.position.set(Math.cos(around) * 0.19, 0.02, Math.sin(around) * 0.19)
    each.rotation.y = nth * 1.7
    each.scale.set(1 + 0.3 * Math.sin(nth * 2.3), 0.8, 1)
    hearth.add(each)
  }
  for (let nth = 0; nth < 3; nth++) {
    const leaning = new THREE.Mesh(SHAPES.log, log)
    leaning.position.set(-0.1, 0.08, 0)
    leaning.rotation.z = 0.54
    hearth.add(new THREE.Group().add(leaning).rotateY((nth / 3) * Math.PI * 2 + 0.4))
  }
  hearth.traverse((part) => (part.castShadow = part.receiveShadow = true))
  return hearth
}

/** Smoke rises from a busy building and leans with the wind: the busier, the thicker. */
export class Chimneys {
  /** Where each chimney is, how thick its smoke, and its place among the copies. */
  private readonly smoke = new Map<string, { top: THREE.Vector3; thickness: number }>()
  /** The nth puffs of all chimneys, drawn together: they are the same age and share their material. */
  private readonly puffs: THREE.InstancedMesh[]

  /** At most `most` chimneys smoke. */
  constructor(world: World, most: number) {
    this.puffs = PUFFS.map((material) => {
      const copies = world.add(new THREE.InstancedMesh(SHAPES.puff, material, Math.max(1, most)))
      copies.count = 0
      copies.frustumCulled = false
      return copies
    })
    const [place, turn, size] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()]
    const matrix = new THREE.Matrix4()
    world.onFrame((seconds) => {
      const wind = windAt(seconds)
      this.puffs.forEach((copies, index) => {
        // Each puff rises for eight seconds, one after the other; a thin smoke shows only the first ones.
        const age = (seconds / 8 + index / this.puffs.length) % 1
        turn.setFromAxisAngle(UP, age * 2 + index)
        let nth = 0
        for (const { top, thickness } of this.smoke.values()) {
          const isShown = index < Math.ceil(thickness * this.puffs.length)
          size.setScalar(isShown ? 0.5 + age * 1.9 : 0)
          place.set(top.x + age * (0.3 + wind), top.y + age * 1.3, top.z)
          copies.setMatrixAt(nth++, matrix.compose(place, turn, size))
        }
        copies.count = nth
        copies.instanceMatrix.needsUpdate = true
        // It thins fast once it has left the chimney.
        ;(copies.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - age) ** 2
      })
    })
  }

  /** The chimney named `key` is at `top`; `thickness` goes from 0 (no smoke) to 1 (four puffs at a time). */
  set(key: string, top: THREE.Vector3, thickness: number) {
    // A building that never smoked gets no chimney; there is room for so many only.
    if (!this.smoke.has(key) && (!thickness || this.smoke.size >= this.puffs[0].instanceMatrix.count)) return
    const smoke = this.smoke.get(key) ?? { top: top.clone(), thickness: 0 }
    smoke.top.copy(top)
    smoke.thickness = thickness
    this.smoke.set(key, smoke)
  }
}

const UP = new THREE.Vector3(0, 1, 0)

/** The cloth of the flags: a wave runs along it, wider towards its free end and in a gust. Each flag flies in its own time. */
function waving(): THREE.Material {
  const material = solid(0xffffff)
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sway)
    shader.vertexShader = `uniform float uTime;\nuniform float uWind;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      transformed.z += sin(uTime * 2.4 - position.x * 14.0 + instanceMatrix[3].x) * 0.2 * position.x * (0.4 + uWind);`,
    )
  }
  return material
}

/** Flags on their poles, each of cloth dyed in the colour of a department: all drawn together. */
export function flags(all: { at: THREE.Vector3; color: string }[]): THREE.Group {
  const poles = new THREE.InstancedMesh(SHAPES.pole, solid(0x6b4a2f), all.length)
  const cloths = new THREE.InstancedMesh(SHAPES.cloth, waving(), all.length)
  all.forEach(({ at, color }, index) => {
    const place = new THREE.Matrix4().setPosition(at)
    poles.setMatrixAt(index, place)
    cloths.setMatrixAt(index, place)
    cloths.setColorAt(index, dyed(color))
  })
  // The shadow of a waving cloth would stand still: only the pole casts one.
  poles.castShadow = true
  return new THREE.Group().add(poles, cloths)
}

/** The warm glow of a lit window: a soft round light, brighter in the middle, made once. */
const GLOW = (() => {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const pen = canvas.getContext('2d')!
  const fade = pen.createRadialGradient(32, 32, 0, 32, 32, 32)
  fade.addColorStop(0, 'rgba(255, 218, 150, 0.7)')
  fade.addColorStop(0.3, 'rgba(255, 196, 120, 0.3)')
  fade.addColorStop(1, 'rgba(255, 180, 90, 0)')
  pen.fillStyle = fade
  pen.fillRect(0, 0, 64, 64)
  return new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), blending: THREE.AdditiveBlending, depthWrite: false })
})()

/** A workshop where someone works now glows warm at its door, as a lit window; it goes dark when nobody does. */
export class Windows {
  private readonly lit = new Map<string, THREE.Sprite>()

  constructor(private readonly world: World) {
    // A lit window breathes a little, as a lamp does.
    world.onFrame((seconds) => this.lit.forEach((glow, key) => glow.scale.setScalar(0.9 + 0.04 * Math.sin(seconds * 1.3 + key.length))))
  }

  /** The workshop named `key` has its door at `at`; `isLit` tells whether someone works there now. */
  set(key: string, at: THREE.Vector3, isLit: boolean) {
    const glow = this.lit.get(key)
    if (isLit === !!glow) return
    if (glow) {
      this.world.remove(glow)
      this.lit.delete(key)
      return
    }
    const window = this.world.add(new THREE.Sprite(GLOW))
    window.position.copy(at)
    this.lit.set(key, window)
  }
}

// The Christmas tree of the plaza, made once: three tiers of fir, a golden star, and candle bulbs of warm white and gold that twinkle in turn.
const FIR = solid(0x2f6b3a)
const TRUNK = solid(0x6b4a2f)
const STAR_GOLD = new THREE.MeshStandardMaterial({ color: 0xf3d594, emissive: 0xd9a84e, emissiveIntensity: 0.6, flatShading: true })
const TIERS = [0.55, 0.42, 0.28].map((radius, nth) => new THREE.ConeGeometry(radius, 0.6, 7).translate(0, 0.45 + nth * 0.35, 0))
const STEM = new THREE.CylinderGeometry(0.07, 0.08, 0.25, 6).translate(0, 0.12, 0)
const TOP = new THREE.OctahedronGeometry(0.11)
const BULB = new THREE.SphereGeometry(0.04, 6, 4)
const BULBS = [0xffe9c2, 0xffd08a, 0xfff3dc, 0xf3c676].map((color) => new THREE.MeshBasicMaterial({ color }))

/** In December, a lit Christmas tree stands on the plaza at `at`. */
export function christmasTree(world: World, at: THREE.Vector3) {
  const tree = world.add(new THREE.Group())
  tree.position.copy(at)
  tree.add(new THREE.Mesh(STEM, TRUNK), ...TIERS.map((tier) => new THREE.Mesh(tier, FIR)))
  const star = new THREE.Mesh(TOP, STAR_GOLD)
  star.position.y = 1.5
  tree.add(star)
  // The bulbs wind up the tree; each lights up and dims in its turn.
  const bulbs = Array.from({ length: 18 }, (_, nth) => {
    const height = 0.3 + (nth / 18) * 1.0
    const radius = 0.5 * (1 - (height - 0.2) / 1.2) + 0.04
    const bulb = new THREE.Mesh(BULB, BULBS[nth % BULBS.length])
    bulb.position.set(Math.cos(nth * 2.4) * radius, height, Math.sin(nth * 2.4) * radius)
    tree.add(bulb)
    return bulb
  })
  world.onFrame((seconds) => {
    star.rotation.y = seconds * 0.2
    // Each bulb rests a moment in turn, slowly: a garland that breathes, not one that blinks.
    bulbs.forEach((bulb, nth) => (bulb.visible = Math.sin(seconds * 0.5 + nth * 1.7) > -0.7))
  })
}

/**
 * The eaves of a building as it stands: on each of its long sides, the line where its roof overhangs, a little out
 * from it, from one end to the other. Read from the points of its model, once.
 */
export function eavesOf(building: THREE.Object3D, out = 0.04): [THREE.Vector3, THREE.Vector3][] {
  // Its parents too: it may stand in a group set in place just before.
  building.updateWorldMatrix(true, true)
  const toBuilding = building.matrixWorld.clone().invert()
  const points: THREE.Vector3[] = []
  building.traverse((part) => {
    const position = (part as THREE.Mesh).isMesh ? (part as THREE.Mesh).geometry.getAttribute('position') : undefined
    if (!position) return
    const toLocal = toBuilding.clone().multiply(part.matrixWorld)
    for (let nth = 0; nth < position.count; nth += 3) points.push(new THREE.Vector3().fromBufferAttribute(position, nth).applyMatrix4(toLocal))
  })
  const box = new THREE.Box3().setFromPoints(points)
  const [wide, deep] = [box.max.x - box.min.x, box.max.z - box.min.z]
  // The roof runs along the longer side; its eaves are the points furthest out across it, the highest of them.
  const across = wide <= deep ? 'x' : 'z'
  const along = across === 'x' ? 'z' : 'x'
  const reach = (box.max[across] - box.min[across]) * 0.03
  return ([box.min[across], box.max[across]] as const).map((edge): [THREE.Vector3, THREE.Vector3] => {
    const side = points.filter((point) => Math.abs(point[across] - edge) < reach)
    const height = Math.max(...side.map((point) => point.y))
    const end = (at: number) => new THREE.Vector3().setComponent(across === 'x' ? 0 : 2, edge + Math.sign(edge) * out).setComponent(along === 'x' ? 0 : 2, at * 0.92).setY(height - 0.03).applyMatrix4(building.matrixWorld)
    return [end(box.min[along]), end(box.max[along])]
  })
}

/**
 * Bunting: small cloth pennants on a cord, this far apart, hung this far under the garland of lights of the same posts
 * and sagging more; dyed in the departments' colours, in turn, and stirring a little in the wind.
 */
const BUNTING = { apart: 0.26, under: 0.3, sag: 0.45 }
const PENNANT = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.1, 0, 0), new THREE.Vector3(0.1, 0, 0), new THREE.Vector3(0, -0.24, 0)])
PENNANT.computeVertexNormals()
export function hangBunting(world: World, spans: [THREE.Vector3, THREE.Vector3][], colors: THREE.ColorRepresentation[]) {
  if (!spans.length || !colors.length) return
  const hung = ([from, to]: THREE.Vector3[], share: number) => from.clone().lerp(to, share).setY(THREE.MathUtils.lerp(from.y, to.y, share) + GARLAND.post - BUNTING.under - BUNTING.sag * 4 * share * (1 - share))
  const wire = spans.flatMap((span) => Array.from({ length: 16 }, (_, nth) => [hung(span, nth / 16), hung(span, (nth + 1) / 16)]).flat())
  world.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wire), GARLAND_WIRE))
  const hangs = spans.flatMap((span) => {
    const count = Math.round(span[0].distanceTo(span[1]) / BUNTING.apart)
    const along = span[1].clone().sub(span[0]).setY(0)
    return Array.from({ length: count - 1 }, (_, nth) => ({ at: hung(span, (nth + 1) / count), turn: Math.atan2(-along.z, along.x) }))
  })
  const cloth = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.85 })
  const pennants = world.add(new THREE.InstancedMesh(PENNANT, cloth, hangs.length))
  hangs.forEach((_, nth) => pennants.setColorAt(nth, dyed(colors[nth % colors.length]).offsetHSL(0, 0.05, 0.12)))
  pennants.castShadow = true
  const [place, turn] = [new THREE.Matrix4(), new THREE.Quaternion()]
  world.onFrame((seconds) => {
    hangs.forEach(({ at, turn: heading }, nth) => {
      // Each pennant stirs on its cord, a little, as the wind comes.
      turn.setFromEuler(new THREE.Euler(0.25 * windAt(seconds) * Math.sin(seconds * 1.3 + nth * 0.9), heading, 0, 'YXZ'))
      pennants.setMatrixAt(nth, place.compose(at, turn, new THREE.Vector3(1, 1, 1)))
    })
    pennants.instanceMatrix.needsUpdate = true
  })
}

/** A fir garland: small dark sprigs along a swag, a warm bulb among them now and then. */
const [SPRIG, SPRIG_GREEN] = [new THREE.IcosahedronGeometry(0.06, 0), new THREE.MeshStandardMaterial({ color: 0x2c4630, roughness: 0.9, flatShading: true })]
export function hangFirGarland(world: World, from: THREE.Vector3, to: THREE.Vector3, sag = 0.25) {
  const count = Math.max(6, Math.round(from.distanceTo(to) / 0.07))
  const at = (share: number) => from.clone().lerp(to, share).setY(THREE.MathUtils.lerp(from.y, to.y, share) - sag * 4 * share * (1 - share))
  const sprigs = world.add(new THREE.InstancedMesh(SPRIG, SPRIG_GREEN, count + 1))
  for (let nth = 0; nth <= count; nth++) {
    const turn = new THREE.Euler(nth * 1.3, nth * 2.1, nth * 0.7)
    sprigs.setMatrixAt(nth, new THREE.Matrix4().compose(at(nth / count), new THREE.Quaternion().setFromEuler(turn), new THREE.Vector3(1, 1, 1).multiplyScalar(0.8 + 0.4 * ((nth * 7) % 5) / 5)))
  }
  sprigs.castShadow = true
  // Its bulbs: the garland of lights hung along the same swag, a touch in front.
  stringGarlands(world, [[from, to]], { withPosts: false, sag })
}

/**
 * A garland of lights: slim brass posts this tall, a dark wire that hangs this much between two of them, a small bulb
 * every so far along it. Warm white and pale gold only.
 */
export const GARLAND = { post: 1.45, sag: 0.3, apart: 0.2 }
const [GARLAND_POST, GARLAND_CAP] = [new THREE.CylinderGeometry(0.025, 0.035, GARLAND.post, 8).translate(0, GARLAND.post / 2, 0), new THREE.SphereGeometry(0.05, 10, 8).translate(0, GARLAND.post, 0)]
const GARLAND_WIRE = new THREE.LineBasicMaterial({ color: 0x3a2a1c })
const GARLAND_BULB = new THREE.SphereGeometry(0.032, 8, 6)
/** A bulb by day, barely seen, and by night, lit; it breathes by this much, very slowly: it never blinks. */
const [BULB_BY_DAY, BULB_BY_NIGHT, BULB_BREATH] = [new THREE.Color(0xd9c9a4), new THREE.Color(0xffe6b8), 0.08]

/**
 * String garlands of lights between posts, each span from one foot to the other: all drawn together. Without posts,
 * the spans are hung as they are, as under the eaves of a roof, sagging `sag` in their middle.
 */
export function stringGarlands(world: World, spans: [THREE.Vector3, THREE.Vector3][], { withPosts = true, sag = GARLAND.sag } = {}) {
  if (!spans.length) return
  const feet = new Map(spans.flat().map((foot) => [foot.toArray().join(), foot]))
  for (const shape of withPosts ? [GARLAND_POST, GARLAND_CAP] : []) {
    const posts = world.add(new THREE.InstancedMesh(shape, BRUSHED_BRASS, feet.size))
    ;[...feet.values()].forEach((foot, nth) => posts.setMatrixAt(nth, new THREE.Matrix4().setPosition(foot)))
    posts.castShadow = true
  }
  // Where the wire hangs, `share` of the way along a span: lowest in the middle.
  const hung = ([from, to]: THREE.Vector3[], share: number) => from.clone().lerp(to, share).setY(THREE.MathUtils.lerp(from.y, to.y, share) + (withPosts ? GARLAND.post : 0) - sag * 4 * share * (1 - share))
  const wire = spans.flatMap((span) => Array.from({ length: 16 }, (_, nth) => [hung(span, nth / 16), hung(span, (nth + 1) / 16)]).flat())
  world.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wire), GARLAND_WIRE))
  const hangs = spans.flatMap((span) => {
    const count = Math.round(span[0].distanceTo(span[1]) / GARLAND.apart)
    return Array.from({ length: count - 1 }, (_, nth) => hung(span, (nth + 1) / count).setY(hung(span, (nth + 1) / count).y - 0.035))
  })
  // Lit as it is: neither shaded nor toned down, so that it glows by night.
  const light = new THREE.MeshBasicMaterial({ toneMapped: false })
  const bulbs = world.add(new THREE.InstancedMesh(GARLAND_BULB, light, hangs.length))
  hangs.forEach((at, nth) => {
    bulbs.setMatrixAt(nth, new THREE.Matrix4().setPosition(at))
    // One bulb in three is pale gold.
    bulbs.setColorAt(nth, new THREE.Color(nth % 3 ? 0xffffff : 0xffe2a0))
  })
  world.onFrame((seconds) => void light.color.lerpColors(BULB_BY_DAY, BULB_BY_NIGHT, world.darkness).multiplyScalar(1 - BULB_BREATH + BULB_BREATH * Math.sin(seconds * 0.4)))
}
