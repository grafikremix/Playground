import * as THREE from 'three'
import { unlock, canPlay } from '../lib/audio.js'
import { isLive } from '../lib/play.js'
import { viewSize, watchFrame } from '../lib/canvas.js'
import { buildWorld } from './isometric-edit/world.js'
import { NEAR, CLOSE } from './isometric-edit/kit.js'
import { HALF } from './isometric-edit/terrain.js'
import { createSound } from './isometric-edit/sound.js'

const WORLDS = ['forest', 'city', 'space']
const LABELS = { forest: 'Forest', city: 'City', space: 'Space' }
const PITCH = Math.atan(Math.SQRT1_2)
const ISO_YAW = Math.PI / 4
const STEP = Math.PI / 4
const ZOOM_MIN = 0.85
const ZOOM_MAX = 9
const HOLD_MS = 240
const SLOP = 9
const FIT_W = HALF * Math.SQRT2 * 1.05
const FIT_H = 9.9
const ROTATE_ICON = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M15.5 8.5A6 6 0 1 0 16 12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><path d="M16.2 4.2v4.6h-4.6" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`

function clamp(n, a, b) {
  return Math.max(a, Math.min(b, n))
}

function wrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a))
}

function newSeed() {
  return (Math.random() * 0xffffffff) >>> 0 || 7
}

function hudTarget(t) {
  return !!(t && t.closest && t.closest('.iso-hud'))
}

export function mount(stage, { still, peek } = {}) {
  const preview = !!(still || peek)
  const wrap = document.createElement('div')
  wrap.className = 'iso-wrap'
  wrap.style.cssText =
    'position:absolute;inset:0;width:100%;height:100%;touch-action:none;overflow:hidden;overscroll-behavior:none;-webkit-user-select:none;user-select:none;background:#03060d;'
  const canvas = document.createElement('canvas')
  canvas.className = 'iso-gl'
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;pointer-events:none;z-index:1;'
  const hit = document.createElement('div')
  hit.className = 'iso-hit'
  hit.setAttribute('aria-hidden', 'true')
  const hud = document.createElement('div')
  hud.className = 'iso-hud'
  hud.innerHTML = `
    <div class="iso-dock">
      <div class="iso-tray" hidden>
        ${WORLDS.map((w) => `<button type="button" class="iso-world" data-world="${w}">${LABELS[w]}</button>`).join('')}
      </div>
      <div class="iso-row">
        <button type="button" class="iso-cta" aria-expanded="false" aria-haspopup="true">Forest</button>
        <button type="button" class="iso-rotate" aria-label="Rotate 45 degrees">${ROTATE_ICON}</button>
      </div>
    </div>`
  if (preview) wrap.append(canvas, hit)
  else wrap.append(canvas, hit, hud)
  stage.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;'
  stage.replaceChildren(wrap)

  const frame = stage.closest('.stage-frame') || stage
  const cta = hud.querySelector('.iso-cta')
  const tray = hud.querySelector('.iso-tray')
  const rotateBtn = hud.querySelector('.iso-rotate')
  const sound = createSound()
  const uTime = { value: 0 }

  let w = 390
  let h = 844
  let theme = 'forest'
  let seed = preview ? 0x5eed15 : newSeed()
  let zoom = still ? 1.35 : 1
  let yaw = ISO_YAW
  let yawGoal = null
  let yawVel = 0
  let panX = 0
  let panZ = 0
  let panVX = 0
  let panVZ = 0
  let trayOpen = false
  let held = null
  let raf = 0
  let last = performance.now()
  const t0 = performance.now()
  let fpsEma = 60
  let backend = 'none'
  let world = null
  let renderer = null
  let scene = null
  let camera = null
  let sky = null
  let shadow = null
  let rotations = 0
  let spinRelease = -1e9
  let tween = null
  let twistTotal = 0
  let failMsg = ''

  const pointers = new Map()
  let mode = 'idle'
  let pending = null
  let gesture = null
  const ray = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.3)
  const tmpV = new THREE.Vector3()

  const live = () => isLive()

  function applyCamera() {
    if (!camera) return
    const aspect = Math.max(0.3, w / Math.max(1, h))
    const fit = Math.max(FIT_H, FIT_W / aspect)
    const half = fit / zoom
    camera.left = -half * aspect
    camera.right = half * aspect
    camera.top = half
    camera.bottom = -half
    const d = 60
    camera.position.set(panX + Math.sin(yaw) * Math.cos(PITCH) * d, 0.3 + Math.sin(PITCH) * d, panZ + Math.cos(yaw) * Math.cos(PITCH) * d)
    camera.lookAt(panX, 0.3, panZ)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    if (sky) {
      const k = half / 26
      const { stars, moon, planet } = sky.userData
      sky.position.set(0, 0, -150)
      sky.scale.setScalar(k)
      stars.rotation.z = yaw - ISO_YAW
      moon.position.set((camera.left * 0.58) / k, (camera.top * 0.74) / k, 0)
      planet.position.set((camera.right * 0.52) / k, (camera.top * 0.72) / k, -5)
    }
  }

  function groundAt(cx, cy) {
    const r = canvas.getBoundingClientRect()
    ndc.set(((cx - r.left) / Math.max(1, r.width)) * 2 - 1, -((cy - r.top) / Math.max(1, r.height)) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    return ray.ray.intersectPlane(groundPlane, tmpV) ? { x: tmpV.x, z: tmpV.z } : { x: panX, z: panZ }
  }

  function surfaceAt(cx, cy) {
    const r = canvas.getBoundingClientRect()
    ndc.set(((cx - r.left) / Math.max(1, r.width)) * 2 - 1, -((cy - r.top) / Math.max(1, r.height)) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    const hits = world?.ground ? ray.intersectObject(world.ground, false) : []
    if (hits.length) return { x: hits[0].point.x, z: hits[0].point.z, y: hits[0].point.y }
    const p = groundAt(cx, cy)
    return { ...p, y: 0.3 }
  }

  function clampPan() {
    const lim = HALF * 0.95
    panX = clamp(panX, -lim, lim)
    panZ = clamp(panZ, -lim, lim)
  }

  // Keep the world point under (cx, cy) pinned while the view changes.
  function anchored(cx, cy, change) {
    if (!camera) {
      change()
      return
    }
    applyCamera()
    const a = groundAt(cx, cy)
    change()
    applyCamera()
    const b = groundAt(cx, cy)
    panX += a.x - b.x
    panZ += a.z - b.z
    clampPan()
    applyCamera()
  }

  function zoomAt(factor, cx, cy) {
    anchored(cx, cy, () => {
      zoom = clamp(zoom * factor, ZOOM_MIN, ZOOM_MAX)
    })
    sound.setFocus(zoom)
  }

  function rotateAt(delta, cx, cy) {
    if (!camera) {
      yaw = wrapAngle(yaw + delta)
      return
    }
    applyCamera()
    const g = groundAt(cx, cy)
    const px = clamp(g.x, -HALF, HALF)
    const pz = clamp(g.z, -HALF, HALF)
    const dx = panX - px
    const dz = panZ - pz
    const c = Math.cos(delta)
    const s = Math.sin(delta)
    yaw = wrapAngle(yaw + delta)
    panX = px + dx * c + dz * s
    panZ = pz - dx * s + dz * c
    clampPan()
    applyCamera()
  }

  function panBy(px, py, cx, cy) {
    if (!camera) return
    applyCamera()
    const a = groundAt(cx - px, cy - py)
    const b = groundAt(cx, cy)
    panX += a.x - b.x
    panZ += a.z - b.z
    clampPan()
    applyCamera()
  }

  function screenOf(c) {
    tmpV.set(c.x, c.y + 0.08, c.z).project(camera)
    return { x: (tmpV.x * 0.5 + 0.5) * w, y: (-tmpV.y * 0.5 + 0.5) * h }
  }

  function pick(cx, cy, radius) {
    if (!world || !camera) return null
    const r = canvas.getBoundingClientRect()
    const sx = cx - r.left
    const sy = cy - r.top
    let best = null
    let bd = radius
    for (const c of world.creatures) {
      if (!c.mesh.visible || !world.pickable(c, zoom)) continue
      const p = screenOf(c)
      const d = Math.hypot(p.x - sx, p.y - sy)
      if (d < bd) {
        bd = d
        best = c
      }
    }
    return best
  }

  function setTray(on) {
    trayOpen = !!on
    tray.hidden = !trayOpen
    cta.setAttribute('aria-expanded', String(trayOpen))
  }

  function paintHud() {
    cta.textContent = LABELS[theme]
    hud.querySelectorAll('.iso-world').forEach((b) => b.classList.toggle('is-on', b.dataset.world === theme))
  }

  function loadWorld(name, nextSeed) {
    if (held) dropHeld(true)
    theme = WORLDS.includes(name) ? name : 'forest'
    seed = nextSeed ?? newSeed()
    if (scene) {
      world?.dispose()
      world = buildWorld(theme, seed, uTime)
      scene.add(world.group)
      world.setLod(zoom)
      paintSky()
    }
    paintHud()
    setTray(false)
    if (!preview && live() && canPlay()) sound.start(theme)
    return { theme, seed, archetype: world?.archetype }
  }

  function makeSky() {
    const g = new THREE.Group()
    const n = 700
    const pos = new Float32Array(n * 3)
    let s = 99
    const r = () => {
      s = (s * 16807) % 2147483647
      return s / 2147483647
    }
    for (let k = 0; k < n; k++) {
      pos[k * 3] = (r() - 0.5) * 220
      pos[k * 3 + 1] = (r() - 0.5) * 220
      pos[k * 3 + 2] = 0
    }
    const sg = new THREE.BufferGeometry()
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xd8f0ff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.5, depthWrite: false }))
    g.add(stars)
    const moon = new THREE.Mesh(new THREE.CircleGeometry(0.9, 32), new THREE.MeshBasicMaterial({ color: 0xcfe6f5, transparent: true, opacity: 0.7 }))
    const halo = new THREE.Mesh(new THREE.CircleGeometry(2, 32), new THREE.MeshBasicMaterial({ color: 0xb7ecff, transparent: true, opacity: 0.06, depthWrite: false }))
    halo.position.z = -0.1
    moon.add(halo)
    moon.position.set(-24, 18, 0)
    g.add(moon)
    const planet = new THREE.Group()
    const ball = new THREE.Mesh(new THREE.SphereGeometry(4, 32, 20), new THREE.MeshLambertMaterial({ color: 0xc88a6a, emissive: 0x3a1a2a, emissiveIntensity: 0.6 }))
    const ring = new THREE.Mesh(new THREE.RingGeometry(5.2, 7.2, 48), new THREE.MeshBasicMaterial({ color: 0xe8c8a8, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }))
    ring.rotation.x = 1.25
    planet.add(ball, ring)
    planet.position.set(26, 16, -5)
    g.add(planet)
    g.userData = { stars, moon, planet }
    return g
  }

  function paintSky() {
    if (!sky || !world) return
    const { stars, moon, planet } = sky.userData
    stars.material.opacity = world.theme === 'space' ? 0.9 : 0.4
    moon.visible = world.theme !== 'space'
    planet.visible = world.theme === 'space'
    scene.background.setHex(world.theme === 'space' ? 0x04040c : world.theme === 'city' ? 0x04060e : 0x03070c)
  }

  function boot3d() {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !preview, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true, failIfMajorPerformanceCaveat: false })
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.2
    scene = new THREE.Scene()
    scene.background = new THREE.Color(0x03070c)
    camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 1, 260)
    scene.add(camera)
    sky = makeSky()
    camera.add(sky)
    scene.add(new THREE.HemisphereLight(0xa8c8e8, 0x1a1410, 1.05))
    const key = new THREE.DirectionalLight(0xfff0dc, 1.5)
    key.position.set(6, 11, 3)
    const fill = new THREE.DirectionalLight(0x5a8ab0, 0.5)
    fill.position.set(-6, 4, -5)
    scene.add(key, fill)
    shadow = new THREE.Mesh(new THREE.CircleGeometry(0.16, 18), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false }))
    shadow.rotation.x = -Math.PI / 2
    shadow.visible = false
    scene.add(shadow)
    world = buildWorld(theme, seed, uTime)
    scene.add(world.group)
    world.setLod(zoom)
    paintSky()
    renderer.setSize(64, 64, false)
    applyCamera()
    renderer.render(scene, camera)
    const gl = renderer.getContext()
    const px = new Uint8Array(64 * 64 * 4)
    gl.readPixels(0, 0, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, px)
    let lit = 0
    for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 30) lit++
    if (!lit) throw new Error('blank WebGL frame')
    backend = 'webgl'
  }

  try {
    boot3d()
  } catch (err) {
    failMsg = String(err?.message || err)
    console.warn('isometric: WebGL unavailable', err)
    backend = 'none'
    renderer?.dispose()
    renderer = null
    const note = document.createElement('p')
    note.className = 'iso-fail'
    note.textContent = 'This world needs WebGL.'
    wrap.append(note)
  }

  function layout() {
    const box = viewSize(frame)
    if (box.w < 2 || box.h < 2) return
    w = box.w
    h = box.h
    if (renderer) {
      renderer.setPixelRatio(Math.min(preview ? 1 : 2, window.devicePixelRatio || 1))
      renderer.setSize(w, h, false)
    }
    applyCamera()
    if (!preview) hit.style.bottom = `${Math.ceil(hud.getBoundingClientRect().height || 72)}px`
  }

  function pickup(c) {
    held = c
    c.held = true
    c.tx = null
    if (shadow) shadow.visible = true
    sound.sfx('pick', { gain: 0.2, rate: 1.1 })
    try {
      navigator.vibrate?.(12)
    } catch {
      /* */
    }
  }

  function moveHeld(cx, cy) {
    if (!held) return
    const p = surfaceAt(cx, cy - 10)
    held.x = clamp(p.x, -HALF + 0.1, HALF - 0.1)
    held.z = clamp(p.z, -HALF + 0.1, HALF - 0.1)
    held.groundY = p.y
  }

  function dropHeld(silentDrop = false) {
    const c = held
    held = null
    if (shadow) shadow.visible = false
    if (!c) return null
    c.held = false
    c.mesh.rotation.z = 0
    if (c.ai !== 'lane') c.mesh.scale.setScalar(1)
    if (silentDrop || !world) return null
    c.y = c.groundY ?? c.y
    const kind = world.drop(c, c.x, c.z)
    sound.sfx('drop', { gain: 0.14 })
    if (kind) setTimeout(() => sound.sfx(kind, { gain: 0.16 }), 90)
    return kind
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

  function twoFinger() {
    const [a, b] = [...pointers.values()]
    return {
      d: Math.hypot(b.x - a.x, b.y - a.y),
      a: { x: a.x, y: a.y },
      b: { x: b.x, y: b.y },
      c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    }
  }

  // Twist measured on the ground plane so the land stays under both fingers despite isometric foreshortening.
  function groundTwist(a0, b0, a1, b1) {
    applyCamera()
    const p = groundAt(a0.x, a0.y)
    const q = groundAt(b0.x, b0.y)
    const before = Math.atan2(q.z - p.z, q.x - p.x)
    const r = groundAt(a1.x, a1.y)
    const t = groundAt(b1.x, b1.y)
    return wrapAngle(Math.atan2(t.z - r.z, t.x - r.x) - before)
  }

  function down(id, x, y, kind, button = 0) {
    if (!live() && !preview) return
    if (preview) return
    try {
      unlock()
    } catch {
      /* */
    }
    pointers.set(id, { x, y, kind, button })
    yawGoal = null
    tween = null
    yawVel = 0
    panVX = 0
    panVZ = 0
    if (pointers.size === 1) {
      const c = !held && button === 0 ? pick(x, y, kind === 'touch' ? 48 : 30) : null
      if (c) {
        pending = { c, x, y, t: performance.now() }
        mode = 'pending'
      } else {
        pending = null
        mode = button === 2 ? 'spin' : 'pan'
      }
    } else if (pointers.size === 2 && mode !== 'held') {
      pending = null
      mode = 'gesture'
      gesture = { ...twoFinger(), t: performance.now() }
    }
  }

  function move(id, x, y) {
    const prev = pointers.get(id)
    if (!prev) return
    pointers.set(id, { ...prev, x, y })
    if (mode === 'pending' && pending) {
      if (Math.hypot(x - pending.x, y - pending.y) > SLOP) {
        pending = null
        mode = 'pan'
      } else return
    }
    if (mode === 'held') {
      moveHeld(x, y)
      return
    }
    if (mode === 'pan' && pointers.size === 1) {
      panBy(x - prev.x, y - prev.y, x, y)
      panVX = x - prev.x
      panVZ = y - prev.y
    } else if (mode === 'spin' && pointers.size === 1) {
      const dAng = (x - prev.x) * 0.008
      rotateAt(dAng, w / 2, h / 2)
      yawVel = dAng
      twistTotal += dAng
    } else if (mode === 'gesture' && pointers.size >= 2 && gesture) {
      const g = twoFinger()
      if (gesture.d > 10 && g.d > 10) zoomAt(g.d / gesture.d, g.c.x, g.c.y)
      const dAng = groundTwist(gesture.a, gesture.b, g.a, g.b)
      if (Math.abs(dAng) < 0.6) {
        rotateAt(dAng, g.c.x, g.c.y)
        twistTotal += dAng
        const now = performance.now()
        const dt = Math.max(8, now - gesture.t)
        yawVel = yawVel * 0.5 + (dAng / dt) * 16.7 * 0.5
        gesture.t = now
      }
      panBy(g.c.x - gesture.c.x, g.c.y - gesture.c.y, g.c.x, g.c.y)
      gesture.d = g.d
      gesture.a = g.a
      gesture.b = g.b
      gesture.c = g.c
    }
  }

  function up(id) {
    if (!pointers.has(id)) return
    pointers.delete(id)
    if (mode === 'gesture' || mode === 'spin') spinRelease = performance.now()
    if (mode === 'held') {
      if (pointers.size === 0) {
        dropHeld()
        mode = 'idle'
      }
      return
    }
    pending = null
    if (pointers.size === 0) {
      if (performance.now() - spinRelease > 120) yawVel = 0
      mode = 'idle'
      gesture = null
    } else if (pointers.size === 1) {
      mode = 'pan'
      gesture = null
    } else gesture = { ...twoFinger(), t: performance.now() }
  }

  const tid = (t) => 1000 + (t.identifier ?? 0)

  function inHud(t) {
    if (preview) return false
    if (hudTarget(document.elementFromPoint(t.clientX, t.clientY))) return true
    const r = hud.getBoundingClientRect()
    return t.clientY >= r.top && t.clientX >= r.left && t.clientX <= r.right && hud.querySelector('.iso-dock')?.contains(document.elementFromPoint(t.clientX, t.clientY))
  }

  function onTouchStart(e) {
    const list = [...e.changedTouches].filter((t) => !inHud(t))
    if (!list.length) return
    e.preventDefault()
    for (const t of list) down(tid(t), t.clientX, t.clientY, 'touch')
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
    if (e.pointerType === 'touch' || hudTarget(e.target)) return
    if (e.button !== 0 && e.button !== 2) return
    down(e.pointerId, e.clientX, e.clientY, 'mouse', e.shiftKey ? 2 : e.button)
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
    if ((!live() && !preview) || preview || hudTarget(e.target)) return
    e.preventDefault()
    const k = e.ctrlKey ? 0.012 : 0.0018
    zoomAt(Math.exp(-e.deltaY * k), e.clientX, e.clientY)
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
  wrap.addEventListener('contextmenu', (e) => e.preventDefault())

  function rotateStep(dir = 1) {
    if (!camera) return
    const base = yawGoal ?? yaw
    yawGoal = base + STEP * dir
    tween = { from: yaw, to: yawGoal, t0: performance.now(), dur: 420 }
    yawVel = 0
    rotations += 1
    sound.sfx('chirp', { gain: 0.05, rate: 0.7 })
  }

  function bindButton(el, action) {
    if (!el) return
    let lastTap = 0
    const fire = (e) => {
      e.preventDefault?.()
      e.stopPropagation?.()
      const now = performance.now()
      if (now - lastTap < 260) return
      lastTap = now
      try {
        unlock()
      } catch {
        /* */
      }
      action()
    }
    el.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch' || (e.button != null && e.button !== 0)) return
      fire(e)
    })
    el.addEventListener('touchend', fire, { passive: false })
    el.addEventListener('click', fire)
    el.addEventListener('pointerdown', (e) => e.stopPropagation())
    el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true })
  }
  bindButton(cta, () => setTray(!trayOpen))
  bindButton(rotateBtn, () => rotateStep(1))
  hud.querySelectorAll('.iso-world').forEach((b) => bindButton(b, () => loadWorld(b.dataset.world)))

  function onKey(e) {
    if (!live() || preview || document.body.classList.contains('is-prompt')) return
    const k = e.key
    if (k === '+' || k === '=') zoomAt(1.15, w / 2, h / 2)
    else if (k === '-' || k === '_') zoomAt(1 / 1.15, w / 2, h / 2)
    else if (k === 'r' || k === 'R' || k === 'e' || k === 'E') rotateStep(1)
    else if (k === 'q' || k === 'Q') rotateStep(-1)
    else if (k === 'ArrowLeft') panBy(40, 0, w / 2, h / 2)
    else if (k === 'ArrowRight') panBy(-40, 0, w / 2, h / 2)
    else if (k === 'ArrowUp') panBy(0, 40, w / 2, h / 2)
    else if (k === 'ArrowDown') panBy(0, -40, w / 2, h / 2)
    else return
    e.preventDefault()
  }
  window.addEventListener('keydown', onKey)

  function frameLoop(now) {
    raf = requestAnimationFrame(frameLoop)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    fpsEma = fpsEma * 0.92 + (dt > 0 ? 1 / dt : 60) * 0.08
    const t = (now - t0) / 1000
    uTime.value = t
    if (!renderer || !world) return
    const running = live() || preview
    if (pending && mode === 'pending' && now - pending.t >= HOLD_MS) {
      pickup(pending.c)
      pending = null
      mode = 'held'
    }
    if (yawGoal != null && tween) {
      const k = Math.min(1, (now - tween.t0) / tween.dur)
      const e = 1 - Math.pow(1 - k, 3)
      const want = tween.from + (tween.to - tween.from) * e
      rotateAt(wrapAngle(want - yaw), w / 2, h / 2)
      if (k >= 1) {
        yawGoal = null
        tween = null
      }
    } else if (mode === 'idle' && Math.abs(yawVel) > 0.0004) {
      rotateAt(yawVel, w / 2, h / 2)
      yawVel *= Math.pow(0.93, dt * 60)
    }
    if (peek) yaw = wrapAngle(yaw + dt * 0.12)
    if (mode === 'idle' && (Math.abs(panVX) > 0.3 || Math.abs(panVZ) > 0.3)) {
      panBy(panVX, panVZ, w / 2, h / 2)
      panVX *= 0.86
      panVZ *= 0.86
    }
    if (running) world.update(t, dt, zoom)
    const fades = world.setLod(zoom)
    void fades
    if (held) {
      const lift = 0.55 + Math.sin(t * 6) * 0.05
      held.y = (held.groundY ?? held.y) + lift
      held.mesh.position.set(held.x, held.y, held.z)
      held.mesh.rotation.z = Math.sin(t * 15) * 0.28
      held.mesh.scale.setScalar(1.25)
      shadow.position.set(held.x, (held.groundY ?? 0.3) + 0.02, held.z)
      shadow.scale.setScalar(1 + Math.sin(t * 6) * 0.08)
    }
    applyCamera()
    renderer.render(scene, camera)
  }

  function onPlay() {
    layout()
    try {
      unlock()
    } catch {
      /* */
    }
    sound.start(theme)
    sound.setFocus(zoom)
  }

  const stopWatch = watchFrame(frame, layout)
  layout()
  paintHud()
  raf = requestAnimationFrame(frameLoop)
  if (!preview) window.addEventListener('playground-start', onPlay)
  if (!preview && live()) onPlay()

  window.__isometric = {
    stats: () => {
      const fades = world?.fades() || { near: 0, close: 0 }
      return {
        version: 'edit',
        world: theme,
        theme,
        seed,
        archetype: world?.archetype || '',
        name: world?.name || '',
        zoom,
        yaw: (((yaw * 180) / Math.PI) % 360 + 360) % 360,
        yawGoal: yawGoal == null ? null : (yawGoal * 180) / Math.PI,
        yawVel,
        rotations,
        twistTotal,
        panX,
        panZ,
        fps: fpsEma,
        backend,
        failMsg,
        viewW: w,
        viewH: h,
        near: fades.near,
        close: fades.close,
        detailNear: zoom >= NEAR,
        detailClose: zoom >= CLOSE,
        trayOpen,
        mode,
        held: held?.kind || null,
        reactions: world?.reactions || 0,
        lastReaction: world?.lastReaction || '',
        reactionLog: world?.reactionLog?.slice() || [],
        extra: world?.extra || {},
        rms: sound.rms(),
        audio: sound.state(),
        rotateVisible: !!rotateBtn && getComputedStyle(rotateBtn).display !== 'none',
        creatures: (world?.creatures || []).map((c) => {
          const p = camera ? screenOf(c) : { x: -1, y: -1 }
          return { kind: c.kind, sx: p.x, sy: p.y, visible: c.mesh.visible && world.pickable(c, zoom), held: c.held }
        }),
      }
    },
    groundAt: (x, y) => (camera ? groundAt(x, y) : null),
    setWorld: (name, s) => loadWorld(name, s),
    setZoom: (v) => zoomAt(v / zoom, w / 2, h / 2),
    setYaw: (deg) => {
      yaw = (deg * Math.PI) / 180
      yawGoal = null
      yawVel = 0
    },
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
    try {
      world?.dispose()
      renderer?.dispose()
    } catch {
      /* */
    }
    if (window.__isometric?.stats && window.__isometric.stats().version === 'edit') delete window.__isometric
  }
}
