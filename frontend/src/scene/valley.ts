import Phaser from 'phaser'
import { toScreen } from '../art/iso'
import { createTextures } from '../art/textures'
import type { Project } from '../ayon/api'
import { showPlaque } from '../hud/hud'
import { layoutValley, valleyGround, type Spot } from '../model/layout'
import { enablePanZoom, isClick } from './camera'
import { addLabel, layGround, place, plantForest } from './scenery'

/** Tiles of forest around the outermost villages. */
const MARGIN = 12
/** Pixels of forest kept in view on each side of the villages when the valley opens. */
const VIEW_MARGIN = 300
const VILLAGE_ROOF = 0xb5533c

/** The studio: a valley where every project is a village by a river. */
export class ValleyScene extends Phaser.Scene {
  constructor() {
    super('valley')
  }

  create() {
    createTextures(this)
    const projects: Project[] = this.registry.get('projects')
    const villages = layoutValley(projects.length)

    // The map is the rectangle around all villages, or around the origin in an empty valley.
    const [xs, ys] = [villages.map((spot) => spot.x), villages.map((spot) => spot.y)]
    const from = { x: Math.min(0, ...xs) - MARGIN, y: Math.min(0, ...ys) - MARGIN }
    const to = { x: Math.max(0, ...xs) + MARGIN, y: Math.max(0, ...ys) + MARGIN }

    layGround(this, from, to, valleyGround)
    plantForest(this, from, to, valleyGround, villages)
    projects.forEach((project, index) => this.addVillage(project, villages[index]))

    const centre = toScreen({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 })
    const width = toScreen({ x: to.x - MARGIN, y: from.y + MARGIN }).x - toScreen({ x: from.x + MARGIN, y: to.y - MARGIN }).x
    enablePanZoom(this, centre, width + 2 * VIEW_MARGIN)
    showPlaque(projects.length ? 'The Valley' : 'The Valley: no village yet')
  }

  /** A village seen from afar: a cabin and its name. Click to enter. */
  private addVillage(project: Project, spot: Spot) {
    const cabin = place(this, spot, 'cabin')
    place(this, spot, 'cabin-roof').setTint(VILLAGE_ROOF)
    addLabel(this, cabin, project.name)

    cabin.setInteractive({ useHandCursor: true })
    cabin.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (isClick(pointer)) this.scene.start('village', { project: project.name })
    })
  }
}
