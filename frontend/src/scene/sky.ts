import * as THREE from 'three'
import { copyOf } from '../art/kit'
import type { Land } from '../model/layout'
import { boundsOf, sway } from './ground'
import type { World } from './world'

/** Clouds fly at this height; there is one for this much ground, within these numbers. */
const [CLOUD_HEIGHT, GROUND_PER_CLOUD, FEWEST_CLOUDS, MOST_CLOUDS] = [7, 450, 2, 10]
/** Clouds are kept small: they are there for their shadows, not to hide the map. */
const CLOUD_SIZE = 0.7
const FIREFLIES = 60

/** The wind blows eastwards, in gusts: from 0 (still air) to 1. */
export function windAt(seconds: number): number {
  return 0.5 + 0.5 * Math.sin(seconds / 3.1) * Math.sin(seconds / 1.7 + 1)
}

/** A soft round glow, drawn once and shared by every lamp. */
let glowTexture: THREE.Texture | undefined
function glow(): THREE.Texture {
  if (glowTexture) return glowTexture
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')!
  const fade = context.createRadialGradient(32, 32, 0, 32, 32, 32)
  fade.addColorStop(0, 'rgba(255, 200, 97, 0.9)')
  fade.addColorStop(1, 'rgba(255, 200, 97, 0)')
  context.fillStyle = fade
  context.fillRect(0, 0, 64, 64)
  glowTexture = new THREE.CanvasTexture(canvas)
  glowTexture.colorSpace = THREE.SRGBColorSpace
  return glowTexture
}

// Made once and shared by every view.
const lampMaterial = new THREE.SpriteMaterial({ blending: THREE.AdditiveBlending, depthWrite: false })
const fireflyMaterial = new THREE.PointsMaterial({ color: 0xf7ff9a, size: 0.12, blending: THREE.AdditiveBlending, depthWrite: false })

/**
 * The sky over a map: the wind sways the trees and pushes clouds, whose shadows cross the ground;
 * at night a lamp glows at each of the `lamps` and fireflies come out.
 */
export function addSky(world: World, land: Land, lamps: THREE.Vector3[]) {
  const { min, max } = boundsOf(land)
  const [wide, deep] = [max.x - min.x, max.z - min.z]

  const count = THREE.MathUtils.clamp(Math.round((wide * deep) / GROUND_PER_CLOUD), FEWEST_CLOUDS, MOST_CLOUDS)
  const clouds = Array.from({ length: count }, (_, index) => {
    const cloud = world.add(copyOf(index % 2 ? 'cloud_small' : 'cloud_big'))
    // Spread over the map by two numbers that never fall in step.
    cloud.position.set(min.x + ((index * 0.618) % 1) * wide, CLOUD_HEIGHT + (index % 3), min.z + ((index * 0.381) % 1) * deep)
    cloud.scale.setScalar(CLOUD_SIZE)
    return cloud
  })

  lampMaterial.map = glow()
  for (const lamp of lamps) {
    const sprite = world.add(new THREE.Sprite(lampMaterial))
    sprite.position.copy(lamp)
    sprite.scale.setScalar(2.4)
  }

  const spots = Array.from({ length: FIREFLIES }, (_, index) => {
    return new THREE.Vector3(min.x + ((index * 0.618) % 1) * wide, 0.3 + ((index * 0.27) % 1), min.z + ((index * 0.381) % 1) * deep)
  })
  const fireflies = world.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(spots), fireflyMaterial))

  world.onFrame((seconds, delta) => {
    const wind = windAt(seconds)
    sway.uTime.value = seconds
    sway.uWind.value = wind
    for (const cloud of clouds) {
      cloud.position.x += (0.3 + 0.9 * wind) * delta
      if (cloud.position.x > max.x + 3) cloud.position.x = min.x - 3
    }
    // By day the lamps are not drawn at all.
    lampMaterial.visible = world.darkness > 0
    lampMaterial.opacity = world.darkness
    fireflies.visible = world.darkness === 1
    fireflies.position.y = 0.15 * Math.sin(seconds)
  })
}
