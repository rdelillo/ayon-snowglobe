import Phaser from 'phaser'
import { fetchActiveProjects } from './ayon/api'
import { waitForSession } from './ayon/session'
import { setDarkness } from './hud/hud'
import { darkness } from './model/time'
import { ValleyScene } from './scene/valley'
import { VillageScene } from './scene/village'

/** The village shows one day: start afresh at midnight. Tabs reload a few minutes apart. */
function reloadTomorrow() {
  const midnight = new Date().setHours(24, 0, 0, 0)
  setTimeout(() => window.location.reload(), midnight - Date.now() + Math.random() * 300_000)
}

/** The light follows the real time of day. */
function followDaylight() {
  const update = () => {
    const now = new Date()
    setDarkness(darkness(now.getHours() + now.getMinutes() / 60))
  }
  update()
  setInterval(update, 60_000)
}

async function start() {
  const session = await waitForSession()
  const projects = await fetchActiveProjects(session)

  const game = new Phaser.Game({
    parent: 'game',
    transparent: true,
    scale: { mode: Phaser.Scale.RESIZE },
    input: { activePointers: 2, windowEvents: false }, // two fingers, for pinching
    scene: [ValleyScene, VillageScene],
  })
  game.registry.set('session', session)
  game.registry.set('projects', projects)
  reloadTomorrow()
  followDaylight()
}

start().catch((error: Error) => {
  document.getElementById('game')!.textContent = `The village could not load: ${error.message}`
})
