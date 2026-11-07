import * as THREE from 'three'
import { MapControls } from 'three/addons/controls/MapControls.js'

/** The camera looks down at the map from the south, at this angle from the vertical. */
const TILT = 0.75
/** A journey of the camera takes this long. */
const JOURNEY_MS = 700
const [DAY_SKY, NIGHT_SKY] = [new THREE.Color(0x9fd8ea), new THREE.Color(0x101d3a)]
const [SUNLIGHT, MOONLIGHT] = [new THREE.Color(0xfff1d6), new THREE.Color(0x9db4ff)]

type OnFrame = (seconds: number, delta: number) => void

/**
 * The 3D world: light, camera, and the view currently shown (the valley or a village).
 * A view adds its things with `add`, `onFrame`, `after`, `onClick` and `label`;
 * `clear` takes them all away before the next view.
 */
export class World {
  readonly camera = new THREE.PerspectiveCamera(28, 1, 1, 2000)
  /** 0 by day, 1 in the middle of the night. */
  darkness = 0
  private readonly renderer = new THREE.WebGLRenderer({ antialias: true })
  private readonly scene = new THREE.Scene()
  private readonly controls: MapControls
  private readonly sky = new THREE.HemisphereLight(0xdff3ff, 0x8a9a5b)
  private readonly sun = new THREE.DirectionalLight()
  private readonly labels = document.createElement('div')

  private view = new THREE.Group()
  private frames = new Set<OnFrame>()
  private timers = new Set<number>()
  private clickables = new Map<THREE.Object3D, () => void>()
  private tags: { element: HTMLElement; position: THREE.Vector3 }[] = []
  /** The width of map the current view was framed on: the player can zoom out a little further. */
  private framedWidth = 1

  constructor(parent: HTMLElement) {
    const { renderer, scene, camera } = this
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    parent.append(renderer.domElement, this.labels)
    scene.background = DAY_SKY.clone()
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.bias = -0.0005
    scene.add(this.sky, this.sun, this.sun.target, this.view)

    this.controls = new MapControls(camera, renderer.domElement)
    this.controls.enableDamping = true
    this.controls.maxPolarAngle = 1.25

    const resize = () => {
      renderer.setSize(parent.clientWidth, parent.clientHeight)
      camera.aspect = parent.clientWidth / Math.max(1, parent.clientHeight)
      camera.updateProjectionMatrix()
      this.limitZoom()
    }
    resize()
    new ResizeObserver(resize).observe(parent)
    this.listenToClicks()

    let last = 0
    renderer.setAnimationLoop((time) => {
      const [seconds, delta] = [time / 1000, Math.min(0.1, (time - last) / 1000)]
      last = time
      for (const onFrame of [...this.frames]) onFrame(seconds, delta)
      // During a journey the camera is ours: the controls would hold it within the player's zoom limits.
      if (this.controls.enabled) this.controls.update()
      this.light()
      renderer.render(scene, camera)
      this.placeLabels()
    })
  }

  // ------------------------------------------------------------ the view

  add<T extends THREE.Object3D>(object: T): T {
    this.view.add(object)
    return object
  }

  remove(object: THREE.Object3D) {
    this.view.remove(object)
    this.clickables.delete(object)
  }

  /** Call `onFrame` before every picture, until the returned function is called or the view is cleared. */
  onFrame(onFrame: OnFrame): () => void {
    this.frames.add(onFrame)
    return () => this.frames.delete(onFrame)
  }

  /** Call `action` once, later, unless the view is cleared before. */
  after(ms: number, action: () => void) {
    const timer = window.setTimeout(() => {
      this.timers.delete(timer)
      action()
    }, ms)
    this.timers.add(timer)
  }

  /** Make an object answer a click or a tap, as opposed to the end of a drag. */
  onClick(object: THREE.Object3D, action: () => void) {
    this.clickables.set(object, action)
  }

  /** A name floating over a point of the map. */
  label(text: string, position: THREE.Vector3, kind: 'place' | 'person' = 'place'): HTMLElement {
    const element = document.createElement('span')
    element.className = `label ${kind}`
    element.textContent = text
    this.labels.append(element)
    this.tags.push({ element, position })
    return element
  }

  /** Take away everything the current view added. */
  clear() {
    // What a view makes for itself is freed with it; the models and the shapes shared between views stay.
    this.view.traverse((object) => {
      if ((object as THREE.InstancedMesh).isInstancedMesh) (object as THREE.InstancedMesh).dispose()
      if ((object as THREE.Points).isPoints) (object as THREE.Points).geometry.dispose()
    })
    this.scene.remove(this.view)
    this.view = new THREE.Group()
    this.scene.add(this.view)
    for (const timer of this.timers) clearTimeout(timer)
    this.frames = new Set()
    this.timers = new Set()
    this.clickables = new Map()
    this.tags = []
    this.labels.replaceChildren()
    this.controls.enabled = true
  }

  // ---------------------------------------------------------- the camera

  /** Look at `centre` with `width` of the map in view, and let the player move and zoom from there. */
  frame(centre: THREE.Vector3, width: number) {
    this.framedWidth = width
    this.limitZoom()
    this.lookAt(centre, this.distanceFor(width))
  }

