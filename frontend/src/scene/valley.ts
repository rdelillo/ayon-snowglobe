import * as THREE from 'three'
import { buildingFor, copyOf, Crowd, heightOf, SIXTH, toWorld, type Copy } from '../art/kit'
import type { Project } from '../ayon/api'
import { downriver, hexOf, layoutValley, seedOf, type ValleyLayout, type VillagePlan } from '../model/layout'
import { boundsOf, layLand } from './ground'
import { CANOE, PAD_TOP } from '../art/figures'
import { WATER_LEVEL } from './harbour'
import { digCanals } from './canals'
import { LANDS, quarterOf } from '../model/quarters'
import { flame, flags } from './trimmings'
import { addGarlands, addLamps, addSky, windAt } from './sky'
import type { Workshop } from './growth'
import { beltOf } from './transports'
import type { World } from './world'

/** How much forest is in view on each side of a village: three hexagons; half as much around its workshops seen from close. */
const AROUND = 6
const CANOE_SCALE = 2
/** The open-air review is drawn this much larger than its figure: the screen is seen from the whole village. */
export const REVIEW_SCALE = 1.9
/** The church is drawn this much larger than the pack's, and wears this star. */
const CHURCH_SCALE = 1.4
const [STAR_SHAPE, STAR_GOLD] = [new THREE.OctahedronGeometry(0.14), new THREE.MeshBasicMaterial({ color: 0xffd75e, toneMapped: false })]
/** The valley is never seen from closer than this, however few its villages. */
const SMALLEST_VIEW = 44

/** The trees on a lot a workshop has not spread onto yet: which, where on the lot, and how large. */
const GROVE: [string, number, number][] = [['tree_single_A', -0.35, 0.3], ['tree_single_B', 0.4, -0.25]]
const GROVE_SIZE = 1.1

/** What the life of a village plays with: built once with the valley, and always there. */
export interface Site {
  village: VillagePlan
  /** Where to look to see the whole village, and how much of the map that takes. */
  centre: THREE.Vector3
  width: number
  /** Where the work is done, seen from close: the workshops around the church, without the mill and its fields. */
  stage: { centre: THREE.Vector3; width: number }
  church: THREE.Object3D
  canoe: THREE.Object3D
  /** Each department's workshop, to grow with what it makes. */
  workshops: Map<string, Workshop>
  /** How far the village reaches from its church, mill and bridge included: beyond lies the rest of the valley. */
  radius: number
  /** The project, and its name floating over the village. */
  project: Project
  sign: HTMLElement
}

export interface Valley {
  layout: ValleyLayout
  sites: Site[]
  centre: THREE.Vector3
  width: number
}

/**
 * Build the studio once and for all: one map where every project is a whole village,
 * the same from afar as from close.
 */
