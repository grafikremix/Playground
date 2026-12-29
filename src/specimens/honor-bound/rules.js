// Honor Bound: the game itself. Plain data in, events out, no drawing and no
// clock, so the same code runs the board, the rivals and the balance check.

import { TERRAIN, OUTPOSTS, CLASS, CLASSES, DAMAGE, FACTIONS, FACTION_IDS, TREE, LANDS, PLACE, LEVELS } from './data.js'

export const at = (S, x, y) => y * S.n + x
export const inside = (S, x, y) => x >= 0 && y >= 0 && x < S.n && y < S.n
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
export const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]
export const unitAt = (S, x, y) => S.units.find((u) => u.x === x && u.y === y)
export const outpostAt = (S, x, y) => S.outposts.find((o) => o.x === x && o.y === y)
export const byId = (S, id) => S.units.find((u) => u.id === id)
export const season = (S) => Math.floor((S.turn - 1) / 3) % 4
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export function rng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/* ---------- troops ---------- */

const defs = new Map()
export function def(f, cls) {
  const key = `${f}:${cls}`
  let d = defs.get(key)
  if (!d) {
    d = { fx: [], ...CLASS[cls], ...FACTIONS[f].units[cls], cls }
    defs.set(key, d)
  }
  return d
}
export const defOf = (S, u) => def(S.sides[u.side].f, u.cls)

export function sideMods(S, side) {
  const s = S.sides[side]
  const f = FACTIONS[s.f]
  const list = [...f.trait.fx]
  for (const id of s.skills) list.push(...f.skills[id][2])
  return list
}

export function friendBeside(S, u, x = u.x, y = u.y) {
  return S.units.some((v) => v !== u && v.side === u.side && Math.abs(v.x - x) + Math.abs(v.y - y) === 1)
}

function holds(S, m, c) {
  if (m.cls && !m.cls.includes(c.cls)) return false
  if (m.ter && !m.ter.includes(c.ter)) return false
  if (m.o && !m.o.includes(c.o)) return false
  if (m.mounted && !c.mount) return false
  if (m.foot && (c.mount || c.cls === 'siege')) return false
  switch (m.when) {
    case undefined: return true
    case 'full': return c.u?.hp >= 100
    case 'hurt': return c.u?.hp < 50
    case 'prey': return c.foe?.hp <= 60
    case 'ally': return !!c.u && friendBeside(S, c.u, c.x, c.y)
    case 'lone': return !!c.u && !friendBeside(S, c.u, c.x, c.y)
    case 'outpost': return !!c.u && !!outpostAt(S, c.x ?? c.u.x, c.y ?? c.u.y)
    case 'still': return !!c.u && !c.u.stirred
    case 'fewer': {
      const mine = S.units.filter((v) => v.side === c.side).length
      return S.sides.some((s, i) => i !== c.side && S.units.filter((v) => v.side === i).length > mine)
    }
    default: return false
  }
}

// Total of one kind of modifier for a side, or for one of its troops.
export function sum(S, side, k, c = {}) {
  let t = 0
  const ctx = { side, ...c }
  if (c.u) {
    const d = defOf(S, c.u)
    ctx.cls = d.cls
    ctx.mount = d.mount
    for (const m of d.fx) if (m.k === k && holds(S, m, ctx)) t += m.v
  }
  for (const m of sideMods(S, side)) if (m.k === k && holds(S, m, ctx)) t += m.v
  return t
}
const forClass = (S, side, k, cls) => {
  const d = def(S.sides[side].f, cls)
  let t = 0
  for (const m of sideMods(S, side)) if (m.k === k && holds(S, m, { side, cls, mount: d.mount })) t += m.v
  return t
}

