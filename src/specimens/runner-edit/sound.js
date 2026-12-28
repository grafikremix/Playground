// Sound for the runner edit, drawn from the libraries behind ideas 10 and 13:
// plinkfx (game effects rendered from code), the soundcn / Kenney hits that
// ship with the beat machine, and a small ZzFXM bassline. Everything goes
// through the shared master, so Sound On/Off and the iOS unlock apply.

import { unlock, getContext, getMaster, silent, canPlay } from '../../lib/audio.js'
import { withBase } from '../../chrome.js'
import { songToBuffer } from '../../lib/zzfxm.js'
import { render } from 'plinkfx/core'
import {
  jump,
  jumpHigh,
  land,
  hop,
  stepMetal,
  whoosh,
  batFlap,
  tick,
  countdown,
  warning,
  levelComplete,
  sparkle,
  hurt,
  explosionRetro,
  powerupRetro,
  chargeUp,
} from 'plinkfx/sounds'

const FX = { jump, jumpHigh, land, hop, stepMetal, whoosh, batFlap, tick, countdown, warning, levelComplete, sparkle, hurt, explosionRetro, powerupRetro, chargeUp }

// soundcn (Kenney) files already vendored for the beat machine, as Safari-safe mp3.
const FILES = {
  powerUp: 'power-up',
  explosion: 'explosion',
  riser: 'riser',
  softHit: 'impact-soft',
  chime: 'chime-bell',
  phase: 'phase-jump',
}

// ZzFXM. Note 12 is the instrument’s own pitch (A2 for the bass); one row is a sixteenth.
const BASS = [0.9, 0, 110, 0.01, 0.07, 0.16, 1, 1.4, , , , , , , , , 0.02]
const BLIP = [0.35, 0, 440, 0.005, 0.02, 0.09, 0, 1, , , , , , , , , 0.02]
const SONGS = {
  walk: [[BASS, BLIP], [[
    [0, 0, 12, 0, 0, 12, 0, 0, 19, 0, 12, 0, 0, 15, 0, 17, 0, 0, 12, 0, 0, 12, 0, 0, 22, 0, 19, 0, 0, 17, 0, 15, 0, 0],
    [1, 0.3, 0, 0, 0, 0, 24, 0, 0, 0, 0, 0, 0, 0, 27, 0, 0, 0, 0, 0, 0, 0, 24, 0, 0, 0, 0, 0, 0, 0, 31, 0, 0, 0],
  ]], [0], 96],
  swarm: [[BASS, BLIP], [[
    [0, 0, 12, 0, 12, 0, 12, 0, 13, 0, 12, 0, 12, 0, 15, 0, 13, 0, 12, 0, 12, 0, 12, 0, 13, 0, 12, 0, 18, 0, 17, 0, 13, 0],
    [1, -0.3, 0, 0, 24, 0, 0, 0, 25, 0, 0, 0, 24, 0, 0, 0, 25, 0, 0, 0, 24, 0, 0, 0, 25, 0, 0, 0, 30, 0, 0, 0, 25, 0],
  ]], [0], 132],
}

