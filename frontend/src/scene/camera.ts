import Phaser from 'phaser'

const MIN_ZOOM = 0.35
const MAX_ZOOM = 2

/** Drag to move, wheel or pinch to zoom: mouse and touch alike. */
export function enablePanZoom(scene: Phaser.Scene) {
  const camera = scene.cameras.main
  const { input } = scene
  input.addPointer(1) // a second finger, for pinching
  let pinchDistance = 0

  const zoomAt = (x: number, y: number, zoom: number) => {
    const before = camera.getWorldPoint(x, y)
    camera.setZoom(Phaser.Math.Clamp(zoom, MIN_ZOOM, MAX_ZOOM))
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
    } else if (pointer.isDown) {
      camera.scrollX -= (pointer.x - pointer.prevPosition.x) / camera.zoom
      camera.scrollY -= (pointer.y - pointer.prevPosition.y) / camera.zoom
    }
  })
  input.on('pointerup', () => (pinchDistance = 0))
  input.on('wheel', (pointer: Phaser.Input.Pointer, _over: unknown, _deltaX: number, deltaY: number) => {
    zoomAt(pointer.x, pointer.y, camera.zoom * (deltaY > 0 ? 0.9 : 1.1))
  })
}

/** Centre the view on a point and zoom out until `width` pixels of scenery fit. */
export function frame(scene: Phaser.Scene, centre: { x: number; y: number }, width: number) {
  const camera = scene.cameras.main
  camera.setZoom(Phaser.Math.Clamp(camera.width / width, MIN_ZOOM, 1))
  camera.centerOn(centre.x, centre.y)
}

/** A click, as opposed to the end of a drag. */
export function isClick(pointer: Phaser.Input.Pointer): boolean {
  return pointer.getDistance() < 8
}
