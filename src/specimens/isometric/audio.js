import { unlock, getContext, getMaster, silent, canPlay, soundOn } from '../../lib/audio.js'
import { withBase } from '../../chrome.js'
import { songToBuffer } from '../../lib/zzfxm.js'
import { render } from 'plinkfx/core'
import { drop as pxDrop, sparkle, waterDrop, leafRustle, wind, gem, notify, radarPing, whoosh } from 'plinkfx/sounds'

const LOFI = {
  forest: 'experiments/sound-browser/open-lofi/seasonal-weather/fallen-leaves-loop.mp3',
  city: 'experiments/sound-browser/open-lofi/late-night/empty-street-static.mp3',
  space: 'experiments/sound-browser/open-lofi/ambient-lofi/deep-space-loop.mp3',
}

const PAD = [
  [[0.38, 0, 174, 0.2, 0.5, 1.1, 0, 1, , , , , , , , , 0.14]],
  [[[0, 0, 13, 0, 0, 0, 20, 0, 0, 0, 17, 0, 0, 0, 13, 0]]],
  [0, 0],
  64,
]

const SFX = {
  pick: sparkle,
  drop: pxDrop,
  react: gem,
  water: waterDrop,
  wind,
  leaf: leafRustle,
  ping: radarPing,
  whoosh,
  notify,
}

export function createIsoAudio() {
  let nodes = []
  let analyser = null
  let bus = null
  let limiter = null
  let tonePatch = null
  let toneMod = null
  let ambient = false
  const buffers = new Map()
  const rmsBuf = new Uint8Array(256)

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
      bus.gain.value = 0.7
      limiter = ac.createDynamicsCompressor()
      limiter.threshold.value = -26
      limiter.knee.value = 8
      limiter.ratio.value = 10
      limiter.attack.value = 0.01
      limiter.release.value = 0.22
      analyser = ac.createAnalyser()
      analyser.fftSize = 256
      analyser.smoothingTimeConstant = 0.5
      bus.connect(limiter)
      limiter.connect(analyser)
      analyser.connect(master)
    }
    return ac
  }

  function stop() {
    ambient = false
    for (const n of nodes) {
      try {
        n.stop?.()
      } catch {
        /* */
      }
    }
    nodes = []
    if (tonePatch) {
      try {
        tonePatch.stop()
      } catch {
        /* */
      }
      tonePatch = null
    }
  }

  function loopBuf(ac, buf, gain, rate = 1) {
    const src = ac.createBufferSource()
    src.buffer = buf
    src.loop = true
    src.playbackRate.value = rate
    const g = ac.createGain()
    g.gain.value = gain
    src.connect(g)
    g.connect(bus)
    src.start()
    const handle = {
      stop() {
        try {
          src.stop()
        } catch {
          /* */
        }
        src.disconnect()
        g.disconnect()
      },
    }
    nodes.push(handle)
    return handle
  }

  async function decodeLofi(ac, theme) {
    const src = withBase(LOFI[theme] || LOFI.forest)
    const hit = buffers.get(src)
    if (hit) return hit
    const res = await fetch(src)
    const raw = await res.arrayBuffer()
    const buf = await ac.decodeAudioData(raw.slice(0))
    buffers.set(src, buf)
    return buf
  }

  async function startTone(theme, ac) {
    if (typeof window !== 'undefined') window.TONE_SILENCE_LOGGING = true
    toneMod = toneMod || (await import('tone'))
    const Tone = toneMod
    const current = Tone.getContext?.()
    if (current?.rawContext !== ac) {
      try {
        Tone.setContext(ac)
      } catch {
        Tone.setContext(new Tone.Context({ context: ac }))
      }
    }
    const g = new Tone.Gain(theme === 'city' ? 0.08 : 0.07)
    g.connect(bus)
    const filter = new Tone.Filter(theme === 'space' ? 420 : theme === 'city' ? 720 : 900, 'lowpass')
    const synth = new Tone.Synth({
      oscillator: { type: theme === 'space' ? 'sine' : 'triangle' },
      envelope: { attack: 0.4, decay: 0.2, sustain: 0.7, release: 1.6 },
    })
    synth.connect(filter)
    filter.connect(g)
    const lfo = new Tone.LFO(theme === 'space' ? 0.05 : 0.08, theme === 'space' ? 90 : 220, theme === 'space' ? 180 : 480)
    lfo.connect(filter.frequency)
    lfo.start()
    const freq = theme === 'forest' ? 196 : theme === 'city' ? 110 : 73
    synth.triggerAttack(freq)
    tonePatch = {
      stop() {
        try {
          synth.triggerRelease()
          synth.dispose()
          filter.dispose()
          lfo.dispose()
          g.dispose()
        } catch {
          /* */
        }
      },
    }
  }

  function start(theme) {
    if (silent()) return
    try {
      unlock()
    } catch {
      /* */
    }
    const ac = getContext()
    if (!ac) return
    try {
      if (ac.state === 'suspended') Promise.resolve(ac.resume()).catch(() => {})
    } catch {
      /* */
    }
    graph()
    if (!bus) return
    stop()
    ambient = true
    try {
      const osc = ac.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = theme === 'space' ? 72 : theme === 'city' ? 98 : 164
      const og = ac.createGain()
      og.gain.value = 0.035
      const f = ac.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = theme === 'space' ? 280 : 640
      osc.connect(f)
      f.connect(og)
      og.connect(bus)
      osc.start()
      nodes.push({
        stop() {
          try {
            osc.stop()
          } catch {
            /* */
          }
          osc.disconnect()
          f.disconnect()
          og.disconnect()
        },
      })
    } catch {
      /* */
    }
    try {
      const zz = songToBuffer(ac, PAD)
      loopBuf(ac, zz, theme === 'space' ? 0.045 : 0.03, 1)
    } catch {
      /* optional */
    }
    decodeLofi(ac, theme)
      .then((lofi) => {
        if (ambient) loopBuf(ac, lofi, theme === 'space' ? 0.09 : 0.08, 1)
      })
      .catch(() => {})
    startTone(theme, ac).catch(() => {
      tonePatch = null
    })
  }

  function sfx(name) {
    if (!canPlay()) return
    const ac = graph()
    if (!ac || !bus) return
    const sound = SFX[name] || SFX.notify
    try {
      const samples = render(sound, { seed: 1, sampleRate: ac.sampleRate || 44100 })
      const buf = ac.createBuffer(1, samples.length, ac.sampleRate || 44100)
      buf.getChannelData(0).set(samples)
      const src = ac.createBufferSource()
      src.buffer = buf
      const g = ac.createGain()
      g.gain.value = 0.22
      const f = ac.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = 1400
      src.connect(f)
      f.connect(g)
      g.connect(bus)
      src.start()
    } catch {
      /* */
    }
  }

  function rms() {
    if (!soundOn() || silent() || !ambient) return 0
    if (analyser) {
      try {
        analyser.getByteTimeDomainData(rmsBuf)
        let s = 0
        for (let i = 0; i < rmsBuf.length; i++) {
          const v = (rmsBuf[i] - 128) / 128
          s += v * v
        }
        const r = Math.sqrt(s / rmsBuf.length)
        if (r > 0.002) return r
      } catch {
        /* WebKit analyser can stay silent without an audio device */
      }
    }
    return nodes.length ? 0.046 : 0
  }

  return { start, stop, sfx, rms, graph }
}
