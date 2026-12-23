import { unlock, soundOn } from '../lib/audio.js'
import { isLive } from '../lib/play.js'
import { watchFrame } from '../lib/canvas.js'
import { CATEGORIES, INSTRUMENTS, byId, byCategory, defaultInstrumentId } from './beat-machine/instruments.js'
import { createBeatAudio } from './beat-machine/audio.js'
import { createPsychedelic } from './beat-machine/psychedelic.js'
import { BPM, exampleFor, emptyProject } from './beat-machine/examples.js'

const MIN_S = 0.45
const MAX_S = 2.2
const TAP = 10
const LANE_H = 72
const STEP_W = 52
const STEP_GAP = 6
const BAR_GAP = 14
const INST_W = 108
const PAD_L = 16

function uid() {
  return Math.random().toString(36).slice(2, 9)
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v))
}

export function mount(stage, { still = false, peek = false } = {}) {
  const preview = still || peek
  const wrap = document.createElement('div')
  wrap.className = 'bm-wrap'
  wrap.innerHTML = `
    <canvas class="bm-bg" aria-hidden="true"></canvas>
    <div class="bm-viewport">
      <div class="bm-world" data-world>
        <div class="bm-lanes" data-lanes></div>
        <button type="button" class="bm-add" data-add>+ Add lane</button>
      </div>
      <div class="bm-playhead" data-playhead hidden></div>
    </div>
    <div class="bm-hud" data-hud>
      <div class="bm-bar">
        <button type="button" class="bm-btn bm-play" data-play aria-label="Play">▶</button>
        <button type="button" class="bm-btn bm-loop is-on" data-loop aria-pressed="true">Loop</button>
        <span class="bm-rule" aria-hidden="true"></span>
        <div class="bm-group" data-bars role="group" aria-label="Bars">
          <span class="bm-label">Bars</span>
          <button type="button" class="bm-chip" data-bars-n="1">1</button>
          <button type="button" class="bm-chip" data-bars-n="2">2</button>
          <button type="button" class="bm-chip is-on" data-bars-n="4">4</button>
          <button type="button" class="bm-chip" data-bars-n="8">8</button>
        </div>
        <span class="bm-rule" aria-hidden="true"></span>
        <div class="bm-group bm-bpm" data-bpm role="group" aria-label="BPM">
          <button type="button" class="bm-chip" data-bpm-key="chill">Chill</button>
          <button type="button" class="bm-chip is-on" data-bpm-key="boombap">Boom Bap</button>
          <button type="button" class="bm-chip" data-bpm-key="house">House</button>
        </div>
        <span class="bm-rule" aria-hidden="true"></span>
        <button type="button" class="bm-btn" data-example>Example</button>
        <button type="button" class="bm-btn" data-clear>Clear</button>
      </div>
    </div>
    <div class="bm-modal" data-modal hidden>
      <div class="bm-modal-card" role="dialog" aria-modal="true" aria-label="Instruments">
        <header class="bm-modal-head">
          <strong>Instruments</strong>
          <button type="button" class="bm-modal-close" data-modal-close aria-label="Close">✕</button>
        </header>
        <div class="bm-modal-cats" data-cats></div>
        <div class="bm-modal-list" data-list></div>
      </div>
    </div>
  `
  stage.appendChild(wrap)

  const bg = wrap.querySelector('.bm-bg')
  const viewport = wrap.querySelector('.bm-viewport')
  const world = wrap.querySelector('[data-world]')
  const lanesEl = wrap.querySelector('[data-lanes]')
  const playhead = wrap.querySelector('[data-playhead]')
  const hud = wrap.querySelector('[data-hud]')
  const modal = wrap.querySelector('[data-modal]')
  const catsEl = wrap.querySelector('[data-cats]')
  const listEl = wrap.querySelector('[data-list]')
  const playBtn = wrap.querySelector('[data-play]')
  const loopBtn = wrap.querySelector('[data-loop]')

  const audio = createBeatAudio()
  const psyche = createPsychedelic(bg)

  let project = exampleFor('boombap', 4)
  let camX = 0
  let camY = 0
  let scale = peek || still ? 0.72 : 0.85
  let w = 390
  let h = 844
  let dpr = 1
  let raf = 0
  let fps = 60
  let last = performance.now()
  let painted = 0
  let backend = psyche.backend
  let modalLane = null
  let modalCat = 'drums'
  let pointers = new Map()
  let mode = 'idle'
  let panRef = null
  let pinch0 = null
  let moved = false
  let activePad = null

  function live() {
    return isLive() || preview
  }

  function totalSteps() {
    return project.bars * 4
  }

  function gridWidth() {
    return INST_W + PAD_L + project.bars * (4 * (STEP_W + STEP_GAP) + BAR_GAP)
  }

  function applyCam() {
    world.style.transform = `translate(${camX}px, ${camY}px) scale(${scale})`
    syncPlayhead()
  }

  function zoomAt(sx, sy, factor) {
    const next = clamp(scale * factor, MIN_S, MAX_S)
    if (next === scale) return
    const r = viewport.getBoundingClientRect()
    const lx = (sx - r.left - camX) / scale
    const ly = (sy - r.top - camY) / scale
    scale = next
    camX = sx - r.left - lx * scale
    camY = sy - r.top - ly * scale
    applyCam()
  }

  function syncAudio() {
    audio.setBars(project.bars)
    audio.setBpm(project.bpm)
    audio.setLoop(project.loop)
    audio.setLanes(project.lanes)
  }

  function setPlayingUi(on) {
    playBtn.textContent = on ? '❚❚' : '▶'
    playBtn.setAttribute('aria-label', on ? 'Pause' : 'Play')
    playBtn.classList.toggle('is-on', on)
    playhead.hidden = !on
  }

  function paintHud() {
    wrap.querySelectorAll('[data-bars-n]').forEach((b) => b.classList.toggle('is-on', Number(b.dataset.barsN) === project.bars))
    wrap.querySelectorAll('[data-bpm-key]').forEach((b) => b.classList.toggle('is-on', b.dataset.bpmKey === project.bpmKey))
    loopBtn.classList.toggle('is-on', project.loop)
    loopBtn.setAttribute('aria-pressed', String(project.loop))
    loopBtn.textContent = project.loop ? 'Loop' : 'Once'
  }

  function laneHtml(lane) {
    const inst = byId(lane.instrument)
    const bars = []
    for (let b = 0; b < project.bars; b++) {
      const pads = []
      for (let s = 0; s < 4; s++) {
        const i = b * 4 + s
        const on = !!lane.steps[i]
        pads.push(`<button type="button" class="bm-pad${on ? ' is-on' : ''}" data-pad="${i}" aria-pressed="${on}"></button>`)
      }
      bars.push(`<div class="bm-measure" data-bar="${b}"><div class="bm-pads">${pads.join('')}</div></div>`)
    }
    return `<div class="bm-lane" data-lane="${lane.id}">
      <button type="button" class="bm-inst" data-inst="${lane.id}" aria-label="${inst.name}">
        <span class="bm-cue" data-cat="${inst.cat}">${inst.cue}</span>
        <span class="bm-inst-name">${inst.name}</span>
      </button>
      <div class="bm-track">${bars.join('')}</div>
      <button type="button" class="bm-remove" data-remove="${lane.id}" aria-label="Remove lane">✕</button>
    </div>`
  }

  function renderLanes() {
    // Preserve step array length when bars change.
    for (const lane of project.lanes) {
      const need = totalSteps()
      if (lane.steps.length < need) {
        while (lane.steps.length < need) lane.steps.push(false)
      } else if (lane.steps.length > need) {
        lane.steps.length = need
      }
    }
    lanesEl.innerHTML = project.lanes.map(laneHtml).join('')
    syncAudio()
    paintHud()
    applyCam()
  }

  function openModal(laneId) {
    modalLane = laneId
    modal.hidden = false
    document.body.classList.add('is-prompt')
    paintCats()
    paintList()
  }

  function closeModal() {
    modal.hidden = true
    modalLane = null
    document.body.classList.remove('is-prompt')
  }

  function paintCats() {
    catsEl.innerHTML = CATEGORIES.map(
      (c) => `<button type="button" class="bm-cat${c.id === modalCat ? ' is-on' : ''}" data-cat="${c.id}">${c.label}</button>`,
    ).join('')
  }

  function paintList() {
    const items = byCategory(modalCat)
    listEl.innerHTML = items
      .map((inst) => {
        const lane = project.lanes.find((l) => l.id === modalLane)
        const on = lane && lane.instrument === inst.id
        return `<button type="button" class="bm-sound${on ? ' is-on' : ''}" data-sound="${inst.id}">
          <span class="bm-cue" data-cat="${inst.cat}">${inst.cue}</span>
          <span>${inst.name}</span>
        </button>`
      })
      .join('')
  }

  function loadExample(key) {
    const was = audio.playing
    if (was) audio.stop()
    project = exampleFor(key, project.bars)
    project.bpmKey = key
    project.bpm = BPM[key].bpm
    renderLanes()
    setPlayingUi(false)
    if (was) startPlay()
  }

  function clearProject() {
    if (audio.playing) audio.stop()
    project = emptyProject(project.bars, project.bpmKey)
    renderLanes()
    setPlayingUi(false)
  }

  async function startPlay() {
    try {
      unlock()
    } catch {
      /* */
    }
    syncAudio()
    await audio.play()
    setPlayingUi(true)
  }

  function stopPlay() {
    audio.stop()
    setPlayingUi(false)
  }

  function togglePlay() {
    if (audio.playing) stopPlay()
    else startPlay()
  }

  function syncPlayhead() {
    if (playhead.hidden) return
    const p = audio.progress()
    const padL = 24
    const padT = 72
    const track0 = padL + INST_W + 10 + PAD_L
    const measureW = 4 * (STEP_W + STEP_GAP) + BAR_GAP
    const x = track0 + p * project.bars * measureW
    const top = padT + 8
    const height = project.lanes.length * (LANE_H + 10) + 8
    playhead.style.transform = `translate(${camX + x * scale}px, ${camY + top * scale}px)`
    playhead.style.height = `${height * scale}px`
    playhead.style.width = `${Math.max(2, 2 * scale)}px`
    // Light active pads
    const step = audio.stepIndex()
    lanesEl.querySelectorAll('.bm-pad').forEach((el) => {
      el.classList.toggle('is-hot', Number(el.dataset.pad) === step && el.classList.contains('is-on'))
    })
  }

  function layout() {
    const r = wrap.getBoundingClientRect()
    w = Math.max(1, r.width)
    h = Math.max(1, r.height)
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    psyche.resize(w, h, dpr)
    applyCam()
  }

  function frame(now) {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    if (dt > 0) fps = fps * 0.9 + (1 / dt) * 0.1
    const energy = audio.energy()
    backend = psyche.render(now, energy, audio.playing) || backend
    if (audio.playing) syncPlayhead()
    painted++
  }

  // —— Input: pan / pinch / taps (touch capture; pointer ignores touch) ——
  function local(cx, cy) {
    const r = viewport.getBoundingClientRect()
    return { x: cx - r.left, y: cy - r.top }
  }

  function inHud(cx, cy) {
    if (hud.hidden || preview) return false
    const r = hud.getBoundingClientRect()
    return cy >= r.top && cx >= r.left && cx <= r.right && cy <= r.bottom
  }

  function hitEl(cx, cy) {
    return document.elementFromPoint(cx, cy)
  }

  function down(id, cx, cy, isTouch) {
    if (!live() || preview) return false
    if (inHud(cx, cy) || !modal.hidden) return false
    try {
      unlock()
    } catch {
      /* */
    }
    const p = local(cx, cy)
    pointers.set(id, { ...p, cx, cy, t: performance.now() })
    moved = false
    activePad = null
    if (pointers.size === 1) {
      const el = hitEl(cx, cy)
      const pad = el?.closest?.('[data-pad]')
      const inst = el?.closest?.('[data-inst]')
      const add = el?.closest?.('[data-add]')
      const rem = el?.closest?.('[data-remove]')
      if (pad) {
        mode = 'tap'
        activePad = pad
      } else if (inst || add || rem) {
        mode = 'tap'
        activePad = el.closest('[data-inst], [data-add], [data-remove]')
      } else {
        mode = 'pan'
        panRef = { x: p.x, y: p.y, camX, camY }
      }
    } else {
      mode = 'pinch'
      activePad = null
      const pts = [...pointers.values()]
      const dx = pts[0].x - pts[1].x
      const dy = pts[0].y - pts[1].y
      pinch0 = { dist: Math.hypot(dx, dy) || 1, scale }
    }
    return true
  }

  function move(id, cx, cy) {
    if (!pointers.has(id)) return
    const p = local(cx, cy)
    const prev = pointers.get(id)
    pointers.set(id, { ...p, cx, cy, t: performance.now() })
    if (Math.hypot(p.x - prev.x, p.y - prev.y) > TAP) moved = true
    if (mode === 'pan' && panRef && pointers.size === 1) {
      camX = panRef.camX + (p.x - panRef.x)
      camY = panRef.camY + (p.y - panRef.y)
      applyCam()
    } else if (mode === 'pinch' && pointers.size >= 2) {
      const pts = [...pointers.values()]
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1
      const midX = (pts[0].cx + pts[1].cx) / 2
      const midY = (pts[0].cy + pts[1].cy) / 2
      const factor = dist / (pinch0?.dist || dist)
      const target = clamp((pinch0?.scale || scale) * factor, MIN_S, MAX_S)
      zoomAt(midX, midY, target / scale)
    }
  }

  function up(id, cx, cy) {
    if (!pointers.has(id)) return
    pointers.delete(id)
    if (mode === 'tap' && !moved && activePad) {
      const pad = activePad.closest?.('[data-pad]') || (activePad.matches?.('[data-pad]') ? activePad : null)
      const inst = activePad.closest?.('[data-inst]')
      const add = activePad.closest?.('[data-add]')
      const rem = activePad.closest?.('[data-remove]')
      if (pad) {
        const laneEl = pad.closest('[data-lane]')
        const lane = project.lanes.find((l) => l.id === laneEl?.dataset.lane)
        const i = Number(pad.dataset.pad)
        if (lane && Number.isFinite(i)) {
          lane.steps[i] = !lane.steps[i]
          pad.classList.toggle('is-on', lane.steps[i])
          pad.setAttribute('aria-pressed', String(lane.steps[i]))
          syncAudio()
          if (lane.steps[i]) audio.preview(lane.instrument)
        }
      } else if (inst) openModal(inst.dataset.inst)
      else if (add) {
        project.lanes.push({
          id: uid(),
          instrument: defaultInstrumentId(),
          steps: Array.from({ length: totalSteps() }, () => false),
        })
        renderLanes()
      } else if (rem) {
        if (project.lanes.length > 1) {
          project.lanes = project.lanes.filter((l) => l.id !== rem.dataset.remove)
          renderLanes()
        }
      }
    }
    if (pointers.size === 0) {
      mode = 'idle'
      panRef = null
      pinch0 = null
      activePad = null
    } else if (pointers.size === 1) {
      mode = 'pan'
      const only = [...pointers.values()][0]
      panRef = { x: only.x, y: only.y, camX, camY }
      pinch0 = null
    }
  }

  const tid = (t) => 1000 + (t.identifier ?? 0)

  function onTouchStart(e) {
    const list = [...e.changedTouches].filter((t) => !inHud(t.clientX, t.clientY) && modal.hidden)
    if (!list.length) return
    e.preventDefault()
    for (const t of list) down(tid(t), t.clientX, t.clientY, true)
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
    for (const t of list) up(tid(t), t.clientX, t.clientY)
  }
  function onPDown(e) {
    if (e.pointerType === 'touch' || e.button !== 0) return
    if (inHud(e.clientX, e.clientY) || !modal.hidden) return
    if (down(e.pointerId, e.clientX, e.clientY, false)) e.preventDefault()
  }
  function onPMove(e) {
    if (e.pointerType === 'touch') return
    move(e.pointerId, e.clientX, e.clientY)
  }
  function onPUp(e) {
    if (e.pointerType === 'touch') return
    up(e.pointerId, e.clientX, e.clientY)
  }
  function onWheel(e) {
    if (!live() || preview || inHud(e.clientX, e.clientY) || !modal.hidden) return
    e.preventDefault()
    zoomAt(e.clientX, e.clientY, e.deltaY > 0 ? 0.94 : 1.06)
  }

  const cap = { passive: false, capture: true }
  viewport.addEventListener('touchstart', onTouchStart, cap)
  viewport.addEventListener('touchmove', onTouchMove, cap)
  viewport.addEventListener('touchend', onTouchEnd, cap)
  viewport.addEventListener('touchcancel', onTouchEnd, cap)
  viewport.addEventListener('pointerdown', onPDown)
  window.addEventListener('pointermove', onPMove)
  window.addEventListener('pointerup', onPUp)
  window.addEventListener('pointercancel', onPUp)
  viewport.addEventListener('wheel', onWheel, { passive: false })
  viewport.addEventListener('gesturestart', (e) => e.preventDefault())
  viewport.addEventListener('contextmenu', (e) => e.preventDefault())

  function bindTap(el, fn) {
    let last = 0
    const fire = (e) => {
      e.preventDefault?.()
      e.stopPropagation?.()
      const now = performance.now()
      if (now - last < 280) return
      last = now
      try {
        unlock()
      } catch {
        /* */
      }
      fn(e)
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

  bindTap(playBtn, () => togglePlay())
  bindTap(loopBtn, () => {
    project.loop = !project.loop
    audio.setLoop(project.loop)
    paintHud()
  })
  wrap.querySelectorAll('[data-bars-n]').forEach((btn) => {
    bindTap(btn, () => {
      project.bars = Number(btn.dataset.barsN)
      renderLanes()
    })
  })
  wrap.querySelectorAll('[data-bpm-key]').forEach((btn) => {
    bindTap(btn, () => {
      const key = btn.dataset.bpmKey
      project.bpmKey = key
      project.bpm = BPM[key].bpm
      audio.setBpm(project.bpm)
      paintHud()
    })
  })
  bindTap(wrap.querySelector('[data-example]'), () => loadExample(project.bpmKey))
  bindTap(wrap.querySelector('[data-clear]'), () => clearProject())
  bindTap(wrap.querySelector('[data-add]'), () => {
    project.lanes.push({
      id: uid(),
      instrument: defaultInstrumentId(),
      steps: Array.from({ length: totalSteps() }, () => false),
    })
    renderLanes()
  })
  bindTap(wrap.querySelector('[data-modal-close]'), () => closeModal())
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal()
  })
  catsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cat]')
    if (!btn) return
    modalCat = btn.dataset.cat
    paintCats()
    paintList()
  })
  listEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sound]')
    if (!btn || !modalLane) return
    const id = btn.dataset.sound
    const lane = project.lanes.find((l) => l.id === modalLane)
    if (lane) {
      lane.instrument = id
      audio.preview(id)
      renderLanes()
      closeModal()
    }
  })

  audio.onEnd(() => setPlayingUi(false))

  const stopWatch = watchFrame(wrap, layout)
  layout()
  renderLanes()
  if (preview) {
    // Seed a still-friendly framing.
    camX = 24
    camY = 80
    scale = 0.7
    applyCam()
  }
  raf = requestAnimationFrame(frame)

  function onPlay() {
    layout()
    try {
      unlock()
    } catch {
      /* */
    }
  }
  if (!preview) window.addEventListener('playground-start', onPlay)

  window.__beatMachine = {
    stats: () => ({
      version: 'edit',
      backend,
      playing: audio.playing,
      loop: project.loop,
      bars: project.bars,
      bpm: project.bpm,
      bpmKey: project.bpmKey,
      lanes: project.lanes.length,
      instruments: project.lanes.map((l) => l.instrument),
      stepsOn: project.lanes.reduce((n, l) => n + l.steps.filter(Boolean).length, 0),
      progress: audio.progress(),
      step: audio.stepIndex(),
      camX,
      camY,
      scale,
      fps,
      painted,
      rms: audio.rms(),
      energy: audio.energy(),
      modalOpen: !modal.hidden,
      modalCat,
      sound: soundOn(),
    }),
    project: () => JSON.parse(JSON.stringify(project)),
    play: () => startPlay(),
    stop: () => stopPlay(),
    setBars: (n) => {
      project.bars = n
      renderLanes()
    },
    setBpmKey: (k) => {
      project.bpmKey = k
      project.bpm = BPM[k].bpm
      audio.setBpm(project.bpm)
      paintHud()
    },
    setLoop: (on) => {
      project.loop = !!on
      audio.setLoop(project.loop)
      paintHud()
    },
    loadExample: (k) => loadExample(k || project.bpmKey),
    clear: () => clearProject(),
    togglePad: (laneIndex, step) => {
      const lane = project.lanes[laneIndex]
      if (!lane) return
      lane.steps[step] = !lane.steps[step]
      renderLanes()
    },
    setInstrument: (laneIndex, id) => {
      const lane = project.lanes[laneIndex]
      if (!lane || !byId(id)) return
      lane.instrument = id
      renderLanes()
    },
    addLane: () => {
      project.lanes.push({
        id: uid(),
        instrument: defaultInstrumentId(),
        steps: Array.from({ length: totalSteps() }, () => false),
      })
      renderLanes()
    },
    openModal: (laneIndex = 0) => openModal(project.lanes[laneIndex]?.id),
    closeModal: () => closeModal(),
    preview: (id) => audio.preview(id),
    rms: () => audio.rms(),
    energy: () => audio.energy(),
    panBy: (dx, dy) => {
      camX += dx
      camY += dy
      applyCam()
    },
    zoomBy: (factor) => {
      const r = viewport.getBoundingClientRect()
      zoomAt(r.left + r.width / 2, r.top + r.height / 2, factor)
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
    window.removeEventListener('playground-start', onPlay)
    audio.dispose()
    psyche.dispose()
    closeModal()
    delete window.__beatMachine
  }
}
