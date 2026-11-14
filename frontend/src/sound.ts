/**
 * The sounds of the village, made by the browser itself: no audio file to ship or license.
 * Silent until the player turns the sound on.
 */

type Sound = 'arrival' | 'delivery' | 'sentBack' | 'forge' | 'fanfare'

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
  // A present knocks on the church door.
  arrival: [{ wave: 'triangle', from: 190, to: 90, seconds: 0.12 }],
  // The canoe leaves: a horn.
  delivery: [{ wave: 'sawtooth', from: 110, to: 104, seconds: 0.7 }],
  // Two falling notes: back to the workshop.
  sentBack: [
    { wave: 'sine', from: 392, to: 392, seconds: 0.14 },
    { wave: 'sine', from: 294, to: 294, seconds: 0.22, after: 0.14 },
  ],
  // A hammer on an anvil in Makers' Hollow: two bright clinks.
  forge: [
    { wave: 'square', from: 1320, to: 1250, seconds: 0.06 },
    { wave: 'square', from: 1320, to: 1250, seconds: 0.08, after: 0.18 },
  ],
  // A monument rises: three rising notes.
  fanfare: [
    { wave: 'triangle', from: 523, to: 523, seconds: 0.18 },
    { wave: 'triangle', from: 659, to: 659, seconds: 0.18, after: 0.16 },
    { wave: 'triangle', from: 784, to: 784, seconds: 0.4, after: 0.32 },
  ],
}

const VOLUME = 0.15
const RIVER_VOLUME = 0.03
/** The same sound is not played twice within this delay: a burst of presents is one knock, not a drum roll. */
const REPEAT_MS = 80

let audio: AudioContext | undefined
const lastPlayed = new Map<Sound, number>()

/** Turn the sound on or off. Browsers only allow sound after a click, which this call must come from. */
export function setSound(on: boolean) {
  if (on && !audio) {
    audio = new AudioContext()
    startRiver(audio)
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

/** The river in the background: two seconds of muffled noise, looping. */
function startRiver(context: AudioContext) {
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
  buffer.getChannelData(0).forEach((_, index, samples) => (samples[index] = Math.random() * 2 - 1))

  const noise = new AudioBufferSourceNode(context, { buffer, loop: true })
  const muffle = new BiquadFilterNode(context, { type: 'lowpass', frequency: 500 })
  noise.connect(muffle).connect(new GainNode(context, { gain: RIVER_VOLUME })).connect(context.destination)
  noise.start()
}
