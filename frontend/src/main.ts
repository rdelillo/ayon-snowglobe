import Phaser from 'phaser'
import { fetchActiveProjects } from './ayon/api'
import { waitForSession } from './ayon/session'
import { ValleyScene } from './scene/valley'
import { VillageScene } from './scene/village'

/** The village shows one day: start afresh at midnight. Tabs reload a few minutes apart. */
function reloadTomorrow() {
  const midnight = new Date().setHours(24, 0, 0, 0)
  setTimeout(() => window.location.reload(), midnight - Date.now() + Math.random() * 300_000)
}

async function start() {
  const session = await waitForSession()
  const projects = await fetchActiveProjects(session)

  const game = new Phaser.Game({
    parent: 'game',
    transparent: true,
    scale: { mode: Phaser.Scale.RESIZE },
    input: { activePointers: 2 }, // two fingers, for pinching
    scene: [ValleyScene, VillageScene],
  })
  game.registry.set('session', session)
  game.registry.set('projects', projects)
  reloadTomorrow()
}

start().catch((error: Error) => {
  document.getElementById('game')!.textContent = `The village could not load: ${error.message}`
})