  /** The player can come close, and step back a little further than the framed view: also after a resize. */
  private limitZoom() {
    const distance = this.distanceFor(this.framedWidth)
    this.controls.minDistance = Math.min(12, distance)
    this.controls.maxDistance = distance * 1.6
  }

  /**
   * Travel from the current view to `centre`, seen from `width` away, then call `onArrival`.
   * The player waits until arrival.
   */
  travelTo(centre: THREE.Vector3, width: number, onArrival?: () => void) {
    const from = { centre: this.controls.target.clone(), distance: this.camera.position.distanceTo(this.controls.target) }
    const to = { centre, distance: this.distanceFor(width) }
    let progress = 0
    this.controls.enabled = false
    const stop = this.onFrame((_seconds, delta) => {
      progress = Math.min(1, progress + (delta * 1000) / JOURNEY_MS)
      const eased = progress * progress * (3 - 2 * progress)
      // Distances are followed in proportion: a zoom feels even when each step multiplies the distance.
      this.lookAt(from.centre.clone().lerp(to.centre, eased), from.distance * (to.distance / from.distance) ** eased)
      if (progress < 1) return
      stop()
      this.controls.enabled = true
      onArrival?.()
    })
  }

  /** Arrive: start `times` further than (or closer to, below 1) the framed view, over `from`, and settle. */
  arriveFrom(from: THREE.Vector3, times: number) {
    const framed = { centre: this.controls.target.clone(), distance: this.camera.position.distanceTo(this.controls.target) }
    this.lookAt(from, framed.distance * times)
    // The same width as before, seen from the framed distance.
    this.travelTo(framed.centre, 2 * framed.distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect)
  }

  private distanceFor(width: number): number {
    return width / 2 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) / this.camera.aspect
  }

  private lookAt(centre: THREE.Vector3, distance: number) {
    this.controls.target.copy(centre)
    this.camera.position.set(centre.x, centre.y + distance * Math.cos(TILT), centre.z + distance * Math.sin(TILT))
    this.camera.lookAt(centre)
  }

  // ----------------------------------------------------------- the light

  /** The sun follows the camera, so that shadows stay sharp where the player looks; the night dims it. */
  private light() {
    const { sun, sky, controls, camera, darkness } = this
    const reach = camera.position.distanceTo(controls.target) * 0.7
    sun.target.position.copy(controls.target)
    sun.position.copy(controls.target).add(new THREE.Vector3(-0.5, 1, 0.45).multiplyScalar(reach * 2))
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 6 })
    sun.shadow.camera.updateProjectionMatrix()
    sun.intensity = THREE.MathUtils.lerp(2.6, 0.5, darkness)
    sun.color.lerpColors(SUNLIGHT, MOONLIGHT, darkness)
    sky.intensity = THREE.MathUtils.lerp(1.6, 0.45, darkness)
    ;(this.scene.background as THREE.Color).lerpColors(DAY_SKY, NIGHT_SKY, darkness)
  }

  // ---------------------------------------------------- clicks and names

  private listenToClicks() {
    const canvas = this.renderer.domElement
    const ray = new THREE.Raycaster()
    let pressedAt = { x: 0, y: 0 }

    /** The action of the clickable object under the pointer, if any. */
    const actionAt = (event: PointerEvent) => {
      if (!this.controls.enabled) return undefined
      const { left, top, width, height } = canvas.getBoundingClientRect()
      ray.setFromCamera(new THREE.Vector2(((event.clientX - left) / width) * 2 - 1, 1 - ((event.clientY - top) / height) * 2), this.camera)
      const [hit] = ray.intersectObjects([...this.clickables.keys()])
      for (let object: THREE.Object3D | null = hit?.object ?? null; object; object = object.parent) {
        if (this.clickables.has(object)) return this.clickables.get(object)
      }
      return undefined
    }
    canvas.addEventListener('pointerdown', (event) => (pressedAt = { x: event.clientX, y: event.clientY }))
    canvas.addEventListener('pointerup', (event) => {
      const moved = Math.hypot(event.clientX - pressedAt.x, event.clientY - pressedAt.y)
      // Only the first finger down can click, and a second finger moves where the press began: a pinch never clicks.
      if (moved < 8 && event.isPrimary) actionAt(event)?.()
    })
    canvas.addEventListener('pointermove', (event) => {
      if (event.buttons === 0) canvas.style.cursor = actionAt(event) ? 'pointer' : ''
    })
  }

  private placeLabels() {
    const { clientWidth, clientHeight } = this.renderer.domElement
    // A label taken off the page by its owner is forgotten.
    this.tags = this.tags.filter((tag) => tag.element.isConnected)
    for (const { element, position } of this.tags) {
      const point = position.clone().project(this.camera)
      // Beyond the far plane means behind the camera: the name would show mirrored, in the sky.
      element.style.visibility = point.z > 1 ? 'hidden' : ''
      element.style.transform = `translate(-50%, -100%) translate(${((point.x + 1) / 2) * clientWidth}px, ${((1 - point.y) / 2) * clientHeight}px)`
    }
  }
}
