import * as THREE from 'three'
import { BRUSHED_BRASS } from '../art/figures'
import type { World } from './world'

// The pictures of the production, in the snow globe: the picture of a version on the box that carries it, the latest of
// each workshop framed in brass on an easel by its door, and the studio's plaque before the Studio.

type Picture = ImageBitmap | HTMLImageElement | HTMLCanvasElement
/** A picture is drawn this many pixels wide, 16:9, whatever its own shape: cut to fit, its middle kept. */
const [WIDE, HIGH] = [320, 180]
const LACQUER = '#1c1612'
const BRASS = '#d9b25f'

const sizeOf = (image: Picture) => ('naturalWidth' in image ? [image.naturalWidth || image.width, image.naturalHeight || image.height] : [image.width, image.height])

/** Draw `image` to fill the given stretch of a canvas, cut to its shape, its middle kept. */
function fill(pen: CanvasRenderingContext2D, image: Picture, x: number, y: number, width: number, height: number) {
  const [wide, high] = sizeOf(image)
  const scale = Math.max(width / wide, height / high)
  const [cutWide, cutHigh] = [width / scale, height / scale]
  pen.drawImage(image, (wide - cutWide) / 2, (high - cutHigh) / 2, cutWide, cutHigh, x, y, width, height)
}

/** Draw `image` whole within the given stretch of a canvas, in its middle. */
function fit(pen: CanvasRenderingContext2D, image: Picture, x: number, y: number, width: number, height: number) {
  const [wide, high] = sizeOf(image)
  const scale = Math.min(width / wide, height / high)
  pen.drawImage(image, x + (width - wide * scale) / 2, y + (height - high * scale) / 2, wide * scale, high * scale)
}

/** A picture as a print: the image, a hairline of brass about it. */
function printOf(image: Picture, edge = 5): THREE.CanvasTexture {
  const canvas = Object.assign(document.createElement('canvas'), { width: WIDE, height: HIGH })
  const pen = canvas.getContext('2d')!
  pen.fillStyle = BRASS
  pen.fillRect(0, 0, WIDE, HIGH)
  fill(pen, image, edge, edge, WIDE - 2 * edge, HIGH - 2 * edge)
  const print = new THREE.CanvasTexture(canvas)
  print.colorSpace = THREE.SRGBColorSpace
  print.anisotropy = 4
  return print
}

/** The card a box carries is this wide, and stands this far over the box. */
const [CARD_WIDE, CARD_OVER] = [0.44, 0.46]

/**
 * The picture of a version, held up over the box that carries it, always turned to the eye: the production's own
 * images cross the snowglobe. It glows as a slide does, by day and by night, and goes with the box.
 */
export function cardOf(image: Picture): THREE.Sprite {
  // One print a picture, however many boxes carry it: a shot's picture stands for all its versions.
  let print = cards.get(image)
  // The latest prints are kept, the latest used last; the oldest leaves the graphics card. Should a box still carry
  // it, it is simply sent there again.
  cards.delete(image)
  if (!print) print = new THREE.SpriteMaterial({ map: printOf(image), toneMapped: false })
  cards.set(image, print)
  for (const [old, { map }] of cards) {
    if (cards.size <= CARDS_KEPT) break
    cards.delete(old)
    map?.dispose()
  }
  const card = new THREE.Sprite(print)
  card.scale.set(CARD_WIDE, (CARD_WIDE * HIGH) / WIDE, 1)
  card.position.y = CARD_OVER
  return card
}
/** The prints kept, by their picture, the latest used last: this many at most, a busy day's boxes at one moment and more. */
const cards = new Map<Picture, THREE.SpriteMaterial>()
const CARDS_KEPT = 48

/** Let every print go, and the room each holds on the graphics card: the snow globe is left for another stretch of time. */
export function forgetCards() {
  for (const { map } of cards.values()) map?.dispose()
  cards.clear()
}

