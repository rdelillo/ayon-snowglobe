import { loadKit, setSnow } from './art/kit'
import { fetchActiveProjects } from './ayon/api'
import { waitForSession } from './ayon/session'
import { offerSnow, showPlaque } from './hud/hud'
import { darkness } from './model/time'
import { buildValley, siteAt, type Site } from './scene/valley'
import { VillageLife } from './scene/village'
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
  const valley = buildValley(world, projects)

  // The player is either over the valley, where a click on a village dives into it, or in a village.
  const overValley = () => {
    showPlaque(projects.length ? 'The Valley' : 'The Valley: no village yet')
    world.pick = (point) => {
      const site = siteAt(valley, point)
      return site && { hint: `${projects[valley.sites.indexOf(site)].name} · click to enter`, at: site.centre, reach: site.width / 4, onClick: () => enter(site) }
    }
  }
  const enter = (site: Site) => {
    world.pick = () => undefined
    world.travelTo(site.stage.centre, site.stage.width)
    new VillageLife(world, session, projects[valley.sites.indexOf(site)], valley.layout, site, () => {
      world.clear()
      world.travelTo(valley.centre, valley.width)
      overValley()
    })
  }
  world.frame(valley.centre, valley.width)
  overValley()
  reloadTomorrow()
  followDaylight(world)
  offerSnow((isSnowy) => {
    setSnow(isSnowy)
    world.isSnowing = isSnowy
  })
  // Only once everything is there: until then, this is also where a failure is told.
  document.getElementById('loading')!.remove()
}

start().catch((error: Error) => {
  document.getElementById('loading')!.textContent = `The village could not load: ${error.message}`
})
