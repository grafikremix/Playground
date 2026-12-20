// Particle water with double density relaxation (Clavet et al. 2005): pressure keeps the body
// incompressible, near-pressure and the negative branch give it surface tension and cohesion.
// Lines are capsules swept against each particle's path, so nothing can pass through them.

export const H = 16
export const GRAVITY = 1250
const REST = 2.6
const K = 0.045
const K_NEAR = 0.11
const SIGMA = 0.15
const BETA = 0.001
const VMAX = 1150
const DRAG = 0.9995
const PAIR_CAP = 40

export function createFluid({ max = 1600 } = {}) {
  const x = new Float32Array(max)
  const y = new Float32Array(max)
  const px = new Float32Array(max)
  const py = new Float32Array(max)
  const vx = new Float32Array(max)
  const vy = new Float32Array(max)
  const foam = new Float32Array(max)
  const born = new Float32Array(max)
  const rho = new Float32Array(max)
  const rhoN = new Float32Array(max)
  const cellOf = new Int32Array(max)
  const sorted = new Int32Array(max)
  const dead = new Uint8Array(max)
  const pairI = new Int32Array(max * PAIR_CAP)
  const pairJ = new Int32Array(max * PAIR_CAP)
  const pairQ = new Float32Array(max * PAIR_CAP)
  const pairX = new Float32Array(max * PAIR_CAP)
  const pairY = new Float32Array(max * PAIR_CAP)
  let pairs = 0
  let n = 0
  let W = 390
  let WH = 2600
  let cols = 1
  let rows = 1
  let cellStart = new Int32Array(1)
  let cellCount = new Int32Array(1)
  let clock = 0

  let segs = []
  const SEG_CELL = 48
  let segCols = 1
  let segRows = 1
  let segGrid = []
  let lineR = 7.5
  let tunnels = 0
  let impactsFrame = 0
  let maxImpact = 0

  function setBounds(w, h) {
    W = w
    WH = h
    cols = Math.ceil(W / H) + 2
    rows = Math.ceil((WH + 400) / H) + 2
    cellStart = new Int32Array(cols * rows + 1)
    cellCount = new Int32Array(cols * rows + 1)
    indexSegs()
  }

  function cell(xx, yy) {
    let cx = Math.floor(xx / H) + 1
    let cy = Math.floor((yy + 300) / H) + 1
    if (cx < 0) cx = 0
    else if (cx >= cols) cx = cols - 1
    if (cy < 0) cy = 0
    else if (cy >= rows) cy = rows - 1
    return cy * cols + cx
  }

  function add(ax, ay, avx, avy) {
    if (n >= max) return -1
    const i = n++
    x[i] = ax
    y[i] = ay
    px[i] = ax
    py[i] = ay
    vx[i] = avx
    vy[i] = avy
    foam[i] = 0
    born[i] = clock
    dead[i] = 0
    return i
  }

  function clear() {
    n = 0
  }

  function setLines(list, radius) {
    lineR = radius
    segs = list.map((s) => {
      const dx = s.bx - s.ax
      const dy = s.by - s.ay
      const len = Math.hypot(dx, dy) || 1
      return { ax: s.ax, ay: s.ay, bx: s.bx, by: s.by, dx, dy, len, l2: len * len, nx: -dy / len, ny: dx / len }
    })
    indexSegs()
  }

  function indexSegs() {
    segCols = Math.ceil(W / SEG_CELL) + 2
    segRows = Math.ceil((WH + 400) / SEG_CELL) + 2
    segGrid = new Array(segCols * segRows)
    for (let k = 0; k < segs.length; k++) {
      const s = segs[k]
      const pad = lineR + 12
      const c0 = Math.max(0, Math.floor((Math.min(s.ax, s.bx) - pad) / SEG_CELL) + 1)
      const c1 = Math.min(segCols - 1, Math.floor((Math.max(s.ax, s.bx) + pad) / SEG_CELL) + 1)
      const r0 = Math.max(0, Math.floor((Math.min(s.ay, s.by) - pad + 300) / SEG_CELL) + 1)
      const r1 = Math.min(segRows - 1, Math.floor((Math.max(s.ay, s.by) + pad + 300) / SEG_CELL) + 1)
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const id = r * segCols + c
          ;(segGrid[id] || (segGrid[id] = [])).push(k)
        }
      }
    }
  }

  const near = []
  const stamp = new Int32Array(4096)
  let stampId = 1
  function segsNear(x0, y0, x1, y1) {
    near.length = 0
    if (!segs.length) return near
    stampId++
    if (stamp.length < segs.length) return segs.map((_, k) => k)
    const c0 = Math.max(0, Math.floor(Math.min(x0, x1) / SEG_CELL) + 1)
    const c1 = Math.min(segCols - 1, Math.floor(Math.max(x0, x1) / SEG_CELL) + 1)
    const r0 = Math.max(0, Math.floor((Math.min(y0, y1) + 300) / SEG_CELL) + 1)
    const r1 = Math.min(segRows - 1, Math.floor((Math.max(y0, y1) + 300) / SEG_CELL) + 1)
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const list = segGrid[r * segCols + c]
        if (!list) continue
        for (const k of list) {
          if (stamp[k] === stampId) continue
          stamp[k] = stampId
          near.push(k)
        }
      }
    }
    return near
  }

  function buildGrid() {
    cellCount.fill(0)
    for (let i = 0; i < n; i++) {
      const c = cell(x[i], y[i])
      cellOf[i] = c
      cellCount[c]++
    }
    let acc = 0
    for (let c = 0; c < cellCount.length; c++) {
      cellStart[c] = acc
      acc += cellCount[c]
      cellCount[c] = 0
    }
    for (let i = 0; i < n; i++) {
      const c = cellOf[i]
      sorted[cellStart[c] + cellCount[c]++] = i
    }
  }

  function findPairs() {
    pairs = 0
    const cap = pairI.length
    for (let i = 0; i < n; i++) {
      const c = cellOf[i]
      const cy = (c / cols) | 0
      const cx = c - cy * cols
      for (let oy = -1; oy <= 1; oy++) {
        const ry = cy + oy
        if (ry < 0 || ry >= rows) continue
        for (let ox = -1; ox <= 1; ox++) {
          const rx = cx + ox
          if (rx < 0 || rx >= cols) continue
          const cc = ry * cols + rx
          const s = cellStart[cc]
          const e = s + cellCount[cc]
          for (let k = s; k < e; k++) {
            const j = sorted[k]
            if (j <= i) continue
            const dx = x[j] - x[i]
            const dy = y[j] - y[i]
            const r2 = dx * dx + dy * dy
            if (r2 >= H * H || r2 < 1e-8) continue
            if (pairs >= cap) return
            const r = Math.sqrt(r2)
            pairI[pairs] = i
            pairJ[pairs] = j
            pairQ[pairs] = r / H
            pairX[pairs] = dx / r
            pairY[pairs] = dy / r
            pairs++
          }
        }
      }
    }
  }

  function relax() {
    rho.fill(0, 0, n)
    rhoN.fill(0, 0, n)
    for (let p = 0; p < pairs; p++) {
      const m = 1 - pairQ[p]
      const m2 = m * m
      const m3 = m2 * m
      rho[pairI[p]] += m2
      rho[pairJ[p]] += m2
      rhoN[pairI[p]] += m3
      rhoN[pairJ[p]] += m3
    }
    for (let p = 0; p < pairs; p++) {
      const i = pairI[p]
      const j = pairJ[p]
      const m = 1 - pairQ[p]
      let P = K * (rho[i] + rho[j] - 2 * REST) * 0.5
      if (P < 0) P *= 0.2
      const Pn = K_NEAR * (rhoN[i] + rhoN[j]) * 0.5
      let D = H * (P * m + Pn * m * m) * 0.5
      if (D > H * 0.25) D = H * 0.25
      else if (D < -H * 0.03) D = -H * 0.03
      const dx = D * pairX[p]
      const dy = D * pairY[p]
      x[i] -= dx
      y[i] -= dy
      x[j] += dx
      y[j] += dy
    }
  }

  function viscosity(dt) {
    const inv = 1 / dt
    for (let p = 0; p < pairs; p++) {
      const i = pairI[p]
      const j = pairJ[p]
      const nx = pairX[p]
      const ny = pairY[p]
      const ux = (x[i] - px[i] - (x[j] - px[j])) * inv
      const uy = (y[i] - py[i] - (y[j] - py[j])) * inv
      const u = ux * nx + uy * ny
      if (u <= 0) continue
      const m = 1 - pairQ[p]
      const f = Math.min(0.5, m * (SIGMA + BETA * u))
      const I = f * u * dt * 0.5
      x[i] -= I * nx
      y[i] -= I * ny
      x[j] += I * nx
      y[j] += I * ny
    }
  }

  // Resolve one particle against a capsule (a, b, radius R). sX/sY is where the particle started
  // this substep and is always outside every capsule, so its side of the centreline is the truth.
  function hitCapsule(i, s, R, sX, sY, dt, env, dyn) {
    const ax = s.ax
    const ay = s.ay
    const ex = s.dx
    const ey = s.dy
    let cx
    let cy
    let nx
    let ny
    const side0 = ex * (sY - ay) - ey * (sX - ax)
    const mx = x[i] - sX
    const my = y[i] - sY
    const den = ex * my - ey * mx
    let crossed = false
    if (!dyn && Math.abs(den) > 1e-9) {
      const t = ((sX - ax) * my - (sY - ay) * mx) / den
      const u = ((sX - ax) * ey - (sY - ay) * ex) / den
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
        crossed = true
        cx = ax + ex * t
        cy = ay + ey * t
        const sg = side0 >= 0 ? 1 : -1
        nx = s.nx * sg
        ny = s.ny * sg
      }
    }
    if (!crossed) {
      let t = ((x[i] - ax) * ex + (y[i] - ay) * ey) / s.l2
      if (t < 0) t = 0
      else if (t > 1) t = 1
      cx = ax + ex * t
      cy = ay + ey * t
      const dx = x[i] - cx
      const dy = y[i] - cy
      const d2 = dx * dx + dy * dy
      if (d2 >= R * R) return false
      const sideNow = ex * (y[i] - ay) - ey * (x[i] - ax)
      const d = Math.sqrt(d2)
      if (t > 0 && t < 1 && (d < 1e-4 || (side0 !== 0 && sideNow * side0 < 0))) {
        const sg = side0 >= 0 ? 1 : -1
        nx = s.nx * sg
        ny = s.ny * sg
      } else if (d < 1e-4) {
        const sg = side0 >= 0 ? 1 : -1
        nx = s.nx * sg
        ny = s.ny * sg
      } else {
        nx = dx / d
        ny = dy / d
      }
    }
    const inv = 1 / dt
    const vix = (x[i] - px[i]) * inv - (s.vx || 0)
    const viy = (y[i] - py[i]) * inv - (s.vy || 0)
    const vn = vix * nx + viy * ny
    const vn0 = (vx[i] - (s.vx || 0)) * nx + (vy[i] - (s.vy || 0)) * ny
    x[i] = cx + nx * (R + 0.01)
    y[i] = cy + ny * (R + 0.01)
    let ox = vix
    let oy = viy
    if (vn < 0) {
      const speed0 = Math.hypot(vx[i], vy[i]) || 1
      const imp = Math.max(0, -vn0)
      const perp = Math.min(1, imp / speed0)
      const p3 = perp * perp * perp
      const tx = vix - vn * nx
      const ty = viy - vn * ny
      const e = imp > 450 ? Math.min(0.24, (imp - 450) / 1800) * p3 * p3 : 0
      // Head-on hits lose most of their energy in the jump; glancing ones keep gliding.
      const mu = imp < 60 ? 0.06 : 0.012 + 0.4 * p3 * p3 * Math.min(1, imp / 700)
      ox = tx * (1 - mu) - e * vn * nx
      oy = ty * (1 - mu) - e * vn * ny
      if (imp > 260 && perp > 0.93) {
        const kick = (Math.random() - 0.5) * imp * 0.12
        ox += -ny * kick
        oy += nx * kick
      }
      foam[i] = Math.min(1, foam[i] + imp / 700)
      if (imp > maxImpact) maxImpact = imp
      impactsFrame += imp > 120 ? 1 : 0
      if (dyn) env.onDynHit?.(s.id, x[i], y[i], (vix - ox) * 0.001, (viy - oy) * 0.001, imp)
      else env.onImpact?.(x[i], y[i], imp, perp, nx, ny)
    }
    px[i] = x[i] - (ox + (s.vx || 0)) * dt
    py[i] = y[i] - (oy + (s.vy || 0)) * dt
    return true
  }

  function collide(dt, env, sxArr, syArr) {
    const R = lineR
    const dyn = env.dyn || []
    for (let i = 0; i < n; i++) {
      const sX = sxArr[i]
      const sY = syArr[i]
      if (segs.length) {
        for (let it = 0; it < 3; it++) {
          const list = segsNear(sX - R, sY - R, x[i] + R, y[i] + R)
          if (!list.length) break
          let any = false
          for (let k = 0; k < list.length; k++) {
            const s = segs[list[k]]
            if (hitCapsule(i, s, R, sX, sY, dt, env, false)) any = true
          }
          if (!any) break
        }
      }
      for (let k = 0; k < dyn.length; k++) hitCapsule(i, dyn[k], dyn[k].r, sX, sY, dt, env, true)
      const pr = 3
      if (x[i] < pr) {
        x[i] = pr
        if (px[i] < x[i]) px[i] = x[i] + (x[i] - px[i]) * 0.2
      } else if (x[i] > W - pr) {
        x[i] = W - pr
        if (px[i] > x[i]) px[i] = x[i] - (px[i] - x[i]) * 0.2
      }
    }
  }

  // Counts any substep path that crosses a line centreline: the zero-tunnelling invariant.
  function audit(sxArr, syArr) {
    if (!segs.length) return
    for (let i = 0; i < n; i++) {
      const sX = sxArr[i]
      const sY = syArr[i]
      const mx = x[i] - sX
      const my = y[i] - sY
      if (mx * mx + my * my < 1e-6) continue
      const list = segsNear(sX, sY, x[i], y[i])
      for (let k = 0; k < list.length; k++) {
        const s = segs[list[k]]
        const den = s.dx * my - s.dy * mx
        if (Math.abs(den) < 1e-9) continue
        const t = ((sX - s.ax) * my - (sY - s.ay) * mx) / den
        const u = ((sX - s.ax) * s.dy - (sY - s.ay) * s.dx) / den
        if (t > 0.001 && t < 0.999 && u > 0.001 && u < 0.999) tunnels++
      }
    }
  }

  const sxBuf = new Float32Array(max)
  const syBuf = new Float32Array(max)

  function substep(dt, env) {
    clock += dt
    const g = GRAVITY * dt
    for (let i = 0; i < n; i++) {
      let ux = vx[i] * DRAG
      let uy = vy[i] * DRAG + g
      const sp = ux * ux + uy * uy
      if (sp > VMAX * VMAX) {
        const k = VMAX / Math.sqrt(sp)
        ux *= k
        uy *= k
      }
      vx[i] = ux
      vy[i] = uy
      sxBuf[i] = x[i]
      syBuf[i] = y[i]
      px[i] = x[i]
      py[i] = y[i]
      x[i] += ux * dt
      y[i] += uy * dt
      foam[i] *= 0.985
    }
    buildGrid()
    findPairs()
    viscosity(dt)
    relax()
    collide(dt, env, sxBuf, syBuf)
    if (env.audit) audit(sxBuf, syBuf)
    const inv = 1 / dt
    let w = 0
    for (let i = 0; i < n; i++) {
      vx[i] = (x[i] - px[i]) * inv
      vy[i] = (y[i] - py[i]) * inv
      const fy = env.floorY ? env.floorY(x[i]) : WH
      const gone = y[i] >= fy || y[i] < -260 || !Number.isFinite(x[i] + y[i])
      if (gone) {
        if (y[i] >= fy && Number.isFinite(x[i])) env.onMerge?.(x[i], vx[i], vy[i])
        continue
      }
      if (w !== i) {
        x[w] = x[i]
        y[w] = y[i]
        px[w] = px[i]
        py[w] = py[i]
        vx[w] = vx[i]
        vy[w] = vy[i]
        foam[w] = foam[i]
        born[w] = born[i]
        rho[w] = rho[i]
      }
      w++
    }
    n = w
  }

  function step(dt, substeps, env) {
    impactsFrame = 0
    maxImpact = 0
    const h = dt / substeps
    for (let k = 0; k < substeps; k++) substep(h, env)
  }

  return {
    x,
    y,
    vx,
    vy,
    foam,
    rho,
    get count() {
      return n
    },
    get max() {
      return max
    },
    get tunnels() {
      return tunnels
    },
    get impacts() {
      return impactsFrame
    },
    get maxImpact() {
      return maxImpact
    },
    get pairs() {
      return pairs
    },
    get lineR() {
      return lineR
    },
    setBounds,
    setLines,
    add,
    clear,
    step,
  }
}
