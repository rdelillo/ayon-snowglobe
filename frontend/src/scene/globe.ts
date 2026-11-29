import * as THREE from 'three'
import { BRASS } from '../art/figures'
import type { World } from './world'

// The snow globe lives in a snow globe: a glass dome over it, a turned base of blond wood under it, with a band of tan
// leather, orange saddle stitching and an engraved brass plaque; behind, a warm dark room, out of focus.

/** The glass is a ball cut by the ground: this much of it, from its top down, stands over the snowglobe. */
const CUT = Math.PI * 0.62
/** The base was drawn for a ground this wide (see mockup/hermes.js): it is turned to the size of the snow globe's. */
const DRAWN_FOR = 6.88
/** The turned profile of the base, from the middle of its foot up to its lip under the glass: how far out, how high. */
const PROFILE = [[0, -2.6], [7.9, -2.6], [8, -2.5], [7.95, -2.3], [7.62, -2.2], [7.6, -1.6], [7.38, -1.3], [7.35, -0.6], [7.5, -0.35], [7.55, -0.05], [7.2, 0]]
/** The leather band lies in the waist of the base; the brass plaque, under it, on the straight of the foot. */
const [BAND_HEIGHT, BAND_WIDTH, BAND_OUT] = [-0.95, 0.55, 7.42]
const [PLAQUE_HEIGHT, PLAQUE_WIDTH, PLAQUE_OUT, PLAQUE_ARC] = [-1.9, 0.5, 7.64, 0.62]
/** A fine ring of brass is let into the shoulder of the foot: this far out, this high, this thick. */
const [FILLET_OUT, FILLET_HEIGHT, FILLET] = [7.6, -1.6, 0.045]
/** The leather is padded: it swells this much at its middle, and its edges are turned in to the wood. */
const BAND_SWELL = 0.035
/** A stitch of the saddle stitching is this long, the next this far on; each slants a little, as sewn by hand. */
const [STITCH, STITCH_APART, STITCH_SLANT] = [0.1, 0.17, 0.3]
/**
 * The glass throws back the lamp of the room when seen from further than this, in widths of glass from its middle: not
 * at all from the first, wholly from the second. The snow globe's own views are nearer.
 */
const REFLECTED_FROM = [1.6, 3]
/**
 * The lamp shows as a fine highlight along the edge of the glass, up and to the left of whoever looks, never over the
 * snow globe: this far out from the middle of the ball as seen (1 is its edge), this wide, this far round from the
 * left towards the top and this long, in radians; and a hairline right at the edge, longer and fainter.
 */
const LAMP = { out: 0.9, wide: 0.035, round: 0.85, long: 0.3 }
const HAIRLINE = { out: 0.95, wide: 0.012, long: 0.55, shine: 0.5 }
/** Snow gathers against the inside of the glass: a drift this wide, this high at the glass. */
const [DRIFT_WIDTH, DRIFT_HEIGHT] = [2.7, 0.75]
/** The ground of the snow globe is a slab this deep, set into the top of the base. */
const SLAB = 0.98
const [BLOND_WOOD, TAN_LEATHER, ORANGE] = ['#c8a57c', '#8a5632', 0xe8641c]
/** The brass and the polish of the wood throw back the room, this many times brighter than it is: it is a dark room. */
const [BRASS_SHINE, POLISH_SHINE] = [5, 1.2]
/** The room behind is this far away, and holds this many lights, all out of focus. */
const [ROOM, ROOM_LIGHTS] = [2000, 70]
/** By night the room's own light still falls on the base: this much of its colours shows whatever the hour. */
const ROOM_LIGHT = 0.3
/** The top of the table goes on this many times further than its pool of light. */
const TABLE_TOP = 8

/** The glass over a snow globe: the middle of its ground, how far that ground reaches, how wide the ball of glass is, and how high its middle floats. */
export interface Dome {
  centre: THREE.Vector3
  ground: number
  glass: number
  middle: number
}

/** The glass that stands on a ground this wide about `centre`. */
export function domeOver(centre: THREE.Vector3, ground: number): Dome {
  const glass = ground / Math.sin(CUT)
  return { centre, ground, glass, middle: -glass * Math.cos(CUT) }
}

/** How far a point is from the middle of the ground under the glass, along the ground. */
export const outOf = ({ centre }: Dome, at: THREE.Vector3) => Math.hypot(at.x - centre.x, at.z - centre.z)

/** How high the glass is over a point of the ground this far from the middle. */
export const glassOver = ({ glass, middle }: Dome, reach: number) => middle + Math.sqrt(Math.max(0, glass * glass - reach * reach))