export function buildValley(world: World, projects: Project[]): Valley {
  // Each project's name makes its village its own, and the same every time.
  const layout = layoutValley(
    projects.map((project) => project.departments.map((department) => department.taskType)),
    projects.map((project) => seedOf(project.name)),
  )
  const all = boundsOf([...layout.tiles.keys()].map(hexOf))
  const valley: Valley = { layout, sites: [], centre: all.getCenter(new THREE.Vector3()).setY(0), width: Math.max(SMALLEST_VIEW, all.max.x - all.min.x) }

  world.keep(() => {
    const lanterns = layLand(world, layout)
    const stars: THREE.Object3D[] = []
    world.onFrame((seconds) => {
      for (const star of stars) star.rotation.y = seconds * 0.8
    })
    addSky(world, all)

    const buildings = new Crowd(true)
    const colours: { at: THREE.Vector3; color: string }[] = []
    const flames: THREE.Object3D[] = []
    const lamps: THREE.Vector3[] = []
    layout.villages.forEach((village, index) => {
      const { name, departments } = projects[index]
      const workshops = new Map<string, Workshop>()
      departments.forEach(({ taskType, color }, nth) => {
        const { spot, gate } = village.departments.get(taskType)!
        const [at, door] = [toWorld(spot), toWorld(gate)]
        // The building is of its land's kind and roof colour; its flag and the edge of its lot wear the department's colour.
        // Models face south: each is turned to face its gate, and stands a little off the middle of its ground.
        const nudge = new THREE.Vector3((nth % 3) * 0.12 - 0.12, 0, ((nth * 7) % 3) * 0.1 - 0.1)
        const building = buildingFor(departments.map((each) => each.taskType), nth)
        const copy = buildings.add(building, at.clone().add(nudge), Math.atan2(door.x - at.x, door.z - at.z) / SIXTH)
        const turn = Math.atan2(door.x - at.x, door.z - at.z)
        // The lots it may spread onto are woods until it does: two trees on each, cleared when it grows over them.
        const yard = village.yards.get(taskType) ?? []
        const groves = yard.map((hex, lot) => GROVE.map(([name, x, z], nth) => buildings.add(name, toWorld(hex).add(new THREE.Vector3(x, 0, z)), lot + nth * 2, GROVE_SIZE)))
        const clear = (lot: number, isCleared: boolean) => groves[lot]?.forEach((tree) => buildings.resize(tree, isCleared ? 0 : GROVE_SIZE))
        const { props, ground, buildings: kinds, roof } = LANDS[quarterOf(taskType)]
        // The other kinds of its land first, so that a large parcel is not one building three times.
        const annexes = [...kinds.filter((kind) => !building.includes(`_${kind}_`)), ...kinds].map((kind) => `building_${kind}_${roof}`)
        const things: [Copy, number][] = []
        const own = (isShown: boolean) => things.forEach(([thing, size]) => buildings.resize(thing, isShown ? size : 0))
        workshops.set(taskType, { resize: (size) => buildings.resize(copy, size), own, clear, building, at: at.clone().add(nudge), annexes, spot, turn, height: heightOf(building), color, ground, yard })
        // Its yard: things of the trade on both sides of the building and behind it, never in front of the door.
        const [ahead, across] = [door.clone().sub(at).normalize(), new THREE.Vector3(at.z - door.z, 0, door.x - at.x).normalize()]
        const corners = [across.clone().multiplyScalar(0.72), across.clone().multiplyScalar(-0.72), ahead.clone().multiplyScalar(-0.7)]
        corners.forEach((corner, index) => {
          const thing = props[(nth * 3 + index * 2) % props.length]
          things.push([buildings.add(thing, at.clone().add(corner).addScaledVector(ahead, 0.25 - index * 0.2), nth + index * 1.7, 1.4), 1.4])
        })
        // Its lot is edged in its colour, on the ground of its land.
        things.push([buildings.add('lot', at, 0, 1, new THREE.Color(color)), 1])
        buildings.add('paving', at, 0, 1, new THREE.Color(ground))
        lamps.push(toWorld(spot, 0.6))
        colours.push({ at: at.clone().lerp(door, 0.42).add(new THREE.Vector3(0.35, 0, 0)), color })
      })

      // The church is the landmark: larger than the workshops, a golden star turning on its spire.
      // It stands inside what enlarges it, so that it can spring at its own scale when a version comes in.
      const church = copyOf('building_church_blue')
      const star = new THREE.Mesh(STAR_SHAPE, STAR_GOLD)
      star.position.y = heightOf('building_church_blue') + 0.15
      stars.push(star)
      // The star is the church's own: it springs with it.
      church.add(star)
      const landmark = world.add(new THREE.Group().add(church))
      landmark.position.copy(toWorld(village.church))
      landmark.scale.setScalar(CHURCH_SCALE)
      // The warehouse, on the plaza, its doors turned to the church.
      const [store, middle] = [toWorld(village.warehouse), toWorld(village.church)]
      buildings.add('warehouse', store, Math.atan2(middle.x - store.x, middle.z - store.z) / SIXTH)
      // Each small square has its tree, a bench of barrels and a lamp.
      village.squares.forEach((square, nth) => {
        const at = toWorld(square)
        buildings.add('tree_single_A', at.clone().add(new THREE.Vector3(0.3, 0, -0.25)), nth, 1.2)
        buildings.add('barrel', at.clone().add(new THREE.Vector3(-0.35, 0, 0.3)), nth * 2, 1.2)
        lamps.push(toWorld(square, 0.6))
      })
      // The landing pad, out of the village: a round of stone with a ring painted on it, seen from the sky.
      const pad = world.add(landingPad())
      pad.position.copy(toWorld(village.pad.spot))
      // Its windsock turns a little and fills with the wind, as the mill's fan does.
      const sock = pad.getObjectByName('sock')!
      world.onFrame((seconds) => {
        const wind = windAt(seconds)
        sock.rotation.set(0, 0.4 * Math.sin(seconds * 0.3), -0.9 + 0.8 * wind)
      })
      const mill = world.add(copyOf('building_windmill_yellow'))
      mill.position.copy(toWorld(village.mill.spot))
      const fan = mill.getObjectByName('building_windmill_top_fan_yellow')!
      // The mill turns with the wind, in gusts.
      world.onFrame((seconds, delta) => (fan.rotation.z += delta * (0.3 + windAt(seconds))))

      // The conveyor belt from the pile to the warehouse, in two stretches.
      const belt = beltOf(village)
      for (const [start, end] of [belt.slice(0, 2), belt.slice(1)]) {
        buildings.add('belt', start.clone().lerp(end, 0.5).setY(0), Math.atan2(end.x - start.x, end.z - start.z) / SIXTH)
      }
      // The open-air review, facing the church; the campfire and the canoe: asleep until the village comes to life.
      const review = toWorld(village.tent)
      buildings.add('screen', review, Math.atan2(middle.x - review.x, middle.z - review.z) / SIXTH, REVIEW_SCALE)
      flames.push(world.add(flame(toWorld(village.fire))))
      digCanals(world, village.canals)
      const boat = world.add(CANOE.clone())
      boat.position.copy(toWorld(village.dock.spot, WATER_LEVEL))
      // It lies along the river, as it will leave: the canoe is drawn lying west to east.
      const [mooring, next] = downriver(layout, village.dock.spot, 2).map((hex) => toWorld(hex))
      if (next) boat.rotation.y = Math.atan2(mooring.z - next.z, next.x - mooring.x)
      // Larger than life, to be seen from the village.
      boat.scale.setScalar(CANOE_SCALE)

      const busy = [village.church, ...[...village.departments.values()].map((place) => place.spot)]
      const [places, work] = [boundsOf([...busy, village.mill.spot, village.bridge]), boundsOf(busy)]
      const stage = { centre: work.getCenter(new THREE.Vector3()).setY(0), width: work.max.x - work.min.x + AROUND }
      const site = { village, centre: places.getCenter(new THREE.Vector3()).setY(0), width: places.max.x - places.min.x + 2 * AROUND, stage, radius: (village.reach + 3.5) * 2, workshops, church, canoe: boat, project: projects[index], sign: world.label(name, toWorld(village.church, 4)) }
      valley.sites.push(site)
    })
    world.add(buildings.build())
    world.add(flags(colours))
    // The plaza glows at night: a lamp at the church, at the pile and at the campfire.
    const plazas = layout.villages.flatMap((village) => [village.church, village.stock, village.fire].map((hex) => toWorld(hex, 0.6)))
    addLamps(world, [...lamps, ...lanterns, ...plazas])
    addGarlands(world, layout.villages.map((village) => toWorld(village.church)))
    world.onFrame((seconds) => {
      for (const each of flames) each.scale.y = 0.85 + 0.25 * Math.sin(seconds * 13 + each.position.x)
    })
  })
  return valley
}

