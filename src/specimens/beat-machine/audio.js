import { unlock, getContext, getMaster, canPlay, soundOn, silent } from '../../lib/audio.js'
import { zzfxG, zzfxR } from '../../lib/zzfxm.js'
import { withBase } from '../../chrome.js'
import { render } from 'plinkfx/core'
import { byId } from './instruments.js'

let toneMod = null
let tonePromise = null
let toneBound = false

function loadTone() {
  if (toneMod) return Promise.resolve(toneMod)
  if (!tonePromise) {
    tonePromise = import('tone')
      .then((m) => {
        toneMod = m
        return m
      })
      .catch((err) => {
        tonePromise = null
        throw err
      })
  }
  return tonePromise
}

function bindTone(ctx) {
  if (!toneMod || !ctx || toneBound) return
  try {
    if (typeof toneMod.setContext === 'function') toneMod.setContext(ctx)
    else if (toneMod.Context) {
      const wrapped = new toneMod.Context({ context: ctx })
      toneMod.setContext?.(wrapped)
    }
  } catch {
    /* already bound */
  }
  try {
    toneMod.start?.()
  } catch {
    /* */
  }
  toneBound = true
}

function zzfxBuffer(ctx, params, gain = 1) {
  const samples = zzfxG(...params)
  const buf = ctx.createBuffer(1, samples.length, zzfxR)
  const ch = buf.getChannelData(0)
  for (let i = 0; i < samples.length; i++) ch[i] = samples[i] * gain
  return buf
}

function plinkBuffer(ctx, sound, gain = 1) {
  const samples = render(sound, { seed: 1, sampleRate: ctx.sampleRate || 44100 })
  const buf = ctx.createBuffer(1, samples.length, ctx.sampleRate || 44100)
  const ch = buf.getChannelData(0)
  for (let i = 0; i < samples.length; i++) ch[i] = samples[i] * gain
  return buf
}

