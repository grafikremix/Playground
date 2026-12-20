import { createRequire } from 'node:module'
import { specimens } from '../src/experiments.js'

const require = createRequire(import.meta.url)
const { chromium, webkit: wk } = require('../node_modules/playwright-core')
const sharp = require('sharp')

const BASE = process.env.WF_BASE || 'http://127.0.0.1:5173'
const IPHONE = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 3,
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
}

const WF = specimens.find((s) => s.slug === 'waterfall')
const FLAT = [
  { x: 150, y: 160 },
  { x: 240, y: 160 },
]
const SLOPE = [
  { x: 10, y: 290 },
  { x: 150, y: 385 },
]
const BOWL = Array.from({ length: 17 }, (_, k) => {
  const a = (Math.PI * k) / 16
  return { x: 340 - Math.cos(a) * 56, y: 300 + Math.sin(a) * 46 }
})

const fails = []
function check(cond, msg, extra) {
  if (!cond) fails.push(extra !== undefined ? `${msg} ${JSON.stringify(extra)}` : msg)
}

function line(a, b, n = 14) {
  return Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }))
}

async function cdpOf(page) {
  try {
    return await page.context().newCDPSession(page)
  } catch {
    return null
  }
}

function touch(cdp, type, pts) {
  return cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: pts.map((p) => ({ id: p.id ?? 0, x: p.x, y: p.y, radiusX: 6, radiusY: 6, force: 1 })),
  })
}

async function drawPath(page, cdp, pts, id) {
  if (cdp) {
    await touch(cdp, 'touchStart', [{ id, ...pts[0] }])
    for (let i = 1; i < pts.length; i++) {
      await touch(cdp, 'touchMove', [{ id, ...pts[i] }])
      await page.waitForTimeout(8)
    }
    await touch(cdp, 'touchEnd', [])
    return 'cdp-touch'
  }
  await page.mouse.move(pts[0].x, pts[0].y)
  await page.mouse.down()
  for (let i = 1; i < pts.length; i++) await page.mouse.move(pts[i].x, pts[i].y, { steps: 2 })
  await page.mouse.up()
  return 'mouse'
}

async function twoFingerScroll(page, cdp, dy, reps) {
  if (cdp) {
    for (let k = 0; k < reps; k++) {
      await touch(cdp, 'touchStart', [
        { id: 5, x: 150, y: 640 },
        { id: 6, x: 240, y: 640 },
      ])
      for (let i = 1; i <= 10; i++) {
        await touch(cdp, 'touchMove', [
          { id: 5, x: 150, y: 640 - (dy * i) / 10 },
          { id: 6, x: 240, y: 640 - (dy * i) / 10 },
        ])
      }
      await touch(cdp, 'touchEnd', [])
      await page.waitForTimeout(200)
    }
    return 'cdp-touch'
  }
  return page.evaluate(
    ([dy, reps]) => {
      const el = document.querySelector('.wf-hit') || document.querySelector('.wf-wrap')
      const fire = (type, y, ended) => {
        const t = [5, 6].map((id, k) => ({ identifier: id, target: el, clientX: 150 + k * 90, clientY: y }))
        const ev = new Event(type, { bubbles: true, cancelable: true })
        Object.defineProperty(ev, 'changedTouches', { value: t })
        Object.defineProperty(ev, 'touches', { value: ended ? [] : t })
        el.dispatchEvent(ev)
      }
      for (let k = 0; k < reps; k++) {
        fire('touchstart', 640)
        for (let i = 1; i <= 10; i++) fire('touchmove', 640 - (dy * i) / 10)
        fire('touchend', 640 - dy, true)
      }
      return 'synthetic-touch'
    },
    [dy, reps],
  )
}

async function tap(page, cdp, x, y, id) {
  if (cdp) {
    await touch(cdp, 'touchStart', [{ id, x, y }])
    await touch(cdp, 'touchEnd', [])
    return 'cdp-touch'
  }
  await page.touchscreen.tap(x, y)
  return 'touchscreen'
}

