// Honor Bound's sound: plinkfx for the clatter, and a small war band that plays
// each faction's own scale. All through the shared master and Sound On/Off.

import { unlock, getContext, getMaster, silent, canPlay } from '../../lib/audio.js'
import { render } from 'plinkfx/core'
import {
  swordClash, swordDraw, bowTwang, arrowHit, bodyFall, explosionSmall, coin, coinBag, levelUp, achievement, victory, lose,
  select, confirm, cancel, stepGrass, stepSnow, stepHeavy, splash, harp, unlock as unlockFx, heal, menuOpen, menuClose, equip, thud, warning, tick,
} from 'plinkfx/sounds'
import { FACTIONS } from './data.js'

const FX = {
  swordClash, swordDraw, bowTwang, arrowHit, bodyFall, explosionSmall, coin, coinBag, levelUp, achievement, victory, lose,
  select, confirm, cancel, stepGrass, stepSnow, stepHeavy, splash, harp, unlock: unlockFx, heal, menuOpen, menuClose, equip, thud, warning, tick,
}

export function createSound() {
  let bus = null
  let band = null
  let timer = 0
  let next = 0
  let step = 0
  let voice = 'japan'
  let tense = 0
  let phrase = []
  const cache = new Map()

  function graph() {
    if (silent()) return null
    const ac = getContext()
    const master = getMaster()
    if (!ac || !master) return null
    if (!bus || bus.context !== ac) {
      bus = ac.createGain()
      bus.gain.value = 0.9
      bus.connect(master)
      band = ac.createGain()
      band.gain.value = 0.5
      const echo = ac.createDelay(1)
      echo.delayTime.value = 0.36
      const fb = ac.createGain()
      fb.gain.value = 0.34
      const warm = ac.createBiquadFilter()
      warm.type = 'lowpass'
      warm.frequency.value = 2400
      band.connect(warm)
      warm.connect(master)
      warm.connect(echo)
      echo.connect(fb)
      fb.connect(echo)
      fb.connect(master)
      cache.clear()
    }
    return ac
  }

  function fx(name, gain = 0.5, { rate = 1, takes = 1, when = 0 } = {}) {
    const ac = graph()
    if (!ac || !canPlay()) return
    try {
      const seed = 1 + ((Math.random() * takes) | 0)
      const key = `${name}:${seed}`
      let b = cache.get(key)
      if (!b) {
        const data = render(FX[name], { seed, sampleRate: ac.sampleRate })
        b = ac.createBuffer(1, data.length, ac.sampleRate)
        b.getChannelData(0).set(data)
        cache.set(key, b)
      }
      const src = ac.createBufferSource()
      src.buffer = b
      src.playbackRate.value = rate
      const g = ac.createGain()
      g.gain.value = gain
      src.connect(g)
      g.connect(bus)
      src.start(ac.currentTime + when)
    } catch {
      /* audio is optional */
    }
  }

  /* ---------- the band ---------- */

  const hz = (m) => 440 * 2 ** ((m - 69) / 12)

  function pluck(ac, t, m, v) {
    const o = ac.createOscillator()
    const p = ac.createOscillator()
    const g = ac.createGain()
    const f = ac.createBiquadFilter()
    o.type = 'triangle'
    p.type = 'sawtooth'
    o.frequency.value = p.frequency.value = hz(m)
    p.detune.value = 7
    f.type = 'lowpass'
    f.frequency.setValueAtTime(2600, t)
    f.frequency.exponentialRampToValueAtTime(420, t + 0.5)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(v, t + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9)
    o.connect(f)
    p.connect(f)
    f.connect(g)
    g.connect(band)
    o.start(t)
    p.start(t)
    o.stop(t + 1)
    p.stop(t + 1)
  }
  function drum(ac, t, f, v) {
    const o = ac.createOscillator()
    const g = ac.createGain()
    o.frequency.setValueAtTime(f * 1.9, t)
    o.frequency.exponentialRampToValueAtTime(f, t + 0.09)
    g.gain.setValueAtTime(v, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42)
    o.connect(g)
    g.connect(band)
    o.start(t)
    o.stop(t + 0.45)
  }
  function drone(ac, t, m, len, v) {
    for (const [d, det] of [[0, -6], [0, 6], [7, 0]]) {
      const o = ac.createOscillator()
      const g = ac.createGain()
      const f = ac.createBiquadFilter()
      o.type = 'sawtooth'
      o.frequency.value = hz(m + d)
      o.detune.value = det
      f.type = 'lowpass'
      f.frequency.value = 320
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(v, t + len * 0.35)
      g.gain.linearRampToValueAtTime(0.0001, t + len)
      o.connect(f)
      f.connect(g)
      g.connect(band)
      o.start(t)
      o.stop(t + len + 0.05)
    }
  }

  function newPhrase(n) {
    let i = 2 + ((Math.random() * 3) | 0)
    return Array.from({ length: 16 }, (_, k) => {
      if (Math.random() > (k % 4 === 0 ? 0.62 : k % 2 === 0 ? 0.3 : 0.08)) return null
      i = Math.max(0, Math.min(n * 2 - 1, i + ((Math.random() * 5) | 0) - 2))
      return i
    })
  }

  function schedule() {
    const ac = graph()
    if (!ac || !canPlay()) {
      next = 0
      return
    }
    if (next < ac.currentTime) next = ac.currentTime + 0.06
    const F = FACTIONS[voice]
    const beat = (tense ? 0.17 : 0.235)
    while (next < ac.currentTime + 0.35) {
      const k = step % 16
      if (step % 64 === 0 || !phrase.length) phrase = newPhrase(F.scale.length)
      if (k === 0 && step % 32 === 0) drone(ac, next, F.root - 24, beat * 32, 0.1)
      const i = phrase[k]
      if (i != null && step % 128 < 96) pluck(ac, next, F.root + F.scale[i % F.scale.length] + 12 * ((i / F.scale.length) | 0), 0.17 + Math.random() * 0.05)
      if (k === 0) drum(ac, next, 58, 0.5)
      if (k === 6 || k === 10) drum(ac, next, 82, tense ? 0.34 : 0.16)
      if (tense && k % 4 === 2) drum(ac, next, 120, 0.13)
      if (k === 14 && step % 32 > 16) drum(ac, next, 96, 0.22)
      step++
      next += beat
    }
  }

  return {
    fx,
    music(f) {
      if (f) voice = f
      try {
        unlock()
      } catch {
        /* */
      }
      if (!timer) timer = setInterval(schedule, 110)
    },
    faction(f) {
      if (f !== voice) {
        voice = f
        phrase = []
      }
    },
    tense(v) {
      tense = v
    },
    horn() {
      const ac = graph()
      if (!ac || !canPlay()) return
      const F = FACTIONS[voice]
      drone(ac, ac.currentTime + 0.01, F.root - 12, 1.5, 0.3)
    },
    step(snow) {
      fx(snow ? 'stepSnow' : 'stepGrass', 0.36, { takes: 4, rate: 0.95 + Math.random() * 0.15 })
    },
    stop() {
      clearInterval(timer)
      timer = 0
    },
    state: () => ({ ctx: getContext()?.state || null, playing: !!timer, step }),
  }
}
