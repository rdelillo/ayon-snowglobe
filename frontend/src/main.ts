import { loadKit } from './art/kit'
import { fetchActiveProjects } from './ayon/api'
import { waitForSession } from './ayon/session'
import { darkness } from './model/time'
import { showValley } from './scene/valley'
import { VillageView } from './scene/village'
import { World } from './scene/world'

/** The village shows one day: start afresh at midnight. Tabs reload a few minutes apart. */
function reloadTomorrow() {
  const midnight = new Date().setHours(24, 0, 0, 0)
  setTimeout(() => window.location.reload(), midnight - Date.now() + Math.random() * 300_000)
}

/** The light follows the real time of day. */
function followDaylight(world: World) {
  const update = () => {
    const now = new Date()
    world.darkness = darkness(now.getHours() + now.getMinutes() / 60)
  }
  update()
  setInterval(update, 60_000)
}

async function start() {
  const session = await waitForSession()
  const [projects] = await Promise.all([fetchActiveProjects(session), loadKit()])
  const world = new World(document.getElementById('game')!)

  // The two views of the game: each takes the place of the other.
  const openValley = (cameFrom?: string) => {
    world.clear()
    showValley(world, projects, cameFrom, openVillage)
  }
  const openVillage = (project: string) => {
    world.clear()
    new VillageView(world, session, project, () => openValley(project))
  }
  openValley()
  reloadTomorrow()
  followDaylight(world)
}

start().catch((error: Error) => {
  document.getElementById('game')!.textContent = `The village could not load: ${error.message}`
})