async function center(page, selector) {
  const b = await page.locator(selector).first().boundingBox()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

function samplePixels() {
  const out = {}
  for (const sel of ['.wf-overlay', '.wf-bg']) {
    const src = document.querySelector(sel)
    if (!src) continue
    const c = document.createElement('canvas')
    c.width = Math.max(1, src.width >> 2)
    c.height = Math.max(1, src.height >> 2)
    const ctx = c.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(src, 0, 0, c.width, c.height)
    const d = ctx.getImageData(0, 0, c.width, c.height).data
    let lit = 0
    let water = 0
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] > 8 && d[i] + d[i + 1] + d[i + 2] > 30) lit++
      if (d[i + 3] > 60 && d[i + 2] > 120 && d[i + 2] > d[i] + 30) water++
    }
    out[sel.slice(4)] = { lit, water, w: c.width, h: c.height }
  }
  return out
}

async function screenWater(png) {
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true })
  let water = 0
  let lit = 0
  for (let i = 0; i < data.length; i += info.channels * 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
    if (r + g + b > 60) lit++
    if (b > 140 && g > 90 && b > r + 60) water++
  }
  return { water, lit, samples: Math.floor(data.length / (info.channels * 4)) }
}

function attachLogs(page, report) {
  report.pageErrors = []
  report.consoleErrors = []
  page.on('pageerror', (e) => report.pageErrors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error') report.consoleErrors.push(m.text())
  })
}

