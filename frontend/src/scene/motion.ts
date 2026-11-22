import * as THREE from 'three'
import { courseOf } from './canals'
import { isStill } from './stillness'
import { windAt } from './sky'
import type { Hex } from '../model/layout'
import type { World } from './world'

// Small machines that turn by themselves all over the village: propellers on the roofs, water wheels on the canals.

const BRASS = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0, roughness: 0.45, emissive: 0x3a2200, emissiveIntensity: 0.4 })
const WOOD = new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.85 })

/** A propeller on a mast: three brass blades around a hub, facing +z, which the wind turns. */
function propeller(): { mast: THREE.Object3D; blades: THREE.Object3D } {
  const blades = new THREE.Group()
  blades.add(new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), BRASS))
  for (let nth = 0; nth < 3; nth++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.01).translate(0, 0.11, 0), BRASS)
    blade.rotation.set(0, 0.35, (nth * Math.PI * 2) / 3)
    blades.add(blade)
  }
  blades.position.set(0, 0.32, 0.03)
  const mast = new THREE.Group()
  mast.add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 6).translate(0, 0.16, 0), WOOD))
  // A little tail keeps it in the wind.
  mast.add(new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.07, 0.12).translate(0, 0.32, -0.08), BRASS), blades)
  mast.traverse((part) => (part.castShadow = true))
  return { mast, blades }
}

/** A propeller on each of these tops of roofs: they turn with the wind, each at its own pace, and face it. */
export function addPropellers(world: World, tops: THREE.Vector3[]) {
  const turning = tops.map((top, nth) => {
    const { mast, blades } = propeller()
    mast.position.copy(top)
    world.add(mast)
    return { mast, blades, pace: 4 + (nth % 3) * 2 }
  })
  world.onFrame((seconds, delta) => {
    if (isStill()) return
    const wind = windAt(seconds)
    for (const { mast, blades, pace } of turning) {
      blades.rotation.z += delta * pace * (0.3 + wind)
      // The wind blows eastwards: they swing round to it, a little unsteadily.
      mast.rotation.y = -Math.PI / 2 + Math.sin(seconds * 0.7 + pace) * 0.25
    }
  })
}

/** A water wheel: a wooden rim, spokes and paddles, turning about its axle, which lies across the canal. */
function waterWheel(): THREE.Object3D {
  const wheel = new THREE.Group()
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.015, 6, 16), WOOD))
  for (let nth = 0; nth < 8; nth++) {
    const angle = (nth * Math.PI) / 4
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.32, 0.015), WOOD)
    spoke.rotation.z = angle
    const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.09), WOOD)
    paddle.position.set(Math.cos(angle) * 0.17, Math.sin(angle) * 0.17, 0)
    paddle.rotation.z = angle
    wheel.add(spoke, paddle)
  }
  wheel.add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 6).rotateX(Math.PI / 2), BRASS))
  wheel.traverse((part) => (part.castShadow = true))
  return wheel
}

/** Along each canal, a water wheel this often, dipping into the water by its wall, turned by the stream. */
const WHEEL_EVERY = 2.6
export function addWaterWheels(world: World, canals: Hex[][]) {
  const wheels: THREE.Object3D[] = []
  for (const canal of canals) {
    const line = courseOf(canal)
    const length = line.getLength()
    for (let walked = WHEEL_EVERY / 2; walked < length; walked += WHEEL_EVERY) {
      const [at, along] = [line.getPointAt(walked / length), line.getTangentAt(walked / length)]
      const holder = new THREE.Group()
      // Its axle across the canal, its rim along the flow; it stands by a wall, its bottom in the water.
      holder.position.copy(at).setY(0.12)
      holder.rotation.y = Math.atan2(along.x, along.z) + Math.PI / 2
      const wheel = waterWheel()
      wheel.position.z = 0.06
      holder.add(wheel)
      world.add(holder)
      wheels.push(wheel)
    }
  }
  world.onFrame((_, delta) => {
    if (isStill()) return
    for (const wheel of wheels) wheel.rotation.z -= delta * 0.9
  })
}
