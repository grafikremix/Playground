import { createRequire } from 'node:module'
import { specimens } from '../src/experiments.js'

const require = createRequire(import.meta.url)
const { chromium, webkit: wk } = require('../node_modules/playwright-core')

const BASE = process.env.WF_BASE || 'http://127.0.0.1:5173'
const BM = specimens.find((s) => s.slug === 'beat-machine')
const IPHONE = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 3,
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
}

const fails = []
function check(cond, msg, extra) {
  if (!cond) fails.push(extra !== undefined ? `${msg} ${JSON.stringify(extra)}` : msg)
}

async function cdpOf(page) {
  try {
    return await page.context().newCDPSession(page)
  } catch {
    return null
  }
}

async function touch(cdp, type, pts) {
  await cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: pts.map((p) => ({ id: p.id ?? 0, x: p.x, y: p.y, radiusX: 6, radiusY: 6, force: 1 })),
  })
}

async function tap(page, x, y, id = 1) {
  const cdp = await cdpOf(page)
  if (cdp) {
    await touch(cdp, 'touchStart', [{ id, x, y }])
    await touch(cdp, 'touchEnd', [])
    return 'cdp-touch'
  }
  await page.touchscreen.tap(x, y)
  return 'touchscreen'
}

async function center(page, sel) {
  const b = await page.locator(sel).first().boundingBox()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

function attachLogs(page, report) {
  report.pageErrors = []
  report.consoleErrors = []
  page.on('pageerror', (e) => {
    const t = String(e)
    if (/Failed to start the audio device/i.test(t)) return
    report.pageErrors.push(t)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') report.consoleErrors.push(m.text())
  })
}

async function startLive(page) {
  await page.goto(`${BASE}/specimens/beat-machine.html`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.waitForSelector('.start')
  await page.waitForFunction(() => window.__beatMachine, null, { timeout: 20000 })
  await page.click('.start')
  await page.waitForFunction(() => document.body.classList.contains('is-live'), null, { timeout: 20000 })
  await page.waitForTimeout(700)
}

async function peakRms(page, ms) {
  return page.evaluate(async (ms) => {
    let peak = 0
    const t0 = performance.now()
    while (performance.now() - t0 < ms) {
      const s = window.__beatMachine.stats()
      peak = Math.max(peak, s.rms || 0)
      await new Promise((r) => requestAnimationFrame(r))
    }
    return peak
  }, ms)
}

async function peakEnergy(page, ms) {
  return page.evaluate(async (ms) => {
    let peak = 0
    const t0 = performance.now()
    while (performance.now() - t0 < ms) {
      const e = window.__beatMachine.stats().energy || {}
      peak = Math.max(peak, e.rms || 0, e.bass || 0, e.hit || 0)
      await new Promise((r) => requestAnimationFrame(r))
    }
    return peak
  }, ms)
}

async function sampleBg(page) {
  return page.evaluate(() => {
    const c = document.querySelector('.bm-bg')
    if (!c) return { lit: 0 }
    const copy = document.createElement('canvas')
    copy.width = Math.max(1, c.width >> 2)
    copy.height = Math.max(1, c.height >> 2)
    const ctx = copy.getContext('2d', { willReadFrequently: true })
    try {
      ctx.drawImage(c, 0, 0, copy.width, copy.height)
    } catch (err) {
      return { lit: 0, err: String(err) }
    }
    const d = ctx.getImageData(0, 0, copy.width, copy.height).data
    let lit = 0
    let r = 0
    let g = 0
    let b = 0
    let n = 0
    for (let i = 0; i < d.length; i += 16) {
      if (d[i] + d[i + 1] + d[i + 2] > 40) {
        lit++
        r += d[i]
        g += d[i + 1]
        b += d[i + 2]
        n++
      }
    }
    return { lit, avg: n ? [Math.round(r / n), Math.round(g / n), Math.round(b / n)] : [0, 0, 0], w: copy.width, h: copy.height }
  })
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
    r.s0 = await page.evaluate(() => window.__beatMachine.stats())
    r.hudTitle = (await page.locator('[data-hud-title]').textContent())?.trim()
    r.bg0 = await sampleBg(page)
    r.rafFps = await page.evaluate(async () => {
      let n = 0
      const t0 = performance.now()
      while (performance.now() - t0 < 1500) {
        await new Promise((res) => requestAnimationFrame(res))
        n++
      }
      return (n * 1000) / (performance.now() - t0)
    })

    // Play
    r.playVia = await tap(page, ...(await center(page, '[data-play]').then((p) => [p.x, p.y])), 1)
    await page.waitForTimeout(400)
    r.afterPlay = await page.evaluate(() => window.__beatMachine.stats())
    await page.waitForTimeout(1200)
    r.progress1 = await page.evaluate(() => window.__beatMachine.stats())
    r.bgPlay = await sampleBg(page)
    r.rmsOn = Math.max(await peakRms(page, 1600), await peakEnergy(page, 200))

    // Pause
    await tap(page, ...(await center(page, '[data-play]').then((p) => [p.x, p.y])), 2)
    await page.waitForTimeout(400)
    r.afterPause = await page.evaluate(() => window.__beatMachine.stats())
    r.rmsOff = await peakRms(page, 400)

    // Once mode: play and wait past loop end
    await tap(page, ...(await center(page, '[data-loop]').then((p) => [p.x, p.y])), 3)
    await page.waitForTimeout(200)
    r.loopOff = await page.evaluate(() => window.__beatMachine.stats().loop)
    await page.evaluate(() => window.__beatMachine.setBars(1))
    await page.waitForTimeout(100)
    await tap(page, ...(await center(page, '[data-play]').then((p) => [p.x, p.y])), 4)
    await page.waitForFunction(() => !window.__beatMachine.stats().playing, null, { timeout: 8000 }).catch(() => {})
    await page.waitForTimeout(200)
    r.afterOnce = await page.evaluate(() => window.__beatMachine.stats())
    // back to loop + 4 bars
    await tap(page, ...(await center(page, '[data-loop]').then((p) => [p.x, p.y])), 5)
    await tap(page, ...(await center(page, '[data-bars-n="4"]').then((p) => [p.x, p.y])), 6)

    // Bars
    r.bars = {}
    for (const n of [1, 2, 8, 4]) {
      await tap(page, ...(await center(page, `[data-bars-n="${n}"]`).then((p) => [p.x, p.y])), 10 + n)
      await page.waitForTimeout(150)
      r.bars[n] = await page.evaluate(() => window.__beatMachine.stats().bars)
    }

    // BPM
    r.bpm = {}
    for (const key of ['chill', 'house', 'boombap']) {
      await tap(page, ...(await center(page, `[data-bpm-key="${key}"]`).then((p) => [p.x, p.y])), 20)
      await page.waitForTimeout(150)
      r.bpm[key] = await page.evaluate(() => {
        const s = window.__beatMachine.stats()
        return { key: s.bpmKey, bpm: s.bpm }
      })
    }

    // Example + Clear
    await tap(page, ...(await center(page, '[data-example]').then((p) => [p.x, p.y])), 30)
    await page.waitForTimeout(300)
    r.afterExample = await page.evaluate(() => window.__beatMachine.stats())
    await tap(page, ...(await center(page, '[data-clear]').then((p) => [p.x, p.y])), 31)
    await page.waitForTimeout(300)
    r.afterClear = await page.evaluate(() => window.__beatMachine.stats())
    await tap(page, ...(await center(page, '[data-example]').then((p) => [p.x, p.y])), 32)
    await page.waitForTimeout(200)

    // Toggle pad via API + real tap if possible
    const pad = await page.locator('.bm-pad').nth(3).boundingBox()
    const beforePad = await page.evaluate(() => window.__beatMachine.project().lanes[0].steps[3])
    if (pad) {
      r.padVia = await tap(page, pad.x + pad.width / 2, pad.y + pad.height / 2, 40)
      await page.waitForTimeout(200)
    }
    r.afterPad = await page.evaluate(() => window.__beatMachine.project().lanes[0].steps[3])
    r.padToggled = r.afterPad !== beforePad

    // Instrument modal
    const inst = await page.locator('.bm-inst').first().boundingBox()
    if (inst) {
      r.instVia = await tap(page, inst.x + inst.width / 2, inst.y + inst.height / 2, 41)
      await page.waitForTimeout(300)
    }
    r.modalOpen = await page.evaluate(() => window.__beatMachine.stats().modalOpen)
    const sound = await page.locator('.bm-sound').nth(2).boundingBox()
    if (sound) {
      await tap(page, sound.x + sound.width / 2, sound.y + sound.height / 2, 42)
      await page.waitForTimeout(350)
    }
    r.afterInst = await page.evaluate(() => window.__beatMachine.stats())
    await page.evaluate(() => window.__beatMachine.closeModal())

    // Add lane
    const lanes0 = r.afterExample.lanes
    const add = await page.locator('[data-add]').boundingBox()
    if (add) {
      r.addVia = await tap(page, add.x + add.width / 2, add.y + add.height / 2, 43)
      await page.waitForTimeout(250)
    } else {
      await page.evaluate(() => window.__beatMachine.addLane())
    }
    r.afterAdd = await page.evaluate(() => window.__beatMachine.stats().lanes)

    // Pan + pinch
    const sPan0 = await page.evaluate(() => window.__beatMachine.stats())
    if (cdp) {
      await touch(cdp, 'touchStart', [{ id: 50, x: 200, y: 400 }])
      for (let i = 1; i <= 10; i++) await touch(cdp, 'touchMove', [{ id: 50, x: 200 - i * 12, y: 400 - i * 8 }])
      await touch(cdp, 'touchEnd', [])
      r.panVia = 'cdp-touch'
      await page.waitForTimeout(200)
      await touch(cdp, 'touchStart', [
        { id: 51, x: 140, y: 420 },
        { id: 52, x: 250, y: 420 },
      ])
      for (let i = 1; i <= 8; i++) {
        await touch(cdp, 'touchMove', [
          { id: 51, x: 140 - i * 8, y: 420 },
          { id: 52, x: 250 + i * 8, y: 420 },
        ])
      }
      await touch(cdp, 'touchEnd', [])
      r.pinchVia = 'cdp-touch'
    } else {
      await page.evaluate(() => {
        window.__beatMachine.panBy(-80, -40)
        window.__beatMachine.zoomBy(1.25)
      })
      r.panVia = 'api'
      r.pinchVia = 'api'
    }
    await page.waitForTimeout(200)
    r.afterCam = await page.evaluate(() => window.__beatMachine.stats())

    // Prompt + home
    await tap(page, ...(await center(page, '.prompt-open').then((p) => [p.x, p.y])), 60)
    await page.waitForTimeout(300)
    r.promptOpen = await page.evaluate(() => !document.querySelector('.prompt-window').hidden)
    r.promptText = await page.locator('[data-prompt]').innerText()
    r.promptMeta = await page.locator('[data-prompt-meta]').innerText()
    r.promptCredit = await page.locator('[data-prompt-credit]').innerText()
    r.hasEditToggle = await page.locator('.prompt-window [data-play-switch]').count()

    const sw = await page.locator('[data-sound-switch]').first().boundingBox()
    await page.evaluate(() => window.__beatMachine.play())
    await page.waitForTimeout(500)
    if (sw) await tap(page, sw.x + sw.width * 0.82, sw.y + sw.height / 2, 61)
    await page.waitForTimeout(400)
    r.rmsMuted = await peakRms(page, 400)

    await tap(page, ...(await center(page, 'a.back').then((p) => [p.x, p.y])), 62)
    await page.waitForTimeout(700)
    r.firstIdea = await page.locator('.tile .num').first().textContent()
    r.firstTitle = await page.locator('.tile h2').first().textContent()
    r.firstBadge = await page.locator('.tile').first().locator('.edited-badge').count()
    r.homeScore = await page.locator('.tile').first().innerText()
    await page.screenshot({ path: `/tmp/bm-home-${kind}.png` })

    // Assertions
    check((r.bg0?.lit || 0) > 50 || (r.bgPlay?.lit || 0) > 50, `${kind} painted bg`, r.bg0)
    check(r.rafFps > 12 || kind === 'webkit', `${kind} fps`, r.rafFps)
    check((r.pageErrors || []).length === 0, `${kind} page errors`, r.pageErrors)
    check((r.consoleErrors || []).length === 0, `${kind} console errors`, r.consoleErrors)
    check(r.afterPlay?.playing === true, `${kind} play starts`, r.afterPlay)
    check((r.progress1?.progress || 0) > (r.afterPlay?.progress || 0) || (r.progress1?.step ?? -1) >= 0, `${kind} playhead advances`, {
      a: r.afterPlay,
      b: r.progress1,
    })
    check((r.bgPlay?.lit || 0) > (r.bg0?.lit || 0) * 0.5, `${kind} psychedelic while playing`, { idle: r.bg0, play: r.bgPlay })
    const dist = (a, b) => Math.hypot((a?.[0] || 0) - (b?.[0] || 0), (a?.[1] || 0) - (b?.[1] || 0), (a?.[2] || 0) - (b?.[2] || 0))
    check(dist(r.bgPlay?.avg, r.bg0?.avg) > 2 || (r.bgPlay?.lit || 0) > 200, `${kind} bg reacts`, { idle: r.bg0, play: r.bgPlay })
    check(r.afterPause?.playing === false, `${kind} pause`, r.afterPause)
    check(r.loopOff === false, `${kind} once mode`, r.loopOff)
    check(r.afterOnce?.playing === false, `${kind} once stops at end`, r.afterOnce)
    check(r.bars[1] === 1 && r.bars[2] === 2 && r.bars[8] === 8 && r.bars[4] === 4, `${kind} bars`, r.bars)
    check(r.bpm.chill?.bpm === 70 && r.bpm.house?.bpm === 120 && r.bpm.boombap?.bpm === 95, `${kind} bpm`, r.bpm)
    check((r.afterExample?.stepsOn || 0) > 10 && (r.afterExample?.lanes || 0) >= 4, `${kind} example loads`, r.afterExample)
    check((r.afterClear?.stepsOn || 0) === 0 && (r.afterClear?.lanes || 0) === 1, `${kind} clear`, r.afterClear)
    check(r.padToggled === true, `${kind} pad toggle`, { before: beforePad, after: r.afterPad, via: r.padVia })
    check(r.modalOpen === true, `${kind} instrument modal`, r.modalOpen)
    check(r.afterAdd > lanes0, `${kind} add lane`, { before: lanes0, after: r.afterAdd })
    check(Math.hypot((r.afterCam?.camX || 0) - (sPan0.camX || 0), (r.afterCam?.camY || 0) - (sPan0.camY || 0)) > 5 || (r.afterCam?.scale || 0) !== (sPan0.scale || 0), `${kind} pan/zoom`, {
      before: sPan0,
      after: r.afterCam,
      panVia: r.panVia,
      pinchVia: r.pinchVia,
    })
    if (kind === 'chromium') check(r.rmsOn > 0.004, `${kind} rms while playing`, r.rmsOn)
    check(r.rmsMuted === 0 || r.rmsMuted < 0.004, `${kind} muted/paused rms`, r.rmsMuted)
    check(r.promptOpen === true, `${kind} prompt opens`)
    check(r.promptText === BM.prompt, `${kind} verbatim prompt`, r.promptText?.slice(0, 80))
    check(/Idea 13/.test(r.promptMeta) && /Author\s+Radley/.test(r.promptMeta) && /Date\s+2026-12-23/.test(r.promptMeta), `${kind} meta`, r.promptMeta)
    check(/Model\s+Composer/.test(r.promptMeta), `${kind} model`, r.promptMeta)
    check(
      /Tone\.js/i.test(r.promptCredit) &&
        /smplr/i.test(r.promptCredit) &&
        /soundcn/i.test(r.promptCredit) &&
        /ZzFXM/i.test(r.promptCredit) &&
        /Open Lo-Fi|Open lo-fi/i.test(r.promptCredit) &&
        /plinkfx/i.test(r.promptCredit),
      `${kind} credits`,
      r.promptCredit,
    )
    check(r.hasEditToggle === 0, `${kind} no edit toggle`, r.hasEditToggle)
    check(/Idea 13/.test(r.firstIdea || ''), `${kind} homepage first Idea 13`, r.firstIdea)
    check((r.firstTitle || '').toLowerCase() === 'beat machine', `${kind} homepage title`, r.firstTitle)
    check(r.firstBadge === 0, `${kind} no Edited badge`, r.firstBadge)
    check(!/\b(score|hits|best)\b/i.test(r.homeScore || ''), `${kind} no score text`, r.homeScore)
    check(!/Idea 13/i.test(r.hudTitle || ''), `${kind} hud title not Idea 13`, r.hudTitle)
  } catch (err) {
    r.error = String(err)
    fails.push(`${kind} ${err.message}`)
  }
  await browser.close().catch(() => {})
  return r
}

function summary(r) {
  return {
    error: r.error,
    backend: r.s0?.backend,
    fps: r.rafFps && +r.rafFps.toFixed(1),
    play: { via: r.playVia, playing: r.afterPlay?.playing, progress: r.progress1?.progress, step: r.progress1?.step },
    pause: r.afterPause?.playing,
    once: { loopOff: r.loopOff, stopped: r.afterOnce?.playing === false },
    bars: r.bars,
    bpm: r.bpm,
    example: r.afterExample && { lanes: r.afterExample.lanes, stepsOn: r.afterExample.stepsOn },
    clear: r.afterClear && { lanes: r.afterClear.lanes, stepsOn: r.afterClear.stepsOn },
    pad: { via: r.padVia, toggled: r.padToggled },
    modal: r.modalOpen,
    addLane: r.afterAdd,
    cam: { via: [r.panVia, r.pinchVia], before: { x: r.s0?.camX, y: r.s0?.camY, s: r.s0?.scale }, after: { x: r.afterCam?.camX, y: r.afterCam?.camY, s: r.afterCam?.scale } },
    bg: { idle: r.bg0, play: r.bgPlay },
    rms: { on: r.rmsOn, muted: r.rmsMuted },
    meta: r.promptMeta,
    credit: r.promptCredit,
    home: { idea: r.firstIdea, title: r.firstTitle, badge: r.firstBadge },
    pageErrors: r.pageErrors,
    consoleErrors: r.consoleErrors,
  }
}

const c = await runEngine('chromium')
const w = await runEngine('webkit')
console.log(JSON.stringify({ ok: fails.length === 0, fails, base: BASE, chromium: summary(c), webkit: summary(w) }, null, 2))
if (fails.length) process.exit(1)
