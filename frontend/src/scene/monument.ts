import * as THREE from 'three'
import type { World } from './world'

/** The presents of a day that raise the monuments of the plaza: a fountain, then a golden statue in it. */
const MILESTONES = [50, 100]
const STONE = new THREE.MeshStandardMaterial({ color: 0xb8b0a0, flatShading: true })
const WATER = new THREE.MeshStandardMaterial({ color: 0x6fd0f0, emissive: 0x2a8ab0, emissiveIntensity: 0.3, roughness: 0.2 })
const GOLD = new THREE.MeshStandardMaterial({ color: 0xffd75e, metalness: 0.6, roughness: 0.3, flatShading: true })
const JET = new THREE.ConeGeometry(0.05, 0.5, 6).translate(0, 0.25, 0)
// The shapes of the monuments, made once: a replay raises them again.
const [BASIN, POOL, PEDESTAL, STAR] = [new THREE.CylinderGeometry(0.55, 0.6, 0.25, 12), new THREE.CylinderGeometry(0.48, 0.48, 0.05, 12), new THREE.BoxGeometry(0.28, 0.5, 0.28), new THREE.OctahedronGeometry(0.22)]

/** A fountain: a round stone basin with water in it and a jet that rises and falls. Returns it and its jet. */
function fountain(): [THREE.Group, THREE.Object3D] {
  const basin = new THREE.Mesh(BASIN, STONE)
  basin.position.y = 0.125
  const water = new THREE.Mesh(POOL, WATER)
  water.position.y = 0.24
  const jet = new THREE.Mesh(JET, WATER)
  jet.position.y = 0.26
  return [new THREE.Group().add(basin, water, jet), jet]
}

/** A golden statue on a pedestal: a star held high, as on the church's spire. */
function statue(): THREE.Group {
  const pedestal = new THREE.Mesh(PEDESTAL, STONE)
  pedestal.position.y = 0.5
  const star = new THREE.Mesh(STAR, GOLD)
  star.position.y = 1.0
  return new THREE.Group().add(pedestal, star)
}

/**
 * The monuments of a day, on the plaza: a fountain once the day counts 50 presents, a golden statue in it at 100.
 * They are of the day only: a new day starts without them.
 */
export class Monuments {
  private built = 0
  private readonly group = new THREE.Group()
  private jet?: THREE.Object3D
  private star?: THREE.Object3D

  constructor(world: World, at: THREE.Vector3) {
    this.group.position.copy(at)
    world.add(this.group)
    // The jet of the fountain rises and falls; the statue's star turns.
    world.onFrame((seconds) => {
      if (this.jet) this.jet.scale.y = 0.7 + 0.3 * Math.sin(seconds * 4)
      if (this.star) this.star.rotation.y = seconds
    })
  }

  /**
   * Show the monuments the day's `count` of presents has raised; `onRaised` is told of each new one, and the count it marks.
   * A count that went down, as when the day is replayed from its start, takes them down first.
   */
  show(count: number, onRaised: (name: string, milestone: number) => void) {
    const due = MILESTONES.filter((milestone) => count >= milestone).length
    if (due < this.built) {
      this.group.clear()
      this.jet = this.star = undefined
      this.built = 0
    }
    while (this.built < due) {
      if (this.built === 0) {
        const [basin, jet] = fountain()
        this.group.add(basin)
        this.jet = jet
        onRaised('A fountain', MILESTONES[0])
      } else {
        const gold = statue()
        this.group.add(gold)
        this.star = gold.children[1]
        onRaised('A golden statue', MILESTONES[1])
      }
      this.built++
    }
  }
}
