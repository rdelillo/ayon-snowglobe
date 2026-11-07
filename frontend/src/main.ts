import Phaser from 'phaser'
import { fetchActiveProjects, type Project } from './ayon/api'
import { waitForSession } from './ayon/session'

/** Step 0 placeholder: proves the chain AYON -> session -> data -> Phaser. */
class ValleyScene extends Phaser.Scene {
  constructor(private readonly projects: Project[]) {
    super('valley')
  }

  create() {
    const names = this.projects.map((project) => `- ${project.name}`).join('\n')
    this.add.text(32, 32, `Villages in the valley: ${this.projects.length}\n\n${names}`, {
      fontFamily: 'sans-serif',
      fontSize: '20px',
      color: '#f4e9c8',
    })
  }
}

async function start() {
  const session = await waitForSession()
  const projects = await fetchActiveProjects(session)

  new Phaser.Game({
    parent: 'game',
    transparent: true,
    scale: { mode: Phaser.Scale.RESIZE },
    scene: new ValleyScene(projects),
  })
}

start().catch((error: Error) => {
  document.getElementById('game')!.textContent = `The village could not load: ${error.message}`
})
