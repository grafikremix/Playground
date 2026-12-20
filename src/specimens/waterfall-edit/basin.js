// The pool at the bottom of the world: a spring surface that takes in every particle that lands,
// and a few sailboats that ride it. Boats are also solid to the falling water.

const COLS = 72
const BASE = 64
const MAX_RISE = 120

export function createBasin() {
  const hgt = new Float32Array(COLS)
  const vel = new Float32Array(COLS)
  const foam = new Float32Array(COLS)
  const xs = new Float32Array(COLS)
  const ys = new Float32Array(COLS)
  const boats = []
  let w = 390
  let bottom = 2600
  let level = BASE
  let volume = 0
  let merges = 0
  let lastHit = 0
  let hitsWindow = 0

  function layout(width, worldH) {
    const scale = w > 0 ? width / w : 1
    w = width
    bottom = worldH
    for (let i = 0; i < COLS; i++) xs[i] = (i / (COLS - 1)) * w
    for (const b of boats) b.x = Math.min(w - 30, Math.max(30, b.x * scale))
    if (!boats.length) seedBoats()
  }

  function seedBoats() {
    boats.length = 0
    const hues = [0, 1, 2]
    for (let k = 0; k < 3; k++) {
      boats.push({
        id: k,
        x: w * (0.2 + k * 0.3),
        vx: (k - 1) * 6,
        lift: 0,
        vLift: 0,
        a: 0,
        va: 0,
        size: k === 1 ? 1.12 : 0.92,
        tint: hues[k],
        hits: 0,
        home: 0.2 + k * 0.3,
        y: bottom - level,
      })
    }
  }

  function reset() {
    hgt.fill(0)
    vel.fill(0)
    foam.fill(0)
    level = BASE
    volume = 0
    merges = 0
    seedBoats()
  }

  function colAt(x) {
    return Math.max(0, Math.min(COLS - 1, (x / Math.max(1, w)) * (COLS - 1)))
  }

  function surfaceY(x) {
    const u = colAt(x)
    const i = Math.min(COLS - 2, u | 0)
    const f = u - i
    return bottom - level - (hgt[i] * (1 - f) + hgt[i + 1] * f)
  }

  function poke(x, amount, spread = 1) {
    const u = colAt(x)
    const i = Math.round(u)
    for (let k = -2 * spread; k <= 2 * spread; k++) {
      const j = i + k
      if (j < 0 || j >= COLS) continue
      const fall = Math.exp(-(k * k) / (1.6 * spread * spread))
      vel[j] += amount * fall
      foam[j] = Math.min(1, foam[j] + Math.abs(amount) * 0.004 * fall)
    }
  }

  function merge(x, vx, vy) {
    merges++
    volume++
    level = BASE + Math.min(MAX_RISE, Math.sqrt(volume) * 1.6)
    const impact = Math.max(0, vy)
    poke(x, -Math.min(60, impact * 0.035), 2)
    hitsWindow += impact > 300 ? 1 : 0
    for (const b of boats) {
      const dx = x - b.x
      const reach = 46 * b.size
      if (Math.abs(dx) > reach) continue
      const fall = 1 - Math.abs(dx) / reach
      b.vLift -= impact * 0.006 * fall
      b.vx += (-Math.sign(dx || 1) * impact * 0.012 + vx * 0.004) * fall
      b.va += (dx > 0 ? -1 : 1) * impact * 0.00012 * fall
    }
    return impact
  }

  function hitBoat(id, x, y, jx, jy, imp) {
    const b = boats[id]
    if (!b) return
    b.hits++
    b.vx += jx * 22
    b.vLift += Math.max(0, jy) * 9
    b.va += ((x - b.x) / (30 * b.size)) * jy * 0.5 + jx * 0.18
    lastHit = imp
  }

  function step(dt) {
    const k = 30
    const spread = 30
    const damp = 1.8
    for (let i = 0; i < COLS; i++) {
      const l = hgt[i > 0 ? i - 1 : i]
      const r = hgt[i < COLS - 1 ? i + 1 : i]
      const acc = -k * hgt[i] + spread * spread * (l + r - 2 * hgt[i]) - damp * vel[i]
      vel[i] += acc * dt
    }
    for (let i = 0; i < COLS; i++) {
      hgt[i] = Math.max(-26, Math.min(30, hgt[i] + vel[i] * dt))
      foam[i] *= Math.pow(0.35, dt)
      ys[i] = bottom - level - hgt[i]
    }
    for (const b of boats) {
      const half = 22 * b.size
      const yl = surfaceY(b.x - half)
      const yr = surfaceY(b.x + half)
      const slope = Math.atan2(yr - yl, half * 2)
      b.vx += Math.sin(slope) * 70 * dt
      b.vx += (b.home * w - b.x) * 0.25 * dt
      b.vx *= Math.pow(0.55, dt)
      b.x += b.vx * dt
      if (b.x < 28 * b.size) {
        b.x = 28 * b.size
        b.vx = Math.abs(b.vx) * 0.5
      } else if (b.x > w - 28 * b.size) {
        b.x = w - 28 * b.size
        b.vx = -Math.abs(b.vx) * 0.5
      }
      b.vLift += (-b.lift * 38 - b.vLift * 4.2) * dt
      b.lift = Math.max(-14, Math.min(14, b.lift + b.vLift * dt))
      b.va += ((slope - b.a) * 26 - b.va * 3.4) * dt
      b.a = Math.max(-0.7, Math.min(0.7, b.a + b.va * dt))
      b.y = (yl + yr) * 0.5 + b.lift
      if (Math.abs(b.lift) > 4) poke(b.x, b.vLift * 0.02)
    }
    for (let i = 0; i < boats.length; i++) {
      for (let j = i + 1; j < boats.length; j++) {
        const A = boats[i]
        const B = boats[j]
        const gap = (A.size + B.size) * 26
        const d = B.x - A.x
        if (Math.abs(d) < gap) {
          const push = (gap - Math.abs(d)) * 0.5 * Math.sign(d || 1)
          A.x -= push
          B.x += push
          const swap = (A.vx - B.vx) * 0.5
          A.vx -= swap
          B.vx += swap
        }
      }
    }
    hitsWindow *= Math.pow(0.2, dt)
  }

  // Hull and sail as capsules in world space, moving with the boat.
  function capsules() {
    const out = []
    for (const b of boats) {
      const c = Math.cos(b.a)
      const s = Math.sin(b.a)
      const at = (lx, ly) => ({ x: b.x + lx * c - ly * s, y: b.y + lx * s + ly * c })
      const sz = b.size
      const hl = at(-17 * sz, -2 * sz)
      const hr = at(17 * sz, -2 * sz)
      const mb = at(0, -4 * sz)
      const mt = at(2 * sz, -34 * sz)
      const sv = { vx: b.vx, vy: b.vLift }
      out.push({ id: b.id, ax: hl.x, ay: hl.y, bx: hr.x, by: hr.y, r: 6 * sz, ...sv, ...segMeta(hl, hr) })
      out.push({ id: b.id, ax: mb.x, ay: mb.y, bx: mt.x, by: mt.y, r: 7 * sz, ...sv, ...segMeta(mb, mt) })
    }
    return out
  }

  return {
    layout,
    reset,
    surfaceY,
    merge,
    hitBoat,
    step,
    capsules,
    poke,
    boats,
    xs,
    ys,
    foam,
    get bottom() {
      return bottom
    },
    get level() {
      return level
    },
    get merges() {
      return merges
    },
    get volume() {
      return volume
    },
    get lastHit() {
      return lastHit
    },
    get activity() {
      return hitsWindow
    },
    heights: hgt,
  }
}

function segMeta(a, b) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy) || 1
  return { dx, dy, len, l2: len * len, nx: -dy / len, ny: dx / len }
}
