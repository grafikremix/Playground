import * as THREE from 'three'
import { unlock, canPlay, silent, tone, loopNoise } from '../lib/audio.js'
import { isLive } from '../lib/play.js'
import { viewSize, watchFrame } from '../lib/canvas.js'
import { createWorlds } from './isometric/worlds.js'

const WORLDS = ['forest', 'city', 'space']
const PITCH = Math.atan(Math.SQRT1_2)
const ZOOM_MIN = 1
const ZOOM_MAX = 4.4
const CANVAS_CSS =
  'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;pointer-events:none;'

function clamp(n, a, b) {
  return Math.max(a, Math.min(b, n))
}

function wrapAngle(a) {
  let x = a
  while (x > Math.PI) x -= Math.PI * 2
  while (x < -Math.PI) x += Math.PI * 2
  return x
}

function hudTarget(t) {
  return !!(t && t.closest && t.closest('.iso-hud, .iso-bar, .iso-world'))
}

function createGlRenderer(canvas, preview) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !preview,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
    failIfMajorPerformanceCaveat: false,
  })
  renderer.setClearColor(0x02050c, 1)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  return renderer
}

function validateGl(renderer, scene, camera) {
  renderer.setSize(64, 64, false)
  camera.left = -8
  camera.right = 8
  camera.top = 8
  camera.bottom = -8
  camera.near = 0.1
  camera.far = 80
  camera.position.set(12, 10, 12)
  camera.lookAt(0, 0, 0)
  camera.updateProjectionMatrix()
  renderer.render(scene, camera)
  const gl = renderer.getContext()
  const err = gl.getError()
  if (err) throw new Error(`WebGL error ${err}`)
  const pixels = new Uint8Array(64 * 64 * 4)
  gl.readPixels(0, 0, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 24) return true
  }
  throw new Error('WebGL produced an empty frame')
}

function project2d(x, y, z, yaw, zoom, panX, panZ, cx, cy) {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const rx = (x - panX) * c - (z - panZ) * s
  const rz = (x - panX) * s + (z - panZ) * c
  const scale = 18 * zoom
  return {
    x: cx + (rx - rz) * scale * 0.72,
    y: cy + (rx + rz) * scale * 0.36 - y * scale * 0.82,
  }
}

