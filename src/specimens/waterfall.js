import { unlock } from '../lib/audio.js'
import { isLive } from '../lib/play.js'
import { viewSize, watchFrame } from '../lib/canvas.js'
import { createFluid, H } from './waterfall-edit/fluid.js'
import { createBasin } from './waterfall-edit/basin.js'
import { createWaterRenderer } from './waterfall-edit/render.js'
import { createWaterSound } from './waterfall-edit/sound.js'

const SCREENS = 3
const LINE_R = 7.5
const STEP = 1 / 60
const SUBSTEPS = 3
const RATES = ['slow', 'medium', 'fast']
const LABEL = { slow: 'Slow', medium: 'Med', fast: 'Fast' }
const PRESSURE = {
  slow: { rate: 60, row: 2, speed: 220 },
  medium: { rate: 120, row: 2, speed: 420 },
  fast: { rate: 210, row: 3, speed: 500 },
}
const MIST_MAX = 320
const ICE = '#b7ecff'
const CANVAS_CSS = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;pointer-events:none;'

function clamp(n, a, b) {
  return Math.max(a, Math.min(b, n))
}

function capacity() {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  const cores = Number(navigator.hardwareConcurrency) || 4
  return coarse || cores <= 4 ? 1500 : 2200
}

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax
  const dy = by - ay
  const l2 = dx * dx + dy * dy || 1
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1)
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t))
}

function simplify(pts, eps) {
  if (pts.length < 3) return pts.slice()
  let max = 0
  let idx = 0
  const a = pts[0]
  const b = pts[pts.length - 1]
  for (let i = 1; i < pts.length - 1; i++) {
    const d = segDist(pts[i].x, pts[i].y, a.x, a.y, b.x, b.y)
    if (d > max) {
      max = d
      idx = i
    }
  }
  if (max <= eps) return [a, b]
  return simplify(pts.slice(0, idx + 1), eps).slice(0, -1).concat(simplify(pts.slice(idx), eps))
}

function chaikin(pts) {
  if (pts.length < 3) return pts.slice()
  const out = [pts[0]]
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    out.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 })
    out.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 })
  }
  out.push(pts[pts.length - 1])
  return out
}

function smooth(raw) {
  const pts = []
  for (const p of raw) {
    const last = pts[pts.length - 1]
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= 2) pts.push({ x: p.x, y: p.y })
  }
  if (pts.length < 2) return pts
  return simplify(chaikin(chaikin(pts)), 0.9)
}

function strokeLength(pts) {
  let L = 0
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
  return L
}

