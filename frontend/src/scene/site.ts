import * as THREE from 'three'
import { buildingFor, copyOf, Crowd, hasModel, heightOf, setLifts, SIXTH, toWorld, type Copy } from '../art/kit'
import type { Project } from '../ayon/api'
import { DIRECTIONS, distance, downriver, hexOf, keyOf, layoutSnowGlobe, neighbours, seedOf, step, type Ground, type Hex, type SnowGlobeLayout, type SnowGlobePlan } from '../model/layout'
import { boundsOf, layLand, plazaMiddle } from './ground'
import { cascadeOf, dryUp, massifOf, scatterDetails, sightsOf } from './details'
import { BRUSHED_BRASS, LANTERN_HEIGHT } from '../art/figures'
import { WATER_LEVEL } from './harbour'
import { digCanals } from './canals'
import { LANDS, quarterOf, type Quarter } from '../model/quarters'
import { dyed, eavesOf, flame, flags, hangBunting, hangFirGarland, hearth, stringGarlands } from './trimmings'
import { addLamps, addSky, windAt } from './sky'
import { addGlobe, domeOver, outOf, type Dome } from './globe'
import type { Workshop } from './growth'
import { warehouseAt } from './pile'
import { ARRIVAL_TURN, type Shape, type World } from './world'
import { isStill } from './stillness'

// The site of a project's snow globe, built once from its layout (model/layout.ts): the ground and its forest, the
// plaza with the Studio, the warehouse and the review, the workshops on their lots, the glass dome around them.
// Nothing here moves or reads AYON: scene/snowglobe.ts brings the site to life.

/** How much forest is in view on each side of a snow globe: three hexagons; half as much around its workshops seen from close. */
const AROUND = 6
/**
 * Under the glass, a ring of forest this wide at least stands round all that is built, with the drift of snow at its
 * foot: the snow globe fills its globe, in a forest that rises all round. The cascade's rock stands at least this far
 * inside the glass.
 */
const [FOREST_RING, CASCADE_IN] = [4.5, 2]
/** Seen whole, the globe has this much room in the picture, for its width of glass; the eye then rests this high in it. */
const [GLOBE_ROOM, GLOBE_HEART] = [2.9, 0.18]
/** A hexagon reaches this far from its middle, to its corners. */
const HEX_REACH = 2 / Math.sqrt(3)
const CANOE_SCALE = 1.5
/** The boathouse stands this far from the middle of its bank towards the mooring: the end of its pier reaches the canoe. */
const BOATHOUSE_OUT = 0.45
const UP = new THREE.Vector3(0, 1, 0)
/** The open-air review is drawn this much larger than its figure: the screen is seen from the whole snowglobe. */
export const REVIEW_SCALE = 1.9
/** The chapel is drawn this much larger than its piece, and wears this star on its spire. */
export const STUDIO_SCALE = 2.2
/** The review's projector shines from the belfry, this far up the chapel. */
export const BELFRY = 0.66
const [STAR_SHAPE, STAR_GOLD] = [new THREE.OctahedronGeometry(0.085), new THREE.MeshStandardMaterial({ color: 0xdcb46a, emissive: 0x8a6424, roughness: 0.4, flatShading: true })]

/**
 * The snow globe lies in a valley: past its workshops, the forest rises by this much for each hexagon it is away from
 * anything made (a street, a lawn, the river), from the first one, this many times at most.
 */
const [RISE, RISES] = [0.45, 5]
/** The last whole hexagons under the glass stand this many steps above the base; trees keep this clear of the glass. */
const [RIM_RISES, RIM_CLEAR] = [2, 0.7]
/** The edge of a lot wears its department's colour, softened this much towards pale stone: told apart, never garish. */
const [LOT_STONE, LOT_SOFTENED] = [new THREE.Color(0xd8c8a8), 0.3]

/** What edges the lots of each land: iron railings for the shots, dry stone for the assets, white pickets for the rest. */
const FENCES: Record<Quarter, string> = { shots: 'fence_railing', assets: 'fence_wall', others: 'fence_picket' }
/** A lot is fenced on the three sides at its back, counted in sides from its door; its front is open to the street. */
const FENCED = [2, 3, 4]
/**
 * A fence stands this far from the middle of its lot, just outside its coloured edge, and keeps this clear of the
 * building and of the things of the yard: of what they have lower than this, a roof may hang over it.
 */
const [FENCE_OUT, FENCE_CLEAR, FENCE_HIGH] = [0.97, 0.12, 0.3]
/** A fence is two sections at least: one alone would look left behind. */
const FENCE_LEAST = 2
/** What stands this near the line of a section, along it, is in its way: a little more than half its length. */
const FENCE_REACH = 0.65
/** A fence closes a parcel towards the meadows, the woods and the water only: never towards a street or a neighbour. */
const FENCED_FROM: Ground[] = ['grass', 'lawn', 'river']
/** The thing by a workshop's door, and the bench of a square, are drawn this much larger than their pieces. */
const YARD_SIZE = 1.4
/**
 * The robot that tends the campfire keeps this far from the flame; every so many seconds it walks on a sixth of the
 * way round, for this share of the time, and rests.
 */
const [ROBOT_ROUND, ROBOT_REST_S, ROBOT_WALKS] = [0.62, 12, 0.3]
/** The one cat of the snow globe sleeps on its barrels on the first small square, drawn this much larger than its piece. */
const CAT_SIZE = 1.5