/** Numbers that look random and are the same every time: the room does not change from one visit to the next. */
function sameEveryTime(seed: number): () => number {
  let state = seed
  return () => (state = (state * 16807) % 2147483647) / 2147483647
}

/** The room behind the globe, as a picture wrapped all round it: dark and warm, its lamps soft discs of light. */
function roomPicture(): THREE.Texture {
  const [wide, high] = [2048, 1024]
  const canvas = Object.assign(document.createElement('canvas'), { width: wide, height: high })
  const pen = canvas.getContext('2d')!
  // Warmest at the height of the eye, dark towards the ceiling and the floor.
  const walls = pen.createLinearGradient(0, 0, 0, high)
  for (const [stop, color] of [[0, '#0b0807'], [0.5, '#33261d'], [0.72, '#221811'], [1, '#0e0a08']] as const) walls.addColorStop(stop, color)
  pen.fillStyle = walls
  pen.fillRect(0, 0, wide, high)
  const random = sameEveryTime(11)
  for (let nth = 0; nth < ROOM_LIGHTS; nth++) {
    // From a little over the eye down to the floor: where the camera, which looks down, sees the room.
    const [x, y, size] = [random() * wide, high * (0.42 + 0.42 * random()), 12 + random() * 34]
    const disc = pen.createRadialGradient(0, 0, 0, 0, 0, size)
    const tint = `255, ${Math.round(165 + random() * 60)}, 105`
    const shine = 0.2 + 0.25 * random()
    disc.addColorStop(0, `rgba(${tint}, ${shine})`)
    disc.addColorStop(0.75, `rgba(${tint}, ${shine * 0.85})`)
    disc.addColorStop(1, `rgba(${tint}, 0)`)
    pen.fillStyle = disc
    // The picture is stretched where it wraps away from the height of the eye: a disc is drawn as much wider, and stays round.
    const stretch = 1 / Math.cos((y / high - 0.5) * Math.PI)
    // One that crosses the seam of the picture is drawn on both sides of it.
    for (const across of [x - wide, x, x + wide]) {
      pen.save()
      pen.translate(across, y)
      pen.scale(stretch, 1)
      pen.beginPath()
      pen.arc(0, 0, size, 0, Math.PI * 2)
      pen.fill()
      pen.restore()
    }
  }
  const picture = new THREE.CanvasTexture(canvas)
  picture.colorSpace = THREE.SRGBColorSpace
  return picture
}

/**
 * The table the globe stands on: its shadow under the foot, a pool of warm light round it, fading into the dark of the
 * room. `foot` is how far the foot reaches, of the table drawn. Worked out at each point rather than painted: a
 * painted one, so dark and so much enlarged, showed its few shades as bands.
 */
