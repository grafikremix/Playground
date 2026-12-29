// Idea 14: Honor Bound. Board, camera, touch and menus.
// The game lives in honor-bound/rules.js; this file shows it and asks for it.

import { taptic } from '../lib/haptics.js'
import { unlock } from '../lib/audio.js'
import { isLive } from '../lib/play.js'
import { fitCanvas, watchFrame } from '../lib/canvas.js'
import { FACTIONS, FACTION_IDS, CLASS, CLASSES, TERRAIN, OUTPOSTS, TREE, DEEDS, LANDS, SEASONS, LEVELS } from './honor-bound/data.js'
import * as R from './honor-bound/rules.js'
import { nextAction } from './honor-bound/ai.js'
import { HW, HH, LIFT, stamp, tileSprite, treeSprite, peakSprite, outpostSprite, troopSprite, emblem } from './honor-bound/art.js'
import { drawDuel, duelLength } from './honor-bound/duel.js'
import { createSound } from './honor-bound/sound.js'

const SAVE = 'playground-honor-bound-save'
const PREFS = 'playground-honor-bound-prefs'
const TAU = Math.PI * 2
const HI = '#e7f8ff'
const ICE = '#b7ecff'
const HOT = '#ff4fd8'
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const lerp = (a, b, t) => a + (b - a) * t
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

const ICON = {
  gold: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.6"/><path d="M8 5v6"/></svg>',
  honor: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8l1.8 4.3 4.6.4-3.5 3 1 4.6L8 11.700l-3.900 2.400 1-4.600-3.500-3 4.600-.400z"/></svg>',
  army: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2.500h10V8L8 13.800 3 8z"/></svg>',
}

const read = (k) => {
  try {
    return JSON.parse(localStorage.getItem(k))
  } catch {
    return null
  }
}
const write = (k, v) => {
  try {
    if (v == null) localStorage.removeItem(k)
    else localStorage.setItem(k, JSON.stringify(v))
  } catch {
    /* private mode */
  }
}

