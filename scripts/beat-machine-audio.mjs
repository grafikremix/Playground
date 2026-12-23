import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'

const require = createRequire(import.meta.url)
const { chromium, webkit: wk } = require('../node_modules/playwright-core')

const BASE = process.env.WF_BASE || 'http://127.0.0.1:5173'
const IPHONE = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 3,
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
}

const CATS = [
  { id: 'drums', label: 'Drums', sample: 'kick-808' },
  { id: 'bass', label: 'Bass', sample: 'bass-warm' },
  { id: 'keys', label: 'Keys', sample: 'rhodes' },
  { id: 'guitar', label: 'Guitar', sample: 'guitar-pluck' },
  { id: 'synth', label: 'Synth', sample: 'warm-pad' },
  { id: 'fx', label: 'FX', sample: 'fx-chime' },
]
const PRESETS = [
  { key: 'chill', label: 'Chill' },
  { key: 'boombap', label: 'Boom Bap' },
  { key: 'house', label: 'House' },
]

const fails = []
const check = (cond, msg, extra) => {
  if (!cond) fails.push(extra !== undefined ? `${msg} ${JSON.stringify(extra)}` : msg)
}

async function cdpOf(page) {
  try {
    return await page.context().newCDPSession(page)
  } catch {
    return null
  }
}

async function tap(page, x, y) {
  const cdp = await cdpOf(page)
  if (cdp) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ id: 1, x, y, radiusX: 6, radiusY: 6, force: 1 }],
    })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    return
  }
  await page.touchscreen.tap(x, y)
}

