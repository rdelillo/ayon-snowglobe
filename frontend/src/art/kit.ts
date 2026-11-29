import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { LANDS, quarterOf } from '../model/quarters'
import { seasonOf } from '../model/season'
import { ROAD_SHAPES, turnOf, type Hex } from '../model/layout'
import { LANTERN, LOT, PAVING, SCREEN, WAREHOUSE } from './figures'
import kitUrl from './kit.glb?url'

/**
 * The 3D models of the game: the KayKit Medieval Hexagon Pack by Kay Lousberg (CC0),
 * packed into kit.glb by tools/pack_kit.py. To change the look, pack other models
 * under the same names: a hexagon is 2 wide, its top is at height 0, a building faces south.
 */
const models = new Map<string, THREE.Object3D>()

/**
 * The files of the models are kept in the browser where it allows it (HTTPS or localhost): the address of each changes
 * with its content, so a kept copy is always the right one, and the server is not asked again, not even whether its
 * file has changed. Not while developing: there a file changes without changing its address.
 */
let store: Promise<Cache | undefined> | undefined
const opened = () => (store ??= 'caches' in window && import.meta.env.PROD ? caches.open('snowglobe-kit').catch(() => undefined) : Promise.resolve(undefined))
/** The addresses of the files this version of the snow globe draws. */
const drawn = new Set<string>()

/** A file of models, from the browser's copy if it has one, else from the server, and kept for the next visit. */
export async function fetchKept(url: string): Promise<ArrayBuffer> {
  drawn.add(new URL(url, window.location.href).href)
  const kept = await opened()
  const copy = await kept?.match(url).catch(() => undefined)
  if (copy) return copy.arrayBuffer()
  const answer = await fetch(url)
  if (!answer.ok) throw new Error(`the 3D models answered ${answer.status}`)
  // A browser short of room keeps nothing: the file is drawn all the same.
  void kept?.put(url, answer.clone()).catch(() => {})
  return answer.arrayBuffer()
}

/** Drop the copies of files this version no longer draws: those of earlier versions. Call once all are fetched. */
export async function forgetOldFiles() {
  const kept = await opened()
  for (const old of (await kept?.keys().catch(() => undefined)) ?? []) if (!drawn.has(old.url)) void kept!.delete(old)
}

/** Fetch every model of the pack, in one request. Call once, before anything is shown. */
export async function loadKit() {
  const { scene } = await new GLTFLoader().parseAsync(await fetchKept(kitUrl), '')
  for (const model of [...scene.children]) models.set(model.name, model)
  pack = shared().map!
  // The forests follow the real season: red and gold in autumn.
  shared().map = inSummer(pack, seasonOf(new Date()) === 'autumn')
  snowCapped(shared())
  // A figure of ours that is drawn in crowds, like the pack's models.
  models.set('lantern', LANTERN)
  models.set('warehouse', WAREHOUSE)
  models.set('lot', LOT)
  models.set('paving', PAVING)
  models.set('screen', SCREEN)
}

/** Add a model of our own under a name, or put it in place of the pack's model of that name. */
export function register(name: string, model: THREE.Object3D) {
  models.set(name, model)
}

/** Whether there is a model of this name. */
export const hasModel = (name: string) => models.has(name)

/** A copy of a model, casting its shadow. Its parts keep their names: `getObjectByName` finds them. */
export function copyOf(name: string): THREE.Object3D {
  const copy = models.get(name)!.clone()
  copy.traverse((part) => (part.castShadow = part.receiveShadow = true))
  return copy
}

/** One sixth of a turn: models are turned by sixths, to face a side of their hexagon. */
export const SIXTH = Math.PI / 3

/** How high the ground of some hexagons stands above the rest, by key: the terraces the workshops are built on. */
const lifts = new Map<string, number>()

/** Raise these hexagons, and only these, to these heights: everything placed on them rises with them. */
export function setLifts(heights: Map<string, number>) {
  lifts.clear()
  heights.forEach((height, key) => lifts.set(key, height))
}

