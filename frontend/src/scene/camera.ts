import Phaser from 'phaser'

const CLOSEST_ZOOM = 2
/** The farthest one can zoom out, unless the whole map needs more. */
const FARTHEST_ZOOM = 0.35
/** Never less than this, even on a page that has no size yet. */
const SMALLEST_ZOOM = 0.03

/**
 * Look at `centre` with `width` pixels of scenery in view, then let the player
 * drag to move and use the wheel or a pinch to zoom: mouse and touch alike.
 */
export function enablePanZoom(scene: Phaser.Scene, centre: { x: number; y: number }, width: number) {
  const camera = scene.cameras.main
  const { input, scale } = scene
  let pinchDistance = 0

  // Framed again whenever the page changes size: a rotated tablet, or a tab that loaded hidden.
  const frame = () => {
    camera.setZoom(Phaser.Math.Clamp(scale.width / width, SMALLEST_ZOOM, 1))
    camera.centerOn(centre.x, centre.y)
  }
  frame()
  scale.on('resize', frame)
  scene.events.once('shutdown', () => scale.off('resize', frame))

  const zoomAt = (x: number, y: number, zoom: number) => {
    const before = camera.getWorldPoint(x, y)
    const farthest = Math.min(FARTHEST_ZOOM, scale.width / width)
    camera.setZoom(Phaser.Math.Clamp(zoom, farthest, CLOSEST_ZOOM))
    camera.preRender() // refresh the camera matrix, so that the point can be measured again
    const after = camera.getWorldPoint(x, y)
    camera.scrollX += before.x - after.x
    camera.scrollY += before.y - after.y
  }

  input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
    const [first, second] = [input.pointer1, input.pointer2]
    if (first.isDown && second.isDown) {
      const distance = Phaser.Math.Distance.Between(first.x, first.y, second.x, second.y)
      if (pinchDistance) {
        zoomAt((first.x + second.x) / 2, (first.y + second.y) / 2, (camera.zoom * distance) / pinchDistance)
      }
      pinchDistance = distance
    } else if (pointer.isDown && (pointer.event as MouseEvent).buttons !== 0) {
      // The buttons are checked too: a mouse released over the plaque or the ledger never tells the game.
      camera.scrollX -= (pointer.x - pointer.prevPosition.x) / camera.zoom
      camera.scrollY -= (pointer.y - pointer.prevPosition.y) / camera.zoom
    }
  })
  input.on('pointerup', () => (pinchDistance = 0))
  input.on('wheel', (pointer: Phaser.Input.Pointer, _over: unknown, _deltaX: number, deltaY: number) => {
    if (deltaY !== 0) zoomAt(pointer.x, pointer.y, camera.zoom * (deltaY > 0 ? 0.9 : 1.1))
  })
}

/** Make a picture answer a click or a tap, as opposed to the end of a drag or of a pinch. */
export function onClick(picture: Phaser.GameObjects.Image, action: () => void) {
  const { pointer1, pointer2 } = picture.scene.input
  picture.setInteractive({ useHandCursor: true })
  picture.on('pointerup', (pointer: Phaser.Input.Pointer) => {
    if (pointer.getDistance() < 8 && !pointer1.isDown && !pointer2.isDown) action()
  })
}
