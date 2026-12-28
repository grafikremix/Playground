// Homepage backdrop. Everything lives in world space on one of a few depth
// planes; a plane slides at `depth` times the scroll, so far things crawl and
// near things pass. Content moves at 1, so all of it reads as behind the page.
//
//   deep grid .05 → grid + power lines + streaks .16 → instruments .3 → dust .08–.62
//
// The world is generated in bands from a seed, so it is endless, stays put when
// you scroll back, and only the bands on screen are ever drawn.

const ICE = '183,236,255'
const HI = '231,248,255'
const DEEP = 0.05
const GRID = 0.16
const NEAR = 0.3
const BAND = 9 // cells per band
const TAU = Math.PI * 2

const ink = (a, c = ICE) => `rgba(${c},${a})`
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

function seeded(n) {
  let s = (Math.imul(n + 101, 2654435761) ^ 0x9e3779b9) >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// soft round light, drawn once and stamped
function glowSprite() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0, ink(0.95, HI))
  r.addColorStop(0.12, ink(0.5))
  r.addColorStop(0.4, ink(0.12))
  r.addColorStop(1, ink(0))
  g.fillStyle = r
  g.fillRect(0, 0, 64, 64)
  return c
}

export function mountTronBg() {
  if (typeof document === 'undefined') return
  const { body } = document
  if (!body || !body.classList.contains('home')) return
  if (body.querySelector(':scope > .tron-bg')) return

  const canvas = document.createElement('canvas')
  canvas.className = 'tron-bg'
  canvas.setAttribute('aria-hidden', 'true')
  body.insertBefore(canvas, body.firstChild)
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const mql = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  const glow = glowSprite()
  const copy = document.querySelectorAll('.mast h1, .mast .lede')
  let reduced = !!mql?.matches
  let w = 0
  let h = 0
  let dpr = 1
  let cell = 48
  let ox = 0
  let cols = 8
  let raf = 0
  let last = 0
  let clock = 0
  let scroll = 0
  let speed = 0 // smoothed scroll speed, px/s
  let nextStreak = 0.5
  let bands = new Map()
  let streaks = []
  let sparks = []
  let dust = []

  const snap = (v) => (Math.round(v * dpr) + 0.5) / dpr

  /* ---------- world ---------- */

  // A power line: straight runs on the grid, 45° corners, like a circuit trace.
  function makeLine(rnd, gx, gy, vertical, runs) {
    const pts = [[gx, gy]]
    let x = gx
    let y = gy
    let v = vertical
    let sx = x > cols / 2 ? -1 : 1
    for (let i = 0; i < runs; i++) {
      const n = 2 + ((rnd() * 4) | 0)
      if (v) y += n
      else x += sx * n
      pts.push([x, y])
      if (i === runs - 1) break
      if (v) sx = x <= 1 ? 1 : x >= cols - 1 ? -1 : rnd() < 0.5 ? 1 : -1
      x += sx
      y += 1
      pts.push([x, y])
      if (rnd() < 0.55) v = !v
    }
    return finish(pts)
  }

  function finish(grid) {
    const pts = grid.map(([x, y]) => [ox + x * cell, y * cell])
    const at = [0]
    for (let i = 1; i < pts.length; i++) {
      at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
    }
    const ys = pts.map((p) => p[1])
    return { pts, at, len: at[at.length - 1], top: Math.min(...ys), bot: Math.max(...ys), heat: 0, end: 0 }
  }

  function band(k) {
    let b = bands.get(k)
    if (b) return b
    const rnd = seeded(k)
    const y0 = k * BAND
    const lines = []
    // Rails run down the margins, so there is always a wire beside the tiles.
    const side = k & 1 ? cols : 0
    const inn = side ? -1 : 1
    const a = 1 + ((rnd() * 2) | 0)
    lines.push(finish([
      [side + inn * 2, y0 + a - 1],
      [side + inn, y0 + a - 1],
      [side, y0 + a],
      [side, y0 + a + 6],
      [side + inn, y0 + a + 7],
      [side + inn * (3 + ((rnd() * 3) | 0)), y0 + a + 7],
    ]))
    const other = side ? 0 : cols
    lines.push(finish([[other, y0 + 2 + ((rnd() * 2) | 0)], [other, y0 + BAND + 1]]))
    const extra = Math.round(clamp(cols / 6, 1, 4))
    for (let i = 0; i < extra; i++) {
      lines.push(makeLine(rnd, Math.round(rnd() * cols), y0 + ((rnd() * BAND) | 0), rnd() < 0.5, 2 + ((rnd() * 2) | 0)))
    }
    // Instruments: one dial per band, hung off alternating edges, plus small marks.
    const right = !(k & 1)
    const r = clamp(w * 0.2, 74, 170) * (0.8 + rnd() * 0.45)
    const dial = {
      x: k === 0 ? w * 0.87 : right ? w - r * (0.1 + rnd() * 0.5) : r * (0.1 + rnd() * 0.5),
      y: k === 0 ? clamp(h * 0.13, 84, 190) : (y0 + 2 + rnd() * 5) * cell,
      r: k === 0 ? clamp(w * 0.24, 88, 190) : r,
      turn: rnd() * TAU,
      dir: rnd() < 0.5 ? 1 : -1,
    }
    const marks = []
    for (let i = 0; i < 2; i++) {
      marks.push({
        kind: rnd() < 0.5 ? 'hatch' : 'dots',
        x: ox + Math.round(rnd() * (cols - 3)) * cell,
        y: (y0 + rnd() * BAND) * cell,
        n: 9 + ((rnd() * 12) | 0),
      })
    }
    b = { lines, dial, marks }
    bands.set(k, b)
    if (bands.size > 40) bands.delete(bands.keys().next().value)
    return b
  }

  function eachBand(off, pad, fn) {
    const bh = BAND * cell
    const from = Math.floor((off - pad) / bh)
    const to = Math.floor((off + h + pad) / bh)
    for (let k = from; k <= to; k++) fn(band(k))
  }

  function seedDust() {
    const n = Math.round(clamp((w * h) / 7200, 44, 130))
    dust = Array.from({ length: n }, () => {
      const z = Math.random() ** 1.7 // most of it far away
      return {
        x: Math.random() * w,
        y: Math.random() * h,
        depth: 0.08 + z * 0.54,
        r: 0.35 + z * 0.95,
        a: 0.1 + z * 0.24,
        vx: (Math.random() - 0.5) * (2 + z * 5),
        vy: -(0.8 + z * 4),
        tw: Math.random() * TAU,
      }
    })
  }

  function size() {
    // The canvas is 100lvh tall in CSS, so Safari's collapsing address bar
    // neither resizes nor resets it.
    const nw = Math.max(1, canvas.clientWidth || window.innerWidth)
    const nh = Math.max(1, canvas.clientHeight || window.innerHeight)
    const nd = Math.min(2, window.devicePixelRatio || 1)
    if (nw === w && nh === h && nd === dpr) return false
    const relaid = nw !== w
    const taller = nh > h
    w = nw
    h = nh
    dpr = nd
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    if (relaid) {
      ox = w < 1024 ? 11 : Math.min(36, w * 0.0225)
      cols = Math.max(6, Math.round((w - ox * 2) / (w < 720 ? 46 : 64)))
      cell = (w - ox * 2) / cols
      bands = new Map()
      streaks = []
      sparks = []
    }
    if (relaid || taller) seedDust()
    return true
  }

  /* ---------- light ---------- */

  function pointAt(line, d) {
    const { pts, at } = line
    let i = 1
    while (i < at.length - 1 && at[i] < d) i++
    const t = clamp((d - at[i - 1]) / (at[i] - at[i - 1] || 1), 0, 1)
    return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]
  }

  function launch() {
    const off = scroll * GRID
    const pool = []
    eachBand(off, 0, (b) => {
      for (const l of b.lines) {
        if (l.bot > off + 30 && l.top < off + h - 30 && !streaks.some((s) => s.line === l)) pool.push(l)
      }
    })
    if (!pool.length) return
    const line = pool[(Math.random() * pool.length) | 0]
    streaks.push({
      line,
      d: 0,
      back: Math.random() < 0.4,
      v: 105 + Math.random() * 95,
      tail: 80 + Math.random() * 90,
      a: 0.55 + Math.random() * 0.35,
    })
  }

  function step(dt) {
    clock += dt
    const rush = clamp(Math.abs(speed) / 1600, 0, 1)
    nextStreak -= dt * (1 + rush)
    if (nextStreak <= 0) {
      if (streaks.length < (w < 720 ? 3 : 5)) launch()
      nextStreak = 0.7 + Math.random() * 1.7
    }
    for (const s of streaks) {
      s.d += s.v * (1 + rush * 0.8) * dt
      s.line.heat = Math.min(1, s.line.heat + dt * 1.6)
      if (!s.hit && s.d >= s.line.len) {
        s.hit = true
        const p = pointAt(s.line, s.back ? 0 : s.line.len)
        sparks.push({ x: p[0], y: p[1], t: 0 })
      }
    }
    streaks = streaks.filter((s) => s.d - s.tail < s.line.len)
    for (const k of sparks) k.t += dt
    sparks = sparks.filter((k) => k.t < 1.1)
    for (const b of bands.values()) for (const l of b.lines) l.heat *= Math.exp(-dt * 0.9)
    for (const p of dust) {
      p.x = (p.x + p.vx * dt + w + 8) % (w + 8)
      p.y += p.vy * dt
    }
  }

  /* ---------- drawing ---------- */

  function gridPlane(size, off, x0, alpha) {
    ctx.strokeStyle = ink(alpha)
    ctx.beginPath()
    for (let x = x0; x <= w + 1; x += size) {
      ctx.moveTo(snap(x), 0)
      ctx.lineTo(snap(x), h)
    }
    for (let y = -(((off % size) + size) % size); y <= h; y += size) {
      ctx.moveTo(0, snap(y))
      ctx.lineTo(w, snap(y))
    }
    ctx.stroke()
  }

  function drawLines(off) {
    eachBand(off, BAND * cell, (b) => {
      for (const l of b.lines) {
        if (l.bot < off - 4 || l.top > off + h + 4) continue
        ctx.strokeStyle = ink(0.13 + l.heat * 0.12)
        ctx.beginPath()
        l.pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](snap(x), snap(y - off)))
        ctx.stroke()
        const a = l.pts[0]
        const z = l.pts[l.pts.length - 1]
        ctx.fillStyle = ink(0.3 + l.heat * 0.3)
        ctx.beginPath()
        ctx.arc(snap(a[0]), snap(a[1] - off), 1.6, 0, TAU)
        ctx.fill()
        ctx.fillStyle = '#02050c'
        ctx.beginPath()
        ctx.arc(snap(z[0]), snap(z[1] - off), 2.6, 0, TAU)
        ctx.fill()
        ctx.strokeStyle = ink(0.3 + l.heat * 0.3)
        ctx.stroke()
      }
    })
  }

  function drawStreaks(off) {
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineCap = 'round'
    for (const s of streaks) {
      const { line } = s
      const N = 16
      const where = (d) => pointAt(line, s.back ? line.len - d : d)
      const lead = clamp(s.d, 0, line.len)
      // The tail is cut at every corner, so it bends with the wire.
      const cuts = [lead]
      for (let i = 1; i <= N; i++) cuts.push(clamp(s.d - (s.tail * i) / N, 0, line.len))
      for (const c of line.at) {
        const d = s.back ? line.len - c : c
        if (d < lead && d > s.d - s.tail) cuts.push(d)
      }
      cuts.sort((p, q) => q - p)
      let p = where(cuts[0])
      for (let i = 1; i < cuts.length; i++) {
        const q = where(cuts[i])
        if (cuts[i] !== cuts[i - 1]) {
          const f = clamp(1 - (s.d - cuts[i]) / s.tail, 0, 1) ** 2 * s.a
          ctx.beginPath()
          ctx.moveTo(p[0], p[1] - off)
          ctx.lineTo(q[0], q[1] - off)
          ctx.strokeStyle = ink(f * 0.14)
          ctx.lineWidth = 4
          ctx.stroke()
          ctx.strokeStyle = ink(f * 0.8, HI)
          ctx.lineWidth = 1.1
          ctx.stroke()
        }
        p = q
      }
      if (s.d > line.len) continue
      const [hx, hy] = where(lead)
      const y = hy - off
      ctx.globalAlpha = s.a * clamp(s.d / 30, 0, 1)
      ctx.drawImage(glow, hx - 13, y - 13, 26, 26)
      // Grid crossings near the head catch a little of the light.
      const gx = Math.round((hx - ox) / cell)
      const gy = Math.round(hy / cell)
      ctx.fillStyle = ink(1)
      for (let i = -2; i <= 2; i++) {
        for (let j = -2; j <= 2; j++) {
          const nx = ox + (gx + i) * cell
          const ny = (gy + j) * cell
          const f = 1 - Math.hypot(nx - hx, ny - hy) / (cell * 2)
          if (f <= 0) continue
          ctx.globalAlpha = f * f * 0.5 * s.a
          ctx.fillRect(snap(nx) - 2.5, snap(ny - off) - 0.5, 5, 1)
          ctx.fillRect(snap(nx) - 0.5, snap(ny - off) - 2.5, 1, 5)
        }
      }
      ctx.globalAlpha = 1
    }
    for (const k of sparks) {
      const f = 1 - k.t / 1.1
      ctx.globalAlpha = f * f * 0.8
      ctx.drawImage(glow, k.x - 15, k.y - off - 15, 30, 30)
      ctx.globalAlpha = f * 0.3
      ctx.strokeStyle = ink(1)
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(k.x, k.y - off, 3 + k.t * 13, 0, TAU)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    ctx.lineCap = 'butt'
    ctx.lineWidth = 1
    ctx.globalCompositeOperation = 'source-over'
  }

  function ring(r, a, from, to, width = 1, dash) {
    ctx.strokeStyle = ink(a)
    ctx.lineWidth = width
    if (dash) ctx.setLineDash(dash)
    ctx.beginPath()
    ctx.arc(0, 0, r, from, to)
    ctx.stroke()
    if (dash) ctx.setLineDash([])
  }

  function drawDial(d, off) {
    const y = d.y - off
    const R = d.r * 1.3
    if (y < -R || y > h + R) return
    // Scrolling winds the dials a touch, like they are geared to the page.
    const t = d.turn + d.dir * (clock * 0.045 + scroll * 0.0007)
    ctx.save()
    ctx.translate(d.x, y)
    ctx.rotate(t)
    ring(d.r, 0.13, 0, TAU)
    ring(d.r * 0.93, 0.15, 0.4, 3.5, 2.5)
    ring(d.r * 1.12, 0.12, 4.1, 5.3, 5, [1, 5])
    ctx.strokeStyle = ink(0.16)
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(0, 0, d.r * 1.24, -0.35, 0.45)
    ctx.arc(0, 0, d.r, 0.45, -0.35, true)
    ctx.closePath()
    ctx.stroke()
    ctx.rotate(-t * 2.3)
    ring(d.r * 0.76, 0.13, 0, TAU * 0.72, 6, [1, 4])
    ring(d.r * 0.66, 0.1, 0, TAU)
    ctx.rotate(t * 3.1)
    ring(d.r * 0.44, 0.13, 0.2, 2.2)
    ring(d.r * 0.44, 0.13, 3.3, 5.3)
    ring(d.r * 0.3, 0.1, 0, TAU, 1, [2, 5])
    ctx.restore()
  }

  function drawMark(m, off) {
    const y = m.y - off
    if (y < -40 || y > h + 10) return
    if (m.kind === 'hatch') {
      ctx.strokeStyle = ink(0.13)
      ctx.lineWidth = 2
      ctx.beginPath()
      for (let i = 0; i < m.n; i++) {
        ctx.moveTo(m.x + i * 6, y + 6)
        ctx.lineTo(m.x + i * 6 + 5, y)
      }
      ctx.stroke()
      ctx.lineWidth = 1
    } else {
      ctx.fillStyle = ink(0.15)
      for (let i = 0; i < m.n; i++) for (let j = 0; j < 4; j++) ctx.fillRect(m.x + i * 7, y + j * 7, 1.5, 1.5)
    }
  }

  function drawDust() {
    const span = h + 24
    const smear = clamp(speed / 60, -26, 26)
    ctx.fillStyle = ink(1, HI)
    for (const p of dust) {
      const y = ((((p.y - scroll * p.depth) % span) + span) % span) - 12
      ctx.globalAlpha = p.a * (0.72 + 0.28 * Math.sin(clock * 0.9 + p.tw))
      const long = Math.abs(smear * p.depth)
      if (long > 1.5) {
        ctx.fillRect(p.x, smear > 0 ? y : y - long, p.r * 1.4, p.r * 1.4 + long)
      } else {
        ctx.beginPath()
        ctx.arc(p.x, y, p.r, 0, TAU)
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1
  }

  // Dim the backdrop softly behind the title and copy so they stay easy to read.
  function quiet() {
    ctx.globalCompositeOperation = 'destination-out'
    for (const el of copy) {
      const b = el.getBoundingClientRect()
      if (b.bottom < -60 || b.top > h) continue
      for (const [grow, a] of [[14, 0.3], [6, 0.3], [0, 0.25]]) {
        ctx.fillStyle = `rgba(0,0,0,${a})`
        ctx.beginPath()
        if (ctx.roundRect) ctx.roundRect(b.left - grow, b.top - grow, b.width + grow * 2, b.height + grow * 2, 14 + grow)
        else ctx.rect(b.left - grow, b.top - grow, b.width + grow * 2, b.height + grow * 2)
        ctx.fill()
      }
    }
    ctx.globalCompositeOperation = 'source-over'
  }

  function paint() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    ctx.lineWidth = 1
    const g = scroll * GRID
    const n = scroll * NEAR
    gridPlane(cell / 2, scroll * DEEP + cell * 0.2, ox + cell * 0.25, 0.022)
    gridPlane(cell, g, ox, 0.062)
    eachBand(n, 240, (b) => {
      drawDial(b.dial, n)
      b.marks.forEach((m) => drawMark(m, n))
    })
    ctx.lineWidth = 1
    drawLines(g)
    if (!reduced) drawStreaks(g)
    quiet()
    if (!reduced) drawDust()
  }

  /* ---------- loop ---------- */

  function tick(now) {
    raf = requestAnimationFrame(tick)
    const dt = clamp((now - last) / 1000, 0.001, 0.05)
    last = now
    // The planes ease after the finger and settle, instead of stopping dead.
    const was = scroll
    scroll += ((window.scrollY || 0) - scroll) * (1 - Math.exp(-dt * 9))
    speed += ((scroll - was) / dt - speed) * (1 - Math.exp(-dt * 12))
    step(dt)
    paint()
  }

  function start() {
    cancelAnimationFrame(raf)
    raf = 0
    if (document.hidden) return
    if (reduced) {
      scroll = speed = 0
      paint()
      return
    }
    last = performance.now()
    scroll = window.scrollY || 0
    raf = requestAnimationFrame(tick)
  }

  size()
  start()
  window.addEventListener('resize', () => size() && paint())
  document.addEventListener('visibilitychange', start)
  // Back button: Safari restores the page frozen
  window.addEventListener('pageshow', (e) => e.persisted && start())
  mql?.addEventListener?.('change', () => {
    reduced = mql.matches
    start()
  })
}