/**
 * The plaza is edged with a low curb of pale stone, a line of brass let into its top: this wide and high, a step above
 * the paving it holds in, one length to a side of a hexagon, a little more so that the lengths meet at the corners.
 * It is open to the streets and the doors.
 */
const CURB = { wide: 0.12, high: 0.15, brass: 0.03 }
const CURB_STONE = new THREE.Mesh(new THREE.BoxGeometry(CURB.wide, CURB.high, HEX_REACH + CURB.wide * 0.58).translate(0, CURB.high / 2, 0), new THREE.MeshStandardMaterial({ color: 0xd9ccb2, roughness: 0.9 }))
const CURB_BRASS = new THREE.Mesh(new THREE.BoxGeometry(CURB.brass, 0.012, HEX_REACH).translate(0, CURB.high, 0), BRUSHED_BRASS)
/** What the plaza is open to: its own stones, the streets and the bridge. */
const PLAZA_OPENS: Ground[] = ['plaza', 'road', 'bridge']
/**
 * Two benches face the chapel from quiet corners of the plaza, a fir of the snow globe behind each: drawn this much
 * larger than their pieces, the bench this far inside the corner of the curb, the fir this far outside it, on the grass.
 */
const PLAZA_SEAT = { bench: 1.9, fir: 1.45, benchIn: 0.4, firOut: 0.3 }
/** A post of the plaza's garlands keeps this far from the middle of the warehouse. */
const GARLAND_CLEAR = 1.5
/** A bench keeps this far from the warehouse and from the other bench; the second one, at least this far. */
const SEATS_APART = { wanted: 2, least: 1.1 }

/**
 * The side the snow globe is first seen from: the one the warehouse's doors open to, the chapel's, so that the warehouse
 * is seen from the front. The river runs south of every snow globe: where that side is the river's own, the view comes
 * from the east or the west instead, whichever is nearer, so that the far bank and its cascade are never behind the eye.
 */
export function arrivalSide({ studio, warehouse }: { studio: Hex; warehouse: Hex }): THREE.Vector3 {
  const side = toWorld(studio).sub(toWorld(warehouse)).setY(0).normalize()
  return side.z > 0.1 ? side.set(side.x < 0 ? -1 : 1, 0, 0) : side
}

/** The chapel turns its back to the warehouse: its porch, under the spire, faces the open side of the plaza. */
const studioTurn = ({ studio, warehouse }: { studio: Hex; warehouse: Hex }) => (toWorld(warehouse).z > toWorld(studio).z ? Math.PI : 0)

/** The tip of the chapel's spire, in the piece's own space: the spire stands over the porch, not over the middle of the roof. */
let spire: THREE.Vector3 | undefined
function spireTip(): THREE.Vector3 {
  if (!spire) {
    const points = (copyOf('chapel') as THREE.Mesh).geometry.getAttribute('position')
    spire = new THREE.Vector3(0, -Infinity, 0)
    for (let nth = 0; nth < points.count; nth++) if (points.getY(nth) > spire.y) spire.fromBufferAttribute(points, nth)
  }
  return spire.clone()
}

/** Where the spire of a snow globe's chapel is, `share` of the way up it: its tip, unless told otherwise. */
export function spireOf(snowGlobe: { studio: Hex; warehouse: Hex }, share = 1): THREE.Vector3 {
  const up = spireTip().multiply(new THREE.Vector3(STUDIO_SCALE, STUDIO_SCALE * share, STUDIO_SCALE))
  return up.applyAxisAngle(UP, studioTurn(snowGlobe)).add(toWorld(snowGlobe.studio))
}

/** The points of a model that are no higher than a fence: what a fence must keep clear of. Measured once a model. */
const walls = new Map<string, THREE.Vector3[]>()
function wallsOf(name: string): THREE.Vector3[] {
  if (!walls.has(name)) {
    const points: THREE.Vector3[] = []
    copyOf(name).traverse((part) => {
      const at = (part as THREE.Mesh).geometry?.getAttribute('position')
      for (let nth = 0; at && nth < at.count; nth++) if (at.getY(nth) < FENCE_HIGH) points.push(new THREE.Vector3(at.getX(nth), 0, at.getZ(nth)))
    })
    walls.set(name, points)
  }
  return walls.get(name)!.map((point) => point.clone())
}

/** The way out of a hexagon by one of its sides, on the ground. */
const sideOf = (direction: number) => new THREE.Vector3(Math.cos(direction * SIXTH), 0, -Math.sin(direction * SIXTH))

/** Whether something whose foot is at these points, counted from the middle of a lot, stands in the way of a fence on that side. */
function isInTheWay(feet: THREE.Vector3[], direction: number): boolean {
  const out = sideOf(direction)
  return feet.some((foot) => foot.dot(out) > FENCE_OUT - FENCE_CLEAR && Math.abs(foot.z * out.x - foot.x * out.z) < FENCE_REACH)
}

/** The trees on a lot a workshop has not spread onto yet: which, where on the lot, and how large. */
const GROVE: [string, number, number][] = [['tree_single_A', -0.35, 0.3], ['tree_single_B', 0.4, -0.25]]
const GROVE_SIZE = 1.1

