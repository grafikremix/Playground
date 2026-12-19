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

function fakeAudio() {
  class FakeParam {
    constructor(v = 0) {
      this.value = v
    }
    setTargetAtTime(v) {
      this.value = v
    }
    setValueAtTime(v) {
      this.value = v
    }
    linearRampToValueAtTime() {}
    exponentialRampToValueAtTime() {}
    cancelScheduledValues() {}
    connect() {
      return this
    }
    disconnect() {}
  }
  class FakeNode {
    constructor() {
      this.gain = new FakeParam(1)
      this.frequency = new FakeParam(440)
      this.Q = new FakeParam(1)
      this.fftSize = 256
      this.frequencyBinCount = 128
      this.buffer = null
      this.loop = false
      this.playbackRate = new FakeParam(1)
    }
    connect() {
      return this
    }
    disconnect() {}
    start() {}
    stop() {}
    getByteTimeDomainData(a) {
      for (let i = 0; i < a.length; i++) a[i] = 128
    }
  }
  class FakeBuf {
    constructor(ch, n, rate) {
      this.numberOfChannels = ch
      this.length = n
      this.sampleRate = rate
      this._ch = Array.from({ length: ch }, () => new Float32Array(n))
    }
    getChannelData(i) {
      return this._ch[i]
    }
  }
  class FakeAC {
    constructor() {
      this.state = 'running'
      this.currentTime = 0
      this.sampleRate = 44100
      this.destination = new FakeNode()
    }
    addEventListener() {}
    removeEventListener() {}
    resume() {
      this.state = 'running'
      return Promise.resolve()
    }
    close() {
      this.state = 'closed'
      return Promise.resolve()
    }
    createGain() {
      return new FakeNode()
    }
    createOscillator() {
      return new FakeNode()
    }
    createBiquadFilter() {
      return new FakeNode()
    }
    createAnalyser() {
      return new FakeNode()
    }
    createDynamicsCompressor() {
      const n = new FakeNode()
      n.threshold = new FakeParam(-24)
      n.knee = new FakeParam(10)
      n.ratio = new FakeParam(12)
      n.attack = new FakeParam(0.003)
      n.release = new FakeParam(0.25)
      return n
    }
    createBufferSource() {
      return new FakeNode()
    }
    createBuffer(ch, n, rate) {
      return new FakeBuf(ch, n, rate)
    }
    decodeAudioData() {
      return Promise.resolve(new FakeBuf(1, 1, 44100))
    }
  }
  window.AudioContext = FakeAC
  window.webkitAudioContext = FakeAC
}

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

