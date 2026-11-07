import Phaser from 'phaser'
import { drawGround, toScreen } from '../art/iso'
import { createTextures } from '../art/textures'
import type { Project } from '../ayon/api'
import { showPlaque } from '../hud/hud'
import { layoutValley, valleyGround, type Spot } from '../model/layout'
import { enablePanZoom, frame, isClick } from './camera'
import { addLabel, place, plantForest } from './scenery'

/** Tiles of forest around the villages. */
const MARGIN = 9
const VILLAGE_ROOF = 0xb5533c

/** The studio: a valley where every project is a village by the river. */
export class ValleyScene extends Phaser.Scene {
  constructor() {
    super('valley')
  }

  create() {
    if (!this.textures.exists('cabin')) createTextures(this)
    const projects: Project[] = this.registry.get('projects')
    const villages = layoutValley(projects.length)
    const [first, last] = [villages[0] ?? { x: 0, y: 0 }, villages.at(-1) ?? { x: 0, y: 0 }]

    const from = { x: first.x - MARGIN, y: -MARGIN - 5 }
    const to = { x: last.x + MARGIN, y: MARGIN + 5 }
    drawGround(this.add.graphics(), from, to, valleyGround)
    plantForest(this, from, to, (spot) => valleyGround(spot) === 'grass', villages)
    projects.forEach((project, index) => this.addVillage(project, villages[index]))

    enablePanZoom(this)
    const [left, right] = [toScreen(first), toScreen(last)]
    frame(this, { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 }, right.x - left.x + 600)
    showPlaque(projects.length ? 'The Valley' : 'The Valley: no village yet')
  }

  /** A village seen from afar: a cabin and its name. Click to enter. */
  private addVillage(project: Project, spot: Spot) {
    const cabin = place(this, spot, 'cabin')
    place(this, spot, 'cabin-roof').setTint(VILLAGE_ROOF)
    addLabel(this, spot, project.name)

    cabin.setInteractive({ useHandCursor: true })
    cabin.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (isClick(pointer)) this.scene.start('village', { project: project.name })
    })
  }
}