export const costOf = (S, side, cls) => Math.round((def(S.sides[side].f, cls).cost * (1 + forClass(S, side, 'cost', cls))) / 5) * 5
export const moveOf = (S, u) => defOf(S, u).move + sum(S, u.side, 'move', { u })
export function rangeOf(S, u, x = u.x, y = u.y) {
  const d = defOf(S, u)
  let max = d.max + sum(S, u.side, 'range', { u })
  if (d.max > 1 && S.t[at(S, x, y)] === 'hill') max += 1
  return [d.min, max]
}
export const visionOf = (S, u) => {
  const t = S.t[at(S, u.x, u.y)]
  return defOf(S, u).vis + sum(S, u.side, 'vision', { u }) + (t === 'mountain' ? 2 : t === 'hill' ? 1 : 0) + (season(S) === 1 ? 1 : 0)
}
export const owned = (S, side) => S.outposts.filter((o) => o.owner === side)
export const armyCap = (S, side) => 4 + owned(S, side).length + sum(S, side, 'cap')
export const armySize = (S, side) => S.units.filter((u) => u.side === side).length
export function incomeOf(S, side) {
  let g = 10 + sum(S, side, 'flat')
  for (const o of owned(S, side)) {
    g += OUTPOSTS[o.type].income + sum(S, side, 'out', { o: o.type })
    if (o.type === 'village' && season(S) === 2) g += 5
  }
  return Math.round(g * (S.sides[side].ai ? LEVELS[S.level].gold : 1))
}

/* ---------- sight ---------- */

export function sight(S, side) {
  const v = new Uint8Array(S.n * S.n)
  const light = (x0, y0, r) => {
    for (let y = Math.max(0, y0 - r); y <= Math.min(S.n - 1, y0 + r); y++) {
      for (let x = Math.max(0, x0 - r); x <= Math.min(S.n - 1, x0 + r); x++) {
        if (Math.abs(x - x0) + Math.abs(y - y0) <= r) v[y * S.n + x] = 1
      }
    }
  }
  for (const u of S.units) if (u.side === side) light(u.x, u.y, visionOf(S, u))
  for (const o of S.outposts) if (o.owner === side) light(o.x, o.y, 2)
  return v
}

function look(S, side, ev) {
  const v = sight(S, side)
  const seen = S.sides[side].seen
  let n = 0
  let fresh = 0
  for (let i = 0; i < v.length; i++) {
    if (v[i] && !seen[i]) {
      seen[i] = 1
      fresh++
    }
    n += seen[i]
  }
  if (n >= v.length * 0.6) deed(S, side, 'path', ev)
  return fresh
}

/* ---------- movement ---------- */

export function stepCost(S, u, t) {
  const d = defOf(S, u)
  const T = TERRAIN[t]
  if (sum(S, u.side, 'glide', { u }) && t !== 'water') return t === 'road' || t === 'bridge' ? 0.5 : 1
  let own = 0
  for (const m of [...d.fx, ...sideMods(S, u.side)]) {
    if (m.k === 'ter' && m.ter.includes(t) && !(m.foot && (d.mount || d.cls === 'siege'))) own = m.v
  }
  if (own) return own
  const s = season(S)
  let c = d.cls === 'siege' ? T.siege : d.mount ? T.horse : T.foot
  if (s === 3 && (t === 'river' || t === 'marsh')) return 1
  if (s === 0 && t === 'river' && c) c += 1
  return c
}