export function createRunnerSound() {
  let bus = null
  let musicBus = null
  let music = null
  let musicMode = null
  let loading = false
  const cache = new Map()
  const files = new Map()
  const songs = new Map()
  let lastStep = 0

  function graph() {
    if (silent()) return null
    const ac = getContext()
    const master = getMaster()
    if (!ac || !master) return null
    if (!bus || bus.context !== ac) {
      bus = ac.createGain()
      bus.gain.value = 0.85
      bus.connect(master)
      musicBus = ac.createGain()
      musicBus.gain.value = 0.0001
      const warm = ac.createBiquadFilter()
      warm.type = 'lowpass'
      warm.frequency.value = 1800
      musicBus.connect(warm)
      warm.connect(master)
      cache.clear()
      files.clear()
      songs.clear()
      music = null
      musicMode = null
      loading = false
    }
    return ac
  }

  function rendered(name, seed) {
    const ac = graph()
    if (!ac) return null
    const key = `${name}:${seed}`
    if (cache.has(key)) return cache.get(key)
    try {
      const data = render(FX[name], { seed, sampleRate: ac.sampleRate })
      const b = ac.createBuffer(1, data.length, ac.sampleRate)
      b.getChannelData(0).set(data)
      cache.set(key, b)
      return b
    } catch {
      return null
    }
  }

  function fire(buffer, gain, rate = 1, when = 0) {
    const ac = graph()
    if (!ac || !buffer || !canPlay()) return false
    try {
      const src = ac.createBufferSource()
      src.buffer = buffer
      src.playbackRate.value = rate
      const g = ac.createGain()
      g.gain.value = gain
      src.connect(g)
      g.connect(bus)
      src.start(ac.currentTime + when)
      return true
    } catch {
      return false
    }
  }

  // plinkfx gives every sound several takes; rotate them so repeats do not loop.
  function fx(name, gain, { rate = 1, takes = 1, when = 0 } = {}) {
    const seed = 1 + ((Math.random() * takes) | 0)
    return fire(rendered(name, seed), gain, rate, when)
  }

  function file(name, gain, rate = 1) {
    return fire(files.get(name), gain, rate)
  }

  function load() {
    const ac = graph()
    if (!ac || loading) return
    loading = true
    for (const [key, name] of Object.entries(FILES)) {
      fetch(withBase(`experiments/beat-machine/sfx/${name}.mp3`))
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
        .then((bytes) => new Promise((ok, no) => ac.decodeAudioData(bytes, ok, no)))
        .then((buffer) => files.set(key, buffer))
        .catch(() => {})
    }
    // Render the common effects ahead of the first jump.
    for (const name of ['jump', 'land', 'hop', 'whoosh', 'batFlap']) rendered(name, 1)
    for (let seed = 1; seed <= 4; seed++) rendered('stepMetal', seed)
  }

  function setMusic(mode) {
    const ac = graph()
    if (!ac) return
    if (mode === musicMode) return
    musicMode = mode
    const t = ac.currentTime
    if (music) {
      const old = music
      try {
        old.g.gain.setTargetAtTime(0.0001, t, 0.12)
        old.src.stop(t + 0.6)
      } catch {
        /* already stopped */
      }
      music = null
    }
    if (!mode) return
    try {
      let buffer = songs.get(mode)
      if (!buffer) {
        buffer = songToBuffer(ac, SONGS[mode])
        songs.set(mode, buffer)
      }
      const src = ac.createBufferSource()
      src.buffer = buffer
      src.loop = true
      const g = ac.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.setTargetAtTime(mode === 'swarm' ? 0.5 : 0.34, t, 0.25)
      src.connect(g)
      g.connect(musicBus)
      musicBus.gain.setTargetAtTime(1, t, 0.05)
      src.start(t + 0.03)
      music = { src, g }
    } catch {
      music = null
    }
  }

  return {
    start() {
      try {
        unlock()
      } catch {
        /* audio is optional */
      }
      load()
      if (!file('powerUp', 0.5)) fx('powerupRetro', 0.7)
      setMusic('walk')
    },
    jump(fromCloud) {
      if (fromCloud) fx('jumpHigh', 0.42, { rate: 1.06 })
      else fx('jump', 0.4, { rate: 0.94 + Math.random() * 0.1 })
    },
    land(onCloud) {
      if (onCloud) {
        if (!file('softHit', 0.55, 1.35)) fx('hop', 0.22, { rate: 0.8 })
        fx('hop', 0.12, { rate: 1.5 })
      } else fx('land', 0.34, { rate: 0.9 })
    },
    step(onCloud) {
      const now = performance.now()
      if (now - lastStep < 90) return
      lastStep = now
      fx('stepMetal', onCloud ? 0.1 : 0.2, { rate: onCloud ? 1.7 : 1.05 + Math.random() * 0.12, takes: 4 })
    },
    pass(kind) {
      if (kind === 'flyer') fx('batFlap', 0.3, { rate: 1.1, takes: 3 })
      else fx('whoosh', 0.32, { rate: 0.85, takes: 3 })
    },
    pair() {
      fx('warning', 0.5)
    },
    tick(sec) {
      if (sec <= 3) fx('countdown', 0.6, { rate: 1 + (3 - sec) * 0.06 })
      else fx('tick', 0.42, { rate: 1.1 })
    },
    swarm() {
      if (!file('riser', 0.55, 0.8)) fx('chargeUp', 0.6)
      fx('warning', 0.55, { when: 0.1 })
      fx('warning', 0.55, { when: 0.6 })
      setMusic('swarm')
    },
    clear() {
      file('chime', 0.45)
      fx('levelComplete', 0.75)
      fx('sparkle', 0.5, { when: 0.25 })
      setMusic('walk')
    },
    death() {
      setMusic(null)
      if (!file('explosion', 0.6, 0.9)) fx('explosionRetro', 0.5)
      fx('hurt', 0.5)
      file('phase', 0.3, 0.6)
    },
    stop() {
      setMusic(null)
    },
    state: () => ({ ctx: getContext()?.state || null, files: files.size, music: musicMode }),
  }
}
