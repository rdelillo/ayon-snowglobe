/**
 * The sounds of the village, made by the browser itself: no audio file to ship or license.
 * Silent until the player turns the sound on.
 */

type Sound = 'arrival' | 'delivery' | 'sentBack' | 'forge' | 'click' | 'status'

/** One note: its pitch slides from `from` to `to` hertz while it fades out over `seconds`. */
interface Note {
  wave: OscillatorType
  from: number
  to: number
  seconds: number
  /** Seconds to wait before the note starts. */
  after?: number
}

const NOTES: Record<Sound, Note[]> = {
  // A version knocks on the church door.
  arrival: [{ wave: 'triangle', from: 190, to: 90, seconds: 0.12 }],
  // The canoe leaves: a horn.
  delivery: [{ wave: 'sawtooth', from: 110, to: 104, seconds: 0.7 }],
  // Two falling notes: back to the workshop.
  sentBack: [
    { wave: 'sine', from: 392, to: 392, seconds: 0.14 },
    { wave: 'sine', from: 294, to: 294, seconds: 0.22, after: 0.14 },
  ],
  // A version's status changes: two soft notes, rising.
  status: [
    { wave: 'sine', from: 523, to: 523, seconds: 0.12 },
    { wave: 'sine', from: 784, to: 784, seconds: 0.2, after: 0.1 },
  ],
  // A button of the game pressed: a short knock on wood.
  click: [{ wave: 'triangle', from: 700, to: 420, seconds: 0.04 }],
  // A hammer on an anvil in the forges of the assets: two bright clinks.
  forge: [
    { wave: 'square', from: 1320, to: 1250, seconds: 0.06 },
    { wave: 'square', from: 1320, to: 1250, seconds: 0.08, after: 0.18 },
  ],
}

const VOLUME = 0.15
const RIVER_VOLUME = 0.03
/** The ambience of a land, at its loudest: when the camera looks right at it. */
const AMBIENCE_VOLUME = 0.05

/** The ambience of each land: the fire of the forges, the murmur of a market, the hum of a studio's lamps. */
export type Ambience = 'fire' | 'murmur' | 'hum'
const ambiences = new Map<Ambience, GainNode>()
/** The same sound is not played twice within this delay: a burst of versions is one knock, not a drum roll. */
const REPEAT_MS = 80

let audio: AudioContext | undefined
const lastPlayed = new Map<Sound, number>()

/** Turn the sound on or off. Browsers only allow sound after a click, which this call must come from. */
export function setSound(on: boolean) {
  if (on && !audio) {
    audio = new AudioContext()
    startRiver(audio)
    startAmbiences(audio)
  }
  void (on ? audio?.resume() : audio?.suspend())
}

export function play(sound: Sound) {
  const now = Date.now()
  if (audio?.state !== 'running' || now - (lastPlayed.get(sound) ?? 0) < REPEAT_MS) return
  lastPlayed.set(sound, now)

  for (const { wave, from, to, seconds, after = 0 } of NOTES[sound]) {
    const start = audio.currentTime + after
    const oscillator = new OscillatorNode(audio, { type: wave, frequency: from })
    const gain = new GainNode(audio, { gain: VOLUME })
    oscillator.frequency.linearRampToValueAtTime(to, start + seconds)
    gain.gain.setValueAtTime(VOLUME, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds)
    oscillator.connect(gain).connect(audio.destination)
    oscillator.start(start)
    oscillator.stop(start + seconds)
  }
}

/** Two seconds of noise, looping: the stuff of the river, the fire and the murmur. */
function noiseOf(context: AudioContext): AudioBufferSourceNode {
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
  buffer.getChannelData(0).forEach((_, index, samples) => (samples[index] = Math.random() * 2 - 1))
  const noise = new AudioBufferSourceNode(context, { buffer, loop: true })
  noise.start()
  return noise
}

/** The river in the background: muffled noise. */
function startRiver(context: AudioContext) {
  const muffle = new BiquadFilterNode(context, { type: 'lowpass', frequency: 500 })
  noiseOf(context).connect(muffle).connect(new GainNode(context, { gain: RIVER_VOLUME })).connect(context.destination)
}

/** The ambiences of the lands, silent until `setAmbience` raises them. */
function startAmbiences(context: AudioContext) {
  const bed = (name: Ambience) => {
    const gain = new GainNode(context, { gain: 0 })
    gain.connect(context.destination)
    ambiences.set(name, gain)
    return gain
  }
  // The fire: a low roar.
  noiseOf(context).connect(new BiquadFilterNode(context, { type: 'lowpass', frequency: 250 })).connect(bed('fire'))
  // The murmur: voices, noise in their pitch, swelling and falling.
  const swell = new GainNode(context, { gain: 0.7 })
  const breath = new OscillatorNode(context, { frequency: 0.4 })
  breath.connect(new GainNode(context, { gain: 0.3 })).connect(swell.gain)
  breath.start()
  noiseOf(context).connect(new BiquadFilterNode(context, { type: 'bandpass', frequency: 700, Q: 1.2 })).connect(swell).connect(bed('murmur'))
  // The hum of the lamps: two quiet low notes.
  for (const frequency of [110, 165]) {
    const note = new OscillatorNode(context, { frequency })
    note.connect(new GainNode(context, { gain: 0.25 })).connect(bed('hum'))
    note.start()
  }
}

/** Set how loud each ambience is, from 0 to 1: the others fall silent. Gently, over a second or so. */
export function setAmbience(levels: Partial<Record<Ambience, number>>) {
  if (!audio) return
  for (const [name, gain] of ambiences) gain.gain.setTargetAtTime((levels[name] ?? 0) * AMBIENCE_VOLUME, audio.currentTime, 0.4)
}
