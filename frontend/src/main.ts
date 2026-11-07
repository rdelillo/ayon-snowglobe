import Phaser from 'phaser'
import { fetchActiveProjects, fetchBuildings } from './ayon/api'
import { followVillage } from './ayon/follow'
import { waitForSession } from './ayon/session'
import type { Village } from './model/village'

/** Step 1 placeholder: the first village as text, updated live. */
class VillageScene extends Phaser.Scene {
  private report?: Phaser.GameObjects.Text

  constructor(private readonly village: Village) {
    super('village')
  }

  create() {
    this.report = this.add.text(32, 32, '', { fontFamily: 'sans-serif', fontSize: '18px', color: '#f4e9c8' })
    this.refresh()
  }

  refresh() {
    const { project, buildings, publishes } = this.village
    const latest = publishes.slice(-12).reverse()
    this.report?.setText([
      `Village: ${project}`,
      '',
      `Buildings: ${buildings.map((building) => `${building.taskType} (${building.taskCount})`).join(', ')}`,
      '',
      `Crates today: ${publishes.length}`,
      ...latest.map(
        (publish) =>
          `${new Date(publish.publishedAt).toLocaleTimeString()}  ${publish.author}  ` +
          `${publish.taskType ?? 'no task'} -> ${publish.folderPath}/${publish.product} v${publish.version}  [${publish.status}]`,
      ),
    ])
  }
}

function startOfToday(): number {
  return new Date().setHours(0, 0, 0, 0)
}

/** The village shows one day: start afresh at midnight. Tabs reload a few minutes apart. */
function reloadTomorrow() {
  const midnight = startOfToday() + 24 * 3_600_000
  setTimeout(() => window.location.reload(), midnight - Date.now() + Math.random() * 300_000)
}

async function start() {
  const session = await waitForSession()
  const [project] = await fetchActiveProjects(session)
  if (!project) throw new Error('you have no project yet')

  const village: Village = {
    project: project.name,
    since: startOfToday(),
    buildings: await fetchBuildings(session, project.name),
    publishes: [],
  }
  const scene = new VillageScene(village)
  followVillage(session, village, () => scene.refresh())
  reloadTomorrow()

  new Phaser.Game({
    parent: 'game',
    transparent: true,
    scale: { mode: Phaser.Scale.RESIZE },
    scene,
  })
}

start().catch((error: Error) => {
  document.getElementById('game')!.textContent = `The village could not load: ${error.message}`
})