function tableOf(foot: number): THREE.ShaderMaterial {
  const stops = [[0, 8, 5, 3, 0.95], [foot * 0.98, 8, 5, 3, 0.95], [foot * 1.25, 74, 50, 32, 0.9], [0.45, 40, 27, 18, 0.4], [1, 18, 13, 10, 0]]
  const shade = ([, red, green, blue, alpha]: number[]) => `vec4(${[red / 255, green / 255, blue / 255, alpha].map((part) => part.toFixed(4)).join(', ')})`
  const pool = stops.slice(1).map((stop, nth) => `shade = mix(shade, ${shade(stop)}, smoothstep(${stops[nth][0].toFixed(4)}, ${stop[0].toFixed(4)}, out_));`)
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vUv;
      void main() {
        float out_ = length(vUv - 0.5) * 2.0;
        vec4 shade = ${shade(stops[0])};
        ${pool.join(' ')}
        // Colours given as on a screen are stored as light.
        gl_FragColor = vec4(pow(shade.rgb, vec3(2.2)), shade.a);
      }`,
  })
}

/**
 * Wood turned on a lathe, in `colour`: its grain runs round it in fine lines, a little lighter or darker, never quite
 * level. The picture goes round the base without a seam.
 */
function turnedWood(colour: string): THREE.Texture {
  const [wide, high] = [1024, 512]
  const canvas = Object.assign(document.createElement('canvas'), { width: wide, height: high })
  const pen = canvas.getContext('2d')!
  pen.fillStyle = colour
  pen.fillRect(0, 0, wide, high)
  const random = sameEveryTime(23)
  for (let line = 0; line < 420; line++) {
    const [height, waves, swell, start] = [random() * high, 1 + Math.floor(random() * 3), 1 + random() * 5, random() * Math.PI * 2]
    pen.strokeStyle = random() < 0.6 ? `rgba(104, 66, 30, ${0.04 + random() * 0.12})` : `rgba(255, 236, 200, ${0.04 + random() * 0.09})`
    pen.lineWidth = 0.6 + random() * random() * 5
    pen.beginPath()
    for (let x = 0; x <= wide; x += 16) pen.lineTo(x, height + Math.sin((x / wide) * Math.PI * 2 * waves + start) * swell)
    pen.stroke()
  }
  const picture = new THREE.CanvasTexture(canvas)
  picture.colorSpace = THREE.SRGBColorSpace
  picture.wrapS = THREE.RepeatWrapping
  picture.anisotropy = 8
  return picture
}

/** Leather in `colour`, with its grain: small pebbles pressed close together, a little lighter or darker. */
function grainedLeather(colour: string): THREE.Texture {
  const side = 256
  const canvas = Object.assign(document.createElement('canvas'), { width: side, height: side })
  const pen = canvas.getContext('2d')!
  pen.fillStyle = colour
  pen.fillRect(0, 0, side, side)
  const random = sameEveryTime(31)
  for (let pebble = 0; pebble < 2600; pebble++) {
    pen.fillStyle = random() < 0.55 ? `rgba(52, 28, 12, ${0.06 + random() * 0.14})` : `rgba(255, 214, 170, ${0.04 + random() * 0.1})`
    pen.beginPath()
    pen.arc(random() * side, random() * side, 1 + random() * 2.4, 0, Math.PI * 2)
    pen.fill()
  }
  const picture = new THREE.CanvasTexture(canvas)
  picture.colorSpace = THREE.SRGBColorSpace
  picture.wrapS = picture.wrapT = THREE.RepeatWrapping
  picture.anisotropy = 8
  return picture
}

/** The brass of the plaque, brushed, with a fine line round it and the name engraved in spaced capitals. */
function engraving(name: string): THREE.Texture {
  // As long for its height as the plaque itself.
  const [wide, high] = [1024, Math.round((1024 * PLAQUE_WIDTH) / (PLAQUE_ARC * PLAQUE_OUT))]
  const canvas = Object.assign(document.createElement('canvas'), { width: wide, height: high })
  const pen = canvas.getContext('2d')!
  const brass = pen.createLinearGradient(0, 0, 0, high)
  brass.addColorStop(0, '#e6c682')
  brass.addColorStop(0.5, '#cba55c')
  brass.addColorStop(1, '#a9813f')
  pen.fillStyle = brass
  pen.fillRect(0, 0, wide, high)
  // Brushed along its length: fine lines, a little lighter or darker.
  const random = sameEveryTime(7)
  for (let line = 0; line < high; line++) {
    pen.fillStyle = random() < 0.5 ? `rgba(255, 240, 200, ${random() * 0.1})` : `rgba(70, 45, 10, ${random() * 0.1})`
    pen.fillRect(0, line, wide, 1)
  }
  pen.strokeStyle = '#5d421d'
  pen.lineWidth = 2
  pen.strokeRect(10, 10, wide - 20, high - 20)
  const spaced = [...name.toUpperCase().replace(/[_-]+/g, ' ')].join('  ')
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  // A long name is engraved smaller, to fit between the lines.
  let size = 64
  do pen.font = `500 ${size}px Georgia, 'Times New Roman', serif`
  while (pen.measureText(spaced).width > wide - 110 && (size -= 4) > 20)
  // Cut into the metal: the lower lip of each letter catches the light.
  pen.fillStyle = 'rgba(255, 240, 205, 0.55)'
  pen.fillText(spaced, wide / 2, high / 2 + 5)
  pen.fillStyle = '#3d2a10'
  pen.fillText(spaced, wide / 2, high / 2 + 3)
  const picture = new THREE.CanvasTexture(canvas)
  picture.colorSpace = THREE.SRGBColorSpace
  picture.anisotropy = 8
  return picture
}

/**
 * Clear glass: nothing of it shows but its rim, which catches the light, and a fine highlight along its edge where the
 * lamp of the room is thrown back. Seen from inside, it is not there at all; and what it throws back fades as the eye
 * comes down to it.
 */
function glassOf({ glass, middle }: Dome): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { glass: { value: glass } },
    vertexShader: `uniform float glass; varying vec3 vNormal; varying vec3 vView; varying float vFar;
      void main() {
        vec4 at = modelMatrix * vec4(position, 1.0);
        vFar = smoothstep(${REFLECTED_FROM[0].toFixed(1)}, ${REFLECTED_FROM[1].toFixed(1)}, length(cameraPosition - modelMatrix[3].xyz) / glass);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vView = normalize(cameraPosition - at.xyz);
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: `varying vec3 vNormal; varying vec3 vView; varying float vFar;
      void main() {
        vec3 normal = normalize(vNormal), view = normalize(vView);
        float rim = pow(1.0 - max(dot(normal, view), 0.0), 3.0);
        // Where on the ball, as the eye sees it: how far out from its middle, how far round from the left towards the top.
        vec3 seen = mat3(viewMatrix) * normal;
        float out_ = length(seen.xy), round_ = atan(seen.y, -seen.x) - ${LAMP.round};
        float lamp = smoothstep(${LAMP.wide}, 0.0, abs(out_ - ${LAMP.out})) * exp(-pow(round_ / ${LAMP.long}, 2.0));
        float hairline = smoothstep(${HAIRLINE.wide}, 0.0, abs(out_ - ${HAIRLINE.out})) * exp(-pow(round_ / ${HAIRLINE.long}, 2.0)) * ${HAIRLINE.shine};
        gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * rim * 0.5 + vec3(1.0, 0.92, 0.8) * (lamp + hairline) * vFar, 1.0);
      }`,
  })
  const dome = new THREE.Mesh(new THREE.SphereGeometry(glass, 96, 64, 0, Math.PI * 2, 0, CUT), material)
  dome.position.y = middle
  // Over everything inside it.
  dome.renderOrder = 3
  return dome
}