/** How high a hexagon's ground stands, above or below the snow globe's. */
export const liftOf = ({ q, r }: Hex) => lifts.get(`${q},${r}`) ?? 0

/**
 * Where a hexagon is in the 3D world: hexagons are 2 wide, rows are 1.73 apart, the ground is at height 0,
 * or higher on a terrace; `height` is above that ground.
 */
export function toWorld({ q, r }: Hex, height = 0): THREE.Vector3 {
  return new THREE.Vector3(2 * (q + r / 2), height + (lifts.get(`${q},${r}`) ?? 0), Math.sqrt(3) * r)
}

/** The hexagon a point of the ground is in. */
export function toHex({ x, z }: THREE.Vector3): Hex {
  const r = z / Math.sqrt(3)
  const q = x / 2 - r / 2
  // Round to the nearest hexagon: the coordinate rounded the furthest is recomputed from the other two.
  const [roundQ, roundR, roundS] = [Math.round(q), Math.round(r), Math.round(-q - r)]
  const [offQ, offR, offS] = [Math.abs(roundQ - q), Math.abs(roundR - r), Math.abs(roundS + q + r)]
  if (offQ > offR && offQ > offS) return { q: -roundR - roundS, r: roundR }
  if (offR > offS) return { q: roundQ, r: -roundQ - roundS }
  return { q: roundQ, r: roundR }
}

/** How tall a model stands. */
export function heightOf(name: string): number {
  return new THREE.Box3().setFromObject(models.get(name)!).max.y
}

/**
 * The side of the square pieces of map whose models are drawn together, the first centred on the middle of the map. A
 * snow globe under its glass fits in one: each model is then drawn in a single go, where four quarters of the map, cut
 * through the plaza, drew it four times. Only a land far wider than a globe is cut in pieces.
 */
const PIECE = 64

/**
 * Many copies of one-piece models, drawn together: a map has thousands of hexagons and trees.
 * `add` them all, then `build` once.
 */
/** One copy in a crowd, to resize once the crowd is built. */
export interface Copy {
  key: string
  index: number
  position: THREE.Vector3
  turn: number
}

/** Where a copy stands, how it is turned, in sixths, and how large it is: all round, or in width, height and depth. */
const placing = (position: THREE.Vector3, turn: number, scale: number | THREE.Vector3) =>
  new THREE.Matrix4().compose(position, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn * SIXTH), typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : scale)

export class Crowd {
  private readonly places = new Map<string, { place: THREE.Matrix4; tint?: THREE.Color }[]>()
  private readonly built = new Map<string, THREE.InstancedMesh>()

  /** A shared `material` replaces that of the models: this is how the trees sway. */
  constructor(
    private readonly castsShadows: boolean,
    private readonly material?: THREE.Material | ((own: THREE.Material) => THREE.Material),
  ) {}

  /** A `tint` colours this copy alone, over the model's own colours. */
  add(name: string, position: THREE.Vector3, turn = 0, scale: number | THREE.Vector3 = 1, tint?: THREE.Color): Copy {
    // Copies are drawn together by square piece of the map, so that on a wide land the pieces out of view cost nothing.
    const key = `${name} ${Math.round(position.x / PIECE)} ${Math.round(position.z / PIECE)}`
    if (!this.places.has(key)) this.places.set(key, [])
    const places = this.places.get(key)!
    places.push({ place: placing(position, turn, scale), tint })
    return { key, index: places.length - 1, position: position.clone(), turn }
  }

  /** Draw a copy at another size, once the crowd is built. */
  resize({ key, index, position, turn }: Copy, scale: number) {
    const copies = this.built.get(key)!
    copies.setMatrixAt(index, placing(position, turn, scale))
    copies.instanceMatrix.needsUpdate = true
    // What tells whether the piece is in view is measured again.
    copies.boundingSphere = null
  }

