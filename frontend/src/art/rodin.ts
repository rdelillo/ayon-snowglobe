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
  ['building_sawmill_red', 'sawmill', 1.4, 1.6],
  ['building_forge_red', 'forge', 1.35, 1.5],
  ['building_tower_blue', 'tower', 1.35, 2],
  ['building_glasshouse_blue', 'glasshouse', 1.4, 1.4],
  ['building_projector_blue', 'projector', 1.3, 1.9],
  ['building_clockmarket_yellow', 'clockmarket', 1.4, 1.6],
  ['building_windcottage_yellow', 'windcottage', 1.15, 1.8],
  ['building_observatory_yellow', 'observatory', 1.3, 1.8],
  // The plaza.
  ['chapel', 'chapel', 1.15, 1.9],
  ['warehouse', 'warehouse', 1.6, 1.4],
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

/** The windmill comes in two meshes, its tower and its sails: the sails turn about their hub, under the name the pack gave its fan. */
const FAN = 'building_windmill_top_fan_yellow'

/** The one mesh of a file, its shape moved and sized so that it stands on the ground in the middle, `width` wide at most, `height` tall at most. */
function standing(scene: THREE.Object3D, name: string, width: number, height: number): THREE.Object3D {
  scene.updateMatrixWorld(true)
  const meshes: THREE.Mesh[] = []
  scene.traverse((part) => (part as THREE.Mesh).isMesh && meshes.push(part as THREE.Mesh))
  const box = new THREE.Box3().setFromObject(scene)
  const size = box.getSize(new THREE.Vector3())
  const scale = Math.min(width / Math.max(size.x, size.z), height / size.y)
  const middle = box.getCenter(new THREE.Vector3())
  // Every mesh of the file moves as one: to the middle of the ground, its bottom on it, at the size wanted.
  const placing = new THREE.Matrix4().makeScale(scale, scale, scale).multiply(new THREE.Matrix4().makeTranslation(-middle.x, -box.min.y, -middle.z))
  const material = meshes[0].material as THREE.MeshStandardMaterial
  // Rodin's materials are two-sided; the village's are not, and the backs of walls are never seen.
  material.side = THREE.FrontSide
  // Rodin paints in the dim light of a dusk; among the pack's bright colours, a third lighter.
  material.color.multiplyScalar(1.35)
  const shared = LIT.test(name) ? lit(material) : snowCapped(material)
  const parts = meshes.map((mesh) => new THREE.Mesh(mesh.geometry.clone().applyMatrix4(placing.clone().multiply(mesh.matrixWorld)), shared))
  if (parts.length === 1) return Object.assign(parts[0], { name })
  // The windmill: its tower, and its sails on a hub that turns about the axis they face.
  const [tower, sails] = parts
  sails.geometry.computeBoundingBox()
  const hub = sails.geometry.boundingBox!.getCenter(new THREE.Vector3())
  sails.geometry.translate(-hub.x, -hub.y, -hub.z)
  const fan = new THREE.Group().add(sails)
  fan.name = FAN
  fan.position.copy(hub)
  return Object.assign(new THREE.Group().add(tower, fan), { name })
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
