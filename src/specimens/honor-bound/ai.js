// The rivals. Looks one move ahead, but looks properly: every tile, every target.

import { TREE, CLASS, FACTIONS, DAMAGE, LEVELS, TERRAIN, OUTPOSTS } from './data.js'
import {
  at, reach, forecast, canHit, sight, costOf, armyCap, armySize, owned, skillState, tributeCost, canMuster,
  unitAt, outpostAt, moveOf, rangeOf, defOf, sum, dist, incomeOf,
} from './rules.js'

const worth = (S, u) => (defOf(S, u).cost + (u.vet ? 40 : 0)) / 100

// How much the enemies who can see a tile would like us to stand there.
function dangerMap(S, side, vis) {
  const d = new Float32Array(S.n * S.n)
  for (const e of S.units) {
    if (e.side === side || !vis[at(S, e.x, e.y)]) continue
    const r = moveOf(S, e) * (e.cls === 'siege' ? 0 : 0.9) + rangeOf(S, e)[1]
    for (let y = 0; y < S.n; y++) {
      for (let x = 0; x < S.n; x++) {
        if (Math.abs(e.x - x) + Math.abs(e.y - y) <= r) d[y * S.n + x] += (e.hp / 100) * (e.cls === 'scout' ? 0.3 : 1)
      }
    }
  }
  return d
}

function thinkUnit(S, u, vis, danger, claimed, wits) {
  const side = u.side
  const R = reach(S, u, { vis, budget: u.slip ? Math.ceil(moveOf(S, u) / 2) : undefined })
  const far = reach(S, u, { far: true })
  const siege = u.cls === 'siege'
  const roll = !siege || sum(S, side, 'roll')
  const foes = S.units.filter((e) => e.side !== side && vis[at(S, e.x, e.y)])
  const hidden = S.units.filter((e) => e.side !== side)
  const scout = u.cls === 'scout'
  const me = worth(S, u)
  const here = at(S, u.x, u.y)
  // Where we would like to be going
  const goals = []
  // Without somewhere to muster, nothing else matters
  const landless = !S.outposts.some((o) => o.owner === side && (o.type === 'fort' || o.type === 'village'))
  for (const o of S.outposts) {
    if (o.owner === side) continue
    const i = at(S, o.x, o.y)
    const c = far.cost[i]
    if (c === Infinity || siege) continue
    const taken = claimed.get(o.id)
    if (taken && taken !== u.id) continue
    const friend = unitAt(S, o.x, o.y)
    if (friend && friend.side === side && friend !== u) continue
    goals.push({ i, v: (OUTPOSTS[o.type].income + (o.type === 'fort' ? 25 : 10)) / 26 + (o.owner >= 0 ? 0.6 : 0) + (landless && (o.type === 'fort' || o.type === 'village') ? 4 : 0), c, o })
  }
  if (!scout || !goals.length) {
    const force = Math.min(2.4, armySize(S, side) / 4)
    for (const e of hidden) {
      const near = far.cost[at(S, e.x, e.y)]
      if (near < Infinity) goals.push({ i: at(S, e.x, e.y), v: (scout ? 0.4 : 1.1) * force * (1.2 - e.hp / 250), c: near, e })
    }
  }
  goals.sort((a, b) => b.v / (b.c + 3) - a.v / (a.c + 3))
  const goal = goals[0]
  if (goal?.o) claimed.set(goal.o.id, u.id)
  let pull = null
  if (goal) {
    const ghost = { ...u, x: goal.i % S.n, y: (goal.i / S.n) | 0 }
    pull = reach(S, ghost, { far: true }).cost
  }
  const own = owned(S, side)
  let best = { s: -1e9 }
  const consider = (s, plan) => {
    const v = s + (1 - wits) * Math.random() * 1.2 + Math.random() * 0.02
    if (v > best.s) best = { s: v, ...plan }
  }
  for (let i = 0; i < S.n * S.n; i++) {
    if (!R.free(i)) continue
    if (u.moved && i !== here) continue
    const x = i % S.n
    const y = (i / S.n) | 0
    const t = S.t[i]
    const cover = TERRAIN[t].def
    const o = outpostAt(S, x, y)
    let base = cover * 0.5 - danger[i] * me * (scout ? 0.7 : u.hp < 45 ? 0.5 : u.cls === 'archer' || siege ? 0.34 : 0.12)
    if (pull && pull[i] < Infinity) base -= pull[i] * 0.075
    if (u.hp < 50 && o && o.owner === side) base += 0.7
    // do not park on a place that could be raising troops
    if (o && o.owner === side && u.hp >= 60 && o.type !== 'mine') base -= 0.12
    if (u.slip) {
      consider(base, { i })
      continue
    }
    if (o && o.owner !== side && !siege) consider(base + 0.9 + OUTPOSTS[o.type].income / 45 + (o.owner >= 0 ? 0.5 : 0), { i, cap: true })
    if (roll || i === here) {
      for (const e of foes) {
        if (!canHit(S, u, e, x, y)) continue
        // Nobody wants to lose to a scout duel on turn three
        if (S.turn < 7 && !S.sides[e.side].ai && S.level !== 'warlord' && armySize(S, e.side) === 1) continue
        const f = forecast(S, u, e, x, y, i === here ? u.steps : Math.round(Math.abs(u.x - x) + Math.abs(u.y - y)))
        let s = (f.out / 100) * worth(S, e) * 1.6 - (f.into / 100) * me * 1.25
        if (f.dhp <= 0) s += 0.55 + worth(S, e) * 0.4
        if (f.ahp <= 0) s -= 1 + me
        const eo = outpostAt(S, e.x, e.y)
        if (eo && eo.owner === side) s += 0.4
        if (S.units.filter((v) => v.side === e.side).length === 1) s += 0.8 + (f.dhp <= 0 ? 20 : 0)
        if (scout && f.dhp > 0) s -= 0.35
        consider(base + s, { i, hit: e.id })
      }
    }
    consider(base, { i })
  }
  // Keep a lone last troop alive where it can
  if (own.length === 0 && best.hit && armySize(S, side) === 1 && best.s < 0.4 && goal) best.hit = null
  return { ...best, path: best.i != null && best.i !== here ? R.path(best.i) : null }
}