/** What the life of the snow globe plays with: built once, and always there. */
export interface Site {
  /** The whole map: the snow globe, its forest and its river. Only what is under the glass is drawn. */
  land: SnowGlobeLayout
  snowGlobe: SnowGlobePlan
  /** The middle of the globe seen whole, from outside; how much can be seen at most: all of it, glass and base. */
  centre: THREE.Vector3
  width: number
  /** Where the work is done, seen from close: the workshops around the Studio, without the quarry and its fields. */
  stage: { centre: THREE.Vector3; width: number }
  /** What the first view holds besides: the cascade across the river, if there is one. */
  sights: THREE.Vector3[]
  canoe: THREE.Object3D
  /** The boathouse of the deliveries, as it stands on its bank. */
  boathouse: Shape
  /** The chapel, the quarry, the landing pad and the review's screen as they stand: gilded when pointed at, as a workshop is. */
  chapel: Shape
  quarry: Shape
  pad: Shape
  review: Shape
  /**
   * The six corners of the plaza's curb, where a brass post may stand, and whether one of the garlands' stands there
   * already: the ziplines come down to these same posts, no other.
   */
  posts: { at: THREE.Vector3; isStanding: boolean }[]
  /** Each department's workshop, to grow with what it makes. */
  workshops: Map<string, Workshop>
  /** The glass over it all, and the ground under the glass. */
  dome: Dome
}

/** The smallest round that holds these points of the ground: its middle is moved towards the furthest of them, by less and less. */
function roundOf(points: THREE.Vector3[]): THREE.Sphere {
  const flat = points.map((point) => point.clone().setY(0))
  const center = flat.reduce((sum, point) => sum.add(point), new THREE.Vector3()).divideScalar(flat.length)
  const furthest = () => flat.reduce((far, point) => (point.distanceTo(center) > far.distanceTo(center) ? point : far))
  for (let nth = 1; nth <= 500; nth++) center.lerp(furthest(), 1 / (nth + 1))
  return new THREE.Sphere(center, furthest().distanceTo(center))
}

