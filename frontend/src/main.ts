import { GOLD } from './art/figures'
import { loadKit, setSnow, toWorld } from './art/kit'
import { fetchActiveProjects } from './ayon/api'
import { CREATED } from './ayon/follow'
import { listen } from './ayon/live'
import { waitForSession } from './ayon/session'
import { offerPhoto, offerSnow, showPlaque } from './hud/hud'
import { versions } from './hud/sign'
import { recall, store, stored } from './memory'
import { isModified, isTyping } from './hud/keys'
import { darkness, hourAt, hourOf } from './model/time'
import { SMOKE_WINDOW_MS } from './model/village'
import type { Span } from './model/span'
import { addMist } from './scene/sky'
import { buildValley, siteAt, type Site } from './scene/valley'
import { VillageLife } from './scene/village'
import { World } from './scene/world'
import { Chimneys, greySmoke } from './scene/trimmings'

/** A version created, seen from the valley, rises haloed with this colour. */
/** Seen from the valley, a village smokes with the versions created there in the last hour: this many make the thickest smoke. */
const THICKEST = 20
/** How large the smoke of a village is drawn, seen from the sky. */
const VALLEY_SMOKE = 3
/** How long the village just left keeps its name in gold, back over the valley. */
const LEFT_GLOW_MS = 6000
/** Whether this tab is touring the valley, kept for the tab. */
const TOUR_KEY = 'village-tour'
/** A tour of the valley stays this long in each village, pausing this long on the way in and out. */
const [TOUR_VILLAGE_MS, TOUR_PAUSE_MS] = [3 * 60_000, 4000]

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

/** Which village this tab is in, kept for as long as the tab is open: a reload goes back into it. */
const VISITED_KEY = 'village-in'
const keepVisited = (project: string | undefined) => store(VISITED_KEY, project, true)
const visitedBefore = () => stored(VISITED_KEY, true)

/** The light follows the real time of day, except while a village replays its day. */
function followDaylight(world: World) {
  const update = () => {
    if (!world.isLightHeld) world.darkness = darkness(hourOf(Date.now()))
  }
  update()
  setInterval(update, 60_000)
}

