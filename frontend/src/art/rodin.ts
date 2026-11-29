import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { LANDS, type Quarter } from '../model/quarters'
import { PAD_TOP } from './figures'
import { fetchKept, forgetOldFiles, register, snowCapped } from './kit'

/**
 * The pieces made with Hyper3D Rodin for the snow globe: warm timber steampunk workshops, the buildings of the plaza,
 * props and trees. Each file holds one textured mesh, centred on its middle, facing south (+z); it is drawn here
 * at the size the snow globe wants, standing on the ground, under the name the rest of the code knows it by.
 * The files are light: about 3 000 triangles a building and pictures of 512 pixels, made lighter still by
 * tools/slim_rodin.py, to run on every new file. Only the files drawn are kept in the folder: all of it is shipped.
 */
const files = import.meta.glob('./rodin/*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>

/** A section of fence is this long, a little short of a side of a hexagon, and at most this thick. */
const [FENCE_LONG, FENCE_THICK] = [1.1, 0.11]

/**
 * Under which name each file is drawn, how wide its largest side on the ground, and at most how tall.
 * Workshops come in three builds, each of one size in every land: halls, low and wide; houses; towers, none taller than
 * 2.3, so that the chapel, drawn more than twice its size, stands over all of them, also over a workshop grown on a large parcel.
 */
const PIECES: [name: string, file: string, width: number, height: number][] = [
  // The workshops of each land, of its roof colour as the code names them.
  ['building_sawmill_red', 'sawmill', 1.75, 2],
  ['building_forge_red', 'forge', 1.7, 1.9],
  ['building_tower_blue', 'tower', 1.6, 2.3],
  ['building_glasshouse_blue', 'glasshouse', 1.9, 1.8],
  ['building_projector_blue', 'projector', 1.65, 2.3],
  ['building_clockmarket_yellow', 'clockmarket', 1.75, 2],
  ['building_windcottage_yellow', 'windcottage', 1.5, 2.2],
  ['building_observatory_yellow', 'observatory', 1.65, 2.2],
  ['building_lumberyard_red', 'lumberyard', 1.9, 2.0],
  ['building_gearworks_red', 'gearworks', 1.5, 2.2],
  ['building_studio_blue', 'studio', 1.9, 2.0],
  ['building_animhall_blue', 'animhall_v2', 1.9, 2.0],
  ['building_gramophone_blue', 'gramophone_v2', 1.65, 2.3],
  ['building_editinghouse_blue', 'editinghouse', 1.7, 2.2],
  ['building_markethall_yellow', 'markethall', 1.75, 2.0],
  ['building_tradingpost_yellow', 'tradingpost', 1.75, 2.0],
  ['building_inventor_yellow', 'inventor', 1.4, 2.3],
  ['building_teashop_yellow', 'teashop', 1.75, 2.0],
  ['building_bakery_yellow', 'bakery', 1.7, 2.0],
  ['building_postoffice_yellow', 'postoffice', 1.6, 2.3],
  ['building_glassworks_red', 'glassworks', 1.75, 2.2],
  ['building_dyeworks_red', 'dyeworks', 1.7, 2.2],
  ['building_belltower_red', 'belltower', 1.6, 2.3],
  ['building_lighthouse_blue', 'lighthouse', 1.4, 2.3],
  ['building_clocktower_blue', 'clocktower', 1.3, 2.3],
  ['building_domeobs_blue', 'domeobs', 1.7, 2.1],
  ['building_stilthouse_yellow', 'stilthouse', 1.6, 2.2],
  ['building_treehouse_yellow', 'treehouse', 1.7, 2.0],
  ['building_mushroom_yellow', 'mushroom', 1.6, 2.0],
  ['building_windbakery_yellow', 'windbakery', 1.7, 2.2],
  ['building_townhouse_yellow', 'townhouse', 1.45, 2.3],
  // The plaza.
  // The chapel of the light slate roof, as tall as the dark one it replaces; the warehouse, the largest house of the plaza.
  ['chapel', 'chapel_light', 1.23, 1.9],
  ['warehouse', 'warehouse_honey', 2.2, 1.9],
  // The landing pad: a disc of cream stone with a brass compass rose, a windsock on a pole at its edge.
  ['landing_pad', 'landing_pad_edge', 1.8, 1.8],
  // The open-air review: curtains of deep burgundy round the screen, benches about it.
  ['cinema', 'cinema_burgundy', 1.6, 1.7],
  // The bridge of cream stone where the road crosses the river, its arch standing in the river bed.
  ['building_bridge_A', 'stonebridge_cream', 2.0, 1.0],
  ['footbridge', 'footbridge', 0.9, 0.35],
  // The canoe of the deliveries: varnished cedar, leather seats. The snow globe draws it larger than life.
  ['canoe', 'canoe_luxe', 1.0, 0.2],
  // The boathouse of the deliveries: a small timber house on the bank, its pier before its door, out over the water.
  ['boathouse', 'boathouse', 2.3, 1.7],
  // The rock of the cascade: a cliff of warm granite, stepped, a channel cut down its front. Nearly as tall as the chapel.
  ['cascade_rock', 'cascade_rock', 5.2, 4.2],
  ['building_windmill_yellow', 'windmill', 1.4, 2.0],
  // The render farm: a quarry in the mountain. The snow globe draws it larger still, so that its rock runs into the slopes.
  ['quarry', 'quarry', 2.6, 2.3],
  // What lies about the yards, drawn there 1.4 times as large, and the squares.
  ['cat_on_barrels', 'cat', 0.18, 0.22],
  ['robot', 'robot', 0.26, 0.26],
  ['lantern', 'lamp', 0.3, 0.95],
  // A few firs, for the small squares of the snow globe only: the forest is the pack's.
  ['oldfir', 'oldfir', 0.62, 1.6],
  ['firtrio', 'firtrio', 0.85, 1.1],
  // Props in place of the pack's, under its names, and new ones.
  ['barrel', 'barrels', 0.24, 0.22],
  ['crate_B_small', 'crates', 0.2, 0.2],
  ['resource_lumber', 'lumber', 0.6, 0.25],
  ['wheelbarrow', 'barrow', 0.4, 0.28],
  ['well', 'well', 0.32, 0.42],
  ['bench', 'bench', 0.3, 0.2],
  ['gear_crates', 'gearcrates', 0.28, 0.22],
  ['beehives', 'beehives', 0.26, 0.24],
  ['flower_cart', 'flowercart', 0.3, 0.3],
  ['anvil', 'anvil', 0.2, 0.2],
  ['boiler', 'boiler', 0.22, 0.3],
  ['pumpkins', 'pumpkins', 0.3, 0.22],
  // What edges the lots: one straight section each, a side of a hexagon long, low and thin.
  ['fence_picket', 'fence_picket_v3', FENCE_LONG, 0.24],
  ['fence_hedge', 'hedge_low', FENCE_LONG, 0.2],
  ['fence_wall', 'wall_stone_low', FENCE_LONG, 0.2],
  ['fence_railing', 'railing_iron', FENCE_LONG, 0.26],
]

/** The pieces whose warm, bright windows light up at night. */
const LIT = /^(building_|chapel|quarry|boathouse)/
/** What a piece is, for its colours: a building, a tree, a thing of pale stone or white paint, or any other prop. */
type Kind = 'building' | 'tree' | 'stone' | 'prop'
const BUILT = /^(building_|chapel|warehouse|cinema|footbridge|quarry|boathouse|cascade_rock)/
/** How much of the landing pad's file is its disc of stone, of its whole height: the rest is the pole and its windsock. */
const PAD_DISC = 0.318
/** The stone bridge stands this deep in the river bed: its feet in the water, its deck humped over the lane. */
const BRIDGE_SUNK = 0.4
/** The boathouse stands this deep in its bank: its footing of rock is let into the ground, the piles of its pier reach the water. */
const BOATHOUSE_SUNK = 0.14
/** How much of the canoe's height lies under the water. */
const CANOE_DRAUGHT = 0.3
/** What keeps its greens: the firs of the squares, and the hedge. */
const TREES = new Set(['oldfir', 'firtrio', 'fence_hedge'])
/** What keeps its pale, cool colours: leaning to timber as the rest, cream stone and white paint would turn pink. */
const STONE = new Set(['fence_wall', 'fence_picket', 'landing_pad'])

/** How lit the windows are: 0 by day, 1 at night. The sky sets it. */
export const windowsLit = { value: 0 }
/** How far the night has fallen, from 0 to 1. The sky sets it. */
export const nightfall = { value: 0 }
/**
 * At night a lit window glows this many times its painted colour; and the fill light of every piece dims by the first
 * share, its palest parts, a slate roof or a wall of plaster, by the second as well. Those palest parts are also drawn
 * deeper under the moon, by the third share: the windows and the lamps carry the picture, no roof shines in the dark.
 */
const WINDOW_GLOW = 2.7
const [FILL_DIMMED, PALE_DIMMED, PALE_DEEPENED] = [0.45, 0.4, 0.5]

/**
 * Windows light up at night: Rodin paints them warm and bright, so the warm bright parts of the picture glow.
 * Warm enough to be lamplight, that is: a wall of cream plaster is bright and a little warm, and must not glow.
 * Snow lies on the roofs as on the pack's models.
 */
function lit(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  snowCapped(material)
  const snow = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    snow(shader, renderer)
    shader.uniforms.uLit = windowsLit
    shader.fragmentShader = `uniform float uLit;
${shader.fragmentShader}`.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float warm = smoothstep(0.65, 0.88, asPainted.r) * smoothstep(0.3, 0.45, asPainted.r - asPainted.b);
      totalEmissiveRadiance += diffuseColor.rgb * warm * uLit * ${WINDOW_GLOW.toFixed(1)};`,
    )
  }
  return material
}

/**
 * One grading for every piece, so that they look of one hand with each other and with the pack: their pictures read a
 * little softer, as painted in flat colours; colours a little calmer; all in the same warm light.
 */
function graded(material: THREE.MeshStandardMaterial, kind: Kind, isLit: boolean, lift = 1): THREE.MeshStandardMaterial {
  const before = material.onBeforeCompile
  // How much of its own colour each kind keeps, and how much it leans to the snow globe's warm timber: buildings most of
  // all, so that they match one another; trees keep calm greens. Buildings keep nearly all of their colour: honey
  // wood, terracotta, slate and painted shutters, beside a base of blond wood and tan leather, must not read grey.
  // Things of the yards are graded as the buildings they stand by, with less of a fill light: they are small, and lie low.
  // The palest parts of a building, white plaster in the sun, are drawn that much deeper: no house is whiter than the stone of the plaza.
  const [keeps, leans, fill, pales] = { building: [0.86, 0.18, FILL, 0.35], tree: [0.62, 0.1, 0, 0], stone: [0.7, 0.08, FILL / 2, 0], prop: [0.9, 0.14, FILL / 2, 0] }[kind]
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer)
    shader.uniforms.uLift = { value: lift }
    shader.uniforms.uNight = nightfall
    shader.fragmentShader = `uniform float uLift;
uniform float uNight;
vec3 graded(vec3 own) {
  float light = dot(own, vec3(0.299, 0.587, 0.114));
  vec3 calm = mix(vec3(light), own, ${keeps.toFixed(2)});
  return mix(calm, light * vec3(1.12, 0.95, 0.76), ${leans.toFixed(2)}) * vec3(1.04, 1.0, 0.92) * (1.0 - ${pales.toFixed(2)} * smoothstep(0.55, 1.05, light));
}
${shader.fragmentShader}`.replace(
      '#include <map_fragment>',
      `vec4 painted = texture2D(map, vMapUv, 1.2);
      // The colours as painted tell the windows from the walls: a lifted wall is not a lit window.
      vec3 asPainted = painted.rgb;
      diffuseColor *= vec4(pow(painted.rgb, vec3(uLift)), painted.a);
      diffuseColor.rgb = graded(diffuseColor.rgb);
      float paleness = smoothstep(0.3, 0.75, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));
      diffuseColor.rgb *= 1.0 - uNight * ${PALE_DEEPENED.toFixed(2)} * paleness;
      totalEmissiveRadiance += diffuseColor.rgb * ${fill.toFixed(2)} * (1.0 - uNight * (${FILL_DIMMED.toFixed(2)} + ${PALE_DIMMED.toFixed(2)} * paleness));`,
    )
  }
  // three.js tells programs apart by the text of this function, the same for every piece: each kind, lit or not, gets
  // a program of its own, or one would be drawn with another's.
  material.customProgramCacheKey = () => `rodin ${kind}${isLit ? ' lit' : ''}`
  return material
}

/** Buildings glow with this much of their own colours, as a fill light: their shaded sides are not black. */
const FILL = 0.29
/** Every piece is painted in the dim light of a dusk: among the pack's bright colours, all are drawn this much lighter. */
const BRIGHT = 1.45

/** The land each workshop is built in, by the name of its piece. */
const LAND_OF = new Map(Object.entries(LANDS).flatMap(([land, { buildings, roof }]) => buildings.map((kind): [string, Quarter] => [`building_${kind}_${roof}`, land as Quarter])))
/**
 * Rodin painted some workshops nearly black and others nearly white. Each is brought to the same light on the whole,
 * from 0 to 1, and nearly all the way: dark timber stays a little darker, pale plaster a little paler.
 */
const [WORKSHOP_LIGHT, LEVELLED] = [0.47, 0.85]
/** A faint tint shared by the workshops of a land: russet for the makers of assets, slate for the shots, honey for the rest. */
const LAND_TINT: Record<Quarter, THREE.Color> = {
  assets: new THREE.Color(1.1, 0.97, 0.88),
  shots: new THREE.Color(0.93, 0.99, 1.1),
  others: new THREE.Color(1.07, 1.01, 0.88),
}

/**
 * What is not a workshop is levelled the same way, to the light of what it is made of, so that a barrel by a door is
 * of the same timber as the door: the first that fits.
 */
const MADE_OF: [piece: RegExp, light: number][] = [
  // The chapel, painted the palest house of all, is of the workshops' light: it stands out by its size and its spire.
  [/^chapel$/, 0.44],
  // Wrought iron: dark, never black.
  [/^(fence_railing|anvil)$/, 0.22],
  // Pale stone and painted wood.
  [/^fence_picket$/, 0.74],
  [/^(fence_wall|landing_pad|lantern)$/, 0.54],
  // Greens: the firs of the squares and the hedge, as deep as the forest.
  [/^(oldfir|firtrio|fence_hedge)$/, 0.26],
  // Rock and old stone.
  [/^(quarry|building_bridge_A|cascade_rock)$/, 0.38],
  // Everything else is timber, a little deeper than the walls of the workshops.
  [/./, 0.42],
]

/** How light a picture is on the whole, from 0 to 1: the mean of its colours, read small. */
function lightOf(picture: THREE.Texture): number {
  const canvas = Object.assign(document.createElement('canvas'), { width: 32, height: 32 })
  const context = canvas.getContext('2d')!
  context.drawImage(picture.image as CanvasImageSource, 0, 0, 32, 32)
  const { data } = context.getImageData(0, 0, 32, 32)
  let light = 0
  for (let at = 0; at < data.length; at += 4) light += 0.299 * data[at] + 0.587 * data[at + 1] + 0.114 * data[at + 2]
  return light / (data.length / 4) / 255
}

/** What the warehouse's colours are multiplied by: less of the pink of its roof, a honey as the chapel's timber. */
const HONEY = new THREE.Color(1, 0.93, 0.8)
/** What the pickets' colours are multiplied by: painted a grey white, they are drawn an ivory, as the cream stone about them. */
const IVORY = new THREE.Color(1, 0.96, 0.86)
/** What the colours of the quarry and of the cascade's rock are multiplied by: less blue, a little more red. */
const WARM_STONE = new THREE.Color(1.18, 0.98, 0.7)

/** The windmill comes in two meshes, its tower and its sails: the sails turn about their hub, under the name the pack gave its fan. */
const FAN = 'building_windmill_top_fan_yellow'

/** The one mesh of a file, its shape moved and sized so that it stands on the ground in the middle, `width` wide at most, `height` tall at most. */
function standing(scene: THREE.Object3D, name: string, width: number, height: number): THREE.Object3D {
  scene.updateMatrixWorld(true)
  const meshes: THREE.Mesh[] = []
  scene.traverse((part) => (part as THREE.Mesh).isMesh && meshes.push(part as THREE.Mesh))
  const box = new THREE.Box3().setFromObject(scene)
  const size = box.getSize(new THREE.Vector3())
  const across = width / Math.max(size.x, size.z)
  // Pieces keep their proportions.
  const wide = Math.min(across, height / size.y)
  const tall = wide
  // A bridge lies along z, as the pack's, the stone one with its arch down in the river bed; others stand on the ground.
  // A fence lies along z too. It is as long and as high as asked, whatever the proportions of its file, and stays thin.
  const isBridge = name === 'building_bridge_A' || name === 'footbridge'
  const isFence = name.startsWith('fence_')
  const thin = Math.min(across, FENCE_THICK / Math.min(size.x, size.z))
  const scale = !isFence ? new THREE.Vector3(wide, tall, wide) : size.x > size.z ? new THREE.Vector3(across, height / size.y, thin) : new THREE.Vector3(thin, height / size.y, across)
  // The canoe lies along x instead: the river steers it as a thing drawn west to east.
  const isTurned = isBridge || isFence ? size.x > size.z : name === 'canoe' && size.z > size.x
  const lying = isTurned ? new THREE.Matrix4().makeRotationY(Math.PI / 2) : new THREE.Matrix4()
  // The pack's bridge, whose place the stone one takes, is drawn across its hexagon from corner side to corner side,
  // a twelfth of a turn from z: so is this one, or it would lie askew on the lane.
  if (name === 'building_bridge_A') lying.premultiply(new THREE.Matrix4().makeRotationY(Math.PI / 6))
  // The landing pad's thick disc is let into the ground: its top is where a parachute puts its load down.
  // The canoe floats: this much of its hull is under the water.
  const sunk = name === 'building_bridge_A' ? -BRIDGE_SUNK : name === 'boathouse' ? -BOATHOUSE_SUNK : name === 'landing_pad' ? PAD_TOP - PAD_DISC * size.y * wide : name === 'canoe' ? -CANOE_DRAUGHT * size.y * wide : 0
  const middle = box.getCenter(new THREE.Vector3())
  // Every mesh of the file moves as one: to the middle of the ground, its bottom on it, at the size wanted.
  const placing = new THREE.Matrix4().makeTranslation(0, sunk, 0).multiply(lying).multiply(new THREE.Matrix4().makeScale(scale.x, scale.y, scale.z)).multiply(new THREE.Matrix4().makeTranslation(-middle.x, -box.min.y, -middle.z))
  const material = meshes[0].material as THREE.MeshStandardMaterial
  // Rodin's materials are two-sided; the snow globe's are not, and the backs of walls are never seen. The canoe is open:
  // one looks into its hull.
  material.side = name === 'canoe' ? THREE.DoubleSide : THREE.FrontSide
  // Matte: Rodin's maps make parts of metal, which with nothing to reflect come out black. Everything is painted wood and stone.
  Object.assign(material, { metalness: 0, metalnessMap: null, roughness: 0.85, roughnessMap: null })
  const kind: Kind = TREES.has(name) ? 'tree' : STONE.has(name) ? 'stone' : BUILT.test(name) ? 'building' : 'prop'
  material.color.multiplyScalar(BRIGHT)
  // The warehouse is painted in pale honey wood, its roof a pale pink: its colours are pulled to the chapel's timber.
  if (name === 'warehouse') material.color.multiply(HONEY)
  if (name === 'fence_picket') material.color.multiply(IVORY)
  // Every piece is levelled with the others of its kind: a power under 1 lifts a dark picture, over 1 deepens a pale
  // one, and neither burns out its lights. A workshop then takes the tint of its land.
  const land = LAND_OF.get(name)
  const light = land ? WORKSHOP_LIGHT : MADE_OF.find(([piece]) => piece.test(name))![1]
  const lift = light ? 1 + (Math.log(light) / Math.log(lightOf(material.map!)) - 1) * LEVELLED : 1
  if (land) material.color.multiply(LAND_TINT[land])
  // The rock of the quarry and of the cascade is painted a cold blue-grey: warmed to the stone of the snowglobe.
  if (name === 'quarry' || name === 'cascade_rock') material.color.multiply(WARM_STONE)
  const shared = graded(LIT.test(name) ? lit(material) : snowCapped(material), kind, LIT.test(name), lift)
  const parts = meshes.map((mesh) => new THREE.Mesh(mesh.geometry.clone().applyMatrix4(placing.clone().multiply(mesh.matrixWorld)), shared))
  if (parts.length === 1) return Object.assign(parts[0], { name })
  // A mill: its body, and its sails on a hub that turns about the axis they face.
  const [tower, sails] = parts
  // The hub is the middle of the sails' own points: a file made lighter keeps the points of both its meshes together,
  // and the middle of them all is the middle of the building.
  const [points, corners, point, reach] = [sails.geometry.getAttribute('position'), sails.geometry.getIndex(), new THREE.Vector3(), new THREE.Box3()]
  for (let nth = 0; nth < (corners?.count ?? points.count); nth++) reach.expandByPoint(point.fromBufferAttribute(points, corners?.getX(nth) ?? nth))
  const [hub, span] = [reach.getCenter(new THREE.Vector3()), reach.getSize(new THREE.Vector3())]
  sails.geometry.translate(-hub.x, -hub.y, -hub.z)
  const fan = new THREE.Group().add(sails)
  fan.position.copy(hub)
  // They turn about the axis they face: the one they are thinnest along.
  fan.userData.axis = span.x < span.z ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1)
  // The big windmill is drawn whole, its fan under the name the pack gave it.
  if (name === 'building_windmill_yellow') return Object.assign(new THREE.Group().add(tower, Object.assign(fan, { name: FAN })), { name })
  // A workshop is drawn among others of its kind, in one piece: its sails are a model of their own, to set on it.
  register(`${name}_fan`, Object.assign(new THREE.Group().add(fan), { name: `${name}_fan` }))
  return Object.assign(tower, { name })
}

/** Fetch every piece, all at once, from the browser's own copies after the first visit, and draw each under its name. Call after `loadKit`. */
export async function loadRodin(onShare: (share: number) => void = () => {}) {
  const loader = new GLTFLoader()
  let done = 0
  await Promise.all(
    PIECES.map(async ([name, file, width, height]) => {
      const { scene } = await loader.parseAsync(await fetchKept(files[`./rodin/${file}.glb`]), '')
      register(name, standing(scene, name, width, height))
      onShare(++done / PIECES.length)
    }),
  )
  void forgetOldFiles()
}
