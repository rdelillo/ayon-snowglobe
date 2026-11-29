import * as THREE from 'three'
import { FOX } from '../art/figures'
import { toWorld } from '../art/kit'
import { isSecret } from '../model/eggs'
import { keyOf, route, type Land, type SnowGlobePlan } from '../model/layout'
import type { World } from './world'

// The secrets of a snow globe, seen from close: fireworks for who knows the code, a fox now and then.

/** Fireworks: this many bursts, of this many sparks, in golds, cream and the one orange, over this many seconds each. */
const [BURSTS, SPARKS, BURST_S] = [6, 24, 1.4]
const COLORS = [0xe3bb62, 0xe8641c, 0xfff1d0, 0xf0b060, 0xffd9a0]
/** The shape of a spark, made once; where the fox heads, reused. */
const SPARK = new THREE.OctahedronGeometry(0.07)
const heading = new THREE.Vector3()
/** A fox crosses the snow globe about once in this many minutes, at this speed. */
const [FOX_MINUTES, FOX_SPEED] = [8, 2.4]

/** Bursts of coloured sparks over a point, one after the other. */
export function fireworks(world: World, over: THREE.Vector3) {
  for (let burst = 0; burst < BURSTS; burst++) {
    world.after(burst * 350, () => {
      const centre = over.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4, 2.6 + Math.random() * 1.2, (Math.random() - 0.5) * 2 + 1))
      const material = new THREE.MeshBasicMaterial({ color: COLORS[burst % COLORS.length], toneMapped: false, transparent: true, depthWrite: false })
      const sparks = Array.from({ length: SPARKS }, () => world.add(new THREE.Mesh(SPARK, material)))
      const directions = sparks.map(() => new THREE.Vector3().randomDirection())
      let age = 0
      const stop = world.onFrame((_seconds, delta) => {
        age += delta / BURST_S
        sparks.forEach((spark, nth) => {
          // Out fast, slowing, then falling a little as they fade.
          spark.position.copy(centre).addScaledVector(directions[nth], 1.6 * (1 - (1 - age) ** 3))
          spark.position.y -= age * age * 0.8
        })
        material.opacity = 1 - age
        if (age < 1) return
        stop()
        for (const spark of sparks) world.remove(spark)
        material.dispose()
      })
    })
  }
}

/** Watch for the secret code typed anywhere; `onFound` each time it is. Returns what stops watching. */
export function watchSecret(onFound: () => void): () => void {
  const keys: string[] = []
  const onKey = (event: KeyboardEvent) => {
    keys.push(event.key)
    if (keys.length > 20) keys.shift()
    if (!isSecret(keys)) return
    keys.length = 0
    onFound()
  }
  window.addEventListener('keydown', onKey)
  return () => window.removeEventListener('keydown', onKey)
}

/** Now and then a fox trots along the streets, from one end of the snow globe to another. Returns what stops it. */
export function letFoxesRoam(world: World, land: Land, snowGlobe: SnowGlobePlan): () => void {
  const ends = [...snowGlobe.departments.values()].map(({ gate }) => gate)
  const timer = setInterval(() => {
    if (document.hidden || Math.random() > 1 / FOX_MINUTES || ends.length < 2) return
    const [from, to] = [ends[Math.floor(Math.random() * ends.length)], ends[Math.floor(Math.random() * ends.length)]]
    if (keyOf(from) === keyOf(to)) return
    const way = new THREE.CatmullRomCurve3(route(land, from, to).map((hex) => toWorld(hex).add(new THREE.Vector3(0.45, 0, 0.3))))
    const fox = world.add(FOX.clone())
    const length = way.getLength()
    let done = 0
    const stop = world.onFrame((seconds, delta) => {
      done = Math.min(length, done + FOX_SPEED * delta)
      way.getPointAt(done / length, fox.position)
      way.getTangentAt(done / length, heading)
      fox.rotation.y = Math.atan2(heading.x, heading.z)
      // A trot: small quick bounds.
      fox.position.y += Math.abs(Math.sin(seconds * 18)) * 0.05
      if (done < length) return
      stop()
      world.remove(fox)
    })
  }, 60_000)
  return () => clearInterval(timer)
}
