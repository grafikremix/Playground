import { unlock, getContext, getMaster, silent, canPlay, soundOn } from '../../lib/audio.js'
import { withBase } from '../../chrome.js'
import { songToBuffer } from '../../lib/zzfxm.js'
import { render } from 'plinkfx/core'
import {
  birdChirp,
  frogCroak,
  splash,
  carHorn,
  dogBark,
  plantSeed,
  scan,
  radarPing,
  pickupSoft,
  land,
  sparkle,
  enchant,
  forceField,
  toggleOn,
  chirp,
  waterDrop,
} from 'plinkfx/sounds'

const BEDS = {
  forest: 'experiments/sound-browser/open-lofi/asian-lofi/moon-through-bamboo.mp3',
  city: 'experiments/sound-browser/open-lofi/jazzhop/rain-on-the-boulevard.mp3',
  space: 'experiments/sound-browser/open-lofi/ambient-lofi/orbiting-in-silence.mp3',
}

const PADS = {
  forest: [[[0.32, 0, 220, 0.4, 0.6, 1.4, 0, 1, , , , , , , , , 0.2]], [[[0, 0, 13, 0, 0, 0, 17, 0, 0, 0, 20, 0, 0, 0, 17, 0]]], [0, 0], 56],
  city: [[[0.28, 0, 196, 0.3, 0.5, 1.2, 1, 1, , , , , , , , , 0.16]], [[[0, 0, 13, 0, 0, 0, 16, 0, 0, 0, 20, 0, 0, 0, 16, 0]]], [0, 0], 60],
  space: [[[0.36, 0, 110, 0.8, 0.8, 2.2, 0, 1, , , , , , , , , 0.3]], [[[0, 0, 13, 0, 0, 0, 0, 0, 0, 0, 18, 0, 0, 0, 0, 0]]], [0, 0], 44],
}

const SFX = {
  pick: pickupSoft,
  drop: land,
  bloom: plantSeed,
  pond: splash,
  ripple: waterDrop,
  flock: birdChirp,
  lights: toggleOn,
  picnic: sparkle,
  scatter: carHorn,
  reroute: carHorn,
  sprout: enchant,
  glow: sparkle,
  scan,
  beacon: forceField,
  bird: birdChirp,
  frog: frogCroak,
  dog: dogBark,
  horn: carHorn,
  ping: radarPing,
  chirp,
}

