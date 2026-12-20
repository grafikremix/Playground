import { createRequire } from 'node:module'
import { specimens } from '../src/experiments.js'

const require = createRequire(import.meta.url)
const { chromium, webkit: wk } = require('../node_modules/playwright-core')

const BASE = process.env.ISO_BASE || process.env.WF_BASE || 'http://127.0.0.1:5173'
const IPHONE = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 3,
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
}

const ISO = specimens.find((s) => s.slug === 'isometric')
const EXPECTED_PROMPT = ISO.prompt

async function cdpOf(page) {
  try {
    return await page.context().newCDPSession(page)
  } catch {
    return null
  }
}

async function dispatchTouch(cdp, type, points) {
  await cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map((p) => ({
      id: p.id ?? 0,
      x: p.x,
      y: p.y,
      radiusX: 8,
      radiusY: 8,
      force: 1,
    })),
  })
}

async function cdpDrag(page, x, y, dx, dy = 0, steps = 16) {
  const cdp = await cdpOf(page)
  if (!cdp) return 'none'
  await dispatchTouch(cdp, 'touchStart', [{ id: 0, x, y }])
  for (let i = 1; i <= steps; i++) {
    await dispatchTouch(cdp, 'touchMove', [{ id: 0, x: x + (dx * i) / steps, y: y + (dy * i) / steps }])
  }
  await dispatchTouch(cdp, 'touchEnd', [])
  return 'cdp'
}

async function cdpPinch(page, cx, cy, fromDist, toDist, steps = 14) {
  const cdp = await cdpOf(page)
  if (!cdp) return 'none'
  await dispatchTouch(cdp, 'touchStart', [
    { id: 0, x: cx - fromDist / 2, y: cy },
    { id: 1, x: cx + fromDist / 2, y: cy },
  ])
  for (let i = 1; i <= steps; i++) {
    const d = fromDist + ((toDist - fromDist) * i) / steps
    await dispatchTouch(cdp, 'touchMove', [
      { id: 0, x: cx - d / 2, y: cy },
      { id: 1, x: cx + d / 2, y: cy },
    ])
  }
  await dispatchTouch(cdp, 'touchEnd', [])
  return 'cdp'
}

async function cdpHoldDrag(page, x, y, dx, dy, holdMs = 320) {
  const cdp = await cdpOf(page)
  if (!cdp) return 'none'
  await dispatchTouch(cdp, 'touchStart', [{ id: 7, x, y }])
  await page.waitForTimeout(holdMs)
  const held = await page.evaluate(() => window.__isometric.stats().held)
  const steps = 12
  for (let i = 1; i <= steps; i++) {
    await dispatchTouch(cdp, 'touchMove', [{ id: 7, x: x + (dx * i) / steps, y: y + (dy * i) / steps }])
  }
  await page.waitForTimeout(80)
  await dispatchTouch(cdp, 'touchEnd', [])
  return held
}

async function tapPoint(page, x, y, id = 8) {
  const cdp = await cdpOf(page)
  if (cdp) {
    await dispatchTouch(cdp, 'touchStart', [{ id, x, y }])
    await dispatchTouch(cdp, 'touchEnd', [])
    return 'cdp'
  }
  await page.touchscreen.tap(x, y)
  return 'touchscreen'
}

function attachLogs(page, report) {
  report.pageErrors = []
  report.consoleErrors = []
  page.on('pageerror', (e) => {
    const t = String(e)
    if (/Failed to start the audio device/i.test(t)) return
    report.pageErrors.push(t)
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') report.consoleErrors.push(msg.text())
  })
  page.on('crash', () => {
    report.crashed = true
  })
}

