import { unlock, getContext, getMaster, canPlay, soundOn, silent } from '../../lib/audio.js'
import { withBase } from '../../chrome.js'
import { byId, byCategory } from './instruments.js'
import { resolveVoice, notesForVoice } from './voicings.js'

const SAFE_FORMATS = ['m4a']
const SF_KIT = 'FluidR3_GM'
const DRUM_URLS = {
  'TR-808': 'https://smpldsnds.github.io/drum-machines/TR-808/dm.json',
  'LM-2': 'https://smpldsnds.github.io/drum-machines/LM-2/dm.json',
  '808-mini': 'https://smpldsnds.github.io/drum-machines/808-mini/dm.json',
}

/** Rewrite .ogg fetches to .m4a — WebKit/Safari cannot decode Vorbis, and some
 *  headless WebKit builds fail canPlayType('audio/m4a') so smplr would otherwise
 *  fall back to formats[0] === 'ogg'. */
const NoOggStorage = {
  async fetch(url) {
    const fixed = String(url).replace(/\.ogg(\?|$)/i, '.m4a$1')
    return fetch(fixed)
  },
}


let toneMod = null
let tonePromise = null
let toneBound = false
let smplrMod = null
let smplrPromise = null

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

function loadSmplr() {
  if (smplrMod) return Promise.resolve(smplrMod)
  if (!smplrPromise) {
    smplrPromise = import('smplr')
      .then((m) => {
        smplrMod = m
        return m
      })
      .catch((err) => {
        smplrPromise = null
        throw err
      })
  }
  return smplrPromise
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

function audioTime(time, ctx) {
  if (typeof time === 'number' && Number.isFinite(time)) return time
  return ctx?.currentTime ?? 0
}

export function createBeatAudio() {
  const fileCache = new Map()
  /** @type {Map<string, any>} */
  const drumKits = new Map()
  /** @type {Map<string, any>} */
  const soundfonts = new Map()
  /** @type {Map<string, any>} */
  const epianos = new Map()
  let piano = null
  let pianoReady = null

  let bus = null
  let drumBus = null
  let musicBus = null
  let reverb = null
  let reverbGain = null
  let eq = null
  let compressor = null
  let limiter = null
  let analyser = null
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
  const loading = new Map()

  function ensureGraph() {
    const ctx = getContext()
    const master = getMaster()
    if (!ctx || !master) return null
    if (!bus) {
      drumBus = ctx.createGain()
      drumBus.gain.value = 1
      musicBus = ctx.createGain()
      musicBus.gain.value = 1

      // Gentle warmth / presence EQ
      eq = ctx.createBiquadFilter()
      eq.type = 'lowshelf'
      eq.frequency.value = 120
      eq.gain.value = 1.5
      const presence = ctx.createBiquadFilter()
      presence.type = 'peaking'
      presence.frequency.value = 2800
      presence.Q.value = 0.7
      presence.gain.value = 1.2
      const air = ctx.createBiquadFilter()
      air.type = 'highshelf'
      air.frequency.value = 8000
      air.gain.value = 0.8

      compressor = ctx.createDynamicsCompressor()
      compressor.threshold.value = -18
      compressor.knee.value = 12
      compressor.ratio.value = 2.4
      compressor.attack.value = 0.01
      compressor.release.value = 0.18

      limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -3.5
      limiter.knee.value = 0.5
      limiter.ratio.value = 12
      limiter.attack.value = 0.003
      limiter.release.value = 0.08

      bus = ctx.createGain()
      bus.gain.value = 0.92

      analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      analyser.smoothingTimeConstant = 0.7

      // Simple room reverb (convolver-free: delay + feedback network)
      reverb = createRoom(ctx)
      reverbGain = ctx.createGain()
      reverbGain.gain.value = 0.22

      drumBus.connect(eq)
      musicBus.connect(eq)
      musicBus.connect(reverb.input)
      reverb.output.connect(reverbGain)
      reverbGain.connect(compressor)

      eq.connect(presence)
      presence.connect(air)
      air.connect(compressor)
      compressor.connect(limiter)
      limiter.connect(bus)
      bus.connect(analyser)
      analyser.connect(master)

      // stash presence/air on bus for dispose
      bus._presence = presence
      bus._air = air
    }
    return { ctx, master, bus, analyser, drumBus, musicBus }
  }

  function createRoom(ctx) {
    const input = ctx.createGain()
    const output = ctx.createGain()
    const delays = [0.029, 0.037, 0.043, 0.053].map((t) => {
      const d = ctx.createDelay(0.2)
      d.delayTime.value = t
      const f = ctx.createGain()
      f.gain.value = 0.28
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 4200
      input.connect(d)
      d.connect(lp)
      lp.connect(f)
      f.connect(d)
      f.connect(output)
      return d
    })
    return { input, output, delays }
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

  function samplesForKit(kit) {
    const notes = new Set()
    for (const inst of byCategory('drums')) {
      if (inst.kit === kit && inst.sample) notes.add(inst.sample)
    }
    if (!notes.size) notes.add('kick')
    return [...notes]
  }

  async function ensureKit(kit) {
    if (drumKits.has(kit)) return drumKits.get(kit)
    if (loading.has(`drum:${kit}`)) return loading.get(`drum:${kit}`)
    const p = (async () => {
      const g = ensureGraph()
      if (!g) return null
      const smplr = await loadSmplr()
      const url = DRUM_URLS[kit]
      const opts = {
        destination: drumBus,
        volume: 104,
        formats: SAFE_FORMATS,
        storage: NoOggStorage,
        notesToLoad: { notes: samplesForKit(kit) },
      }
      if (url && !smplr.getDrumMachineNames?.().includes(kit)) {
        opts.instrument = kit
        opts.url = url
      } else {
        opts.instrument = kit
      }
      const drums = smplr.DrumMachine(g.ctx, opts)
      await drums.ready
      drumKits.set(kit, drums)
      return drums
    })()
    loading.set(`drum:${kit}`, p)
    try {
      return await p
    } finally {
      loading.delete(`drum:${kit}`)
    }
  }

  async function ensureSoundfont(name) {
    const key = name
    if (soundfonts.has(key)) return soundfonts.get(key)
    if (loading.has(`sf:${key}`)) return loading.get(`sf:${key}`)
    const p = (async () => {
      const g = ensureGraph()
      if (!g) return null
      const smplr = await loadSmplr()
      // Collect notes from every instrument that uses this soundfont
      const noteSet = new Set(['A1', 'C2', 'E2', 'A2', 'C3', 'E3', 'G3', 'A3', 'C4', 'E4', 'G4', 'A4', 'C5', 'E5'])
      for (const inst of lanes.map((l) => byId(l.instrument))) {
        if (inst.engine === 'soundfont' && inst.instrument === name && inst.voice) {
          notesForVoice(inst.voice).forEach((n) => noteSet.add(n))
        }
      }
      const sf = smplr.Soundfont(g.ctx, {
        instrument: name,
        kit: SF_KIT,
        destination: musicBus,
        volume: 96,
        notesToLoad: { notes: [...noteSet], fallback: 'nearest' },
      })
      await sf.ready
      soundfonts.set(key, sf)
      return sf
    })()
    loading.set(`sf:${key}`, p)
    try {
      return await p
    } finally {
      loading.delete(`sf:${key}`)
    }
  }

  async function ensureEpiano(name) {
    if (epianos.has(name)) return epianos.get(name)
    if (loading.has(`ep:${name}`)) return loading.get(`ep:${name}`)
    const p = (async () => {
      const g = ensureGraph()
      if (!g) return null
      const smplr = await loadSmplr()
      const notes = notesForVoice('keysRhodes')
      const ep = smplr.ElectricPiano(g.ctx, {
        instrument: name,
        destination: musicBus,
        volume: 92,
        formats: SAFE_FORMATS,
        storage: NoOggStorage,
        notesToLoad: { notes, velocityRange: [40, 110], fallback: 'nearest' },
      })
      await ep.ready
      epianos.set(name, ep)
      return ep
    })()
    loading.set(`ep:${name}`, p)
    try {
      return await p
    } finally {
      loading.delete(`ep:${name}`)
    }
  }

  async function ensurePiano() {
    if (piano) return piano
    if (pianoReady) return pianoReady
    pianoReady = (async () => {
      const g = ensureGraph()
      if (!g) return null
      const smplr = await loadSmplr()
      const notes = [...new Set([...notesForVoice('keysFelt'), ...notesForVoice('keysChord')])]
      piano = smplr.SplendidGrandPiano(g.ctx, {
        destination: musicBus,
        volume: 88,
        formats: SAFE_FORMATS,
        storage: NoOggStorage,
        notesToLoad: { notes, velocityRange: [40, 100], fallback: 'nearest' },
      })
      await piano.ready
      return piano
    })()
    try {
      return await pianoReady
    } finally {
      pianoReady = null
    }
  }

  async function bufferFor(inst, ctx) {
    if (!inst?.src) return null
    const url = withBase(inst.src)
    if (fileCache.has(url)) return fileCache.get(url)
    const res = await fetch(url)
    if (!res.ok) throw new Error(`sample ${res.status}: ${url}`)
    const raw = await res.arrayBuffer()
    const buf = await ctx.decodeAudioData(raw.slice(0))
    fileCache.set(url, buf)
    return buf
  }

  function playBuffer(buf, time, gain = 0.5) {
    const g = ensureGraph()
    if (!g || !buf || !canPlay()) return
    const when = audioTime(time, g.ctx)
    const src = g.ctx.createBufferSource()
    const gainNode = g.ctx.createGain()
    const dur = Math.min(2.5, buf.duration)
    gainNode.gain.setValueAtTime(gain, when)
    gainNode.gain.exponentialRampToValueAtTime(0.001, when + Math.max(0.05, dur))
    src.buffer = buf
    src.connect(gainNode)
    gainNode.connect(musicBus)
    try {
      src.start(when, 0, dur)
    } catch {
      /* */
    }
  }

  function playMelodic(player, inst, time, step) {
    if (!player) return
    const g = ensureGraph()
    if (!g) return
    const when = audioTime(time, g.ctx)
    const voice = resolveVoice(inst.voice || 'bassRoot', step)
    const dur = inst.duration ?? 0.4
    const vel = Math.max(1, Math.min(127, Math.round((voice.velocity || 80) * (inst.gain ?? 1))))
    for (const note of voice.notes) {
      try {
        player.start({ note, time: when, duration: dur, velocity: vel })
      } catch {
        /* */
      }
    }
  }

  async function warmOne(inst) {
    const g = ensureGraph()
    if (!g || !inst) return
    if (inst.engine === 'drum') await ensureKit(inst.kit)
    else if (inst.engine === 'soundfont') await ensureSoundfont(inst.instrument)
    else if (inst.engine === 'epiano') await ensureEpiano(inst.instrument)
    else if (inst.engine === 'piano') await ensurePiano()
    else if (inst.engine === 'file') await bufferFor(inst, g.ctx)
  }

  function trigger(instId, time, step = 0) {
    if (!canPlay() || silent() || !soundOn()) return
    const inst = byId(instId)
    const g = ensureGraph()
    if (!g) return
    hitImpulse = Math.min(1, hitImpulse + 0.55)
    const when = audioTime(time, g.ctx)

    if (inst.engine === 'drum') {
      const kit = drumKits.get(inst.kit)
      if (!kit) {
        ensureKit(inst.kit).then((k) => {
          try {
            k?.start({ note: inst.sample, time: g.ctx.currentTime, velocity: 100 })
          } catch {
            /* */
          }
        })
        return
      }
      try {
        kit.start({
          note: inst.sample,
          time: when,
          velocity: Math.round(90 + 30 * (inst.gain ?? 0.8)),
        })
      } catch {
        /* */
      }
      return
    }

    if (inst.engine === 'soundfont') {
      const sf = soundfonts.get(inst.instrument)
      if (!sf) {
        ensureSoundfont(inst.instrument).then((p) => playMelodic(p, inst, g.ctx.currentTime, step))
        return
      }
      playMelodic(sf, inst, when, step)
      return
    }

    if (inst.engine === 'epiano') {
      const ep = epianos.get(inst.instrument)
      if (!ep) {
        ensureEpiano(inst.instrument).then((p) => playMelodic(p, inst, g.ctx.currentTime, step))
        return
      }
      playMelodic(ep, inst, when, step)
      return
    }

    if (inst.engine === 'piano') {
      if (!piano) {
        ensurePiano().then((p) => playMelodic(p, inst, g.ctx.currentTime, step))
        return
      }
      playMelodic(piano, inst, when, step)
      return
    }

    if (inst.engine === 'file') {
      const url = withBase(inst.src)
      const buf = fileCache.get(url)
      if (!buf) {
        bufferFor(inst, g.ctx).then((b) => {
          if (b) playBuffer(b, g.ctx.currentTime, inst.gain ?? 0.5)
        })
        return
      }
      playBuffer(buf, when, inst.gain ?? 0.5)
    }
  }

  async function warm(ids) {
    const g = await ensureTone()
    if (!g) return
    await loadSmplr()
    const list = ids?.length ? ids : lanes.map((l) => l.instrument)
    await Promise.all(
      [...new Set(list)].map(async (id) => {
        try {
          await warmOne(byId(id))
        } catch (err) {
          console.warn('[beat-machine] warm failed', id, err)
        }
      }),
    )
  }

  function preview(instId) {
    unlock()
    ensureTone()
      .then(() => warm([instId]))
      .then(() => trigger(instId, toneMod?.now?.() ?? getContext()?.currentTime, 0))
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
          if (lane.steps?.[step]) trigger(lane.instrument, time, step)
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
    try {
      piano?.stop?.()
      for (const ep of epianos.values()) ep.stop?.()
      for (const sf of soundfonts.values()) sf.stop?.()
    } catch {
      /* */
    }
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
      return ((((beats % total) + total) % total) / total)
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
    try {
      bus?.disconnect()
      analyser?.disconnect()
      drumBus?.disconnect()
      musicBus?.disconnect()
      reverbGain?.disconnect()
    } catch {
      /* */
    }
    bus = null
    analyser = null
    drumKits.clear()
    soundfonts.clear()
    epianos.clear()
    piano = null
    fileCache.clear()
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