// Dijkstra from a troop. `vis` hides enemies you have not seen; `far` ignores the move limit.
export function reach(S, u, { vis = null, far = false, budget } = {}) {
  const n = S.n
  const lim = far ? Infinity : budget ?? moveOf(S, u)
  const cost = new Float32Array(n * n).fill(Infinity)
  const prev = new Int16Array(n * n).fill(-1)
  const who = new Map(S.units.map((v) => [v.y * n + v.x, v]))
  const costs = {}
  const start = at(S, u.x, u.y)
  cost[start] = 0
  const open = [start]
  while (open.length) {
    let b = 0
    for (let i = 1; i < open.length; i++) if (cost[open[i]] < cost[open[b]]) b = i
    const i = open.splice(b, 1)[0]
    const x = i % n
    const y = (i / n) | 0
    for (const [dx, dy] of DIRS) {
      const X = x + dx
      const Y = y + dy
      if (!inside(S, X, Y)) continue
      const j = Y * n + X
      const v = who.get(j)
      if (v && v.side !== u.side && (!vis || vis[j]) && !far) continue
      const t = S.t[j]
      const c = (costs[t] ??= stepCost(S, u, t))
      if (!c) continue
      const k = cost[i] + c
      if (k <= lim + 1e-6 && k < cost[j] - 1e-6) {
        if (cost[j] === Infinity) open.push(j)
        cost[j] = k
        prev[j] = i
      }
    }
  }
  const free = (i) => {
    const v = who.get(i)
    return cost[i] < Infinity && (!v || v === u || (vis && !vis[i] && v.side !== u.side))
  }
  const path = (i) => {
    const p = []
    for (let k = i; k !== -1; k = prev[k]) p.push([k % n, (k / n) | 0])
    return p.reverse()
  }
  return { cost, free, path, lim }
}

/* ---------- fighting ---------- */

export function canHit(S, u, foe, x = u.x, y = u.y) {
  const d = Math.abs(foe.x - x) + Math.abs(foe.y - y)
  const [a, b] = rangeOf(S, u, x, y)
  return d >= a && d <= b
}

function coverOf(S, u, x, y) {
  const t = S.t[at(S, x, y)]
  const o = outpostAt(S, x, y)
  let c = o ? OUTPOSTS[o.type].def : TERRAIN[t].def
  if (season(S) === 3 && (t === 'river' || t === 'marsh')) c = 0
  if (t === 'river' && sum(S, u.side, 'ter', { u, ter: 'river' })) c = Math.max(c, -0.1)
  return c
}

function blow(S, a, ax, ay, ahp, d, dx, dy, dhp, extra) {
  const ta = S.t[at(S, ax, ay)]
  const td = S.t[at(S, dx, dy)]
  const A = { ...a, hp: ahp }
  const D = { ...d, hp: dhp }
  const ca = { u: a, x: ax, y: ay, ter: ta }
  const hold = a.hp
  a.hp = ahp
  let atk = 1 + sum(S, a.side, 'atk', { ...ca, foe: D }) + extra
  a.hp = hold
  if (ta === 'hill' || ta === 'mountain') atk += 0.15
  if (defOf(S, a).mount && (ta === 'forest' || td === 'forest')) atk -= 0.3
  if (a.vet) atk += 0.15
  if (a.cls === 'siege' && outpostAt(S, dx, dy)) atk += 0.35
  const hd = d.hp
  d.hp = dhp
  let df = coverOf(S, d, dx, dy) + sum(S, d.side, 'def', { u: d, x: dx, y: dy, ter: td, foe: A })
  d.hp = hd
  if (d.vet) df += 0.1
  const raw = 0.92 * DAMAGE[a.cls][d.cls] * (0.35 + 0.65 * (ahp / 100)) * Math.max(0.3, atk) * (1 - clamp(df, -0.4, 0.7))
  return Math.max(1, Math.round(raw))
}

// What would happen, exactly. Fights have no dice, so this is also what does happen.
export function forecast(S, a, d, x = a.x, y = a.y, steps = a.steps || 0) {
  const gap = Math.abs(d.x - x) + Math.abs(d.y - y)
  const [r0, r1] = rangeOf(S, d)
  const back = gap >= r0 && gap <= r1
  const extra = Math.min(0.5, sum(S, a.side, 'charge', { u: a, x, y }) * steps)
  const soft = 1 - Math.min(0.8, sum(S, a.side, 'swift', { u: a, x, y }))
  const cm = (0.75 + sum(S, d.side, 'counter', { u: d })) * soft * (d.cls === 'archer' && gap === 1 && !defOf(S, d).mount ? 0.6 : 1)
  const first = back && !!sum(S, d.side, 'first', { u: d }) && !sum(S, a.side, 'first', { u: a, x, y })
  let ahp = a.hp
  let dhp = d.hp
  let out = 0
  let into = 0
  const strike = () => {
    out = Math.min(dhp, blow(S, a, x, y, ahp, d, d.x, d.y, dhp, extra))
    dhp -= out
  }
  const answer = () => {
    into = Math.min(ahp, Math.max(1, Math.round(blow(S, d, d.x, d.y, dhp, a, x, y, ahp, 0) * cm)))
    ahp -= into
  }
  if (first) {
    answer()
    if (ahp > 0) strike()
  } else {
    strike()
    if (back && dhp > 0) answer()
  }
  return { out, into, back, first, ahp, dhp }
}