export function createSound() {
  let bus = null
  let limiter = null
  let analyser = null
  let nodes = []
  let timers = []
  let theme = null
  let tone = null
  let toneMod = null
  let focus = 0
  const beds = new Map()
  const cache = new Map()
  const buf = new Uint8Array(512)
  const beds2 = {}

  function graph() {
    if (silent()) return null
    try {
      unlock()
    } catch {
      /* */
    }
    const ac = getContext()
    const master = getMaster()
    if (!ac || !master) return null
    if (!bus || bus.context !== ac) {
      bus = ac.createGain()
      bus.gain.value = 0.85
      limiter = ac.createDynamicsCompressor()
      limiter.threshold.value = -24
      limiter.knee.value = 10
      limiter.ratio.value = 8
      limiter.attack.value = 0.01
      limiter.release.value = 0.25
      analyser = ac.createAnalyser()
      analyser.fftSize = 512
      bus.connect(limiter)
      limiter.connect(analyser)
      analyser.connect(master)
    }
    return ac
  }

  function noiseBuffer(ac, color) {
    const key = `n-${color}-${ac.sampleRate}`
    if (cache.has(key)) return cache.get(key)
    const len = ac.sampleRate * 3
    const b = ac.createBuffer(1, len, ac.sampleRate)
    const d = b.getChannelData(0)
    let last = 0
    let b0 = 0
    let b1 = 0
    let b2 = 0
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1
      if (color === 'brown') {
        last = (last + 0.02 * w) / 1.02
        d[i] = last * 3.2
      } else {
        b0 = 0.99765 * b0 + w * 0.099046
        b1 = 0.963 * b1 + w * 0.2965164
        b2 = 0.57 * b2 + w * 1.0526913
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16
      }
    }
    cache.set(key, b)
    return b
  }

  function keep(...list) {
    nodes.push(...list)
  }

  // Filtered noise with a slow swell — wind, water, traffic.
  function bed(ac, { color = 'pink', type = 'bandpass', freq = 600, q = 0.7, gain = 0.05, lfo = 0.06, depth = 0.5 }) {
    const src = ac.createBufferSource()
    src.buffer = noiseBuffer(ac, color)
    src.loop = true
    const f = ac.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    f.Q.value = q
    const g = ac.createGain()
    g.gain.value = gain
    const mod = ac.createOscillator()
    mod.frequency.value = lfo
    const modG = ac.createGain()
    modG.gain.value = gain * depth
    mod.connect(modG)
    modG.connect(g.gain)
    src.connect(f)
    f.connect(g)
    g.connect(bus)
    src.start()
    mod.start()
    keep(src, mod, f, g, modG)
    return g
  }

  function drone(ac, freqs, gain, cutoff) {
    const g = ac.createGain()
    g.gain.value = gain
    const f = ac.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = cutoff
    const lfo = ac.createOscillator()
    lfo.frequency.value = 0.05
    const lg = ac.createGain()
    lg.gain.value = cutoff * 0.4
    lfo.connect(lg)
    lg.connect(f.frequency)
    f.connect(g)
    g.connect(bus)
    lfo.start()
    keep(g, f, lfo, lg)
    for (const fr of freqs) {
      const o = ac.createOscillator()
      o.type = 'sine'
      o.frequency.value = fr
      o.detune.value = (Math.random() - 0.5) * 8
      o.connect(f)
      o.start()
      keep(o)
    }
    return g
  }

  function loopBuffer(ac, b, gain) {
    const src = ac.createBufferSource()
    src.buffer = b
    src.loop = true
    const g = ac.createGain()
    g.gain.value = 0
    g.gain.setTargetAtTime(gain, ac.currentTime, 1.2)
    src.connect(g)
    g.connect(bus)
    src.start()
    keep(src, g)
    return g
  }

  async function loadBed(ac, name) {
    const url = withBase(BEDS[name])
    if (beds.has(url)) return beds.get(url)
    const res = await fetch(url)
    const b = await ac.decodeAudioData(await res.arrayBuffer())
    beds.set(url, b)
    return b
  }

  function every(min, max, fn) {
    let alive = true
    const tick = () => {
      if (!alive) return
      fn()
      timers.push(setTimeout(tick, (min + Math.random() * (max - min)) * 1000))
    }
    timers.push(setTimeout(tick, (min + Math.random() * (max - min)) * 500))
    return () => {
      alive = false
    }
  }

  function playSample(name, { gain = 0.18, rate = 1, cutoff = 2600, pan = 0 } = {}) {
    if (!canPlay()) return
    const ac = graph()
    if (!ac || !bus) return
    const sound = SFX[name]
    if (!sound) return
    try {
      const key = `s-${name}`
      let b = cache.get(key)
      if (!b) {
        const samples = render(sound, { seed: 7, sampleRate: ac.sampleRate || 44100 })
        b = ac.createBuffer(1, samples.length, ac.sampleRate || 44100)
        b.getChannelData(0).set(samples)
        cache.set(key, b)
      }
      const src = ac.createBufferSource()
      src.buffer = b
      src.playbackRate.value = rate
      const f = ac.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = cutoff
      const g = ac.createGain()
      g.gain.value = gain
      let out = g
      if (ac.createStereoPanner) {
        const p = ac.createStereoPanner()
        p.pan.value = pan
        g.connect(p)
        out = p
      }
      src.connect(f)
      f.connect(g)
      out.connect(bus)
      src.start()
    } catch {
      /* one-shots are optional */
    }
  }

  async function startTone(ac, name) {
    if (typeof window !== 'undefined') window.TONE_SILENCE_LOGGING = true
    toneMod = toneMod || (await import('tone'))
    const Tone = toneMod
    if (Tone.getContext?.().rawContext !== ac) {
      try {
        Tone.setContext(ac)
      } catch {
        Tone.setContext(new Tone.Context({ context: ac }))
      }
    }
    if (theme !== name) return
    const out = new Tone.Gain(0.5)
    out.connect(bus)
    const delay = new Tone.FeedbackDelay(name === 'space' ? 0.6 : 0.35, name === 'space' ? 0.45 : 0.25)
    delay.connect(out)
    let voice
    if (name === 'space') {
      voice = new Tone.FMSynth({ harmonicity: 3.01, modulationIndex: 6, envelope: { attack: 0.02, decay: 1.4, sustain: 0, release: 2 }, modulation: { type: 'sine' } })
      voice.volume.value = -20
    } else if (name === 'forest') {
      voice = new Tone.Synth({ oscillator: { type: 'sine' }, envelope: { attack: 0.08, decay: 0.3, sustain: 0.2, release: 0.6 } })
      voice.volume.value = -24
    } else {
      voice = new Tone.MetalSynth({ envelope: { attack: 0.001, decay: 1.2, release: 0.4 }, harmonicity: 5.1, modulationIndex: 16, resonance: 900, octaves: 1.2 })
      voice.frequency.value = 180
      voice.volume.value = -34
    }
    voice.connect(delay)
    const notes = name === 'space' ? ['E5', 'B5', 'F#6', 'G#5', 'C#6'] : ['C4', 'A3']
    const stop = every(name === 'city' ? 9 : 4, name === 'city' ? 18 : 9, () => {
      if (!canPlay()) return
      try {
        if (name === 'forest') {
          voice.triggerAttackRelease('A4', 0.18)
          setTimeout(() => voice.triggerAttackRelease('F4', 0.3), 260)
        } else if (name === 'city') voice.triggerAttackRelease('C3', 0.6)
        else voice.triggerAttackRelease(notes[(Math.random() * notes.length) | 0], 0.6)
      } catch {
        /* */
      }
    })
    tone = {
      stop() {
        stop()
        try {
          voice.dispose()
          delay.dispose()
          out.dispose()
        } catch {
          /* */
        }
      },
    }
  }

  function stop() {
    theme = null
    for (const t of timers) clearTimeout(t)
    timers = []
    for (const n of nodes) {
      try {
        n.stop?.()
      } catch {
        /* */
      }
      try {
        n.disconnect?.()
      } catch {
        /* */
      }
    }
    nodes = []
    tone?.stop()
    tone = null
  }

  function start(name) {
    if (silent()) return
    const ac = graph()
    if (!ac || !bus) return
    try {
      if (ac.state === 'suspended') Promise.resolve(ac.resume()).catch(() => {})
    } catch {
      /* */
    }
    stop()
    theme = name
    if (name === 'forest') {
      beds2.wind = bed(ac, { color: 'pink', type: 'bandpass', freq: 520, q: 0.5, gain: 0.07, lfo: 0.07, depth: 0.7 })
      beds2.water = bed(ac, { color: 'brown', type: 'lowpass', freq: 900, q: 0.4, gain: 0.08, lfo: 0.2, depth: 0.2 })
      bed(ac, { color: 'pink', type: 'highpass', freq: 3800, q: 0.3, gain: 0.012, lfo: 0.13, depth: 0.6 })
      every(1.6, 5, () => playSample('bird', { gain: 0.05 + focus * 0.06, rate: 0.85 + Math.random() * 0.5, cutoff: 5200, pan: Math.random() * 1.6 - 0.8 }))
      every(6, 14, () => playSample('frog', { gain: 0.04 + focus * 0.04, rate: 0.8 + Math.random() * 0.3, cutoff: 1400, pan: Math.random() - 0.5 }))
    } else if (name === 'city') {
      bed(ac, { color: 'brown', type: 'lowpass', freq: 240, q: 0.5, gain: 0.12, lfo: 0.04, depth: 0.25 })
      beds2.traffic = bed(ac, { color: 'pink', type: 'bandpass', freq: 380, q: 0.6, gain: 0.04, lfo: 0.09, depth: 0.8 })
      drone(ac, [55, 110.4], 0.012, 260)
      every(7, 16, () => playSample('horn', { gain: 0.025 + focus * 0.02, rate: 0.8 + Math.random() * 0.25, cutoff: 1300, pan: Math.random() * 1.4 - 0.7 }))
      every(10, 22, () => playSample('dog', { gain: 0.02 + focus * 0.03, rate: 0.9 + Math.random() * 0.2, cutoff: 1800, pan: Math.random() - 0.5 }))
      every(4, 9, () => playSample('chirp', { gain: 0.02 + focus * 0.03, rate: 1.2, cutoff: 4000, pan: Math.random() - 0.5 }))
    } else {
      drone(ac, [41.2, 61.7, 82.4], 0.05, 320)
      beds2.hiss = bed(ac, { color: 'pink', type: 'bandpass', freq: 1400, q: 1.2, gain: 0.015, lfo: 0.03, depth: 0.9 })
      bed(ac, { color: 'brown', type: 'lowpass', freq: 160, q: 0.5, gain: 0.07, lfo: 0.02, depth: 0.4 })
      every(5, 12, () => playSample('ping', { gain: 0.02 + focus * 0.03, rate: 0.6 + Math.random() * 0.3, cutoff: 2400, pan: Math.random() * 1.4 - 0.7 }))
    }
    try {
      loopBuffer(ac, songToBuffer(ac, PADS[name] || PADS.forest), name === 'space' ? 0.05 : 0.03)
    } catch {
      /* pad is optional */
    }
    loadBed(ac, name)
      .then((b) => {
        if (theme === name) loopBuffer(ac, b, name === 'city' ? 0.06 : 0.045)
      })
      .catch(() => {})
    startTone(ac, name).catch(() => {
      tone = null
    })
  }

  function setFocus(zoom) {
    focus = Math.max(0, Math.min(1, (zoom - 1) / 3))
    const ac = getContext()
    if (!ac) return
    const t = ac.currentTime
    try {
      beds2.water?.gain.setTargetAtTime(0.06 + focus * 0.06, t, 0.4)
      beds2.traffic?.gain.setTargetAtTime(0.04 + focus * 0.03, t, 0.4)
    } catch {
      /* */
    }
  }

  function rms() {
    if (!soundOn() || silent() || !analyser) return 0
    try {
      analyser.getByteTimeDomainData(buf)
    } catch {
      return 0
    }
    let s = 0
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128
      s += v * v
    }
    return Math.sqrt(s / buf.length)
  }

  function sfx(name, opts) {
    playSample(name, { gain: 0.16, cutoff: 3000, ...opts })
  }

  return {
    start,
    stop,
    sfx,
    rms,
    setFocus,
    state: () => ({ ctx: getContext()?.state || 'none', theme, nodes: nodes.length, tone: !!tone }),
  }
}
