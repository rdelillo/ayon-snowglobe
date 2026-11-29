import * as THREE from 'three'
import { isModified, isTyping } from '../hud/keys'
import { MapControls } from 'three/addons/controls/MapControls.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { copyOf } from '../art/kit'
import { hourTowards, lightHour, moodAt, DAY_HOUR, type LightMode } from '../model/light'
import { askedQuality, Governor, LEVELS, PAUSE_MS, sharpnessFor, STARTS, tierOf, type Level } from '../model/quality'
import { reachAt, shadowReach } from '../model/view'
import { isStill } from './stillness'
import { GILDED, Lens } from './lens'
import type { Script } from './director'

// The stage everything is drawn on: the renderer and its quality steps (model/quality.ts), the camera and its
// journeys, the light of the hour, the labels over the map, pointing at and picking what is drawn, the F plate.

/** The camera looks down at the map from the south, at this angle from the vertical. */
const TILT = 0.75
/** A journey of the camera takes this long. */
const JOURNEY_MS = 1800
/**
 * Arriving, the camera first rests outside the globe, seen whole from this low an angle, for this share of the time;
 * then it comes down through the glass into the snow globe, turning this much of a round as it comes.
 */
const [ARRIVAL_MS, ARRIVAL_TILT, ARRIVAL_REST] = [5000, 1.12, 0.15]
/**
 * The opening is framed as a film, 2.39:1: dark bands above and below, never covering more than this share of the
 * height each; as the camera lands they draw back over this long, and the screen is the player's.
 */
const [WIDESCREEN, BAND_MOST, OPENING_S] = [2.39, 0.28, 0.9]
/** The bands start drawing back when the camera is this far down: the screen is the player's as it lands. */
const BANDS_OPEN_AT = 0.7

/** Frame the screen in widescreen bands; what is returned draws them back and takes them away. */
function letterbox(): () => void {
  const bands = (['top', 'bottom'] as const).map((side) => {
    const band = document.createElement('div')
    Object.assign(band.style, { position: 'fixed', left: '0', right: '0', [side]: '0', height: '0', background: '#0a0705', zIndex: '40', pointerEvents: 'none' })
    document.body.append(band)
    return band
  })
  const fit = () => bands.forEach((band) => (band.style.height = `${Math.max(0, Math.min((innerHeight - innerWidth / WIDESCREEN) / 2, innerHeight * BAND_MOST))}px`))
  fit()
  addEventListener('resize', fit)
  return () => {
    removeEventListener('resize', fit)
    for (const band of bands) {
      band.style.transition = `height ${OPENING_S}s cubic-bezier(0.4, 0, 0.2, 1)`
      band.style.height = '0'
    }
    setTimeout(() => bands.forEach((band) => band.remove()), OPENING_S * 1000 + 100)
  }
}

/**
 * The arrival needs no click. From the moment the bands open the camera is the player's at the first press or turn of
 * the wheel, where it is, without a jump, the same press already dragging; left alone, it glides on to the view first
 * framed and is theirs there. Before that, a press, a key or the wheel hurries the descent, this many times faster,
 * rather than cutting it; and not in the very first moments, when the page may pass on a stray one.
 */
const [SKIPPABLE_AFTER_MS, HURRIED] = [1500, 7]
/**
 * Left alone this long, the mouse still and nothing pointed at, the camera slips into a slow turn about what it looks
 * at, as a model on a turntable: up to speed over this long, a round in this many seconds. Any move of the hand stops it.
 */
const [TURNTABLE_AFTER_MS, TURNTABLE_IN_S, TURNTABLE_ROUND_S] = [2000, 3, 240]
export const ARRIVAL_TURN = 0.45
/** A view asked to hold something more keeps it this far inside the picture, of its half; it grows this much wider at most, in this many steps, and never moves: its middle stays in the middle. */
const HOLDING = { within: 0.94, wider: 1.15, steps: 15 }
/** A view this narrow, or narrower, frames as if it were this wide for its height. */
const UPRIGHT = 0.75
/** How much of what is left of a move of the hand the camera makes at each picture: the rest is a short, soft settle, a third of a second or so, without a drift. */
const DAMPING = 0.14
/** The hand moves the camera calmly: how fast a drag turns it, a drag moves it and the wheel zooms, of the controls' own pace. */
const HAND = { rotateSpeed: 0.6, panSpeed: 0.8, zoomSpeed: 0.7 }
/** A thing the player follows is held tight: the view closes this share of the gap a second. */
const FOLLOW_HOLD = 7.5
/**
 * How finely the snow globe is drawn follows the machine (see model/quality.ts). A step is taken at once while the camera
 * is the player's, each being small; under the director it waits for the next cut, this long at most. To try the
 * snow globe as another machine would draw it: `?quality=low` (or medium, high, plain, none) in the address of the page or of
 * AYON's around it, or the same word kept by the browser under this name; the step then stays.
 */
const STEP_WAITS_MS = 10_000
/** The shadows of what moves in the snow globe are never older than this, however few pictures the screen draws: a walker's shadow stays under it. */
const SHADOWS_LATEST_MS = 120
const QUALITY_KEPT_AS = 'snowglobe-quality'
/** What was asked for by hand, if anything: every word given, the address first. */
function qualityWords(): (string | null)[] {
  const asks: (string | null)[] = [new URLSearchParams(location.search).get('quality')]
  try {
    if (window.top && window.top !== window) asks.push(new URLSearchParams(window.top.location.search).get('quality'))
  } catch {
    // Another site's page around this one: its address is its own.
  }
  try {
    asks.push(localStorage.getItem(QUALITY_KEPT_AS))
  } catch {
    // A browser that keeps nothing.
  }
  return asks
}

/**
 * Whether this browser can draw the snow globe at all: it needs WebGL 2, which a few do not have, or have turned off.
 * `?quality=none` shows what is then said.
 */
export function canDraw(): boolean {
  if (qualityWords().find((word) => word)?.trim().toLowerCase() === 'none') return false
  try {
    const drawing = document.createElement('canvas').getContext('webgl2')
    drawing?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!drawing
  } catch {
    return false
  }
}
/** The dark of the room the globe stands in, where its walls are not drawn. */
const ROOM = 0x120d0a
/**
 * The snow globe is lit as a model in a photographer's studio. A warm lamp behind it, low and a little to one side of
 * wherever the camera stands, picks out the edges of the roofs and the trees: this far behind, aside and up.
 */
const [RIM_LIGHT, RIM_FROM, RIM_STRENGTH] = [new THREE.Color(0xffc890), new THREE.Vector3(8, 5, -14), 0.7]
/**
 * The director's lamp: warm, a soft cone this wide, this strong by day and by night; it comes up over this many
 * seconds and closes this share of the way to what it follows a second. Under it the sun and the sky step down by
 * this share, and the lamp behind comes up by this one.
 */
const SPOT = { light: 0xffd2a0, cone: 0.3, byDay: 1.5, byNight: 2.6, fades: 1.2, follows: 3, dims: 0.22, rims: 0.6 }
/**
 * The key light is a large soft one, the sun or the moon of the hour shown (see model/light.ts): its shadows have soft
 * edges, this many points of the shadow's own picture wide.
 */
const SHADOW_EDGE = 2.5
/**
 * The picture of the shadows is this many points wide at its finest: its edges keep their width on the ground when it is coarser. So that their edges do not shimmer while the camera moves, the
 * stretch of map it covers grows by steps, this many to a doubling, and moves by whole points, across and up as the sun sees it.
 */
const [SHADOW_POINTS, SHADOW_STEPS] = [2048, 4]
const [SUNWARDS, SUN_ACROSS, SUN_UP, UPWARDS] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]
/** A name that cannot stand over what it names is tried this far under where it would stand, in pixels. */
const UNDER_PX = 46
/** What a label names: places give way to one another, a reward passes over them. */
type Kind = 'place' | 'reward'
/** A reward floats for this long. */
const FLOAT_S = 1.6
/** The shadows never cover more than the ground under the glass, and this much around it: seen from outside, the globe keeps its shadows. */
const SHADOWS_PAST_GROUND = 1.05
/**
 * A click is looked for from high to low: at each of these heights, over the hexagon the ray passes there, is something
 * standing that tall? So a click on a roof is on its building, not on the hexagon behind it.
 */
const CLICK_HEIGHTS = [3, 2.4, 1.8, 1.2, 0.6].map((height) => new THREE.Plane(new THREE.Vector3(0, 1, 0), -height))
/** Low places, as a pile or a pad, stand this tall for a click. */
const LOW = 0.6

