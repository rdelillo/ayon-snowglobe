import { loadKit, setSnow } from './art/kit'
import { loadRodin } from './art/rodin'
import { fetchProject } from './ayon/api'
import { isViewer, waitForSession } from './ayon/session'
import { offerCinema, offerLight, offerSnow } from './hud/hud'
import { hourOf, lightAt, setLightMode } from './model/time'
import type { Span } from './model/span'
import { arrivalSide, buildSite } from './scene/site'
import { VillageLife } from './scene/village'
import { World } from './scene/world'
import { Director } from './scene/director'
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
    if (!world.isLightHeld) world.darkness = lightAt(hourOf(Date.now()))
  }
  // Live, day or night, as the player picked: told at once, and at each pick.
  offerLight((mode) => {
    setLightMode(mode)
    update()
  })
  setInterval(update, 60_000)
}

/** The tab of a project shows its village. */
async function start() {
  const session = await waitForSession()
  // The pack first, then our own pieces, some of which take the place of the pack's.
  // The globe is drawn as they come: the pack is a fifth of the way, our pieces the rest.
  const loading = document.getElementById('loading')!
  const drawn = (share: number) => loading.style.setProperty('--drawn', String(share))
  drawn(0.04)
  const [project] = await Promise.all([
    fetchProject(session, session.projectName),
    loadKit().then(() => {
      drawn(0.2)
      return loadRodin((share) => drawn(0.2 + 0.8 * share))
    }),
  ])
  drawn(1)
  loading.classList.add('drawn')
  const world = new World(document.getElementById('game')!)
  const site = buildSite(world, project)
  // The player looks about under the glass, no further.
  world.ground = { centre: site.dome.centre, reach: site.dome.ground }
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
  // Only once everything is there: until then, this is also where a failure is told. The drawing fades into the globe.
  loading.classList.add('gone')
  setTimeout(() => loading.remove(), 1200)
  // The village opens on its snow globe, seen whole from outside; then the camera comes down through the glass into the
  // village, on the side the warehouse's doors open to, the chapel's, so that the warehouse is seen from the front.
  world.lookFrom(arrivalSide(site.village))
  // It steps back a little, so that it holds more of the cascade across the river: the village stays in the middle.
  site.stage = world.holding(site.stage, site.sights)
  world.arrive(site.stage.centre, site.stage.width, site.width, site.centre)
  // The cinematic mode, remembered from the last visit, takes over once the camera has landed.
  const director = new Director(world)
  director.onChange = offerCinema((isOn) => director.set(isOn))
}

start().catch((error: Error) => {
  // Refused, from viewer.py: the key it was given is the likely cause.
  const hint = isViewer && /40[13]/.test(error.message) ? ' (check the API key given to viewer.py)' : ''
  document.querySelector('#loading span')!.textContent = `The village could not load: ${error.message}${hint}`
  // Nothing is loading any more: the wheel stops.
  document.getElementById('loading')!.classList.add('failed')
})
