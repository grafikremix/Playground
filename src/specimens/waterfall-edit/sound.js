import { unlock, getContext, getMaster, silent, canPlay, soundOn } from '../../lib/audio.js'
import { render } from 'plinkfx/core'
import { rainLoop, oceanWave, stepWater, waterDrop, bubble, splash } from 'plinkfx/sounds'

const RUSH = {
  loop: true,
  layers: [
    { wave: 'pink', lp: 520, a: 0.5, h: 2.4, d: 0, gain: 0.6 },
    { wave: 'brown', lp: 220, a: 0.5, h: 2.4, d: 0, gain: 0.9 },
  ],
  gain: 0.5,
}

export function createWaterSound() {
  let bus = null
  let analyser = null
  let flow = null
  let rush = null
  let started = false
  const cache = new Map()
  const recent = []
  const buf = new Uint8Array(512)
  let lapAt = 0
  let peak = 0

  function graph() {
    if (silent()) return null
    const ac = getContext()
    const master = getMaster()
    if (!ac || !master) return null
    if (!bus || bus.context !== ac) {
      bus = ac.createGain()
      bus.gain.value = 0.5
      const tame = ac.createBiquadFilter()
      tame.type = 'lowpass'
      tame.frequency.value = 2600
      tame.Q.value = 0.3
      const comp = ac.createDynamicsCompressor()
      comp.threshold.value = -26
      comp.knee.value = 12
      comp.ratio.value = 8
      comp.attack.value = 0.01
      comp.release.value = 0.3
      analyser = ac.createAnalyser()
      analyser.fftSize = 1024
      analyser.smoothingTimeConstant = 0.6
      bus.connect(tame)
      tame.connect(comp)
      comp.connect(analyser)
      analyser.connect(master)
      flow = null
      rush = null
      cache.clear()
    }
    return ac
  }

  function buffer(name, sound, seed = 1) {
    const ac = graph()
    if (!ac) return null
    const key = `${name}:${seed}`
    if (cache.has(key)) return cache.get(key)
    try {
      const data = render(sound, { seed, sampleRate: ac.sampleRate })
      const b = ac.createBuffer(1, data.length, ac.sampleRate)
      b.getChannelData(0).set(data)
      cache.set(key, b)
      return b
    } catch {
      return null
    }
  }

  function bed(name, sound, lp1, lp2) {
    const ac = graph()
    const b = buffer(name, sound)
    if (!ac || !b) return null
    const src = ac.createBufferSource()
    src.buffer = b
    src.loop = true
    const f1 = ac.createBiquadFilter()
    f1.type = 'lowpass'
    f1.frequency.value = lp1
    f1.Q.value = 0.4
    const f2 = ac.createBiquadFilter()
    f2.type = 'lowpass'
    f2.frequency.value = lp2
    f2.Q.value = 0.4
    const g = ac.createGain()
    g.gain.value = 0.0001
    src.connect(f1)
    f1.connect(f2)
    f2.connect(g)
    g.connect(bus)
    src.start(ac.currentTime + 0.02, Math.random() * 2)
    return { src, g, f1 }
  }

  function start() {
    try {
      unlock()
    } catch {
      /* */
    }
    if (!graph()) return
    if (!flow) flow = bed('flow', rainLoop, 1500, 980)
    if (!rush) rush = bed('rush', RUSH, 420, 300)
    started = true
  }

  function allow(minGap, perSec) {
    const now = performance.now()
    while (recent.length && now - recent[0] > 1000) recent.shift()
    if (recent.length >= perSec) return false
    if (recent.length && now - recent[recent.length - 1] < minGap) return false
    recent.push(now)
    return true
  }

  function one(name, sound, amp, { rate = 1, lp = 1400, attack = 0.03, dur = 0.8, seed = 1 } = {}) {
    if (!canPlay() || !soundOn()) return
    const ac = graph()
    const b = buffer(name, sound, seed)
    if (!ac || !b) return
    try {
      const src = ac.createBufferSource()
      src.buffer = b
      src.playbackRate.value = rate
      const f = ac.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = lp
      f.Q.value = 0.5
      const g = ac.createGain()
      const t = ac.currentTime
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, amp), t + attack)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      src.connect(f)
      f.connect(g)
      g.connect(bus)
      src.start(t)
      src.stop(t + dur + 0.05)
    } catch {
      /* */
    }
  }

  // Continuous beds follow the water: how much is falling on screen, how hard it lands.
  function update({ falling, landing, pressure }) {
    if (!started) return
    const ac = getContext()
    if (!ac || !flow || !rush) return
    const on = soundOn() && !silent()
    const t = ac.currentTime
    const p = pressure === 'fast' ? 1 : pressure === 'slow' ? 0.55 : 0.78
    const fl = on ? Math.min(1, falling / 220) * 0.22 * p + (falling > 0 ? 0.03 : 0) : 0.0001
    const ru = on ? Math.min(1, landing / 80) * 0.3 + 0.04 : 0.0001
    try {
      flow.g.gain.setTargetAtTime(Math.max(0.0001, fl), t, 0.35)
      flow.f1.frequency.setTargetAtTime(900 + p * 900, t, 0.5)
      rush.g.gain.setTargetAtTime(Math.max(0.0001, ru), t, 0.6)
    } catch {
      /* */
    }
    const now = performance.now()
    if (on && now > lapAt) {
      lapAt = now + 3800 + Math.random() * 4200
      one('lap', oceanWave, 0.05, { rate: 0.5 + Math.random() * 0.15, lp: 700, attack: 0.5, dur: 2.6, seed: 1 + ((Math.random() * 4) | 0) })
    }
  }

  function impact(energy, perp) {
    if (energy < 160) return
    if (!allow(140, 5)) return
    const k = Math.min(1, (energy - 160) / 900)
    if (perp > 0.85 && energy > 700) {
      one('splash', splash, 0.03 + k * 0.03, { rate: 0.55 + Math.random() * 0.2, lp: 900, attack: 0.05, dur: 0.9 })
    } else {
      one('patter', stepWater, 0.035 + k * 0.035, {
        rate: 0.75 + Math.random() * 0.35,
        lp: 1300,
        attack: 0.025,
        dur: 0.5,
        seed: 1 + ((Math.random() * 6) | 0),
      })
    }
  }

  function drip() {
    if (!allow(260, 3)) return
    one('drip', waterDrop, 0.028, { rate: 0.5 + Math.random() * 0.25, lp: 1100, attack: 0.04, dur: 0.6, seed: 1 + ((Math.random() * 5) | 0) })
  }

  function boat() {
    if (!allow(420, 2)) return
    one('boat', bubble, 0.03, { rate: 0.55 + Math.random() * 0.2, lp: 1000, attack: 0.04, dur: 0.6 })
  }

  function rms() {
    if (!analyser || !soundOn() || silent()) return 0
    try {
      analyser.getByteTimeDomainData(buf)
      let s = 0
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128
        s += v * v
      }
      const r = Math.sqrt(s / buf.length)
      if (r > peak) peak = r
      return r
    } catch {
      return 0
    }
  }

  function stop() {
    try {
      flow?.src.stop()
      rush?.src.stop()
    } catch {
      /* */
    }
    flow = null
    rush = null
    started = false
  }

  return {
    start,
    update,
    impact,
    drip,
    boat,
    rms,
    stop,
    get peak() {
      return peak
    },
    state: () => ({ ctx: getContext()?.state || null, started, beds: !!(flow && rush) }),
  }
}