function sampleIsoPixels() {
  const src = document.querySelector('.iso-gl') || document.querySelector('.iso-wrap canvas')
  if (!src) return { lit: 0, w: 0, h: 0, reason: 'no-canvas' }
  const w = Math.max(1, src.width || 0)
  const h = Math.max(1, src.height || 0)
  const copy = document.createElement('canvas')
  copy.width = w
  copy.height = h
  const ctx = copy.getContext('2d', { willReadFrequently: true })
  try {
    ctx.drawImage(src, 0, 0)
  } catch (err) {
    return { lit: 0, w, h, reason: String(err) }
  }
  const data = ctx.getImageData(0, 0, w, h).data
  let lit = 0
  let r = 0
  let g = 0
  let b = 0
  let n = 0
  let bottom = 0
  const yStart = Math.floor(h * 0.62)
  for (let i = 0; i < data.length; i += 16) {
    const px = (i / 4) % w
    const py = ((i / 4) / w) | 0
    const a = data[i + 3]
    const rr = data[i]
    const gg = data[i + 1]
    const bb = data[i + 2]
    if (a > 8 && rr + gg + bb > 24) {
      lit += 1
      r += rr
      g += gg
      b += bb
      n += 1
      if (py > yStart) bottom += 1
    }
  }
  return {
    lit,
    bottom,
    w,
    h,
    avg: n ? [Math.round(r / n), Math.round(g / n), Math.round(b / n)] : [0, 0, 0],
  }
}

