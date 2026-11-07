import { copyOf, toWorld } from '../art/kit'
import type { Project } from '../ayon/api'
import { showPlaque } from '../hud/hud'
import { HAMLET, layoutValley, type Hex } from '../model/layout'
import { boundsOf, layLand } from './ground'
import { addSky } from './sky'
import type { World } from './world'

/** The width of map in view when the valley opens: all of it, or this much of a small one. */
const SMALLEST_VIEW = 44
/** The width of map in view at the end of the dive into a village: its church and houses. */
const CLOSE_UP = 9
/** The houses of every village seen from afar, in the order of `HAMLET`. */
const HOUSES = ['building_home_A_red', 'building_home_B_yellow']

/**
 * The studio: a valley where every project is a village by a river.
 * `cameFrom` is the village the player comes back from, if any: the view pulls away from it.
 * `onEnter` takes the player into a village.
 */
export function showValley(world: World, projects: Project[], cameFrom: string | undefined, onEnter: (project: string) => void) {
  const layout = layoutValley(projects.length)
  layLand(world, layout)
  addSky(world, layout, layout.villages.map((church) => toWorld(church, 0.6)))

  projects.forEach((project, index) => {
    const church = layout.villages[index]
    // A village seen from afar: its church and two houses. Click any of them to dive into it.
    const spots: [string, Hex][] = [['building_church_blue', church], ...HAMLET.map((house, nth): [string, Hex] => [HOUSES[nth], { q: church.q + house.q, r: church.r + house.r }])]
    for (const [name, spot] of spots) {
      const building = world.add(copyOf(name))
      building.position.copy(toWorld(spot))
      world.onClick(building, () => world.travelTo(toWorld(church), CLOSE_UP, () => onEnter(project.name)))
    }
    world.label(project.name, toWorld(church, 2))
  })

  const { min, max } = boundsOf(layout)
  const width = Math.max(SMALLEST_VIEW, max.x - min.x)
  world.frame(min.clone().lerp(max, 0.5).setY(0), width)
  const left = layout.villages[projects.findIndex((project) => project.name === cameFrom)]
  if (left) world.arriveFrom(toWorld(left), CLOSE_UP / width)
  showPlaque(projects.length ? 'The Valley' : 'The Valley: no village yet')
}