/* ---------- deeds, sides ---------- */

function deed(S, side, id, ev) {
  const s = S.sides[side]
  if (s.deeds.includes(id)) return
  s.deeds.push(id)
  s.honor += 1
  ev.push({ e: 'deed', side, id })
}

function checkSide(S, side, ev) {
  const s = S.sides[side]
  if (owned(S, side).length >= 5) deed(S, side, 'lord', ev)
  if (s.gold >= 200) deed(S, side, 'gold', ev)
  if (new Set(S.units.filter((u) => u.side === side).map((u) => u.cls)).size >= 4) deed(S, side, 'arms', ev)
  if (s.kills >= 6) deed(S, side, 'war', ev)
}

function fall(S, u, by, ev) {
  S.units.splice(S.units.indexOf(u), 1)
  S.sides[u.side].lost += 1
  if (by) {
    const s = S.sides[by.side]
    s.kills += 1
    by.kills += 1
    const loot = sum(S, by.side, 'loot', { u: by })
    if (loot) {
      s.gold += loot
      ev.push({ e: 'gold', side: by.side, v: loot, x: u.x, y: u.y })
    }
    deed(S, by.side, 'blood', ev)
    const t = S.t[at(S, by.x, by.y)]
    if (t === 'hill' || t === 'mountain') deed(S, by.side, 'high', ev)
    if (by.hp < 40) deed(S, by.side, 'odds', ev)
    if (!by.vet && by.kills >= 2) {
      by.vet = 1
      by.hp = Math.min(100, by.hp + 25)
      ev.push({ e: 'vet', u: by.id, x: by.x, y: by.y })
      deed(S, by.side, 'vet', ev)
    }
  }
  if (!S.units.some((v) => v.side === u.side)) {
    S.sides[u.side].alive = false
    for (const o of S.outposts) {
      if (o.owner === u.side) {
        o.owner = -1
        o.siege = -1
      }
    }
    ev.push({ e: 'fallen', side: u.side })
    const left = S.sides.map((s, i) => (s.alive ? i : -1)).filter((i) => i >= 0)
    if (left.length === 1) {
      S.over = { winner: left[0], turn: S.turn }
      ev.push({ e: 'over', winner: left[0] })
    }
  }
}

function startTurn(S, side, ev) {
  const s = S.sides[side]
  const inc = incomeOf(S, side)
  s.gold += inc
  const favor = owned(S, side).filter((o) => o.type === 'shrine').length + sum(S, side, 'favor')
  s.favor += favor
  ev.push({ e: 'turn', side, inc, season: season(S) })
  while (s.favor >= 4) {
    s.favor -= 4
    s.honor += 1
    ev.push({ e: 'favor', side })
  }
  for (const u of S.units) {
    if (u.side !== side) continue
    const o = outpostAt(S, u.x, u.y)
    let h = sum(S, side, 'heal', { u })
    if (o && o.owner === side) h += 20 + sum(S, side, 'outheal')
    for (const v of S.units) if (v !== u && v.side === side && dist(u, v) === 1) h += sum(S, side, 'aura', { u: v })
    // Auras are personal: only the troop that carries one gives it.
    if (h > 0 && u.hp < 100) {
      const got = Math.min(100 - u.hp, h)
      u.hp += got
      ev.push({ e: 'heal', u: u.id, v: got })
    }
  }
  for (const u of S.units) {
    if (u.side !== side) continue
    u.moved = u.acted = u.stirred = u.again = 0
    u.steps = 0
    u.slip = 0
  }
  look(S, side, ev)
  checkSide(S, side, ev)
}