/** The village whose ground a point of the valley is on, if any: the nearest of those it could be. */
export function siteAt(valley: Valley, point: THREE.Vector3): Site | undefined {
  const around = valley.sites.filter(({ centre, width }) => Math.abs(point.x - centre.x) < width / 2 && Math.abs(point.z - centre.z) < width / 3)
  return around.sort((a, b) => a.centre.distanceTo(point) - b.centre.distanceTo(point))[0]
}

// The landing pad's shapes and colours, made once.
const PAD_STONE = new THREE.MeshStandardMaterial({ color: 0x9a9488, flatShading: true })
const PAD_PAINT = new THREE.MeshStandardMaterial({ color: 0xffd75e, flatShading: true })
const [PAD_BASE, PAD_RING, PAD_MARK] = [
  new THREE.CylinderGeometry(0.85, 0.9, PAD_TOP, 6).translate(0, PAD_TOP / 2, 0),
  new THREE.RingGeometry(0.45, 0.58, 24).rotateX(-Math.PI / 2).translate(0, PAD_TOP + 0.005, 0),
  new THREE.CircleGeometry(0.14, 16).rotateX(-Math.PI / 2).translate(0, PAD_TOP + 0.005, 0),
]

const [SOCK_WOOD, SOCK_ORANGE, SOCK_WHITE] = [0x6b4a2f, 0xff7a2e, 0xfff6e8].map((color) => new THREE.MeshStandardMaterial({ color, flatShading: true, side: THREE.DoubleSide }))
const SOCK_SCALE = 1.6
const SOCK_POLE = new THREE.CylinderGeometry(0.025, 0.03, 0.8, 6).translate(0, 0.4, 0)
/** Three stripes of a cone lying along x, wide at the pole, narrowing away from it. */
const SOCK_STRIPES = [0, 1, 2].map((nth) =>
  // Turned a quarter, its top lies towards the pole: the wider end.
  new THREE.CylinderGeometry(0.07 - 0.015 * nth, 0.07 - 0.015 * (nth + 1), 0.12, 8, 1, true)
    .rotateZ(Math.PI / 2)
    .translate(0.06 + 0.12 * nth, 0, 0),
)

/** Where parachutes come down: a round of stone, a ring and a dot painted on it, and a windsock on its pole by the edge. */
function landingPad(): THREE.Group {
  const base = new THREE.Mesh(PAD_BASE, PAD_STONE)
  base.receiveShadow = true
  const pole = new THREE.Mesh(SOCK_POLE, SOCK_WOOD)
  pole.position.set(0.7, PAD_TOP, 0)
  // The sock hangs from the top of the pole, its stripes in turn, along its own length.
  const sock = new THREE.Group()
  sock.name = 'sock'
  sock.position.set(0.7, PAD_TOP + 0.75, 0)
  SOCK_STRIPES.forEach((stripe, nth) => sock.add(new THREE.Mesh(stripe, nth % 2 ? SOCK_WHITE : SOCK_ORANGE)))
  for (const part of [pole, ...sock.children]) part.castShadow = true
  // Larger than life, to be seen from the village, as the canoe is.
  for (const part of [pole, sock]) part.scale.setScalar(SOCK_SCALE)
  sock.position.y = PAD_TOP + 0.75 * SOCK_SCALE
  return new THREE.Group().add(base, new THREE.Mesh(PAD_RING, PAD_PAINT), new THREE.Mesh(PAD_MARK, PAD_PAINT), pole, sock)
}