async function startLive(page) {
  await page.goto(`${BASE}/specimens/isometric.html`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.waitForSelector('.start')
  await page.waitForFunction(() => window.__isometric, null, { timeout: 20000 })
  await page.click('.start')
  await page.waitForFunction(() => document.body.classList.contains('is-live') && window.__isometric, null, {
    timeout: 20000,
  })
  await page.waitForTimeout(800)
}

async function buttonPoint(page, selector) {
  const box = await page.locator(selector).boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

const fails = []
function check(cond, msg, extra) {
  if (!cond) fails.push(extra !== undefined ? `${msg} ${JSON.stringify(extra)}` : msg)
}

function dist3(a, b) {
  return Math.hypot((a?.[0] || 0) - (b?.[0] || 0), (a?.[1] || 0) - (b?.[1] || 0), (a?.[2] || 0) - (b?.[2] || 0))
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
  const report = { engine: kind }
  attachLogs(page, report)
  try {
    await startLive(page)
    report.stats0 = await page.evaluate(() => window.__isometric.stats())
    report.pixels0 = await page.evaluate(sampleIsoPixels)
    report.hudTitle = await page.locator('[data-hud-title]').textContent()
    await page.waitForTimeout(900)
    report.statsFps = await page.evaluate(() => window.__isometric.stats())
    report.seedA = report.stats0.seed

    await startLive(page)
    report.statsReload = await page.evaluate(() => window.__isometric.stats())
    report.seedB = report.statsReload.seed

    const hit = await page.locator('.iso-hit').boundingBox()
    const x = hit.x + hit.width * 0.72
    const y = hit.y + 70
    report.layersDraw = await page.evaluate(([px, py]) => window.__isometric.layers(px, py), [x, y])
    const cdp = await cdpOf(page)
    report.hasCdp = !!cdp

    const pan0 = { x: report.statsReload.panX, z: report.statsReload.panZ }
    if (cdp) report.panVia = await cdpDrag(page, x, y, 140, 20, 8)
    else {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x, y + 110, { steps: 14 })
      await page.mouse.up()
      report.panVia = 'mouse'
    }
    await page.waitForTimeout(160)
    report.afterPan = await page.evaluate(() => window.__isometric.stats())

    const zoom0 = report.afterPan.zoom
    if (cdp) report.pinchInVia = await cdpPinch(page, x, y, 70, 220)
    else {
      for (let i = 0; i < 10; i++) await page.keyboard.press('+')
      report.pinchInVia = 'keyboard'
    }
    await page.waitForTimeout(200)
    report.afterPinchIn = await page.evaluate(() => window.__isometric.stats())

    if (cdp) report.pinchOutVia = await cdpPinch(page, x, y, 210, 80)
    else {
      for (let i = 0; i < 12; i++) await page.keyboard.press('-')
      report.pinchOutVia = 'keyboard'
    }
    await page.waitForTimeout(160)
    report.afterPinchOut = await page.evaluate(() => window.__isometric.stats())

    const ctaPt = await buttonPoint(page, '.iso-cta')
    report.ctaLayer = await page.evaluate(([px, py]) => window.__isometric.layers(px, py), [ctaPt.x, ctaPt.y])
    report.ctaVia = await tapPoint(page, ctaPt.x, ctaPt.y, 11)
    await page.waitForTimeout(180)
    report.trayOpen = await page.evaluate(() => window.__isometric.stats().trayOpen)

    const cityBtn = await buttonPoint(page, '.iso-world[data-world="city"]')
    report.cityVia = await tapPoint(page, cityBtn.x, cityBtn.y, 12)
    await page.waitForTimeout(320)
    report.city = await page.evaluate(() => window.__isometric.stats())
    report.cityPixels = await page.evaluate(sampleIsoPixels)

    await tapPoint(page, (await buttonPoint(page, '.iso-cta')).x, (await buttonPoint(page, '.iso-cta')).y, 13)
    await page.waitForTimeout(120)
    const spaceBtn = await buttonPoint(page, '.iso-world[data-world="space"]')
    report.spaceVia = await tapPoint(page, spaceBtn.x, spaceBtn.y, 14)
    await page.waitForTimeout(320)
    report.space = await page.evaluate(() => window.__isometric.stats())
    report.spacePixels = await page.evaluate(sampleIsoPixels)

    await tapPoint(page, (await buttonPoint(page, '.iso-cta')).x, (await buttonPoint(page, '.iso-cta')).y, 15)
    await page.waitForTimeout(120)
    const forestBtn = await buttonPoint(page, '.iso-world[data-world="forest"]')
    report.forestVia = await tapPoint(page, forestBtn.x, forestBtn.y, 16)
    await page.waitForTimeout(320)
    report.forest = await page.evaluate(() => window.__isometric.stats())
    report.forestPixels = await page.evaluate(sampleIsoPixels)

    if (cdp) await cdpPinch(page, x, y, 80, 200)
    else for (let i = 0; i < 8; i++) await page.keyboard.press('+')
    await page.waitForTimeout(200)

    const beforeHold = await page.evaluate(() => window.__isometric.stats())
    const target = await page.evaluate(() => {
      const canvas = document.querySelector('.iso-gl')
      const r = canvas.getBoundingClientRect()
      const s = window.__isometric.stats()
      const c =
        (s.creatures || []).find(
          (n) => n.sx > 50 && n.sx < s.viewW - 50 && n.sy > 60 && n.sy < s.viewH - 90 && n.kind !== 'fish',
        ) || s.creatures?.[0]
      if (!c) return null
      return {
        kind: c.kind,
        x: r.left + c.sx * (r.width / Math.max(1, s.viewW)),
        y: r.top + c.sy * (r.height / Math.max(1, s.viewH)),
      }
    })
    report.holdTarget = target
    if (target) {
      const hx = target.x
      const hy = target.y
      if (cdp) {
        report.heldMid = await cdpHoldDrag(page, hx, hy, 70, 40)
        report.holdVia = 'cdp'
      } else {
        await page.mouse.move(hx, hy)
        await page.mouse.down()
        await page.waitForTimeout(300)
        report.heldMid = await page.evaluate(() => window.__isometric.stats().held)
        await page.mouse.move(hx + 70, hy + 40, { steps: 10 })
        await page.mouse.up()
        report.holdVia = 'mouse'
      }
      await page.waitForTimeout(220)
    }
    report.afterHold = await page.evaluate(() => window.__isometric.stats())

    report.rmsOn = await page.evaluate(async () => {
      const t0 = performance.now()
      let peak = 0
      while (performance.now() - t0 < 900) {
        const r = window.__isometric.stats().rms || 0
        if (r > peak) peak = r
        await new Promise((res) => requestAnimationFrame(res))
      }
      return peak
    })

    const promptBtn = await page.locator('.prompt-open').boundingBox()
    report.promptVia = await tapPoint(page, promptBtn.x + promptBtn.width / 2, promptBtn.y + promptBtn.height / 2, 20)
    await page.waitForTimeout(220)
    report.promptOpen = await page.evaluate(() => !document.querySelector('.prompt-window').hidden)
    report.promptText = await page.locator('[data-prompt]').innerText()
    report.promptMeta = await page.locator('[data-prompt-meta]').innerText()
    report.promptCredit = await page.locator('[data-prompt-credit]').innerText()
    report.hasEditToggle = await page.locator('[data-play-switch]').count()

    const soundSw = await page.locator('[data-sound-switch]').boundingBox()
    report.muteVia = await tapPoint(page, soundSw.x + soundSw.width * 0.82, soundSw.y + soundSw.height / 2, 21)
    await page.waitForTimeout(400)
    report.rmsOff = await page.evaluate(() => window.__isometric.stats().rms)

    const back = await page.locator('a.back').boundingBox()
    report.backVia = await tapPoint(page, back.x + back.width / 2, back.y + back.height / 2, 22)
    await page.waitForTimeout(500)
    report.firstIdea = await page.locator('.tile .num').first().textContent()
    report.firstTitle = await page.locator('.tile h2').first().textContent()
    report.homeScore = await page.locator('.tile').first().innerText()

    check(report.stats0.world === 'forest', `${kind} starts forest`, report.stats0)
    check(report.pixels0.lit > 40, `${kind} paints non-blank frame`, report.pixels0)
    check(report.pixels0.bottom > 8, `${kind} thick slab pixels`, report.pixels0)
    check((report.statsFps.fps || 0) > 16, `${kind} fps`, report.statsFps)
    check((report.pageErrors?.length || 0) === 0, `${kind} page errors`, report.pageErrors)
    check((report.consoleErrors?.length || 0) === 0, `${kind} console errors`, report.consoleErrors)
    check(report.seedA !== report.seedB, `${kind} new seed each load`, { a: report.seedA, b: report.seedB })
    check(Math.hypot(report.afterPan.panX - pan0.x, report.afterPan.panZ - pan0.z) > 0.08, `${kind} pan`, {
      before: pan0,
      after: { x: report.afterPan.panX, z: report.afterPan.panZ },
      via: report.panVia,
    })
    check(report.afterPinchIn.zoom > zoom0 + 0.2, `${kind} pinch in`, {
      before: zoom0,
      after: report.afterPinchIn.zoom,
      via: report.pinchInVia,
    })
    check(report.afterPinchIn.detailNear === true, `${kind} lod near`, report.afterPinchIn)
    check(report.afterPinchOut.zoom < report.afterPinchIn.zoom - 0.15, `${kind} pinch out`, {
      in: report.afterPinchIn.zoom,
      out: report.afterPinchOut.zoom,
    })
    check(report.ctaLayer[0]?.tag === 'BUTTON', `${kind} cta on top`, report.ctaLayer[0])
    check(report.trayOpen === true, `${kind} tray opens`, report.trayOpen)
    check(report.city.world === 'city', `${kind} city world`, report.city)
    check(report.space.world === 'space', `${kind} space world`, report.space)
    check(report.forest.world === 'forest', `${kind} forest world`, report.forest)
    check(dist3(report.cityPixels.avg, report.forestPixels.avg) > 3, `${kind} city vs forest`, {
      city: report.cityPixels.avg,
      forest: report.forestPixels.avg,
    })
    check(dist3(report.spacePixels.avg, report.forestPixels.avg) > 3, `${kind} space vs forest`, {
      space: report.spacePixels.avg,
      forest: report.forestPixels.avg,
    })
    check((report.afterHold?.reactions || 0) > (beforeHold.reactions || 0), `${kind} drop reaction`, {
      before: beforeHold.reactions,
      after: report.afterHold?.reactions,
      held: report.afterHold?.held,
      via: report.holdVia,
    })
    check(report.rmsOn > 0.004, `${kind} ambient rms`, report.rmsOn)
    check(report.rmsOff < 0.004, `${kind} muted rms`, report.rmsOff)
    check(report.promptOpen === true, `${kind} prompt opens`)
    check(report.promptText === EXPECTED_PROMPT, `${kind} verbatim prompt`, report.promptText?.slice(0, 90))
    check(/Idea 12/.test(report.promptMeta), `${kind} meta idea`, report.promptMeta)
    check(/Author\s+Radley/.test(report.promptMeta), `${kind} meta author`, report.promptMeta)
    check(/2026-12-19/.test(report.promptMeta), `${kind} meta date`, report.promptMeta)
    check(!/Edited/.test(report.promptMeta), `${kind} no edit`, report.promptMeta)
    check(report.hasEditToggle === 0, `${kind} no edit toggle`)
    check(/plinkfx/i.test(report.promptCredit || ''), `${kind} credit plinkfx`, report.promptCredit)
    check(/Tone\.js/i.test(report.promptCredit || ''), `${kind} credit tone`, report.promptCredit)
    check(/Open lo-fi|Open Lo-fi|lo-fi/i.test(report.promptCredit || ''), `${kind} credit lofi`, report.promptCredit)
    check(/ZzFXM/i.test(report.promptCredit || ''), `${kind} credit zzfxm`, report.promptCredit)
    check(/Idea 12/.test(report.firstIdea || ''), `${kind} homepage first Idea 12`, report.firstIdea)
    check((report.firstTitle || '').toLowerCase() === 'isometric', `${kind} homepage first title`, report.firstTitle)
    check(!/\b(score|hits|best)\b/i.test(report.homeScore || ''), `${kind} no score on tile`, report.homeScore)
    check(!/Idea 12/i.test(report.hudTitle || ''), `${kind} hud title not Idea 12`, report.hudTitle)
  } catch (err) {
    report.error = String(err)
    fails.push(`${kind} ${err.message}`)
  }
  try {
    await browser.close()
  } catch {
    /* */
  }
  return report
}

const chromiumReport = await runEngine('chromium')
const webkitReport = await runEngine('webkit')
const ok = fails.length === 0
console.log(
  JSON.stringify(
    {
      ok,
      fails,
      base: BASE,
      chromium: {
        backend: chromiumReport.stats0?.backend,
        fps: chromiumReport.statsFps?.fps,
        pixels: chromiumReport.pixels0,
        seeds: [chromiumReport.seedA, chromiumReport.seedB],
        pan: { before: chromiumReport.statsReload, after: chromiumReport.afterPan, via: chromiumReport.panVia },
        zoom: {
          before: chromiumReport.statsReload?.zoom,
          in: chromiumReport.afterPinchIn?.zoom,
          out: chromiumReport.afterPinchOut?.zoom,
          detailNear: chromiumReport.afterPinchIn?.detailNear,
          viaIn: chromiumReport.pinchInVia,
        },
        worlds: { city: chromiumReport.city?.world, space: chromiumReport.space?.world, forest: chromiumReport.forest?.world },
        archetypes: {
          start: chromiumReport.stats0?.archetype,
          city: chromiumReport.city?.archetype,
          space: chromiumReport.space?.archetype,
          forest: chromiumReport.forest?.archetype,
        },
        reactions: chromiumReport.afterHold?.reactions,
        hold: chromiumReport.holdTarget?.kind,
        rms: { on: chromiumReport.rmsOn, off: chromiumReport.rmsOff },
        promptOpen: chromiumReport.promptOpen,
        firstIdea: chromiumReport.firstIdea,
        hudTitle: chromiumReport.hudTitle,
        pageErrors: chromiumReport.pageErrors,
        consoleErrors: chromiumReport.consoleErrors,
        error: chromiumReport.error,
      },
      webkit: {
        backend: webkitReport.stats0?.backend,
        fps: webkitReport.statsFps?.fps,
        pixels: webkitReport.pixels0,
        seeds: [webkitReport.seedA, webkitReport.seedB],
        pan: { after: webkitReport.afterPan, via: webkitReport.panVia },
        zoom: {
          in: webkitReport.afterPinchIn?.zoom,
          out: webkitReport.afterPinchOut?.zoom,
          detailNear: webkitReport.afterPinchIn?.detailNear,
          viaIn: webkitReport.pinchInVia,
        },
        worlds: { city: webkitReport.city?.world, space: webkitReport.space?.world, forest: webkitReport.forest?.world },
        reactions: webkitReport.afterHold?.reactions,
        hold: webkitReport.holdTarget?.kind,
        rms: { on: webkitReport.rmsOn, off: webkitReport.rmsOff },
        promptOpen: webkitReport.promptOpen,
        firstIdea: webkitReport.firstIdea,
        pageErrors: webkitReport.pageErrors,
        consoleErrors: webkitReport.consoleErrors,
        error: webkitReport.error,
        hasCdp: webkitReport.hasCdp,
      },
    },
    null,
    2,
  ),
)
if (!ok) process.exit(1)