export const skillState = (S, side, id) => {
  const s = S.sides[side]
  if (s.skills.includes(id)) return 'have'
  const t = TREE[id]
  const open = (!t.needs || t.needs.every((n) => s.skills.includes(n))) && (!t.any || t.any.some((n) => s.skills.includes(n)))
  if (!open) return 'locked'
  return s.honor >= t.cost ? 'ready' : 'poor'
}
export const tributeCost = (S, side) => 80 + S.sides[side].trib * 40
export const canMuster = (o, cls) => o.type === 'fort' || (o.type === 'village' && ['scout', 'spear', 'blade', 'archer'].includes(cls))

/* ---------- actions ---------- */

// Apply one action and return what happened, in order.
export function act(S, A) {
  const ev = []
  const side = S.cur
  const s = S.sides[side]
  const u = A.u != null ? byId(S, A.u) : null
  if (S.over) return ev
  switch (A.a) {
    case 'move': {
      const seen = sight(S, side)
      const path = [[u.x, u.y]]
      let ambush = false
      let fresh = 0
      for (let i = 1; i < A.path.length; i++) {
        const [x, y] = A.path[i]
        const v = unitAt(S, x, y)
        if (v && v.side !== side && !seen[at(S, x, y)]) {
          ambush = true
          break
        }
        path.push([x, y])
      }
      // An ambush can leave us on top of a friend: step back until clear.
      while (path.length > 1) {
        const [x, y] = path[path.length - 1]
        const v = unitAt(S, x, y)
        if (!v || v === u) break
        path.pop()
      }
      const last = path[path.length - 1]
      u.x = last[0]
      u.y = last[1]
      u.steps = path.length - 1
      if (u.steps) u.stirred = 1
      u.moved = 1
      if (u.slip) {
        u.slip = 0
        u.acted = 1
      }
      if (ambush) u.acted = 1
      ev.push({ e: 'move', u: u.id, path, ambush })
      fresh = look(S, side, ev)
      ev[0].fresh = fresh
      break
    }
    case 'attack': {
      const d = byId(S, A.d)
      const f = forecast(S, u, d)
      const snap = (v) => ({ id: v.id, side: v.side, cls: v.cls, hp: v.hp, vet: v.vet, x: v.x, y: v.y })
      const A0 = snap(u)
      const D0 = snap(d)
      u.hp = f.ahp
      d.hp = f.dhp
      u.acted = 1
      u.stirred = 1
      const leech = Math.round(sum(S, side, 'leech', { u }) * f.out)
      if (leech && u.hp > 0) u.hp = Math.min(100, u.hp + leech)
      ev.push({ e: 'fight', a: A0, d: D0, ...f, ter: [S.t[at(S, u.x, u.y)], S.t[at(S, d.x, d.y)]], out0: [outpostAt(S, u.x, u.y)?.type, outpostAt(S, d.x, d.y)?.type] })
      const splash = sum(S, side, 'splash', { u })
      if (splash && u.hp > 0) {
        for (const v of [...S.units]) {
          if (v !== d && v.side !== side && dist(v, d) === 1) {
            const h = Math.min(v.hp, Math.max(1, Math.round(f.out * splash)))
            v.hp -= h
            ev.push({ e: 'splash', u: v.id, v: h, x: v.x, y: v.y })
            if (v.hp <= 0) fall(S, v, u, ev)
          }
        }
      }
      const killed = d.hp <= 0
      if (killed && S.units.includes(d)) fall(S, d, u, ev)
      if (u.hp <= 0) fall(S, u, d, ev)
      else if (killed && !u.again && sum(S, side, 'again', { u })) {
        u.again = 1
        u.moved = u.acted = 0
        u.steps = 0
        ev.push({ e: 'again', u: u.id, x: u.x, y: u.y })
      } else if (sum(S, side, 'slip', { u })) {
        u.slip = 1
        u.moved = u.acted = 0
      }
      look(S, side, ev)
      break
    }
    case 'capture': {
      const o = outpostAt(S, u.x, u.y)
      u.acted = u.moved = 1
      u.stirred = 1
      const foe = o.owner >= 0
      if (foe && o.siege !== side && !sum(S, side, 'storm')) {
        o.siege = side
        ev.push({ e: 'contest', o: o.id, side, x: o.x, y: o.y })
        break
      }
      const from = o.owner
      o.owner = side
      o.siege = -1
      o.fresh = S.turn
      ev.push({ e: 'capture', o: o.id, side, from, x: o.x, y: o.y })
      const raid = sum(S, side, 'raid')
      if (raid) {
        s.gold += raid
        ev.push({ e: 'gold', side, v: raid, x: o.x, y: o.y })
      }
      deed(S, side, 'banner', ev)
      if (o.type === 'shrine') deed(S, side, 'shrine', ev)
      if (foe) deed(S, side, 'storm', ev)
      look(S, side, ev)
      break
    }
    case 'wait':
      u.moved = u.acted = 1
      u.slip = 0
      ev.push({ e: 'wait', u: u.id })
      break
    case 'unlock':
      s.gold -= CLASS[A.cls].unlock
      s.unlocked.push(A.cls)
      ev.push({ e: 'unlock', side, cls: A.cls })
      break
    case 'recruit': {
      const o = S.outposts.find((p) => p.id === A.o)
      s.gold -= costOf(S, side, A.cls)
      const ready = sum(S, side, 'ready') ? 0 : 1
      const v = { id: S.nextId++, side, cls: A.cls, x: o.x, y: o.y, hp: 100, kills: 0, vet: 0, moved: ready, acted: ready, stirred: 0, steps: 0, again: 0, slip: 0 }
      S.units.push(v)
      ev.push({ e: 'recruit', u: v.id, side, x: o.x, y: o.y })
      look(S, side, ev)
      break
    }
    case 'skill':
      s.honor -= TREE[A.id].cost
      s.skills.push(A.id)
      ev.push({ e: 'skill', side, id: A.id })
      look(S, side, ev)
      break
    case 'tribute':
      s.gold -= tributeCost(S, side)
      s.trib += 1
      s.honor += 1
      ev.push({ e: 'tribute', side })
      break
    case 'end': {
      // A siege only holds while the besieger stays on the outpost.
      for (const o of S.outposts) if (o.siege === side && unitAt(S, o.x, o.y)?.side !== side) o.siege = -1
      let i = side
      do {
        i = (i + 1) % S.sides.length
        if (i === 0) S.turn += 1
      } while (!S.sides[i].alive)
      S.cur = i
      startTurn(S, i, ev)
      break
    }
    default:
  }
  if (A.a !== 'end') checkSide(S, side, ev)
  return ev
}

