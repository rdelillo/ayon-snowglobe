import { loadKit, setSnow, toWorld } from './art/kit'
import { fetchActiveProjects } from './ayon/api'
import { CREATED } from './ayon/follow'
import { listen } from './ayon/live'
import { waitForSession } from './ayon/session'
import { offerSnow, showPlaque } from './hud/hud'
import { darkness } from './model/time'
import { buildValley, siteAt, type Site } from './scene/valley'
import { VillageLife } from './scene/village'
import { World } from './scene/world'

/** A publish seen from the valley rises in this colour. */
const VALLEY_GOLD = '#ffd75e'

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

  // The valley is alive: every publish of the studio rises from its village. Live events cost AYON no request.
  const published = new Map<Site, number>()
  let visited: Site | undefined
  listen(session, undefined, [CREATED], {
    onOpen: () => {},
    onEvent: ({ project }) => {
      const site = valley.sites[projects.findIndex(({ name }) => name === project)]
      if (!site) return
      published.set(site, (published.get(site) ?? 0) + 1)
      // The village the player is in shows its own presents.
      if (site !== visited && !document.hidden) world.float('+1', toWorld(site.village.church, 4), VALLEY_GOLD)
    },
  })

  // The player is either over the valley, where a click on a village dives into it, or in a village.
  const overValley = () => {
    visited = undefined
    showPlaque(projects.length ? 'The Valley' : 'The Valley: no village yet')
    world.pick = (point) => {
      const site = siteAt(valley, point)
      if (!site) return undefined
      const news = published.has(site) ? ` · ${published.get(site)} published since you arrived` : ''
      return { hint: `${projects[valley.sites.indexOf(site)].name}${news} · click to enter`, at: site.centre, reach: site.width / 4, onClick: () => enter(site) }
    }
  }
  const enter = (site: Site) => {
    visited = site
    world.pick = () => undefined
    world.travelTo(site.stage.centre, site.stage.width, site.width)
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
