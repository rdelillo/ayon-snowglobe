import Phaser from 'phaser'
import { drawGround, toScreen } from '../art/iso'
import { fetchBuildings } from '../ayon/api'
import { followVillage } from '../ayon/follow'
import type { Session } from '../ayon/session'
import { showPlaque } from '../hud/hud'
import { layoutVillage, villageGround, type Spot } from '../model/layout'
import type { Building, Village } from '../model/village'
import { enablePanZoom, frame } from './camera'
import { addLabel, place, plantForest } from './scenery'

const CHURCH: Spot = { x: 0, y: 0 }

/** One project: a building per department around the church, by the river. */
export class VillageScene extends Phaser.Scene {
  constructor() {
    super('village')
  }

  create({ project }: { project: string }) {
    const session: Session = this.registry.get('session')
    enablePanZoom(this)
    this.showPlaque(project)

    fetchBuildings(session, project)
      .then((buildings) => {
        if (!this.scene.isActive()) return // the player already went back to the valley
        const village: Village = { project, since: new Date().setHours(0, 0, 0, 0), buildings, publishes: [] }
        this.build(buildings)
        const stop = followVillage(session, village, () => this.showPlaque(project, village.publishes.length))
        this.events.once('shutdown', stop)
      })
      .catch((error: Error) => this.showPlaque(`${project} could not load: ${error.message}`))
  }

  private showPlaque(title: string, crates?: number) {
    const count = crates === undefined ? '' : ` · ${crates} crates today`
    showPlaque(title + count, { label: 'Valley', onClick: () => this.scene.start('valley') })
  }

  private build(buildings: Building[]) {
    const layout = layoutVillage(buildings.map((building) => building.taskType))
    const [from, to] = [{ x: -layout.radius, y: -layout.radius }, { x: layout.radius, y: layout.radius }]
    const groundAt = (spot: Spot) => villageGround(layout, spot)

    drawGround(this.add.graphics(), from, to, groundAt)
    plantForest(this, from, to, (spot) => groundAt(spot) === 'grass', [CHURCH, ...layout.buildings.values()])
    frame(this, toScreen(CHURCH), layout.radius * 96)

    place(this, CHURCH, 'church')
    for (const building of buildings) {
      const spot = layout.buildings.get(building.taskType)!
      place(this, spot, 'cabin')
      // The roof wears the colour AYON gives the task type.
      place(this, spot, 'cabin-roof').setTint(Phaser.Display.Color.HexStringToColor(building.color).color)
      addLabel(this, spot, building.taskType)
    }
  }
}