/** The stitches of one seam round the band: small slanted strokes of orange thread, all drawn together. */
function seam(out: number, height: number, scale: number, thread: THREE.Material): THREE.InstancedMesh {
  const count = Math.floor((Math.PI * 2 * out) / STITCH_APART)
  const stitches = new THREE.InstancedMesh(new THREE.BoxGeometry(STITCH * scale, 0.024 * scale, 0.02 * scale), thread, count)
  const stitch = new THREE.Object3D()
  for (let nth = 0; nth < count; nth++) {
    const bearing = (nth / count) * Math.PI * 2
    stitch.position.set(Math.sin(bearing) * out * scale, height * scale, Math.cos(bearing) * out * scale)
    stitch.rotation.set(0, bearing, STITCH_SLANT, 'YXZ')
    stitch.updateMatrix()
    stitches.setMatrixAt(nth, stitch.matrix)
  }
  return stitches
}

/**
 * Put the snow globe under glass, on its base, in its room. The ground of the snow globe reaches as far as the dome's; the
 * plaque, engraved with `name`, is on the side `front` points to from the middle.
 */
export function addGlobe(outside: World, dome: Dome, name: string, front: THREE.Vector3) {
  const { ground, glass } = dome
  const globe = outside.add(new THREE.Group())
  globe.position.copy(dome.centre)
  const world = { add: <T extends THREE.Object3D>(part: T) => (globe.add(part), part) }
  const scale = ground / DRAWN_FOR
  const heading = Math.atan2(front.x, front.z)

  // The room, all round and far away, and the table under the globe: neither is lit by the snow globe's day.
  const room = world.add(new THREE.Mesh(new THREE.SphereGeometry(ROOM, 48, 24), new THREE.MeshBasicMaterial({ map: roomPicture(), side: THREE.BackSide, depthWrite: false, toneMapped: false })))
  room.renderOrder = -1
  const reach = glass * 5
  const table = world.add(new THREE.Mesh(new THREE.CircleGeometry(reach, 64).rotateX(-Math.PI / 2), tableOf((PROFILE[2][0] * scale) / reach)))
  table.position.y = PROFILE[0][1] * scale
  // What shows nothing, but tells the lens how far things are: the top of the table, far beyond its pool of light,
  // which is drawn before anything else that is seen through.
  const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true })
  const tableTop = world.add(new THREE.Mesh(new THREE.CircleGeometry(reach * TABLE_TOP, 64).rotateX(-Math.PI / 2), unseen))
  // A little under it: two tops at one height showed through one another in streaks.
  tableTop.position.y = table.position.y - 0.05 * scale
  tableTop.renderOrder = -0.5

  // The base: turned wood from its foot to its lip, then down inside to the bed the ground of the snow globe lies in.
  // Polished wood and brass throw back the room they stand in.
  const reflected = Object.assign(roomPicture(), { mapping: THREE.EquirectangularReflectionMapping })
  const [grain, pebbles] = [turnedWood(BLOND_WOOD), grainedLeather(TAN_LEATHER)]
  grain.repeat.set(2, 1)
  pebbles.repeat.set(72, 1)
  const [wood, leather, thread, brass] = [
    new THREE.MeshPhysicalMaterial({ map: grain, emissiveMap: grain, emissive: 0xffffff, roughness: 0.5, bumpMap: grain, bumpScale: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3, envMap: reflected, envMapIntensity: POLISH_SHINE }),
    new THREE.MeshPhysicalMaterial({ map: pebbles, emissiveMap: pebbles, emissive: 0xffffff, roughness: 0.78, bumpMap: pebbles, bumpScale: 1.2, sheen: 0.5, sheenColor: 0xe0a070, sheenRoughness: 0.6 }),
    new THREE.MeshStandardMaterial({ color: ORANGE, emissive: ORANGE, roughness: 0.8 }),
    new THREE.MeshStandardMaterial({ color: BRASS, metalness: 0.85, roughness: 0.32, envMap: reflected, envMapIntensity: BRASS_SHINE }),
  ]
  const turned = [...PROFILE.map(([out, height]) => new THREE.Vector2(out * scale, height * scale)), new THREE.Vector2(ground - 0.3, 0), new THREE.Vector2(ground - 0.3, -SLAB), new THREE.Vector2(0, -SLAB)]
  world.add(new THREE.Mesh(new THREE.LatheGeometry(turned, 128), wood))
  const fillet = world.add(new THREE.Mesh(new THREE.TorusGeometry(FILLET_OUT * scale, FILLET * scale, 8, 128).rotateX(Math.PI / 2), brass))
  fillet.position.y = FILLET_HEIGHT * scale
  const padded = [[-0.05, -0.5], [0, -0.47], [BAND_SWELL, -0.3], [BAND_SWELL, 0.3], [0, 0.47], [-0.05, 0.5]].map(([out, up]) => new THREE.Vector2((BAND_OUT + out) * scale, up * BAND_WIDTH * scale))
  const band = world.add(new THREE.Mesh(new THREE.LatheGeometry(padded, 128), leather))
  band.position.y = BAND_HEIGHT * scale
  // Two seams, one along each edge of the band.
  for (const edge of [-1, 1]) world.add(seam(BAND_OUT + BAND_SWELL + 0.008, BAND_HEIGHT + edge * (BAND_WIDTH / 2 - 0.1), scale, thread))
  const engraved = engraving(name)
  const plaque = world.add(
    new THREE.Mesh(
      new THREE.CylinderGeometry(PLAQUE_OUT * scale, PLAQUE_OUT * scale, PLAQUE_WIDTH * scale, 48, 1, true, heading - PLAQUE_ARC / 2, PLAQUE_ARC),
      new THREE.MeshStandardMaterial({ map: engraved, emissiveMap: engraved, emissive: 0xffffff, emissiveIntensity: 0.2, metalness: 0.6, roughness: 0.35, envMap: reflected, envMapIntensity: BRASS_SHINE }),
    ),
  )
  plaque.position.y = PLAQUE_HEIGHT * scale
  // Held by a brass pin at each end.
  for (const end of [-1, 1]) {
    const bearing = heading + end * (PLAQUE_ARC / 2 - 0.022)
    const pin = world.add(new THREE.Mesh(new THREE.SphereGeometry(0.05 * scale, 12, 8), brass))
    pin.position.set(Math.sin(bearing) * PLAQUE_OUT * scale, PLAQUE_HEIGHT * scale, Math.cos(bearing) * PLAQUE_OUT * scale)
  }

  // Snow has gathered all along the inside of the glass: the ground of the snow globe ends under it.
  const slope = [[ground - DRIFT_WIDTH, 0.03], [ground - DRIFT_WIDTH * 0.6, 0.12], [ground - DRIFT_WIDTH * 0.2, 0.42], [ground, DRIFT_HEIGHT]].map(([out, height]) => new THREE.Vector2(out, height))
  // Only its top is drawn: from outside and below, its underside was a dark line across the forest.
  const drift = world.add(new THREE.Mesh(new THREE.LatheGeometry(slope, 128), new THREE.MeshStandardMaterial({ color: 0xf6f3ee, roughness: 1, side: THREE.BackSide })))
  drift.receiveShadow = true

  const glassed = world.add(glassOf(dome))
  // So does the far side of the glass: what plays on the glass (its rim, its reflections, the snow before it) is
  // then as sharp as the globe, not lost with the room far behind.
  const farSide = world.add(new THREE.Mesh(glassed.geometry, Object.assign(unseen.clone(), { side: THREE.BackSide })))
  farSide.position.copy(glassed.position)
  farSide.renderOrder = 2
  outside.onFrame(() => {
    for (const material of [wood, leather, thread]) material.emissiveIntensity = ROOM_LIGHT * outside.darkness
  })
}