async function cdpDrag(page, x, y, dx, steps = 18) {
  const cdp = await cdpOf(page)
  if (!cdp) return 'none'
  await dispatchTouch(cdp, 'touchStart', [{ id: 0, x, y }])
  for (let i = 1; i <= steps; i++) {
    await dispatchTouch(cdp, 'touchMove', [{ id: 0, x: x + (dx * i) / steps, y }])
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
  page.on('pageerror', (e) => report.pageErrors.push(String(e)))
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
  for (let i = 0; i < data.length; i += 16) {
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
    }
  }
  return {
    lit,
    w,
    h,
    avg: n
      ? [Math.round(r / n), Math.round(g / n), Math.round(b / n)]
      : [0, 0, 0],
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
  await page.waitForTimeout(700)
}

async function buttonPoint(page, selector) {
  const box = await page.locator(selector).boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

function isButtonLayer(layer, name) {
  const cls = String(layer?.className || '')
  return layer?.tag === 'BUTTON' && cls.includes(name)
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
          args: [
            '--autoplay-policy=no-user-gesture-required',
            '--use-gl=angle',
            '--use-angle=swiftshader',
            '--enable-unsafe-swiftshader',
          ],
        })
      : await wk.launch()
  const ctx = await browser.newContext(IPHONE)
  await ctx.addInitScript(fakeAudio)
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

    const hit = await page.locator('.iso-hit').boundingBox()
    const x = hit.x + hit.width * 0.5
    const y = hit.y + hit.height * 0.42
    report.layersDraw = await page.evaluate(([px, py]) => window.__isometric.layers(px, py), [x, y])

    const yaw0 = report.stats0.yaw
    const cdp = await cdpOf(page)
    report.hasCdp = !!cdp
    if (cdp) {
      report.orbitVia = await cdpDrag(page, x, y, 170)
    } else {
      const from = { x: x - 80, y }
      const to = { x: x + 90, y }
      await page.touchscreen.tap(from.x, from.y)
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(to.x, to.y, { steps: 16 })
      await page.mouse.up()
      report.orbitVia = 'touchscreen+mouse'
    }
    await page.waitForTimeout(180)
    report.afterOrbit = await page.evaluate(() => window.__isometric.stats())

    const zoom0 = report.afterOrbit.zoom
    if (cdp) {
      report.pinchInVia = await cdpPinch(page, x, y, 70, 190)
    } else {
      for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowUp')
      report.pinchInVia = 'keyboard'
    }
    await page.waitForTimeout(160)
    report.afterPinchIn = await page.evaluate(() => window.__isometric.stats())

    if (cdp) {
      report.pinchOutVia = await cdpPinch(page, x, y, 190, 70)
    } else {
      for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowDown')
      report.pinchOutVia = 'keyboard'
    }
    await page.waitForTimeout(160)
    report.afterPinchOut = await page.evaluate(() => window.__isometric.stats())

    const forestBtn = await buttonPoint(page, '.iso-world[data-world="forest"]')
    const cityBtn = await buttonPoint(page, '.iso-world[data-world="city"]')
    const spaceBtn = await buttonPoint(page, '.iso-world[data-world="space"]')
    report.cityLayer = await page.evaluate(([px, py]) => window.__isometric.layers(px, py), [cityBtn.x, cityBtn.y])

    report.cityVia = await tapPoint(page, cityBtn.x, cityBtn.y, 11)
    await page.waitForTimeout(280)
    report.city = await page.evaluate(() => window.__isometric.stats())
    report.cityPixels = await page.evaluate(sampleIsoPixels)

    report.spaceVia = await tapPoint(page, spaceBtn.x, spaceBtn.y, 12)
    await page.waitForTimeout(280)
    report.space = await page.evaluate(() => window.__isometric.stats())
    report.spacePixels = await page.evaluate(sampleIsoPixels)

    report.forestVia = await tapPoint(page, forestBtn.x, forestBtn.y, 13)
    await page.waitForTimeout(280)
    report.forest = await page.evaluate(() => window.__isometric.stats())
    report.forestPixels = await page.evaluate(sampleIsoPixels)

    const promptBtn = await page.locator('.prompt-open').boundingBox()
    report.promptVia = await tapPoint(page, promptBtn.x + promptBtn.width / 2, promptBtn.y + promptBtn.height / 2, 14)
    await page.waitForTimeout(200)
    report.promptOpen = await page.evaluate(() => !document.querySelector('.prompt-window').hidden)
    report.promptText = await page.locator('[data-prompt]').innerText()
    report.promptMeta = await page.locator('[data-prompt-meta]').innerText()

    const back = await page.locator('a.back').boundingBox()
    report.backVia = await tapPoint(page, back.x + back.width / 2, back.y + back.height / 2, 15)
    await page.waitForTimeout(500)
    report.homeUrl = page.url()
    report.firstIdea = await page.locator('.tile .num').first().textContent()
    report.firstTitle = await page.locator('.tile h2').first().textContent()
    report.homeScore = await page.locator('.tile').first().innerText()

    check(report.stats0.world === 'forest', `${kind} starts forest`, report.stats0)
    check(report.pixels0.lit > 40, `${kind} paints non-blank frame`, report.pixels0)
    check((report.statsFps.fps || 0) > 18, `${kind} fps`, report.statsFps)
    check((report.pageErrors?.length || 0) === 0, `${kind} page errors`, report.pageErrors)
    check((report.consoleErrors?.length || 0) === 0, `${kind} console errors`, report.consoleErrors)
    check(Math.abs(report.afterOrbit.yaw - yaw0) > 0.12, `${kind} orbit yaw`, {
      before: yaw0,
      after: report.afterOrbit.yaw,
      via: report.orbitVia,
    })
    check(report.afterPinchIn.zoom > zoom0 + 0.15, `${kind} pinch in`, {
      before: zoom0,
      after: report.afterPinchIn.zoom,
      via: report.pinchInVia,
    })
    check(report.afterPinchOut.zoom < report.afterPinchIn.zoom - 0.12, `${kind} pinch out`, {
      in: report.afterPinchIn.zoom,
      out: report.afterPinchOut.zoom,
      via: report.pinchOutVia,
    })
    check(isButtonLayer(report.cityLayer[0], 'iso-world'), `${kind} city button on top`, report.cityLayer[0])
    check(report.city.world === 'city', `${kind} city world`, report.city)
    check(report.space.world === 'space', `${kind} space world`, report.space)
    check(report.forest.world === 'forest', `${kind} forest world`, report.forest)
    check(report.cityPixels.lit > 20 && report.spacePixels.lit > 20 && report.forestPixels.lit > 20, `${kind} world pixels`, {
      city: report.cityPixels,
      space: report.spacePixels,
      forest: report.forestPixels,
    })
    check(dist3(report.cityPixels.avg, report.forestPixels.avg) > 4, `${kind} city vs forest look`, {
      city: report.cityPixels.avg,
      forest: report.forestPixels.avg,
    })
    check(dist3(report.spacePixels.avg, report.forestPixels.avg) > 4, `${kind} space vs forest look`, {
      space: report.spacePixels.avg,
      forest: report.forestPixels.avg,
    })
    check(report.promptOpen === true, `${kind} prompt opens`, report.promptOpen)
    check(report.promptText === EXPECTED_PROMPT, `${kind} verbatim prompt`, report.promptText?.slice(0, 80))
    check(/Idea 12/.test(report.promptMeta), `${kind} meta idea`, report.promptMeta)
    check(/Author\s+Radley/.test(report.promptMeta), `${kind} meta author`, report.promptMeta)
    check(/2026-12-19/.test(report.promptMeta), `${kind} meta date`, report.promptMeta)
    check(!/Edited/.test(report.promptMeta), `${kind} no edit`, report.promptMeta)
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
        yaw: { before: chromiumReport.stats0?.yaw, after: chromiumReport.afterOrbit?.yaw, via: chromiumReport.orbitVia },
        zoom: {
          before: chromiumReport.afterOrbit?.zoom,
          in: chromiumReport.afterPinchIn?.zoom,
          out: chromiumReport.afterPinchOut?.zoom,
          viaIn: chromiumReport.pinchInVia,
          viaOut: chromiumReport.pinchOutVia,
        },
        worlds: {
          city: chromiumReport.city?.world,
          space: chromiumReport.space?.world,
          forest: chromiumReport.forest?.world,
        },
        promptOpen: chromiumReport.promptOpen,
        firstIdea: chromiumReport.firstIdea,
        hudTitle: chromiumReport.hudTitle,
        layers0: chromiumReport.layersDraw?.[0],
        cityLayer0: chromiumReport.cityLayer?.[0],
        pageErrors: chromiumReport.pageErrors,
        consoleErrors: chromiumReport.consoleErrors,
        error: chromiumReport.error,
      },
      webkit: {
        backend: webkitReport.stats0?.backend,
        fps: webkitReport.statsFps?.fps,
        pixels: webkitReport.pixels0,
        yaw: { before: webkitReport.stats0?.yaw, after: webkitReport.afterOrbit?.yaw, via: webkitReport.orbitVia },
        zoom: {
          before: webkitReport.afterOrbit?.zoom,
          in: webkitReport.afterPinchIn?.zoom,
          out: webkitReport.afterPinchOut?.zoom,
          viaIn: webkitReport.pinchInVia,
          viaOut: webkitReport.pinchOutVia,
        },
        worlds: {
          city: webkitReport.city?.world,
          space: webkitReport.space?.world,
          forest: webkitReport.forest?.world,
        },
        promptOpen: webkitReport.promptOpen,
        firstIdea: webkitReport.firstIdea,
        hudTitle: webkitReport.hudTitle,
        layers0: webkitReport.layersDraw?.[0],
        cityLayer0: webkitReport.cityLayer?.[0],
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
