import Phaser from 'phaser'
import { toScreen } from '../art/iso'
import { createTextures, loadTextures } from '../art/textures'
import type { Project } from '../ayon/api'
import { showPlaque } from '../hud/hud'
import { HAMLET, layoutValley, type Spot } from '../model/layout'
import { addNight, addWind } from './atmosphere'
import { arriveFrom, enablePanZoom, onClick, zoomInto } from './camera'
import { addLabel, growWilderness, layGround, place } from './scenery'

/** Share of the map's width in view when the valley opens: the villages, without the far corners of the forest. */
const IN_VIEW = 0.8
/** The houses of every village seen from afar, in the order of `HAMLET`. */
const HOUSES = ['house-wood', 'house-blue', 'house-green']

/** The studio: a valley where every project is a village by a river. */
export class ValleyScene extends Phaser.Scene {
  constructor() {
    super('valley')
  }

  preload() {
    loadTextures(this)
  }

  /** `from` is the village the player comes back from, if any: the view pulls away from it. */
  create({ from }: { from?: string }) {
    createTextures(this)
    const projects: Project[] = this.registry.get('projects')
    const layout = layoutValley(projects.length)

    layGround(this, layout)
    addWind(this, layout, growWilderness(this, layout))
    addNight(this, layout, layout.villages.map(toScreen))
    projects.forEach((project, index) => this.addVillage(project, layout.villages[index]))

    const centre = toScreen({ x: (layout.from.x + layout.to.x) / 2, y: (layout.from.y + layout.to.y) / 2 })
    const width = toScreen({ x: layout.to.x, y: layout.from.y }).x - toScreen({ x: layout.from.x, y: layout.to.y }).x
    enablePanZoom(this, centre, width * IN_VIEW)
    const cameFrom = layout.villages[projects.findIndex((project) => project.name === from)]
    if (cameFrom) arriveFrom(this, toScreen(cameFrom), 'close')
    showPlaque(projects.length ? 'The Valley' : 'The Valley: no village yet')
  }

  /** A village seen from afar: its church and a few houses. Click to dive into it. */
  private addVillage(project: Project, church: Spot) {
    const steeple = place(this, church, 'tower-red')
    const houses = HAMLET.map((house, index) => place(this, { x: church.x + house.x, y: church.y + house.y }, HOUSES[index]))
    addLabel(this, steeple, project.name)

    const enter = () => zoomInto(this, toScreen(church), () => this.scene.start('village', { project: project.name }))
    for (const picture of [steeple, ...houses]) onClick(picture, enter)
  }
}