type OnFrame = (seconds: number, delta: number) => void
/** What is at a point of the map: a few words about it, shown when the pointer is over it, and what a click on it does. */
export interface Target {
  hint: string
  onClick?: () => void
  /** Where it stands and how far it reaches, in hexagon widths: a ring shows there while it is pointed at. */
  at?: THREE.Vector3
  reach?: number
  /** How tall it stands: a click that far up over its hexagon is on it. Low places, as a pile, are only found near the ground. */
  height?: number
  /** The buildings it is, lit up while it is pointed at, in place of the ring. */
  shapes?: Shape[]
  /** What feeds it, from where to where: drawn as moving lines while it is pointed at, as a production chain. */
  links?: { from: THREE.Vector3; to: THREE.Vector3 }[]
}
/** A building of the pack as it stands: its name, where, turned how far, at what size. */
export interface Shape {
  name: string
  at: THREE.Vector3
  turn: number
  size: number
}
/**
 * What the pointer picks out is gilded, never lit up: a brushed gold for the fine lines, deep enough to read on snow
 * and bright enough on a night, and a paler gold where light catches. All of it comes in over this many seconds.
 */
const [GILT, PALE_GILT] = [new THREE.Color(0xcf9f45), new THREE.Color(0xffe6b0)]
const SHOWN = { value: 0 }
/** By night the gold is paler, to read on the dark: 0 by day, 1 in the middle of the night, and this much of the way to the pale gold then. */
const NIGHT = { value: 0 }
const PALER_BY_NIGHT = 0.5
const SHOWN_IN_S = 0.3
/** The size of the picture, in pixels of the page: a line keeps its width on the screen, however far the camera stands. */
const VIEW = { value: new THREE.Vector2(1, 1) }
/**
 * A building pointed at is traced by a hairline of gold along its outline, this many pixels wide: its back faces,
 * pushed outwards on the screen, show past its own walls and roofs. Only where they turn away from the eye, as at an
 * outline: a thin sheet seen squarely from behind, a pennant or a pane, is left alone. And only round the building,
 * never across it: its sheen, drawn first, marks where it stands (`TRACED`), and the hairline keeps off there, so that
 * a roof of a hundred shingles gets one line about it, not one about each shingle.
 */
const TRACED = 1
const EDGE_PX = 1.6
const EDGE = new THREE.ShaderMaterial({
  uniforms: { uShown: SHOWN, uView: VIEW, uColour: { value: GILT }, uGlint: { value: PALE_GILT }, uNight: NIGHT },
  vertexShader: `uniform vec2 uView;
varying float vSquarely;
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vec3 outwards = normalize(normalMatrix * normal);
  vSquarely = abs(outwards.z);
  gl_Position.xy += outwards.xy * (${(2 * EDGE_PX).toFixed(1)} / uView) * gl_Position.w;
}`,
  fragmentShader: `uniform float uShown;
uniform float uNight;
uniform vec3 uColour;
uniform vec3 uGlint;
varying float vSquarely;
void main() {
  gl_FragColor = vec4(mix(uColour, uGlint, uNight * ${PALER_BY_NIGHT}), uShown * (1.0 - smoothstep(0.5, 0.85, vSquarely)));
  #include <colorspace_fragment>
}`,
  ...GILDED,
  side: THREE.BackSide,
  transparent: true,
  depthWrite: false,
  stencilWrite: true,
  stencilRef: TRACED,
  stencilFunc: THREE.NotEqualStencilFunc,
})
/**
 * And it takes a sheen of pale gold, as a thing of lacquer turned under a lamp: faint on what faces the eye, stronger
 * where its walls and roofs turn away. Laid over the building's own colours, which it lifts a little: it shows on a
 * roof under snow as on a wall at night.
 */
const SHEEN = new THREE.ShaderMaterial({
  uniforms: { uShown: SHOWN, uColour: { value: PALE_GILT } },
  vertexShader: `varying vec3 vFacing;
varying vec3 vToEye;
void main() {
  vec4 seen = modelViewMatrix * vec4(position, 1.0);
  vFacing = normalMatrix * normal;
  vToEye = -seen.xyz;
  gl_Position = projectionMatrix * seen;
}`,
  fragmentShader: `uniform float uShown;
uniform vec3 uColour;
varying vec3 vFacing;
varying vec3 vToEye;
void main() {
  float rim = pow(1.0 - abs(dot(normalize(vFacing), normalize(vToEye))), 2.5);
  gl_FragColor = vec4(uColour, uShown * (0.1 + 0.5 * rim));
  #include <colorspace_fragment>
}`,
  transparent: true,
  depthWrite: false,
  stencilWrite: true,
  stencilRef: TRACED,
  stencilZPass: THREE.ReplaceStencilOp,
  // Drawn on the building itself: just in front of it, so that the two never flicker.
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2,
})
/** The shape of a model with its corners rounded off, for the hairline and the sheen: one skin, without a gap where two walls meet. Made once a shape. */
const skins = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>()
function skinOf(shape: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!skins.has(shape)) {
    const points = shape.getAttribute('position')
    const places = new Float32Array(points.count * 3)
    for (let nth = 0; nth < points.count; nth++) places.set([points.getX(nth), points.getY(nth), points.getZ(nth)], nth * 3)
    const bare = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(places, 3)).setIndex(shape.index)
    const skin = mergeVertices(bare, 1e-3)
    skin.computeVertexNormals()
    skins.set(shape, skin)
  }
  return skins.get(shape)!
}
/** A travelling thing this close to the pointer, on screen, can be pointed at and followed. */
const FOLLOW_PX = 28
/** What travels on the map: its name, and what a click on it opens, as the card of its version. */
export interface Traveller {
  name: string
  onOpen?: () => void
  /** The workshop it left, if it is a box on its way from one to the pile. */
  from?: string
  /** What else the director's card says of it: where it was made. */
  about?: string
  /** The picture of the version it carries, if AYON has one. */
  picture?: () => Promise<ImageBitmap | null>
}
/**
 * A link of the chain: a gilded thread over the roofs, fine at both ends and this thick in the middle, with glints of
 * pale gold running along it towards what it feeds, a pearl of light on each, this fast.
 */
