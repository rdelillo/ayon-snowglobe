import * as THREE from 'three'

// The village is photographed as a scale model is: from close, through a lens wide open. What the camera looks at is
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
/** In the middle of the picture, what is nearer weighs this much more in what the lens aims at. */
const NEAR_FIRST = 30
/** What is out of focus in front is looked for at this many points round each point of the picture. */
const SPILLS = 12
/** The blur of a point is gathered from at most this many others around it, one for about this many pixels. */
const [TAPS, PIXELS_A_TAP] = [64, 4]

/** How far before (less than 0) or behind the point looked at, along the ground, what is seen at a point of the picture lies. */
const OFF = `uniform sampler2D depths; uniform float near, far, focus, lens; uniform vec2 level;
    float offAt(vec2 at) {
      float depth = texture2D(depths, at).x;
      float away = near * far / (far - depth * (far - near));
      return away * (at.y * 2.0 - 1.0) * lens * level.x + (away - focus) * level.y;
    }`

const DEVELOPED = new THREE.ShaderMaterial({
  uniforms: { picture: { value: null }, depths: { value: null }, pixel: { value: new THREE.Vector2() }, near: { value: 1 }, far: { value: 1 }, focus: { value: 1 }, lens: { value: 1 }, level: { value: new THREE.Vector2() }, softness: { value: 0 }, softest: { value: 0 } },
  depthTest: false,
  depthWrite: false,
  // The dark falls off without steps.
  dithering: true,
  vertexShader: `${OFF}
    varying vec2 vUv; varying float vSharp;
    void main() {
      vUv = uv;
      // The lens focuses on what stands in the middle of the picture, a roof rather than the ground behind it: the
      // plane in focus stands upright through it, so that a tower there is sharp from foot to top.
      float weighed = 0.0;
      vSharp = 0.0;
      for (float across = -${AIMED}.0; across <= ${AIMED}.0; across++) {
        for (float up = -${AIMED}.0; up <= ${AIMED}.0; up++) {
          float off = clamp(offAt(0.5 + vec2(across, up) * ${(MIDDLE / AIMED).toFixed(4)}) / focus, -${AIMED_WITHIN}, ${AIMED_WITHIN});
          float weight = exp(-off * ${NEAR_FIRST.toFixed(1)});
          vSharp += off * focus * weight;
          weighed += weight;
        }
      }
      vSharp /= weighed;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }`,
  fragmentShader: `${OFF}
    uniform sampler2D picture; uniform vec2 pixel; uniform float softness, softest;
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
      float blur = own.x;
      // What stands out of focus in front of here spills over it: looked for all round, as far as a blur reaches.
      for (float nth = 0.0; nth < ${SPILLS.toFixed(1)}; nth++) {
        float ring = softest * sqrt((nth + 0.5) / ${SPILLS.toFixed(1)});
        vec3 there = seenAt(vUv + turned(nth) * ring * pixel);
        if (there.y < own.y && there.x > ring) blur = max(blur, there.x);
      }
      if (blur > 0.5) {
        // Points all over the disc of the blur, from its middle outwards, each turned from the last by the golden angle.
        float taps = clamp(ceil(3.1416 * blur * blur / ${PIXELS_A_TAP.toFixed(1)}), 8.0, ${TAPS.toFixed(1)});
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
      gl_FragColor = vec4(colour, 1.0);
      #include <colorspace_fragment>
      #include <dithering_fragment>
    }`,
})

/** The camera's lens: it takes the picture of the scene, then shows it with what is out of focus blurred. */
export class Lens {
  /** The picture as taken, all sharp, with how far each of its points is. Its edges are as smooth as the screen's were. */
  private readonly film = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) })
  private readonly print = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), DEVELOPED)
  private readonly size = new THREE.Vector2()
  private readonly looking = new THREE.Vector3()

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.film.texture.colorSpace = THREE.LinearSRGBColorSpace
    // The film keeps the colours the screen would have shown: three.js maps tones (and leaves alone what asks not to
    // be) only when drawing to the screen, or to a target marked as this one is.
    Object.assign(this.film, { isXRRenderTarget: true })
    this.print.frustumCulled = false
  }

  /** Show `scene` on the screen, sharp at `focus` from the camera; `home` is how far the camera stands in the home view. */
  take(scene: THREE.Scene, camera: THREE.PerspectiveCamera, focus: number, home: number) {
    const { renderer, film } = this
    const { x: width, y: height } = renderer.getDrawingBufferSize(this.size)
    if (film.width !== width || film.height !== height) film.setSize(width, height)
    renderer.setRenderTarget(film)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    const { picture, depths, pixel, near, far, softness, softest } = DEVELOPED.uniforms
    ;[picture.value, depths.value, near.value, far.value] = [film.texture, film.depthTexture, camera.near, camera.far]
    pixel.value.set(1 / width, 1 / height)
    const down = camera.getWorldDirection(this.looking).y
    DEVELOPED.uniforms.level.value.set(-down, Math.sqrt(1 - down * down))
    DEVELOPED.uniforms.lens.value = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    DEVELOPED.uniforms.focus.value = focus
    softness.value = SOFTNESS * height * Math.min(NARROWEST, home / focus)
    softest.value = SOFTEST * height
    renderer.render(this.print, camera)
  }
}