/** An easel's picture is this wide; it stands this high, leaning back this much. */
const [FRAME_WIDE, FRAME_AT, FRAME_LEAN] = [0.62, 0.42, 0.16]
const FRAME_HIGH = (FRAME_WIDE * HIGH) / WIDE
const [PANEL, MOULDING, LEG] = [new THREE.PlaneGeometry(FRAME_WIDE, FRAME_HIGH), new THREE.BoxGeometry(FRAME_WIDE + 0.07, FRAME_HIGH + 0.07, 0.03), new THREE.CylinderGeometry(0.012, 0.012, 1, 6).translate(0, 0.5, 0)]

/**
 * The easels of the workshops: by each door a picture framed in brass, the latest version the workshop made, turned to
 * the street. An easel stands only once its workshop has a picture to show.
 */
export class Easels {
  private readonly easels = new Map<string, { easel: THREE.Group; print?: THREE.Texture; panel: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; shown?: string }>()

  constructor(private readonly world: World) {}

  /** Stand the easel of a workshop at `at`, turned to face `towards`. */
  stand(taskType: string, at: THREE.Vector3, towards: THREE.Vector3) {
    const panel = new THREE.Mesh(PANEL, new THREE.MeshBasicMaterial({ toneMapped: false }))
    panel.position.z = 0.017
    const moulding = new THREE.Mesh(MOULDING, BRUSHED_BRASS)
    moulding.castShadow = true
    const framed = new THREE.Group().add(moulding, panel)
    framed.position.y = FRAME_AT
    framed.rotation.x = -FRAME_LEAN
    const legs = [-1, 1].map((side) => {
      const leg = new THREE.Mesh(LEG, BRUSHED_BRASS)
      leg.scale.y = FRAME_AT
      leg.position.set(side * FRAME_WIDE * 0.36, 0, -0.03)
      return leg
    })
    const prop = new THREE.Mesh(LEG, BRUSHED_BRASS)
    prop.scale.y = FRAME_AT * 1.05
    prop.position.set(0, 0, -0.03)
    prop.rotation.x = -0.45
    const easel = this.world.add(new THREE.Group().add(framed, ...legs, prop))
    easel.position.copy(at)
    easel.rotation.y = Math.atan2(towards.x - at.x, towards.z - at.z)
    easel.visible = false
    this.easels.set(taskType, { easel, panel })
  }

  /** Whether the easel of a workshop already shows the picture named `key`. */
  shows(taskType: string, key: string): boolean {
    return this.easels.get(taskType)?.shown === key
  }

  /** Put a picture on the easel of a workshop: `key` names it, so that it is not asked for twice. None leaves it as it is. */
  show(taskType: string, key: string, image: Picture | null) {
    const standing = this.easels.get(taskType)
    if (!standing) return
    standing.shown = key
    if (!image) return
    standing.print?.dispose()
    standing.print = printOf(image, 0)
    standing.panel.material.map = standing.print
    standing.panel.material.needsUpdate = true
    standing.easel.visible = true
  }

  /** Take the easels away, and what they hold on the graphics card. */
  dispose() {
    for (const { easel, print, panel } of this.easels.values()) {
      this.world.remove(easel)
      print?.dispose()
      panel.material.dispose()
    }
    this.easels.clear()
  }
}

/** What the studio's plaque shows: what AYON has of each, none of them certain. */
export interface Brand {
  /** The studio's name and logo, and the picture of AYON's login page, as set in AYON's server settings. */
  studio?: string
  logo?: Picture | null
  backdrop?: Picture | null
  /** AYON's own logo, as its server serves it. */
  ayon?: Picture | null
}

/** The plaque is this wide and high, on posts this tall. */
const [PLAQUE_WIDE, PLAQUE_HIGH, PLAQUE_AT] = [0.74, 0.42, 0.3]
const [PLAQUE_PX_WIDE, PLAQUE_PX_HIGH] = [736, 416]