export function mount(stage, { still, peek } = {}) {
  const demo = still || peek
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { alpha: false })
  stage.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;'
  canvas.style.cssText = `position:absolute;left:0;top:0;display:block;touch-action:none;${peek ? 'pointer-events:none;' : ''}-webkit-user-select:none;user-select:none;`
  stage.replaceChildren(canvas)
  const frame = stage.closest('.stage-frame') || stage
  const sound = demo ? null : createSound()
  const fx = (...a) => sound?.fx(...a)

  let ui = null
  if (!demo) {
    ui = document.createElement('div')
    ui.className = 'hb'
    ui.innerHTML = `
      <div class="hb-top" data-top hidden></div>
      <div class="hb-toasts" data-toasts aria-live="polite"></div>
      <div class="hb-dock" data-dock hidden>
        <div class="hb-card" data-card></div>
        <div class="hb-bar">
          <div class="hb-stats" data-stats></div>
          <div class="hb-acts">
            <button type="button" data-do="skills">Skills<i data-pip hidden></i></button>
            <button type="button" data-do="next">Next<i data-idle hidden></i></button>
            <button type="button" class="hb-go" data-do="end">End turn</button>
          </div>
        </div>
      </div>
      <div class="hb-sheet" data-sheet hidden></div>`
    stage.append(ui)
  }
  const $ = (s) => ui?.querySelector(s)

  let w = 1
  let h = 1
  let dpr = 1
  let S = null
  let me = 0
  let view = [] // what is drawn: troops with smooth positions
  let seen = null // tiles the player can see right now
  let sel = null
  let far = null // reach of the selected troop
  let threat = new Map()
  let plan = null // { d, stand, f }
  let gate = null
  let look = null
  let undo = null
  let busy = false
  let alive = true
  let run = 0 // bumps when a new war starts, so old turns stop
  let duel = null
  let duelNames = null
  let floats = []
  let sparks = []
  let flags = new Map()
  let hurry = false
  let time = 0
  let last = performance.now()
  let raf = 0
  let spriteKey = ''
  let tiles = {}
  let trees = []
  let peaks = []
  let posts = {}
  let troops = {}
  const cam = { x: 0, y: 0, z: 1, tx: 0, ty: 0, tz: 1 }
  const prefs = { f: 'japan', land: 'any', rivals: 1, level: 'knight', scenes: true, ...(read(PREFS) || {}) }
  if (!FACTIONS[prefs.f]) prefs.f = 'japan'

  /* ---------- space ---------- */

  const wx = (x, y) => (x - y) * HW
  const wy = (x, y) => (x + y) * HH
  const liftAt = (x, y) => {
    const X = clamp(Math.round(x), 0, S.n - 1)
    const Y = clamp(Math.round(y), 0, S.n - 1)
    const t = S.t[R.at(S, X, Y)]
    return R.season(S) === 3 && t === 'river' ? -2 : LIFT[t] + (t === 'mountain' ? 9 : 0)
  }
  const toScreen = (X, Y) => [(X - cam.x) * cam.z + w / 2, (Y - cam.y) * cam.z + midY()]
  const midY = () => (demo ? h / 2 : h * 0.46)
  const toWorld = (sx, sy) => [(sx - w / 2) / cam.z + cam.x, (sy - midY()) / cam.z + cam.y]

  function fitZoom() {
    return clamp(Math.min(w / (S.n * HW * 2 + 40), (h - (demo ? 0 : 230)) / (S.n * HH * 2 + 60)), 0.3, 2.4)
  }
  const homeZoom = () => clamp(Math.max(fitZoom(), w < 600 ? 1.2 : 1.5), 0.4, 2.2)
  function clampCam() {
    const span = S.n * HW
    cam.tx = clamp(cam.tx, -span, span)
    cam.ty = clamp(cam.ty, -20, S.n * HH * 2 + 20)
    cam.tz = clamp(cam.tz, Math.min(fitZoom(), 0.9) * 0.95, 2.6)
  }
  function focus(x, y, z) {
    // lean toward the middle of the map, so a corner never fills the screen with nothing
    cam.tx = wx(x, y) * 0.86
    cam.ty = lerp(wy(x, y), (S.n - 1) * HH, 0.16) - 8
    if (z) cam.tz = z
    clampCam()
  }

  /* ---------- sprites ---------- */

  function makeSprites() {
    if (!S) return
    const winter = R.season(S) === 3
    const key = `${S.seed}:${dpr}:${R.season(S)}`
    if (key === spriteKey) return
    const first = spriteKey.split(':').slice(0, 2).join() !== key.split(':').slice(0, 2).join()
    spriteKey = key
    const q = Math.min(3.4, dpr * 1.7)
    tiles = {}
    for (const t of Object.keys(TERRAIN)) tiles[t] = [0, 1, 2].map((v) => tileSprite(t, v, q, winter))
    trees = [0, 1, 2, 3].map((v) => treeSprite(v, q, R.season(S)))
    if (!first) return
    peaks = [0, 1, 2, 3].map((v) => peakSprite(v, q))
    posts = {}
    for (const type of Object.keys(OUTPOSTS)) posts[type] = [null, ...S.sides.map((s) => FACTIONS[s.f].color)].map((c) => outpostSprite(type, c, q))
    troops = {}
    for (const s of S.sides) {
      troops[s.f] = {}
      for (const c of CLASSES) troops[s.f][c] = troopSprite(s.f, c, q)
      if (s.f === 'vikings') troops[s.f].ship = troopSprite(s.f, 'champion', q, { afloat: true })
    }
  }
  const spriteFor = (v, t) => {
    const f = S.sides[v.side].f
    const wet = t === 'water' || (t === 'river' && R.season(S) !== 3)
    return f === 'vikings' && v.cls === 'champion' && wet ? troops[f].ship : troops[f][v.cls]
  }

  /* ---------- what is on show ---------- */

  function sync() {
    const old = new Map(view.map((v) => [v.id, v]))
    view = S.units.map((u) => {
      const o = old.get(u.id)
      return { ...o, id: u.id, side: u.side, cls: u.cls, x: u.x, y: u.y, hp: u.hp, vet: u.vet, done: u.acted && u.side === S.cur, a: 1, flip: o ? o.flip : u.x - u.y > 0, bump: null }
    })
    seen = demo ? null : R.sight(S, me)
  }
  const visible = (x, y) => !seen || S.over || !!seen[R.at(S, Math.round(x), Math.round(y))]
  const known = (i) => demo || S.over || S.sides[me].seen[i]
  const viewOf = (id) => view.find((v) => v.id === id)

  function float(x, y, text, color = HI, size = 15) {
    floats.push({ x, y, text, color, size, t: 0 })
  }
  function burst(x, y, color, n = 16) {
    if (reduced) n = 5
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU
      const v = 14 + Math.random() * 46
      sparks.push({ x: wx(x, y), y: wy(x, y) - liftAt(x, y) - 14, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7 - 26, t: 0, life: 0.5 + Math.random() * 0.5, color: Math.random() < 0.3 ? HI : color })
    }
  }

  // Run `fn(0..1)` over `ms`, or skip through it when the player is in a hurry.
  function tween(ms, fn) {
    return new Promise((done) => {
      const t0 = performance.now()
      const token = run
      const go = () => {
        if (!alive || token !== run) return done()
        const k = clamp((performance.now() - t0) / (hurry ? ms * 0.3 : ms), 0, 1)
        fn(k)
        if (k < 1) requestAnimationFrame(go)
        else done()
      }
      go()
    })
  }

  /* ---------- telling the story of an action ---------- */

  async function perform(A) {
    const mine = S.cur === me && !demo
    const token = run
    const ev = R.act(S, A)
    const color = (side) => FACTIONS[S.sides[side].f].color
    for (const e of ev) {
      if (!alive || token !== run) return ev
      if (e.e === 'move') {
        const v = viewOf(e.u)
        if (!v || e.path.length < 2) continue
        for (let i = 1; i < e.path.length; i++) {
          const [ax, ay] = e.path[i - 1]
          const [bx, by] = e.path[i]
          const show = mine || visible(ax, ay) || visible(bx, by)
          v.flip = bx - by < ax - ay
          if (show) {
            if (!mine) focus(bx, by)
            if (i % 2) sound?.step(R.season(S) === 3)
            await tween(mine ? 105 : 125, (k) => {
              v.x = lerp(ax, bx, k)
              v.y = lerp(ay, by, k)
              v.hop = Math.sin(k * Math.PI) * 3
            })
          }
          v.x = bx
          v.y = by
          v.hop = 0
          if (mine) seen = R.sight({ ...S, units: S.units.map((u) => (u.id === e.u ? { ...u, x: bx, y: by } : u)) }, me)
        }
        if (e.ambush) {
          float(v.x, v.y, mine ? 'Ambush!' : 'Halted', HOT)
          fx('warning', 0.4)
          await tween(400, () => {})
        }
      } else if (e.e === 'fight') {
        const a = viewOf(e.a.id)
        const d = viewOf(e.d.id)
        if (!(mine || visible(e.a.x, e.a.y) || visible(e.d.x, e.d.y))) continue
        if (a) a.flip = e.d.x - e.d.y < e.a.x - e.a.y
        if (d) d.flip = e.a.x - e.a.y < e.d.x - e.d.y
        focus((e.a.x + e.d.x) / 2, (e.a.y + e.d.y) / 2)
        const shot = ['archer', 'siege'].includes(e.a.cls) || R.dist(e.a, e.d) > 1
        const first = e.first ? e.d : e.a
        const second = e.first ? e.a : e.d
        const swing = (u, when) => {
          if (u.cls === 'siege') {
            fx('explosionSmall', 0.4, { when: when + 0.25, rate: 0.8 })
          } else if (u.cls === 'archer' || (shot && u === e.a)) {
            fx('bowTwang', 0.5, { when, takes: 3 })
            fx('arrowHit', 0.5, { when: when + 0.28, takes: 3 })
          } else {
            fx('swordClash', 0.42, { when: when + 0.18, takes: 4, rate: 0.9 + Math.random() * 0.2 })
          }
        }
        if (prefs.scenes && !demo) {
          duelNames = [e.a, e.d].map((u) => ({ f: S.sides[u.side].f, name: R.def(S.sides[u.side].f, u.cls).name }))
          duel = { e, t: 0, s: [spriteFor(e.a, e.ter[0]), spriteFor(e.d, e.ter[1])] }
          swing(first, 0.4)
          if (e.back && (e.first ? e.ahp > 0 : e.dhp > 0)) swing(second, 1.12)
          if (e.ahp <= 0 || e.dhp <= 0) fx('bodyFall', 0.5, { when: e.dhp <= 0 && !e.first ? 0.75 : 1.4 })
          const len = duelLength(e)
          await tween(len * 1000, (k) => duel && (duel.t = k * len))
          duel = null
        } else {
          swing(first, 0)
          await tween(300, (k) => {
            if (a) a.bump = [(e.d.x - e.a.x) * Math.sin(k * Math.PI) * 0.3, (e.d.y - e.a.y) * Math.sin(k * Math.PI) * 0.3]
          })
        }
        if (!demo) {
          if (e.out) float(e.d.x, e.d.y, `-${e.out}`, HOT)
          if (e.into) float(e.a.x, e.a.y, `-${e.into}`, HOT)
        }
        if (a) a.hp = e.ahp
        if (d) d.hp = e.dhp
        for (const [v, hp, u] of [[a, e.ahp, e.a], [d, e.dhp, e.d]]) {
          if (hp <= 0 && v) {
            burst(u.x, u.y, color(u.side), 26)
            view.splice(view.indexOf(v), 1)
          }
        }
        taptic(e.dhp <= 0 ? 24 : 12)
        await tween(prefs.scenes ? 120 : 260, () => {})
      } else if (e.e === 'splash') {
        const v = viewOf(e.u)
        if (visible(e.x, e.y)) {
          float(e.x, e.y, `-${e.v}`, HOT)
          burst(e.x, e.y, HI, 6)
        }
        if (v) v.hp -= e.v
      } else if (e.e === 'capture' || e.e === 'contest') {
        const o = S.outposts.find((p) => p.id === e.o)
        if (mine || visible(e.x, e.y)) {
          flags.set(e.o, 0)
          fx(e.e === 'capture' ? 'unlock' : 'thud', 0.5)
          float(e.x, e.y, e.e === 'capture' ? (mine ? `${OUTPOSTS[o.type].name} taken` : 'Taken') : 'Under siege', color(e.side), 13)
          burst(e.x, e.y, color(e.side), 12)
          await tween(mine ? 340 : 420, (k) => flags.set(e.o, k))
          if (e.e === 'capture' && !mine && e.from === me && !demo) toast(`${OUTPOSTS[o.type].name} lost`, 'The enemy holds it now.', color(e.side))
        }
      } else if (e.e === 'recruit') {
        if (mine || visible(e.x, e.y)) {
          sync()
          const v = viewOf(e.u)
          fx('equip', 0.5)
          await tween(260, (k) => v && ((v.a = k), (v.hop = (1 - k) * 16)))
        }
      } else if (e.e === 'heal') {
        const v = viewOf(e.u)
        if (v && !demo && visible(v.x, v.y)) float(v.x, v.y, `+${e.v}`, '#7dffea', 12)
      } else if (e.e === 'gold') {
        if (e.side === me && !demo) {
          float(e.x, e.y, `+${e.v} gold`, '#ffe08a', 12)
          fx('coinBag', 0.4)
        }
      } else if (e.e === 'vet') {
        if (visible(e.x, e.y)) float(e.x, e.y, 'Veteran', '#ffe08a', 13)
      } else if (e.e === 'again') {
        if (mine) float(e.x, e.y, 'Again!', '#ffe08a', 13)
      } else if (e.e === 'deed') {
        if (e.side === me && !demo) {
          toast(DEEDS[e.id][0], `${DEEDS[e.id][1]}. +1 honor`, '#ffe08a')
          fx('achievement', 0.5)
        }
      } else if (e.e === 'favor') {
        if (e.side === me && !demo) {
          toast('The shrines answer', '+1 honor', '#ffe08a')
          fx('harp', 0.4)
        }
      } else if (e.e === 'fallen') {
        if (!demo && S.sides.length > 2) toast(`${FACTIONS[S.sides[e.side].f].banner} has fallen`, 'Their outposts stand empty.', color(e.side))
      } else if (e.e === 'over') {
        await tween(700, () => {})
      }
    }
    if (token !== run) return ev
    makeSprites()
    sync()
    return ev
  }

  /* ---------- turns ---------- */

  async function rivals() {
    const token = run
    while (alive && token === run && !S.over && (demo || S.cur !== me)) {
      const memo = {}
      const side = S.cur
      hurry = false
      if (!demo) {
        sound?.faction(S.sides[side].f)
        banner(FACTIONS[S.sides[side].f].banner, 'moves', FACTIONS[S.sides[side].f].color)
        paint()
        await wait(260)
      }
      while (alive && token === run && !S.over && S.cur === side) {
        while (!demo && document.body.classList.contains('is-prompt') && alive) await wait(120)
        const A = nextAction(S, memo)
        const ev = await perform(A)
        if (token !== run) return
        if (demo && A.a !== 'end') await wait(A.a === 'attack' ? 420 : 160)
        else if (!ev.length || !['move', 'attack'].includes(A.a)) await wait(0)
        // the player may have been wiped out
        if (!demo && !S.sides[me].alive) return finish()
      }
      if (!demo && S.cur === me) break
    }
    if (!alive || token !== run) return
    if (S.over && !demo) return finish()
    if (S.over && demo) {
      await wait(1600)
      if (alive && token === run) startDemo()
      return
    }
    beginTurn()
  }

  function beginTurn() {
    hurry = false
    busy = false
    sound?.faction(S.sides[me].f)
    const close = S.units.some((u) => u.side === me && S.units.some((v) => v.side !== me && seen?.[R.at(S, v.x, v.y)] && R.dist(u, v) <= 4))
    sound?.tense(close ? 1 : 0)
    const s = R.season(S)
    const fresh = S.turn > 1 && (S.turn - 1) % 3 === 0
    banner(fresh ? SEASONS[s].name : `Turn ${S.turn}`, fresh ? SEASONS[s].note : `+${R.incomeOf(S, me)} gold`, FACTIONS[S.sides[me].f].color)
    if (S.turn > 1) fx('coin', 0.35)
    const u = S.units.find((v) => v.side === me)
    if (u) focus(u.x, u.y)
    save()
    paint()
  }

  async function endTurn() {
    if (busy || !S || S.cur !== me || S.over) return
    clearPick()
    busy = true
    sound?.horn()
    fx('confirm', 0.35)
    await perform({ a: 'end' })
    save()
    paint()
    if (S.over) return finish()
    if (S.cur === me) beginTurn()
    else rivals()
  }

  const save = () => !demo && S && !S.over && S.cur === me && write(SAVE, S)

  function finish() {
    busy = true
    write(SAVE, null)
    sync()
    paint()
    const won = S.over?.winner === me
    fx(won ? 'victory' : 'lose', 0.7)
    sound?.tense(0)
    setTimeout(() => alive && showEnd(won), 900)
  }

  /* ---------- the player's hand ---------- */

  function clearPick() {
    sel = far = plan = gate = look = null
    threat = new Map()
  }

  function pickTroop(u) {
    clearPick()
    sel = u
    const vis = R.sight(S, me)
    far = R.reach(S, u, { vis, budget: u.moved ? 0 : u.slip ? Math.ceil(R.moveOf(S, u) / 2) : undefined })
    if (!u.acted && !u.slip) {
      const still2 = u.cls === 'siege' && !R.sum(S, me, 'roll')
      for (const e of S.units) {
        if (e.side === me || !vis[R.at(S, e.x, e.y)]) continue
        let best = null
        for (let i = 0; i < S.n * S.n; i++) {
          if (!far.free(i)) continue
          const x = i % S.n
          const y = (i / S.n) | 0
          const here = x === u.x && y === u.y
          if ((u.moved || still2) && !here) continue
          if (!R.canHit(S, u, e, x, y)) continue
          const f = R.forecast(S, u, e, x, y, here ? u.steps : far.path(i).length - 1)
          const s = f.out * 1.2 - f.into + (f.dhp <= 0 ? 40 : 0) + TERRAIN[S.t[i]].def * 12 - far.cost[i] * 0.2
          if (!best || s > best.s) best = { s, i, f, d: e, x, y, here }
        }
        if (best) threat.set(e.id, best)
      }
    }
    fx('select', 0.35)
    taptic(6)
  }

  const canCapture = (u) => {
    const o = u && R.outpostAt(S, u.x, u.y)
    return o && o.owner !== me && u.cls !== 'siege' && !u.acted && !u.slip ? o : null
  }

  async function moveTo(i) {
    const u = sel
    const path = far.path(i)
    const before = JSON.stringify(S)
    busy = true
    plan = null
    paint()
    const ev = await perform({ a: 'move', u: u.id, path })
    busy = false
    if (S.over) return false
    const e = ev[0]
    undo = !e.ambush && !e.fresh && !ev.some((x) => x.e === 'deed') ? before : null
    save()
    const v = R.byId(S, u.id)
    if (!v) return false
    if (v.acted) {
      undo = null
      clearPick()
      paint()
      return false
    }
    pickTroop(v)
    if (!threat.size && !canCapture(v)) {
      // Nothing left to decide, unless it can be taken back
      if (!undo) {
        R.act(S, { a: 'wait', u: v.id })
        sync()
        save()
        clearPick()
      }
    }
    paint()
    return !e.ambush
  }

  async function strike() {
    const p = plan
    const u = sel
    if (!p || !u || busy) return
    if (!p.here) {
      const ok = await moveTo(p.i)
      if (!ok) return
      const n = R.byId(S, u.id)
      const d = R.byId(S, p.d.id)
      if (!n || !d || !R.canHit(S, n, d)) return
    }
    undo = null
    busy = true
    hurry = false
    plan = null
    const id = u.id
    paint()
    await perform({ a: 'attack', u: id, d: p.d.id })
    busy = false
    after(id)
  }

  function after(id) {
    if (S.over || !S.sides[me].alive) return finish()
    save()
    clearPick()
    const u = R.byId(S, id)
    if (u && !u.acted) pickTroop(u)
    paint()
  }

  async function capture() {
    const u = sel
    if (!canCapture(u) || busy) return
    undo = null
    busy = true
    const id = u.id
    clearPick()
    paint()
    await perform({ a: 'capture', u: id })
    busy = false
    after(id)
  }

  function takeBack() {
    if (!undo) return
    const id = sel?.id
    S = JSON.parse(undo)
    undo = null
    sync()
    fx('cancel', 0.35)
    const u = R.byId(S, id)
    if (u) pickTroop(u)
    save()
    paint()
  }

  const gates = () => R.owned(S, me).filter((o) => R.canMuster(o, 'spear') && o.fresh !== S.turn && !R.unitAt(S, o.x, o.y))
  const idle = () => S.units.filter((u) => u.side === me && !u.acted)

  let cycle = 0
  function next() {
    if (busy || S.cur !== me) return
    const list = [...idle()]
    const room = R.armySize(S, me) < R.armyCap(S, me)
    const cheap = Math.min(...S.sides[me].unlocked.map((c) => R.costOf(S, me, c)))
    if (room && S.sides[me].gold >= cheap) list.push(...gates())
    if (!list.length) {
      card(`<p class="hb-tip">Everyone has moved. End the turn.</p>`)
      return
    }
    const x = list[cycle++ % list.length]
    if (x.cls) pickTroop(x)
    else {
      clearPick()
      gate = x
      fx('select', 0.35)
    }
    focus(x.x, x.y)
    paint()
  }

  function pickAt(sx, sy) {
    // Bodies stand taller than their tile, so try those first
    let hit = null
    let near = 1e9
    for (const v of view) {
      if (!visible(v.x, v.y)) continue
      const [X, Y] = toScreen(wx(v.x, v.y), wy(v.x, v.y) - liftAt(v.x, v.y) - 13)
      const d = Math.hypot((sx - X) / 1.05, (sy - Y) / 1.25)
      if (d < 21 * Math.max(cam.z, 0.9) && d < near) {
        near = d
        hit = v
      }
    }
    const [X, Y] = toWorld(sx, sy)
    let tile = null
    let bd = 1e9
    for (let y = 0; y < S.n; y++) {
      for (let x = 0; x < S.n; x++) {
        const dx = Math.abs(X - wx(x, y)) / HW
        const dy = Math.abs(Y - (wy(x, y) - LIFT[S.t[R.at(S, x, y)]])) / HH
        if (dx + dy < 1.05 && dx + dy < bd) {
          bd = dx + dy
          tile = { x, y }
        }
      }
    }
    return { hit, tile, bd }
  }

  function tapBoard(sx, sy) {
    if (!S || !isLive()) return
    if (busy) {
      hurry = true
      return
    }
    if (S.cur !== me || S.over) return
    let { hit, tile, bd } = pickAt(sx, sy)
    // A lit tile under the finger beats a body leaning over it
    const ti = tile ? R.at(S, tile.x, tile.y) : -1
    if (sel && !sel.moved && tile && bd < 0.62 && far?.free(ti) && !(tile.x === sel.x && tile.y === sel.y) && hit && (hit.x !== tile.x || hit.y !== tile.y) && !threat.has(hit.id)) hit = null
    if (hit) tile = { x: hit.x, y: hit.y }
    if (!tile) {
      clearPick()
      return paint()
    }
    const i = R.at(S, tile.x, tile.y)
    const u = visible(tile.x, tile.y) ? R.unitAt(S, tile.x, tile.y) : null
    if (sel && u && threat.has(u.id)) {
      if (plan?.d.id === u.id) return strike()
      plan = threat.get(u.id)
      look = null
      fx('swordDraw', 0.3)
      return paint()
    }
    if (u && u.side === me) {
      if (sel === u && canCapture(u)) return capture()
      if (sel === u) {
        clearPick()
        fx('cancel', 0.25)
        return paint()
      }
      // Tap again on someone finished just shows who they are
      pickTroop(u)
      return paint()
    }
    if (sel && !sel.moved && far?.free(i) && !u) {
      return moveTo(i)
    }
    const o = R.outpostAt(S, tile.x, tile.y)
    clearPick()
    if (known(i)) {
      if (o && o.owner === me && !u && R.canMuster(o, 'spear')) {
        gate = o
        fx('menuOpen', 0.3)
        paint()
        if (o.fresh !== S.turn) showMuster(o)
        return
      }
      look = { ...tile, u }
      if (u) {
        // show where they could strike
        const r = R.reach(S, u, {})
        look.r = r
      }
      fx('tick', 0.3)
    }
    paint()
  }

  /* ---------- words on screen ---------- */

  const swatch = (c) => `style="--c:${c}"`
  const card = (html) => ui && ($('[data-card]').innerHTML = html)

  function toast(title, text, color) {
    if (!ui) return
    const el = document.createElement('div')
    el.className = 'hb-toast'
    el.style.setProperty('--c', color)
    el.innerHTML = `<b>${title}</b><span>${text}</span>`
    const box = $('[data-toasts]')
    while (box.children.length > 2) box.firstChild.remove()
    box.append(el)
    setTimeout(() => el.remove(), 3400)
  }

  let mark = null
  function banner(title, text, color) {
    mark = { title, text, color, t: 0 }
  }

  const TIPS = [
    'Tap your scout, then a lit tile. Outposts pay gold.',
    'Stand on an outpost and tap Capture.',
    'Tap a village or fort you own to muster troops.',
    'Spears beat horses. Horses beat archers and blades. Blades beat spears.',
    'Deeds earn honor. Honor buys skills.',
    'High ground hits harder. Forest is good cover, and ruins horses.',
    'Lose every troop and you lose the war.',
  ]

  function troopCard(u, foe) {
    const d = R.defOf(S, u)
    const F = FACTIONS[S.sides[u.side].f]
    const [a, b] = R.rangeOf(S, u)
    const t = TERRAIN[S.t[R.at(S, u.x, u.y)]]
    return `<div class="hb-who" ${swatch(F.color)}>
      <canvas data-face="${S.sides[u.side].f}:${u.cls}" width="112" height="100"></canvas>
      <div>
        <h3>${d.name}${u.vet ? ' <em>veteran</em>' : ''}</h3>
        <p class="hb-line">${CLASS[u.cls].label} · ${u.hp} health · move ${R.moveOf(S, u)} · range ${a === b ? a : `${a}-${b}`}</p>
        <p class="hb-dim">${d.unique || CLASS[u.cls].beats}. ${foe ? '' : `On ${t.name.toLowerCase()}`}</p>
      </div></div>`.replace('.. ', '. ')
  }

  function paint() {
    if (!ui || !S) return
    const s = S.sides[me]
    $('[data-dock]').hidden = false
    const top = $('[data-top]')
    top.hidden = false
    const se = R.season(S)
    top.innerHTML = `<b>${S.name}</b><span>Turn ${S.turn} · ${SEASONS[se].name} · ${SEASONS[se].note}</span>`
    $('[data-stats]').innerHTML = `
      <span title="Gold">${ICON.gold}${s.gold}<i>+${R.incomeOf(S, me)}</i></span>
      <span title="Honor">${ICON.honor}${s.honor}</span>
      <span title="Army">${ICON.army}${R.armySize(S, me)}/${R.armyCap(S, me)}</span>`
    const ready = Object.keys(TREE).some((id) => R.skillState(S, me, id) === 'ready')
    $('[data-pip]').hidden = !ready
    const n = S.cur === me ? idle().length : 0
    $('[data-idle]').hidden = !n
    $('[data-idle]').textContent = n || ''
    const mine = S.cur === me && !busy
    ui.querySelectorAll('.hb-acts button').forEach((b) => (b.disabled = !mine))
    $('.hb-go').classList.toggle('is-lit', mine && !n)

    if (S.cur !== me && !S.over) {
      const F = FACTIONS[S.sides[S.cur].f]
      card(`<p class="hb-tip" ${swatch(F.color)}><b>${F.banner}</b> is moving. Tap the board to hurry them.</p>`)
    } else if (plan) {
      const f = plan.f
      const [A, D] = [sel, plan.d]
      const F = FACTIONS[S.sides[D.side].f]
      card(`<div class="hb-odds">
        <div ${swatch(FACTIONS[s.f].color)}><h3>${R.defOf(S, A).name}</h3><p>${A.hp} <s>→</s> <b>${f.ahp}</b></p></div>
        <div ${swatch(F.color)}><h3>${R.defOf(S, D).name}</h3><p>${D.hp} <s>→</s> <b>${f.dhp}</b></p></div>
      </div>
      <p class="hb-dim">${f.dhp <= 0 ? 'They fall.' : f.first ? 'They strike first.' : f.back ? 'They strike back.' : 'They cannot strike back.'} ${TERRAIN[S.t[R.at(S, D.x, D.y)]].name}${R.outpostAt(S, D.x, D.y) ? ', walls' : ''}.</p>
      <div class="hb-row"><button type="button" data-do="cancel">Cancel</button><button type="button" class="hb-hot" data-do="strike">${plan.here ? 'Attack' : 'Move and attack'}</button></div>`)
    } else if (sel) {
      const cap = canCapture(sel)
      const btn = []
      if (undo && sel.moved) btn.push('<button type="button" data-do="undo">Undo</button>')
      if (!sel.acted && (sel.moved || threat.size || sel.slip)) btn.push(`<button type="button" data-do="wait">${sel.slip ? 'Stay' : 'Hold'}</button>`)
      if (cap) btn.push(`<button type="button" class="hb-hot" data-do="capture">${cap.owner >= 0 && cap.siege !== me && !R.sum(S, me, 'storm') ? 'Besiege' : 'Capture'} ${OUTPOSTS[cap.type].name.toLowerCase()}</button>`)
      const say = busy ? '' : sel.acted ? 'Done for this turn.' : sel.slip ? 'May move again.' : threat.size ? 'Tap a ringed enemy to size them up.' : ''
      card(`${troopCard(sel)}${say ? `<p class="hb-dim">${say}</p>` : ''}${btn.length && !busy ? `<div class="hb-row">${btn.join('')}</div>` : ''}`)
    } else if (look) {
      const i = R.at(S, look.x, look.y)
      const t = TERRAIN[S.t[i]]
      const o = R.outpostAt(S, look.x, look.y)
      if (look.u) card(troopCard(look.u))
      else if (o) {
        const own = o.owner === me ? 'Yours' : o.owner < 0 ? 'Unclaimed' : FACTIONS[S.sides[o.owner].f].name
        card(`<h3>${OUTPOSTS[o.type].name} <em>${own}</em></h3><p class="hb-dim">Pays ${OUTPOSTS[o.type].income} a turn. ${OUTPOSTS[o.type].note}</p>`)
      } else {
        const d = Math.round(t.def * 100)
        card(`<h3>${t.name}</h3><p class="hb-dim">${d ? `${d > 0 ? '+' : ''}${d}% defence. ` : ''}${t.note}</p>`)
      }
    } else if (gate) {
      const o = gate
      card(`<h3>${OUTPOSTS[o.type].name} <em>Yours</em></h3><p class="hb-dim">${o.fresh === S.turn ? 'Just taken. It can muster next turn.' : OUTPOSTS[o.type].note}</p>${o.fresh === S.turn ? '' : '<div class="hb-row"><button type="button" class="hb-hot" data-do="muster">Muster troops</button></div>'}`)
    } else {
      const own = R.owned(S, me).length
      const k = S.turn === 1 && !own ? 0 : !own ? 1 : R.armySize(S, me) === 1 ? 2 : s.honor && !s.skills.length ? 4 : [3, 5, 6][S.turn % 3]
      card(`<p class="hb-tip">${TIPS[k]}</p>`)
    }
    faces()
  }

  // little portraits inside cards and sheets
  const faceCache = new Map()
  function faces(root = ui) {
    root.querySelectorAll('canvas[data-face]').forEach((c) => {
      const [f, cls] = c.dataset.face.split(':')
      const g = c.getContext('2d')
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.clearRect(0, 0, c.width, c.height)
      if (cls === 'mark') {
        g.translate(c.width / 2, c.height / 2)
        emblem(g, f, c.height * 0.36)
        return
      }
      const key = c.dataset.face
      if (!faceCache.has(key)) faceCache.set(key, troopSprite(f, cls, 3))
      const s = faceCache.get(key)
      stamp(g, s, c.width * 0.47, c.height * 0.9, c.height / 60)
    })
  }

  /* ---------- sheets ---------- */

  function sheet(html, cls = '') {
    const el = $('[data-sheet]')
    el.className = `hb-sheet ${cls}`
    el.innerHTML = `<div class="hb-page" role="dialog" aria-modal="true">${html}</div>`
    el.hidden = false
    faces(el)
  }
  function closeSheet() {
    const el = $('[data-sheet]')
    if (!el || el.hidden) return
    el.hidden = true
    el.innerHTML = ''
    fx('menuClose', 0.3)
  }

  function showSetup() {
    const F = FACTIONS[prefs.f]
    const saved = read(SAVE)
    const ok = saved?.v === 1 && !saved.over && FACTIONS[saved.sides?.[0]?.f]
    const uniq = CLASSES.filter((c) => F.units[c].unique)
    sheet(`
      <header class="hb-head"><h2>Honor Bound</h2><p>Eight banners. One scout each. Last army standing.</p></header>
      ${ok ? `<button type="button" class="hb-wide" data-do="resume">Continue: ${FACTIONS[saved.sides[0].f].name}, turn ${saved.turn}</button>` : ''}
      <div class="hb-banners" role="radiogroup" aria-label="Faction">
        ${FACTION_IDS.map((f) => `<button type="button" role="radio" aria-checked="${f === prefs.f}" aria-label="${FACTIONS[f].name}" class="${f === prefs.f ? 'is-on' : ''}" ${swatch(FACTIONS[f].color)} data-f="${f}"><canvas data-face="${f}:mark" width="96" height="96"></canvas></button>`).join('')}
      </div>
      <section class="hb-faction" ${swatch(F.color)}>
        <h3>${F.name}</h3>
        <p class="hb-line">${F.style}</p>
        <p class="hb-lore">${F.lore}</p>
        <p class="hb-dim"><b>${F.trait.name}</b> ${F.trait.text}</p>
        <div class="hb-uniq">${uniq.map((c) => `<div><canvas data-face="${prefs.f}:${c}" width="112" height="100"></canvas><p><b>${F.units[c].name}</b>${F.units[c].unique}</p></div>`).join('')}</div>
      </section>
      <div class="hb-opts">
        <button type="button" data-do="land"><span>Land</span><b>${prefs.land === 'any' ? 'Random' : LANDS[prefs.land].name}</b></button>
        <button type="button" data-do="rivals"><span>Rivals</span><b>${prefs.rivals}</b></button>
        <button type="button" data-do="level"><span>They play like a</span><b>${LEVELS[prefs.level].name}</b></button>
        <button type="button" data-do="scenes"><span>Battles</span><b>${prefs.scenes ? 'Scenes' : 'Quick'}</b></button>
      </div>
      <footer class="hb-foot"><button type="button" class="hb-hot hb-wide" data-do="march">March</button></footer>`, 'is-setup')
  }

  function showSkills() {
    const s = S.sides[me]
    const F = FACTIONS[s.f]
    const node = (id) => {
      const [name, text] = F.skills[id]
      const st = R.skillState(S, me, id)
      const tag = st === 'have' ? 'Learned' : `${TREE[id].cost} honor`
      return `<button type="button" class="hb-node is-${st}" data-skill="${id}" ${st === 'ready' ? '' : 'aria-disabled="true"'}><b>${name}</b><span>${text}</span><i>${tag}</i></button>`
    }
    const cost = R.tributeCost(S, me)
    sheet(`
      <header class="hb-head"><button type="button" class="hb-x" data-do="close" aria-label="Close">×</button><h2>${F.name}</h2><p>${s.honor} honor to spend. ${F.trait.name}: ${F.trait.text}</p></header>
      <div class="hb-tree" ${swatch(F.color)}>
        <div><h4>War</h4>${node('w1')}${node('w2')}${node('w3')}</div>
        <div><h4>Realm</h4>${node('r1')}${node('r2')}${node('r3')}</div>
        <div class="hb-crown">${node('crown')}</div>
      </div>
      <button type="button" class="hb-wide" data-do="tribute" ${s.gold >= cost ? '' : 'disabled'}>Buy 1 honor for ${cost} gold</button>
      <h4>Deeds: ${s.deeds.length} of ${Object.keys(DEEDS).length}, one honor each</h4>
      <ul class="hb-deeds">${Object.entries(DEEDS).map(([id, [n, t]]) => `<li class="${s.deeds.includes(id) ? 'is-on' : ''}"><b>${n}</b><span>${t}</span></li>`).join('')}</ul>`)
  }

  let gateOpen = null
  function showMuster(o) {
    gateOpen = o
    const s = S.sides[me]
    const F = FACTIONS[s.f]
    const full = R.armySize(S, me) >= R.armyCap(S, me)
    sheet(`
      <header class="hb-head"><button type="button" class="hb-x" data-do="close" aria-label="Close">×</button><h2>${OUTPOSTS[o.type].name}</h2>
      <p>${s.gold} gold. Army ${R.armySize(S, me)}/${R.armyCap(S, me)}.${full ? ' Hold more outposts to field more.' : ''}</p></header>
      <div class="hb-list" ${swatch(F.color)}>${CLASSES.map((c) => {
        const d = R.def(s.f, c)
        const have = s.unlocked.includes(c)
        const here = R.canMuster(o, c)
        const price = have ? R.costOf(S, me, c) : CLASS[c].unlock
        const can = have ? here && !full && s.gold >= price : s.gold >= price
        const tag = !have ? `Unlock ${price}` : !here ? 'Fort only' : `${price}`
        return `<button type="button" data-troop="${c}" ${can ? '' : 'aria-disabled="true"'} class="${can ? '' : 'is-off'} ${have ? '' : 'is-new'}"><canvas data-face="${s.f}:${c}" width="112" height="100"></canvas><p><b>${d.name}</b><span>${CLASS[c].label}. ${d.unique || `${CLASS[c].beats}.`}${have ? '' : ` ${here ? 'Then' : 'Forts only, then'} ${R.costOf(S, me, c)} each.`}</span></p><i>${tag}</i></button>`
      }).join('')}</div>`)
  }

  function showEnd(won) {
    const s = S.sides[me]
    const F = FACTIONS[s.f]
    const w2 = S.over ? FACTIONS[S.sides[S.over.winner].f] : null
    sheet(`
      <header class="hb-head"><canvas data-face="${won ? s.f : S.over ? S.sides[S.over.winner].f : s.f}:mark" width="160" height="160"></canvas>
      <h2>${won ? 'Honor kept' : 'Honor lost'}</h2>
      <p>${won ? `${F.banner} holds ${S.name}. ${F.lore}` : `${w2 ? w2.banner : 'Someone else'} will tell this story their way.`}</p></header>
      <dl class="hb-tally"><div><dt>Turns</dt><dd>${S.turn}</dd></div><div><dt>Defeated</dt><dd>${s.kills}</dd></div><div><dt>Lost</dt><dd>${s.lost}</dd></div><div><dt>Deeds</dt><dd>${s.deeds.length}</dd></div></dl>
      <footer class="hb-foot"><button type="button" class="hb-hot hb-wide" data-do="again">March again</button></footer>`, 'is-setup')
  }

  /* ---------- starting ---------- */

  function open(state) {
    run++
    S = state
    me = 0
    clearPick()
    undo = null
    duel = null
    floats = []
    sparks = []
    flags = new Map()
    view = []
    spriteKey = ''
    makeSprites()
    sync()
    cycle = 0
    const u = S.units.find((v) => v.side === 0)
    cam.tz = demo ? fitZoom() * 1.5 : homeZoom()
    if (u) focus(u.x, u.y)
    Object.assign(cam, { x: cam.tx, y: cam.ty, z: cam.tz * (reduced ? 1 : 0.8) })
  }

  function march() {
    write(PREFS, prefs)
    const others = FACTION_IDS.filter((f) => f !== prefs.f).sort(() => Math.random() - 0.5)
    open(R.newGame({ factions: [prefs.f, ...others.slice(0, prefs.rivals)], land: prefs.land === 'any' ? null : prefs.land, level: prefs.level }))
    closeSheet()
    sound?.music(prefs.f)
    sound?.horn()
    busy = false
    banner(S.name, `${LANDS[S.land].name}. ${LANDS[S.land].note}`, FACTIONS[prefs.f].color)
    mark.long = 1
    save()
    paint()
  }

  function startDemo() {
    const f = [...FACTION_IDS].sort(() => Math.random() - 0.5)
    const G = R.newGame({ factions: [f[0], f[1]], ai: [true, true] })
    fastForward(G, 5)
    open(G)
    rivals()
  }
  function fastForward(G, turns) {
    let memo = {}
    let n = 0
    while (!G.over && G.turn < turns && n++ < 3000) {
      const A = nextAction(G, memo)
      R.act(G, A)
      if (A.a === 'end') memo = {}
    }
  }

  function begin() {
    unlock()
    sound?.music(prefs.f)
    fx('menuOpen', 0.4)
    showSetup()
  }

  function onUi(e) {
    const b = e.target.closest('button')
    if (!b || document.body.classList.contains('is-prompt')) return
    const cycleOf = (list, v) => list[(list.indexOf(v) + 1) % list.length]
    if (b.dataset.f) {
      prefs.f = b.dataset.f
      sound?.faction(prefs.f)
      sound?.horn()
      const y = $('.hb-page').scrollTop
      showSetup()
      $('.hb-page').scrollTop = y
      $(`[data-f="${prefs.f}"]`)?.focus({ preventScroll: true })
      return
    }
    if (b.dataset.skill) {
      const id = b.dataset.skill
      if (R.skillState(S, me, id) !== 'ready' || busy || S.cur !== me) return fx('cancel', 0.3)
      undo = null
      R.act(S, { a: 'skill', id })
      fx('levelUp', 0.5)
      taptic(16)
      sync()
      save()
      const y = $('.hb-page').scrollTop
      showSkills()
      $('.hb-page').scrollTop = y
      return paint()
    }
    if (b.dataset.troop) {
      const c = b.dataset.troop
      const s = S.sides[me]
      const o = gateOpen
      if (b.classList.contains('is-off') || busy || S.cur !== me) return fx('cancel', 0.3)
      undo = null
      if (!s.unlocked.includes(c)) {
        R.act(S, { a: 'unlock', cls: c })
        fx('unlock', 0.5)
        save()
        showMuster(o)
        return paint()
      }
      closeSheet()
      busy = true
      clearPick()
      perform({ a: 'recruit', o: o.id, cls: c }).then(() => {
        busy = false
        save()
        const u = R.unitAt(S, o.x, o.y)
        if (u && !u.acted) pickTroop(u)
        paint()
      })
      return
    }
    switch (b.dataset.do) {
      case 'march': return march()
      case 'resume': {
        const s = read(SAVE)
        open(s)
        prefs.f = S.sides[0].f
        closeSheet()
        busy = false
        sound?.music(prefs.f)
        banner(S.name, `Turn ${S.turn}`, FACTIONS[prefs.f].color)
        return paint()
      }
      case 'land': prefs.land = cycleOf(['any', ...Object.keys(LANDS)], prefs.land); break
      case 'rivals': prefs.rivals = (prefs.rivals % 3) + 1; break
      case 'level': prefs.level = cycleOf(Object.keys(LEVELS), prefs.level); break
      case 'scenes': prefs.scenes = !prefs.scenes; break
      case 'again':
        fx('menuOpen', 0.4)
        return showSetup()
      case 'close': return closeSheet()
      case 'skills':
        fx('menuOpen', 0.4)
        return showSkills()
      case 'tribute':
        if (S.sides[me].gold < R.tributeCost(S, me)) return
        undo = null
        R.act(S, { a: 'tribute' })
        fx('coinBag', 0.45)
        save()
        showSkills()
        return paint()
      case 'muster': return gate && showMuster(gate)
      case 'next': return next()
      case 'end': return endTurn()
      case 'cancel':
        plan = null
        fx('cancel', 0.3)
        return paint()
      case 'strike': return strike()
      case 'capture': return capture()
      case 'undo': return takeBack()
      case 'wait':
        if (sel && !busy) {
          undo = null
          R.act(S, { a: 'wait', u: sel.id })
          fx('confirm', 0.3)
          sync()
          save()
          clearPick()
          paint()
        }
        return
      default: return
    }
    fx('select', 0.35)
    const y = $('.hb-page').scrollTop
    showSetup()
    $('.hb-page').scrollTop = y
    $(`[data-do="${b.dataset.do}"]`)?.focus({ preventScroll: true })
  }

  /* ---------- drawing ---------- */

  function plate(x, y, k, fill, line, lw = 1.2) {
    const X = wx(x, y)
    const Y = wy(x, y) - LIFT[S.t[R.at(S, x, y)]]
    ctx.beginPath()
    ctx.moveTo(X, Y - HH * k)
    ctx.lineTo(X + HW * k, Y)
    ctx.lineTo(X, Y + HH * k)
    ctx.lineTo(X - HW * k, Y)
    ctx.closePath()
    if (fill) {
      ctx.fillStyle = fill
      ctx.fill()
    }
    if (line) {
      ctx.strokeStyle = line
      ctx.lineWidth = lw
      ctx.stroke()
    }
  }

  function drawGround(x, y, i) {
    const t = S.t[i]
    const X = wx(x, y)
    const Y = wy(x, y)
    if (!known(i)) {
      ctx.fillStyle = '#030811'
      plate0(X, Y, 1)
      ctx.fill()
      ctx.strokeStyle = 'rgba(61,111,136,.28)'
      ctx.lineWidth = 0.7
      ctx.stroke()
      return
    }
    stamp(ctx, tiles[t][(x * 7 + y * 13) % 3], X, Y)
    const flow = (t === 'river' && R.season(S) !== 3) || t === 'water'
    if (flow && !reduced) {
      const L = LIFT[t]
      ctx.strokeStyle = t === 'river' ? 'rgba(125,205,255,.55)' : 'rgba(70,140,230,.4)'
      ctx.lineWidth = 0.9
      ctx.beginPath()
      for (let k = 0; k < 3; k++) {
        const p = (time * (t === 'river' ? 0.32 : 0.12) + k / 3 + ((x * 5 + y * 3) % 7) / 7) % 1
        const a = (p - 0.5) * 1.5
        const wide = 7 * (1 - Math.abs(a) * 1.1)
        if (wide <= 0) continue
        const cx = X + a * HW * 0.7
        const cy = Y - L + (k - 1) * 6
        ctx.moveTo(cx - wide, cy)
        ctx.quadraticCurveTo(cx, cy - 2.4, cx + wide, cy)
      }
      ctx.stroke()
    }
    if (t === 'road' || t === 'bridge') {
      const lines = []
      for (const [dx, dy] of R.DIRS) {
        const a = x + dx
        const b = y + dy
        if (!R.inside(S, a, b)) continue
        const n = S.t[R.at(S, a, b)]
        if (n === 'road' || n === 'bridge' || R.outpostAt(S, a, b)) lines.push([wx(x + dx / 2, y + dy / 2), wy(x + dx / 2, y + dy / 2)])
      }
      const L = LIFT[t]
      const go = (c, lw, dash) => {
        ctx.strokeStyle = c
        ctx.lineWidth = lw
        ctx.lineCap = 'round'
        if (dash) ctx.setLineDash(dash)
        ctx.beginPath()
        for (const [a, b] of lines) {
          ctx.moveTo(X, Y - L)
          ctx.lineTo(a, b)
        }
        ctx.stroke()
        ctx.setLineDash([])
        ctx.lineCap = 'butt'
      }
      if (t === 'bridge') {
        go('#a8652a', 15)
        go('#1c1712', 12.5)
        go('rgba(255,190,110,.5)', 11, [1.4, 3.4])
      } else {
        go('rgba(183,236,255,.3)', 9)
        go('#0c2c3a', 7.4)
        go('rgba(231,248,255,.4)', 1, [3, 5])
      }
    }
  }
  function plate0(X, Y, k) {
    ctx.beginPath()
    ctx.moveTo(X, Y - HH * k)
    ctx.lineTo(X + HW * k, Y)
    ctx.lineTo(X, Y + HH * k)
    ctx.lineTo(X - HW * k, Y)
    ctx.closePath()
  }

  function drawTroop(v) {
    const X = wx(v.x + (v.bump?.[0] || 0), v.y + (v.bump?.[1] || 0))
    const lift = liftAt(v.x, v.y)
    const Y = wy(v.x + (v.bump?.[0] || 0), v.y + (v.bump?.[1] || 0)) - lift
    const t = S.t[R.at(S, Math.round(v.x), Math.round(v.y))]
    const c = FACTIONS[S.sides[v.side].f].color
    const picked = sel?.id === v.id
    const foe = threat.has(v.id)
    ctx.globalAlpha = v.a ?? 1
    ctx.beginPath()
    ctx.ellipse(X, Y + 1, 14, 7.2, 0, 0, TAU)
    ctx.fillStyle = 'rgba(2,5,12,.6)'
    ctx.fill()
    ctx.strokeStyle = c
    ctx.globalAlpha = (v.a ?? 1) * (v.done ? 0.35 : 0.9)
    ctx.lineWidth = picked ? 2.2 : 1.3
    ctx.stroke()
    if (picked || foe) {
      const p = reduced ? 0.5 : (time * 1.1) % 1
      ctx.strokeStyle = foe ? HOT : HI
      ctx.globalAlpha = 1 - p
      ctx.beginPath()
      ctx.ellipse(X, Y + 1, 15 + p * 10, 7.6 + p * 5, 0, 0, TAU)
      ctx.stroke()
      if (foe) {
        ctx.globalAlpha = 1
        ctx.lineWidth = plan?.d.id === v.id ? 2.6 : 1.6
        ctx.beginPath()
        ctx.ellipse(X, Y + 1, 17, 8.8, 0, 0, TAU)
        ctx.stroke()
      }
    }
    ctx.globalAlpha = (v.a ?? 1) * (v.done ? 0.5 : 1)
    const bob = v.done || reduced ? 0 : Math.sin(time * 2.6 + v.id * 1.9) * 0.7
    stamp(ctx, spriteFor(v, t), X, Y - (v.hop || 0) + bob, 0.94, v.flip)
    ctx.globalAlpha = 1
    if (v.vet) {
      ctx.strokeStyle = '#ffe08a'
      ctx.lineWidth = 1.3
      ctx.beginPath()
      for (const k of [0, 3]) {
        ctx.moveTo(X - 18, Y - 26 + k)
        ctx.lineTo(X - 15, Y - 28.6 + k)
        ctx.lineTo(X - 12, Y - 26 + k)
      }
      ctx.stroke()
    }
    if (v.hp < 100 && !demo) {
      ctx.fillStyle = 'rgba(2,5,12,.82)'
      ctx.fillRect(X - 13, Y + 6.4, 26, 4.4)
      ctx.fillStyle = v.hp < 35 ? HOT : c
      ctx.fillRect(X - 12, Y + 7.4, (24 * v.hp) / 100, 2.4)
    }
  }

  function drawBoard() {
    const n = S.n
    // ground
    for (let s = 0; s <= 2 * (n - 1); s++) {
      for (let x = Math.max(0, s - n + 1); x <= Math.min(n - 1, s); x++) drawGround(x, s - x, R.at(S, x, s - x))
    }
    // lit tiles
    if (sel && far && !sel.acted && !busy) {
      const pulse = reduced ? 0.8 : 0.7 + Math.sin(time * 3) * 0.12
      for (let i = 0; i < n * n; i++) {
        if (!far.free(i) || sel.moved) continue
        const x = i % n
        const y = (i / n) | 0
        const o = R.outpostAt(S, x, y)
        const want = o && o.owner !== me && known(i)
        plate(x, y, 0.86, `rgba(183,236,255,${0.13 * pulse})`, want ? '#ffe08a' : `rgba(183,236,255,${0.62 * pulse})`, want ? 1.8 : 1)
      }
      if (plan && !plan.here) plate(plan.x, plan.y, 0.86, 'rgba(255,79,216,.18)', HOT, 1.8)
    }
    if (look && !look.u) plate(look.x, look.y, 0.9, null, HI, 1.6)
    if (look?.r) {
      const [, b] = R.rangeOf(S, look.u)
      const mark2 = new Set()
      for (let i = 0; i < n * n; i++) {
        if (!look.r.free(i) || (look.u.cls === 'siege' && i !== R.at(S, look.u.x, look.u.y))) continue
        const x0 = i % n
        const y0 = (i / n) | 0
        for (let dy = -b; dy <= b; dy++) for (let dx = -b; dx <= b; dx++) if (Math.abs(dx) + Math.abs(dy) <= b && R.inside(S, x0 + dx, y0 + dy)) mark2.add(R.at(S, x0 + dx, y0 + dy))
      }
      for (const i of mark2) plate(i % n, (i / n) | 0, 0.84, 'rgba(255,79,216,.09)', 'rgba(255,79,216,.4)', 0.8)
    }
    if (gate) plate(gate.x, gate.y, 0.95, 'rgba(183,236,255,.12)', HI, 1.8)
    // everything that stands up, back to front
    const by = new Map()
    for (const v of view) {
      const k = Math.round(v.x + v.y)
      if (!by.has(k)) by.set(k, [])
      by.get(k).push(v)
    }
    for (let s = 0; s <= 2 * (n - 1); s++) {
      for (let x = Math.max(0, s - n + 1); x <= Math.min(n - 1, s); x++) {
        const y = s - x
        const i = R.at(S, x, y)
        if (!known(i)) continue
        const t = S.t[i]
        const X = wx(x, y)
        const Y = wy(x, y)
        const here = visible(x, y) && view.some((v) => Math.round(v.x) === x && Math.round(v.y) === y)
        const k = (x * 11 + y * 5) % 4
        if (t === 'forest') {
          ctx.globalAlpha = here ? 0.5 : 1
          stamp(ctx, trees[k], X, Y)
        } else if (t === 'mountain') {
          ctx.globalAlpha = here ? 0.4 : 1
          stamp(ctx, peaks[k], X, Y + 2)
        }
        ctx.globalAlpha = 1
        const o = R.outpostAt(S, x, y)
        if (o) drawPost(o, X, Y, here)
        if (!visible(x, y)) {
          // remembered, not watched
          const L = LIFT[t]
          plate0(X, Y - L, 1)
          ctx.fillStyle = 'rgba(2,5,12,.5)'
          ctx.fill()
        }
      }
      for (const v of by.get(s) || []) if (visible(v.x, v.y)) drawTroop(v)
    }
  }

  function drawPost(o, X, Y, here) {
    const c = o.owner < 0 ? ICE : FACTIONS[S.sides[o.owner].f].color
    ctx.globalAlpha = here ? 0.45 : 1
    stamp(ctx, posts[o.type][o.owner + 1], X, Y - 2, 0.86)
    ctx.globalAlpha = 1
    if (o.type === 'shrine' && !reduced) {
      const p = 0.5 + Math.sin(time * 1.6 + o.id) * 0.5
      const g = ctx.createLinearGradient(0, Y - 62, 0, Y - 10)
      g.addColorStop(0, 'rgba(231,248,255,0)')
      g.addColorStop(1, `rgba(231,248,255,${0.1 + p * 0.16})`)
      ctx.fillStyle = g
      ctx.fillRect(X - 4, Y - 62, 8, 52)
    }
    if (o.owner >= 0) {
      const k = flags.get(o.id) ?? 1
      const fx0 = X + 20
      const top = Y - 34 * k - 6
      ctx.strokeStyle = HI
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.moveTo(fx0, Y)
      ctx.lineTo(fx0, top)
      ctx.stroke()
      ctx.fillStyle = c
      ctx.beginPath()
      ctx.moveTo(fx0, top)
      const wave = reduced ? 0 : Math.sin(time * 4 + o.id) * 1.6
      ctx.quadraticCurveTo(fx0 + 6, top - 2 + wave, fx0 + 13, top + 2 + wave)
      ctx.lineTo(fx0 + 13, top + 9 + wave)
      ctx.quadraticCurveTo(fx0 + 6, top + 6 + wave, fx0, top + 9)
      ctx.fill()
    }
    if (o.siege >= 0) {
      ctx.strokeStyle = FACTIONS[S.sides[o.siege].f].color
      ctx.lineWidth = 1.6
      ctx.setLineDash([4, 4])
      ctx.lineDashOffset = -time * 12
      plate0(X, Y, 0.94)
      ctx.stroke()
      ctx.setLineDash([])
    }
  }

  function drawWeather() {
    if (reduced || !S) return
    const s = R.season(S)
    if (s === 1) return
    const n = s === 3 ? 46 : 16
    ctx.fillStyle = s === 3 ? HI : s === 2 ? '#ff9a3a' : '#ffb3ea'
    for (let i = 0; i < n; i++) {
      const v = 14 + (i % 5) * 7
      const x = (((i * 137.5 + time * (s === 3 ? 9 : 16) + Math.sin(time * 0.7 + i) * 14) % w) + w) % w
      const y = (i * 71.3 + time * v) % h
      ctx.globalAlpha = 0.16 + (i % 4) * 0.08
      const z = s === 3 ? 1.6 : 2.4
      ctx.fillRect(x, y, z, s === 3 ? z : z * 0.7)
    }
    ctx.globalAlpha = 1
  }

  function drawBanner() {
    if (!mark || demo) return
    const life = mark.long ? 3 : 1.5
    const a = clamp(Math.min(mark.t / 0.18, (life - mark.t) / 0.3), 0, 1)
    const y = h < 480 ? h * 0.42 : h * 0.26
    ctx.globalAlpha = a * 0.82
    const g = ctx.createLinearGradient(0, 0, w, 0)
    g.addColorStop(0, 'rgba(2,5,12,0)')
    g.addColorStop(0.5, 'rgba(2,5,12,.95)')
    g.addColorStop(1, 'rgba(2,5,12,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, y - 36, w, 72)
    ctx.globalAlpha = a
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = mark.color
    let size = clamp(w * 0.066, 20, 38)
    ctx.font = `${size}px Silkscreen, monospace`
    const wide = ctx.measureText(mark.title).width
    if (wide > w - 32) {
      size *= (w - 32) / wide
      ctx.font = `${size}px Silkscreen, monospace`
    }
    ctx.shadowColor = mark.color
    ctx.shadowBlur = 14
    ctx.fillText(mark.title, w / 2, y - 8)
    ctx.shadowBlur = 0
    ctx.font = '12px "IBM Plex Mono", monospace'
    ctx.fillStyle = ICE
    ctx.fillText(mark.text, w / 2, y + 19)
    ctx.globalAlpha = 1
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const g = ctx.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, Math.max(w, h) * 0.7)
    g.addColorStop(0, '#071826')
    g.addColorStop(1, '#02050c')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
    if (!S) return
    ctx.save()
    ctx.translate(w / 2, midY())
    ctx.scale(cam.z, cam.z)
    ctx.translate(-cam.x, -cam.y)
    drawBoard()
    for (const p of sparks) {
      ctx.globalAlpha = 1 - p.t / p.life
      ctx.fillStyle = p.color
      ctx.fillRect(p.x, p.y, 2, 2)
    }
    ctx.globalAlpha = 1
    ctx.restore()
    drawWeather()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const f of floats) {
      const [X, Y] = toScreen(wx(f.x, f.y), wy(f.x, f.y) - 40)
      ctx.globalAlpha = clamp(2.2 - f.t * 1.9, 0, 1)
      ctx.font = `${f.size}px Silkscreen, monospace`
      ctx.lineWidth = 3
      ctx.strokeStyle = 'rgba(2,5,12,.85)'
      ctx.strokeText(f.text, X, Y - f.t * 26)
      ctx.fillStyle = f.color
      ctx.fillText(f.text, X, Y - f.t * 26)
    }
    ctx.globalAlpha = 1
    if (duel) drawDuel(ctx, w, h, duel.e, duel.t, duel.s, duelNames, clamp(h * 0.2, 110, 220))
    else drawBanner()
  }

  function tick(now) {
    raf = requestAnimationFrame(tick)
    const dt = clamp((now - last) / 1000, 0, 0.05)
    last = now
    if (still) return
    time += dt
    if (S) {
      const k = 1 - Math.exp(-dt * (reduced ? 40 : 7))
      cam.x += (cam.tx - cam.x) * k
      cam.y += (cam.ty - cam.y) * k
      cam.z += (cam.tz - cam.z) * k
    }
    for (const f of floats) f.t += dt
    floats = floats.filter((f) => f.t < 1.15)
    for (const p of sparks) {
      p.t += dt
      p.vy += 90 * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
    }
    sparks = sparks.filter((p) => p.t < p.life)
    if (mark && (mark.t += dt) > (mark.long ? 3 : 1.5)) mark = null
    draw()
  }

  /* ---------- fingers ---------- */

  const pts = new Map()
  let drag = null
  const local = (e) => {
    const r = canvas.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  function onDown(e) {
    if (e.button || !S) return
    unlock()
    const p = local(e)
    pts.set(e.pointerId, p)
    try {
      canvas.setPointerCapture(e.pointerId)
    } catch {
      /* synthetic events */
    }
    if (pts.size === 1) drag = { x: p.x, y: p.y, far: 0, multi: false }
    else drag && (drag.multi = true)
  }
  function onMove(e) {
    const o = pts.get(e.pointerId)
    if (!o || !drag) return
    const p = local(e)
    if (pts.size === 1) {
      drag.far = Math.max(drag.far, Math.hypot(p.x - drag.x, p.y - drag.y))
      if (drag.far > 9 && !drag.multi) {
        cam.tx -= (p.x - o.x) / cam.z
        cam.ty -= (p.y - o.y) / cam.z
        clampCam()
        cam.x = cam.tx
        cam.y = cam.ty
      }
    } else if (pts.size === 2) {
      const other = [...pts.entries()].find(([id]) => id !== e.pointerId)[1]
      const d0 = Math.hypot(o.x - other.x, o.y - other.y) || 1
      const d1 = Math.hypot(p.x - other.x, p.y - other.y) || 1
      zoomAt((p.x + other.x) / 2, (p.y + other.y) / 2, d1 / d0, true)
      cam.tx -= (p.x - o.x) / 2 / cam.z
      cam.ty -= (p.y - o.y) / 2 / cam.z
      clampCam()
      cam.x = cam.tx
      cam.y = cam.ty
    }
    pts.set(e.pointerId, p)
  }
  function onUp(e) {
    const p = pts.get(e.pointerId)
    pts.delete(e.pointerId)
    if (!p || !drag) return
    if (!pts.size) {
      const tap = drag.far <= 9 && !drag.multi && e.type !== 'pointercancel'
      drag = null
      if (tap) tapBoard(p.x, p.y)
    }
  }
  function zoomAt(sx, sy, k, now) {
    const [X, Y] = [(sx - w / 2) / cam.tz + cam.tx, (sy - midY()) / cam.tz + cam.ty]
    cam.tz *= k
    clampCam()
    cam.tx = X - (sx - w / 2) / cam.tz
    cam.ty = Y - (sy - midY()) / cam.tz
    clampCam()
    if (now) cam.z = cam.tz
  }
  function onWheel(e) {
    if (!S) return
    e.preventDefault()
    const p = local(e)
    zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0014))
  }
  function onKey(e) {
    if (!S || document.body.classList.contains('is-prompt') || !isLive()) return
    const el = $('[data-sheet]')
    if (e.key === 'Escape') {
      if (el && !el.hidden && !el.classList.contains('is-setup')) closeSheet()
      else if (!busy) {
        clearPick()
        paint()
      }
      return
    }
    if (el && !el.hidden) return
    if (e.target.closest?.('button') && (e.key === 'Enter' || e.key === ' ')) return
    const k = e.key.toLowerCase()
    if (k === 'n') next()
    else if (k === 'e') endTurn()
    else if (k === 's' && !busy && S.cur === me) showSkills()
    else if (e.key === 'Enter' && plan) strike()
    else if (e.key.startsWith('Arrow')) {
      e.preventDefault()
      cam.tx += (e.key === 'ArrowRight') * 60 - (e.key === 'ArrowLeft') * 60
      cam.ty += (e.key === 'ArrowDown') * 40 - (e.key === 'ArrowUp') * 40
      clampCam()
    }
  }

  function layout() {
    const f = fitCanvas(canvas, ctx, frame)
    if (!f.ok) return
    const moved = f.w !== w || f.h !== h
    w = f.w
    h = f.h
    if (f.dpr !== dpr) {
      dpr = f.dpr
      spriteKey = ''
      makeSprites()
    }
    if (S && moved) {
      clampCam()
      if (demo) cam.tz = fitZoom() * 1.5
    }
    if (still && S) poseStill()
    else if (S) draw()
  }

  function poseStill() {
    if (!S) return
    makeSprites()
    const k = still && S.pose
    cam.z = fitZoom() * 2.35
    cam.x = wx(k.x, k.y)
    cam.y = wy(k.x, k.y) - 12
    draw()
  }

  const params = new URLSearchParams(location.search)
  layout()
  if (still) {
    const G = R.newGame({ factions: ['japan', 'persia'], ai: [true, true], land: 'riverlands', seed: Number(params.get('seed')) || 41 })
    fastForward(G, 3)
    // stage a set piece on a real map
    const spots = []
    for (let y = 2; y < G.n - 2; y++) for (let x = 2; x < G.n - 2; x++) spots.push([x, y])
    G.pose = G.outposts[4]
    const cast = [['japan', 'blade'], ['japan', 'archer'], ['japan', 'horse'], ['japan', 'champion'], ['japan', 'spear'], ['persia', 'champion'], ['persia', 'spear'], ['persia', 'horse'], ['persia', 'archer'], ['persia', 'siege']]
    G.units = []
    const c = G.pose
    const used = new Set()
    for (const [f, cls] of cast) {
      const side = f === 'japan' ? 0 : 1
      const best = spots
        .filter(([x, y]) => !used.has(`${x},${y}`) && !['mountain', 'water', 'forest'].includes(G.t[y * G.n + x]) && (!R.outpostAt(G, x, y)) && (side ? x - y > 0 : x - y < 0))
        .sort((a, b) => Math.abs(a[0] - c.x) + Math.abs(a[1] - c.y) - Math.abs(b[0] - c.x) - Math.abs(b[1] - c.y))[0]
      if (!best) continue
      used.add(best.join())
      G.units.push({ id: G.units.length + 1, side, cls, x: best[0], y: best[1], hp: 100, vet: 0, acted: 0 })
    }
    G.outposts.forEach((o, i) => (o.owner = o === c ? 0 : i % 3 ? i % 2 : -1))
    run++
    S = G
    time = 1.2
    makeSprites()
    sync()
    view.forEach((v) => (v.flip = v.side === 1))
    poseStill()
  } else if (peek) startDemo()
  else {
    // something to look at behind the Start button
    const G = R.newGame({ factions: [prefs.f, FACTION_IDS.find((f) => f !== prefs.f)] })
    G.sides[0].seen.fill(1)
    open(G)
    cam.tz = cam.z = fitZoom() * 1.25
    cam.tx = cam.x = 0
    cam.ty = cam.y = S.n * HH
    seen = null
  }

  const off = watchFrame(frame, layout)
  if (!demo) {
    window.addEventListener('playground-start', begin)
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointercancel', onUp)
    canvas.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('keydown', onKey)
    ui.addEventListener('click', onUi)
  }
  document.fonts?.load?.('20px Silkscreen').catch(() => {})
  last = performance.now()
  raf = requestAnimationFrame(tick)
  // read-only view for the browser checks
  canvas.__hb = () => ({ S, busy, sel: sel?.id, threat: [...threat.keys()], pickAt, cam, sound: sound?.state(), at: (x, y) => toScreen(wx(x, y), wy(x, y) - LIFT[S.t[R.at(S, x, y)]]), far })

  return () => {
    alive = false
    run++
    cancelAnimationFrame(raf)
    off()
    sound?.stop()
    window.removeEventListener('playground-start', begin)
    window.removeEventListener('keydown', onKey)
  }
}
