// Idea 4, the edit: the same prompt, built fresh.
//
// The world is measured in art pixels ("ap"); one ap is `s` screen pixels.
// The hero's height is `alt`, in ap above the floor, so up is positive.

import { taptic } from '../lib/haptics.js'
import { unlock } from '../lib/audio.js'
import { isLive } from '../lib/play.js'
import { fitCanvas, observeFrame } from '../lib/canvas.js'
import { createRunnerSound } from './runner-edit/sound.js'

const reduced =
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

const DURATION = 60
const SPEED = 46 // hero walk, ap/s
const GRAVITY = 520
const CLOUD_ALT = 34 // top of the cloud plane
const JUMP_V = Math.sqrt(2 * GRAVITY * (CLOUD_ALT + 8))
const CLOUD_W = 18
const HERO_W = 12
const HERO_H = 16
const TAU = Math.PI * 2

const ICE = '#b7ecff'
const PAL = {
  w: '#e7f8ff',
  i: '#b7ecff',
  s: '#7fb6cc',
  d: '#3d6f88',
  k: '#06121c',
  a: '#7dffea',
  m: '#ff4fd8',
  n: '#93237c',
  o: '#ff9a3a',
  p: '#9c5216',
  g: '#ffe08a',
  f: '#173a4c',
  h: '#3d6f88',
}

const HERO_TOP = [
  '....wwww....',
  '...wiiiiw...',
  '..wikaakiw..',
  '..wikaakiw..',
  '..wiiiiiiw..',
  '...siiiis...',
  '..ddwiiwdd..',
  '.dd.iiii.dd.',
  '.s..iiii..s.',
  '....iiii....',
  '....ssss....',
]
const HERO_ARMS_UP = [
  '....wwww....',
  '...wiiiiw...',
  '..wikaakiw..',
  '.swikaakiws.',
  '.dwiiiiiiwd.',
  '.ddsiiiisdd.',
  '..ddwiiwdd..',
  '....iiii....',
  '....iiii....',
  '....iiii....',
  '....ssss....',
]
const LEGS = {
  wide: ['...ii..ii...', '..ii....ii..', '.ii......ii.', '.ss......ss.', '............'],
  pass: ['....iiii....', '....iii.....', '....iii.....', '....sii.....', '....sss.....'],
  wide2: ['...ii..ii...', '..ii....ii..', '.ii......ii.', 'ss......ss..', '............'],
  rise: ['...ii..ii...', '..ii...ii...', '..ss...ii...', '.......ss...', '............'],
  fall: ['...ii..ii...', '...ii..ii...', '..ii....ii..', '..ss....ss..', '............'],
}
const WALKER = [
  ['..m...m...m...', '.mmm.mmm.mmm..', 'mmmmmmmmmmmmm.', 'mgkmmmmmmmmmmm', 'mkkmmmnnnnmmmm', 'mmmmmnnnnnnmmm', '.mmmmmmmmmmmm.', '..n..n..n..n..', '.nn.nn.nn.nn..', '..............'],
  ['..m...m...m...', '.mmm.mmm.mmm..', 'mmmmmmmmmmmmm.', 'mgkmmmmmmmmmmm', 'mkkmmmnnnnmmmm', 'mmmmmnnnnnnmmm', '.mmmmmmmmmmmm.', '.n..n..n..n...', '.nn.nn.nn.nn..', '..............'],
]
const FLYER = [
  ['oo............oo', 'ooo..........ooo', '.ooo.oooooo.ooo.', '..oooooooooooo..', '..ogkooooooooo..', '..okkoopppoooo..', '...oooooooooo...', '....p......p....', '................'],
  ['................', '.....oooooo.....', '..oooooooooooo..', '.oogkooooooooo..', 'oookkoopppooooo.', 'ooo.oooooooo.ooo', 'oo..p......p..oo', 'o..............o', '................'],
]
const CLOUD = [
  '...iiii.....iiii..',
  '.iiwwwwii.iiwwwwi.',
  'iwwhhhhwwiwwhhhhwi',
  'ihhhhhhhhhhhhhhhhi',
  'iffffffffffffffffi',
  'iffffffffffffffffi',
  '.iffffffffffffffi.',
  '..iiffffiiiffffi..',
  '....iiii...iiii...',
]
const CLOUD_TOP = 2 // art rows above the surface the hero stands on

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const rand = (a, b) => a + Math.random() * (b - a)

function formatTime(t) {
  const sec = Math.max(0, Math.ceil(t))
  return `${(sec / 60) | 0}:${String(sec % 60).padStart(2, '0')}`
}