  build(): THREE.Group {
    const group = new THREE.Group()
    for (const [key, places] of this.places) {
      const model = models.get(key.split(' ')[0]) as THREE.Mesh
      const material = typeof this.material === 'function' ? this.material(model.material as THREE.Material) : (this.material ?? model.material)
      const copies = new THREE.InstancedMesh(model.geometry, material, places.length)
      places.forEach(({ place, tint }, index) => {
        copies.setMatrixAt(index, place)
        if (tint) copies.setColorAt(index, tint)
      })
      copies.castShadow = this.castsShadows
      copies.receiveShadow = true
      // A crowd itself never moves, only its copies are placed: where it stands is not worked out again at each picture.
      copies.matrixAutoUpdate = false
      this.built.set(key, copies)
      group.add(copies)
    }
    return group
  }
}

/** The material every model shares. */
const shared = () => (models.get('hex_grass') as THREE.Mesh).material as THREE.MeshStandardMaterial
/** Its copies, which must follow it when the snow comes or goes. */
const copies: THREE.MeshStandardMaterial[] = []

/** A copy of the material every model shares, which can be recoloured or made to sway. No snow lies on it unless asked. */
export function kitMaterial(): THREE.MeshStandardMaterial {
  copies.push(shared().clone())
  return copies.at(-1)!
}

/** How much snow lies on what faces the sky: none in summer, 1 under snow. Every material of the kit reads it. */
export const snowfall = { value: 0 }

/**
 * Let snow lie on a material: when it snows, whatever faces the sky above the ground turns white,
 * roofs, the tips of the firs, rocks. The ground itself is whitened by its picture; roads and the plaza, low as they lie, stay clear.
 */
