import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { register, snowCapped } from './kit'

/**
 * The pieces made with Hyper3D Rodin for the village: warm timber steampunk workshops, the buildings of the plaza,
 * props and trees. Each file holds one textured mesh, centred on its middle, facing south (+z); it is drawn here
 * at the size the village wants, standing on the ground, under the name the rest of the code knows it by.
 * The files are light: about 3 000 triangles a building and pictures of 512 pixels.
 */
const files = import.meta.glob('./rodin/*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>

/** Under which name each file is drawn, how wide its largest side on the ground, and at most how tall. */
const PIECES: [name: string, file: string, width: number, height: number][] = [
  // The workshops of each land, of its roof colour as the code names them.
  ['building_sawmill_red', 'sawmill', 1.75, 2],
  ['building_forge_red', 'forge', 1.7, 1.9],
  ['building_tower_blue', 'tower', 1.6, 2.4],
  ['building_glasshouse_blue', 'glasshouse', 1.75, 1.8],
  ['building_projector_blue', 'projector', 1.65, 2.3],
  ['building_clockmarket_yellow', 'clockmarket', 1.75, 2],
  ['building_windcottage_yellow', 'windcottage', 1.5, 2.2],
  ['building_observatory_yellow', 'observatory', 1.65, 2.2],
  ['building_lumberyard_red', 'lumberyard', 1.75, 2.0],
  ['building_gearworks_red', 'gearworks', 1.5, 2.4],
  ['building_studio_blue', 'studio', 1.75, 2.0],
  ['building_animhall_blue', 'animhall', 1.7, 2.2],
  ['building_gramophone_blue', 'gramophone', 1.65, 2.3],
  ['building_editinghouse_blue', 'editinghouse', 1.7, 2.2],
  ['building_markethall_yellow', 'markethall', 1.75, 2.0],
  ['building_tradingpost_yellow', 'tradingpost', 1.75, 2.0],
  ['building_inventor_yellow', 'inventor', 1.4, 2.4],
  ['building_teashop_yellow', 'teashop', 1.75, 2.0],
  ['building_bakery_yellow', 'bakery', 1.7, 2.0],
  ['building_postoffice_yellow', 'postoffice', 1.6, 2.3],
  ['building_glassworks_red', 'glassworks', 1.75, 2.2],
  ['building_dyeworks_red', 'dyeworks', 1.7, 2.2],
  ['building_belltower_red', 'belltower', 1.6, 2.6],
  ['building_lighthouse_blue', 'lighthouse', 1.4, 2.7],
  ['building_airdock_blue', 'airdock', 1.5, 2.8],
  ['building_clocktower_blue', 'clocktower', 1.3, 2.8],
  ['building_domeobs_blue', 'domeobs', 1.7, 2.1],
  ['building_stilthouse_yellow', 'stilthouse', 1.6, 2.4],
  ['building_treehouse_yellow', 'treehouse', 1.7, 2.7],
  ['building_mushroom_yellow', 'mushroom', 1.6, 2.0],
  ['building_windbakery_yellow', 'windbakery', 1.7, 2.2],
  ['building_townhouse_yellow', 'townhouse', 1.3, 2.7],
  // The plaza.
  ['chapel', 'chapel', 1.15, 1.9],
  // The rock the chapel is perched on: stretched to the width of a hexagon, whatever its own build.
  ['crag', 'crag', 2.0, 2.0],
  ['warehouse', 'warehouse', 1.6, 1.4],
  // The open-air review: red curtains round the screen, benches about it.
  ['cinema', 'cinema', 1.6, 1.7],
  // The stone bridge where the road crosses the river, its arch sunk into the river bed as the pack's.
  ['building_bridge_A', 'stonebridge', 2.0, 1.0],
  ['footbridge', 'footbridge', 0.9, 0.35],
  ['building_windmill_yellow', 'windmill', 1.4, 2.0],
  // What lies about the yards, drawn there 1.4 times as large, and the squares.
  ['steam_cart', 'cart', 0.32, 0.26],
  ['pump', 'pump', 0.2, 0.24],
  ['market_tent', 'tent', 0.3, 0.32],
  ['cat_on_barrels', 'cat', 0.18, 0.22],
  ['brass_owl', 'owl', 0.12, 0.22],
  ['robot', 'robot', 0.26, 0.26],
  ['lantern', 'lamp', 0.3, 0.95],
  ['oak', 'oak', 0.75, 1.1],
  ['maple', 'maple', 0.75, 1.0],
  ['pine', 'pine', 0.6, 1.3],
  ['birch', 'birch', 0.6, 1.2],
  ['poplar', 'poplar', 0.4, 1.45],
  ['willow', 'willow', 0.85, 1.1],
  ['cherry', 'cherry', 0.75, 1.0],
  ['spruce', 'spruce', 0.55, 1.35],
  ['bush', 'bush', 0.5, 0.35],
  ['umbrellapine', 'umbrellapine', 0.85, 1.2],
  ['goldtree', 'goldtree', 0.75, 1.05],
  // Props in place of the pack's, under its names, and new ones.
  ['barrel', 'barrels', 0.24, 0.22],
  ['crate_B_small', 'crates', 0.2, 0.2],
  ['resource_lumber', 'lumber', 0.6, 0.25],
  ['wheelbarrow', 'barrow', 0.4, 0.28],
  ['sack_pile', 'sacks', 0.22, 0.14],
  ['well', 'well', 0.32, 0.42],
  ['bench', 'bench', 0.3, 0.2],
  ['signpost', 'signpost', 0.16, 0.42],
  ['gear_crates', 'gearcrates', 0.28, 0.22],
  ['beehives', 'beehives', 0.26, 0.24],
  ['flower_cart', 'flowercart', 0.3, 0.3],
  ['anvil', 'anvil', 0.2, 0.2],
  ['boiler', 'boiler', 0.22, 0.3],
  ['postbox', 'postbox', 0.13, 0.38],
  ['pumpkins', 'pumpkins', 0.3, 0.22],
  ['cargo', 'cargo', 0.28, 0.32],
  // In the sky.
  ['airship', 'airship', 1.8, 1.2],
  ['balloon', 'balloon', 0.9, 1.5],
]

/** The pieces whose warm, bright windows light up at night. */
const LIT = /^(building_|chapel|warehouse)/

/** How lit the windows are: 0 by day, 1 at night. The sky sets it. */
export const windowsLit = { value: 0 }

/**
 * Windows light up at night: Rodin paints them warm and bright, so the warm bright parts of the picture glow.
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
      float warm = smoothstep(0.55, 0.85, diffuseColor.r) * smoothstep(0.05, 0.25, diffuseColor.r - diffuseColor.b);
      totalEmissiveRadiance += diffuseColor.rgb * warm * uLit * 3.0;`,
    )
  }
  return material
}

/**
 * One grading for every piece, so that they look of one hand with each other and with the pack: their pictures read a
 * little softer, as painted in flat colours; colours a little calmer; all in the same warm light.
 */
function graded(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const before = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
        diffuseColor *= texture2D(map, vMapUv, 1.2);
      #endif
      {
        float light = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb = mix(vec3(light), diffuseColor.rgb, 0.8) * vec3(1.05, 1.0, 0.9);
      }`,
    )
  }
  return material
}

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
  // Pieces keep their proportions, but for the rock, which is stretched to fill its hexagon at the height wanted.
  const [wide, tall] = name === 'crag' ? [across, height / size.y] : Array(2).fill(Math.min(across, height / size.y))
  // A bridge lies along z, as the pack's, the stone one with its arch down in the river bed; others stand on the ground.
  const isBridge = name === 'building_bridge_A' || name === 'footbridge'
  const lying = isBridge && size.x > size.z ? new THREE.Matrix4().makeRotationY(Math.PI / 2) : new THREE.Matrix4()
  const sunk = name === 'building_bridge_A' ? -0.75 : 0
  const middle = box.getCenter(new THREE.Vector3())
  // Every mesh of the file moves as one: to the middle of the ground, its bottom on it, at the size wanted.
  const placing = new THREE.Matrix4().makeTranslation(0, sunk, 0).multiply(lying).multiply(new THREE.Matrix4().makeScale(wide, tall, wide)).multiply(new THREE.Matrix4().makeTranslation(-middle.x, -box.min.y, -middle.z))
  const material = meshes[0].material as THREE.MeshStandardMaterial
  // Rodin's materials are two-sided; the village's are not, and the backs of walls are never seen.
  material.side = THREE.FrontSide
  // Matte: Rodin's maps make parts of metal, which with nothing to reflect come out black. Everything is painted wood and stone.
  Object.assign(material, { metalness: 0, metalnessMap: null, roughness: 0.85, roughnessMap: null })
  // Rodin paints in the dim light of a dusk; among the pack's bright colours, a little lighter.
  material.color.multiplyScalar(1.3)
  // And a fill light of its own colours, so that its shaded sides are not black among the pack's bright ones.
  Object.assign(material, { emissive: new THREE.Color(0xffffff), emissiveMap: material.map, emissiveIntensity: 0.5 })
  const shared = graded(LIT.test(name) ? lit(material) : snowCapped(material))
  const parts = meshes.map((mesh) => new THREE.Mesh(mesh.geometry.clone().applyMatrix4(placing.clone().multiply(mesh.matrixWorld)), shared))
  if (parts.length === 1) return Object.assign(parts[0], { name })
  // A mill: its body, and its sails on a hub that turns about the axis they face.
  const [tower, sails] = parts
  sails.geometry.computeBoundingBox()
  const hub = sails.geometry.boundingBox!.getCenter(new THREE.Vector3())
  sails.geometry.translate(-hub.x, -hub.y, -hub.z)
  const fan = new THREE.Group().add(sails)
  fan.position.copy(hub)
  // The big windmill is drawn whole, its fan under the name the pack gave it.
  if (name === 'building_windmill_yellow') return Object.assign(new THREE.Group().add(tower, Object.assign(fan, { name: FAN })), { name })
  // A workshop is drawn among others of its kind, in one piece: its sails are a model of their own, to set on it.
  register(`${name}_fan`, Object.assign(new THREE.Group().add(fan), { name: `${name}_fan` }))
  return Object.assign(tower, { name })
}

/** Fetch every piece, all at once, and draw each under its name. Call after `loadKit`. */
export async function loadRodin() {
  const loader = new GLTFLoader()
  await Promise.all(
    PIECES.map(async ([name, file, width, height]) => {
      const { scene } = await loader.loadAsync(files[`./rodin/${file}.glb`])
      register(name, standing(scene, name, width, height))
    }),
  )
}
