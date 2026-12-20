import * as THREE from 'three'
import { unlock, canPlay, silent } from '../lib/audio.js'
import { isLive } from '../lib/play.js'
import { viewSize, watchFrame } from '../lib/canvas.js'
import { createStudio } from './isometric/worlds.js'
import { createIsoAudio } from './isometric/audio.js'

const WORLDS = ['forest', 'city', 'space']
const LABELS = { forest: 'Forest', city: 'City', space: 'Space' }
const PITCH = Math.atan(Math.SQRT1_2)
const YAW = Math.PI / 4
const ZOOM_MIN = 0.92
const ZOOM_MAX = 6.4
const HOLD_MS = 240
const CANVAS_CSS =
  'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;pointer-events:none;'

function clamp(n, a, b) {
  return Math.max(a, Math.min(b, n))
}

function hudTarget(t) {
  return !!(t && t.closest && t.closest('.iso-hud, .iso-dock, .iso-cta, .iso-tray, .iso-world'))
}

function newSeed() {
  return (Math.random() * 0xffffffff) >>> 0 || 1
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

function project2d(x, y, z, zoom, panX, panZ, cx, cy) {
  const c = Math.cos(YAW)
  const s = Math.sin(YAW)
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
  const cy = h * 0.5
  const { zoom, panX, panZ, world, t, archetype } = state
  const pr = (x, y, z) => project2d(x, y, z, zoom, panX, panZ, cx, cy)
  const strata =
    world === 'forest'
      ? ['#1a1814', '#4a4038', '#6a3a18', '#3a2414', '#163a28']
      : world === 'city'
        ? ['#12141a', '#4a4440', '#3a3428', '#2c323c', '#1a2430']
        : ['#0c0e14', '#4a2840', '#1a1c24', '#2a241c', '#3a342c']
  const top = [pr(-8, 0, -8), pr(8, 0, -8), pr(8, 0, 8), pr(-8, 0, 8)]
  const bot = [pr(-8, -2.2, -8), pr(8, -2.2, -8), pr(8, -2.2, 8), pr(-8, -2.2, 8)]
  ctx.beginPath()
  ctx.moveTo(top[1].x, top[1].y)
  ctx.lineTo(top[2].x, top[2].y)
  ctx.lineTo(bot[2].x, bot[2].y)
  ctx.lineTo(bot[1].x, bot[1].y)
  ctx.closePath()
  ctx.fillStyle = strata[2]
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(top[2].x, top[2].y)
  ctx.lineTo(top[3].x, top[3].y)
  ctx.lineTo(bot[3].x, bot[3].y)
  ctx.lineTo(bot[2].x, bot[2].y)
  ctx.closePath()
  ctx.fillStyle = strata[3]
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(top[0].x, top[0].y)
  for (let i = 1; i < 4; i++) ctx.lineTo(top[i].x, top[i].y)
  ctx.closePath()
  ctx.fillStyle = world === 'forest' ? '#0c2418' : world === 'city' ? '#101820' : '#1a2430'
  ctx.fill()
  ctx.strokeStyle = 'rgba(183,236,255,0.22)'
  ctx.stroke()
  const drawBox = (x, y, z, bw, bh, bd, fill) => {
    const p = pr(x, y + bh, z)
    ctx.fillStyle = fill
    ctx.fillRect(p.x - bw * 4 * zoom, p.y, bw * 8 * zoom, bh * 10 * zoom)
  }
  if (world === 'forest') {
    drawBox(-2, 0, -4, 2, 2.2, 2, '#243848')
    ctx.strokeStyle = '#3aa0c8'
    ctx.lineWidth = 8 * zoom
    ctx.beginPath()
    const a = pr(-1, 0.1, -3)
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(pr(2.4, 0.1, 6).x, pr(2.4, 0.1, 6).y)
    ctx.stroke()
    for (let i = 0; i < 30; i++) drawBox(((i * 13) % 14) - 7, 0, ((i * 9) % 14) - 7, 0.2, 1.2, 0.2, '#1c4a38')
  } else if (world === 'city') {
    for (let i = 0; i < 12; i++) drawBox(((i % 4) - 1.5) * 2.4, 0, ((i / 4) | 0) * 2.6 - 2.6, 0.7, 1.4 + (i % 3) * 0.5, 0.7, '#0d1a24')
  } else {
    drawBox(-3, 0.2, -3, 0.5, 1.6, 0.5, '#c5d8e6')
    drawBox(2, 0, 2, 1.2, 0.2, 1.2, '#3d4a58')
  }
  ctx.fillStyle = 'rgba(183,236,255,0.45)'
  ctx.font = '11px sans-serif'
  ctx.fillText(archetype || '', 16, 28)
  if (state.detail) {
    ctx.fillStyle = '#7af0ff'
    ctx.beginPath()
    ctx.arc(pr(1, 0.4, 1).x, pr(1, 0.4, 1).y, 3, 0, Math.PI * 2)
    ctx.fill()
  }
  void t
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
    <div class="iso-dock">
      <div class="iso-tray" hidden>
        <button type="button" class="iso-world" data-world="forest">Forest</button>
        <button type="button" class="iso-world" data-world="city">City</button>
        <button type="button" class="iso-world" data-world="space">Space</button>
      </div>
      <button type="button" class="iso-cta" aria-expanded="false" aria-haspopup="true">Forest</button>
    </div>`

  if (preview) wrap.append(canvas, hit)
  else wrap.append(canvas, hit, hud)
  stage.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;'
  stage.replaceChildren(wrap)

  const frame = stage.closest('.stage-frame') || stage
  const cta = hud.querySelector('.iso-cta')
  const tray = hud.querySelector('.iso-tray')
  let w = 390
  let h = 844
  let world = 'forest'
  let seed = preview ? 0xa11ce : newSeed()
  let zoom = still ? 1.18 : 1.08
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
  let studio = null
  let pack = null
  let ctx2d = null
  let glFails = 0
  let trayOpen = false
  let held = null
  const audio = createIsoAudio()
  const raycaster = new THREE.Raycaster()
  const pointerNdc = new THREE.Vector2()
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const hitPt = new THREE.Vector3()

  const pointers = new Map()
  let mode = 'idle'
  let pending = null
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
    return clamp((zoom - 0.5) * 3.2, 1.2, 7.4)
  }

  function panLimit() {
    const m = maxPan()
    panX = clamp(panX, -m, m)
    panZ = clamp(panZ, -m, m)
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

  function setTray(on) {
    trayOpen = !!on
    if (tray) tray.hidden = !trayOpen
    cta?.setAttribute('aria-expanded', String(trayOpen))
  }

  function paintCta() {
    if (!cta) return
    cta.textContent = LABELS[world] || 'Forest'
    hud.querySelectorAll('.iso-world').forEach((btn) => {
      btn.classList.toggle('is-on', btn.dataset.world === world)
    })
  }

  function applyCamera() {
    if (!camera) return
    const dist = 26
    const c = Math.cos(YAW)
    const s = Math.sin(YAW)
    const cp = Math.cos(PITCH)
    const sp = Math.sin(PITCH)
    camera.position.set(panX + s * dist * cp, 0.7 + dist * sp, panZ + c * dist * cp)
    camera.lookAt(panX, 0.35, panZ)
    const view = 10.4 / zoom
    const aspect = Math.max(0.4, w / Math.max(1, h))
    camera.left = -view * aspect
    camera.right = view * aspect
    camera.top = view
    camera.bottom = -view
    camera.near = 0.2
    camera.far = 90
    camera.updateProjectionMatrix()
  }

  function worldFromScreen(clientX, clientY) {
    if (!camera) return { x: 0, z: 0 }
    const rect = canvas.getBoundingClientRect()
    pointerNdc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1
    pointerNdc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
    raycaster.setFromCamera(pointerNdc, camera)
    if (raycaster.ray.intersectPlane(plane, hitPt)) return { x: hitPt.x, z: hitPt.z }
    return { x: panX, z: panZ }
  }

  function creatureScreen(rec) {
    if (!camera || !rec?.mesh) return { x: -999, y: -999 }
    const v = rec.mesh.position.clone()
    if (rec.mesh.parent && rec.mesh.parent !== pack?.group) rec.mesh.getWorldPosition(v)
    v.project(camera)
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h }
  }

  function pickCreature(clientX, clientY) {
    if (!pack?.creatures?.length) return null
    const rect = canvas.getBoundingClientRect()
    const sx = clientX - rect.left
    const sy = clientY - rect.top
    let best = null
    let bestD = 90
    for (const rec of pack.creatures) {
      const p = creatureScreen(rec)
      const d = Math.hypot(p.x - sx, p.y - sy)
      if (d < bestD) {
        best = rec
        bestD = d
      }
    }
    return best
  }

  function pickup(rec) {
    held = rec
    rec.held = true
    rec.mesh.position.y = rec.homeY + 0.85
    if (pack?.shadow) {
      pack.shadow.visible = true
      pack.shadow.position.set(rec.mesh.position.x, 0.09, rec.mesh.position.z)
    }
    audio.sfx('pick')
  }

  function moveHeld(clientX, clientY) {
    if (!held) return
    const p = worldFromScreen(clientX, clientY)
    const x = clamp(p.x, -7.4, 7.4)
    const z = clamp(p.z, -7.4, 7.4)
    held.mesh.position.x = x
    held.mesh.position.z = z
    held.mesh.position.y = held.homeY + 0.9
    if (pack?.shadow) pack.shadow.position.set(x, 0.09, z)
  }

  function dropHeld() {
    if (!held || !pack) return
    const rec = held
    rec.held = false
    rec.mesh.position.y = rec.homeY
    if (pack.shadow) pack.shadow.visible = false
    pack.drop(rec.kind, rec.mesh.position.x, rec.mesh.position.z)
    audio.sfx(rec.kind === 'fish' ? 'water' : rec.kind === 'rover' ? 'ping' : 'react')
    held = null
  }

  function loadWorld(name, nextSeed) {
    if (held) {
      held.held = false
      held = null
    }
    world = WORLDS.includes(name) ? name : 'forest'
    seed = nextSeed ?? newSeed()
    pack = studio.build(world, seed)
    pack.setLod(zoom)
    paintCta()
    setTray(false)
    if (live() && canPlay()) audio.start(world)
    return { world, seed, archetype: pack.archetype }
  }

  function bootGl() {
    scene = new THREE.Scene()
    scene.background = new THREE.Color(0x02050c)
    scene.fog = new THREE.FogExp2(0x02050c, 0.016)
    camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.2, 90)
    scene.add(new THREE.HemisphereLight(0xb7ecff, 0x071018, 0.55))
    const key = new THREE.DirectionalLight(0xe7f8ff, 0.95)
    key.position.set(6, 12, 4)
    const fill = new THREE.DirectionalLight(0x3d6f88, 0.32)
    fill.position.set(-6, 4, -5)
    scene.add(key, fill)
    studio = createStudio()
    scene.add(studio.root)
    loadWorld('forest', seed)
    glRenderer = createGlRenderer(canvas, preview)
    validateGl(glRenderer, scene, camera)
    backend = 'webgl'
    return true
  }

  function boot2d() {
    ctx2d = canvas.getContext('2d', { alpha: false })
    if (!ctx2d) throw new Error('Canvas 2D unavailable')
    backend = 'canvas'
    pack = {
      archetype: 'river',
      creatures: [],
      setLod() {},
      update() {},
      drop() {
        return 0
      },
      reactions: () => 0,
      dispose() {},
    }
  }

  try {
    bootGl()
  } catch (err) {
    console.warn('isometric WebGL unavailable', err)
    try {
      studio?.disposeAll()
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

  function zoomBy(factor, originX, originY) {
    const prev = zoom
    zoom = clamp(zoom * factor, ZOOM_MIN, ZOOM_MAX)
    if (zoom === prev) return
    if (Number.isFinite(originX) && zoom > 1.02) {
      const nx = (originX / w - 0.5) * 0.1 * (zoom - prev)
      const ny = (originY / h - 0.5) * 0.1 * (zoom - prev)
      const c = Math.cos(YAW)
      const s = Math.sin(YAW)
      panX += nx * c + ny * s
      panZ += -nx * s + ny * c
      panLimit()
    }
    if (zoom <= 1.02) {
      panX *= 0.35
      panZ *= 0.35
    }
    pack?.setLod(zoom)
  }

  function panScreen(dx, dy) {
    const k = 0.016 / Math.max(0.7, zoom)
    const c = Math.cos(YAW)
    const s = Math.sin(YAW)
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
      lastCx = e.clientX
      lastCy = e.clientY
      panVelX = 0
      panVelZ = 0
      const rec = pickCreature(e.clientX, e.clientY)
      if (rec && !held) {
        pending = { rec, x: e.clientX, y: e.clientY, t: performance.now() }
        mode = 'pending'
      } else {
        pending = null
        mode = 'pan'
      }
    } else {
      pending = null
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
    if (mode === 'pending' && pending) {
      if (Math.hypot(e.clientX - pending.x, e.clientY - pending.y) > 7) {
        pending = null
        mode = 'pan'
      } else return
    }
    if (mode === 'held') {
      moveHeld(e.clientX, e.clientY)
      return
    }
    if (mode === 'pan' && pointers.size === 1) {
      panScreen(e.clientX - prev.x, e.clientY - prev.y)
      panVelX = e.clientX - prev.x
      panVelZ = e.clientY - prev.y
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
    if (e?.pointerId != null) pointers.delete(e.pointerId)
    else pointers.clear()
    if (mode === 'held') dropHeld()
    pending = null
    if (pointers.size === 0) mode = 'idle'
    else if (pointers.size === 1) {
      mode = 'pan'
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

  const onPtrDown = onPointerFromMouse(onDown)
  const onPtrMove = onPointerFromMouse(onMove)
  const onPtrUp = onPointerFromMouse(onUp)
  const captureTouch = { passive: false, capture: true }
  wrap.addEventListener('pointerdown', onPtrDown)
  wrap.addEventListener('pointermove', onPtrMove)
  wrap.addEventListener('pointerup', onPtrUp)
  wrap.addEventListener('pointercancel', onPtrUp)
  const onHeldUp = (e) => {
    if (mode !== 'held') return
    onUp(e || {})
  }
  window.addEventListener('pointerup', onHeldUp)
  window.addEventListener('pointercancel', onHeldUp)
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
      zoomBy(e.deltaY > 0 ? 0.9 : 1.1, e.clientX, e.clientY)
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
      if (now - lastTap < 280) return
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

  bindHudButton(cta, () => setTray(!trayOpen))
  hud.querySelectorAll('.iso-world').forEach((btn) => {
    bindHudButton(btn, () => loadWorld(btn.dataset.world))
  })

  function onKey(e) {
    if (!live()) return
    if (e.key === '+' || e.key === '=') {
      e.preventDefault()
      zoomBy(1.1, w / 2, h / 2)
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault()
      zoomBy(0.9, w / 2, h / 2)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      panScreen(28, 0)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      panScreen(-28, 0)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      panScreen(0, 28)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      panScreen(0, -28)
    }
  }
  window.addEventListener('keydown', onKey)

  function draw(now) {
    const t = (now - t0) / 1000
    const raw = Math.min(0.05, (now - last) / 1000)
    last = now
    fpsEma = fpsEma * 0.9 + (raw > 0 ? 1 / raw : 60) * 0.1
    if (pending && mode === 'pending' && performance.now() - pending.t >= HOLD_MS) {
      const cur = [...pointers.values()][0]
      const moved = cur ? Math.hypot(cur.x - pending.x, cur.y - pending.y) : 0
      if (moved <= 7) {
        pickup(pending.rec)
        mode = 'held'
      } else {
        mode = 'pan'
      }
      pending = null
    }
    if ((live() || preview) && mode === 'idle' && (Math.abs(panVelX) > 0.4 || Math.abs(panVelZ) > 0.4)) {
      panScreen(panVelX * 0.35, panVelZ * 0.35)
      panVelX *= 0.86
      panVelZ *= 0.86
    }
    if (live() || preview) pack?.update(t, raw)
    pack?.setLod(zoom)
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
      paintFallback(ctx2d, w, h, {
        zoom,
        panX,
        panZ,
        world,
        t,
        archetype: pack?.archetype,
        detail: zoom >= 1.65,
      })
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
      audio.start(world)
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
  paintCta()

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
      seed,
      archetype: pack?.archetype || '',
      zoom,
      panX,
      panZ,
      fps: fpsEma,
      backend,
      viewW: w,
      viewH: h,
      detailNear: zoom >= 1.65,
      detailClose: zoom >= 2.55,
      trayOpen,
      held: held?.kind || null,
      reactions: pack?.reactions?.() || 0,
      rms: audio.rms(),
      creatures: (pack?.creatures || []).map((c) => {
        const p = creatureScreen(c)
        return { kind: c.kind, sx: p.x, sy: p.y, x: c.mesh.position.x, z: c.mesh.position.z, held: !!c.held }
      }),
    }),
    layers: hitLayers,
    setWorld: (name) => loadWorld(name),
    setZoom: (v) => {
      zoom = clamp(v, ZOOM_MIN, ZOOM_MAX)
      pack?.setLod(zoom)
    },
    setPan: (x, z) => {
      panX = x
      panZ = z
      panLimit()
    },
  }

  return () => {
    cancelAnimationFrame(raf)
    stopWatch()
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('playground-start', onPlay)
    window.removeEventListener('pointerup', onHeldUp)
    window.removeEventListener('pointercancel', onHeldUp)
    audio.stop()
    try {
      studio?.disposeAll()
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
