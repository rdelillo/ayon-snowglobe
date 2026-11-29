import * as THREE from 'three'

// The snow globe is photographed as a scale model is: from close, through a lens wide open. What the camera looks at is
// sharp; what lies nearer or further is softly out of focus, the more so the closer the camera comes, and falls into
// the dark. From outside, the whole globe is sharp and lit, and the room behind soft and nearly black.

/**
 * How soft things get: the radius of the blur, as a share of the picture's height, of what is infinitely far when the
 * camera stands at the distance of the home view; and the most anything is ever blurred.
 */
const [SOFTNESS, SOFTEST] = [0.022, 0.008]
/** What stands this near the plane in focus, as a share of how far the camera is from it, is perfectly sharp. */
const SHARP_WITHIN = 0.1
/**
 * What is out of focus is also left in the dark, as round an object lit alone in a dark room. The light falls off with
 * the blur: what is blurred this much of the most keeps only this little of it; and with the distance from the plane
 * in focus, down to nothing at this share of the distance from the camera (1 is infinitely far): the room behind the
 * globe. In the dark, only this much of each colour is left: a warm black.
 */
const [DARK_AT, DARK_BLURRED, DARK_FROM, DARKEST] = [0.6, 0.9, 0.5, [0.07, 0.05, 0.035]]
/** The lens aims at this much of the picture about its middle, each way, judged at this many points from the middle to the edge of it. */
const [MIDDLE, AIMED] = [0.07, 3]
/** Coming closer narrows what is sharp, as with a real lens, but no more than this many times. */
const NARROWEST = 2.6
/** The lens aims no further than this before or behind the point looked at, as a share of how far the camera is from it. */
const AIMED_WITHIN = 0.4
/**
 * What is gilded (the lines round what the pointer picks out, the threads of its chain) is never left in the dark nor
 * out of focus: drawn last, it marks the film where it lies, by taking away from a fourth number kept with each
 * colour, which is 1 or more everywhere else. Materials are given this to draw so.
 */
export const GILDED = { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor } as const
/** In the middle of the picture, what is nearer weighs this much more in what the lens aims at: not so much that a bird passing there takes it all. */
const NEAR_FIRST = 12
/**
 * The picture holds still: the lens leaves its focus where it is while what it aims at is within this share of the
 * distance (a star turning, a flag, smoke); beyond, it pulls focus and does not jump, going there as 1 - e^(-PULL × seconds).
 */
const [HELD_WITHIN, PULL] = [0.04, 3]
/** What is out of focus in front is looked for at this many points round each point of the picture, at the most: fewer on a slow screen. */
const SPILLS = 12
/** The blur of a point is gathered from at most this many others around it, fewer on a slow screen, one for about this many pixels. */
const [TAPS, PIXELS_A_TAP] = [64, 4]

/** How far before (less than 0) or behind the point looked at, along the ground, what is seen at a point of the picture lies. */
const OFF = `uniform sampler2D depths; uniform float near, far, focus, lens; uniform vec2 level;
    float offAt(vec2 at) {
      float depth = texture2D(depths, at).x;
      float away = near * far / (far - depth * (far - near));
      return away * (at.y * 2.0 - 1.0) * lens * level.x + (away - focus) * level.y;
    }`

/** What both the aiming and the developing are told of the picture taken. */
const TAKEN = { depths: { value: null as THREE.Texture | null }, near: { value: 1 }, far: { value: 1 }, focus: { value: 1 }, lens: { value: 1 }, level: { value: new THREE.Vector2() } }

/**
 * The lens focuses on what stands in the middle of the picture, a roof rather than the ground behind it: the plane in
 * focus stands upright through it, so that a tower there is sharp from foot to top. How far off the point looked at
 * that plane stands is kept in a picture of a single point: `before` is where it stood at the last picture, and it
 * goes `pull` of the way from there to where the lens now aims.
 */
