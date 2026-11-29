import { loadKit, setSnow } from './art/kit'
import { loadRodin } from './art/rodin'
import { fetchProject } from './ayon/api'
import { isViewer, waitForSession } from './ayon/session'
import { offerCinema, offerLight, offerSnow, showWelcome } from './hud/hud'
import { hourOf } from './model/time'
import type { Span } from './model/span'
import { arrivalSide, buildSite } from './scene/site'
import { SnowGlobeLife } from './scene/snowglobe'
import { canDraw, World } from './scene/world'
import { Director } from './scene/director'
import { greySmoke } from './scene/trimmings'

// The page's entry: waits for AYON's session, loads the 3D models, builds the project's site (scene/site.ts), then
// brings it to life (scene/snowglobe.ts). What cannot be drawn or loaded is said in place of the loading picture.

/**
 * The snow globe shows one day: start afresh at midnight. Tabs reload a few minutes apart.
 * Looked at twice a minute rather than timed once: a computer that slept through midnight wakes on the right day.
 */
function reloadTomorrow() {
  const reloadAt = new Date().setHours(24, 0, 0, 0) + Math.random() * 300_000
  // Not under someone writing a comment: the next look, half a minute later, will do.
  const isWriting = () => [...document.querySelectorAll('textarea')].some((text) => text.value.trim() !== '')
  setInterval(() => Date.now() > reloadAt && !isWriting() && window.location.reload(), 30_000)
}

/** The light follows the real time of day, except while the snow globe replays its day. */
function followDaylight(world: World) {
  const update = () => {
    if (!world.isLightHeld) world.setHour(hourOf(Date.now()))
  }
  // Live, day or night, as the player picked: told at once, and at each pick.
  offerLight((mode) => {
    world.setLightMode(mode)
    update()
  })
  setInterval(update, 60_000)
}

/**
 * The keys are the snow globe's while the pointer is over it, without a click first: in AYON the page is a frame inside
 * another, which otherwise keeps the keyboard (and L opens AYON's own panel of links). Not from under someone writing
 * in AYON's page, nor when the browser itself is not in front.
 */
function takeKeys() {
  if (document.hasFocus()) return
  try {
    const outside = window.top && window.top !== window ? window.top.document : undefined
    if (!outside?.hasFocus()) return
    const busy: Element | null = outside.activeElement
    if (busy instanceof Element && ((busy as HTMLElement).isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(busy.tagName))) return
    window.focus()
  } catch {
    // Another site's page around this one: its keyboard is its own.
  }
}

/** Said in place of the snow globe where the browser cannot draw it. */
const NO_DRAWING = 'The snow globe cannot be drawn here: this browser has no WebGL 2, or its graphics acceleration is turned off. Try another browser, or turn hardware acceleration on in its settings.'

/** The tab of a project shows its snowglobe. */
async function start() {
  // Said at once, before anything is fetched.
  if (!canDraw()) throw new Error(NO_DRAWING)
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
  const world = (() => {
    try {
      return new World(document.getElementById('game')!)
    } catch {
      // The browser has WebGL 2 and still gives nothing to draw on, as when it has lost its graphics too often.
      throw new Error(NO_DRAWING)
    }
  })()
  const site = buildSite(world, project)
  // The player looks about under the glass, no further.
  world.ground = { centre: site.dome.centre, reach: site.dome.ground }
  const show = (span: Span) => {
    // Another span: the same snow globe, over another stretch of time.
    new SnowGlobeLife(world, session, project, site, span, (next) => {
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
  // The snow globe opens on its snow globe, seen whole from outside; then the camera comes down through the glass into the
  // snow globe, on the side the warehouse's doors open to, the chapel's, so that the warehouse is seen from the front.
  world.lookFrom(arrivalSide(site.snowGlobe))
  // As the camera lands the snow globe is the player's, without a click: said once, and the keys are the snow globe's too.
  world.onHandOver = () => {
    showWelcome()
    takeKeys()
  }
  // Also as it moves over the map: the keyboard may have gone back to AYON's page while the pointer stayed here.
  for (const doing of ['pointerenter', 'pointermove']) document.addEventListener(doing, takeKeys, true)
  // It steps back a little, so that it holds more of the cascade across the river: the snow globe stays in the middle.
  site.stage = world.holding(site.stage, site.sights)
  world.arrive(site.stage.centre, site.stage.width, site.width, site.centre)
  // The cinematic mode, remembered from the last visit, takes over once the camera has landed.
  const director = new Director(world)
  director.onChange = offerCinema((isOn) => director.set(isOn))
}

start().catch((error: Error) => {
  // Refused, from viewer.py: the key it was given is the likely cause.
  const hint = isViewer && /40[13]/.test(error.message) ? ' (check the API key given to viewer.py)' : ''
  document.querySelector('#loading span')!.textContent = error.message === NO_DRAWING ? NO_DRAWING : `The snow globe could not load: ${error.message}${hint}`
  // Nothing is loading any more: the wheel stops.
  document.getElementById('loading')!.classList.add('failed')
})
