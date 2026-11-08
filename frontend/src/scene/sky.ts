import * as THREE from 'three'
import { copyOf } from '../art/kit'
import { sway } from './ground'
import type { World } from './world'

/** Clouds fly at this height; there is one for this much ground, within these numbers. */
const [CLOUD_HEIGHT, GROUND_PER_CLOUD, FEWEST_CLOUDS, MOST_CLOUDS] = [7, 450, 2, 12]
/** Clouds are kept small: they are there for their shadows, not to hide the map. */
const CLOUD_SIZE = 0.7
/** There is one firefly for this much ground, up to this many. */
const [GROUND_PER_FIREFLY, MOST_FIREFLIES] = [30, 600]

/** The wind blows eastwards, in gusts: from 0 (still air) to 1. */
export function windAt(seconds: number): number {
  return 0.5 + 0.5 * Math.sin(seconds / 3.1) * Math.sin(seconds / 1.7 + 1)
}

/** A soft round glow, drawn once and shared by every lamp. */
function glow(): THREE.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')!
  const fade = context.createRadialGradient(32, 32, 0, 32, 32, 32)
  fade.addColorStop(0, 'rgba(255, 200, 97, 0.9)')
  fade.addColorStop(1, 'rgba(255, 200, 97, 0)')
  context.fillStyle = fade
  context.fillRect(0, 0, 64, 64)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

// Made once and shared by every lamp and firefly.
// A point's size is measured for a wide camera: ours is narrow, and shows it four times smaller. This glow is 2.4 wide.
const lampMaterial = new THREE.PointsMaterial({ map: glow(), size: 9.6, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
const fireflyMaterial = new THREE.PointsMaterial({ color: 0xf7ff9a, size: 0.12, blending: THREE.AdditiveBlending, depthWrite: false })

/** A lamp at each of the points: a warm glow that shows as night falls. All are drawn together. */
export function addLamps(world: World, points: THREE.Vector3[]) {
  world.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(points), lampMaterial))
}

/**
 * The sky over the map: the wind sways the trees and pushes clouds, whose shadows cross the ground;
 * at night the lamps glow and fireflies come out.
 */
export function addSky(world: World, { min, max }: THREE.Box3) {
  const [wide, deep] = [max.x - min.x, max.z - min.z]
  // Spread over the map by two numbers that never fall in step.
  const spread = (index: number, height: number) => new THREE.Vector3(min.x + ((index * 0.618) % 1) * wide, height, min.z + ((index * 0.381) % 1) * deep)

  const count = THREE.MathUtils.clamp(Math.round((wide * deep) / GROUND_PER_CLOUD), FEWEST_CLOUDS, MOST_CLOUDS)
  const clouds = Array.from({ length: count }, (_, index) => {
    const cloud = world.add(copyOf(index % 2 ? 'cloud_small' : 'cloud_big'))
    cloud.position.copy(spread(index, CLOUD_HEIGHT + (index % 3)))
    cloud.scale.setScalar(CLOUD_SIZE)
    return cloud
  })

  const swarm = Math.min(MOST_FIREFLIES, Math.round((wide * deep) / GROUND_PER_FIREFLY))
  const spots = Array.from({ length: swarm }, (_, index) => spread(index, 0.3 + ((index * 0.27) % 1)))
  const fireflies = world.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(spots), fireflyMaterial))

  world.onFrame((seconds, delta) => {
    const wind = windAt(seconds)
    sway.uTime.value = seconds
    sway.uWind.value = wind
    for (const cloud of clouds) {
      cloud.position.x += (0.15 + 0.4 * wind) * delta
      if (cloud.position.x > max.x + 3) cloud.position.x = min.x - 3
    }
    // By day the lamps are not drawn at all.
    lampMaterial.visible = world.darkness > 0
    lampMaterial.opacity = world.darkness
    fireflies.visible = world.darkness === 1
    fireflies.position.y = 0.15 * Math.sin(seconds)
  })
}