async function peakRms(page, ms = 1800) {
  return page.evaluate(async (wait) => {
    const start = performance.now()
    let peak = 0
    while (performance.now() - start < wait) {
      const r = window.__beatMachine?.rms?.() || 0
      const e = window.__beatMachine?.energy?.() || {}
      peak = Math.max(peak, r, e.rms || 0, e.bass || 0)
      await new Promise((res) => setTimeout(res, 40))
    }
    return peak
  }, ms)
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
  const page = await ctx.newPage()
  const r = {
    engine: kind,
    failedRequests: [],
    oggRequests: [],
    pageErrors: [],
    consoleErrors: [],
    previews: {},
    presets: {},
    modal: null,
    unedited: null,
    credits: null,
  }

  page.on('pageerror', (e) => {
    const t = String(e)
    if (/Failed to start the audio device/i.test(t)) return
    r.pageErrors.push(t)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') r.consoleErrors.push(m.text())
  })
  page.on('requestfailed', (req) => {
    const u = req.url()
    if (/(smpldsnds|gleitz|midi-js|sfx\/|soundfont|electric-piano|sfzinstruments)/i.test(u)) {
      r.failedRequests.push({ url: u, err: req.failure()?.errorText })
    }
  })
  page.on('response', (res) => {
    const u = res.url()
    if (/\.ogg(\?|$)/i.test(u)) r.oggRequests.push({ url: u, status: res.status() })
    if (
      res.status() >= 400 &&
      /(smpldsnds|gleitz|midi-js|sfx\/|soundfont|electric-piano|sfzinstruments|drum-machines)/i.test(u)
    ) {
      r.failedRequests.push({ url: u, status: res.status() })
    }
  })

  try {
    await page.goto(`${BASE}/specimens/beat-machine.html`, {
      waitUntil: 'domcontentloaded',
      timeout: 120000,
    })
    await page.waitForSelector('.start', { timeout: 60000 })
    await page.waitForFunction(() => !!window.__beatMachine, null, { timeout: 60000 })
    await page.click('.start')
    await page.waitForFunction(() => document.body.classList.contains('is-live'), null, {
      timeout: 20000,
    })
    await page.waitForTimeout(500)

    // Unlock audio with a real play tap, then stop.
    const playBtn = page.locator('.bm-play').first()
    await playBtn.waitFor({ state: 'visible', timeout: 30000 })
    const pb0 = await playBtn.boundingBox()
    await tap(page, pb0.x + pb0.width / 2, pb0.y + pb0.height / 2)
    await page.waitForTimeout(400)
    await page.evaluate(() => window.__beatMachine.stop())
    await page.waitForTimeout(200)

    // Preview each category via API (loads samples)
    for (const cat of CATS) {
      const beforeErr = r.pageErrors.length
      await page.evaluate(async (id) => {
        await window.__beatMachine.preview(id)
      }, cat.sample)
      await page.waitForTimeout(700)
      r.previews[cat.id] = {
        sample: cat.sample,
        newErrors: r.pageErrors.length - beforeErr,
      }
    }

    // Open Instruments modal with a real touch, assert geometry + tabs
    const chip = page.locator('.bm-inst').first()
    const cb = await chip.boundingBox()
    await tap(page, cb.x + cb.width / 2, cb.y + cb.height / 2)
    await page.waitForSelector('.bm-modal-card', { timeout: 15000 })
    r.modal = await page.evaluate(() => {
      const hud = document.querySelector('.idea-hud')
      const modal = document.querySelector('.bm-modal-card')
      const cats = document.querySelector('.bm-modal-cats')
      const list = document.querySelector('.bm-modal-list')
      const box = (el) => {
        if (!el) return null
        const rr = el.getBoundingClientRect()
        return {
          top: rr.top,
          bottom: rr.bottom,
          left: rr.left,
          right: rr.right,
          width: rr.width,
          height: rr.height,
        }
      }
      const tabs = [...document.querySelectorAll('.bm-cat')].map((el) => {
        const rr = el.getBoundingClientRect()
        return {
          label: el.textContent.trim(),
          top: rr.top,
          bottom: rr.bottom,
          left: rr.left,
          right: rr.right,
          h: rr.height,
        }
      })
      const hr = box(hud)
      const mr = box(modal)
      return {
        hudBottom: hr?.bottom,
        modal: mr,
        gapTop: mr && hr ? mr.top - hr.bottom : null,
        gapBottom: mr ? window.innerHeight - mr.bottom : null,
        tabBar: box(cats),
        listTop: box(list)?.top,
        tabs,
      }
    })

    // Switch tabs by touch and confirm list updates
    r.tabSwitch = {}
    for (const cat of CATS) {
      const tab = page.locator('.bm-cat', { hasText: cat.label }).first()
      const tb = await tab.boundingBox()
      await tap(page, tb.x + tb.width / 2, tb.y + tb.height / 2)
      await page.waitForTimeout(200)
      r.tabSwitch[cat.id] = await page.evaluate(() => ({
        cat: window.__beatMachine.stats().modalCat,
        first: document.querySelector('.bm-sound')?.textContent?.trim() || null,
        count: document.querySelectorAll('.bm-sound').length,
      }))
    }

    // Pick an instrument — updates lane + closes modal
    const sound = page.locator('.bm-sound').first()
    const sb = await sound.boundingBox()
    const pickedName = (await sound.innerText()).trim()
    await tap(page, sb.x + sb.width / 2, sb.y + sb.height / 2)
    await page.waitForTimeout(400)
    r.afterPick = await page.evaluate((name) => ({
      modalOpen: window.__beatMachine.stats().modalOpen,
      laneName: name,
      instruments: window.__beatMachine.stats().instruments,
    }), pickedName)

    // Preset RMS: load example + play + pause
    for (const preset of PRESETS) {
      await page.evaluate(async (key) => {
        window.__beatMachine.stop()
        window.__beatMachine.loadExample(key)
      }, preset.key)
      await page.waitForTimeout(500)
      await page.evaluate(() => window.__beatMachine.play())
      // Give samples a moment to start
      await page.waitForTimeout(600)
      const rmsOn = kind === 'chromium' ? await peakRms(page, 2400) : await peakRms(page, 900)
      await page.evaluate(() => window.__beatMachine.stop())
      await page.waitForTimeout(400)
      const rmsOff = await peakRms(page, 400)
      r.presets[preset.label] = { rmsOn, rmsOff }
    }

    // Credits
    const promptBtn = page.locator('.prompt-open').first()
    const pr = await promptBtn.boundingBox()
    await tap(page, pr.x + pr.width / 2, pr.y + pr.height / 2)
    await page.waitForTimeout(400)
    r.credits = await page.evaluate(() => {
      const text = document.querySelector('[data-prompt-credit]')?.innerText || ''
      return {
        text,
        hasSmplr: /smplr/i.test(text),
        hasSoundcn: /soundcn/i.test(text),
        hasTone: /Tone\.js/i.test(text),
        hasEditToggle: !!document.querySelector('.prompt-window [data-play-switch]'),
      }
    })

    await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForSelector('.tile', { timeout: 30000 })
    r.unedited = await page.evaluate(() => {
      const tile = [...document.querySelectorAll('.tile')].find((t) =>
        /beat machine/i.test(t.textContent || ''),
      )
      if (!tile) return { found: false }
      return {
        found: true,
        label: tile.querySelector('.num')?.textContent?.replace(/\s+/g, ' ').trim(),
        badge: tile.querySelectorAll('.edited-badge').length,
      }
    })

    await page.screenshot({ path: `/tmp/bm-audio-${kind}.png`, fullPage: false })
  } catch (err) {
    r.error = String(err?.stack || err)
  } finally {
    await browser.close().catch(() => {})
  }
  return r
}