export function snowCapped(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSnow = snowfall
    shader.vertexShader = `varying float vSkyward;
varying float vHeight;
${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      // How much this point faces the sky, and how high it stands, on the map.
      vec3 facing = objectNormal;
      vec4 standing = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        facing = mat3(instanceMatrix) * facing;
        standing = instanceMatrix * standing;
      #endif
      vSkyward = normalize(mat3(modelMatrix) * facing).y;
      vHeight = (modelMatrix * standing).y;
      #ifdef USE_INSTANCING
        vHeight -= (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).y;
      #endif`,
    )
    shader.fragmentShader = `uniform float uSnow;
varying float vSkyward;
varying float vHeight;
${shader.fragmentShader}`.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.94, 0.97, 1.0), uSnow * smoothstep(0.45, 0.75, vSkyward) * smoothstep(0.07, 0.12, vHeight));`,
    )
  }
  return material
}

/** The pack's own picture: both seasons are painted from it. */
let pack: THREE.Texture
/** The pack's colours, in summer and under the snow. */
let seasons: { summer: THREE.Texture; winter: THREE.Texture } | undefined

/**
 * The pack's picture, repainted: `paint` gives each colour its new one, from 0 to 255.
 * The bottom quarter of the picture holds the colours of the four teams: a green workshop keeps its green roof, a blue one its blue.
 */
function repainted(picture: THREE.Texture, paint: (red: number, green: number, blue: number) => number[]): THREE.Texture {
  const canvas = document.createElement('canvas')
  const { width, height } = picture.image as ImageBitmap
  Object.assign(canvas, { width, height })
  const context = canvas.getContext('2d')!
  context.drawImage(picture.image as CanvasImageSource, 0, 0)
  const pixels = context.getImageData(0, 0, width, height)
  for (let at = 0; at < (pixels.data.length * 3) / 4; at += 4) {
    pixels.data.set(paint(pixels.data[at], pixels.data[at + 1], pixels.data[at + 2]), at)
  }
  context.putImageData(pixels, 0, 0)
  const repaint = new THREE.CanvasTexture(canvas)
  // Read the same way as the pack's own picture.
  Object.assign(repaint, { flipY: picture.flipY, colorSpace: picture.colorSpace, wrapS: picture.wrapS, wrapT: picture.wrapT })
  return repaint
}

/**
 * What a colour of the pack's picture is the colour of: the greens are grass or trees, darker in red;
 * the blues with little red are water. The pack's greys and whites lean to blue, with nearly as much red: stone, plaster, clouds.
 */
function partOf(red: number, green: number, blue: number): 'grass' | 'tree' | 'water' | 'rock' | 'other' {
  if (green > red && green > blue * 1.1) return red > 0.6 * green ? 'grass' : 'tree'
  if (blue > 140 && green > red && blue > 1.5 * red) return 'water'
  // The rock of the hills, the mountains and the loose stones: a grey that leans a little to blue.
  return blue > red && blue - red < ROCK_BLUE ? 'rock' : 'other'
}
/** A grey is rock when it has at most this much more blue than red. */
const ROCK_BLUE = 30

/**
 * The pack's rock is a slate blue, cold among the wood and the cream stone: it is repainted, lighter and warmer, in the
 * pale stone of the snow globe's walls and of its quarry.
 */
const WARM_ROCK = [1.3, 1.2, 1.02]
const rockIn = (colour: number[]) => calm(colour).map((own, nth) => own * WARM_ROCK[nth])

/** The colour of the lake around the map: the rivers take it too, in every season. */
export const WATER = 0x64acc4
/** The blue of the surface of the pack's rivers: what is bluer still comes out as bright as a colour can be. */
const PACK_WATER = 217
/** The water of the rivers in our colour, as light or dark as the pack shaded it. */
const waterOf = (blue: number) => [WATER >> 16, (WATER >> 8) & 255, WATER & 255].map((part) => (part * blue) / PACK_WATER)

/** In autumn the leaves turn: dark ones to russet, light ones to honey, keeping a little of their own green; never orange. */
const AUTUMN = 0.85
const leafIn = (red: number, green: number, blue: number) => {
  const light = Math.min(1, Math.max(0, (green - 60) / 120))
  const turned = [170 + 50 * light, 86 + 86 * light, 48 + 30 * light]
  return [red, green, blue].map((own, nth) => own + (turned[nth] - own) * AUTUMN)
}

/**
 * The pack is painted in bright, pure colours, Rodin's pieces in soft ones: every colour of the pack keeps this much
 * of its own, and leans a little to the warm light of the snow globe, so that both look of one hand.
 */
const [KEEPS, WARMTH] = [0.62, [1.03, 0.98, 0.9]]
const calm = ([red, green, blue]: number[]) => {
  const light = 0.299 * red + 0.587 * green + 0.114 * blue
  return [red, green, blue].map((own, nth) => (light + (own - light) * KEEPS) * WARMTH[nth])
}

/**
 * The flagstones of the pack's roads are orange and salmon, and orange is kept for what lives: every light, warm
 * colour of the pack leans this much to the pale sand of the plaza's stone. Trunks and earth, darker, keep theirs.
 */
const [PAVING_LIGHT, PAVING_SAND, SANDED] = [140, [1.06, 1.0, 0.86], 0.55]
const sanded = (colour: number[]) => {
  const [red, green, blue] = colour
  const light = 0.299 * red + 0.587 * green + 0.114 * blue
  const isPaving = red > green && green >= blue && light > PAVING_LIGHT
  return isPaving ? colour.map((own, nth) => own + (light * PAVING_SAND[nth] - own) * SANDED) : colour
}

/** Felt keeps this much of a green's strength, and of its light. */
const FELT = [0.72, 0.93]
const felt = (colour: number[]) => {
  const light = 0.299 * colour[0] + 0.587 * colour[1] + 0.114 * colour[2]
  return colour.map((own) => (light + (own - light) * FELT[0]) * FELT[1])
}

/** The pack's grass is an acid yellow: ours is a soft, deep meadow green, as felt. Trees keep their own, unless `isAutumn`. */
function inSummer(picture: THREE.Texture, isAutumn = false): THREE.Texture {
  return repainted(picture, (red, green, blue) => {
    const part = partOf(red, green, blue)
    if (part === 'water') return waterOf(blue)
    if (part === 'grass') return felt(calm([red * 0.72, green * 0.88, blue * 1.2]))
    if (part === 'rock') return rockIn([red, green, blue])
    if (part === 'tree') return calm(isAutumn ? leafIn(red, green, blue) : [red, green, blue])
    return sanded(calm([red, green, blue]))
  })
}

/**
 * Under snow, grass turns a white that keeps its shading, and trees are frosted, still dark and green enough to stand out.
 */
function underSnow(picture: THREE.Texture): THREE.Texture {
  return repainted(picture, (red, green, blue) => {
    const part = partOf(red, green, blue)
    const shade = 226 + (26 * (red + green + blue)) / 765
    const snow = [shade - 9, shade - 3, shade + 3]
    if (part === 'grass') return snow
    if (part === 'tree') return calm([red, green, blue]).map((own, nth) => own + (snow[nth] - own) * 0.35)
    if (part === 'rock') return rockIn([red, green, blue])
    return part === 'water' ? waterOf(blue) : sanded(calm([red, green, blue]))
  })
}

/** Cover the land with snow, or uncover it. */
export function setSnow(isSnowy: boolean) {
  // The snowy picture is only made the first time snow is asked for.
  if (!isSnowy && !seasons) return
  seasons ??= { summer: shared().map!, winter: underSnow(pack) }
  for (const material of [shared(), ...copies]) material.map = isSnowy ? seasons.winter : seasons.summer
  snowfall.value = isSnowy ? 1 : 0
}

// ------------------------------------------------------------ which model

/** The road and river hexagons the pack offers, in the shapes of the map (see `ROAD_SHAPES`). */
const ROADS = {
  hex_road_M: ROAD_SHAPES.end,
  hex_road_A: ROAD_SHAPES.straight,
  hex_road_B: ROAD_SHAPES.bend,
  hex_road_C: ROAD_SHAPES.sharp,
  hex_road_F: ROAD_SHAPES.fork,
  hex_road_E: ROAD_SHAPES.forkLeft,
  hex_road_D: ROAD_SHAPES.wye,
  hex_road_G: ROAD_SHAPES.fan,
  hex_road_H: ROAD_SHAPES.four,
  hex_road_I: ROAD_SHAPES.twoPairs,
  hex_road_J: ROAD_SHAPES.fourInARow,
  hex_road_K: ROAD_SHAPES.five,
  hex_road_L: ROAD_SHAPES.all,
}
const RIVERS = { hex_river_A: ROAD_SHAPES.straight, hex_river_B: ROAD_SHAPES.bend }

/** The hexagon among `shapes` that leads to the given neighbours, and how many sixths to turn it. */
function shapeFor(shapes: Record<string, number[]>, exits: number[], otherwise: string): { name: string; turn: number } {
  for (const [name, leads] of Object.entries(shapes)) {
    const turn = turnOf(leads, exits)
    if (turn !== undefined) return { name, turn }
  }
  return { name: otherwise, turn: 0 }
}

/** A road hexagon, of the shape that leads to exactly these neighbours: the pack has them all. */
export const roadFor = (exits: number[]) => shapeFor(ROADS, exits, 'hex_road_L')
export const riverFor = (exits: number[]) => shapeFor(RIVERS, exits, 'hex_river_A')

/**
 * The building of the nth of a snow globe's departments: of the kind of its land (see `LANDS`), taken in turn
 * among the departments of that land, roofed in the land's colour.
 */
export function buildingFor(taskTypes: string[], nth: number): string {
  const land = quarterOf(taskTypes[nth])
  const { buildings, roof } = LANDS[land]
  const before = taskTypes.slice(0, nth).filter((taskType) => quarterOf(taskType) === land).length
  return `building_${buildings[before % buildings.length]}_${roof}`
}
