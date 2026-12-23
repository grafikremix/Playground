import { createRequire } from 'node:module'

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

const EXPECTED = ['Drums', 'Bass', 'Keys', 'Guitar', 'Synth', 'FX']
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

async function tap(page, x, y, id = 1) {
  const cdp = await cdpOf(page)
  if (cdp) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ id, x, y, radiusX: 6, radiusY: 6, force: 1 }],
    })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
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

async function measure(page) {
  return page.evaluate(() => {
    const hud = document.querySelector('.idea-hud')
    const modal = document.querySelector('.bm-modal-card')
    const head = document.querySelector('.bm-modal-head')
    const cats = document.querySelector('.bm-modal-cats')
    const list = document.querySelector('.bm-modal-list')
    const box = (el) => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }
    }
    const tabs = [...document.querySelectorAll('.bm-cat')].map((el) => {
      const r = el.getBoundingClientRect()
      return {
        label: el.textContent.trim(),
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        width: r.width,
        height: r.height,
      }
    })
    return {
      viewport: { w: window.innerWidth, h: window.innerHeight },
      hud: box(hud),
      modal: box(modal),
      head: box(head),
      tabBar: box(cats),
      list: box(list),
      tabs,
      gapTop: (() => {
        const h = box(hud)
        const m = box(modal)
        return h && m ? m.top - h.bottom : null
      })(),
      gapBottom: (() => {
        const m = box(modal)
        return m ? window.innerHeight - m.bottom : null
      })(),
    }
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
    await page.goto(`${BASE}/specimens/beat-machine.html`, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await page.waitForSelector('.start')
    await page.waitForFunction(() => window.__beatMachine, null, { timeout: 20000 })
    await page.click('.start')
    await page.waitForFunction(() => document.body.classList.contains('is-live'), null, { timeout: 20000 })
    await page.waitForTimeout(500)

    const inst = await center(page, '.bm-inst')
    r.openVia = await tap(page, inst.x, inst.y, 1)
    await page.waitForTimeout(350)
    r.open = await measure(page)
    await page.screenshot({ path: `/tmp/bm-modal-${kind}.png` })

    const m = r.open
    check(m.modal && m.hud, `${kind} modal+hud present`, m)
    check(m.modal.top > m.hud.bottom + 4, `${kind} modal below HUD`, { modalTop: m.modal.top, hudBottom: m.hud.bottom, gapTop: m.gapTop })
    check(m.gapBottom > 12, `${kind} modal above viewport bottom`, { gapBottom: m.gapBottom, modalBottom: m.modal.bottom, vh: m.viewport.h })
    check(Math.abs(m.gapTop - m.gapBottom) < 80, `${kind} balanced vertical centering`, { gapTop: m.gapTop, gapBottom: m.gapBottom })
    check(m.list.top >= m.tabBar.bottom - 0.5, `${kind} list below tab bar`, { listTop: m.list.top, tabBottom: m.tabBar.bottom })

    const labels = m.tabs.map((t) => t.label)
    check(EXPECTED.every((l) => labels.includes(l)) && labels.length === 6, `${kind} all 6 category labels`, labels)
    for (const tab of m.tabs) {
      check(tab.top >= m.tabBar.top - 0.5, `${kind} ${tab.label} top inside bar`, tab)
      check(tab.bottom <= m.tabBar.bottom + 0.5, `${kind} ${tab.label} bottom inside bar`, { tab, tabBar: m.tabBar })
      check(tab.right <= m.modal.right + 0.5, `${kind} ${tab.label} right inside modal`, { tab, modal: m.modal })
      check(tab.left >= m.modal.left - 0.5, `${kind} ${tab.label} left inside modal`, { tab, modal: m.modal })
      check(tab.height >= 28, `${kind} ${tab.label} height`, tab)
    }

    // Switch category
    const bass = m.tabs.find((t) => t.label === 'Bass')
    r.bassVia = await tap(page, bass.left + bass.width / 2, bass.top + bass.height / 2, 2)
    await page.waitForTimeout(250)
    r.afterBass = await page.evaluate(() => ({
      cat: window.__beatMachine.stats().modalCat,
      first: document.querySelector('.bm-sound span:last-child')?.textContent?.trim(),
      count: document.querySelectorAll('.bm-sound').length,
    }))
    check(r.afterBass.cat === 'bass' && r.afterBass.count >= 4 && /808|Bass|Slap|Acid|Warm|Deep/i.test(r.afterBass.first || ''), `${kind} bass category switches list`, r.afterBass)

    const before = await page.evaluate(() => window.__beatMachine.stats().instruments[0])
    const sound = await page.locator('.bm-sound').first().boundingBox()
    r.pickVia = await tap(page, sound.x + sound.width / 2, sound.y + sound.height / 2, 3)
    await page.waitForTimeout(350)
    r.afterPick = await page.evaluate(() => ({
      modalOpen: window.__beatMachine.stats().modalOpen,
      instrument: window.__beatMachine.stats().instruments[0],
    }))
    check(r.afterPick.modalOpen === false, `${kind} modal closes after pick`, r.afterPick)
    check(r.afterPick.instrument !== before, `${kind} lane instrument updates`, { before, after: r.afterPick.instrument })

    check((r.pageErrors || []).length === 0, `${kind} page errors`, r.pageErrors)
    check((r.consoleErrors || []).length === 0, `${kind} console errors`, r.consoleErrors)
  } catch (err) {
    r.error = String(err)
    fails.push(`${kind} ${err.message}`)
  }
  await browser.close().catch(() => {})
  return r
}

function summary(r) {
  const m = r.open || {}
  return {
    error: r.error,
    openVia: r.openVia,
    viewport: m.viewport,
    hudBottom: m.hud?.bottom,
    modal: m.modal && { top: +m.modal.top.toFixed(1), bottom: +m.modal.bottom.toFixed(1), height: +m.modal.height.toFixed(1) },
    gaps: { top: m.gapTop != null ? +m.gapTop.toFixed(1) : null, bottom: m.gapBottom != null ? +m.gapBottom.toFixed(1) : null },
    tabBar: m.tabBar && { top: +m.tabBar.top.toFixed(1), bottom: +m.tabBar.bottom.toFixed(1), height: +m.tabBar.height.toFixed(1) },
    listTop: m.list?.top != null ? +m.list.top.toFixed(1) : null,
    tabs: (m.tabs || []).map((t) => ({
      label: t.label,
      top: +t.top.toFixed(1),
      bottom: +t.bottom.toFixed(1),
      left: +t.left.toFixed(1),
      right: +t.right.toFixed(1),
      h: +t.height.toFixed(1),
      w: +t.width.toFixed(1),
    })),
    afterBass: r.afterBass,
    afterPick: r.afterPick,
    pageErrors: r.pageErrors,
    consoleErrors: r.consoleErrors,
  }
}

const c = await runEngine('chromium')
const w = await runEngine('webkit')
console.log(JSON.stringify({ ok: fails.length === 0, fails, base: BASE, chromium: summary(c), webkit: summary(w) }, null, 2))
if (fails.length) process.exit(1)