const VALUE = { spear: 1.05, archer: 1.1, blade: 0.95, horse: 1.2, siege: 1.15, champion: 1.2, scout: 0.3 }

function chooseTroop(S, side, o, vis) {
  const s = S.sides[side]
  const mine = S.units.filter((u) => u.side === side)
  const foes = S.units.filter((u) => u.side !== side)
  let best = null
  for (const cls of Object.keys(CLASS)) {
    if (!canMuster(o, cls)) continue
    const have = s.unlocked.includes(cls)
    const price = costOf(S, side, cls) + (have ? 0 : CLASS[cls].unlock)
    let v = VALUE[cls]
    for (const e of foes) if (e.cls !== 'scout') v += ((DAMAGE[cls][e.cls] - DAMAGE[e.cls][cls]) / 100) * (0.8 / foes.length)
    v -= mine.filter((u) => u.cls === cls).length * 0.2
    if (cls === 'scout') v = S.turn < 4 && mine.length < 3 ? 1.15 : 0.1
    if (FACTIONS[s.f].units[cls].unique) v += 0.18
    const wait = Math.max(0, price - s.gold) / Math.max(20, incomeOf(S, side))
    v -= wait * 0.45 + (have ? 0 : 0.05)
    if (!best || v > best.v) best = { v, cls, price, have }
  }
  return best
}

// One action at a time, so the board can animate between them.
export function nextAction(S, memo) {
  const side = S.cur
  const s = S.sides[side]
  const wits = LEVELS[S.level].wits
  memo.claimed ??= new Map()
  // Skills first, they may change everything after
  const ready = Object.keys(TREE).filter((id) => skillState(S, side, id) === 'ready')
  if (ready.length) {
    memo.lean ??= Math.random() < 0.5 ? 'w' : 'r'
    ready.sort((a, b) => (b === 'crown') - (a === 'crown') || (b[0] === memo.lean) - (a[0] === memo.lean))
    return { a: 'skill', id: ready[0] }
  }
  const vis = sight(S, side)
  // Muster early in the turn when an outpost stands empty, so nobody blocks the gate
  const room = armySize(S, side) < armyCap(S, side)
  if (room) {
    const gates = owned(S, side).filter((o) => o.type !== 'mine' && o.type !== 'shrine' && o.fresh !== S.turn && !unitAt(S, o.x, o.y))
    const foes = S.units.filter((u) => u.side !== side)
    gates.sort((a, b) => Math.min(...foes.map((e) => dist(a, e))) - Math.min(...foes.map((e) => dist(b, e))) || (b.type === 'fort') - (a.type === 'fort'))
    for (const o of gates) {
      const c = chooseTroop(S, side, o, vis)
      if (c && c.price <= s.gold) return c.have ? { a: 'recruit', o: o.id, cls: c.cls } : { a: 'unlock', cls: c.cls }
    }
  }
  if (s.gold > tributeCost(S, side) + 120) return { a: 'tribute' }
  const danger = dangerMap(S, side, vis)
  const order = { siege: 0, archer: 1, champion: 2, horse: 3, blade: 4, spear: 5, scout: 6 }
  const todo = S.units.filter((u) => u.side === side && !u.acted).sort((a, b) => order[a.cls] - order[b.cls] || a.id - b.id)
  for (const u of todo) {
    if (memo.plan?.u === u.id) {
      const p = memo.plan
      memo.plan = null
      const foe = p.hit && S.units.find((e) => e.id === p.hit)
      if (foe && canHit(S, u, foe)) return { a: 'attack', u: u.id, d: foe.id }
      const o = outpostAt(S, u.x, u.y)
      if (p.cap && o && o.owner !== side) return { a: 'capture', u: u.id }
    }
    const p = thinkUnit(S, u, vis, danger, memo.claimed, wits)
    if (p.path) {
      memo.plan = { u: u.id, hit: p.hit, cap: p.cap }
      return { a: 'move', u: u.id, path: p.path }
    }
    if (p.hit) return { a: 'attack', u: u.id, d: p.hit }
    if (p.cap) return { a: 'capture', u: u.id }
    return { a: 'wait', u: u.id }
  }
  return { a: 'end' }
}