async function start() {
  const session = await waitForSession()
  const [projects] = await Promise.all([fetchActiveProjects(session), loadKit()])
  const world = new World(document.getElementById('game')!)
  const valley = buildValley(world, projects)

  // The valley is alive: every version created in the studio rises from its village. Live events cost AYON no request.
  const siteOf = new Map(valley.sites.map((site) => [site.project.name, site]))
  /** For each village, how many versions were created, and since when they are counted. */
  const created = new Map<Site, { count: number; since: string }>()
  /** When the connection opened. */
  let since = ''
  /** What the browser remembers of the villages seen today, as last read. */
  let seen = recall()
  let visited: Site | undefined
  /** When each version was created in each village, since the page opened: the smoke of the last hour. */
  const lately = new Map<Site, number[]>()
  let smoke: Chimneys | undefined
  /** Each village smokes as thick as it was busy in the last hour, as far as this page has seen. */
  const puffVillages = () => {
    const now = Date.now()
    for (const site of valley.sites) {
      const times = (lately.get(site) ?? []).filter((time) => now - time < SMOKE_WINDOW_MS)
      lately.set(site, times)
      smoke?.set(site.project.name, toWorld(site.village.church, 2.6), Math.min(1, times.length / THICKEST))
    }
  }
  setInterval(puffVillages, 60_000)
  /**
   * Seen from the sky, a village wears what is known of it without asking AYON: how many versions it held
   * when the player last left it today, and how many versions were created there since the connection opened, or since the player last left it.
   */
  const nameVillages = () => {
    seen = recall()
    for (const site of valley.sites) {
      const { name } = site.project
      const [then, news] = [seen[name], created.get(site)?.count]
      // The name, then what is known of it: on a phone, each on a line of its own, so that signs stay on the screen and apart.
      const known = [then && versions(then.made), then && `seen ${hourAt(then.at)}`, news && `${news} new`].filter((text): text is string => !!text)
      site.sign.replaceChildren(name, ...known.map((textContent) => Object.assign(document.createElement('span'), { className: 'known', textContent })))
      // Where signs would cover one another, the busier village shows.
      site.sign.dataset.rank = String(news ?? 0)
    }
  }
  listen(session, undefined, [CREATED], {
    // What happened while the connection was down is unknown: the count starts again, and says since when.
    onOpen: () => {
      created.clear()
      since = hourAt(Date.now())
      nameVillages()
    },
    onEvent: ({ project }) => {
      const site = siteOf.get(project ?? '')
      if (!site) return
      const counted = created.get(site) ?? { count: 0, since }
      created.set(site, { ...counted, count: counted.count + 1 })
      lately.set(site, [...(lately.get(site) ?? []), Date.now()])
      nameVillages()
      puffVillages()
      // The village the player is in shows its own versions.
      if (site !== visited && !document.hidden) world.float('+1', toWorld(site.village.church, 4), GOLD)
    },
  })

  let glowing = 0
  /** The village the player is in, if any. */
  let life: VillageLife | undefined
  // D over the valley: a tour of its villages, each shown in its own showcase for a while, until anything is touched.
  let touring = 0
  const stopTour = () => {
    clearTimeout(touring)
    touring = 0
    store(TOUR_KEY, undefined, true)
    removeEventListener('pointerdown', stopTour)
    removeEventListener('keydown', stopTour)
  }
  const startTour = (nth: number) => {
    // Added while a key is handled: it does not stop the tour it starts.
    addEventListener('pointerdown', stopTour)
    addEventListener('keydown', stopTour)
    tour(nth)
  }
  const tour = (nth: number) => {
    // Kept for the tab: the reload at midnight goes on with the tour.
    store(TOUR_KEY, 'on', true)
    const site = valley.sites[nth % valley.sites.length]
    enter(site)
    // Once the village is told, its own showcase starts; after a while the next village.
    touring = window.setTimeout(() => {
      life?.showcase()
      touring = window.setTimeout(() => {
        life?.goBack()
        touring = window.setTimeout(() => tour(nth + 1), TOUR_PAUSE_MS)
      }, TOUR_VILLAGE_MS)
    }, TOUR_PAUSE_MS)
  }
  // Over the valley, the arrows go from one village to the next, its name in gold; Enter goes into it.
  let picked = -1
  addEventListener('keydown', (event) => {
    if (visited || !valley.sites.length || isTyping(event) || isModified(event)) return
    // Enter on a tool presses the tool, not the village.
    if (event.key === 'Enter' && picked >= 0 && !(event.target instanceof HTMLButtonElement)) return enter(valley.sites[picked])
    // During a tour, D is any key: it stops the tour rather than start another one.
    if (event.key.toLowerCase() === 'd' && !event.repeat && !touring) {
      return startTour(Math.max(0, picked))
    }
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    picked = (picked + step + valley.sites.length) % valley.sites.length
    clearTimeout(glowing)
    valley.sites.forEach((site, nth) => site.sign.classList.toggle('left', nth === picked))
  })
  // The player is either over the valley, where a click on a village dives into it, or in a village.
  const overValley = () => {
    for (const site of valley.sites) site.sign.hidden = false
    // The village just left keeps its name in gold a little while: the eye finds it again in the valley.
    const left = visited
    // One village glows at a time, for the whole while: a glow still running ends first.
    clearTimeout(glowing)
    for (const site of valley.sites) site.sign.classList.toggle('left', site === left)
    glowing = window.setTimeout(() => left?.sign.classList.remove('left'), LEFT_GLOW_MS)
    visited = undefined
    picked = left ? valley.sites.indexOf(left) : -1
    nameVillages()
    // The smoke is drawn again over the valley: leaving a village cleared it.
    smoke = new Chimneys(world, VALLEY_SMOKE)
    puffVillages()
    showPlaque(projects.length ? 'The Valley · pick a village' : 'The Valley: no village yet')
    world.pick = (point) => {
      const site = siteAt(valley, point)
      if (!site) return undefined
      const [then, counted] = [seen[site.project.name], created.get(site)]
      const left = then ? ` · ${versions(then.made)} when you left at ${hourAt(then.at)}` : ''
      const news = counted?.count ? ` · ${counted.count} versions created since ${counted.since}` : ''
      return { hint: `${site.project.name}${left}${news} · click to enter`, at: site.centre, reach: site.width / 4, onClick: () => enter(site) }
    }
  }
  const enter = (site: Site, span: Span = 'live') => {
    visited = site
    keepVisited(site.project.name)
    // In a village, the plaque says its name: those floating over the valley would only be in the way.
    for (const each of valley.sites) each.sign.hidden = true
    // The valley's smoke dies down in a village: it is cleared with the village on leaving.
    for (const each of valley.sites) smoke?.set(each.project.name, toWorld(each.village.church, 2.6), 0)
    smoke = undefined
    world.pick = () => undefined
    // Seen from a village, the rest of the valley lies under a sea of mist.
    addMist(world, toWorld(site.village.church), site.radius)
    world.travelTo(site.stage.centre, site.stage.width, site.width)
    life = new VillageLife(world, session, site.project, valley.layout, site, () => {
      // What was created while the player was in the village is no news to them: the count starts again, and says since when.
      created.set(site, { count: 0, since: hourAt(Date.now()) })
      keepVisited(undefined)
      world.clear()
      world.travelTo(valley.centre, valley.width)
      overValley()
    }, span, (next) => {
      // Another span: the same village, over another stretch of time.
      world.clear()
      enter(site, next)
    })
  }
  world.frame(valley.centre, valley.width)
  overValley()
  // Reloaded while in a village, as at midnight or by the player: back into it, today.
  const was = valley.sites.find((site) => site.project.name === visitedBefore())
  if (stored(TOUR_KEY, true)) startTour(was ? valley.sites.indexOf(was) : 0)
  else if (was) enter(was)
  reloadTomorrow()
  followDaylight(world)
  // A picture of what is in view, named after the village visited or the valley.
  offerPhoto(() => world.photo(), () => visited?.project.name ?? 'valley')
  offerSnow((isSnowy) => {
    setSnow(isSnowy)
    world.isSnowing = isSnowy
    greySmoke(isSnowy)
  })
  // Only once everything is there: until then, this is also where a failure is told.
  document.getElementById('loading')!.remove()
}

start().catch((error: Error) => {
  document.querySelector('#loading span')!.textContent = `The village could not load: ${error.message}`
  // Nothing is loading any more: the wheel stops.
  document.getElementById('loading')!.classList.add('failed')
})