/** `image` in one flat colour, as engraved: its own shapes kept, its colours left out. */
function engraved(image: Picture, color: string, width: number, height: number): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const pen = canvas.getContext('2d')!
  fit(pen, image, 0, 0, width, height)
  pen.globalCompositeOperation = 'source-in'
  pen.fillStyle = color
  pen.fillRect(0, 0, width, height)
  return canvas
}

/**
 * The studio's plaque, before the Studio: dark lacquer framed in brass. The studio's logo, or its name, or the
 * project's; the picture of AYON's login page behind, dimmed, when there is one; and AYON's logo engraved at its foot.
 */
export function plaqueOf(world: World, project: string, brand: Brand, at: THREE.Vector3, turn: number): THREE.Object3D {
  const canvas = Object.assign(document.createElement('canvas'), { width: PLAQUE_PX_WIDE, height: PLAQUE_PX_HIGH })
  const pen = canvas.getContext('2d')!
  const [wide, high] = [PLAQUE_PX_WIDE, PLAQUE_PX_HIGH]
  pen.fillStyle = LACQUER
  pen.fillRect(0, 0, wide, high)
  if (brand.backdrop) {
    fill(pen, brand.backdrop, 0, 0, wide, high)
    pen.fillStyle = '#1c1612b8'
    pen.fillRect(0, 0, wide, high)
  }
  // A hairline of brass within the frame.
  pen.strokeStyle = BRASS
  pen.lineWidth = 2
  pen.strokeRect(18, 18, wide - 36, high - 36)
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  pen.fillStyle = BRASS
  const name = brand.studio?.trim() || project
  if (brand.logo) {
    fit(pen, brand.logo, wide * 0.2, high * 0.14, wide * 0.6, high * 0.44)
    pen.font = `600 30px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`
    pen.fillText(name.toUpperCase(), wide / 2, high * 0.68, wide - 90)
  } else {
    // No logo: the name alone, widely spaced, as engraved.
    pen.font = `600 58px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`
    pen.letterSpacing = '6px'
    pen.fillText(name.toUpperCase(), wide / 2, high * 0.42, wide - 90)
    pen.letterSpacing = '0px'
  }
  // A short rule, then AYON's logo, small.
  pen.fillRect(wide / 2 - 30, high * 0.775, 60, 1.5)
  if (brand.ayon) pen.drawImage(engraved(brand.ayon, BRASS, 150, 44), wide / 2 - 75, high * 0.81)
  else {
    pen.font = `600 22px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`
    pen.letterSpacing = '5px'
    pen.fillText('AYON', wide / 2, high * 0.87)
  }
  const print = new THREE.CanvasTexture(canvas)
  print.colorSpace = THREE.SRGBColorSpace
  print.anisotropy = 8
  // Lit as the snow globe is, and by itself a little at night: a plaque under its own small lamp.
  const face = new THREE.Mesh(new THREE.PlaneGeometry(PLAQUE_WIDE, PLAQUE_HIGH), new THREE.MeshStandardMaterial({ map: print, emissiveMap: print, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.45 }))
  face.position.z = 0.022
  const frame = new THREE.Mesh(new THREE.BoxGeometry(PLAQUE_WIDE + 0.07, PLAQUE_HIGH + 0.07, 0.04), BRUSHED_BRASS)
  frame.castShadow = true
  const board = new THREE.Group().add(frame, face)
  board.position.y = PLAQUE_AT + PLAQUE_HIGH / 2
  board.rotation.x = -0.12
  const posts = [-1, 1].map((side) => {
    const post = new THREE.Mesh(LEG, BRUSHED_BRASS)
    post.scale.set(1.8, PLAQUE_AT + 0.06, 1.8)
    post.position.set(side * PLAQUE_WIDE * 0.4, 0, -0.01)
    post.castShadow = true
    return post
  })
  const plaque = world.add(new THREE.Group().add(board, ...posts))
  plaque.position.copy(at)
  plaque.rotation.y = turn
  return plaque
}
