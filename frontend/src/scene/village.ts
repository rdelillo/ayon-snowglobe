import Phaser from 'phaser'
import { toScreen } from '../art/iso'
import { fetchBuildings } from '../ayon/api'
import { followVillage } from '../ayon/follow'
import type { Session } from '../ayon/session'
import { showPlaque } from '../hud/hud'
import { layoutVillage, villageGround, type Spot } from '../model/layout'
import type { Building, Village } from '../model/village'
import { enablePanZoom } from './camera'
import { addLabel, layGround, place, plantForest } from './scenery'

const CHURCH: Spot = { x: 0, y: 0 }
/** The middle of the ground the church occupies: with its door, what the forest keeps away from. */
const CHURCH_MIDDLE: Spot = { x: -1.5, y: -1.5 }

/** One project: a building per department around the church, by the river. */
export class VillageScene extends Phaser.Scene {
  constructor() {
    super('village')
  }

  create({ project }: { project: string }) {
    const session: Session = this.registry.get('session')
    let left = false
    this.events.once('shutdown', () => (left = true))
    this.showPlaque(project)

    fetchBuildings(session, project).then(
      (buildings) => {
        if (left) return
        const village: Village = { project, since: new Date().setHours(0, 0, 0, 0), buildings, publishes: [] }
        this.build(buildings)
        const stop = followVillage(session, village, () => this.showPlaque(project, village.publishes.length))
        this.events.once('shutdown', stop)
      },
      (error: Error) => {
        if (!left) this.showPlaque(`${project} could not load: ${error.message}`)
      },
    )
  }

  private showPlaque(title: string, crates?: number) {
    const count = crates === undefined ? '' : ` · ${crates} crates today`
    showPlaque(title + count, { label: 'Valley', onClick: () => this.scene.start('valley') })
  }

  private build(buildings: Building[]) {
    const layout = layoutVillage(buildings.map((building) => building.taskType))
    const [from, to] = [{ x: -layout.radius, y: -layout.radius }, { x: layout.radius, y: layout.radius }]
    const groundAt = (spot: Spot) => villageGround(layout, spot)

    layGround(this, from, to, groundAt)
    plantForest(this, from, to, groundAt, [CHURCH, CHURCH_MIDDLE, ...layout.buildings.values()])
    // Three quarters of the map's width: the buildings, without the far corners of the forest.
    enablePanZoom(this, toScreen(CHURCH), (toScreen({ x: to.x, y: from.y }).x - toScreen({ x: from.x, y: to.y }).x) * 0.75)

    place(this, CHURCH, 'church')
    for (const building of buildings) {
      const spot = layout.buildings.get(building.taskType)!
      const cabin = place(this, spot, 'cabin')
      // The roof wears the colour AYON gives the task type.
      place(this, spot, 'cabin-roof').setTint(Phaser.Display.Color.HexStringToColor(building.color).color)
      addLabel(this, cabin, building.taskType)
    }
  }
}