/** Build the project's snow globe once and for all: the map of the tab. */
export function buildSite(world: World, project: Project): Site {
  // The project's name makes its snow globe its own, and the same every time.
  const layout = layoutSnowGlobe(project.departments.map((department) => department.taskType), seedOf(project.name))
  let site!: Site
  let [quarryAt, quarryTurn] = [new THREE.Vector3(), 0]
  // The glass stands round all that is built or tilled, and a ring of forest: its middle is theirs, not the Studio's,
  // so that the quarry at the end of its road does not call for twice the forest on the other side. Only the hexagons
  // that lie wholly under it are laid: nothing of the map is outside the globe.
  const made = [...layout.tiles].filter(([, kind]) => ['built', 'lawn', 'plaza', 'field', 'bridge'].includes(kind)).map(([key]) => toWorld(hexOf(key)))
  const round = roundOf([...made, toWorld(layout.snowGlobe.dock.spot)])
  const radius = round.radius + FOREST_RING
  const dome = domeOver(round.center, radius)
  const isUnder = (hex: Hex, short = 0) => outOf(dome, toWorld(hex)) <= radius - HEX_REACH - short

  // The snow globe lies in a valley: past its workshops the forest rises in steps, the further from anything made the
  // higher. Only the forest: everything that is gone along or into (streets, doors, the river and its bridge, the
  // quarry and its floor, the pad, the dock) stays at the height of the snow globe, and runs through the slopes in gorges.
  const { studio } = layout.snowGlobe
  const lots = [...layout.snowGlobe.departments.values()].map(({ spot }) => spot).concat(...layout.snowGlobe.yards.values())
  const worked = Math.max(...lots.map((lot) => distance(lot, studio)), 2)
  // How many hexagons each one is from the nearest thing made: counted outwards from all of them at once.
  const away = new Map([...layout.tiles].filter(([, kind]) => kind !== 'grass').map(([key]) => [key, 0]))
  for (const [key, steps] of away) for (const next of neighbours(hexOf(key))) if (layout.tiles.has(keyOf(next)) && !away.has(keyOf(next))) away.set(keyOf(next), steps + 1)
  const raise = (low: Hex[] = [], massif = new Map<string, number>()) => {
    const drops = new Map<string, number>()
    for (const [key, kind] of layout.tiles) {
      const beyond = Math.min(distance(hexOf(key), studio) - worked, away.get(key)!)
      // Towards the glass the slopes come down again, step by step, to two steps above the base: their foot is in
      // the drift of snow, and the rim of the globe is never flat. The ground cut by the glass is the base's own.
      const toGlass = RIM_RISES + Math.floor((radius - HEX_REACH - outOf(dome, toWorld(hexOf(key)))) / 2)
      if (beyond > 0 && isUnder(hexOf(key)) && kind === 'grass' && !low.some((hex) => keyOf(hex) === key)) drops.set(key, Math.min(RISES, beyond, toGlass) * RISE)
      // About the cascade the ground climbs into its mountain, in the valley's own steps.
      const climb = massif.get(key)
      if (climb && isUnder(hexOf(key)) && kind === 'grass' && !low.some((hex) => keyOf(hex) === key)) drops.set(key, Math.max(drops.get(key) ?? 0, Math.round(climb / RISE) * RISE))
    }
    setLifts(drops)
  }
  raise()
  // The plaza's stones are laid in rings about the chapel.
  plazaMiddle.value.set(toWorld(studio).x, toWorld(studio).z)

  const work = boundsOf([layout.snowGlobe.studio, ...[...layout.snowGlobe.departments.values()].map((place) => place.spot)])
  const stage = { centre: work.getCenter(new THREE.Vector3()).setY(0), width: work.max.x - work.min.x + AROUND }

  world.keep(() => {
    // The cascade falls well inside the glass, facing the first view.
    const cascade = cascadeOf(layout, (hex) => isUnder(hex, CASCADE_IN), arrivalSide(layout.snowGlobe), stage)
    // The river springs from it: above it, the valley is dry and rises as the rest of the forest.
    if (cascade) {
      dryUp(layout, cascade)
      // The ground at its foot stays as low as the river: the fall lands in it, not on a terrace.
      raise(cascade.low, massifOf(cascade))
    }
    layLand(world, layout, isUnder, [...layout.snowGlobe.departments.values(), layout.snowGlobe.mill, layout.snowGlobe.pad], new Set(cascade?.clear.map(keyOf)), (at) => outOf(dome, at) < radius - RIM_CLEAR)
    scatterDetails(world, layout, isUnder, cascade)
    const stars: THREE.Object3D[] = []
    world.onFrame((seconds) => {
      // A turn every half minute: a jewel shown, not a top.
      for (const star of stars) star.rotation.y = seconds * 0.2
    })
    addSky(world, dome)
    // The plaque faces where the globe is first seen from: a little round from the side the snow globe is seen from.
    addGlobe(world, dome, project.name, arrivalSide(layout.snowGlobe).applyAxisAngle(UP, ARRIVAL_TURN))

    const buildings = new Crowd(true)
    const colours: { at: THREE.Vector3; color: string }[] = []
    const flames: THREE.Object3D[] = []
    const lamps: THREE.Vector3[] = []
    const fans: THREE.Object3D[] = []
    {
      const { snowGlobe } = layout
      const { departments } = project
      const workshops = new Map<string, Workshop>()
      // Which workshop stands on which hexagon, by its rank.
      const lots = new Map(departments.map(({ taskType }, nth) => [keyOf(snowGlobe.departments.get(taskType)!.spot), nth]))
      departments.forEach(({ taskType, color }, nth) => {
        const { spot, gate } = snowGlobe.departments.get(taskType)!
        const [at, door] = [toWorld(spot), toWorld(gate)]
        // The building is of its land's kind and roof colour; its flag and the edge of its lot wear the department's colour.
        // Models face south: each is turned to face its gate, and stands a little off the middle of its ground.
        const nudge = new THREE.Vector3((nth % 3) * 0.12 - 0.12, 0, ((nth * 7) % 3) * 0.1 - 0.1)
        const building = buildingFor(departments.map((each) => each.taskType), nth)
        const copy = buildings.add(building, at.clone().add(nudge), Math.atan2(door.x - at.x, door.z - at.z) / SIXTH)
        const turn = Math.atan2(door.x - at.x, door.z - at.z)
        // The lots it may spread onto are woods until it does: two trees on each, cleared when it grows over them.
        const yard = snowGlobe.yards.get(taskType) ?? []
        const groves = yard.map((hex, lot) => GROVE.map(([name, x, z], nth) => buildings.add(name, toWorld(hex).add(new THREE.Vector3(x, 0, z)), lot + nth * 2, GROVE_SIZE)))
        const clear = (lot: number, isCleared: boolean) => groves[lot]?.forEach((tree) => buildings.resize(tree, isCleared ? 0 : GROVE_SIZE))
        const { props, ground, buildings: kinds, roof } = LANDS[quarterOf(taskType)]
        // The other kinds of its land first, so that a large parcel is not one building three times.
        const annexes = [...kinds.filter((kind) => !building.includes(`_${kind}_`)), ...kinds].map((kind) => `building_${kind}_${roof}`)
        const things: [Copy, number][] = []
        const own = (isShown: boolean) => things.forEach(([thing, size]) => buildings.resize(thing, isShown ? size : 0))
        const front = DIRECTIONS.findIndex((_, direction) => keyOf(step(spot, direction)) === keyOf(gate))
        const edge = dyed(color).lerp(LOT_STONE, LOT_SOFTENED)
        // Spread over several lots, its fence goes round the whole parcel, of its land's kind: open by its door as on
        // its own lot, and wherever a street, a square or a neighbour lies across, or one of its buildings stands in
        // the way. Two sections at least, as any fence.
        const fence = (hexes: Hex[], shapes: Shape[]) => {
          const inside = new Set(hexes.map(keyOf))
          const sections = hexes.flatMap((hex): [THREE.Vector3, number][] => {
            const middle = toWorld(hex)
            const feet = shapes.flatMap(({ name, at, turn, size }) => wallsOf(name).map((point) => point.multiplyScalar(size).applyAxisAngle(UP, turn).add(at).sub(middle).setY(0)))
            return DIRECTIONS.flatMap((_, direction) => {
              const next = keyOf(step(hex, direction))
              const isByTheDoor = keyOf(hex) === keyOf(spot) && front >= 0 && !FENCED.includes((direction - front + 6) % 6)
              const isOpen = isByTheDoor || inside.has(next) || !FENCED_FROM.includes(layout.tiles.get(next) ?? 'grass')
              if (isOpen || isInTheWay(feet, direction)) return []
              return [[middle.clone().addScaledVector(sideOf(direction), FENCE_OUT), direction]]
            })
          })
          // All its sections are drawn together, as those of the lots are.
          const round = new Crowd(true)
          if (sections.length >= FENCE_LEAST) for (const [at, direction] of sections) round.add(FENCES[quarterOf(taskType)], at, direction)
          return round.build()
        }
        // Its sails, if it has some, are drawn at its size, and not at all while it is not built.
        let sails: THREE.Object3D | undefined
        let drawnAt = 1
        const resize = (size: number) => {
          drawnAt = size
          buildings.resize(copy, size)
          if (!sails) return
          sails.scale.setScalar(size)
          sails.visible = size > 0.05
        }
        workshops.set(taskType, { resize, own, clear, fence, edge: edge.getHex(), building, at: at.clone().add(nudge), annexes, spot, turn, height: heightOf(building), color, ground, yard })
        // One thing of its trade, by its door, to one side: never in front of it. The yard is otherwise left clear.
        const [ahead, across] = [door.clone().sub(at).normalize(), new THREE.Vector3(at.z - door.z, 0, door.x - at.x).normalize()]
        // Where the foot of the building and that thing are, from the middle of the lot: a fence keeps clear of them.
        const feet = wallsOf(building).map((point) => point.applyAxisAngle(UP, turn).add(nudge))
        const thing = props[nth % props.length]
        const beside = across.multiplyScalar(0.86).addScaledVector(ahead, 0.25)
        things.push([buildings.add(thing, at.clone().add(beside), nth, YARD_SIZE), YARD_SIZE])
        feet.push(...wallsOf(thing).map((point) => point.multiplyScalar(YARD_SIZE).applyAxisAngle(UP, nth * SIXTH).add(beside)))
        // Its lot is edged in its colour, on the ground of its land.
        things.push([buildings.add('lot', at, 0, 1, edge), 1])
        buildings.add('paving', at, 0, 1, new THREE.Color(ground))
        // Its fence, of its land's kind, at its back: not towards its own lots, not twice between two neighbours, and
        // not where the building or the thing by the door reaches the edge of the lot. It goes with the lot's own edge.
        const fenced = (front < 0 ? [] : FENCED).flatMap((side) => {
          const direction = (front + side) % 6
          const next = keyOf(step(spot, direction))
          const isOpen = yard.some((lot) => keyOf(lot) === next) || (lots.get(next) ?? nth) < nth
          return isOpen || isInTheWay(feet, direction) ? [] : [direction]
        })
        if (fenced.length >= FENCE_LEAST) for (const direction of fenced) things.push([buildings.add(FENCES[quarterOf(taskType)], at.clone().addScaledVector(sideOf(direction), FENCE_OUT), direction), 1])
        // At night a small light pools on its doorstep: not over its roof.
        lamps.push(at.clone().lerp(door, 0.8).setY(at.y + 0.3))
        // A workshop with sails of its own: they are set on it, and the wind turns them.
        if (hasModel(`${building}_fan`)) {
          sails = world.add(copyOf(`${building}_fan`))
          sails.position.copy(at).add(nudge)
          sails.rotation.y = Math.atan2(door.x - at.x, door.z - at.z)
          fans.push(sails.children[0])
          sails.scale.setScalar(drawnAt)
          sails.visible = drawnAt > 0.05
        }
        colours.push({ at: at.clone().lerp(door, 0.42).add(new THREE.Vector3(0.35, 0, 0)), color })
      })

      // The Studio is the landmark: a chapel more than twice the size of a workshop, in the middle of the plaza, a golden star
      // turning on its spire, seen from all over the snowglobe.
      const studio = copyOf('chapel')
      const star = new THREE.Mesh(STAR_SHAPE, STAR_GOLD)
      star.position.copy(spireTip()).y += 0.1
      stars.push(star)
      // The star is the Studio's own: it springs with it.
      studio.add(star)
      studio.scale.setScalar(STUDIO_SCALE)
      studio.rotation.y = studioTurn(snowGlobe)
      const landmark = world.add(new THREE.Group().add(studio))
      landmark.position.copy(toWorld(snowGlobe.studio))
      // Warm lights along the Studio's eaves, as on a house at Christmas: hung loosely, without posts.
      stringGarlands(world, eavesOf(studio), { withPosts: false, sag: 0.12 })
      // The warehouse, on the plaza, its doors turned to the Studio, standing back: its pile is in front of it.
      const [store, middle] = [toWorld(snowGlobe.warehouse), toWorld(snowGlobe.studio)]
      buildings.add('warehouse', warehouseAt(snowGlobe), Math.atan2(middle.x - store.x, middle.z - store.z) / SIXTH)
      // A fir garland swags across the warehouse's front, under its eaves, its door in the middle.
      {
        const front = copyOf('warehouse')
        front.position.copy(warehouseAt(snowGlobe))
        front.rotation.y = Math.atan2(middle.x - store.x, middle.z - store.z)
        const [left, right] = eavesOf(front, 0)
        // The ends of the two eaves on the side towards the chapel: the front.
        const near = (eave: THREE.Vector3[]) => eave.reduce((one, other) => (one.distanceTo(middle) < other.distanceTo(middle) ? one : other))
        const [one, other] = [near(left), near(right)]
        const outwards = middle.clone().sub(store).setY(0).normalize().multiplyScalar(0.06)
        hangFirGarland(world, one.clone().add(outwards).setY(one.y - 0.08), other.clone().add(outwards).setY(other.y - 0.08), 0.3)
      }
      // Each small square is one picture, turned to the street it opens on: a bench facing the street, firs behind
      // it, an old one or three young ones, and a lantern beside it. On the first square the one cat of the snow globe
      // sleeps on its barrels where the bench would be.
      snowGlobe.squares.forEach((square, nth) => {
        const at = toWorld(square)
        const kinds = DIRECTIONS.map((_, direction) => layout.tiles.get(keyOf(step(square, direction))) ?? 'grass')
        const street = sideOf(Math.max(0, kinds.findIndex((kind) => kind === 'road' || kind === 'plaza')))
        const along = new THREE.Vector3(-street.z, 0, street.x)
        const facing = Math.atan2(street.x, street.z) / SIXTH
        buildings.add(nth % 2 ? 'firtrio' : 'oldfir', at.clone().addScaledVector(street, -0.5).addScaledVector(along, 0.3), nth, 1.2)
        buildings.add(nth ? 'bench' : 'cat_on_barrels', at.clone().addScaledVector(street, -0.05).addScaledVector(along, -0.1), facing, nth ? YARD_SIZE : CAT_SIZE)
        const lantern = at.clone().addScaledVector(street, 0.1).addScaledVector(along, -0.62)
        buildings.add('lantern', lantern)
        lamps.push(lantern.clone().setY(at.y + LANTERN_HEIGHT))
        // A low hedge closes it on the sides no street leaves by, but towards a workshop, which has its own fence:
        // two sections at least, as any fence.
        const hedged = kinds.flatMap((kind, direction) => (['road', 'plaza', 'bridge'].includes(kind) || lots.has(keyOf(step(square, direction))) ? [] : [direction]))
        if (hedged.length >= FENCE_LEAST) for (const direction of hedged) buildings.add('fence_hedge', at.clone().addScaledVector(sideOf(direction), FENCE_OUT), direction)
      })
      // The plaza is the heart of the snow globe: a curb of pale stone runs round it, open to the streets and to the
      // doors that give on it.
      const kindOf = (hex: Hex) => layout.tiles.get(keyOf(hex)) ?? 'grass'
      const doorsOnPlaza = new Set([...snowGlobe.departments.values()].map(({ spot, gate }) => `${keyOf(gate)} ${keyOf(spot)}`))
      const isCurbed = (from: Hex, to: Hex) => !PLAZA_OPENS.includes(kindOf(to)) && !doorsOnPlaza.has(`${keyOf(from)} ${keyOf(to)}`)
      const paved = [...layout.tiles].filter(([, kind]) => kind === 'plaza').map(([key]) => hexOf(key))
      const edges = paved.flatMap((hex) => DIRECTIONS.flatMap((_, direction) => (isCurbed(hex, step(hex, direction)) ? [{ hex, direction }] : [])))
      for (const { geometry, material } of [CURB_STONE, CURB_BRASS]) {
        const curb = world.add(new THREE.InstancedMesh(geometry, material, edges.length))
        edges.forEach(({ hex, direction }, nth) => curb.setMatrixAt(nth, new THREE.Matrix4().makeRotationY(direction * SIXTH).setPosition(toWorld(hex).addScaledVector(sideOf(direction), 1))))
        curb.castShadow = curb.receiveShadow = true
      }
      // Two benches face the chapel from quiet corners of the plaza, where two lengths of curb meet: a corner that
      // points out of it, or one where the grass comes into it between two of its hexagons: with grass or lawn behind
      // it, never the lot of a workshop, which grows. Not by the warehouse, and
      // away from each other: where no two such corners are far apart, the second bench takes the next corner along,
      // so that every plaza has its pair. Behind each, on the grass, a fir of the snow globe: an old one, three young ones.
      const corners = neighbours(snowGlobe.studio)
        .filter((hex) => keyOf(hex) !== keyOf(snowGlobe.warehouse))
        .flatMap((hex) =>
          DIRECTIONS.flatMap((_, direction) => {
            const [one, other] = [step(hex, direction), step(hex, (direction + 1) % 6)]
            const isPaved = (each: Hex) => kindOf(each) === 'plaza'
            const isGreen = (each: Hex) => kindOf(each) === 'grass' || kindOf(each) === 'lawn'
            // Both lengths of curb that meet there: its own two, or its own and its neighbour's on the plaza.
            const isQuiet = isPaved(one) ? false : isPaved(other) ? keyOf(other) !== keyOf(snowGlobe.warehouse) && isCurbed(hex, one) && isCurbed(other, one) : isCurbed(hex, one) && isCurbed(hex, other)
            return isQuiet && isGreen(one) && (isPaved(other) || isGreen(other)) ? [toWorld(hex).addScaledVector(sideOf(direction + 0.5), HEX_REACH)] : []
          }),
        )
      const taken = [warehouseAt(snowGlobe)]
      for (const fir of ['oldfir', 'firtrio']) {
        // The corner furthest from the warehouse, then the one furthest from it and from the first.
        const clear = (corner: THREE.Vector3) => Math.min(...taken.map((thing) => thing.distanceTo(corner)))
        const corner = corners.sort((one, other) => clear(other) - clear(one))[0]
        if (!corner || clear(corner) < (taken.length > 1 ? SEATS_APART.least : SEATS_APART.wanted)) break
        taken.push(corner)
        const inwards = middle.clone().sub(corner).setY(0).normalize()
        buildings.add(fir, corner.clone().addScaledVector(inwards, -PLAZA_SEAT.firOut), taken.length, PLAZA_SEAT.fir)
        buildings.add('bench', corner.clone().addScaledVector(inwards, PLAZA_SEAT.benchIn), Math.atan2(inwards.x, inwards.z) / SIXTH, PLAZA_SEAT.bench)
      }
      // Garlands of lights round the plaza, from post to post at the corners of its curb, over the streets that leave
      // it: not over the warehouse nor the campfire, and no post against the warehouse's walls.
      const posts = DIRECTIONS.map((_, direction) => middle.clone().addScaledVector(sideOf(direction + 0.5), 2 * HEX_REACH))
      const isLit = (side: Hex) => ![snowGlobe.warehouse, snowGlobe.fire].some((hex) => keyOf(hex) === keyOf(side))
      const isFree = (post: THREE.Vector3) => post.distanceTo(warehouseAt(snowGlobe)) > GARLAND_CLEAR
      const garlands = DIRECTIONS.flatMap((_, direction): [THREE.Vector3, THREE.Vector3][] => {
        const span: [THREE.Vector3, THREE.Vector3] = [posts[(direction + 5) % 6], posts[direction]]
        return isLit(step(snowGlobe.studio, direction)) && span.every(isFree) ? [span] : []
      })
      stringGarlands(world, garlands)
      // Under the lights, bunting in the departments' colours, from the same posts.
      hangBunting(world, garlands, colours.map(({ color }) => color))
      const standing = posts.map((at) => ({ at, isStanding: garlands.flat().includes(at) }))
      // The landing pad, out of the snow globe: a disc of cream stone, a brass compass rose let into it, its windsock
      // on a pole at the edge, on the side away from the road: the piece has it to its east.
      const [pad, padRoad] = [toWorld(snowGlobe.pad.spot), toWorld(snowGlobe.pad.gate)]
      const landingPad: Shape = { name: 'landing_pad', at: pad, turn: Math.atan2(padRoad.z - pad.z, pad.x - padRoad.x), size: 1 }
      buildings.add(landingPad.name, pad, landingPad.turn / SIXTH)
      // The render farm is a quarry in the mountain: its back to the highest ground about it, into which its rock runs,
      // its yard open to the road that comes to it.
      const [farm, road] = [toWorld(snowGlobe.mill.spot), toWorld(snowGlobe.mill.gate)]
      const facing = road.clone().sub(farm).normalize()
      for (const beside of neighbours(snowGlobe.mill.spot).map((hex) => toWorld(hex))) facing.addScaledVector(beside.clone().sub(farm).setY(0), -beside.y)
      facing.setY(0).normalize()
      const quarry = world.add(new THREE.Group().add(copyOf('quarry'), windingWheel()))
      quarry.position.copy(farm).addScaledVector(facing, -QUARRY_BACK)
      quarry.rotation.y = Math.atan2(facing.x, facing.z)
      quarry.scale.setScalar(QUARRY_SCALE)
      ;[quarryAt, quarryTurn] = [quarry.position.clone(), quarry.rotation.y]
      // Its wheel winds the cage up, rests, and lets it down again: slowly, as clockwork.
      const wheel = quarry.getObjectByName('wheel')!
      let wound = 0
      world.onFrame((_seconds, delta) => {
        if (!isStill()) wound += delta * WINDING
        wheel.rotation.z = Math.cos(wound) * WHEEL_TURNS
      })

      // The open-air review, facing the Studio; the campfire and the canoe: asleep until the snow globe comes to life.
      const review = toWorld(snowGlobe.tent)
      const screen: Shape = { name: 'screen', at: review, turn: Math.atan2(middle.x - review.x, middle.z - review.z), size: REVIEW_SCALE }
      buildings.add(screen.name, review, screen.turn / SIXTH, REVIEW_SCALE)
      // Round its screen, red curtains on a carved frame, and benches.
      const curtains = world.add(new THREE.Group().add(copyOf('cinema').translateZ(-0.47)))
      curtains.position.copy(review)
      curtains.rotation.y = Math.atan2(middle.x - review.x, middle.z - review.z)
      curtains.scale.setScalar(REVIEW_SCALE)
      flames.push(world.add(flame(toWorld(snowGlobe.fire))))
      world.add(hearth()).position.copy(flames[0].position).setY(toWorld(snowGlobe.fire).y)
      // A little steam robot tends the campfire, as clockwork: a sixth of the way round the flame, a long rest, and on.
      // Kept still, it stands where it was.
      const robot = world.add(copyOf('robot'))
      const fire = flames[0].position
      let round = 0
      world.onFrame((_seconds, delta) => {
        if (!isStill()) round += delta / ROBOT_REST_S
        const angle = (Math.floor(round) + THREE.MathUtils.smoothstep(round % 1, 0, ROBOT_WALKS)) * SIXTH
        robot.position.set(fire.x + Math.cos(angle) * ROBOT_ROUND, toWorld(snowGlobe.fire).y, fire.z + Math.sin(angle) * ROBOT_ROUND)
        // Walking, it heads along its round; at rest, it has turned to the fire.
        robot.rotation.y = -angle - (Math.PI / 2) * THREE.MathUtils.smoothstep(round % 1, ROBOT_WALKS, ROBOT_WALKS + 0.1)
      })
      // The campfire lights the plaza: for good, so that the light of the scene, and its shaders, never change.
      world.add(new THREE.PointLight(0xff9a3c, 3, 5)).position.copy(toWorld(snowGlobe.fire, 0.5))
      digCanals(world, snowGlobe.canals, layout, [...snowGlobe.departments.values(), snowGlobe.mill, snowGlobe.pad])
      world.onFrame((seconds, delta) => {
        if (isStill()) return
        for (const fan of fans) fan.rotateOnAxis(fan.userData.axis, delta * (0.4 + windAt(seconds)))
      })
      const boat = world.add(copyOf('canoe'))
      boat.position.copy(toWorld(snowGlobe.dock.spot, WATER_LEVEL))
      // It lies along the river, as it will leave: the canoe is drawn lying west to east.
      const [mooring, next] = downriver(layout, snowGlobe.dock.spot, 2).map((hex) => toWorld(hex))
      if (next) boat.rotation.y = Math.atan2(mooring.z - next.z, next.x - mooring.x)
      // Larger than life, to be seen from the snowglobe.
      boat.scale.setScalar(CANOE_SCALE)
      // The boathouse on the bank beside it, where the lane ends: its door and its pier turned to the mooring, a
      // small light on its pier at night.
      const bank = toWorld(snowGlobe.boathouse)
      const toWater = toWorld(snowGlobe.dock.spot).sub(bank).setY(0).normalize()
      const boathouse: Shape = { name: 'boathouse', at: bank.clone().addScaledVector(toWater, BOATHOUSE_OUT), turn: Math.atan2(toWater.x, toWater.z), size: 1 }
      buildings.add(boathouse.name, boathouse.at, boathouse.turn / SIXTH)
      lamps.push(boathouse.at.clone().addScaledVector(toWater, 0.55).setY(bank.y + 0.3))

      site = { land: layout, snowGlobe, centre: dome.centre.clone().setY(GLOBE_HEART * dome.glass), width: GLOBE_ROOM * dome.glass, stage, sights: cascade ? sightsOf(cascade) : [], dome, workshops, canoe: boat, boathouse, chapel: { name: 'chapel', at: toWorld(snowGlobe.studio), turn: studioTurn(snowGlobe), size: STUDIO_SCALE }, quarry: { name: 'quarry', at: quarryAt.clone(), turn: quarryTurn, size: QUARRY_SCALE }, pad: landingPad, review: screen, posts: standing }
    }
    world.add(buildings.build())
    world.add(flags(colours))
    // At night the lanterns glow, and the campfire of the plaza: nothing glows that is not a flame.
    addLamps(world, [...lamps, toWorld(layout.snowGlobe.fire, 0.35)])
    world.onFrame((seconds) => {
      // A flame that breathes: two slow waves that never fall in step, no flicker.
      for (const each of flames) each.scale.y = 0.92 + 0.08 * Math.sin(seconds * 2.3 + each.position.x) + 0.05 * Math.sin(seconds * 3.7)
    })
  })
  return site
}