function paintFallback(ctx, w, h, state) {
  ctx.fillStyle = '#02050c'
  ctx.fillRect(0, 0, w, h)
  const cx = w * 0.5
  const cy = h * 0.52
  const { yaw, zoom, panX, panZ, world, t } = state
  const pr = (x, y, z) => project2d(x, y, z, yaw, zoom, panX, panZ, cx, cy)
  ctx.strokeStyle = 'rgba(183,236,255,0.18)'
  ctx.lineWidth = 1
  for (let x = -8; x <= 8; x++) {
    const a = pr(x, 0, -8)
    const b = pr(x, 0, 8)
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.stroke()
  }
  for (let z = -8; z <= 8; z++) {
    const a = pr(-8, 0, z)
    const b = pr(8, 0, z)
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.stroke()
  }
  const slab = [pr(-8, 0, -8), pr(8, 0, -8), pr(8, 0, 8), pr(-8, 0, 8)]
  ctx.beginPath()
  ctx.moveTo(slab[0].x, slab[0].y)
  for (let i = 1; i < 4; i++) ctx.lineTo(slab[i].x, slab[i].y)
  ctx.closePath()
  ctx.fillStyle = world === 'forest' ? '#0c2418' : world === 'city' ? '#101820' : '#1a2430'
  ctx.fill()
  ctx.strokeStyle = 'rgba(183,236,255,0.28)'
  ctx.stroke()

  const drawBox = (x, y, z, bw, bh, bd, fill) => {
    const p = [
      pr(x - bw / 2, y, z - bd / 2),
      pr(x + bw / 2, y, z - bd / 2),
      pr(x + bw / 2, y, z + bd / 2),
      pr(x - bw / 2, y, z + bd / 2),
      pr(x - bw / 2, y + bh, z - bd / 2),
      pr(x + bw / 2, y + bh, z - bd / 2),
      pr(x + bw / 2, y + bh, z + bd / 2),
      pr(x - bw / 2, y + bh, z + bd / 2),
    ]
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.moveTo(p[4].x, p[4].y)
    ctx.lineTo(p[5].x, p[5].y)
    ctx.lineTo(p[6].x, p[6].y)
    ctx.lineTo(p[7].x, p[7].y)
    ctx.closePath()
    ctx.fill()
    ctx.globalAlpha = 0.85
    ctx.beginPath()
    ctx.moveTo(p[1].x, p[1].y)
    ctx.lineTo(p[2].x, p[2].y)
    ctx.lineTo(p[6].x, p[6].y)
    ctx.lineTo(p[5].x, p[5].y)
    ctx.closePath()
    ctx.fill()
    ctx.globalAlpha = 1
  }

  if (world === 'forest') {
    drawBox(-2, 0, -5, 5, 4.2, 4, '#243848')
    ctx.fillStyle = '#3aa0c8'
    ctx.globalAlpha = 0.8
    ctx.beginPath()
    const r0 = pr(0.2, 0.1, -3)
    ctx.moveTo(r0.x, r0.y)
    for (const q of [
      [0.8, 0.1, 0],
      [1.6, 0.1, 3],
      [2.6, 0.1, 7],
    ]) {
      const p = pr(q[0], q[1], q[2])
      ctx.lineTo(p.x, p.y)
    }
    ctx.lineWidth = 10 * zoom
    ctx.strokeStyle = '#3aa0c8'
    ctx.stroke()
    ctx.globalAlpha = 1
    for (let i = 0; i < 40; i++) {
      const a = ((i * 17) % 90) / 90
      const x = (a - 0.5) * 13
      const z = ((((i * 29) % 80) / 80) - 0.5) * 13
      if (Math.hypot(x + 2, z + 5) < 3) continue
      drawBox(x, 0, z, 0.3, 1.4 + (i % 5) * 0.15, 0.3, '#1c4a38')
    }
  } else if (world === 'city') {
    const plots = [-4, -2, 2, 4]
    for (const x of plots) {
      for (const z of plots) {
        drawBox(x, 0, z, 1.4, 1.4 + ((Math.abs(x) + Math.abs(z)) % 3) * 0.7, 1.3, '#0d1a24')
      }
    }
    const u = (t * 0.12) % 1
    const car = pr(Math.cos(u * 6.28) * 5.6, 0.2, Math.sin(u * 6.28) * 5.6)
    ctx.fillStyle = '#b7ecff'
    ctx.fillRect(car.x - 3, car.y - 2, 7, 4)
  } else {
    drawBox(-3.2, 0.4, -3, 0.8, 2.2, 0.8, '#c5d8e6')
    const rover = pr(Math.cos(t * 0.2) * 3, 0.2, Math.sin(t * 0.2) * 2.4)
    ctx.fillStyle = '#8aa4b4'
    ctx.fillRect(rover.x - 4, rover.y - 2, 8, 4)
    const pop = Math.sin(t * 0.8) > 0.2
    if (pop) {
      const al = pr(-4.1, 0.4, -1.2)
      ctx.fillStyle = '#7dffb0'
      ctx.beginPath()
      ctx.arc(al.x, al.y, 5, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

export function mount(stage, { still, peek } = {}) {
  const preview = !!(still || peek)
  const wrap = document.createElement('div')
  wrap.className = 'iso-wrap'
  wrap.style.cssText =
    'position:absolute;inset:0;width:100%;height:100%;touch-action:none;overflow:hidden;overscroll-behavior:none;-webkit-user-select:none;user-select:none;background:#02050c;'

  const canvas = document.createElement('canvas')
  canvas.className = 'iso-gl'
  canvas.style.cssText = `${CANVAS_CSS}z-index:1;`

  const hit = document.createElement('div')
  hit.className = 'iso-hit'
  hit.setAttribute('aria-hidden', 'true')

  const hud = document.createElement('div')
  hud.className = 'iso-hud'
  hud.innerHTML = `
    <div class="iso-bar" role="tablist" aria-label="World">
      <button type="button" class="iso-world is-on" data-world="forest" role="tab" aria-selected="true">Forest</button>
      <button type="button" class="iso-world" data-world="city" role="tab" aria-selected="false">City</button>
      <button type="button" class="iso-world" data-world="space" role="tab" aria-selected="false">Space</button>
    </div>`

  if (preview) wrap.append(canvas, hit)
  else wrap.append(canvas, hit, hud)
  stage.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;'
  stage.replaceChildren(wrap)

  const frame = stage.closest('.stage-frame') || stage
  let w = 390
  let h = 844
  let world = 'forest'
  let yaw = Math.PI / 5
  let yawVel = 0
  let zoom = still ? 1.15 : 1.05
  let panX = 0
  let panZ = 0
  let panVelX = 0
  let panVelZ = 0
  let raf = 0
  let last = performance.now()
  let fpsEma = 60
  let t0 = performance.now()
  let backend = 'none'
  let glRenderer = null
  let scene = null
  let camera = null
  let pack = null
  let hemi = null
  let key = null
  let fill = null
  let ctx2d = null
  let bed = null
  let glFails = 0

  const pointers = new Map()
  let mode = 'idle'
  let lastPinch = 0
  let lastCx = 0
  let lastCy = 0

  function live() {
    return isLive()
  }

  function hudInset() {
    if (preview || !hud?.isConnected) return 0
    return Math.ceil(hud.getBoundingClientRect().height)
  }

  function maxPan() {
    return clamp((zoom - 1) * 2.6, 0, 6.2)
  }

  function pointInHud(clientX, clientY) {
    if (preview || !hud?.isConnected) return false
    const r = hud.getBoundingClientRect()
    return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom
  }

  function touchInHud(touch) {
    if (pointInHud(touch.clientX, touch.clientY)) return true
    try {
      return hudTarget(document.elementFromPoint(touch.clientX, touch.clientY))
    } catch {
      return false
    }
  }

  function eventInHud(e) {
    if (hudTarget(e.target)) return true
    if (Number.isFinite(e.clientX) && Number.isFinite(e.clientY) && pointInHud(e.clientX, e.clientY)) return true
    return false
  }

  function setWorld(name) {
    const next = WORLDS.includes(name) ? name : 'forest'
    world = next
    pack?.setWorld(next)
    hud.querySelectorAll('.iso-world').forEach((btn) => {
      const on = btn.dataset.world === next
      btn.classList.toggle('is-on', on)
      btn.setAttribute('aria-selected', String(on))
    })
    try {
      if (canPlay()) tone({ type: 'sine', freq: next === 'forest' ? 420 : next === 'city' ? 540 : 280, duration: 0.08, peak: 0.03 })
    } catch {
      /* */
    }
    if (bed) {
      const freq = next === 'space' ? 140 : next === 'city' ? 220 : 180
      bed.set?.(0.035, freq)
    }
    return next
  }

  function applyCamera() {
    if (!camera) return
    const dist = 26
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    const cp = Math.cos(PITCH)
    const sp = Math.sin(PITCH)
    const tx = panX
    const tz = panZ
    camera.position.set(tx + s * dist * cp, 0.55 + dist * sp, tz + c * dist * cp)
    camera.lookAt(tx, 0.45, tz)
    const view = 10.6 / zoom
    const aspect = Math.max(0.4, w / Math.max(1, h))
    camera.left = -view * aspect
    camera.right = view * aspect
    camera.top = view
    camera.bottom = -view
    camera.near = 0.2
    camera.far = 90
    camera.updateProjectionMatrix()
  }

  function bootGl() {
    scene = new THREE.Scene()
    scene.background = new THREE.Color(0x02050c)
    scene.fog = new THREE.FogExp2(0x02050c, 0.018)
    camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.2, 90)
    hemi = new THREE.HemisphereLight(0xb7ecff, 0x071018, 0.55)
    key = new THREE.DirectionalLight(0xe7f8ff, 0.95)
    key.position.set(6, 12, 4)
    fill = new THREE.DirectionalLight(0x3d6f88, 0.32)
    fill.position.set(-6, 4, -5)
    scene.add(hemi, key, fill)
    pack = createWorlds()
    scene.add(pack.root)
    pack.setWorld(world)
    glRenderer = createGlRenderer(canvas, preview)
    validateGl(glRenderer, scene, camera)
    backend = 'webgl'
    return true
  }

  function boot2d() {
    ctx2d = canvas.getContext('2d', { alpha: false })
    if (!ctx2d) throw new Error('Canvas 2D unavailable')
    backend = 'canvas'
  }

  try {
    bootGl()
  } catch (err) {
    console.warn('isometric WebGL unavailable', err)
    try {
      pack?.dispose()
    } catch {
      /* */
    }
    scene = null
    pack = null
    glRenderer = null
    boot2d()
  }

  function layout() {
    const box = viewSize(frame)
    if (box.w < 2 || box.h < 2) return
    w = box.w
    h = box.h
    const dpr = Math.min(preview ? 1 : 1.75, window.devicePixelRatio || 1)
    if (glRenderer) {
      glRenderer.setPixelRatio(dpr)
      glRenderer.setSize(w, h, false)
      applyCamera()
    } else {
      const bw = Math.max(1, Math.round(w * dpr))
      const bh = Math.max(1, Math.round(h * dpr))
      if (canvas.width !== bw) canvas.width = bw
      if (canvas.height !== bh) canvas.height = bh
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      ctx2d?.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    if (hit) hit.style.bottom = preview ? '0px' : `${hudInset()}px`
  }

  function panLimit() {
    const m = maxPan()
    panX = clamp(panX, -m, m)
    panZ = clamp(panZ, -m, m)
  }

  function orbit(dx) {
    yaw = wrapAngle(yaw - dx * 0.0075)
  }

  function zoomBy(factor, originX, originY) {
    const prev = zoom
    zoom = clamp(zoom * factor, ZOOM_MIN, ZOOM_MAX)
    if (zoom === prev) return
    if (Number.isFinite(originX) && zoom > 1.05) {
      const nx = (originX / w - 0.5) * 0.08 * (zoom - prev)
      const ny = (originY / h - 0.5) * 0.08 * (zoom - prev)
      const c = Math.cos(yaw)
      const s = Math.sin(yaw)
      panX += nx * c + ny * s
      panZ += -nx * s + ny * c
      panLimit()
    }
    if (zoom <= 1.02) {
      panX *= 0.4
      panZ *= 0.4
    }
  }

  function panScreen(dx, dy) {
    if (zoom < 1.12) return
    const k = 0.012 / zoom
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    panX += (-dx * c - dy * s) * k
    panZ += (dx * s - dy * c) * k
    panLimit()
  }

  function centroid() {
    let x = 0
    let y = 0
    for (const p of pointers.values()) {
      x += p.x
      y += p.y
    }
    const n = Math.max(1, pointers.size)
    return { x: x / n, y: y / n }
  }

  function pinchDist() {
    if (pointers.size < 2) return 0
    const pts = [...pointers.values()]
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
  }

  function onDown(e) {
    if (eventInHud(e)) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (!live() && !preview) return
    e.preventDefault?.()
    try {
      unlock()
    } catch {
      /* */
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.size === 1) {
      mode = 'orbit'
      lastCx = e.clientX
      lastCy = e.clientY
      yawVel = 0
    } else {
      mode = 'pinch'
      lastPinch = pinchDist()
      const c = centroid()
      lastCx = c.x
      lastCy = c.y
    }
  }

  function onMove(e) {
    if (!pointers.has(e.pointerId)) return
    e.preventDefault?.()
    const prev = pointers.get(e.pointerId)
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (mode === 'orbit' && pointers.size === 1) {
      const dx = e.clientX - prev.x
      orbit(dx)
      yawVel = dx * 0.18
    } else if (pointers.size >= 2) {
      mode = 'pinch'
      const d = pinchDist()
      if (lastPinch > 8 && d > 8) zoomBy(d / lastPinch, lastCx, lastCy)
      lastPinch = d
      const c = centroid()
      panScreen(c.x - lastCx, c.y - lastCy)
      lastCx = c.x
      lastCy = c.y
    }
  }

  function onUp(e) {
    if (!pointers.has(e.pointerId)) return
    pointers.delete(e.pointerId)
    if (pointers.size === 0) mode = 'idle'
    else if (pointers.size === 1) {
      mode = 'orbit'
      const p = [...pointers.values()][0]
      lastCx = p.x
      lastCy = p.y
    } else {
      lastPinch = pinchDist()
      const c = centroid()
      lastCx = c.x
      lastCy = c.y
    }
  }

  function touchId(t) {
    return (t.identifier ?? 0) + 1000
  }

  function onTouchStart(e) {
    const rest = [...e.changedTouches].filter((t) => !touchInHud(t))
    if (!rest.length) return
    e.preventDefault()
    for (const t of rest) {
      onDown({
        pointerId: touchId(t),
        pointerType: 'touch',
        button: 0,
        clientX: t.clientX,
        clientY: t.clientY,
        target: e.target,
        preventDefault: () => e.preventDefault(),
      })
    }
  }

  function onTouchMove(e) {
    const rest = [...e.changedTouches].filter((t) => pointers.has(touchId(t)) || !touchInHud(t))
    if (!rest.length) return
    e.preventDefault()
    for (const t of rest) {
      onMove({
        pointerId: touchId(t),
        pointerType: 'touch',
        clientX: t.clientX,
        clientY: t.clientY,
        preventDefault: () => e.preventDefault(),
      })
    }
  }

  function onTouchEnd(e) {
    const rest = [...e.changedTouches].filter((t) => pointers.has(touchId(t)))
    if (!rest.length) return
    e.preventDefault()
    for (const t of rest) onUp({ pointerId: touchId(t) })
  }

  function onPointerFromMouse(handler) {
    return (e) => {
      if (e.pointerType === 'touch') return
      handler(e)
    }
  }

  const captureTouch = { passive: false, capture: true }
  wrap.addEventListener('pointerdown', onPointerFromMouse(onDown))
  wrap.addEventListener('pointermove', onPointerFromMouse(onMove))
  wrap.addEventListener('pointerup', onPointerFromMouse(onUp))
  wrap.addEventListener('pointercancel', onPointerFromMouse(onUp))
  wrap.addEventListener('touchstart', onTouchStart, captureTouch)
  wrap.addEventListener('touchmove', onTouchMove, captureTouch)
  wrap.addEventListener('touchend', onTouchEnd, captureTouch)
  wrap.addEventListener('touchcancel', onTouchEnd, captureTouch)
  wrap.addEventListener('contextmenu', (e) => e.preventDefault())
  wrap.addEventListener(
    'wheel',
    (e) => {
      if (!live() && !preview) return
      e.preventDefault()
      zoomBy(e.deltaY > 0 ? 0.92 : 1.08, e.clientX, e.clientY)
    },
    { passive: false },
  )

  function bindHudButton(el, action) {
    if (!el) return
    let lastTap = 0
    const fire = (e) => {
      e.preventDefault?.()
      e.stopPropagation?.()
      const now = performance.now()
      if (now - lastTap < 350) return
      lastTap = now
      try {
        unlock()
      } catch {
        /* */
      }
      action()
    }
    el.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch') return
      if (e.button != null && e.button !== 0) return
      fire(e)
    })
    el.addEventListener('touchend', fire, { passive: false })
    el.addEventListener('click', fire)
    el.addEventListener('pointerdown', (e) => e.stopPropagation())
    el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true })
  }

  hud.querySelectorAll('.iso-world').forEach((btn) => {
    bindHudButton(btn, () => setWorld(btn.dataset.world))
  })

  function onKey(e) {
    if (!live()) return
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      orbit(-18)
      yawVel = -1.2
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      orbit(18)
      yawVel = 1.2
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (e.shiftKey) {
        panZ -= 0.35
        panLimit()
      } else zoomBy(1.08, w / 2, h / 2)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (e.shiftKey) {
        panZ += 0.35
        panLimit()
      } else zoomBy(0.92, w / 2, h / 2)
    }
  }
  window.addEventListener('keydown', onKey)

  function ensureBed() {
    if (bed || silent() || !canPlay()) return
    try {
      const freq = world === 'space' ? 140 : world === 'city' ? 220 : 180
      bed = loopNoise({ freq, q: 0.7 })
      bed?.set?.(0.035, freq)
    } catch {
      bed = null
    }
  }

  function draw(now) {
    const t = (now - t0) / 1000
    const raw = Math.min(0.05, (now - last) / 1000)
    last = now
    fpsEma = fpsEma * 0.9 + (raw > 0 ? 1 / raw : 60) * 0.1
    if ((live() || preview) && mode === 'idle') {
      yaw = wrapAngle(yaw + yawVel * raw)
      yawVel *= Math.pow(0.08, raw)
      if (Math.abs(yawVel) < 0.01) yawVel = 0
      panX += panVelX * raw
      panZ += panVelZ * raw
      panVelX *= 0.86
      panVelZ *= 0.86
      panLimit()
      if (preview) yaw += raw * 0.12
    }
    if (live() || preview) pack?.update(t, raw)
    applyCamera()
    if (glRenderer && scene && camera) {
      try {
        glRenderer.render(scene, camera)
        glFails = 0
      } catch (err) {
        glFails += 1
        if (glFails >= 2 && !ctx2d) {
          console.warn('isometric falling back to canvas', err)
          try {
            glRenderer.dispose()
          } catch {
            /* */
          }
          glRenderer = null
          boot2d()
          layout()
        }
      }
    } else if (ctx2d) {
      paintFallback(ctx2d, w, h, { yaw, zoom, panX, panZ, world, t })
    }
  }

  function loop(now) {
    raf = requestAnimationFrame(loop)
    draw(now)
  }

  function onPlay() {
    layout()
    try {
      unlock()
      ensureBed()
    } catch {
      /* */
    }
    if (!raf) {
      last = performance.now()
      raf = requestAnimationFrame(loop)
    }
  }

  const stopWatch = watchFrame(frame, layout)
  layout()
  setWorld('forest')

  if (preview) {
    last = performance.now()
    raf = requestAnimationFrame(loop)
  } else {
    draw(performance.now())
    window.addEventListener('playground-start', onPlay)
  }

  function hitLayers(x, y) {
    const stack = []
    const seen = new Set()
    let el = document.elementFromPoint(x, y)
    while (el && !seen.has(el)) {
      seen.add(el)
      stack.push({
        tag: el.tagName,
        id: el.id || '',
        className: String(el.className || '').slice(0, 120),
        pe: getComputedStyle(el).pointerEvents,
        z: getComputedStyle(el).zIndex,
      })
      el = el.parentElement
    }
    return stack
  }

  window.__isometric = {
    stats: () => ({
      world,
      yaw,
      zoom,
      panX,
      panZ,
      fps: fpsEma,
      backend,
      viewW: w,
      viewH: h,
    }),
    layers: hitLayers,
    setWorld,
    setYaw: (v) => {
      yaw = wrapAngle(v)
    },
    setZoom: (v) => {
      zoom = clamp(v, ZOOM_MIN, ZOOM_MAX)
    },
  }

  return () => {
    cancelAnimationFrame(raf)
    stopWatch()
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('playground-start', onPlay)
    try {
      bed?.stop?.()
    } catch {
      /* */
    }
    try {
      pack?.dispose()
    } catch {
      /* */
    }
    try {
      glRenderer?.dispose()
    } catch {
      /* */
    }
    if (window.__isometric) delete window.__isometric
  }
}
