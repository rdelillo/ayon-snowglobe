import * as THREE from 'three'
import { CANVAS, CANVAS_SIZE } from '../art/figures'
import { toWorld } from '../art/kit'
import type { Hex } from '../model/layout'
import { BELFRY, REVIEW_SCALE, spireOf } from './site'
import type { World } from './world'

/** What is projected: a version, the colour of its department, and its thumbnail if AYON has one. */
interface Showing {
  title: string
  subtitle: string
  /** The colour the project gives the version's status, if any: a dot before the subtitle, as in the ledger. */
  statusColor?: string
  color: string
  image: ImageBitmap | null
  /** Whether a review is on: the projector shines, the picture is bright. */
  isLive: boolean
  /** What is written at the top, such as how many boxes are in review. */
  heading: string
}

/** The picture is drawn this many pixels wide; its height follows the canvas. */
const PICTURE_WIDTH = 512
/** The beam is a faint warm light, brightest at the lens and fading towards the canvas. */
const [BEAM_LIGHT, BEAM_AT_LENS, BEAM_AT_CANVAS] = [0xffedc2, 0.024, 0.008]
/** The lens in the chapel's belfry: a small bright bead, seen while a review is on. */
const LENS_BEAD = new THREE.SphereGeometry(0.035, 10, 8)

/**
 * The open-air review of a snow globe, seen from close: a picture on its screen, and the beam of the projector, which
 * shines from the belfry of the chapel, over the plaza, onto the canvas.
 */
export class Projection {
  private readonly canvas = document.createElement('canvas')
  private readonly texture = new THREE.CanvasTexture(this.canvas)
  private readonly beam: THREE.Mesh
  private readonly review = new THREE.Group()
  private shown = ''

  constructor(world: World, { tent, church, warehouse }: { tent: Hex; church: Hex; warehouse: Hex }) {
    const [at, towards] = [toWorld(tent), toWorld(church)]
    this.canvas.width = PICTURE_WIDTH
    this.canvas.height = Math.round((PICTURE_WIDTH * CANVAS_SIZE[1]) / CANVAS_SIZE[0])
    this.texture.colorSpace = THREE.SRGBColorSpace
    const review = this.review
    review.position.copy(at)
    review.rotation.y = Math.atan2(towards.x - at.x, towards.z - at.z)
    review.scale.setScalar(REVIEW_SCALE)
    // The picture lies just in front of the canvas, unlit: it glows as a projection does.
    const picture = new THREE.Mesh(new THREE.PlaneGeometry(...CANVAS_SIZE), new THREE.MeshBasicMaterial({ map: this.texture, toneMapped: false }))
    picture.position.copy(CANVAS).setZ(CANVAS.z + 0.02)
    world.add(review)
    review.updateMatrixWorld()
    // The beam, seen while a review is on: four faint sides from the lens in the belfry to the four corners of the
    // canvas, in the review's own space. Light adds up: its colour is how bright it is, most at the lens.
    const lens = review.worldToLocal(spireOf({ church, warehouse }, BELFRY))
    const [halfWide, halfHigh] = [CANVAS_SIZE[0] / 2, CANVAS_SIZE[1] / 2]
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new THREE.Vector3(CANVAS.x + x * halfWide, CANVAS.y + y * halfHigh, CANVAS.z + 0.02))
    const sides = corners.flatMap((corner, nth) => [lens, corner, corners[(nth + 1) % 4]])
    const shape = new THREE.BufferGeometry().setFromPoints(sides)
    shape.setAttribute('color', new THREE.Float32BufferAttribute(sides.flatMap((point) => Array(3).fill(point === lens ? BEAM_AT_LENS : BEAM_AT_CANVAS)), 3))
    const light = new THREE.MeshBasicMaterial({ color: BEAM_LIGHT, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
    this.beam = new THREE.Mesh(shape, light)
    // No review yet: no beam.
    this.beam.visible = false
    const bead = new THREE.Mesh(LENS_BEAD, new THREE.MeshBasicMaterial({ color: BEAM_LIGHT, toneMapped: false }))
    bead.position.copy(lens)
    this.beam.add(bead)
    review.add(picture, this.beam)
  }

  /** Let go of what the screen holds on the graphics card: once the snow globe is left. */
  dispose() {
    this.texture.dispose()
    this.review.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return
      part.geometry.dispose()
      ;(part.material as THREE.Material).dispose()
    })
  }

  /** Project a version, or nothing; drawn again only when what is shown changes. */
  show(showing: Showing | undefined) {
    const key = showing ? `${showing.title} ${showing.subtitle} ${showing.isLive} ${showing.heading} ${showing.image ? 1 : 0} ${showing.statusColor}` : ''
    if (key === this.shown) return
    this.shown = key
    this.beam.visible = !!showing?.isLive
    const paint = this.canvas.getContext('2d')!
    const { width, height } = this.canvas
    paint.fillStyle = '#1d1a24'
    paint.fillRect(0, 0, width, height)
    if (!showing) {
      write(paint, 'No version in review today', width / 2, height / 2, 26, '#8d8597')
    } else {
      if (showing.image) {
        // The thumbnail fills the screen, cut to its shape.
        const scale = Math.max(width / showing.image.width, height / showing.image.height)
        paint.drawImage(showing.image, (width - showing.image.width * scale) / 2, (height - showing.image.height * scale) / 2, showing.image.width * scale, showing.image.height * scale)
        paint.fillStyle = '#1d1a24c0'
        paint.fillRect(0, height - 74, width, 74)
      } else {
        // Without a thumbnail, the screen glows in the colour of the version's department, seen from across the snowglobe.
        paint.fillStyle = showing.color
        paint.fillRect(0, 0, width, height)
        paint.fillStyle = '#1d1a2499'
        paint.fillRect(0, height / 2 - 40, width, 96)
      }
      write(paint, showing.heading, width / 2, 30, 24, showing.image ? '#e3bb62' : '#1d1a24')
      write(paint, showing.title, width / 2, showing.image ? height - 44 : height / 2 - 6, 38, '#fff6dc')
      const subtitleAt = showing.image ? height - 16 : height / 2 + 36
      const subtitleWidth = write(paint, showing.subtitle, width / 2, subtitleAt, 22, '#efe6f5')
      if (showing.statusColor) {
        paint.fillStyle = showing.statusColor
        paint.beginPath()
        paint.arc(width / 2 - subtitleWidth / 2 - 14, subtitleAt, 7, 0, Math.PI * 2)
        paint.fill()
      }
      // Between two reviews, the screen is dimmer.
      if (!showing.isLive) {
        paint.fillStyle = '#1d1a2466'
        paint.fillRect(0, 0, width, height)
      }
    }
    this.texture.needsUpdate = true
  }
}

/** Write a line centred at x, cut with an ellipsis to fit; returns how wide it came out. */
function write(paint: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string): number {
  paint.font = `600 ${size}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`
  paint.textAlign = 'center'
  paint.textBaseline = 'middle'
  paint.fillStyle = color
  let line = text
  while (line.length > 3 && paint.measureText(line).width > PICTURE_WIDTH - 40) line = `${line.slice(0, -2)}…`
  paint.fillText(line, x, y)
  return paint.measureText(line).width
}