/* ---------- making a world ---------- */

function field(n, rnd, scale) {
  const g = Math.ceil(n / scale) + 2
  const v = Array.from({ length: g * g }, rnd)
  const sm = (t) => t * t * (3 - 2 * t)
  return (x, y) => {
    const X = x / scale
    const Y = y / scale
    const i = X | 0
    const j = Y | 0
    const a = sm(X - i)
    const b = sm(Y - j)
    return (v[j * g + i] * (1 - a) + v[j * g + i + 1] * a) * (1 - b) + (v[(j + 1) * g + i] * (1 - a) + v[(j + 1) * g + i + 1] * a) * b
  }
}

function carve(S, a, b, road) {
  // Cheapest line between two points; water is bridged and peaks are worn down.
  const n = S.n
  const c = { plain: 1, road: 0.35, bridge: 0.35, dune: 1.2, hill: 1.8, forest: 1.6, marsh: 2, river: 3, water: 6, mountain: 5 }
  const cost = new Float32Array(n * n).fill(Infinity)
  const prev = new Int16Array(n * n).fill(-1)
  const s = at(S, a.x, a.y)
  const e = at(S, b.x, b.y)
  cost[s] = 0
  const open = [s]
  while (open.length) {
    open.sort((p, q) => cost[q] - cost[p])
    const i = open.pop()
    if (i === e) break
    for (const [dx, dy] of DIRS) {
      const x = (i % n) + dx
      const y = ((i / n) | 0) + dy
      if (!inside(S, x, y)) continue
      const j = y * n + x
      const k = cost[i] + c[S.t[j]] + (outpostAt(S, x, y) && j !== e ? 2 : 0)
      if (k < cost[j]) {
        if (cost[j] === Infinity) open.push(j)
        cost[j] = k
        prev[j] = i
      }
    }
  }
  for (let i = e; i !== -1; i = prev[i]) {
    if (outpostAt(S, i % n, (i / n) | 0)) continue
    const t = S.t[i]
    if (t === 'water' || t === 'river') {
      if (road || t === 'water') S.t[i] = 'bridge'
    } else if (road) S.t[i] = t === 'bridge' ? t : 'road'
    else if (t === 'mountain') S.t[i] = 'hill'
  }
}