async function startLive(page) {
  await page.goto(`${BASE}/specimens/waterfall.html`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.waitForSelector('.start')
  await page.waitForFunction(() => window.__waterfall, null, { timeout: 20000 })
  await page.click('.start')
  await page.waitForFunction(() => document.body.classList.contains('is-live'), null, { timeout: 20000 })
  await page.waitForTimeout(700)
}

const stats = (page) => page.evaluate(() => window.__waterfall.stats())

async function peakRms(page, ms) {
  return page.evaluate(async (ms) => {
    const t0 = performance.now()
    let peak = 0
    while (performance.now() - t0 < ms) {
      peak = Math.max(peak, window.__waterfall.stats().rms || 0)
      await new Promise((r) => requestAnimationFrame(r))
    }
    return peak
  }, ms)
}

async function runEngine(kind) {
  const browser =
    kind === 'chromium'
      ? await chromium.launch({
          channel: 'chrome',
          args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
        })
      : await wk.launch()
  const ctx = await browser.newContext(IPHONE)
  const page = await ctx.newPage()
  const r = { engine: kind }
  attachLogs(page, r)
  try {
    await startLive(page)
    const cdp = kind === 'chromium' ? await cdpOf(page) : null
    r.s0 = await stats(page)
    r.hudTitle = (await page.locator('[data-hud-title]').textContent())?.trim()

    const hitPt = { x: 195, y: 420 }
    r.layerCanvas = await page.evaluate(([x, y]) => window.__waterfall.layers(x, y)[0], [hitPt.x, hitPt.y])
    const undoPt = await center(page, '.wfe-undo')
    r.layerUndo = await page.evaluate(([x, y]) => window.__waterfall.layers(x, y).slice(0, 3), [undoPt.x, undoPt.y])
    r.bar = await page.evaluate(() => {
      const b = document.querySelector('.wfe-bar')
      const cs = getComputedStyle(b)
      const hud = getComputedStyle(document.querySelector('.wf-hud'))
      return { border: `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`, z: hud.zIndex, bars: document.querySelectorAll('.wfe-bar').length }
    })

    r.drawVia = await drawPath(page, cdp, line(...FLAT), 1)
    await page.waitForTimeout(120)
    await drawPath(page, cdp, BOWL, 2)
    await page.waitForTimeout(120)
    await drawPath(page, cdp, line(...SLOPE), 3)
    r.afterDraw = await stats(page)
    r.strokes3 = await page.evaluate(() => window.__waterfall.strokes())
    await page.waitForTimeout(7000)
    r.flow = await page.evaluate(() => {
      const f = window.__waterfall
      return {
        left: f.countIn(0, 170, 150, 420),
        right: f.countIn(240, 170, 390, 420),
        bowl: f.countIn(284, 280, 396, 348),
        slope: f.countIn(0, 270, 160, 400),
      }
    })
    r.afterFlow = await stats(page)
    r.rafFps = await page.evaluate(async () => {
      let n = 0
      const t0 = performance.now()
      while (performance.now() - t0 < 2000) {
        await new Promise((res) => requestAnimationFrame(res))
        n++
      }
      return (n * 1000) / (performance.now() - t0)
    })
    r.pixels = await page.evaluate(samplePixels)
    const shot = await page.screenshot({ path: `/tmp/wfe-${kind}-flow.png` })
    r.pixels.screen = await screenWater(shot)
    r.rmsOn = await peakRms(page, 1500)

    const boats0 = r.afterFlow.boats.map((b) => ({ y: b.y, a: b.a, hits: b.hits }))
    r.scrollVia = await twoFingerScroll(page, cdp, 520, 5)
    await page.waitForTimeout(1600)
    r.afterScroll = await stats(page)
    if (r.afterScroll.camY < r.afterScroll.maxCam - 1) {
      for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowDown')
      await page.waitForTimeout(1200)
      r.afterKeys = await stats(page)
    }
    await page.waitForTimeout(2500)
    r.atBottom = await stats(page)
    await page.screenshot({ path: `/tmp/wfe-${kind}-basin.png` })
    r.boatMotion = r.atBottom.boats.map((b, i) => ({
      dy: +(b.y - boats0[i].y).toFixed(2),
      da: +(b.a - boats0[i].a).toFixed(3),
      hits: b.hits,
    }))
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowUp')
    await page.waitForTimeout(900)
    r.keyUp = await stats(page)

    r.pressure = {}
    for (const rate of ['slow', 'fast', 'medium']) {
      const pt = await center(page, `.wfe-labels span[data-rate="${rate}"]`)
      r.pressure[`${rate}Via`] = await tap(page, cdp, pt.x, pt.y, 30)
      await page.waitForTimeout(200)
      r.pressure[rate] = (await stats(page)).pressure
    }

    const before = await page.evaluate(() => window.__waterfall.strokes())
    r.undoVia = await tap(page, cdp, undoPt.x, undoPt.y, 31)
    await page.waitForTimeout(400)
    const after = await page.evaluate(() => window.__waterfall.strokes())
    r.undo = {
      before: before.length,
      after: after.length,
      keptSame: JSON.stringify(after) === JSON.stringify(before.slice(0, -1)),
    }

    const resetPt = await center(page, '.wfe-reset')
    r.resetVia = await tap(page, cdp, resetPt.x, resetPt.y, 32)
    await page.waitForTimeout(60)
    r.afterReset = await stats(page)
    await page.waitForTimeout(900)
    r.afterResetLater = await stats(page)

    const promptPt = await center(page, '.prompt-open')
    await tap(page, cdp, promptPt.x, promptPt.y, 33)
    await page.waitForTimeout(300)
    r.promptOpen = await page.evaluate(() => !document.querySelector('.prompt-window').hidden)
    r.promptText = await page.locator('[data-prompt]').innerText()
    r.promptMeta = await page.locator('[data-prompt-meta]').innerText()
    r.promptCredit = await page.locator('[data-prompt-credit]').innerText()
    r.editChecked = await page.locator('.prompt-window [data-play-switch]').first().getAttribute('aria-checked')

    const sw = await page.locator('[data-sound-switch]').first().boundingBox()
    await tap(page, cdp, sw.x + sw.width * 0.82, sw.y + sw.height / 2, 34)
    await page.waitForTimeout(500)
    r.rmsOff = await peakRms(page, 400)

    const orig = await center(page, '.prompt-window [data-play-switch] [data-side="original"]')
    await tap(page, cdp, orig.x, orig.y, 35)
    await page.waitForTimeout(1200)
    r.origMeta = await page.locator('[data-prompt-meta]').innerText()
    r.origText = await page.locator('[data-prompt]').innerText()
    r.origCredit = await page.locator('[data-prompt-credit]').innerText()
    r.origVersion = await page.evaluate(() => (window.__waterfall ? window.__waterfall.stats?.().version || 'original' : 'none'))
    r.origDom = await page.evaluate(() => ({ editBar: document.querySelectorAll('.wfe-bar').length, wrap: document.querySelectorAll('.wf-wrap').length }))
    const ed = await center(page, '.prompt-window [data-play-switch] [data-side="edit"]')
    await tap(page, cdp, ed.x, ed.y, 36)
    await page.waitForTimeout(1200)
    r.backVersion = await page.evaluate(() => window.__waterfall?.stats?.().version || 'none')
    r.backMeta = await page.locator('[data-prompt-meta]').innerText()
    r.errorsAtEnd = r.pageErrors.length + r.consoleErrors.length

    const s = r
    check(s.s0.version === 'edit', `${kind} edit mounted by default`, s.s0.version)
    check(s.s0.backend !== 'canvas' || kind === 'webkit', `${kind} webgl backend`, s.s0.backend)
    check((s.pixels.screen?.water || 0) > 2000, `${kind} water painted`, s.pixels)
    check((s.pixels.bg?.lit || 0) > 1000, `${kind} background painted`, s.pixels)
    if (kind === 'chromium') check(s.rafFps > 16, `${kind} fps`, { raf: s.rafFps, engine: s.afterFlow.fps })
    check(s.layerCanvas?.className?.includes('wf-hit'), `${kind} hit layer over canvas`, s.layerCanvas)
    check(s.layerUndo[0]?.className?.includes('wfe-undo'), `${kind} undo on top`, s.layerUndo)
    check(s.bar.border === '1px solid rgba(183, 236, 255, 0.22)', `${kind} bar hairline`, s.bar)
    check(s.bar.z === '30' && s.bar.bars === 1, `${kind} single bar z30`, s.bar)
    check(s.afterDraw.strokes === 3, `${kind} three strokes`, s.afterDraw.strokes)
    check(s.afterFlow.tunnels === 0, `${kind} zero tunnelling`, s.afterFlow.tunnels)
    check(s.flow.left > 10 && s.flow.right > 10, `${kind} flat line splits`, s.flow)
    check(s.flow.bowl > 20, `${kind} bowl collects`, s.flow)
    check(s.flow.slope > 10, `${kind} slope carries water`, s.flow)
    check(s.afterFlow.merges > 0 || s.atBottom.merges > 0, `${kind} water reaches pool`, s.atBottom.merges)
    check(s.boatMotion.some((b) => Math.abs(b.dy) > 0.3 || Math.abs(b.da) > 0.005), `${kind} boats move`, s.boatMotion)
    check(s.atBottom.camY >= s.atBottom.maxCam - 1, `${kind} scrolled to bottom`, { camY: s.atBottom.camY, max: s.atBottom.maxCam })
    check(s.atBottom.basinScreenY <= s.atBottom.hudTop + 0.5, `${kind} basin above bar`, {
      basin: s.atBottom.basinScreenY,
      hudTop: s.atBottom.hudTop,
    })
    check(s.atBottom.boats.every((b) => b.screenY < s.atBottom.hudTop), `${kind} boats visible`, s.atBottom.boats)
    check(s.keyUp.camY < s.atBottom.camY - 100, `${kind} arrow up scrolls`, { from: s.atBottom.camY, to: s.keyUp.camY })
    check(s.pressure.slow === 'slow' && s.pressure.fast === 'fast' && s.pressure.medium === 'medium', `${kind} pressure taps`, s.pressure)
    check(s.undo.after === s.undo.before - 1 && s.undo.keptSame, `${kind} undo removes last line only`, s.undo)
    check(s.afterReset.strokes === 0 && s.afterReset.camY === 0, `${kind} reset clears lines and top`, s.afterReset)
    check(s.afterReset.particles < 30 && s.afterReset.merges === 0, `${kind} reset clears water`, s.afterReset)
    check(s.afterReset.boats.every((b, i) => Math.abs(b.a) < 0.05), `${kind} reset settles boats`, s.afterReset.boats)
    check(s.promptOpen, `${kind} prompt opens`)
    check(s.promptText === WF.edit.text && s.promptText === WF.prompt, `${kind} verbatim prompt`, s.promptText.slice(0, 60))
    check(/Idea 11/.test(s.promptMeta), `${kind} meta idea`, s.promptMeta)
    check(/Edited by\s+Radley/.test(s.promptMeta), `${kind} edited by`, s.promptMeta)
    check(/Edited on\s+2026-12-19/.test(s.promptMeta), `${kind} edited on`, s.promptMeta)
    check(/Model\s+Claude Opus 5\.5/.test(s.promptMeta), `${kind} edit model`, s.promptMeta)
    check(/plinkfx/i.test(s.promptCredit), `${kind} credits plinkfx`, s.promptCredit)
    check(s.editChecked === 'true', `${kind} toggle defaults to edit`, s.editChecked)
    check(s.origVersion === 'original' && s.origDom.editBar === 0, `${kind} original mounts`, { v: s.origVersion, dom: s.origDom })
    check(/Author\s+Radley/.test(s.origMeta) && /Date\s+2026-11-24/.test(s.origMeta) && /Model\s+Grok 4\.6/.test(s.origMeta), `${kind} original meta`, s.origMeta)
    check(s.origText === WF.prompt, `${kind} original prompt`, s.origText.slice(0, 60))
    check(s.backVersion === 'edit' && /Claude Opus 5\.5/.test(s.backMeta), `${kind} back to edit`, { v: s.backVersion, meta: s.backMeta })
    check(/^waterfall$/i.test(s.hudTitle || ''), `${kind} hud title`, s.hudTitle)
    if (kind === 'chromium') check(s.rmsOn > 0.004 && s.rmsOn < 0.2, `${kind} soft measured rms`, s.rmsOn)
    check(s.rmsOff === 0, `${kind} muted rms`, s.rmsOff)
    check(s.pageErrors.length === 0, `${kind} page errors`, s.pageErrors)
    check(s.consoleErrors.length === 0, `${kind} console errors`, s.consoleErrors)
  } catch (err) {
    r.error = String(err)
    fails.push(`${kind} ${err.message}`)
  }
  if (kind === 'webkit') {
    const ref = await ctx.newPage()
    try {
      await ref.goto(`${BASE}/specimens/isometric.html`, { waitUntil: 'domcontentloaded', timeout: 120000 })
      await ref.click('.start')
      await ref.waitForTimeout(2500)
      r.isometricFps = await ref.evaluate(async () => {
        let n = 0
        const t0 = performance.now()
        while (performance.now() - t0 < 2000) {
          await new Promise((res) => requestAnimationFrame(res))
          n++
        }
        return (n * 1000) / (performance.now() - t0)
      })
    } catch (err) {
      r.isometricFps = String(err)
    }
  }
  await browser.close().catch(() => {})
  return r
}

function summary(r) {
  return {
    error: r.error,
    backend: r.s0?.backend,
    fps: r.rafFps && +r.rafFps.toFixed(1),
    isometricFpsSameHarness: typeof r.isometricFps === 'number' ? +r.isometricFps.toFixed(1) : r.isometricFps,
    simMs: r.afterFlow?.simMs && +r.afterFlow.simMs.toFixed(2),
    pixels: r.pixels,
    drawVia: r.drawVia,
    flow: r.flow,
    particles: r.afterFlow?.particles,
    tunnels: r.afterFlow?.tunnels,
    merges: r.atBottom?.merges,
    boats: r.boatMotion,
    scrollVia: r.scrollVia,
    scroll: r.afterScroll && { camY: r.afterScroll.camY, maxCam: r.afterScroll.maxCam },
    keysUsed: !!r.afterKeys,
    basin: r.atBottom && { basinScreenY: r.atBottom.basinScreenY, hudTop: r.atBottom.hudTop },
    keyUpCamY: r.keyUp?.camY,
    pressure: r.pressure,
    undoVia: r.undoVia,
    undo: r.undo,
    reset: r.afterReset && { via: r.resetVia, strokes: r.afterReset.strokes, particles: r.afterReset.particles, camY: r.afterReset.camY },
    bar: r.bar,
    layers: { canvas: r.layerCanvas, undo: r.layerUndo?.[0] },
    meta: r.promptMeta,
    credit: r.promptCredit,
    origMeta: r.origMeta,
    origVersion: r.origVersion,
    backVersion: r.backVersion,
    audio: r.atBottom?.audio,
    rms: { on: r.rmsOn, off: r.rmsOff },
    pageErrors: r.pageErrors,
    consoleErrors: r.consoleErrors,
  }
}

const c = await runEngine('chromium')
const w = await runEngine('webkit')
console.log(JSON.stringify({ ok: fails.length === 0, fails, base: BASE, chromium: summary(c), webkit: summary(w) }, null, 2))
if (fails.length) process.exit(1)