const [THREAD, THREAD_END] = [0.034, 0.3]
const BEADS_PER_LINK = 3
const LINK_SPEED = 0.22
const LINK_TIME = { value: 0 }
const LINK = new THREE.ShaderMaterial({
  uniforms: { uShown: SHOWN, uTime: LINK_TIME, uColour: { value: GILT }, uGlint: { value: PALE_GILT }, uNight: NIGHT },
  vertexShader: `varying float vAlong;
void main() {
  vAlong = uv.x;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: `uniform float uShown;
uniform float uTime;
uniform float uNight;
uniform vec3 uColour;
uniform vec3 uGlint;
varying float vAlong;
void main() {
  // A glint where each pearl runs; the thread fades out at both ends.
  float glint = pow(0.5 + 0.5 * cos(6.2832 * ${BEADS_PER_LINK.toFixed(1)} * (vAlong - uTime)), 6.0);
  float ends = smoothstep(0.0, 0.06, vAlong) * smoothstep(1.0, 0.94, vAlong);
  gl_FragColor = vec4(mix(uColour, uGlint, max(glint, uNight * ${PALER_BY_NIGHT})), uShown * ends);
  #include <colorspace_fragment>
}`,
  ...GILDED,
  transparent: true,
  depthTest: false,
  depthWrite: false,
})
/** A pearl: a heart of cream in a soft round of gold, gone at its edge. This wide. */
const BEAD_WIDE = 0.3
const BEAD = new THREE.SpriteMaterial({ map: pearl(), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, ...GILDED })
function pearl(): THREE.Texture {
  const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 })
  const pen = canvas.getContext('2d')!
  const fade = pen.createRadialGradient(32, 32, 0, 32, 32, 32)
  fade.addColorStop(0, 'rgba(255, 246, 222, 1)')
  fade.addColorStop(0.28, 'rgba(255, 232, 180, 0.95)')
  fade.addColorStop(0.5, 'rgba(214, 168, 78, 0.5)')
  fade.addColorStop(1, 'rgba(207, 159, 69, 0)')
  pen.fillStyle = fade
  pen.fillRect(0, 0, 64, 64)
  const picture = new THREE.CanvasTexture(canvas)
  picture.colorSpace = THREE.SRGBColorSpace
  return picture
}
/** The thread of a link along `curve`: a tube drawn out thin at both ends, as a stroke of a brush. */
function threadAlong(curve: THREE.Curve<THREE.Vector3>): THREE.BufferGeometry {
  const [steps, sides] = [40, 6]
  const thread = new THREE.TubeGeometry(curve, steps, THREAD, sides)
  const points = thread.getAttribute('position')
  const [heart, point] = [new THREE.Vector3(), new THREE.Vector3()]
  for (let step = 0; step <= steps; step++) {
    curve.getPointAt(step / steps, heart)
    const thick = THREAD_END + (1 - THREAD_END) * Math.sin((Math.PI * step) / steps)
    for (let side = 0; side <= sides; side++) {
      const nth = step * (sides + 1) + side
      point.fromBufferAttribute(points, nth).sub(heart).multiplyScalar(thick).add(heart)
      points.setXYZ(nth, point.x, point.y, point.z)
    }
  }
  return thread
}
/** Where a name's point lands on the screen, worked out in this one vector for all names. */
const PROJECTED = new THREE.Vector3()
/** Vectors used over and over at each picture, rather than made anew. */
const [BACK, ASIDE, FROM] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
/** The size of a name is read again one picture in this many: reading it lays the page out. */
const SIZED_EVERY = 12
/** A portrait of a place is this many units of the map high, and this many pixels wide. */
const [PORTRAIT_HEIGHT, PORTRAIT_WIDTH] = [4.5, 640]
type Pick = (point: THREE.Vector3) => Target | undefined

/**
 * The 3D world: light, camera, and what is shown.
 * The map is added once and `keep`s; the life of the snow globe
 * is added with `add`, `onFrame`, `after` and `label`, and taken away by `clear`.
 */
export class World {
  readonly camera = new THREE.PerspectiveCamera(28, 1, 1, 4000)
  /** 0 by day, 1 in the middle of the night: that of the hour whose light is shown. */
  darkness = 0
  /** The hour whose light is asked for, and the one shown, on its way to it: a day turned to night passes through its sunset. */
  private hourAsked?: number
  private hourShown = DAY_HOUR
  /** Whether the light changed at the last picture: the shadows are then drawn again. */
  private isLightMoving = false
  /** Whether snow is falling. */
  isSnowing = false
  /** How wet the weather is, from 0 to 1: the sun is veiled as much. It comes and goes over a few seconds. */
  wetness = 0
  /** The ground of the map: its middle, and how far from it the player may look. */
  ground = { centre: new THREE.Vector3(), reach: Infinity }
  /** Whether the camera is still on its way in from outside the globe. */
  isArriving = false
  /** How far the camera has come down on arriving, from 0 outside the globe to 1 landed. */
  arrived = 1
  /** While a day is replayed, the light is that of the hour replayed: the real hour waits. */
  isLightHeld = false
  /** Whether the camera is the director's, posed by it at each picture: the player's controls wait. */
  isDirected = false
  /** Told when the camera becomes the player's on arriving: at once if nothing moves. */
  onHandOver = () => {}
  /** Whether something is pointed at: its hint shows. */
  private isPointing = false
  /** When the player last moved the mouse, pressed, turned the wheel or hit a key; and how far the turntable is up to speed, from 0 to 1. */
  private stirredAt = performance.now()
  private turning = 0
  /** Told when the player moves the camera themselves while it is the director's: a journey, a follow. */
  onTakeBack = () => {}
  /** What the director can show of the snow globe: set by the snowglobe. */
  script: Script = { workshops: () => [], river: [] }
  /** Told of whatever sets off across the snow globe, as it does: the director may go to it. */
  onSetOff: (thing: THREE.Object3D, traveller: Traveller) => void = () => {}
  /** The point of the map the camera looks at. */
  get lookedAt(): THREE.Vector3 {
    return this.controls.target
  }
  /** What is where on the map: set by whoever is in charge of the map at the moment. */
  pick: Pick = () => undefined
  // The lens smooths the edges of the picture it takes: the screen itself need not.
  private readonly renderer: THREE.WebGLRenderer
  private readonly lens: Lens
  /** How finely the snow globe is drawn now, and what decides it. */
  private level: Level
  private readonly governor: Governor
  /** The share of the snowflakes in the air on this machine. */
  get snowShare(): number {
    return this.level.snow
  }
  private readonly scene = new THREE.Scene()
  private readonly controls: MapControls
  private readonly sky = new THREE.HemisphereLight()
  private readonly sun = new THREE.DirectionalLight()
  private readonly rim = new THREE.DirectionalLight(RIM_LIGHT, RIM_STRENGTH)
  /** The director's own lamp, on what a shot is about: it follows the action, and comes up and goes down softly. */
  private readonly spot = new THREE.SpotLight(SPOT.light, 0, 0, SPOT.cone, 1, 0)
  /** Whether the shot under way is lit by it, and how far it is up, from 0 to 1. */
  private isStaged = false
  private staged = 0
  /** Whether the next picture is the first of another shot: lens and lamp are there at once, behind the dip to black. */
  private isCut = false
  private readonly labels = document.createElement('div')

  /** Whether what is being added stays for good. */
  private isKeeping = false
  private readonly kept = { group: new THREE.Group(), frames: new Set<OnFrame>() }
  private view = { group: new THREE.Group(), frames: new Set<OnFrame>(), timers: new Set<number>() }
  /** The names over the map. One whose place was taken stands under what it names: `isUnder`. */
  private tags: { element: HTMLElement; position: THREE.Vector3; kind: Kind; isKept: boolean; isUnder?: boolean; rank: number; halfWidth: number; height: number; placed?: string }[] = []
  private labelFrame = 0
  /** The width of map the current view was framed on. */
  private framedWidth = 1
  /** The width of map the player can step back to see, and a little further. */
  private room = 1
  /** From where the camera looks at the map: at first from the south, tilted down. */
  private readonly bearing = new THREE.Vector3(0, Math.cos(TILT), Math.sin(TILT))
  /** Take away the hint and the ring of what the pointer was over, and forget what a finger tapped. */
  private forgetPointer = () => {}

  constructor(parent: HTMLElement) {
    const { scene, camera } = this
    const asked = askedQuality(...qualityWords())
    let renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance' })
    // The lens keeps its film in fine numbers: a machine that cannot draw on such a film draws straight to the screen.
    const isPlain = asked?.isPlain || !(renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'))
    if (isPlain) {
      renderer.dispose()
      renderer.forceContextLoss()
      // The screen then smooths its own edges, and keeps the mark the gilded hairline needs.
      renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true })
    }
    this.renderer = renderer
    this.lens = new Lens(renderer, isPlain)
    const gl = renderer.getContext()
    const named = gl.getExtension('WEBGL_debug_renderer_info')
    const tier = asked?.tier ?? tierOf({ renderer: String(gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? ''), maxTextureSize: renderer.capabilities.maxTextureSize, cores: navigator.hardwareConcurrency, memory: (navigator as { deviceMemory?: number }).deviceMemory })
    this.governor = new Governor(STARTS[tier], !!asked)
    this.level = LEVELS[this.governor.level]
    /** Draw as finely as the step says: sharpness, shadows, lens. The snow and the director's lamp read the step themselves. */
    const refine = () => {
      const level = (this.level = LEVELS[this.governor.level])
      const ratio = sharpnessFor(level, parent.clientWidth, parent.clientHeight, devicePixelRatio)
      if (ratio !== renderer.getPixelRatio()) renderer.setPixelRatio(ratio)
      this.lens.set(level)
      const { shadow } = this.sun
      if (shadow.mapSize.x === level.shadowPoints) return
      shadow.mapSize.setScalar(level.shadowPoints)
      shadow.radius = Math.max(1, (SHADOW_EDGE * level.shadowPoints) / SHADOW_POINTS)
      // Its picture is made again at the size asked, at the next one drawn.
      shadow.map?.dispose()
      shadow.map = null
      renderer.shadowMap.needsUpdate = true
    }
    // A machine that loses its drawing, as when its graphics driver starts again, starts the snow globe again when it is back.
    renderer.domElement.addEventListener('webglcontextlost', (event) => event.preventDefault())
    renderer.domElement.addEventListener('webglcontextrestored', () => window.location.reload())
    renderer.shadowMap.enabled = true
    // The kind of shadow whose edge can be made as soft as wished.
    renderer.shadowMap.type = THREE.PCFShadowMap
    // Bright colours stay bright without burning out.
    renderer.toneMapping = THREE.NeutralToneMapping
    parent.append(renderer.domElement, this.labels)
    scene.background = new THREE.Color(ROOM)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.setScalar(0)
    this.sun.shadow.bias = -0.0005
    this.sun.shadow.normalBias = 0.03
    scene.add(this.sky, this.sun, this.sun.target, this.rim, this.spot, this.spot.target, this.kept.group, this.view.group)
    refine()

    this.controls = new MapControls(camera, renderer.domElement)
    this.controls.enableDamping = true
    // It stops where the hand stops, after a short soft settle: no long drift.
    this.controls.dampingFactor = DAMPING
    Object.assign(this.controls, HAND)
    // The wheel, or two fingers, zoom towards what is under them: no need to drag it to the middle first.
    this.controls.zoomToCursor = true
    // Never as low as 70 degrees from the vertical: from there a zoom to the pointer would turn the view instead.
    this.controls.maxPolarAngle = 1.2

    const resize = () => {
      // A page out of sight has no size: nothing changes until it has one again.
      if (!(parent.clientWidth > 0 && parent.clientHeight > 0)) return
      renderer.setSize(parent.clientWidth, parent.clientHeight)
      // A larger page may have to be drawn less sharply, a smaller one may be drawn sharper.
      refine()
      const before = camera.aspect
      camera.aspect = parent.clientWidth / parent.clientHeight
      camera.updateProjectionMatrix()
      // The player keeps where they look from, and as wide a stretch of map in view: a tablet turned shows the same snowglobe.
      this.limitZoom()
      camera.position.sub(this.controls.target).multiplyScalar(before / camera.aspect).add(this.controls.target)
    }
    resize()
    new ResizeObserver(resize).observe(parent)
    this.listenToClicks()
    for (const doing of ['pointermove', 'pointerdown', 'wheel', 'keydown']) addEventListener(doing, () => (this.stirredAt = performance.now()), true)
    // A name over the map must not stop the wheel from zooming.
    this.labels.addEventListener('wheel', (event) => renderer.domElement.dispatchEvent(new WheelEvent('wheel', event)))

    let last = 0
    // The shadows are drawn by hand: when what they are cast from or on moves, the sun or the stretch of ground they
    // cover, else now and then for what moves in the snowglobe. A camera that turns about a point changes none of them.
    renderer.shadowMap.autoUpdate = false
    const shadowsFrom = new THREE.Vector3()
    let [shadowFrame, shadowsWide, shadowsAt] = [0, 0, 0]
    /** Since when a step waits for a cut, under the director. */
    let stepDue: number | undefined
    const calls: OnFrame[] = []
    // F shows how fast the screen draws, as many games do: frames a second, and how sharp the picture is drawn.
    const meter = document.createElement('div')
    meter.id = 'fps'
    meter.hidden = true
    // On the page itself, not in the map: over the bands of the film, which cover the map's corners.
    document.body.append(meter)
    let [counted, countedSince] = [0, 0]
    addEventListener('keydown', (event) => {
      if (event.key.toLowerCase() !== 'f' || isModified(event) || isTyping(event) || event.repeat) return
      meter.hidden = !meter.hidden
      meter.textContent = '… fps'
    })
    const loop = (time: number) => {
      // A page out of sight draws nothing: the browser asks for few pictures of it, and none is worth its cost.
      if (document.hidden) return
      // After a pause, as a tab hidden for a while, the count starts again: the pause is no picture drawn slowly.
      if (time - last >= PAUSE_MS) [counted, countedSince] = [0, time]
      else counted++
      if (time - countedSince >= 1000) {
        // The step shown is the one drawn, not one that still waits for a cut.
        if (!meter.hidden) meter.textContent = `${Math.round((counted * 1000) / (time - countedSince))} fps · ${+renderer.getPixelRatio().toFixed(2)}× · ${isPlain ? 'plain' : tier} ${LEVELS.indexOf(this.level)}`
        ;[counted, countedSince] = [0, time]
      }
      // Only frames without a pause tell how fast the screen draws; and none while a step waits: it is not drawn yet.
      if (stepDue === undefined && this.governor.judge(time - last, time)) stepDue = time
      // A slow screen still moves at the right pace: only a long pause, as in a hidden tab, is cut short.
      const [seconds, delta] = [time / 1000, Math.max(0, Math.min(0.25, (time - last) / 1000))]
      last = time
      // All of them as they stood before the first was called: one that ends itself, or starts another, changes nothing of this picture.
      calls.length = 0
      for (const onFrame of this.kept.frames) calls.push(onFrame)
      for (const onFrame of this.view.frames) calls.push(onFrame)
      for (let nth = 0; nth < calls.length; nth++) calls[nth](seconds, delta)
      // A step is taken at once in the player's hands; under the director at the next cut, which he has just told of, behind the dip to black.
      if (stepDue !== undefined && (!this.isDirected || this.isCut || time - stepDue > STEP_WAITS_MS)) {
        stepDue = undefined
        refine()
        this.governor.forget()
      }
      this.turn(delta)
      // During a journey the camera is ours: the controls would hold it within the player's zoom limits.
      if (this.controls.enabled) this.controls.update(delta)
      this.stayOverGround()
      const hourBefore = this.hourShown
      if (this.hourAsked !== undefined) this.hourShown = isStill() ? this.hourAsked : hourTowards(this.hourShown, this.hourAsked, delta)
      this.isLightMoving = hourBefore !== this.hourShown
      this.stage(delta)
      this.light()
      const { sun } = this
      const hasMoved = this.isLightMoving || !shadowsFrom.equals(sun.position) || shadowsWide !== sun.shadow.camera.right
      // By the pictures on a quick screen, by the clock on a slow one: the shadow of what walks never trails far behind it.
      renderer.shadowMap.needsUpdate ||= hasMoved || ++shadowFrame >= this.level.shadowEvery || time - shadowsAt >= SHADOWS_LATEST_MS
      if (renderer.shadowMap.needsUpdate) [shadowFrame, shadowsAt] = [0, time]
      shadowsFrom.copy(sun.position)
      shadowsWide = sun.shadow.camera.right
      this.draw(this.isCut)
      this.isCut = false
      this.placeLabels()
    }
    renderer.setAnimationLoop(loop)
  }

  // ------------------------------------------------------- what is shown

  /** Everything added while `build` runs stays for good: `clear` leaves it alone. */
  keep(build: () => void) {
    this.isKeeping = true
    build()
    this.isKeeping = false
  }

  add<T extends THREE.Object3D>(object: T): T {
    ;(this.isKeeping ? this.kept : this.view).group.add(object)
    return object
  }

  remove(object: THREE.Object3D) {
    object.removeFromParent()
  }

  /** Call `onFrame` before every picture, until the returned function is called or the view is cleared. */
  onFrame(onFrame: OnFrame): () => void {
    const frames = (this.isKeeping ? this.kept : this.view).frames
    frames.add(onFrame)
    return () => frames.delete(onFrame)
  }

  /** Call `action` once, later, unless the view is cleared before. */
  after(ms: number, action: () => void) {
    const { timers } = this.view
    const timer = window.setTimeout(() => {
      timers.delete(timer)
      action()
    }, ms)
    timers.add(timer)
  }

  /** A name floating over a point of the map. */
  label(text: string, position: THREE.Vector3, kind: Kind = 'place'): HTMLElement {
    const element = document.createElement('span')
    element.className = `label ${kind}`
    element.textContent = text
    this.labels.append(element)
    this.tags.push({ element, position, kind, isKept: this.isKeeping, rank: 0, halfWidth: -1, height: 0 })
    return element
  }

  /** Make a name answer a click, and the keyboard as a button does: Tab comes to it, Enter or the space bar presses it. */
  clickable(element: HTMLElement, onClick: () => void) {
    element.classList.add('clickable')
    element.setAttribute('role', 'button')
    element.tabIndex = 0
    element.onclick = onClick
    element.onkeydown = (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      // The space bar is the name's here, not the snow globe's (which shows the whole snow globe with it).
      event.preventDefault()
      event.stopPropagation()
      element.click()
    }
  }

  /** A word that rises from a point of the map and fades away, haloed with a colour: a small reward. */
  float(text: string, from: THREE.Vector3, color: string) {
    const position = from.clone()
    const element = this.label(text, position, 'reward')
    element.style.setProperty('--tint', color)
    let age = 0
    const stop = this.onFrame((_seconds, delta) => {
      age += delta / FLOAT_S
      // It shoots up, then slows.
      position.y = from.y + (1 - (1 - age) ** 2) * 1.4
      element.style.opacity = String(1 - age * age)
      if (age < 1) return
      stop()
      element.remove()
    })
  }

  /** Take away everything that was added without being kept. */
  clear() {
    // What could be pointed at was the life's.
    this.pick = () => undefined
    // Only the crowds drawn for this view are freed with it: models and shapes are shared, and stay.
    this.view.group.traverse((object) => {
      if ((object as THREE.InstancedMesh).isInstancedMesh) (object as THREE.InstancedMesh).dispose()
    })
    const left = this.view.group
    this.scene.remove(left)
    for (const timer of this.view.timers) clearTimeout(timer)
    this.travelling.clear()
    this.followed = undefined
    this.view = { group: new THREE.Group(), frames: new Set(), timers: new Set() }
    this.scene.add(this.view.group)
    // The shapes and the pictures that only this view drew leave the graphics card with it: a cable, a plaque, the
    // print on a box. What the snow globe that stays also draws is left alone; a shape of ours drawn by this view alone
    // and wanted again by the next is simply sent again.
    const [shapes, pictures] = [new Set<THREE.BufferGeometry>(), new Set<THREE.Texture>()]
    const drawnBy = (object: THREE.Object3D, note: (thing: THREE.BufferGeometry | THREE.Texture) => void) => {
      const { geometry, material } = object as Partial<THREE.Mesh>
      if (geometry) note(geometry)
      for (const each of material ? (Array.isArray(material) ? material : [material]) : []) {
        for (const key of ['map', 'emissiveMap', 'alphaMap', 'normalMap'] as const) {
          const picture = (each as THREE.MeshStandardMaterial)[key]
          if (picture) note(picture)
        }
      }
    }
    left.traverse((object) => drawnBy(object, (thing) => ((thing as THREE.Texture).isTexture ? pictures.add(thing as THREE.Texture) : shapes.add(thing as THREE.BufferGeometry))))
    this.scene.traverse((object) => drawnBy(object, (thing) => (pictures.delete(thing as THREE.Texture), shapes.delete(thing as THREE.BufferGeometry))))
    for (const thing of [...shapes, ...pictures]) thing.dispose()
    for (const tag of this.tags) if (!tag.isKept) tag.element.remove()
    // A journey cut short by leaving must not leave the camera locked; the arrival goes on, it is not the view's.
    this.controls.enabled = !this.isArriving
  }

  // ---------------------------------------------------------- the camera

  /** How far the camera stood from the point it looked at in the view first framed: what is close, and what is far, is told by it. */
  get homeDistance(): number {
    return this.distanceFor(this.homeWidth)
  }

  /** How far the camera is from the point of the map it looks at. */
  get distance(): number {
    return this.camera.position.distanceTo(this.controls.target)
  }

  /** Look at `centre` with `width` of the map in view, and let the player move and zoom from there: back until `room` is in view. */
  frame(centre: THREE.Vector3, width: number, room = width, isGlance = false) {
    this.framedWidth = width
    // A glance closer is measured from the view framed last, not from the previous glance.
    if (!isGlance) {
      this.homeWidth = width
      this.homeCentre.copy(centre)
    }
    this.room = room
    this.limitZoom()
    this.lookAt(centre, this.distanceFor(width))
  }

  /**
   * The view of `centre`, `width` wide, stepped back just enough to hold `points` as well, as seen from the side the
   * camera looks from: never wider than by HOLDING.wider, so that what it was framed on stays large, and in the middle.
   */
  holding({ centre, width }: { centre: THREE.Vector3; width: number }, points: THREE.Vector3[]): { centre: THREE.Vector3; width: number } {
    const held = { centre: centre.clone(), width }
    const eye = this.camera.clone()
    const isHeld = () => {
      eye.position.copy(held.centre).addScaledVector(this.bearing, this.distanceFor(held.width))
      eye.lookAt(held.centre)
      eye.updateMatrixWorld(true)
      return points.every((point) => {
        const { x, y } = point.clone().project(eye)
        return Math.abs(x) < HOLDING.within && Math.abs(y) < HOLDING.within
      })
    }
    for (let step = 1; step <= HOLDING.steps && !isHeld(); step++) held.width = width * (1 + ((HOLDING.wider - 1) * step) / HOLDING.steps)
    return held
  }

  /** Look at the map from the side `towards` points to, seen from the middle, tilted down as always. */
  lookFrom(towards: THREE.Vector3) {
    const heading = Math.atan2(towards.x, towards.z)
    this.bearing.set(Math.sin(heading) * Math.sin(TILT), Math.cos(TILT), Math.cos(heading) * Math.sin(TILT))
  }

  /**
   * Arrive in the snow globe: from as far as the view goes, looking at `whole` from low and a little to one side, the
   * camera comes down and round to `centre` with `width` in view, as a game opens on its map. No click is needed: see
   * SKIPPABLE_AFTER_MS. Someone who asked their system for less motion lands there straight away.
   */
  arrive(centre: THREE.Vector3, width: number, room = width, whole = centre) {
    this.frame(centre, width, room)
    if (isStill()) return this.onHandOver()
    // In widescreen while the camera comes in; the bands open as it lands.
    const close = letterbox()
    let isOpen = false
    const open = () => {
      if (isOpen) return
      isOpen = true
      close()
      this.onHandOver()
    }
    const home = this.bearing.clone()
    const heading = Math.atan2(home.x, home.z)
    // From as far as the player may step back: the globe whole, an object on its table.
    const [low, high] = [this.distanceFor(width), this.controls.maxDistance]
    this.controls.enabled = false
    this.isArriving = true
    this.arrived = 0
    let [elapsed, isHurried] = [0, false]
    const end = () => {
      stop()
      this.isArriving = false
      this.arrived = 1
      for (const doing of ['pointerdown', 'keydown', 'wheel']) window.removeEventListener(doing, skip, true)
      this.journey = undefined
      this.controls.enabled = true
      open()
    }
    /** Landed: the view first framed, exactly. */
    const land = () => {
      this.bearing.copy(home)
      this.frame(centre, width, room)
      end()
    }
    /** The player takes the camera where it is: the view first framed stays the home to come back to. */
    const take = () => {
      this.bearing.copy(this.camera.position).sub(this.controls.target).normalize()
      this.frame(this.controls.target.clone(), this.widthSeen(), room, true)
      end()
    }
    // Not the view's: another stretch of time picked while the camera comes down clears the view, not the arrival.
    const stop = () => this.kept.frames.delete(descend)
    const descend: OnFrame = (_seconds, delta) => {
      const progress = Math.min(1, elapsed / ARRIVAL_MS)
      elapsed += delta * 1000 * (isHurried ? HURRIED : 1)
      const moved = Math.max(0, (progress - ARRIVAL_REST) / (1 - ARRIVAL_REST))
      const eased = moved * moved * (3 - 2 * moved)
      this.arrived = eased
      const [turn, tilt] = [heading + ARRIVAL_TURN * (1 - eased), THREE.MathUtils.lerp(ARRIVAL_TILT, TILT, eased)]
      this.bearing.set(Math.sin(turn) * Math.sin(tilt), Math.cos(tilt), Math.cos(turn) * Math.sin(tilt))
      this.lookAt(whole.clone().lerp(centre, eased), high * (low / high) ** eased)
      if (eased >= BANDS_OPEN_AT) open()
      if (progress >= 1) land()
    }
    this.kept.frames.add(descend)
    this.journey = land
    const arrivedAt = performance.now()
    const skip = (event: Event) => {
      if (!event.isTrusted || performance.now() - arrivedAt < SKIPPABLE_AFTER_MS) return
      // A key is no hand on the map: it hurries the descent to its end, as anything does before the bands open.
      if (isOpen && event.type !== 'keydown') take()
      else isHurried = true
    }
    for (const doing of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(doing, skip, true)
  }

  /** How wide a stretch of the map the camera sees now, across what it looks at. */
  private widthSeen(): number {
    return this.distance * 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * Math.max(this.camera.aspect, UPRIGHT)
  }

  private ledger?: HTMLElement | null
  /** The turntable: left alone, the camera turns slowly about what it looks at; any move of the hand stops it at once. */
  private turn(delta: number) {
    const isAlone = performance.now() - this.stirredAt > TURNTABLE_AFTER_MS
    const isFree = this.controls.enabled && !this.isArriving && !this.isDirected && !this.journey && !this.followed && !this.isPointing
    const isReading = (this.ledger ??= document.getElementById('ledger'))?.hidden === false
    this.turning = isAlone && isFree && !isReading && !isStill() ? Math.min(1, this.turning + delta / TURNTABLE_IN_S) : 0
    this.controls.autoRotate = this.turning > 0
    // The controls count a round a minute for a speed of 1.
    this.controls.autoRotateSpeed = (60 / TURNTABLE_ROUND_S) * this.turning * this.turning * (3 - 2 * this.turning)
  }

  /** Travel from the current view to `centre` with `width` of the map in view. The player waits until arrival. */
  travelTo(centre: THREE.Vector3, width: number, room = width, isGlance = false, lasting = JOURNEY_MS) {
    // A journey that starts ends the one under way, and the director's hold on the camera.
    if (this.isDirected) this.onTakeBack()
    this.endJourney()
    const from = { centre: this.controls.target.clone(), distance: this.distance }
    const to = { centre, distance: this.distanceFor(width) }
    // The player keeps the side they chose to look from.
    if (from.distance > 0) this.bearing.copy(this.camera.position).sub(this.controls.target).normalize()
    let start: number | undefined
    this.controls.enabled = false
    // Whatever was pointed at is left behind.
    this.forgetPointer()
    const stop = this.onFrame((seconds) => {
      // By the clock, not by the pictures drawn: a slow screen shortens no journey and lengthens none.
      start ??= seconds
      const progress = Math.min(1, ((seconds - start) * 1000) / lasting)
      const eased = progress * progress * (3 - 2 * progress)
      // Distances are followed in proportion: a zoom feels even when each step multiplies the distance.
      this.lookAt(from.centre.clone().lerp(to.centre, eased), from.distance * (to.distance / from.distance) ** eased)
      if (progress < 1) return
      stop()
      this.journey = undefined
      this.frame(centre, width, room, isGlance)
      this.controls.enabled = true
    })
    this.journey = () => {
      stop()
      this.controls.enabled = true
    }
  }

  /** The width of the view framed last, before any glance closer, and its middle. */
  private homeWidth = 1
  private readonly homeCentre = new THREE.Vector3()
  /** Stop the journey under way, if any, where it is. */
  private endJourney() {
    this.journey?.()
    this.journey = undefined
  }
  /** What the pointer lights up: outlines and moving lines. */
  private glow!: THREE.Group
  /** How to stop the journey under way, if any. */
  private journey?: () => void
  /** Trace buildings in gold, as when pointed at, from outside the map: a line of a ledger pointed at. None takes it away. */
  outline: (shapes: Shape[]) => void = () => {}
  /** Told of a click on the map where nothing answers one: what was open is closed. */
  onClickAside: () => void = () => {}
  /** Keep buildings gilded while nothing else is pointed at: the place whose ledger is open. None lets them go. */
  gild: (shapes: Shape[]) => void = () => {}

  /** What travels now and can be followed: each thing, and what it is called. Kept by the view: cleared with it. */
  private readonly travelling = new Map<THREE.Object3D, Traveller>()
  /** The thing the camera follows, if any: the player takes the camera back by pressing on the map. */
  private followed?: THREE.Object3D

  /** Say that `thing` travels, named `name`, until it is told to stop: it can then be pointed at and followed. */
  track(thing: THREE.Object3D, traveller: Traveller): () => void {
    this.travelling.set(thing, traveller)
    this.onSetOff(thing, traveller)
    return () => this.travelling.delete(thing)
  }
  /** The camera follows `thing` until it arrives, keeping the distance and side it looks from. */
  private follow(thing: THREE.Object3D) {
    if (this.isDirected) this.onTakeBack()
    this.followed = thing
    // Its name rides above it all the way, so that the eye knows which one it follows.
    const [over, step] = [new THREE.Vector3(), new THREE.Vector3()]
    const name = this.label('', over)
    name.textContent = this.travelling.get(thing)?.name ?? ''
    const stop = this.onFrame((_seconds, delta) => {
      // Arrived, it is no longer travelling, though what it carried may stay where it was put down.
      if (this.followed !== thing || !thing.parent || !this.travelling.has(thing)) {
        if (this.followed === thing) this.followed = undefined
        name.remove()
        return stop()
      }
      thing.getWorldPosition(over).y += 0.9
      // Along the ground: following a parachute or a drone does not lift the eye into the sky.
      // By the clock, not by the pictures drawn: as soft on a slow screen as on a fast one.
      thing.getWorldPosition(step).sub(this.controls.target).multiplyScalar(1 - Math.exp(-FOLLOW_HOLD * delta)).setY(0)
      this.controls.target.add(step)
      this.camera.position.add(step)
    })
  }

  /** What travels now, and what each is. */
  get travellers(): ReadonlyMap<THREE.Object3D, Traveller> {
    return this.travelling
  }
  /** What the player presses on to move the camera: the map and the names over it. */
  get surfaces(): HTMLElement[] {
    return [this.renderer.domElement, this.labels]
  }
  /** The view first framed, the snow globe whole: its middle, and how far the camera stood from it. */
  get home(): { centre: THREE.Vector3; distance: number } {
    return { centre: this.homeCentre.clone(), distance: this.distanceFor(this.homeWidth) }
  }
  /** From which side the camera looks now, as a heading round the vertical, and how far from it, as a tilt. */
  get looking(): { heading: number; tilt: number } {
    const back = this.camera.position.clone().sub(this.controls.target).normalize()
    return { heading: Math.atan2(back.x, back.z), tilt: Math.acos(THREE.MathUtils.clamp(back.y, -1, 1)) }
  }

  /** The director poses the camera: looking at `target` from `heading`, `tilt` from the vertical, `distance` away. */
  pose(target: THREE.Vector3, heading: number, tilt: number, distance: number, isCut = false, isLit = true) {
    this.isCut ||= isCut
    this.isStaged = isLit
    if (!this.isDirected) {
      this.endJourney()
      this.followed = undefined
      this.forgetPointer()
    }
    this.isDirected = true
    this.controls.enabled = false
    this.bearing.set(Math.sin(heading) * Math.sin(tilt), Math.cos(tilt), Math.cos(heading) * Math.sin(tilt))
    this.lookAt(target, distance)
  }

  /** Whether the press under way has already done its work, as taking the camera back from the director: let go, it clicks nothing. */
  private isPressSpent = false
  /**
   * The director hands the camera back where it is: the player moves and zooms from there. `byPress` when a press on the
   * map asked for it: the same press may drag the map, but opens nothing of what the film happened to show under it.
   */
  handBack(byPress = false) {
    if (!this.isDirected) return
    this.isPressSpent = byPress
    this.isDirected = false
    this.isStaged = false
    this.bearing.copy(this.camera.position).sub(this.controls.target).normalize()
    this.frame(this.controls.target.clone(), this.widthSeen(), this.room, true)
    this.controls.enabled = !this.isArriving
  }

  /**
   * A picture of a place of the map seen from close, from the side the camera looks from now, 2:1: what a ledger shows
   * at its head, cut to its shape there. Taken between two pictures of the screen, which never shows it; its shadows
   * are those of the place, and what the pointer lights up is left out.
   */
  portrait(at: THREE.Vector3): HTMLCanvasElement {
    const { camera, renderer, controls } = this
    const [position, quaternion, target] = [camera.position.clone(), camera.quaternion.clone(), controls.target.clone()]
    const { width, height } = renderer.domElement
    // The middle of the screen, cut to 2:1; close enough for the place, about 4 units high, to fill it.
    const [cropWidth, cropHeight] = [Math.min(width, height * 2), Math.min(width, height * 2) / 2]
    const seen = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (cropHeight / height)
    const from = position.clone().sub(target).normalize()
    controls.target.copy(at)
    camera.position.copy(at).addScaledVector(from, PORTRAIT_HEIGHT / seen)
    camera.lookAt(at)
    this.light()
    this.glow.visible = false
    this.draw(true)
    const picture = document.createElement('canvas')
    ;[picture.width, picture.height] = [PORTRAIT_WIDTH, PORTRAIT_WIDTH / 2]
    picture.getContext('2d')!.drawImage(renderer.domElement, (width - cropWidth) / 2, (height - cropHeight) / 2, cropWidth, cropHeight, 0, 0, picture.width, picture.height)
    this.glow.visible = true
    controls.target.copy(target)
    camera.position.copy(position)
    camera.quaternion.copy(quaternion)
    this.light()
    this.draw(true)
    return picture
  }

  /**
   * A light zoom towards `centre`, closer than the framed view by `share`; the player keeps the room to step back.
   * `aside` is the share of the screen covered on the right, as by the ledger: `centre` comes to the middle of the rest.
   */
  lookCloser(centre: THREE.Vector3, share = 0.8, aside = 0) {
    const width = this.homeWidth * share
    // The camera's right, along the ground: the view is moved that way by half of what is covered.
    const back = this.camera.position.clone().sub(this.controls.target)
    const right = new THREE.Vector3(back.z, 0, -back.x).normalize()
    this.travelTo(centre.clone().addScaledVector(right, (width * aside) / 2), width, this.room, true)
  }

  /**
   * The player can come close, and step back until `room` fits in the screen both ways, no further: the globe is then
   * seen whole, as high as it is wide. Also after a resize.
   */
  private limitZoom() {
    this.controls.minDistance = Math.min(12, this.distanceFor(this.framedWidth))
    const roomDistance = this.room / 2 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) / Math.min(1, this.camera.aspect)
    this.controls.maxDistance = Math.max(this.distanceFor(this.framedWidth), roomDistance)
  }

  /**
   * The point looked at stays over the ground of the map: dragged further, the view is brought back as a whole. And the
   * further the player steps back from the view first framed, the nearer the middle it stays: from the farthest, the
   * globe is whole in the picture.
   */
  private stayOverGround() {
    const { target, maxDistance } = this.controls
    const [centre, reach] = [this.ground.centre, reachAt(this.distance, this.distanceFor(this.homeWidth), maxDistance, this.ground.reach)]
    const far = Math.hypot(target.x - centre.x, target.z - centre.z)
    if (!this.controls.enabled || far <= reach) return
    const back = new THREE.Vector3(target.x - centre.x, 0, target.z - centre.z).multiplyScalar(1 - reach / far)
    target.sub(back)
    this.camera.position.sub(back)
  }

  /**
   * How far back the camera stands for `width` of the map to fill the view across. A view taller than wide frames a
   * little less than the width rather than stepping back too far from the snowglobe.
   */
  private distanceFor(width: number): number {
    return width / 2 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) / Math.max(this.camera.aspect, UPRIGHT)
  }

  private lookAt(centre: THREE.Vector3, distance: number) {
    this.controls.target.copy(centre)
    this.camera.position.copy(centre).addScaledVector(this.bearing, distance)
    this.camera.lookAt(centre)
  }

  // ----------------------------------------------------------- the light

  /** Draw the picture: sharp at the point looked at, softly out of focus nearer and further. */
  private draw(isCut = false) {
    this.lens.take(this.scene, this.camera, this.distance, this.distanceFor(this.homeWidth), isCut)
  }

  /**
   * Show the light of an hour of the day, from 0 to 24. The first hour asked for is shown at once; another is gone to
   * over a few seconds, through the hours between.
   */
  setHour(hour: number) {
    this.clock = hour
    const asked = lightHour(this.lightMode, hour)
    if (this.hourAsked === undefined) this.hourShown = asked
    this.hourAsked = asked
  }

  /** Show the light of the hour as it goes, or hold it to day or to night. */
  setLightMode(mode: LightMode) {
    this.lightMode = mode
    if (this.clock !== undefined) this.setHour(this.clock)
  }
  private lightMode: LightMode = 'live'
  private clock?: number

  /**
   * The director's lighting: while a shot is about one thing, a warm lamp stands over the camera's shoulder and shines
   * on it, and the light all round steps down a little, so that the eye goes where the film looks. The lamp glides
   * after what the shot follows; between two shots it moves in the dark.
   */
  private stage(delta: number) {
    const { spot, controls, camera } = this
    const share = this.isCut ? 1 : 1 - Math.exp(-SPOT.follows * delta)
    // A machine that draws with difficulty goes without the lamp: the light of the hour stays as it is.
    const isLit = this.isStaged && this.level.hasLamp
    this.staged = this.isCut ? Number(isLit) : THREE.MathUtils.clamp(this.staged + (isLit ? delta : -delta) / SPOT.fades, 0, 1)
    spot.visible = this.staged > 0
    if (!spot.visible) return
    const back = BACK.copy(camera.position).sub(controls.target)
    const far = back.length()
    const aside = ASIDE.set(back.z, 0, -back.x).normalize()
    // Over the left shoulder, high: the key light of a portrait.
    const from = FROM.copy(controls.target).addScaledVector(back.normalize(), far * 0.35).addScaledVector(aside, -far * 0.4).setY(controls.target.y + far * 0.55)
    spot.position.lerp(from, share)
    spot.target.position.lerp(controls.target, share)
    const eased = this.staged * this.staged * (3 - 2 * this.staged)
    spot.intensity = eased * THREE.MathUtils.lerp(SPOT.byDay, SPOT.byNight, this.darkness)
  }

  /** The sun follows the camera, so that shadows stay sharp where the player looks; the night dims it. The lamp behind stays behind. */
  private light() {
    const { sun, sky, rim, controls } = this
    const mood = moodAt(this.hourShown)
    const darkness = (this.darkness = mood.darkness)
    SUNWARDS.set(...mood.from)
    SUN_ACROSS.crossVectors(UPWARDS, SUNWARDS).normalize()
    SUN_UP.crossVectors(SUNWARDS, SUN_ACROSS).normalize()
    const { x, z } = BACK.copy(this.camera.position).sub(controls.target).setY(0).normalize()
    rim.position.set(RIM_FROM.z * x + RIM_FROM.x * z, RIM_FROM.y, RIM_FROM.z * z - RIM_FROM.x * x)
    const whole = this.ground.reach * SHADOWS_PAST_GROUND
    // Coming down into the globe and at the view first framed, the shadows cover the whole ground, the same all the
    // way: none appears as the camera lands. Only closer than that do they tighten, for sharper edges.
    const reach = this.isArriving || this.distance >= this.homeDistance * 0.95 ? whole : shadowReach(this.distance, SHADOW_STEPS, whole)
    const point = (2 * reach) / sun.shadow.mapSize.x
    // From far enough for the whole ground to be shadowed, the shadows are those of the globe, wherever in it the camera looks.
    sun.target.position.copy(reach < whole ? controls.target : this.ground.centre)
    for (const along of [SUN_ACROSS, SUN_UP]) sun.target.position.addScaledVector(along, -(sun.target.position.dot(along) % point))
    sun.position.copy(sun.target.position).addScaledVector(SUNWARDS, reach * 2)
    if (sun.shadow.camera.right !== reach) {
      Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 6 })
      sun.shadow.camera.updateProjectionMatrix()
    }
    // Under rain, the sun is veiled and the shadows soften.
    sun.intensity = mood.strength * THREE.MathUtils.lerp(1, 0.6, this.wetness)
    sun.color.setRGB(...mood.key, THREE.SRGBColorSpace)
    NIGHT.value = darkness
    // Under the director's lamp the fill steps down and the lamp behind comes up: key, fill and rim.
    const eased = this.staged * this.staged * (3 - 2 * this.staged)
    sun.intensity *= 1 - SPOT.dims * eased
    sky.intensity = mood.airStrength * (1 - SPOT.dims * eased)
    rim.intensity = RIM_STRENGTH * (1 + SPOT.rims * eased)
    sky.color.setRGB(...mood.air, THREE.SRGBColorSpace)
    sky.groundColor.setRGB(...mood.earth, THREE.SRGBColorSpace)
    // Snow throws back a lot of light: the picture is taken a little darker.
    this.renderer.toneMappingExposure = this.isSnowing ? 0.95 : 1
  }

  // ---------------------------------------------------- clicks and names

  private listenToClicks() {
    const canvas = this.renderer.domElement
    const ray = new THREE.Raycaster()
    let pressedAt = { x: 0, y: 0 }
    /** Where what a finger tapped last stands. */
    let touched: string | undefined
    // A press on a name that answers a click goes to the map, so that a drag from it moves the view: let go where it began, it clicks the name.
    let pressedName: HTMLElement | undefined
    this.labels.addEventListener('pointerdown', (event) => {
      const name = event.target instanceof Element ? event.target.closest<HTMLElement>('.clickable') : null
      // During a journey the map does not move: the press is nothing.
      if (!name || !this.controls.enabled) return
      canvas.dispatchEvent(new PointerEvent('pointerdown', event))
      // The map holds this pointer to the end, as it does any on itself: a finger on a name otherwise stays the name's.
      canvas.setPointerCapture(event.pointerId)
      if (event.isPrimary) pressedName = name
    })
    // The browser's own click would come as well, or land on the map: the name is clicked once, below.
    this.labels.addEventListener('click', (event) => event.isTrusted && event.stopPropagation(), true)

    // A fine line of gold lies on the ground around what the pointer is over, a faint wash of pale gold within it.
    // Flat on the ground, turned to fit a hexagon.
    const flat = (shape: THREE.BufferGeometry) => shape.rotateX(-Math.PI / 2).rotateY(Math.PI / 6)
    const line = new THREE.Mesh(flat(new THREE.RingGeometry(0.965, 1.02, 6)), new THREE.MeshBasicMaterial({ color: GILT, transparent: true, depthTest: false }))
    const wash = new THREE.Mesh(flat(new THREE.CircleGeometry(0.965, 6)), new THREE.MeshBasicMaterial({ color: PALE_GILT, transparent: true, opacity: 0.12, depthTest: false }))
    const ring = new THREE.Group().add(wash, line)
    ring.visible = false
    for (const part of ring.children) part.renderOrder = 1
    this.scene.add(ring)
    // The buildings pointed at, traced: drawn again only when what is pointed at changes.
    const glow = (this.glow = new THREE.Group())
    let glowing = ''
    this.scene.add(glow)
    // The beads run along the links shown. Kept for good, as the pointer is: not cleared with a view.
    let beads: { bead: THREE.Object3D; arc: THREE.Curve<THREE.Vector3>; phase: number }[] = []
    this.kept.frames.add((seconds, delta) => {
      SHOWN.value = Math.min(1, SHOWN.value + delta / SHOWN_IN_S)
      VIEW.value.set(canvas.clientWidth, canvas.clientHeight)
      LINK_TIME.value = (seconds * LINK_SPEED) % 1
      for (const { bead, arc, phase } of beads) {
        const along = (LINK_TIME.value + phase) % 1
        arc.getPointAt(along, bead.position)
        // A pearl swells as it leaves and dwindles as it arrives.
        bead.scale.setScalar(BEAD_WIDE * Math.sqrt(Math.sin(Math.PI * along)))
      }
    })
    /** What stays gilded when nothing is pointed at. */
    let held: Shape[] = []
    const light = (shapes: Shape[] = [], links: Target['links'] = []) => {
      if (!shapes.length && !links.length) shapes = held
      const key = [...shapes.map(({ name, at, size }) => `${name}${at.x}${at.z}${size}`), ...links.map(({ from }) => `${from.x},${from.z}`)].join()
      if (key === glowing) return
      glowing = key
      glow.children.forEach((part) => part.userData.isLink && (part as THREE.Mesh).geometry.dispose())
      glow.clear()
      beads = []
      // What is newly pointed at comes in softly.
      SHOWN.value = 0
      for (const { from, to } of links) {
        // An arc over the roofs, high in the middle.
        const curve = new THREE.QuadraticBezierCurve3(from, from.clone().lerp(to, 0.5).setY(Math.max(from.y, to.y) + 1.2), to)
        const arc = new THREE.Mesh(threadAlong(curve), LINK)
        arc.userData.isLink = true
        // After everything else, the glass too: see GILDED.
        arc.renderOrder = 4
        glow.add(arc)
        for (let nth = 0; nth < BEADS_PER_LINK; nth++) {
          const bead = new THREE.Sprite(BEAD)
          bead.renderOrder = 4
          glow.add(bead)
          beads.push({ bead, arc: curve, phase: nth / BEADS_PER_LINK })
        }
      }
      for (const { name, at, turn, size } of shapes) {
        const outline = copyOf(name)
        const walls: THREE.Mesh[] = []
        outline.traverse((part) => part instanceof THREE.Mesh && walls.push(part))
        for (const wall of walls) {
          wall.geometry = skinOf(wall.geometry)
          wall.material = SHEEN
          wall.castShadow = wall.receiveShadow = false
          wall.add(Object.assign(new THREE.Mesh(wall.geometry, EDGE), { renderOrder: 4 }))
        }
        outline.position.copy(at)
        outline.rotation.y = turn
        outline.scale.setScalar(size)
        glow.add(outline)
      }
    }
    this.outline = (shapes) => light(shapes)
    this.gild = (shapes) => {
      held = shapes
      light()
    }
    const hint = document.createElement('span')
    hint.className = 'label hint'
    hint.hidden = true
    canvas.after(hint)

    /** What is under the pointer: nothing during a journey, or off the map. */
    const targetAt = (event: PointerEvent): Target | undefined => {
      if (!this.controls.enabled) return undefined
      const { left, top, width, height } = canvas.getBoundingClientRect()
      // Something travelling close to the pointer comes first: a click follows it, and opens what it carries.
      for (const [thing, { name, onOpen }] of this.travelling) {
        if (!thing.parent) continue
        const on = thing.getWorldPosition(new THREE.Vector3()).project(this.camera)
        const [x, y] = [left + ((on.x + 1) / 2) * width, top + ((1 - on.y) / 2) * height]
        if (Math.hypot(x - event.clientX, y - event.clientY) < FOLLOW_PX) return { hint: name, onClick: () => (this.follow(thing), onOpen?.()) }
      }
      ray.setFromCamera(new THREE.Vector2(((event.clientX - left) / width) * 2 - 1, 1 - ((event.clientY - top) / height) * 2), this.camera)
      for (const plane of CLICK_HEIGHTS) {
        const point = ray.ray.intersectPlane(plane, new THREE.Vector3())
        const target = point && this.pick(point)
        if (target && (target.height ?? LOW) >= -plane.constant) return target
      }
      return undefined
    }
    canvas.addEventListener('pointerdown', (event) => {
      pressedAt = { x: event.clientX, y: event.clientY }
      // A press that began elsewhere is over.
      if (event.isPrimary) pressedName = undefined
    })
    canvas.addEventListener('pointercancel', () => ((pressedName = undefined), (this.isPressSpent = false)))
    canvas.addEventListener('pointerup', (event) => {
      const moved = Math.hypot(event.clientX - pressedAt.x, event.clientY - pressedAt.y)
      // Only the first finger down can click, and a second finger moves where the press began: a pinch never clicks.
      const name = pressedName
      pressedName = undefined
      const isSpent = this.isPressSpent
      this.isPressSpent = false
      if (moved >= 8 || !event.isPrimary || isSpent) return this.forgetPointer()
      // Pressed on a name, only the main button clicks it; the others never reach what is behind it.
      if (name) return event.button === 0 ? name.click() : undefined
      const target = targetAt(event)
      const place = target?.at && `${target.at.x},${target.at.z}`
      // A finger cannot hover: its first tap on something says what it is, the next one acts.
      if (event.pointerType === 'touch' && target && place !== touched) {
        point(target, event)
        touched = place
        return
      }
      // What it does first: what it opens stays gilded, without a blink, as the pointer is forgotten.
      // A click beside everything closes what was open; not during a journey, when nothing can be pointed at.
      if (target?.onClick) target.onClick()
      else if (this.controls.enabled && event.button === 0) this.onClickAside()
      this.forgetPointer()
    })
    /** Say what something is, beside the pointer, with a line of gold around it; or take both away. */
    const point = (target: Target | undefined, event: PointerEvent) => {
      hint.hidden = !target
      this.isPointing = !!target
      // Buildings are traced in gold; a place without one has a line of gold around it on the ground.
      light(target?.shapes, target?.links)
      ring.visible = !!target?.at && !target.shapes?.length
      if (target?.at) ring.position.copy(target.at).setY(0.06)
      ring.scale.setScalar(target?.reach ?? 1)
      if (!target) return
      // Written only when it changes: measuring it below would lay the page out again each time.
      if (hint.dataset.said !== target.hint) hint.textContent = hint.dataset.said = target.hint
      // Beside the pointer, and wholly on the screen.
      const half = hint.offsetWidth / 2 + 4
      const x = THREE.MathUtils.clamp(event.offsetX, half, Math.max(half, canvas.clientWidth - half))
      hint.style.transform = `translate(-50%, -100%) translate(${x}px, ${event.offsetY - 14}px)`
    }
    canvas.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'touch') return
      // While idle over something, a mouse points at it.
      const target = event.buttons === 0 ? targetAt(event) : undefined
      // A hand over the map: it can be taken and moved; a finger over what answers a click.
      canvas.style.cursor = target?.onClick ? 'pointer' : event.buttons ? 'grabbing' : 'grab'
      point(target, event)
    })
    // Leaving, or zooming, changes what is under the pointer: the hint goes until the pointer moves again.
    this.forgetPointer = () => {
      hint.hidden = true
      this.isPointing = false
      ring.visible = false
      light()
      touched = undefined
    }
    canvas.addEventListener('wheel', this.forgetPointer)
    // A finger leaves the screen after every tap: what it tapped stays pointed at.
    canvas.addEventListener('pointerleave', (event) => event.pointerType !== 'touch' && this.forgetPointer())
    canvas.addEventListener('pointerdown', () => {
      hint.hidden = true
      // Pressing on the map takes the camera back.
      this.followed = undefined
    })
  }

  private placeLabels() {
    const { clientWidth, clientHeight } = this.renderer.domElement
    // A label taken off the page is forgotten.
    let tags = this.tags
    if (tags.some((tag) => !tag.element.isConnected)) tags = this.tags = tags.filter((tag) => tag.element.isConnected)
    // One name that would cover another already shown is left out: those that stand for the larger count come first.
    const byRank = this.ranked
    byRank.length = 0
    for (const tag of tags) {
      tag.rank = Number(tag.element.dataset.rank ?? 0)
      byRank.push(tag)
    }
    byRank.sort((a, b) => b.rank - a.rank)
    const shown = this.shown
    let shownCount = 0
    // All the sizes are read first, then all the places written: the page is laid out once, not once per name. And a
    // name's size is read again only now and then, or when it is new: it changes with its words, seldom.
    const isSizing = this.labelFrame++ % SIZED_EVERY === 0
    for (const tag of byRank) {
      if (tag.element.hidden) tag.halfWidth = -1
      else if (isSizing || tag.halfWidth < 0) [tag.halfWidth, tag.height] = [tag.element.offsetWidth / 2, tag.element.offsetHeight]
    }
    for (const tag of byRank) {
      const { element, position, kind, rank, halfWidth, height } = tag
      if (element.hidden) continue
      const point = PROJECTED.copy(position).project(this.camera)
      const [x, y] = [((point.x + 1) / 2) * clientWidth, ((1 - point.y) / 2) * clientHeight]
      // Beyond the far plane means behind the camera: the name would show mirrored, in the sky.
      const isBehind = point.z > 1
      const isFree = (at: number) => {
        for (let nth = 0; nth < shownCount; nth++) {
          const other = shown[nth]
          if (Math.abs(other.x - x) < other.halfWidth + halfWidth && Math.abs(other.y - at) < Math.max(other.height, height)) return false
        }
        return true
      }
      // A name whose place is taken tries under what it names, before giving way. One that stands for no count first tries
      // where it stood last, so that it does not jump about; one that counts always tries its own place first, so that
      // the larger counts get the better places whatever came before. A reward passes over the names, and hides none.
      const [over, under] = [y, y + height + UNDER_PX]
      const [first, second] = tag.isUnder && !rank ? [under, over] : [over, under]
      const place = kind === 'reward' ? over : isFree(first) ? first : isFree(second) ? second : undefined
      const isHidden = isBehind || place === undefined
      const visibility = isHidden ? 'hidden' : ''
      if (element.style.visibility !== visibility) element.style.visibility = visibility
      if (isHidden) continue
      tag.isUnder = place === under
      if (kind !== 'reward') {
        const spot = (shown[shownCount++] ??= { x: 0, y: 0, halfWidth: 0, height: 0 })
        ;[spot.x, spot.y, spot.halfWidth, spot.height] = [x, place, halfWidth, height]
      }
      // Written only when it moves, to the tenth of a pixel: a camera at rest lays nothing out.
      const placed = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${place.toFixed(1)}px)`
      if (tag.placed !== placed) element.style.transform = tag.placed = placed
    }
  }
  private readonly ranked: World['tags'] = []
  private readonly shown: { x: number; y: number; halfWidth: number; height: number }[] = []
}
