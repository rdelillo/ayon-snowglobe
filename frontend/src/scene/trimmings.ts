import * as THREE from 'three'
import { sway } from './ground'
import { windAt } from './sky'
import type { World } from './world'

// What dresses the village and moves by itself: the campfire, the smoke of the chimneys, the flags.

const solid = (color: number) => new THREE.MeshStandardMaterial({ color })

// The few plain shapes they are made of. Each is made once and shared.
const SHAPES = {
  flame: new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 7), new THREE.MeshBasicMaterial({ color: 0xffa62b })),
  pole: new THREE.CylinderGeometry(0.015, 0.015, 0.9).translate(0, 0.45, 0),
  // Cut in strips along its length, so that it can wave.
  cloth: new THREE.BoxGeometry(0.34, 0.2, 0.02, 6, 1, 1).translate(0.18, 0.78, 0),
  puff: new THREE.IcosahedronGeometry(0.16, 0),
}
/** A puff of smoke fades as it rises: the nth puffs of all chimneys are the same age, and share their material. */
const PUFFS = Array.from({ length: 4 }, () => new THREE.MeshBasicMaterial({ color: 0xfff4e6, transparent: true }))

/** A campfire: its flame, a little off the middle of its ground. */
export function flame(at: THREE.Vector3): THREE.Object3D {
  const fire = SHAPES.flame.clone()
  fire.position.set(at.x - 0.3, 0.15, at.z + 0.45)
  return fire
}

/** Smoke rises from a busy building and leans with the wind: the busier, the thicker. */
export class Chimneys {
  private readonly smoke = new Map<string, { thickness: number }>()

  /** `size` draws the smoke larger, as seen from the sky over the valley. */
  constructor(
    private readonly world: World,
    private readonly size = 1,
  ) {}

  /** The chimney named `key` is at `top`; `thickness` goes from 0 (no smoke) to 1 (four puffs at a time). */
  set(key: string, top: THREE.Vector3, thickness: number) {
    // A building that never smoked gets no chimney.
    if (!thickness && !this.smoke.has(key)) return
    const smoke = this.smoke.get(key) ?? this.build(key, top)
    smoke.thickness = thickness
  }

  private build(key: string, top: THREE.Vector3) {
    const smoke = { thickness: 0 }
    const puffs = PUFFS.map((material) => this.world.add(new THREE.Mesh(SHAPES.puff, material)))
    this.world.onFrame((seconds) => {
      const wind = windAt(seconds)
      puffs.forEach((puff, index) => {
        // Each puff rises for eight seconds, one after the other; a thin smoke shows only the first ones.
        const age = (seconds / 8 + index / puffs.length) % 1
        puff.visible = index < Math.ceil(smoke.thickness * puffs.length)
        puff.position.set(top.x + age * (0.3 + wind) * this.size, top.y + age * 1.3 * this.size, top.z)
        puff.scale.setScalar((0.5 + age * 1.9) * this.size)
        puff.rotation.y = age * 2 + index
        // It thins fast once it has left the chimney.
        puff.material.opacity = 0.8 * (1 - age) ** 2
      })
    })
    this.smoke.set(key, smoke)
    return smoke
  }
}

/** The cloth of the flags: a wave runs along it, wider towards its free end and in a gust. Each flag flies in its own time. */
function waving(): THREE.Material {
  const material = solid(0xffffff)
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sway)
    shader.vertexShader = `uniform float uTime;\nuniform float uWind;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      transformed.z += sin(uTime * 6.0 - position.x * 14.0 + instanceMatrix[3].x) * 0.2 * position.x * (0.4 + uWind);`,
    )
  }
  return material
}

/** Flags on their poles, each in the exact colour of a department: all drawn together. */
export function flags(all: { at: THREE.Vector3; color: string }[]): THREE.Group {
  const poles = new THREE.InstancedMesh(SHAPES.pole, solid(0x6b4a2f), all.length)
  const cloths = new THREE.InstancedMesh(SHAPES.cloth, waving(), all.length)
  all.forEach(({ at, color }, index) => {
    const place = new THREE.Matrix4().setPosition(at)
    poles.setMatrixAt(index, place)
    cloths.setMatrixAt(index, place)
    cloths.setColorAt(index, new THREE.Color(color))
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
  fade.addColorStop(0, 'rgba(255, 214, 120, 1)')
  fade.addColorStop(1, 'rgba(255, 170, 60, 0)')
  pen.fillStyle = fade
  pen.fillRect(0, 0, 64, 64)
  return new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), blending: THREE.AdditiveBlending, depthWrite: false })
})()

/** A workshop where someone works now glows warm at its door, as a lit window; it goes dark when nobody does. */
export class Windows {
  private readonly lit = new Map<string, THREE.Sprite>()

  constructor(private readonly world: World) {
    // A lit window flickers a little, as a lamp does.
    world.onFrame((seconds) => this.lit.forEach((glow, key) => glow.scale.setScalar(0.9 + 0.08 * Math.sin(seconds * 3 + key.length))))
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