/**
 * The quarry is drawn this much larger than its piece, and stands this far back from the middle of its hexagon: its
 * yard opens on the road, the back of its rock is buried in the slopes that rise about it, and its peak stands over them.
 */
const QUARRY_SCALE = 1.35
const QUARRY_BACK = 0.65
/** How fast the winding wheel swings from one end of its run to the other, and how far it turns each way. */
const [WINDING, WHEEL_TURNS] = [0.25, 4]
/** Where the wheel turns on the quarry's headframe, and how wide it is. */
const [WHEEL_AT, WHEEL_RADIUS] = [new THREE.Vector3(0.03, 1.9, 0.05), 0.24]
const [WHEEL_BRASS, WHEEL_TIMBER] = [BRUSHED_BRASS, new THREE.MeshStandardMaterial({ color: 0x4a3524, flatShading: true })]
const WHEEL_RIM = new THREE.TorusGeometry(WHEEL_RADIUS, 0.022, 6, 24)
const WHEEL_HUB = new THREE.CylinderGeometry(0.05, 0.05, 0.07, 8).rotateX(Math.PI / 2)
const WHEEL_SPOKE = new THREE.BoxGeometry(0.03, 2 * WHEEL_RADIUS, 0.025)

/** The winding wheel of the quarry: a brass rim and hub, three dark timber spokes right across. It turns about z, under the name `wheel`. */
function windingWheel(): THREE.Group {
  const spokes = [0, 1, 2].map((nth) => new THREE.Mesh(WHEEL_SPOKE, WHEEL_TIMBER).rotateZ((nth * Math.PI) / 3))
  const wheel = new THREE.Group().add(new THREE.Mesh(WHEEL_RIM, WHEEL_BRASS), new THREE.Mesh(WHEEL_HUB, WHEEL_BRASS), ...spokes)
  for (const part of wheel.children) part.castShadow = true
  wheel.position.copy(WHEEL_AT)
  return Object.assign(wheel, { name: 'wheel' })
}