const report = { base: BASE, chromium: null, webkit: null }
report.chromium = await runEngine('chromium')
report.webkit = await runEngine('webkit')

for (const kind of ['chromium', 'webkit']) {
  const s = report[kind]
  check(!s.error, `${kind} no runner error`, s.error)
  check(s.failedRequests.length === 0, `${kind} no failed sample requests`, s.failedRequests.slice(0, 10))
  if (kind === 'webkit') {
    check(s.oggRequests.length === 0, `${kind} zero .ogg requests`, s.oggRequests.slice(0, 8))
  }
  check(s.pageErrors.length === 0, `${kind} no page errors`, s.pageErrors.slice(0, 5))
  const consoleNoise = (s.consoleErrors || []).filter(
    (e) => !/Failed to start the audio device/i.test(e),
  )
  check(consoleNoise.length === 0, `${kind} no console errors`, consoleNoise.slice(0, 5))
  for (const cat of CATS) {
    check(s.previews[cat.id]?.newErrors === 0, `${kind} preview ${cat.id}`, s.previews[cat.id])
    check(s.tabSwitch?.[cat.id]?.cat === cat.id, `${kind} tab ${cat.id}`, s.tabSwitch?.[cat.id])
    check((s.tabSwitch?.[cat.id]?.count || 0) > 0, `${kind} list ${cat.id}`, s.tabSwitch?.[cat.id])
  }
  check(s.afterPick?.modalOpen === false, `${kind} pick closes modal`, s.afterPick)
  if (kind === 'chromium') {
    for (const preset of PRESETS) {
      check((s.presets[preset.label]?.rmsOn || 0) > 0.004, `${kind} ${preset.label} rms on`, s.presets[preset.label])
      check((s.presets[preset.label]?.rmsOff || 0) < 0.004, `${kind} ${preset.label} rms off`, s.presets[preset.label])
    }
  }
  const m = s.modal
  if (m) {
    check(m.gapTop > 40 && m.gapBottom > 40, `${kind} modal gaps`, {
      gapTop: m.gapTop,
      gapBottom: m.gapBottom,
    })
    check(Math.abs(m.gapTop - m.gapBottom) < 40, `${kind} modal balanced`, {
      gapTop: m.gapTop,
      gapBottom: m.gapBottom,
    })
    check(m.tabs?.length === 6, `${kind} 6 tabs`, m.tabs?.map((t) => t.label))
    check(m.listTop >= (m.tabBar?.bottom || 0) - 0.5, `${kind} list below tabs`, {
      listTop: m.listTop,
      tabBottom: m.tabBar?.bottom,
    })
    for (const t of m.tabs || []) {
      check(t.h >= 28, `${kind} tab height ${t.label}`, t)
      check(t.top >= (m.tabBar?.top || 0) - 0.5, `${kind} tab top ${t.label}`, t)
      check(t.bottom <= (m.tabBar?.bottom || 0) + 0.5, `${kind} tab bottom ${t.label}`, t)
      check(t.right <= (m.modal?.right || 0) + 0.5, `${kind} tab right ${t.label}`, t)
    }
  } else {
    check(false, `${kind} modal measured`)
  }
  check(s.credits?.hasSmplr && s.credits?.hasSoundcn && s.credits?.hasTone, `${kind} credits`, s.credits)
  check(s.credits?.hasEditToggle === false, `${kind} no edit toggle`, s.credits)
  check(
    s.unedited?.found && s.unedited?.badge === 0 && !/Edited/i.test(s.unedited?.label || ''),
    `${kind} unedited`,
    s.unedited,
  )
}

report.ok = fails.length === 0
report.fails = fails
writeFileSync('/tmp/bm-audio-report.json', JSON.stringify(report, null, 2))
console.log(JSON.stringify({ ok: report.ok, fails: report.fails, base: report.base }, null, 2))
for (const kind of ['chromium', 'webkit']) {
  const s = report[kind]
  console.log(
    JSON.stringify(
      {
        engine: kind,
        error: s.error,
        failed: s.failedRequests.slice(0, 6),
        ogg: s.oggRequests.slice(0, 4),
        previews: s.previews,
        presets: s.presets,
        gaps: s.modal ? { top: s.modal.gapTop, bottom: s.modal.gapBottom } : null,
        tabs: s.modal?.tabs?.map((t) => t.label),
        credits: s.credits,
        unedited: s.unedited,
        pageErrors: s.pageErrors.slice(0, 3),
      },
      null,
      2,
    ),
  )
}
process.exit(report.ok ? 0 : 1)