export function mount(stage, { still, peek } = {}) {
  const preview = !!(still || peek)
  const wrap = document.createElement('div')
  wrap.className = 'wf-wrap wfe'
  wrap.style.cssText =
    'position:absolute;inset:0;width:100%;height:100%;touch-action:none;overflow:hidden;overscroll-behavior:none;-webkit-user-select:none;user-select:none;background:#02050c;'
  const bg = document.createElement('canvas')
  bg.className = 'wf-bg'
  bg.style.cssText = `${CANVAS_CSS}z-index:0;`
  const water = document.createElement('canvas')
  water.className = 'wf-fluid'
  water.style.cssText = `${CANVAS_CSS}z-index:1;`
  const overlay = document.createElement('canvas')
  overlay.className = 'wf-overlay'
  overlay.style.cssText = `${CANVAS_CSS}z-index:2;`
  const hit = document.createElement('div')
  hit.className = 'wf-hit'
  hit.setAttribute('aria-hidden', 'true')
  const hud = document.createElement('div')
  hud.className = 'wf-hud wfe-hud'
  hud.innerHTML = `
    <div class="wfe-bar">
      <div class="wfe-gauge" role="slider" tabindex="0" aria-label="Pressure" aria-valuemin="0" aria-valuemax="2" aria-valuenow="1" aria-valuetext="Med">
        <div class="wfe-track">
          <span class="wfe-notch" style="left:0%"></span>
          <span class="wfe-notch" style="left:50%"></span>
          <span class="wfe-notch" style="left:100%"></span>
          <span class="wfe-fill"></span>
          <span class="wfe-knob"></span>
        </div>
        <div class="wfe-labels" aria-hidden="true">
          <span data-rate="slow">Slow</span><span data-rate="medium">Med</span><span data-rate="fast">Fast</span>
        </div>
      </div>
      <span class="wfe-rule" aria-hidden="true"></span>
      <button type="button" class="wfe-btn wfe-undo">Undo</button>
      <span class="wfe-rule" aria-hidden="true"></span>
      <button type="button" class="wfe-btn wfe-reset">Reset</button>
    </div>`
  if (preview) wrap.append(bg, water, overlay)
  else wrap.append(bg, water, overlay, hit, hud)
  stage.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;'
  stage.replaceChildren(wrap)

  const frame = stage.closest('.stage-frame') || stage
  const bctx = bg.getContext('2d', { alpha: false })
  const octx = overlay.getContext('2d')
  const maxN = capacity()
  const fluid = createFluid({ max: maxN })
  const basin = createBasin()
  const sound = createWaterSound()
  let renderer = null
  try {
    renderer = createWaterRenderer(water, maxN * 3 + MIST_MAX)
  } catch (err) {
    console.warn('waterfall: drawing water with canvas 2d', err)
    const flat = water.cloneNode()
    water.replaceWith(flat)
    renderer = createWaterRenderer(flat, maxN * 3 + MIST_MAX, { force2d: true })
  }

  const gauge = hud.querySelector('.wfe-gauge')
  const track = hud.querySelector('.wfe-track')
  const knob = hud.querySelector('.wfe-knob')
  const fill = hud.querySelector('.wfe-fill')

  let w = 390
  let h = 844
  let dpr = 1
  let worldH = h * SCREENS
  let camY = 0
  let camV = 0
  let camGoal = null
  let pressure = 'medium'
  const strokes = []
  let drawing = null
  let drawStart = 0
  let lastLineSync = 0
  const mist = []
  const pointers = new Map()
  let mode = 'idle'
  let scrollRef = 0
  let lastScrollT = 0
  let raf = 0
  let last = performance.now()
  let acc = 0
  let emitAcc = 0
  let fps = 60
  let landing = 0
  let time = 0
  let drawn = 0
  let painted = 0
  let simMs = 0
  let paintMs = 0
  let undos = 0
  let resets = 0

  const live = () => isLive()

  function hudH() {
    if (preview || !hud.isConnected) return 0
    return Math.ceil(hud.getBoundingClientRect().height)
  }

  function maxCam() {
    return Math.max(0, worldH - (h - hudH()))
  }

  function setCam(y) {
    camY = clamp(y, 0, maxCam())
  }

  function syncLines() {
    const list = []
    const add = (pts) => {
      for (let i = 0; i < pts.length - 1; i++) list.push({ ax: pts[i].x, ay: pts[i].y, bx: pts[i + 1].x, by: pts[i + 1].y })
    }
    for (const s of strokes) add(s.pts)
    if (drawing && drawing.length > 1) add(smooth(drawing))
    fluid.setLines(list, LINE_R)
  }

  function commitStroke(raw) {
    const pts = smooth(raw)
    if (pts.length < 2 || strokeLength(pts) < 14) return false
    strokes.push({ pts, born: time })
    drawn++
    return true
  }

  function undo() {
    if (!strokes.length) return
    strokes.pop()
    undos++
    syncLines()
  }

  function reset() {
    strokes.length = 0
    drawing = null
    pointers.clear()
    mode = 'idle'
    fluid.clear()
    mist.length = 0
    basin.reset()
    camV = 0
    camGoal = null
    setCam(0)
    emitAcc = 0
    resets++
    syncLines()
    if (preview) seedDemo()
  }

  function seedDemo() {
    const cx = w * 0.5
    const bowl = []
    for (let k = 0; k <= 14; k++) {
      const a = (Math.PI * k) / 14
      bowl.push({ x: cx + 145 - Math.cos(a) * 56, y: 300 + Math.sin(a) * 46 })
    }
    strokes.push({ pts: smooth([{ x: cx - 45, y: 160 }, { x: cx + 45, y: 160 }]), born: 0 })
    strokes.push({ pts: smooth(bowl), born: 0 })
    strokes.push({ pts: smooth([{ x: cx - 185, y: 290 }, { x: cx - 110, y: 330 }, { x: cx - 45, y: 385 }]), born: 0 })
    syncLines()
  }

  function setPressure(next) {
    if (!PRESSURE[next]) return
    pressure = next
    const i = RATES.indexOf(next)
    knob.style.left = `${i * 50}%`
    fill.style.width = `${i * 50}%`
    gauge.setAttribute('aria-valuenow', String(i))
    gauge.setAttribute('aria-valuetext', LABEL[next])
    hud.querySelectorAll('.wfe-labels span').forEach((s) => s.classList.toggle('is-on', s.dataset.rate === next))
  }

  function pressureFromX(clientX) {
    const r = track.getBoundingClientRect()
    const t = r.width > 0 ? (clientX - r.left) / r.width : 0.5
    setPressure(RATES[Math.round(clamp(t, 0, 1) * 2)])
  }

  function emit(dt) {
    // Rows leave the nozzle one rest-spacing apart, so the jet starts as calm water, not compressed.
    const p = PRESSURE[pressure]
    emitAcc += (p.rate / p.row) * dt
    while (emitAcc >= 1) {
      emitAcc -= 1
      const lag = emitAcc / (p.rate / p.row)
      for (let k = 0; k < p.row; k++) {
        const off = (k - (p.row - 1) / 2) * 7 + (Math.random() - 0.5) * 1.5
        if (fluid.add(w * 0.5 + off, 10 + p.speed * lag, off * 1.2, p.speed) < 0) {
          emitAcc = 0
          return
        }
      }
    }
  }

  function spray(x, y, energy, nx, ny, count) {
    for (let k = 0; k < count && mist.length < MIST_MAX; k++) {
      const side = Math.random() < 0.5 ? -1 : 1
      const tx = -ny * side
      const ty = nx * side
      const sp = energy * (0.18 + Math.random() * 0.25)
      mist.push({
        x,
        y,
        vx: tx * sp + nx * sp * 0.6 + (Math.random() - 0.5) * 60,
        vy: ty * sp + ny * sp * 0.6 - Math.random() * 80,
        life: 0.7 + Math.random() * 0.5,
        max: 1,
      })
    }
  }

  function stepMist(dt) {
    let k = 0
    for (let i = 0; i < mist.length; i++) {
      const m = mist[i]
      m.vy += 700 * dt
      m.vx *= 0.97
      m.vy *= 0.985
      m.x += m.vx * dt
      m.y += m.vy * dt
      m.life -= dt * 0.9
      if (m.life > 0 && m.y < basin.surfaceY(m.x) + 4) mist[k++] = m
    }
    mist.length = k
  }

  const env = {
    audit: true,
    floorY: (x) => basin.surfaceY(x),
    dyn: [],
    onMerge(x, vx, vy) {
      const e = basin.merge(x, vx, vy)
      landing += 1
      if (e > 520 && Math.random() < 0.35) spray(x, basin.surfaceY(x) - 2, e * 0.55, 0, -1, 2)
    },
    onImpact(x, y, energy, perp, nx, ny) {
      if (energy > 340 && perp > 0.6 && Math.random() < 0.5) spray(x, y, energy, nx, ny, perp > 0.9 ? 2 : 1)
      if (Math.random() < 0.05) sound.impact(energy, perp)
      else if (energy < 260 && energy > 90 && Math.random() < 0.004) sound.drip()
    },
    onDynHit(id, x, y, jx, jy, imp) {
      basin.hitBoat(id, x, y, jx, jy, imp)
      if (imp > 260 && Math.random() < 0.03) sound.boat()
    },
  }

  function tick(dt) {
    if (drawing && performance.now() - lastLineSync > 40) {
      lastLineSync = performance.now()
      syncLines()
    }
    emit(dt)
    env.dyn = basin.capsules()
    fluid.step(dt, SUBSTEPS, env)
    basin.step(dt)
    stepMist(dt)
    time += dt
  }

  function falling() {
    let n = 0
    for (let i = 0; i < fluid.count; i++) if (fluid.vy[i] > 260) n++
    return n
  }

  function size2d(canvas, ctx, ratio) {
    canvas.width = Math.max(1, Math.round(w * ratio))
    canvas.height = Math.max(1, Math.round(h * ratio))
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  }

  function layout() {
    const box = viewSize(frame)
    if (box.w < 2 || box.h < 2) return
    const prevW = w
    w = box.w
    h = box.h
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    worldH = Math.round(h * SCREENS)
    size2d(bg, bctx, 1)
    size2d(overlay, octx, dpr)
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
    renderer.resize(w, h, Math.min(dpr, coarse ? 1 : 2))
    fluid.setBounds(w, worldH)
    basin.layout(w, worldH)
    if (prevW !== w && strokes.length) syncLines()
    hit.style.bottom = `${hudH()}px`
    setCam(camY)
  }

  function paintBg() {
    bctx.setTransform(1, 0, 0, 1, 0, 0)
    bctx.fillStyle = '#02050c'
    bctx.fillRect(0, 0, w, h)
    const gap = 44
    bctx.lineWidth = 1
    bctx.strokeStyle = 'rgba(183,236,255,0.045)'
    bctx.beginPath()
    const y0 = -((camY % gap) + gap) % gap
    for (let y = y0; y < h; y += gap) {
      bctx.moveTo(0, Math.round(y) + 0.5)
      bctx.lineTo(w, Math.round(y) + 0.5)
    }
    for (let x = (w / 2) % gap; x < w; x += gap) {
      bctx.moveTo(Math.round(x) + 0.5, 0)
      bctx.lineTo(Math.round(x) + 0.5, h)
    }
    bctx.stroke()
    const poolTop = basin.bottom - basin.level - 40 - camY
    if (poolTop < h) {
      const g = bctx.createLinearGradient(0, poolTop - 160, 0, basin.bottom - camY)
      g.addColorStop(0, 'rgba(10,40,64,0)')
      g.addColorStop(1, 'rgba(10,40,64,0.55)')
      bctx.fillStyle = g
      bctx.fillRect(0, poolTop - 160, w, basin.bottom - camY - poolTop + 160)
    }
  }

  function pathStroke(pts) {
    octx.beginPath()
    octx.moveTo(pts[0].x, pts[0].y - camY)
    for (let i = 1; i < pts.length; i++) octx.lineTo(pts[i].x, pts[i].y - camY)
  }

  function paintBoat(b) {
    const y = b.y - camY
    if (y < -60 || y > h + 60) return
    const s = b.size
    octx.save()
    octx.translate(b.x, y)
    octx.rotate(b.a)
    octx.lineJoin = 'round'
    octx.beginPath()
    octx.moveTo(-19 * s, -5 * s)
    octx.lineTo(19 * s, -5 * s)
    octx.quadraticCurveTo(15 * s, 5 * s, 9 * s, 6 * s)
    octx.lineTo(-11 * s, 6 * s)
    octx.quadraticCurveTo(-16 * s, 4 * s, -19 * s, -5 * s)
    octx.closePath()
    octx.fillStyle = 'rgba(8,22,34,0.92)'
    octx.fill()
    octx.strokeStyle = ICE
    octx.lineWidth = 1.3
    octx.stroke()
    octx.beginPath()
    octx.moveTo(0, -5 * s)
    octx.lineTo(1.5 * s, -36 * s)
    octx.stroke()
    octx.beginPath()
    octx.moveTo(2.5 * s, -34 * s)
    octx.quadraticCurveTo(15 * s, -20 * s, 17 * s, -9 * s)
    octx.lineTo(2.5 * s, -8 * s)
    octx.closePath()
    octx.fillStyle = ['rgba(183,236,255,0.32)', 'rgba(231,248,255,0.42)', 'rgba(127,182,204,0.34)'][b.tint % 3]
    octx.fill()
    octx.stroke()
    octx.beginPath()
    octx.moveTo(-1.5 * s, -31 * s)
    octx.quadraticCurveTo(-9 * s, -20 * s, -12 * s, -9 * s)
    octx.lineTo(-1.5 * s, -8 * s)
    octx.closePath()
    octx.fillStyle = 'rgba(183,236,255,0.16)'
    octx.fill()
    octx.stroke()
    octx.restore()
  }

  function paintOverlay() {
    octx.setTransform(dpr, 0, 0, dpr, 0, 0)
    octx.clearRect(0, 0, w, h)
    octx.lineCap = 'round'
    octx.lineJoin = 'round'
    const all = strokes.map((s) => s.pts)
    if (drawing && drawing.length > 1) all.push(smooth(drawing))
    for (let k = 0; k < all.length; k++) {
      const pts = all[k]
      if (pts.length < 2) continue
      const live2 = drawing && k === all.length - 1
      pathStroke(pts)
      octx.strokeStyle = 'rgba(183,236,255,0.10)'
      octx.lineWidth = 16
      octx.stroke()
      octx.strokeStyle = 'rgba(183,236,255,0.22)'
      octx.lineWidth = 8
      octx.stroke()
      octx.strokeStyle = live2 ? 'rgba(231,248,255,0.75)' : '#dff7ff'
      octx.lineWidth = 3
      octx.stroke()
    }
    const nozzle = 10 - camY
    if (nozzle > -30) {
      const cx = w * 0.5
      const g = octx.createRadialGradient(cx, nozzle, 0, cx, nozzle, 46)
      g.addColorStop(0, 'rgba(183,236,255,0.28)')
      g.addColorStop(1, 'rgba(183,236,255,0)')
      octx.fillStyle = g
      octx.fillRect(cx - 46, nozzle - 46, 92, 92)
      octx.strokeStyle = ICE
      octx.lineWidth = 1.4
      octx.beginPath()
      octx.moveTo(cx - 18, nozzle - 12)
      octx.lineTo(cx - 8, nozzle - 2)
      octx.lineTo(cx + 8, nozzle - 2)
      octx.lineTo(cx + 18, nozzle - 12)
      octx.stroke()
    }
    const ys = basin.ys
    const xs = basin.xs
    if (ys[0] - camY < h + 30) {
      octx.beginPath()
      octx.moveTo(xs[0], ys[0] - camY)
      for (let i = 1; i < xs.length; i++) {
        const mx = (xs[i - 1] + xs[i]) / 2
        const my = (ys[i - 1] + ys[i]) / 2 - camY
        octx.quadraticCurveTo(xs[i - 1], ys[i - 1] - camY, mx, my)
      }
      octx.lineTo(xs[xs.length - 1], ys[ys.length - 1] - camY)
      octx.strokeStyle = 'rgba(183,236,255,0.16)'
      octx.lineWidth = 7
      octx.stroke()
      octx.strokeStyle = 'rgba(223,247,255,0.8)'
      octx.lineWidth = 1.4
      octx.stroke()
    }
    for (const b of basin.boats) paintBoat(b)
    const floor = basin.bottom - camY
    if (floor < h + 4) {
      octx.strokeStyle = 'rgba(183,236,255,0.35)'
      octx.lineWidth = 1
      octx.beginPath()
      octx.moveTo(0, floor - 0.5)
      octx.lineTo(w, floor - 0.5)
      octx.stroke()
    }
  }

  function paint() {
    paintBg()
    try {
      painted = renderer.render({
        camY,
        fluid,
        mist,
        time,
        pool: { xs: basin.xs, ys: basin.ys, foam: basin.foam, bottom: basin.bottom + 4 },
      })
    } catch (err) {
      console.warn('waterfall render', err)
    }
    paintOverlay()
  }

  function loop(now) {
    raf = requestAnimationFrame(loop)
    const raw = Math.min(0.1, (now - last) / 1000)
    last = now
    if (raw > 0) fps = fps * 0.92 + (1 / raw) * 0.08
    const running = live() || preview
    if (running) {
      acc += raw
      let n = 0
      const t0 = performance.now()
      while (acc >= STEP && n < 2) {
        tick(STEP)
        acc -= STEP
        n++
      }
      if (n) simMs = simMs * 0.9 + ((performance.now() - t0) / n) * 0.1
      if (acc > STEP * 3) acc = 0
    }
    if (mode !== 'scroll') {
      if (camGoal != null) {
        const d = camGoal - camY
        setCam(camY + d * Math.min(1, raw * 12))
        if (Math.abs(d) < 0.5) camGoal = null
      } else if (Math.abs(camV) > 4) {
        setCam(camY + camV * raw)
        camV *= Math.pow(0.04, raw)
        if (camY <= 0 || camY >= maxCam()) camV = 0
      }
    }
    landing *= Math.pow(0.3, raw)
    if (running && !preview) sound.update({ falling: falling(), landing: landing * 6, pressure })
    const p0 = performance.now()
    paint()
    paintMs = paintMs * 0.9 + (performance.now() - p0) * 0.1
  }

  function local(cx, cy) {
    const r = wrap.getBoundingClientRect()
    return { x: cx - r.left, y: cy - r.top }
  }

  function inHud(cx, cy) {
    if (preview || !hud.isConnected) return false
    const r = hud.getBoundingClientRect()
    if (cy >= r.top && cx >= r.left && cx <= r.right && cy <= r.bottom) return true
    const el = document.elementFromPoint(cx, cy)
    return !!(el && el.closest && el.closest('.wf-hud'))
  }

  function centroidY() {
    let s = 0
    for (const p of pointers.values()) s += p.y
    return s / Math.max(1, pointers.size)
  }

  function down(id, cx, cy) {
    if (!live() || preview) return false
    try {
      unlock()
      sound.start()
    } catch {
      /* */
    }
    const p = local(cx, cy)
    pointers.set(id, p)
    if (pointers.size === 1) {
      mode = 'draw'
      camV = 0
      camGoal = null
      drawing = [{ x: p.x, y: p.y + camY }]
      drawStart = performance.now()
    } else {
      if (drawing) {
        const quick = performance.now() - drawStart < 180
        if (!quick) commitStroke(drawing)
        drawing = null
        syncLines()
      }
      mode = 'scroll'
      scrollRef = centroidY()
      lastScrollT = performance.now()
      camV = 0
    }
    return true
  }

  function move(id, cx, cy) {
    if (!pointers.has(id)) return
    const p = local(cx, cy)
    pointers.set(id, p)
    if (mode === 'scroll') {
      const c = centroidY()
      const d = scrollRef - c
      const now = performance.now()
      const dtm = Math.max(8, now - lastScrollT)
      setCam(camY + d)
      camV = camV * 0.4 + (d / dtm) * 1000 * 0.6
      scrollRef = c
      lastScrollT = now
    } else if (mode === 'draw' && drawing) {
      const q = { x: clamp(p.x, 0, w), y: p.y + camY }
      const l = drawing[drawing.length - 1]
      if (Math.hypot(q.x - l.x, q.y - l.y) >= 2) drawing.push(q)
    }
  }

  function up(id) {
    if (!pointers.has(id)) return
    pointers.delete(id)
    if (mode === 'draw' && pointers.size === 0) {
      if (drawing) commitStroke(drawing)
      drawing = null
      syncLines()
      mode = 'idle'
    } else if (mode === 'scroll') {
      if (pointers.size === 0) {
        mode = 'idle'
        if (performance.now() - lastScrollT > 90) camV = 0
      } else scrollRef = centroidY()
    }
  }

  const tid = (t) => 1000 + (t.identifier ?? 0)
  function onTouchStart(e) {
    const list = [...e.changedTouches].filter((t) => !inHud(t.clientX, t.clientY))
    if (!list.length) return
    e.preventDefault()
    for (const t of list) down(tid(t), t.clientX, t.clientY)
  }
  function onTouchMove(e) {
    const list = [...e.changedTouches].filter((t) => pointers.has(tid(t)))
    if (!list.length) return
    e.preventDefault()
    for (const t of list) move(tid(t), t.clientX, t.clientY)
  }
  function onTouchEnd(e) {
    const list = [...e.changedTouches].filter((t) => pointers.has(tid(t)))
    if (!list.length) return
    e.preventDefault()
    for (const t of list) up(tid(t))
  }
  function onPDown(e) {
    if (e.pointerType === 'touch' || e.button !== 0) return
    if (inHud(e.clientX, e.clientY)) return
    if (down(e.pointerId, e.clientX, e.clientY)) e.preventDefault()
  }
  function onPMove(e) {
    if (e.pointerType === 'touch') return
    move(e.pointerId, e.clientX, e.clientY)
  }
  function onPUp(e) {
    if (e.pointerType === 'touch') return
    up(e.pointerId)
  }
  function onWheel(e) {
    if (!live() || preview || inHud(e.clientX, e.clientY)) return
    e.preventDefault()
    camGoal = null
    camV = 0
    setCam(camY + e.deltaY)
  }
  function onKey(e) {
    if (!live() || preview || document.body.classList.contains('is-prompt')) return
    if (document.activeElement === gauge && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault()
      const i = RATES.indexOf(pressure) + (e.key === 'ArrowRight' ? 1 : -1)
      setPressure(RATES[clamp(i, 0, 2)])
      return
    }
    const stepPx = Math.round(h * 0.22)
    let goal = null
    if (e.key === 'ArrowDown') goal = (camGoal ?? camY) + stepPx
    else if (e.key === 'ArrowUp') goal = (camGoal ?? camY) - stepPx
    else if (e.key === 'PageDown' || e.key === ' ') goal = (camGoal ?? camY) + h * 0.8
    else if (e.key === 'PageUp') goal = (camGoal ?? camY) - h * 0.8
    else if (e.key === 'End') goal = maxCam()
    else if (e.key === 'Home') goal = 0
    if (goal == null) return
    e.preventDefault()
    camV = 0
    camGoal = clamp(goal, 0, maxCam())
  }

  const cap = { passive: false, capture: true }
  wrap.addEventListener('touchstart', onTouchStart, cap)
  wrap.addEventListener('touchmove', onTouchMove, cap)
  wrap.addEventListener('touchend', onTouchEnd, cap)
  wrap.addEventListener('touchcancel', onTouchEnd, cap)
  wrap.addEventListener('pointerdown', onPDown)
  window.addEventListener('pointermove', onPMove)
  window.addEventListener('pointerup', onPUp)
  window.addEventListener('pointercancel', onPUp)
  wrap.addEventListener('wheel', onWheel, { passive: false })
  window.addEventListener('keydown', onKey)
  const noGesture = (e) => e.preventDefault()
  wrap.addEventListener('gesturestart', noGesture)
  wrap.addEventListener('contextmenu', noGesture)

  let sliding = false
  gauge.addEventListener('pointerdown', (e) => {
    e.stopPropagation()
    if (e.pointerType === 'touch') return
    sliding = true
    try {
      gauge.setPointerCapture(e.pointerId)
      unlock()
    } catch {
      /* */
    }
    pressureFromX(e.clientX)
  })
  gauge.addEventListener('pointermove', (e) => {
    if (sliding && e.pointerType !== 'touch') pressureFromX(e.clientX)
  })
  gauge.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'touch') return
    if (sliding) pressureFromX(e.clientX)
    sliding = false
  })
  gauge.addEventListener('pointercancel', () => {
    sliding = false
  })
  const gaugeTouch = (e) => {
    e.stopPropagation()
    e.preventDefault()
    const t = e.changedTouches[0]
    if (!t) return
    if (e.type === 'touchstart') {
      sliding = true
      try {
        unlock()
      } catch {
        /* */
      }
    }
    if (sliding) pressureFromX(t.clientX)
    if (e.type === 'touchend' || e.type === 'touchcancel') sliding = false
  }
  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) gauge.addEventListener(type, gaugeTouch, { passive: false })

  function bindButton(el, action) {
    let lastFire = 0
    const fire = (e) => {
      e.preventDefault?.()
      e.stopPropagation?.()
      const now = performance.now()
      if (now - lastFire < 300) return
      lastFire = now
      try {
        unlock()
      } catch {
        /* */
      }
      action()
    }
    el.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch' || e.button !== 0) return
      fire(e)
    })
    el.addEventListener('touchend', fire, { passive: false })
    el.addEventListener('click', fire)
    el.addEventListener('pointerdown', (e) => e.stopPropagation())
    el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true })
  }
  bindButton(hud.querySelector('.wfe-undo'), undo)
  bindButton(hud.querySelector('.wfe-reset'), reset)

  function onPlay() {
    layout()
    try {
      unlock()
    } catch {
      /* */
    }
    sound.start()
  }

  const stopWatch = watchFrame(frame, layout)
  layout()
  setPressure(pressure)
  basin.reset()
  if (preview) {
    seedDemo()
    for (let k = 0; k < 260; k++) tick(STEP)
  }
  paint()
  raf = requestAnimationFrame(loop)
  if (!preview) window.addEventListener('playground-start', onPlay)

  function countIn(x0, y0, x1, y1) {
    let n = 0
    for (let i = 0; i < fluid.count; i++) {
      const x = fluid.x[i]
      const y = fluid.y[i]
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) n++
    }
    return n
  }

  window.__waterfall = {
    stats: () => {
      const hr = hud.isConnected ? hud.getBoundingClientRect() : { top: h }
      const wr = wrap.getBoundingClientRect()
      return {
        version: 'edit',
        backend: renderer.backend,
        pressure,
        emitRate: PRESSURE[pressure].rate,
        camY,
        maxCam: maxCam(),
        worldH,
        viewW: w,
        viewH: h,
        hudH: hudH(),
        hudTop: hr.top - wr.top,
        basinScreenY: basin.bottom - camY,
        poolSurfaceScreenY: basin.surfaceY(w / 2) - camY,
        particles: fluid.count,
        painted,
        mist: mist.length,
        strokes: strokes.length,
        drawn,
        undos,
        resets,
        tunnels: fluid.tunnels,
        poolLevel: basin.level,
        merges: basin.merges,
        boats: basin.boats.map((b) => ({ x: b.x, y: b.y, a: b.a, vx: b.vx, lift: b.lift, hits: b.hits, screenY: b.y - camY })),
        fps,
        simMs,
        paintMs,
        rms: sound.rms(),
        rmsPeak: sound.peak,
        audio: sound.state(),
        mode,
      }
    },
    countIn,
    strokes: () => strokes.map((s) => s.pts.map((p) => ({ x: p.x, y: p.y }))),
    setPressure,
    reset,
    undo,
    scrollTo: (y) => setCam(y),
    layers: (x, y) => {
      const out = []
      let el = document.elementFromPoint(x, y)
      while (el) {
        out.push({ tag: el.tagName, className: String(el.className || '').slice(0, 80) })
        el = el.parentElement
      }
      return out
    },
  }

  return () => {
    cancelAnimationFrame(raf)
    stopWatch()
    window.removeEventListener('pointermove', onPMove)
    window.removeEventListener('pointerup', onPUp)
    window.removeEventListener('pointercancel', onPUp)
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('playground-start', onPlay)
    sound.stop()
    renderer.dispose?.()
    if (window.__waterfall?.stats?.().version === 'edit') delete window.__waterfall
  }
}
