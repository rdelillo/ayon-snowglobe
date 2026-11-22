import { loadKit, setSnow, toWorld } from './art/kit'
import { loadRodin } from './art/rodin'
import { fetchProject } from './ayon/api'
import { waitForSession } from './ayon/session'
import { offerSnow } from './hud/hud'
import { darkness, hourOf } from './model/time'
import type { Span } from './model/span'
import { addMist } from './scene/sky'
import { buildSite } from './scene/site'
import { VillageLife } from './scene/village'
import { World } from './scene/world'
import { greySmoke } from './scene/trimmings'

/**
 * The village shows one day: start afresh at midnight. Tabs reload a few minutes apart.
 * Looked at twice a minute rather than timed once: a computer that slept through midnight wakes on the right day.
 */
function reloadTomorrow() {
  const reloadAt = new Date().setHours(24, 0, 0, 0) + Math.random() * 300_000
  // Not under someone writing a comment: the next look, half a minute later, will do.
  const isWriting = () => [...document.querySelectorAll('textarea')].some((text) => text.value.trim() !== '')
  setInterval(() => Date.now() > reloadAt && !isWriting() && window.location.reload(), 30_000)
}

/** The light follows the real time of day, except while the village replays its day. */
function followDaylight(world: World) {
  const update = () => {
    if (!world.isLightHeld) world.darkness = darkness(hourOf(Date.now()))
  }
  update()
  setInterval(update, 60_000)
}

/** The tab of a project shows its village. */
async function start() {
  const session = await waitForSession()
  // The pack first, then our own pieces, some of which take the place of the pack's.
  const [project] = await Promise.all([fetchProject(session, session.projectName), loadKit().then(loadRodin)])
  const world = new World(document.getElementById('game')!)
  const site = buildSite(world, project)
  // Around the village, a sea of mist: the edge of the map is out of sight. Laid once, as the map is.
  world.keep(() => addMist(world, toWorld(site.village.church), site.radius))
  const show = (span: Span) => {
    // Another span: the same village, over another stretch of time.
    new VillageLife(world, session, project, site, span, (next) => {
      world.clear()
      show(next)
    })
  }
  show('live')
  reloadTomorrow()
  followDaylight(world)
  offerSnow((isSnowy) => {
    setSnow(isSnowy)
    world.isSnowing = isSnowy
    greySmoke(isSnowy)
  })
  // Only once everything is there: until then, this is also where a failure is told.
  document.getElementById('loading')!.remove()
  // The village opens as a game does on its map: the camera comes down over it, on the side the warehouse's doors open
  // to, the chapel's, so that the warehouse is seen from the front.
  world.lookFrom(toWorld(site.village.church).sub(toWorld(site.village.warehouse)))
  world.arrive(site.stage.centre, site.stage.width, site.width)
}

start().catch((error: Error) => {
  document.querySelector('#loading span')!.textContent = `The village could not load: ${error.message}`
  // Nothing is loading any more: the wheel stops.
  document.getElementById('loading')!.classList.add('failed')
})