export function newGame({ factions, ai, land, level = 'knight', seed = (Math.random() * 2 ** 32) >>> 0 }) {
  const rnd = rng(seed)
  const pick = (a) => a[(rnd() * a.length) | 0]
  const k = factions.length
  const n = k === 2 ? 11 + ((rnd() * 2) | 0) : 14
  const L = land || pick(Object.keys(LANDS))
  const P = LANDS[L]
  const S = {
    v: 1, seed, n, land: L, level, name: `The ${pick(PLACE.a)} of ${pick(PLACE.b)}`,
    turn: 1, cur: 0, t: new Array(n * n).fill('plain'), outposts: [], units: [], sides: [], nextId: 1, over: null,
  }
  const N = n * n
  // Terrain by rank, so each land always has its share of everything.
  const e1 = field(n, rnd, 3.4)
  const e2 = field(n, rnd, 1.6)
  const m1 = field(n, rnd, 2.6)
  const m2 = field(n, rnd, 1.3)
  const cells = Array.from({ length: N }, (_, i) => {
    const x = i % n
    const y = (i / n) | 0
    return { i, e: e1(x, y) * 0.7 + e2(x, y) * 0.3, m: m1(x, y) * 0.65 + m2(x, y) * 0.35 }
  })
  const byE = [...cells].sort((a, b) => b.e - a.e)
  byE.slice(0, Math.round(P.mountain * N)).forEach((c) => (S.t[c.i] = 'mountain'))
  byE.slice(Math.round(P.mountain * N), Math.round((P.mountain + P.hill) * N)).forEach((c) => (S.t[c.i] = 'hill'))
  if (P.water) byE.slice(-Math.round(P.water * N)).forEach((c) => (S.t[c.i] = 'water'))
  const byM = cells.filter((c) => S.t[c.i] === 'plain').sort((a, b) => b.m - a.m)
  byM.splice(0, Math.round(P.forest * N)).forEach((c) => (S.t[c.i] = 'forest'))
  if (P.marsh) byM.sort((a, b) => a.e - b.e).splice(0, Math.round(P.marsh * N)).forEach((c) => (S.t[c.i] = 'marsh'))
  if (P.dune) byM.sort((a, b) => a.m - b.m).splice(0, Math.round(P.dune * N)).forEach((c) => (S.t[c.i] = 'dune'))

  // Where everyone starts
  const c0 = 1
  const c1 = n - 2
  let corners = [{ x: c1, y: c1 }, { x: c0, y: c0 }, { x: c0, y: c1 }, { x: c1, y: c0 }]
  if (k === 2 && rnd() < 0.4) corners = [corners[2], corners[3]]
  const spawns = corners.slice(0, k)

  // Rivers wander from edge to edge, between the armies
  for (let r = 0; r < P.rivers; r++) {
    const across = r % 2 === 0
    let x = across ? 0 : Math.round(n * (0.35 + rnd() * 0.3))
    let y = across ? Math.round(n * (0.35 + rnd() * 0.3)) : 0
    let guard = 0
    while (x < n && y < n && x >= 0 && y >= 0 && guard++ < 60) {
      if (S.t[at(S, x, y)] !== 'water') S.t[at(S, x, y)] = 'river'
      const drift = rnd()
      if (across) {
        if (drift < 0.62) x += 1
        else y = clamp(y + (drift < 0.81 ? 1 : -1), 2, n - 3)
      } else if (drift < 0.62) y += 1
      else x = clamp(x + (drift < 0.81 ? 1 : -1), 2, n - 3)
    }
  }

  const mid = (n - 1) / 2
  const put = (type, x, y) => {
    S.t[at(S, x, y)] = 'plain'
    S.outposts.push({ id: S.outposts.length + 1, type, x, y, owner: -1, siege: -1, fresh: 0 })
  }
  for (const p of spawns) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (inside(S, p.x + dx, p.y + dy) && !['forest', 'dune'].includes(S.t[at(S, p.x + dx, p.y + dy)])) S.t[at(S, p.x + dx, p.y + dy)] = 'plain'
      }
    }
    const ix = p.x < mid ? 1 : -1
    const iy = p.y < mid ? 1 : -1
    // Everyone gets the same start: a village next door, a fort a march away.
    const flip = rnd() < 0.5
    const a = flip ? [2, 0] : [0, 2]
    const b = flip ? [1, 3] : [3, 1]
    put('village', p.x + ix * a[0], p.y + iy * a[1])
    put('fort', p.x + ix * b[0], p.y + iy * b[1])
  }
  const near = (x, y) => Math.min(...S.outposts.map((o) => Math.abs(o.x - x) + Math.abs(o.y - y)), ...spawns.map((o) => Math.abs(o.x - x) + Math.abs(o.y - y)))
  const m = Math.round(mid)
  let mx = m
  let my = m
  if (near(mx, my) < 2) mx += near(mx + 1, my) >= 2 ? 1 : -1
  put('fort', mx, my)
  const more = ['shrine', 'mine', 'village', 'mine', 'shrine', 'village', 'village', 'mine', 'shrine', 'village'].slice(0, k === 2 ? 5 + ((rnd() * 2) | 0) : 5 + k)
  for (const type of more) {
    let best = null
    for (let i = 0; i < 40; i++) {
      const x = (rnd() * n) | 0
      const y = (rnd() * n) | 0
      const gap = near(x, y)
      // prefer spread out, and no closer to one army than another
      const ds = spawns.map((p) => Math.abs(p.x - x) + Math.abs(p.y - y)).sort((p, q) => p - q)
      const score = Math.min(gap, 4) * 2 - Math.abs(ds[1] - ds[0]) * 0.45 + rnd()
      if (gap >= 2 && (!best || score > best.score)) best = { x, y, score }
    }
    if (best) put(type, best.x, best.y)
  }
  const hub = S.outposts[k * 2]
  for (const p of spawns) carve(S, p, hub, true)
  for (const o of S.outposts) carve(S, spawns[0], o, false)

  factions.forEach((f, i) => {
    S.sides.push({ f, ai: ai ? ai[i] : i > 0, gold: 50 + i * 60, honor: 0, favor: 0, trib: 0, skills: [], unlocked: ['scout', 'spear'], deeds: [], kills: 0, lost: 0, alive: true, seen: new Array(N).fill(0) })
    S.units.push({ id: S.nextId++, side: i, cls: 'scout', x: spawns[i].x, y: spawns[i].y, hp: 100, kills: 0, vet: 0, moved: 0, acted: 0, stirred: 0, steps: 0, again: 0, slip: 0 })
  })
  const ev = []
  S.sides.forEach((_, i) => look(S, i, ev))
  return S
}

export { FACTION_IDS, CLASSES }