export function createBeatAudio() {
  const cache = new Map()
  const fileCache = new Map()
  let bus = null
  let analyser = null
  let voices = null
  let sequence = null
  let transport = null
  let playing = false
  let loopOn = true
  let bars = 4
  let bpm = 95
  let lanes = []
  let hitImpulse = 0
  let lastStep = -1
  let peak = 0
  let disposed = false
  const onStepListeners = new Set()
  const onEndListeners = new Set()

  function ensureGraph() {
    const ctx = getContext()
    const master = getMaster()
    if (!ctx || !master) return null
    if (!bus) {
      bus = ctx.createGain()
      bus.gain.value = 0.85
      analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      analyser.smoothingTimeConstant = 0.7
      bus.connect(analyser)
      analyser.connect(master)
    }
    return { ctx, master, bus, analyser }
  }

  async function ensureTone() {
    unlock()
    const g = ensureGraph()
    if (!g) return null
    await loadTone()
    bindTone(g.ctx)
    transport = toneMod.getTransport()
    return g
  }

  function buildVoices(Tone, dest) {
    const out = {}
    const g = (v = 0.5) => {
      const node = new Tone.Gain(v)
      node.connect(dest)
      return node
    }

    out.kick808 = (() => {
      const destG = g(0.9)
      const memb = new Tone.MembraneSynth({
        pitchDecay: 0.05,
        octaves: 5,
        oscillator: { type: 'sine' },
        envelope: { attack: 0.001, decay: 0.35, sustain: 0.01, release: 0.2 },
      }).connect(destG)
      return (time) => memb.triggerAttackRelease('C1', '8n', time, 0.95)
    })()

    out.kickHouse = (() => {
      const destG = g(0.88)
      const memb = new Tone.MembraneSynth({
        pitchDecay: 0.02,
        octaves: 4,
        oscillator: { type: 'sine' },
        envelope: { attack: 0.001, decay: 0.28, sustain: 0, release: 0.12 },
      }).connect(destG)
      return (time) => memb.triggerAttackRelease('C1', '8n', time, 1)
    })()

    out.snareCrisp = (() => {
      const destG = g(0.65)
      const noise = new Tone.NoiseSynth({
        noise: { type: 'white' },
        envelope: { attack: 0.001, decay: 0.14, sustain: 0, release: 0.05 },
      }).connect(destG)
      const tone = new Tone.Synth({
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.001, decay: 0.08, sustain: 0, release: 0.04 },
      }).connect(destG)
      return (time) => {
        noise.triggerAttackRelease('16n', time, 0.7)
        tone.triggerAttackRelease('G3', '32n', time, 0.35)
      }
    })()

    out.clap = (() => {
      const destG = g(0.6)
      const n = new Tone.NoiseSynth({
        noise: { type: 'white' },
        envelope: { attack: 0.001, decay: 0.12, sustain: 0, release: 0.06 },
      }).connect(new Tone.Filter(1800, 'bandpass').connect(destG))
      return (time) => {
        n.triggerAttackRelease('16n', time, 0.8)
        n.triggerAttackRelease('32n', time + 0.02, 0.5)
      }
    })()

    out.rim = (() => {
      const destG = g(0.5)
      const s = new Tone.MetalSynth({
        frequency: 420,
        envelope: { attack: 0.001, decay: 0.06, release: 0.02 },
        harmonicity: 4.2,
        modulationIndex: 18,
        resonance: 2800,
        octaves: 0.8,
      }).connect(destG)
      s.volume.value = -12
      return (time) => s.triggerAttackRelease('32n', time, 0.4)
    })()

    out.hatClosed = (() => {
      const destG = g(0.4)
      const m = new Tone.MetalSynth({
        frequency: 280,
        envelope: { attack: 0.001, decay: 0.05, release: 0.01 },
        harmonicity: 5.1,
        modulationIndex: 22,
        resonance: 4200,
        octaves: 1.2,
      }).connect(destG)
      m.volume.value = -18
      return (time) => m.triggerAttackRelease('32n', time, 0.35)
    })()

    out.hatOpen = (() => {
      const destG = g(0.45)
      const m = new Tone.MetalSynth({
        frequency: 300,
        envelope: { attack: 0.001, decay: 0.28, release: 0.12 },
        harmonicity: 5.1,
        modulationIndex: 28,
        resonance: 3800,
        octaves: 1.4,
      }).connect(destG)
      m.volume.value = -16
      return (time) => m.triggerAttackRelease('8n', time, 0.4)
    })()

    out.shaker = (() => {
      const destG = g(0.35)
      const n = new Tone.NoiseSynth({
        noise: { type: 'white' },
        envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.02 },
      }).connect(new Tone.Filter(7000, 'highpass').connect(destG))
      return (time) => n.triggerAttackRelease('32n', time, 0.35)
    })()

    out.tom = (() => {
      const destG = g(0.7)
      const m = new Tone.MembraneSynth({
        pitchDecay: 0.08,
        octaves: 3,
        oscillator: { type: 'sine' },
        envelope: { attack: 0.001, decay: 0.25, sustain: 0, release: 0.1 },
      }).connect(destG)
      return (time) => m.triggerAttackRelease('G2', '8n', time, 0.7)
    })()

    out.crash = (() => {
      const destG = g(0.45)
      const m = new Tone.MetalSynth({
        frequency: 220,
        envelope: { attack: 0.001, decay: 1.1, release: 0.4 },
        harmonicity: 5.1,
        modulationIndex: 32,
        resonance: 2400,
        octaves: 1.6,
      }).connect(destG)
      m.volume.value = -14
      return (time) => m.triggerAttackRelease('2n', time, 0.45)
    })()

    const mono = (opts, note, dur, vel = 0.6) => {
      const destG = g(opts.gain ?? 0.5)
      const s = new Tone.Synth(opts.synth).connect(destG)
      return (time) => s.triggerAttackRelease(note, dur, time, vel)
    }

    out.bassSub = mono(
      { gain: 0.85, synth: { oscillator: { type: 'sine' }, envelope: { attack: 0.01, decay: 0.2, sustain: 0.4, release: 0.2 } } },
      'C1',
      '8n',
      0.9,
    )
    out.bassWarm = (() => {
      const destG = g(0.7)
      const s = new Tone.MonoSynth({
        oscillator: { type: 'triangle' },
        filter: { Q: 1, type: 'lowpass', rolloff: -24 },
        envelope: { attack: 0.02, decay: 0.2, sustain: 0.5, release: 0.25 },
        filterEnvelope: { attack: 0.02, decay: 0.15, sustain: 0.3, release: 0.2, baseFrequency: 120, octaves: 2.2 },
      }).connect(destG)
      return (time) => s.triggerAttackRelease('C2', '8n', time, 0.7)
    })()
    out.bassAcid = (() => {
      const destG = g(0.6)
      const s = new Tone.MonoSynth({
        oscillator: { type: 'sawtooth' },
        filter: { Q: 8, type: 'lowpass', rolloff: -24 },
        envelope: { attack: 0.01, decay: 0.15, sustain: 0.2, release: 0.12 },
        filterEnvelope: { attack: 0.01, decay: 0.18, sustain: 0.1, release: 0.1, baseFrequency: 80, octaves: 4 },
      }).connect(destG)
      return (time) => s.triggerAttackRelease('C2', '16n', time, 0.65)
    })()
    out.bassFunk = (() => {
      const destG = g(0.55)
      const s = new Tone.Synth({
        oscillator: { type: 'square' },
        envelope: { attack: 0.001, decay: 0.12, sustain: 0.05, release: 0.08 },
      }).connect(new Tone.Filter(700, 'lowpass').connect(destG))
      return (time) => s.triggerAttackRelease('G2', '16n', time, 0.55)
    })()
    out.bassHouse = (() => {
      const destG = g(0.7)
      const s = new Tone.MonoSynth({
        oscillator: { type: 'triangle' },
        filter: { Q: 2, type: 'lowpass' },
        envelope: { attack: 0.01, decay: 0.22, sustain: 0.35, release: 0.2 },
        filterEnvelope: { attack: 0.01, decay: 0.2, sustain: 0.2, release: 0.15, baseFrequency: 90, octaves: 2.5 },
      }).connect(destG)
      return (time) => s.triggerAttackRelease('C2', '8n', time, 0.7)
    })()

    out.rhodes = (() => {
      const destG = g(0.5)
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'fmtriangle' },
        envelope: { attack: 0.01, decay: 0.3, sustain: 0.2, release: 0.4 },
      }).connect(new Tone.Chorus(2.5, 1.2, 0.3).connect(destG))
      return (time) => s.triggerAttackRelease(['C3', 'E3', 'G3'], '8n', time, 0.4)
    })()
    out.feltPiano = (() => {
      const destG = g(0.5)
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.02, decay: 0.4, sustain: 0.15, release: 0.5 },
      }).connect(new Tone.Filter(1800, 'lowpass').connect(destG))
      return (time) => s.triggerAttackRelease(['A2', 'C3', 'E3'], '4n', time, 0.35)
    })()
    out.pianoChord = (() => {
      const destG = g(0.48)
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sine' },
        envelope: { attack: 0.01, decay: 0.35, sustain: 0.2, release: 0.45 },
      }).connect(destG)
      return (time) => s.triggerAttackRelease(['D3', 'F3', 'A3', 'C4'], '4n', time, 0.35)
    })()
    out.organ = (() => {
      const destG = g(0.45)
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sine' },
        envelope: { attack: 0.02, decay: 0.1, sustain: 0.7, release: 0.2 },
      }).connect(destG)
      return (time) => s.triggerAttackRelease(['C3', 'G3', 'C4'], '8n', time, 0.35)
    })()
    out.clav = (() => {
      const destG = g(0.45)
      const s = new Tone.Synth({
        oscillator: { type: 'square' },
        envelope: { attack: 0.001, decay: 0.12, sustain: 0.05, release: 0.08 },
      }).connect(new Tone.Filter(1200, 'bandpass').connect(destG))
      return (time) => s.triggerAttackRelease('E3', '16n', time, 0.45)
    })()

    out.guitarClean = (() => {
      const destG = g(0.45)
      const s = new Tone.PluckSynth({ attackNoise: 0.5, dampening: 3200, resonance: 0.85 }).connect(destG)
      return (time) => s.triggerAttack('A3', time)
    })()
    out.guitarPluck = (() => {
      const destG = g(0.42)
      const s = new Tone.PluckSynth({ attackNoise: 1, dampening: 2400, resonance: 0.9 }).connect(new Tone.Filter(1600, 'lowpass').connect(destG))
      return (time) => s.triggerAttack('E3', time)
    })()
    out.guitarMute = (() => {
      const destG = g(0.42)
      const s = new Tone.Synth({
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.001, decay: 0.06, sustain: 0, release: 0.04 },
      }).connect(destG)
      return (time) => s.triggerAttackRelease('D3', '32n', time, 0.5)
    })()
    out.guitarAcoustic = (() => {
      const destG = g(0.45)
      const a = new Tone.PluckSynth({ dampening: 2800, resonance: 0.88 }).connect(destG)
      const b = new Tone.PluckSynth({ dampening: 3000, resonance: 0.86 }).connect(destG)
      const c = new Tone.PluckSynth({ dampening: 3200, resonance: 0.84 }).connect(destG)
      return (time) => {
        a.triggerAttack('E3', time)
        b.triggerAttack('A3', time + 0.01)
        c.triggerAttack('D4', time + 0.02)
      }
    })()

    out.leadAnalog = (() => {
      const destG = g(0.4)
      const s = new Tone.Synth({
        oscillator: { type: 'sawtooth' },
        envelope: { attack: 0.02, decay: 0.15, sustain: 0.4, release: 0.2 },
      }).connect(new Tone.Filter(1800, 'lowpass').connect(destG))
      return (time) => s.triggerAttackRelease('G4', '8n', time, 0.4)
    })()
    out.pluckSynth = (() => {
      const destG = g(0.4)
      const s = new Tone.PluckSynth({ dampening: 4000, resonance: 0.7 }).connect(destG)
      return (time) => s.triggerAttack('C5', time)
    })()
    out.acidArp = (() => {
      const destG = g(0.38)
      const s = new Tone.MonoSynth({
        oscillator: { type: 'sawtooth' },
        filter: { Q: 6, type: 'lowpass' },
        envelope: { attack: 0.005, decay: 0.1, sustain: 0.1, release: 0.08 },
        filterEnvelope: { attack: 0.005, decay: 0.12, sustain: 0.05, release: 0.08, baseFrequency: 200, octaves: 3.5 },
      }).connect(destG)
      const notes = ['C4', 'E4', 'G4', 'B4']
      let i = 0
      return (time) => {
        s.triggerAttackRelease(notes[i % notes.length], '16n', time, 0.45)
        i++
      }
    })()
    out.warmPad = (() => {
      const destG = g(0.35)
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sine' },
        envelope: { attack: 0.2, decay: 0.3, sustain: 0.6, release: 0.8 },
      }).connect(new Tone.Chorus(1.8, 2.5, 0.4).connect(destG))
      return (time) => s.triggerAttackRelease(['C3', 'E3', 'G3'], '2n', time, 0.3)
    })()
    out.fmBell = (() => {
      const destG = g(0.38)
      const s = new Tone.FMSynth({
        modulationIndex: 8,
        envelope: { attack: 0.001, decay: 0.4, sustain: 0.05, release: 0.4 },
        modulationEnvelope: { attack: 0.001, decay: 0.3, sustain: 0, release: 0.2 },
      }).connect(destG)
      return (time) => s.triggerAttackRelease('E5', '8n', time, 0.4)
    })()
    out.brassStab = (() => {
      const destG = g(0.45)
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sawtooth' },
        envelope: { attack: 0.01, decay: 0.15, sustain: 0.15, release: 0.12 },
      }).connect(new Tone.Filter(1400, 'lowpass').connect(destG))
      return (time) => s.triggerAttackRelease(['C4', 'E4', 'G4'], '8n', time, 0.4)
    })()

    out.sweep = (() => {
      const destG = g(0.35)
      const n = new Tone.NoiseSynth({
        noise: { type: 'pink' },
        envelope: { attack: 0.4, decay: 0.2, sustain: 0.3, release: 0.4 },
      })
      const f = new Tone.Filter(200, 'lowpass')
      n.connect(f)
      f.connect(destG)
      return (time) => {
        n.triggerAttackRelease('2n', time, 0.4)
        f.frequency.setValueAtTime(200, time)
        f.frequency.exponentialRampToValueAtTime(4000, time + 0.6)
      }
    })()

    return out
  }

  async function bufferFor(inst, ctx) {
    if (cache.has(inst.id)) return cache.get(inst.id)
    let buf = null
    if (inst.engine === 'zzfx') buf = zzfxBuffer(ctx, inst.zz, inst.gain ?? 1)
    else if (inst.engine === 'plink') buf = plinkBuffer(ctx, inst.sound, inst.gain ?? 1)
    else if (inst.engine === 'file') {
      const url = withBase(inst.src)
      if (!fileCache.has(url)) {
        const res = await fetch(url)
        const raw = await res.arrayBuffer()
        fileCache.set(url, await ctx.decodeAudioData(raw.slice(0)))
      }
      buf = fileCache.get(url)
    }
    if (buf) cache.set(inst.id, buf)
    return buf
  }

  function playBuffer(buf, time, gain = 0.5, duration = 0.35) {
    const g = ensureGraph()
    if (!g || !buf || !canPlay()) return
    const Tone = toneMod
    const when = typeof time === 'number' ? time : g.ctx.currentTime
    try {
      if (Tone?.ToneAudioBuffer) {
        const player = new Tone.Player(buf).connect(new Tone.Gain(gain).connect(bus))
        player.start(when, 0, duration)
        setTimeout(() => {
          try {
            player.dispose()
          } catch {
            /* */
          }
        }, (duration + 0.5) * 1000)
        return
      }
    } catch {
      /* fall through */
    }
    const src = g.ctx.createBufferSource()
    const gainNode = g.ctx.createGain()
    gainNode.gain.value = gain
    src.buffer = buf
    src.connect(gainNode)
    gainNode.connect(bus)
    try {
      src.start(when, 0, duration)
    } catch {
      /* */
    }
  }

  function ensureVoices() {
    if (voices || !toneMod || !bus) return
    const Tone = toneMod
    const dest = new Tone.Gain(1)
    dest.connect(bus)
    voices = buildVoices(Tone, dest)
  }

  function trigger(instId, time) {
    if (!canPlay() || silent() || !soundOn()) return
    const inst = byId(instId)
    const g = ensureGraph()
    if (!g) return
    hitImpulse = Math.min(1, hitImpulse + 0.55)
    if (inst.engine === 'tone') {
      if (!toneMod) return
      ensureVoices()
      const fn = voices?.[inst.patch]
      if (fn) fn(time)
      return
    }
    const buf = cache.get(inst.id)
    if (!buf) {
      bufferFor(inst, g.ctx).then((b) => {
        if (b) playBuffer(b, g.ctx.currentTime, inst.gain ?? 0.5, inst.engine === 'file' ? 0.45 : Math.min(1.2, b.duration))
      })
      return
    }
    const dur = inst.engine === 'file' ? 0.45 : Math.min(1.2, buf.duration)
    playBuffer(buf, time, inst.gain ?? 0.5, dur)
  }

  async function warm(ids) {
    const g = await ensureTone()
    if (!g) return
    ensureVoices()
    const list = ids?.length ? ids : lanes.map((l) => l.instrument)
    await Promise.all(
      [...new Set(list)].map(async (id) => {
        const inst = byId(id)
        if (inst.engine === 'tone') return
        await bufferFor(inst, g.ctx)
      }),
    )
  }

  function preview(instId) {
    unlock()
    ensureTone()
      .then(() => warm([instId]))
      .then(() => trigger(instId, toneMod?.now?.() ?? getContext()?.currentTime))
  }

  function clearSeq() {
    try {
      sequence?.dispose?.()
    } catch {
      /* */
    }
    sequence = null
  }

  let endEvent = null
  let onceTimer = 0

  function clearOnceTimer() {
    if (onceTimer) {
      clearTimeout(onceTimer)
      onceTimer = 0
    }
  }

  function finishOnce() {
    if (loopOn) return
    stop()
    for (const fn of onEndListeners) fn()
  }

  function armSequence() {
    if (!toneMod || !transport) return
    clearSeq()
    clearOnceTimer()
    const Tone = toneMod
    const total = Math.max(1, bars) * 4
    const steps = Array.from({ length: total }, (_, i) => i)
    sequence = new Tone.Sequence(
      (time, step) => {
        lastStep = step
        for (const lane of lanes) {
          if (lane.steps?.[step]) trigger(lane.instrument, time)
        }
        for (const fn of onStepListeners) fn(step, time)
      },
      steps,
      '4n',
    )
    sequence.loop = !!loopOn
    sequence.start(0)
    if (endEvent != null) {
      try {
        transport.clear(endEvent)
      } catch {
        /* */
      }
      endEvent = null
    }
    if (!loopOn) {
      endEvent = transport.scheduleOnce((time) => {
        try {
          Tone.Draw.schedule(finishOnce, time)
        } catch {
          finishOnce()
        }
      }, `${bars}m`)
      // Wall-clock net: headless WebKit often stalls Transport when audio can't start.
      const ms = Math.ceil(((bars * 4 * 60) / Math.max(1, bpm)) * 1000) + 120
      onceTimer = setTimeout(finishOnce, ms)
    }
  }

  function configureTransport() {
    if (!transport) return
    transport.cancel()
    transport.bpm.value = bpm
    transport.swing = 0
    transport.position = 0
    transport.loop = false
    transport.loopStart = 0
    transport.loopEnd = `${bars}m`
    endEvent = null
  }

  async function play() {
    if (disposed) return
    unlock()
    await ensureTone()
    if (!transport) return
    await warm()
    configureTransport()
    armSequence()
    lastStep = -1
    playing = true
    transport.start('+0.02')
  }

  function stop() {
    playing = false
    lastStep = -1
    clearOnceTimer()
    try {
      transport?.stop()
      transport?.cancel()
    } catch {
      /* */
    }
    clearSeq()
  }

  function pause() {
    if (!playing) return
    playing = false
    try {
      transport?.pause()
    } catch {
      /* */
    }
  }

  function resume() {
    if (playing || !transport) return
    playing = true
    try {
      transport.start()
    } catch {
      /* */
    }
  }

  function setLanes(next) {
    lanes = next
    warm(lanes.map((l) => l.instrument)).catch(() => {})
  }

  function setBars(n) {
    bars = n
    if (playing) {
      stop()
      play()
    }
  }

  function setBpm(n) {
    bpm = n
    if (transport) transport.bpm.value = n
  }

  function setLoop(on) {
    loopOn = !!on
    if (sequence) sequence.loop = loopOn
  }

  function progress() {
    if (!transport || !playing) return 0
    try {
      const [m, q, s] = transport.position.split(':').map(Number)
      const beats = (m || 0) * 4 + (q || 0) + (s || 0) / 4
      const total = bars * 4
      return ((beats % total) + total) % total / total
    } catch {
      return 0
    }
  }

  function stepIndex() {
    if (!playing) return -1
    return Math.min(bars * 4 - 1, Math.max(0, Math.floor(progress() * bars * 4)))
  }

  function rms() {
    if (!analyser || !canPlay() || !soundOn() || !playing) return 0
    const data = new Uint8Array(analyser.frequencyBinCount)
    analyser.getByteTimeDomainData(data)
    let sum = 0
    for (let i = 0; i < data.length; i++) {
      const v = (data[i] - 128) / 128
      sum += v * v
    }
    const r = Math.sqrt(sum / data.length)
    peak = Math.max(peak * 0.98, r)
    return r
  }

  function energy() {
    if (!playing || !soundOn() || !canPlay()) {
      hitImpulse *= 0.86
      return { rms: 0, peak: 0, hit: 0, bass: 0 }
    }
    const r = rms()
    hitImpulse *= 0.86
    return { rms: r, peak, hit: hitImpulse, bass: bassEnergy() }
  }

  function bassEnergy() {
    if (!analyser || !playing) return 0
    const data = new Uint8Array(analyser.frequencyBinCount)
    analyser.getByteFrequencyData(data)
    let sum = 0
    const n = Math.max(4, (data.length * 0.08) | 0)
    for (let i = 0; i < n; i++) sum += data[i]
    return sum / (n * 255)
  }

  function onStep(fn) {
    onStepListeners.add(fn)
    return () => onStepListeners.delete(fn)
  }

  function onEnd(fn) {
    onEndListeners.add(fn)
    return () => onEndListeners.delete(fn)
  }

  function dispose() {
    disposed = true
    stop()
    voices = null
    try {
      bus?.disconnect()
      analyser?.disconnect()
    } catch {
      /* */
    }
    bus = null
    analyser = null
    cache.clear()
  }

  return {
    play,
    stop,
    pause,
    resume,
    preview,
    trigger,
    warm,
    setLanes,
    setBars,
    setBpm,
    setLoop,
    progress,
    stepIndex,
    rms,
    energy,
    onStep,
    onEnd,
    dispose,
    get playing() {
      return playing
    },
    get loop() {
      return loopOn
    },
    get bars() {
      return bars
    },
    get bpm() {
      return bpm
    },
  }
}