const AIMING = new THREE.ShaderMaterial({
  uniforms: { ...TAKEN, before: { value: null }, pull: { value: 1 } },
  depthTest: false,
  depthWrite: false,
  vertexShader: `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: `${OFF}
    uniform sampler2D before; uniform float pull;
    void main() {
      float weighed = 0.0, aimed = 0.0;
      for (float across = -${AIMED}.0; across <= ${AIMED}.0; across++) {
        for (float up = -${AIMED}.0; up <= ${AIMED}.0; up++) {
          float off = clamp(offAt(0.5 + vec2(across, up) * ${(MIDDLE / AIMED).toFixed(4)}) / focus, -${AIMED_WITHIN}, ${AIMED_WITHIN});
          float weight = exp(-off * ${NEAR_FIRST.toFixed(1)});
          aimed += off * focus * weight;
          weighed += weight;
        }
      }
      float held = texture2D(before, vec2(0.5)).x;
      aimed /= weighed;
      gl_FragColor = vec4(mix(held, aimed, pull < 1.0 && abs(aimed - held) < focus * ${HELD_WITHIN} ? 0.0 : pull));
    }`,
})

const DEVELOPED = new THREE.ShaderMaterial({
  uniforms: { ...TAKEN, picture: { value: null }, aimed: { value: null }, pixel: { value: new THREE.Vector2() }, softness: { value: 0 }, softest: { value: 0 }, most: { value: TAPS }, spills: { value: SPILLS } },
  depthTest: false,
  depthWrite: false,
  // The dark falls off without steps.
  dithering: true,
  vertexShader: `uniform sampler2D aimed;
    varying vec2 vUv; varying float vSharp;
    void main() {
      vUv = uv;
      vSharp = texture2D(aimed, vec2(0.5)).x;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }`,
  fragmentShader: `${OFF}
    uniform sampler2D picture; uniform vec2 pixel; uniform float softness, softest, most, spills;
    varying vec2 vUv; varying float vSharp;
    #include <common>
    #include <dithering_pars_fragment>
    // What is seen at a point of the picture: how wide its blur is, in pixels; how far before or behind the plane in
    // focus it lies; and how much of its light is left, which falls off with how far out of focus it is.
    vec3 seenAt(vec2 at) {
      float off = offAt(at) - vSharp;
      float astray = abs(off) / max(focus + off, focus);
      float blur = min(softest, softness * max(0.0, astray - ${SHARP_WITHIN}));
      float dark = max(${DARK_BLURRED} * smoothstep(0.0, softest * ${DARK_AT}, blur), smoothstep(${SHARP_WITHIN}, ${DARK_FROM}, astray));
      return vec3(blur, off, 1.0 - dark);
    }
    vec3 lit(vec2 at, float light) {
      return texture2D(picture, at).rgb * mix(vec3(${DARKEST.join(', ')}), vec3(1.0), light);
    }
    vec2 turned(float nth) {
      return vec2(cos(nth * 2.39996), sin(nth * 2.39996));
    }
    void main() {
      vec3 own = seenAt(vUv);
      vec3 colour = lit(vUv, own.z);
      vec4 taken = texture2D(picture, vUv);
      float blur = own.x;
      // What stands out of focus in front of here spills over it: looked for all round, as far as a blur reaches.
      for (float nth = 0.0; nth < ${SPILLS.toFixed(1)}; nth++) {
        if (nth >= spills) break;
        float ring = softest * sqrt((nth + 0.5) / spills);
        vec3 there = seenAt(vUv + turned(nth) * ring * pixel);
        if (there.y < own.y && there.x > ring) blur = max(blur, there.x);
      }
      if (blur > 0.5) {
        // Points all over the disc of the blur, from its middle outwards, each turned from the last by the golden angle.
        float taps = clamp(ceil(3.1416 * blur * blur / ${PIXELS_A_TAP.toFixed(1)}), 8.0, most);
        float gathered = 1.0;
        for (float tap = 0.0; tap < ${TAPS.toFixed(1)}; tap++) {
          if (tap >= taps) break;
          float ring = blur * sqrt((tap + 0.5) / taps);
          vec2 at = vUv + turned(tap) * ring * pixel;
          vec3 there = seenAt(at);
          // Only what is itself blurred this wide reaches here: what is sharp never bleeds into what lies behind it.
          float reaches = smoothstep(ring - 2.0, ring, there.x);
          colour += mix(colour / gathered, lit(at, there.z), reaches);
          gathered++;
        }
        colour /= gathered;
      }
      // What is gilded shows as it was drawn.
      gl_FragColor = vec4(mix(colour, taken.rgb, clamp(1.0 - taken.a, 0.0, 1.0)), 1.0);
      #include <colorspace_fragment>
      #include <dithering_fragment>
    }`,
})

/** The camera's lens: it takes the picture of the scene, then shows it with what is out of focus blurred. */
export class Lens {
  /**
   * The picture as taken, all sharp, with how far each of its points is. Its edges are as smooth as the screen's were.
   * It also keeps a mark where a gilded building stands, for the hairline round it (see `TRACED` in world.ts): a mark
   * only read while the picture is taken, so it is not brought out of the smoothed film with the colours and the
   * distances. Bringing it out is slow, by far the slowest part of a picture on Windows: ten times the rest.
   */
  private readonly film = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, stencilBuffer: true, resolveStencilBuffer: false, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedInt248Type, undefined, undefined, undefined, undefined, undefined, undefined, THREE.DepthStencilFormat) })
  private readonly print = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), DEVELOPED)
  /** Where the plane in focus stood at the last picture, and where it stands in this one: each a picture of one point. */
  private readonly aims = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter }))
  private readonly aim = new THREE.Mesh(this.print.geometry, AIMING)
  private aimedAt = -Infinity
  private readonly size = new THREE.Vector2()
  private readonly looking = new THREE.Vector3()

  /**
   * `isPlain` for a machine that cannot keep such a film (no pictures of fine numbers to draw on): the scene is then
   * drawn straight to the screen, all of it sharp and lit, rather than not at all.
   */
  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly isPlain = false,
  ) {
    this.film.texture.colorSpace = THREE.LinearSRGBColorSpace
    // The film keeps the colours the screen would have shown: three.js maps tones (and leaves alone what asks not to
    // be) only when drawing to the screen, or to a target marked as this one is.
    Object.assign(this.film, { isXRRenderTarget: true })
    this.print.frustumCulled = this.aim.frustumCulled = false
  }

  /**
   * How finely the lens works: how many times each point of the film is taken, to smooth its edges; from how many
   * points at most a blur is gathered, and at how many what spills from in front is looked for. Fewer on a slow screen.
   */
  set({ smoothing, taps, spills }: { smoothing: number; taps: number; spills: number }) {
    DEVELOPED.uniforms.most.value = Math.min(TAPS, taps)
    DEVELOPED.uniforms.spills.value = Math.min(SPILLS, spills)
    if (this.film.samples === smoothing) return
    // The film is made again, of the same size, at the next picture.
    this.film.samples = smoothing
    this.film.dispose()
  }

  /**
   * Show `scene` on the screen, sharp at `focus` from the camera; `home` is how far the camera stands in the home view.
   * `isCut` when the picture is not the next of the same view: the lens is then in focus at once.
   */
  take(scene: THREE.Scene, camera: THREE.PerspectiveCamera, focus: number, home: number, isCut = false) {
    const { renderer, film } = this
    if (this.isPlain) {
      renderer.setRenderTarget(null)
      return renderer.render(scene, camera)
    }
    const { x: width, y: height } = renderer.getDrawingBufferSize(this.size)
    if (film.width !== width || film.height !== height) film.setSize(width, height)
    renderer.setRenderTarget(film)
    renderer.render(scene, camera)
    const { picture, aimed, pixel, softness, softest } = DEVELOPED.uniforms
    ;[picture.value, TAKEN.depths.value, TAKEN.near.value, TAKEN.far.value] = [film.texture, film.depthTexture, camera.near, camera.far]
    pixel.value.set(1 / width, 1 / height)
    const down = camera.getWorldDirection(this.looking).y
    TAKEN.level.value.set(-down, Math.sqrt(1 - down * down))
    TAKEN.lens.value = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    TAKEN.focus.value = focus
    softness.value = SOFTNESS * height * Math.min(NARROWEST, home / focus)
    softest.value = SOFTEST * height
    // By the clock: after a long pause, as the first time, the lens is simply in focus.
    const now = performance.now()
    AIMING.uniforms.pull.value = isCut ? 1 : 1 - Math.exp((-PULL * (now - this.aimedAt)) / 1000)
    this.aimedAt = now
    const [before, after] = this.aims.reverse()
    AIMING.uniforms.before.value = before.texture
    renderer.setRenderTarget(after)
    renderer.render(this.aim, camera)
    renderer.setRenderTarget(null)
    aimed.value = after.texture
    renderer.render(this.print, camera)
  }
}
