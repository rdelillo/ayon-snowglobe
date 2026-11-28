import { describe, expect, it } from 'vitest'
import { askedQuality, Governor, LEVELS, PAUSE_MS, sharpnessFor, STARTS, tierOf } from './quality'

describe('tierOf', () => {
  it('takes a graphics card for a strong machine', () => {
    expect(tierOf({ renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4080 (0x00002704) Direct3D11 vs_5_0 ps_5_0, D3D11)' })).toBe('high')
    expect(tierOf({ renderer: 'ANGLE (AMD, AMD Radeon RX 6600 Direct3D11 vs_5_0 ps_5_0, D3D11)' })).toBe('high')
    expect(tierOf({ renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro, Unspecified Version)' })).toBe('high')
  })

  it('takes a chip shared with the processor for a middling one, the oldest for a weak one', () => {
    expect(tierOf({ renderer: 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)' })).toBe('medium')
    expect(tierOf({ renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)' })).toBe('medium')
    expect(tierOf({ renderer: 'ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)' })).toBe('medium')
    expect(tierOf({ renderer: 'Intel(R) HD Graphics 4000' })).toBe('low')
  })

  it('takes software drawing and phones for weak machines', () => {
    expect(tierOf({ renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)' })).toBe('low')
    expect(tierOf({ renderer: 'llvmpipe (LLVM 15.0.7, 256 bits)' })).toBe('low')
    expect(tierOf({ renderer: 'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)' })).toBe('low')
    expect(tierOf({ renderer: 'Mali-G78' })).toBe('low')
  })

  it('takes a name it does not know, or none, for a middling machine', () => {
    expect(tierOf({})).toBe('medium')
    expect(tierOf({ renderer: 'Some Future Chip' })).toBe('medium')
  })

  it('never takes a machine short of processor, memory or picture size for more than it is', () => {
    const renderer = 'NVIDIA GeForce GTX 1060'
    expect(tierOf({ renderer, cores: 4 })).toBe('medium')
    expect(tierOf({ renderer, memory: 4 })).toBe('medium')
    expect(tierOf({ renderer, cores: 2 })).toBe('low')
    expect(tierOf({ renderer, maxTextureSize: 2048 })).toBe('low')
    expect(tierOf({ renderer: 'llvmpipe', cores: 64, memory: 8 })).toBe('low')
  })
})

describe('askedQuality', () => {
  it('reads the first ask that names a kind of machine', () => {
    expect(askedQuality(null, 'LOW', 'high')).toEqual({ tier: 'low', isPlain: false })
    expect(askedQuality(undefined, '', ' medium ')).toEqual({ tier: 'medium', isPlain: false })
    expect(askedQuality('plain')).toEqual({ tier: 'low', isPlain: true })
  })

  it('reads nothing in anything else', () => {
    expect(askedQuality(null, undefined, '', 'ultra')).toBeUndefined()
  })
})

describe('the steps', () => {
  it('each ask no more of the machine than the one before', () => {
    for (let nth = 1; nth < LEVELS.length; nth++) {
      const [finer, lighter] = [LEVELS[nth - 1], LEVELS[nth]]
      for (const key of ['pixels', 'sharpest', 'shadowPoints', 'smoothing', 'taps', 'spills', 'snow'] as const) expect(lighter[key]).toBeLessThanOrEqual(finer[key])
      expect(lighter.shadowEvery).toBeGreaterThanOrEqual(finer.shadowEvery)
      expect(lighter.pixels).toBeLessThan(finer.pixels)
    }
  })

  it('every kind of machine starts on one of them', () => {
    for (const start of Object.values(STARTS)) expect(LEVELS[start]).toBeDefined()
  })
})

describe('sharpnessFor', () => {
  it('leaves an ordinary desktop as sharp as its screen', () => {
    expect(sharpnessFor(LEVELS[0], 1920, 1080, 1)).toBe(1)
    expect(sharpnessFor(LEVELS[0], 1920, 1080, 1.5)).toBe(1.5)
    expect(sharpnessFor(LEVELS[0], 1280, 720, 2)).toBe(2)
  })

  it('holds a very large picture to the most points of the step', () => {
    const ratio = sharpnessFor(LEVELS[0], 3840, 2160, 2)
    expect(ratio).toBeLessThan(1)
    expect(ratio * ratio * 3840 * 2160).toBeCloseTo(LEVELS[0].pixels, -3)
    const retina = sharpnessFor(LEVELS[0], 1920, 1080, 2)
    expect(retina).toBeLessThan(2)
    expect(retina).toBeGreaterThan(1.5)
  })

  it('draws a weak machine at one point per pixel at most, and never coarser than half', () => {
    expect(sharpnessFor(LEVELS[STARTS.low], 1000, 700, 2)).toBe(1)
    expect(sharpnessFor(LEVELS[LEVELS.length - 1], 3840, 2160, 2)).toBe(0.5)
    expect(sharpnessFor(LEVELS[STARTS.low], 1920, 1080, 1)).toBeCloseTo(0.728, 2)
  })
})

describe('Governor', () => {
  const feed = (governor: Governor, frameMs: number, now: number, frames = 120) => {
    let changed = false
    for (let nth = 0; nth < frames; nth++) changed = governor.judge(frameMs, now) || changed
    return changed
  }

  it('stays where it is while the screen draws well', () => {
    const governor = new Governor(STARTS.medium)
    expect(feed(governor, 16.7, 0, 1200)).toBe(false)
    expect(governor.level).toBe(STARTS.medium)
  })

  it('leaves a screen held to 30 pictures a second alone', () => {
    const governor = new Governor(0)
    expect(feed(governor, 33.4, 0, 600)).toBe(false)
  })

  it('takes a step down after a few seconds of slow pictures, one at a time, down to the last', () => {
    const governor = new Governor(0)
    // Four seconds of them: 80 pictures at 20 a second.
    expect(feed(governor, 50, 0, 79)).toBe(false)
    expect(feed(governor, 50, 0, 1)).toBe(true)
    expect(governor.level).toBe(1)
    feed(governor, 50, 0, 120 * 10)
    expect(governor.level).toBe(LEVELS.length - 1)
  })

  it('judges quick pictures by the 120, two seconds of them', () => {
    const governor = new Governor(0)
    feed(governor, 50, 0, 80)
    expect(feed(governor, 10, 60_000, 119)).toBe(false)
    expect(feed(governor, 10, 60_000, 1)).toBe(true)
  })

  it('steps down a machine that draws a few pictures a second, as soon as the others', () => {
    const governor = new Governor(0)
    // 150 ms a picture: four seconds are 27 of them.
    expect(feed(governor, 150, 0, 26)).toBe(false)
    expect(feed(governor, 150, 0, 1)).toBe(true)
    expect(governor.level).toBe(1)
  })

  it('takes a page held back by the browser, or back from a hidden tab, for a pause: no step', () => {
    const governor = new Governor(0)
    expect(feed(governor, PAUSE_MS, 0, 600)).toBe(false)
    expect(feed(governor, 1000, 0, 600)).toBe(false)
    expect(governor.level).toBe(0)
  })

  it('forgets what it counted when told to: pictures drawn on the step just left do not add to those of the next', () => {
    const governor = new Governor(0)
    feed(governor, 50, 0, 79)
    governor.forget()
    expect(feed(governor, 50, 0, 79)).toBe(false)
    expect(governor.level).toBe(0)
  })

  it('is not moved by a few long pictures among quick ones', () => {
    const governor = new Governor(0)
    for (let nth = 0; nth < 600; nth++) governor.judge(nth % 4 ? 16 : 90, 0)
    expect(governor.level).toBe(0)
  })

  it('goes back up when there is room, but never finer than the machine started on', () => {
    const governor = new Governor(2)
    feed(governor, 50, 0)
    expect(governor.level).toBe(3)
    // Too soon: the step just left is not tried again yet.
    expect(feed(governor, 10, 10_000)).toBe(false)
    expect(feed(governor, 10, 31_000)).toBe(true)
    expect(governor.level).toBe(2)
    expect(feed(governor, 10, 1_000_000, 600)).toBe(false)
    expect(governor.level).toBe(2)
  })

  it('waits twice as long each time a step fails again', () => {
    const governor = new Governor(0)
    feed(governor, 50, 0)
    feed(governor, 10, 31_000)
    expect(governor.level).toBe(0)
    feed(governor, 50, 40_000)
    expect(governor.level).toBe(1)
    expect(feed(governor, 10, 40_000 + 31_000)).toBe(false)
    expect(feed(governor, 10, 40_000 + 61_000)).toBe(true)
  })

  it('stays on a step asked for by hand', () => {
    const governor = new Governor(STARTS.low, true)
    expect(feed(governor, 80, 0, 600)).toBe(false)
    expect(governor.level).toBe(STARTS.low)
  })
})