// Draw a pixel map once, crisp, with a soft halo baked in.
function bake(rows, s, dpr, glow) {
  const cols = rows[0].length
  const k = s * dpr
  const pad = Math.ceil(k * 3)
  const c = document.createElement('canvas')
  c.width = Math.ceil(cols * k) + pad * 2
  c.height = Math.ceil(rows.length * k) + pad * 2
  const g = c.getContext('2d')
  const flat = document.createElement('canvas')
  flat.width = c.width
  flat.height = c.height
  const f = flat.getContext('2d')
  rows.forEach((row, y) => {
    for (let x = 0; x < cols; x++) {
      const col = PAL[row[x]]
      if (!col) continue
      f.fillStyle = col
      f.fillRect(pad + Math.round(x * k), pad + Math.round(y * k), Math.ceil(k), Math.ceil(k))
    }
  })
  if (glow) {
    g.shadowColor = glow
    g.shadowBlur = k * 2.2
    g.globalAlpha = 0.85
    g.drawImage(flat, 0, 0)
    g.shadowBlur = 0
    g.globalAlpha = 1
  }
  g.drawImage(flat, 0, 0)
  return { c, pad: pad / dpr, w: c.width / dpr, h: c.height / dpr }
}

export function mount(stage, { still, peek } = {}) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { alpha: false })
  stage.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;'
  canvas.style.cssText = peek
    ? 'width:100%;height:100%;display:block;pointer-events:none;touch-action:none;'
    : 'width:100%;height:100%;display:block;touch-action:none;cursor:pointer;-webkit-user-select:none;user-select:none;'

  const quiet = peek || still
  let timerEl = null
  if (!quiet) {
    timerEl = document.createElement('div')
    timerEl.className = 'timer'
    timerEl.textContent = '1:00'
    stage.replaceChildren(canvas, timerEl)
  } else {
    stage.replaceChildren(canvas)
  }

  const frame = stage.closest('.stage-frame') || stage
  const sound = quiet ? null : createRunnerSound()
  const startEl = () => document.querySelector('.start')
  const promptOpen = () => document.body.classList.contains('is-prompt')

  let w = 1
  let h = 1
  let dpr = 1
  let s = 2
  let viewW = 200 // screen width in ap
  let floorY = 300 // screen y of the floor line
  let heroSX = 100 // screen x of the hero
  let art = null

  const hero = { x: 0, alt: 0, vy: 0, on: 'floor', air: 0, squash: 0, step: 0 }
  let cam = 0
  let clouds = []
  let enemies = []
  let parts = []
  let trail = []
  let stars = []
  let ridges = []
  let nextCloud = 0
  let phase = 'ready' // ready | play | dying | dead
  let clock = DURATION
  let wave = 1
  let pace = 1
  let spawnIn = 2
  let swarm = null // { left } while the swarm is running
  let banner = null // { text, t }
  let jumpBuf = 0
  let coyote = 0
  let shake = 0
  let flash = 0
  let dying = 0
  let danger = 0
  let lastCeil = DURATION
  let time = 0
  let raf = 0
  let last = performance.now()

  /* ---------- setup ---------- */

  function buildArt() {
    const run = [LEGS.wide, LEGS.pass, LEGS.wide2, LEGS.pass]
    art = {
      // on the wide strides the body sits one pixel lower, which gives the run its bob
      run: run.map((legs, i) =>
        bake(i % 2 ? [...HERO_TOP, ...legs] : ['............', ...HERO_TOP.slice(0, 9), HERO_TOP[10], ...legs], s, dpr, 'rgba(183,236,255,.5)'),
      ),
      rise: bake([...HERO_ARMS_UP, ...LEGS.rise], s, dpr, 'rgba(183,236,255,.6)'),
      fall: bake([...HERO_TOP, ...LEGS.fall], s, dpr, 'rgba(183,236,255,.6)'),
      walker: WALKER.map((r) => bake(r, s, dpr, 'rgba(255,79,216,.55)')),
      flyer: FLYER.map((r) => bake(r, s, dpr, 'rgba(255,154,58,.55)')),
      cloud: bake(CLOUD, s, dpr, 'rgba(183,236,255,.22)'),
    }
  }

  function seedSky() {
    // Four depths. Far stars are small, dim, slow and sit all the way down to the horizon.
    const layers = [
      { depth: 0.03, n: 70, size: 1, a: 0.35, low: 0.98 },
      { depth: 0.08, n: 40, size: 1, a: 0.6, low: 0.9 },
      { depth: 0.18, n: 22, size: 1.6, a: 0.85, low: 0.78 },
      { depth: 0.36, n: 9, size: 2.2, a: 1, low: 0.62 },
    ]
    stars = layers.map((l) => ({
      ...l,
      list: Array.from({ length: l.n }, () => ({ x: Math.random(), y: Math.random() ** 0.85 * l.low, tw: Math.random() * TAU, warm: Math.random() < 0.12 })),
    }))
    const ridge = (depth, height, a) => ({
      depth,
      height,
      a,
      k: [rand(0.011, 0.016), rand(0.027, 0.04), rand(0.06, 0.09)],
      p: [rand(0, TAU), rand(0, TAU), rand(0, TAU)],
    })
    ridges = [ridge(0.05, 15, 0.3), ridge(0.12, 9, 0.5)]
  }

  function layout() {
    const next = fitCanvas(canvas, ctx, frame)
    if (!next.ok) return false
    const changed = next.w !== w || next.h !== h || next.dpr !== dpr
    w = next.w
    h = next.h
    dpr = next.dpr
    const playH = peek ? h * 0.8 : h
    const ns = Math.max(1.5, Math.round((Math.min(w, playH) / 156) * 2) / 2)
    if (ns !== s || !art || changed) {
      s = ns
      buildArt()
    }
    viewW = w / s
    floorY = Math.round(peek ? h * 0.66 : h > w ? h * 0.68 : h * 0.78)
    heroSX = Math.round(w * 0.3)
    if (!stars.length) seedSky()
    ctx.imageSmoothingEnabled = false
    return changed
  }

  function fillClouds() {
    while (nextCloud < cam + viewW + CLOUD_W * 4) {
      const n = Math.random() < 0.4 ? 2 : 1 // never more than two side by side
      clouds.push({ x: nextCloud, n, w: n * CLOUD_W })
      nextCloud += n * CLOUD_W + rand(24, 70)
    }
    while (clouds.length && clouds[0].x + clouds[0].w < cam - 20) clouds.shift()
  }

  function resetWorld() {
    hero.x = 0
    hero.alt = 0
    hero.vy = 0
    hero.on = 'floor'
    hero.air = 0
    hero.squash = 0
    hero.step = 0
    cam = hero.x - (heroSX / s)
    clouds = []
    enemies = []
    parts = []
    trail = []
    nextCloud = hero.x + viewW * 0.55
    fillClouds()
    clock = DURATION
    lastCeil = DURATION
    wave = 1
    pace = 1
    spawnIn = 1.8
    swarm = null
    banner = null
    jumpBuf = coyote = shake = flash = dying = danger = 0
  }

  /* ---------- enemies ---------- */

  function addEnemy(kind, x) {
    const flyer = kind === 'flyer'
    enemies.push({
      kind,
      x,
      alt: flyer ? CLOUD_ALT + 3 : 0,
      w: flyer ? 16 : 14,
      h: flyer ? 8 : 9,
      vx: -SPEED * pace * (flyer ? 0.62 : 0.42),
      t: Math.random() * 10,
      passed: false,
    })
  }

  const closing = (kind) => SPEED * pace * (kind === 'flyer' ? 1.62 : 1.42)
  const edge = () => cam + viewW + 6

  function spawnNormal() {
    const first = Math.random() < 0.55 ? 'walker' : 'flyer'
    addEnemy(first, edge())
    // One at a time, except the rare pair: the second trails far enough to read.
    if (Math.random() < 0.05) {
      addEnemy(first === 'walker' ? 'flyer' : 'walker', edge() + rand(74, 96))
      sound?.pair()
    }
  }

  // The swarm is a tight rhythm that can always be solved, but only just.
  function startSwarm() {
    const lead = (viewW * 0.7 + 22) / closing('walker')
    let at = lead
    let prev = ''
    let streak = 0
    const n = 9 + Math.min(3, wave - 1)
    for (let i = 0; i < n; i++) {
      let kind = Math.random() < 0.62 ? 'walker' : 'flyer'
      if (kind === prev && ++streak >= 2) kind = kind === 'walker' ? 'flyer' : 'walker'
      if (kind !== prev) streak = 0
      prev = kind
      addEnemy(kind, hero.x + closing(kind) * at)
      enemies[enemies.length - 1].swarm = true
      at += i === 3 || i === 6 ? 0.98 : rand(1.1, 1.5)
    }
    swarm = { left: n }
    banner = { text: 'SWARM', t: 0, life: 2.2, warn: true }
    sound?.swarm()
    taptic(30)
  }

  function swarmCleared() {
    swarm = null
    wave += 1
    pace = Math.min(1.3, 1 + (wave - 1) * 0.07)
    clock = DURATION
    lastCeil = DURATION
    spawnIn = 2.4
    banner = { text: 'SURVIVED', t: 0, life: 2.4 }
    sound?.clear()
    if (!reduced) {
      for (let i = 0; i < 26; i++) {
        const a = rand(0, TAU)
        const v = rand(20, 80)
        parts.push({ x: hero.x + 6, alt: hero.alt + 9, vx: Math.cos(a) * v + SPEED, vy: Math.sin(a) * v + 30, life: rand(0.5, 1.1), t: 0, col: Math.random() < 0.5 ? PAL.g : PAL.a, size: 1, g: 60 })
      }
    }
  }

  /* ---------- hero ---------- */

  function cloudUnder(x) {
    for (const c of clouds) if (x + 9 > c.x + 1 && x + 3 < c.x + c.w - 1) return c
    return null
  }

  function puff(n, col = PAL.s) {
    if (reduced) return
    for (let i = 0; i < n; i++) {
      parts.push({ x: hero.x + rand(2, 10), alt: hero.alt + rand(0, 1.5), vx: rand(-26, 8) + SPEED * 0.3, vy: rand(4, 22), life: rand(0.25, 0.5), t: 0, col, size: 1, g: 40 })
    }
  }

  function doJump() {
    const fromCloud = hero.on === 'cloud' || (hero.on === 'air' && coyote > 0 && hero.alt > CLOUD_ALT - 6)
    hero.vy = JUMP_V
    hero.on = 'air'
    hero.air = 0
    hero.squash = -1
    jumpBuf = coyote = 0
    puff(4)
    if (!peek) {
      taptic(8)
      sound?.jump(fromCloud)
    }
  }

  function pressJump() {
    if (phase !== 'play' || promptOpen()) return
    jumpBuf = 0.14
  }

  function stepHero(dt) {
    hero.x += SPEED * pace * dt
    const was = hero.alt
    if (hero.on === 'air') {
      hero.vy -= GRAVITY * dt
      hero.alt += hero.vy * dt
      hero.air += dt
      coyote -= dt
      const c = hero.vy <= 0 && was >= CLOUD_ALT && hero.alt <= CLOUD_ALT ? cloudUnder(hero.x) : null
      if (c) land('cloud')
      else if (hero.alt <= 0) land('floor')
    } else if (hero.on === 'cloud' && !cloudUnder(hero.x)) {
      // Walked off the end: a moment of grace, then gravity.
      hero.on = 'air'
      hero.vy = 0
      hero.air = 0
      coyote = 0.09
    }
    if (hero.on !== 'air') {
      hero.step += dt * pace
      if (hero.step > 0.26) {
        hero.step = 0
        if (!peek) sound?.step(hero.on === 'cloud')
      }
    }
    hero.squash *= Math.exp(-dt * 12)
    jumpBuf -= dt
    if (jumpBuf > 0 && (hero.on !== 'air' || coyote > 0)) doJump()
    cam = hero.x - heroSX / s
    fillClouds()
    if (!reduced && hero.on === 'air' && (trail.length === 0 || time - trail[trail.length - 1].at > 0.045)) {
      trail.push({ x: hero.x, alt: hero.alt, at: time, rise: hero.vy > 0 })
    }
    while (trail.length && time - trail[0].at > 0.22) trail.shift()
  }

  function land(on) {
    const hard = hero.air > 0.3
    hero.alt = on === 'cloud' ? CLOUD_ALT : 0
    hero.vy = 0
    hero.on = on
    hero.step = 0.1
    if (hard) {
      hero.squash = 1
      puff(on === 'cloud' ? 5 : 6, on === 'cloud' ? PAL.i : PAL.s)
      if (!peek) {
        sound?.land(on === 'cloud')
        taptic(5)
      }
    }
  }

  function stepEnemies(dt) {
    let ahead = 0
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i]
      e.x += e.vx * dt
      e.t += dt
      if (e.kind === 'flyer') e.alt = CLOUD_ALT + 3 + Math.sin(e.t * 5) * 1.6
      if (e.x < edge() && e.x + e.w > hero.x) ahead += 1
      if (!e.passed && e.x + e.w < hero.x + 2) {
        e.passed = true
        if (!peek) sound?.pass(e.kind)
      }
      if (e.x + e.w < cam - 8) {
        enemies.splice(i, 1)
        if (e.swarm && swarm && --swarm.left <= 0 && phase === 'play') swarmCleared()
      }
    }
    return ahead
  }

  function collide() {
    const hx = hero.x + 3.5
    const hw = 5
    const ha = hero.alt + 1
    const hh = 12
    for (const e of enemies) {
      const ex = e.x + 2.5
      const ew = e.w - 5
      const ea = e.alt + 1.5
      const eh = e.h - 3.5
      if (hx < ex + ew && hx + hw > ex && ha < ea + eh && ha + hh > ea) return e
    }
    return null
  }

  function die(e) {
    phase = 'dying'
    dying = 0
    shake = reduced ? 0 : 0.4
    flash = 1
    taptic(40)
    sound?.death()
    const cols = [PAL.w, PAL.i, PAL.i, PAL.s, PAL.a, e.kind === 'flyer' ? PAL.o : PAL.m]
    const n = reduced ? 10 : 44
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU)
      const v = rand(20, 120)
      parts.push({ x: hero.x + rand(2, 10), alt: hero.alt + rand(2, 14), vx: Math.cos(a) * v, vy: Math.sin(a) * v + 50, life: rand(0.5, 1.2), t: 0, col: cols[(Math.random() * cols.length) | 0], size: Math.random() < 0.3 ? 2 : 1, g: 260, bounce: true })
    }
    trail = []
  }

  function stepParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]
      p.t += dt
      p.vy -= p.g * dt
      p.x += p.vx * dt
      p.alt += p.vy * dt
      if (p.bounce && p.alt < 0) {
        p.alt = 0
        p.vy *= -0.45
        p.vx *= 0.7
      }
      if (p.t > p.life) parts.splice(i, 1)
    }
  }

  // Tile preview: plays itself and cannot die.
  function autopilot() {
    if (hero.on === 'air') return
    const flyerNear = enemies.some((e) => e.kind === 'flyer' && e.x - hero.x > -20 && e.x - hero.x < 80)
    if (hero.on === 'floor') {
      const walker = enemies.some((e) => e.kind === 'walker' && e.x - hero.x > 10 && e.x - hero.x < 30)
      const cloud = clouds.some((c) => c.x - hero.x > 22 && c.x - hero.x < 28)
      if ((walker || (cloud && Math.random() < 0.5)) && !flyerNear) jumpBuf = 0.1
    } else if (enemies.some((e) => e.kind === 'flyer' && e.x - hero.x > 14 && e.x - hero.x < 34)) {
      jumpBuf = 0.1
    }
  }

  /* ---------- drawing ---------- */

  const sx = (x) => (x - cam) * s
  const sy = (alt) => floorY - alt * s

  function blit(a, x, y, alpha = 1) {
    if (alpha !== 1) ctx.globalAlpha = alpha
    ctx.drawImage(a.c, Math.round((x - a.pad) * dpr) / dpr, Math.round((y - a.pad) * dpr) / dpr, a.w, a.h)
    if (alpha !== 1) ctx.globalAlpha = 1
  }

  function drawSky() {
    const g = ctx.createLinearGradient(0, 0, 0, floorY)
    g.addColorStop(0, '#02050c')
    g.addColorStop(0.7, '#04101a')
    g.addColorStop(1, '#0a2130')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, floorY)

    // A ringed planet, so far off it barely drifts.
    const px = w * 0.74 - ((cam * s * 0.012) % (w * 1.6))
    const py = floorY * 0.3
    const pr = Math.min(w, h) * 0.085
    ctx.strokeStyle = 'rgba(183,236,255,.2)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(px, py, pr, 0, TAU)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(183,236,255,.11)'
    ctx.beginPath()
    ctx.ellipse(px, py, pr * 1.8, pr * 0.36, -0.35, 0, TAU)
    ctx.stroke()
    ctx.fillStyle = 'rgba(183,236,255,.035)'
    ctx.beginPath()
    ctx.arc(px, py, pr, 0, TAU)
    ctx.fill()

    for (const l of stars) {
      const span = w + 40
      for (const st of l.list) {
        const x = ((((st.x * span - cam * s * l.depth) % span) + span) % span) - 20
        const y = st.y * floorY
        const tw = reduced ? 0.85 : 0.7 + 0.3 * Math.sin(time * 1.7 + st.tw)
        ctx.globalAlpha = l.a * tw
        ctx.fillStyle = st.warm ? PAL.g : l.depth < 0.1 ? PAL.s : ICE
        const z = l.size * (s > 3 ? 1.5 : 1)
        ctx.fillRect(Math.round(x), Math.round(y), z, z)
        if (l.depth > 0.3) {
          ctx.globalAlpha = l.a * tw * 0.35
          ctx.fillRect(Math.round(x) - z * 1.5, Math.round(y) + z * 0.25, z * 4, z * 0.5)
          ctx.fillRect(Math.round(x) + z * 0.25, Math.round(y) - z * 1.5, z * 0.5, z * 4)
        }
      }
    }
    ctx.globalAlpha = 1

    // Two far horizons of low hills, each moving at its own pace.
    for (const r of ridges) {
      const off = cam * r.depth
      ctx.beginPath()
      for (let x = -6; x <= w + 6; x += 6) {
        const u = x / s + off
        const y = Math.sin(u * r.k[0] + r.p[0]) * 0.55 + Math.sin(u * r.k[1] + r.p[1]) * 0.3 + Math.sin(u * r.k[2] + r.p[2]) * 0.15
        ctx.lineTo(x, floorY - (0.55 + y * 0.45) * r.height * s)
      }
      ctx.strokeStyle = `rgba(127,182,204,${r.a})`
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.lineTo(w + 6, floorY)
      ctx.closePath()
      ctx.fillStyle = r.depth < 0.1 ? '#06141f' : '#071926'
      ctx.fill()
    }
  }

  function drawFloor() {
    const g = ctx.createLinearGradient(0, floorY, 0, h)
    g.addColorStop(0, '#0a2231')
    g.addColorStop(0.5, '#04101a')
    g.addColorStop(1, '#02050c')
    ctx.fillStyle = g
    ctx.fillRect(0, floorY, w, h - floorY)

    // Tron floor: lines run toward a vanishing point and slide past with the walk.
    const depth = h - floorY
    const tile = 16 * s
    const vx = w * 0.5
    const spread = 3.2
    const off = (((cam * s) % tile) + tile) % tile
    ctx.lineWidth = 1
    ctx.strokeStyle = 'rgba(183,236,255,.13)'
    ctx.beginPath()
    const reach = (w * 0.5 * (spread - 1)) / spread + w * 0.5
    for (let x = -off - Math.ceil(reach / tile) * tile; x < w + reach; x += tile) {
      ctx.moveTo(x, floorY)
      ctx.lineTo(vx + (x - vx) * spread, h)
    }
    ctx.stroke()
    for (let i = 1; i <= 9; i++) {
      const t = i / 9
      const y = floorY + depth * t * t
      ctx.strokeStyle = `rgba(183,236,255,${0.2 * (1 - t * 0.7)})`
      ctx.beginPath()
      ctx.moveTo(0, Math.round(y) + 0.5)
      ctx.lineTo(w, Math.round(y) + 0.5)
      ctx.stroke()
    }
    // The rail the hero runs on.
    ctx.fillStyle = 'rgba(183,236,255,.16)'
    ctx.fillRect(0, floorY - 2, w, 5)
    ctx.fillStyle = PAL.w
    ctx.fillRect(0, floorY, w, 1)
    ctx.fillStyle = ICE
    for (let x = -off; x < w; x += tile) ctx.fillRect(Math.round(x), floorY + 1, 1, Math.max(3, s * 1.5))
  }

  function drawClouds() {
    for (const c of clouds) {
      const x = sx(c.x)
      if (x > w + 10 || x + c.w * s < -10) continue
      const y = sy(CLOUD_ALT) - CLOUD_TOP * s
      for (let i = 0; i < c.n; i++) blit(art.cloud, x + i * CLOUD_W * s, y)
      // a breath of light under each, so they read as floating
      ctx.fillStyle = 'rgba(183,236,255,.07)'
      ctx.fillRect(x + 3 * s, y + 10 * s, (c.w - 6) * s, 1)
    }
  }

  function drawEnemies() {
    for (const e of enemies) {
      const x = sx(e.x)
      if (x > w + 20 || x < -e.w * s - 20) continue
      if (e.kind === 'walker') {
        blit(art.walker[((e.t * 7) | 0) % 2], x, sy(e.alt) - 9 * s)
      } else {
        blit(art.flyer[((e.t * 9) | 0) % 2], x, sy(e.alt) - 8 * s)
      }
    }
  }

  function heroFrame() {
    if (hero.on === 'air') return hero.vy > 0 ? art.rise : art.fall
    return art.run[(Math.abs(hero.x / 5.5) | 0) % 4]
  }

  function drawHero() {
    if (phase === 'dying' || phase === 'dead') return
    const a = heroFrame()
    for (const t of trail) {
      const age = (time - t.at) / 0.22
      blit(t.rise ? art.rise : art.fall, sx(t.x), sy(t.alt) - HERO_H * s, (1 - age) * 0.16)
    }
    const x = sx(hero.x)
    const y = sy(hero.alt) - HERO_H * s
    const q = reduced ? 0 : hero.squash
    if (Math.abs(q) > 0.04) {
      // stretch on take-off, squash on landing, anchored at the feet
      const kx = 1 + q * 0.16
      const ky = 1 - q * 0.2
      ctx.save()
      ctx.translate(x + 6 * s, y + HERO_H * s)
      ctx.scale(kx, ky)
      ctx.drawImage(a.c, -6 * s - a.pad, -HERO_H * s - a.pad, a.w, a.h)
      ctx.restore()
    } else {
      blit(a, x, y)
    }
    // a small shadow on whatever is below
    const below = hero.alt >= CLOUD_ALT && cloudUnder(hero.x) ? CLOUD_ALT : 0
    const gap = clamp((hero.alt - below) / 50, 0, 1)
    ctx.fillStyle = `rgba(183,236,255,${0.28 * (1 - gap * 0.75)})`
    const sw = (8 - gap * 4) * s
    ctx.fillRect(Math.round(x + 6 * s - sw / 2), sy(below) + (below ? 0 : 2), Math.round(sw), 1)
  }

  function drawParts() {
    for (const p of parts) {
      ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1)
      ctx.fillStyle = p.col
      const z = Math.max(1, Math.round(p.size * s))
      ctx.fillRect(Math.round(sx(p.x)), Math.round(sy(p.alt)) - z, z, z)
    }
    ctx.globalAlpha = 1
  }

  function drawBanner() {
    if (!banner || quiet) return
    const k = banner.t / banner.life
    const a = clamp(Math.min(banner.t / 0.15, (1 - k) / 0.25), 0, 1)
    const blink = banner.warn && !reduced ? (Math.sin(banner.t * 16) > -0.2 ? 1 : 0.25) : 1
    const size = Math.round(clamp(w * 0.075, 22, 46))
    ctx.font = `${size}px Silkscreen, ui-monospace, monospace`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.globalAlpha = a * blink
    ctx.fillStyle = PAL.w
    ctx.shadowColor = 'rgba(183,236,255,.6)'
    ctx.shadowBlur = 14
    ctx.fillText(banner.text, w / 2, floorY * 0.34)
    ctx.shadowBlur = 0
    ctx.globalAlpha = 1
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.save()
    if (shake > 0) {
      const m = shake * 14
      ctx.translate(rand(-m, m), rand(-m, m))
    }
    drawSky()
    if (danger > 0.01) {
      // the sky warms as the swarm closes in
      const g = ctx.createLinearGradient(0, 0, 0, floorY)
      g.addColorStop(0, 'rgba(255,79,216,0)')
      g.addColorStop(1, `rgba(255,79,216,${0.16 * danger})`)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, floorY)
    }
    drawFloor()
    drawClouds()
    drawEnemies()
    drawHero()
    drawParts()
    ctx.restore()
    drawBanner()
    if (flash > 0.01) {
      ctx.fillStyle = `rgba(231,248,255,${flash * 0.35})`
      ctx.fillRect(0, 0, w, h)
    }
  }

  /* ---------- loop ---------- */

  function setTimer() {
    if (!timerEl) return
    timerEl.textContent = formatTime(clock)
    const hot = phase === 'play' && (swarm || clock <= 10)
    timerEl.style.color = hot ? 'var(--p-hi)' : ''
    timerEl.style.opacity = hot && !reduced && ((time * 2) | 0) % 2 ? '0.45' : ''
  }

  function update(dt) {
    time += dt
    if (phase === 'play') {
      if (!swarm) {
        clock -= dt
        const ceil = Math.ceil(clock)
        if (ceil !== lastCeil && ceil <= 10 && ceil >= 1 && !peek) sound?.tick(ceil)
        lastCeil = ceil
        if (clock <= 0) {
          clock = 0
          if (!peek) startSwarm()
          else clock = DURATION
        }
      }
      stepHero(dt)
      const ahead = stepEnemies(dt)
      if (phase === 'play' && !swarm) {
        // one on screen at a time: wait until the last one is behind the hero
        if (ahead === 0) spawnIn -= dt
        if (spawnIn <= 0 && clock > 1.5) {
          spawnNormal()
          spawnIn = rand(0.5, 1.3) / pace
        }
      }
      if (peek) autopilot()
      else {
        const hit = collide()
        if (hit) die(hit)
      }
      const target = swarm ? 1 : clock <= 10 ? (10 - clock) / 14 : 0
      danger += (target - danger) * (1 - Math.exp(-dt * 3))
    } else if (phase === 'dying') {
      dying += dt
      // the world coasts to a stop
      for (const e of enemies) {
        e.t += dt * 0.4
      }
      if (dying > 0.75) {
        phase = 'dead'
        const btn = startEl()
        if (btn) {
          btn.hidden = false
          btn.textContent = 'Start'
        }
      }
    }
    stepParts(dt)
    if (banner && (banner.t += dt) > banner.life) banner = null
    shake = Math.max(0, shake - dt)
    flash *= Math.exp(-dt * 9)
    if (phase !== 'play') danger *= Math.exp(-dt * 2)
    setTimer()
  }

  function tick(now) {
    raf = requestAnimationFrame(tick)
    const dt = clamp((now - last) / 1000, 0, 0.033)
    last = now
    if (still) return
    const paused = !quiet && (!isLive() || promptOpen())
    if (!paused) {
      // two small steps keep landings exact at low frame rates
      update(dt / 2)
      update(dt / 2)
    }
    draw()
  }

  function begin() {
    unlock()
    resetWorld()
    phase = 'play'
    const btn = startEl()
    if (btn) btn.hidden = true
    sound?.start()
    setTimer()
  }

  function poseStill() {
    resetWorld()
    phase = 'play'
    time = 2
    hero.x = 400
    cam = hero.x - heroSX / s
    hero.alt = CLOUD_ALT + 5
    hero.vy = 60
    hero.on = 'air'
    clouds = [
      { x: hero.x - 62, n: 1, w: CLOUD_W },
      { x: hero.x + 24, n: 2, w: CLOUD_W * 2 },
      { x: hero.x + 108, n: 1, w: CLOUD_W },
    ]
    enemies = []
    addEnemy('walker', hero.x + 4)
    addEnemy('flyer', hero.x + 82)
    enemies[1].alt = CLOUD_ALT + 4
    trail = [
      { x: hero.x - 9, alt: CLOUD_ALT - 12, at: time - 0.12, rise: true },
      { x: hero.x - 4.5, alt: CLOUD_ALT - 3, at: time - 0.06, rise: true },
    ]
    draw()
  }

  function onPointer(e) {
    if (e.button) return
    unlock()
    if (promptOpen()) return
    if (phase === 'play') {
      e.preventDefault()
      pressJump()
    }
  }

  function onKey(e) {
    if (e.code !== 'Space' && e.code !== 'Enter' && e.code !== 'ArrowUp') return
    if (e.repeat || promptOpen()) return
    e.preventDefault()
    if (phase === 'play') pressJump()
    else if ((phase === 'ready' || phase === 'dead') && !quiet) startEl()?.click()
  }

  if (!quiet) window.addEventListener('playground-start', begin)
  if (!peek) {
    canvas.addEventListener('pointerdown', onPointer)
    window.addEventListener('keydown', onKey)
  }

  // read-only view of the game for the checks in scripts/
  canvas.__runner = () => ({ phase, clock, wave, swarm: !!swarm, hero: { ...hero }, enemies: enemies.map((e) => ({ kind: e.kind, x: e.x, alt: e.alt })), clouds: clouds.map((c) => ({ x: c.x, w: c.w })), sound: sound?.state() })

  const ro = observeFrame(frame, () => {
    const changed = layout()
    if (still) poseStill()
    else if (changed && phase !== 'play') {
      if (phase === 'ready') resetWorld()
      draw()
    }
  })
  layout()
  resetWorld()
  if (still) poseStill()
  else if (peek) {
    phase = 'play'
    spawnIn = 0.6
  }
  draw()
  // Silkscreen may arrive after the first frame
  document.fonts?.load?.('20px Silkscreen').catch(() => {})
  last = performance.now()
  raf = requestAnimationFrame(tick)

  return () => {
    cancelAnimationFrame(raf)
    ro.disconnect()
    sound?.stop()
    canvas.removeEventListener('pointerdown', onPointer)
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('playground-start', begin)
  }
}
