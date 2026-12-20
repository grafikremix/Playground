import { createRequire } from 'node:module'
import { specimens } from '../src/experiments.js'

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

const EDITED = specimens.filter((s) => s.edit)
const UNEDITED = specimens.filter((s) => !s.edit)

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

function attachLogs(page, report) {
  report.pageErrors = []
  report.consoleErrors = []
  page.on('pageerror', (e) => report.pageErrors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error') report.consoleErrors.push(m.text())
  })
}

async function badgeAudit(page) {
  return page.evaluate(() => {
    const tiles = [...document.querySelectorAll('.tile')]
    return tiles.map((tile) => {
      const num = tile.querySelector('.num')
      const badge = tile.querySelector('.edited-badge')
      const title = tile.querySelector('h2')?.textContent?.trim() || ''
      const ideaText = (num?.childNodes[0]?.textContent || num?.textContent || '').trim()
      const nr = num?.getBoundingClientRect()
      const br = badge?.getBoundingClientRect()
      const hit = tile.querySelector('.tile-hit')?.getBoundingClientRect()
      const img = tile.querySelector('.still img, .still canvas, .still-layer')?.getBoundingClientRect()
      const cs = badge ? getComputedStyle(badge) : null
      return {
        title,
        ideaText,
        hasBadge: !!badge,
        badgeText: badge?.textContent?.trim() || null,
        border: cs ? `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}` : null,
        numBox: nr && { x: nr.x, y: nr.y, w: nr.width, h: nr.height, right: nr.right, bottom: nr.bottom },
        badgeBox: br && { x: br.x, y: br.y, w: br.width, h: br.height, right: br.right, bottom: br.bottom },
        hitBox: hit && { x: hit.x, y: hit.y, w: hit.width, h: hit.height },
        imgBox: img && { x: img.x, y: img.y, w: img.width, h: img.height },
        overlapLabel: (() => {
          if (!br || !nr) return false
          const label = tile.querySelector('.tile-label')?.getBoundingClientRect()
          if (!label) return false
          return !(br.bottom <= label.top || br.top >= label.bottom || br.right <= label.left || br.left >= label.right)
        })(),
        badgeInsideNumRow: !!(br && nr && br.top >= nr.top - 1 && br.bottom <= nr.bottom + 2 && br.left >= nr.left - 1),
        clipped: !!(br && hit && (br.right > hit.right + 1 || br.left < hit.left - 1)),
      }
    })
  })
}

async function openIdea(page, slug) {
  // Seed a stale Original preference the way an older build would have left it.
  await page.addInitScript((key) => {
    try {
      localStorage.setItem(key, 'original')
    } catch {
      /* */
    }
  }, `playground-version-${slug}`)
  await page.goto(`${BASE}/specimens/${slug}.html`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.waitForSelector('.start, .prompt-open, [data-stage]', { timeout: 20000 })
  await page.waitForTimeout(500)
  const beforePrompt = await page.evaluate(() => {
    const sw = document.querySelector('[data-play-switch]')
    return {
      url: location.search,
      aria: sw?.getAttribute('aria-checked'),
      isEdit: sw?.classList.contains('is-edit'),
      meta: document.querySelector('[data-prompt-meta]')?.innerText || '',
      stored: localStorage.getItem(`playground-version-${location.pathname.split('/').pop().replace('.html', '')}`),
    }
  })
  const prompt = await page.locator('.prompt-open').boundingBox()
  if (prompt) await tap(page, prompt.x + prompt.width / 2, prompt.y + prompt.height / 2, 11)
  await page.waitForTimeout(350)
  const afterOpen = await page.evaluate(() => {
    const sw = document.querySelector('.prompt-window [data-play-switch]') || document.querySelector('[data-play-switch]')
    return {
      promptOpen: !document.querySelector('.prompt-window')?.hidden,
      aria: sw?.getAttribute('aria-checked'),
      isEdit: sw?.classList.contains('is-edit'),
      meta: document.querySelector('[data-prompt-meta]')?.innerText || '',
      promptHead: (document.querySelector('[data-prompt]')?.innerText || '').slice(0, 80),
    }
  })
  const orig = await page.locator('.prompt-window [data-play-switch] [data-side="original"]').boundingBox()
  if (orig) await tap(page, orig.x + orig.width / 2, orig.y + orig.height / 2, 12)
  await page.waitForTimeout(900)
  const afterOrig = await page.evaluate(() => {
    const sw = document.querySelector('.prompt-window [data-play-switch]')
    return {
      aria: sw?.getAttribute('aria-checked'),
      isEdit: sw?.classList.contains('is-edit'),
      meta: document.querySelector('[data-prompt-meta]')?.innerText || '',
      url: location.search,
    }
  })
  const ed = await page.locator('.prompt-window [data-play-switch] [data-side="edit"]').boundingBox()
  if (ed) await tap(page, ed.x + ed.width / 2, ed.y + ed.height / 2, 13)
  await page.waitForTimeout(900)
  const afterEdit = await page.evaluate(() => {
    const sw = document.querySelector('.prompt-window [data-play-switch]')
    return {
      aria: sw?.getAttribute('aria-checked'),
      isEdit: sw?.classList.contains('is-edit'),
      meta: document.querySelector('[data-prompt-meta]')?.innerText || '',
      url: location.search,
    }
  })
  return { beforePrompt, afterOpen, afterOrig, afterEdit }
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
  const r = { engine: kind, ideas: {} }
  attachLogs(page, r)
  try {
    await page.addInitScript(() => {
      try {
        localStorage.setItem('playground-intro', JSON.stringify({ date: '2099-01-01', lede: 'done' }))
      } catch {
        /* */
      }
    })
    await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await page.waitForSelector('.tile .num', { timeout: 20000 })
    await page.waitForTimeout(700)
    r.home = await badgeAudit(page)
    await page.screenshot({ path: `/tmp/edited-home-${kind}.png` })

    const rowFor = (idea) => r.home.find((t) => t.ideaText === `Idea ${idea}` || t.ideaText.startsWith(`Idea ${idea} `))
    for (const s of EDITED) {
      const row = rowFor(s.idea)
      check(!!row?.hasBadge, `${kind} Idea ${s.idea} shows Edited badge`, row)
      check(row?.badgeText === 'Edited', `${kind} Idea ${s.idea} badge text`, row?.badgeText)
      check(row?.border === '1px solid rgba(183, 236, 255, 0.22)', `${kind} Idea ${s.idea} badge hairline`, row?.border)
      check(row?.badgeInsideNumRow === true, `${kind} Idea ${s.idea} badge beside number`, row)
      check(row?.overlapLabel === false, `${kind} Idea ${s.idea} badge overlaps label`, row)
      check(row?.clipped === false, `${kind} Idea ${s.idea} badge clipped`, row)
    }
    for (const s of UNEDITED) {
      const row = rowFor(s.idea)
      check(row && !row.hasBadge, `${kind} Idea ${s.idea} has no badge`, row)
    }

    for (const s of EDITED) {
      const out = await openIdea(page, s.slug)
      r.ideas[s.slug] = out
      check(/[?&]v=edit\b/.test(out.beforePrompt.url) || out.beforePrompt.url === '?v=edit', `${kind} ${s.slug} url defaults edit`, out.beforePrompt.url)
      check(out.beforePrompt.aria === 'true' && out.beforePrompt.isEdit === true, `${kind} ${s.slug} switch defaults edit`, out.beforePrompt)
      check(/Edited by|Edited on|Model/.test(out.beforePrompt.meta) || /Edited by/.test(out.afterOpen.meta), `${kind} ${s.slug} edit meta`, out.afterOpen.meta)
      check(out.afterOpen.aria === 'true', `${kind} ${s.slug} prompt toggle defaults edit`, out.afterOpen)
      check(out.afterOrig.aria === 'false' && /Author /.test(out.afterOrig.meta), `${kind} ${s.slug} original toggle`, out.afterOrig)
      check(out.afterEdit.aria === 'true' && /Edited by/.test(out.afterEdit.meta), `${kind} ${s.slug} back to edit`, out.afterEdit)
      // Stale localStorage must not win over the Edit default.
      check(out.beforePrompt.stored === 'edit', `${kind} ${s.slug} storage reset to edit`, out.beforePrompt.stored)
    }

    check((r.pageErrors || []).length === 0, `${kind} page errors`, r.pageErrors)
    check((r.consoleErrors || []).length === 0, `${kind} console errors`, r.consoleErrors)
  } catch (err) {
    r.error = String(err)
    fails.push(`${kind} ${err.message}`)
  }
  await browser.close().catch(() => {})
  return r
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
      editedIdeas: EDITED.map((s) => ({ idea: s.idea, slug: s.slug })),
      uneditedIdeas: UNEDITED.map((s) => ({ idea: s.idea, slug: s.slug })),
      chromium: {
        home: chromiumReport.home?.map((t) => ({ idea: t.ideaText, badge: t.badgeText, border: t.border, clipped: t.clipped, overlap: t.overlapLabel })),
        ideas: Object.fromEntries(
          Object.entries(chromiumReport.ideas || {}).map(([slug, v]) => [
            slug,
            {
              defaultUrl: v.beforePrompt.url,
              defaultAria: v.beforePrompt.aria,
              stored: v.beforePrompt.stored,
              origAria: v.afterOrig.aria,
              backAria: v.afterEdit.aria,
            },
          ]),
        ),
        pageErrors: chromiumReport.pageErrors,
        consoleErrors: chromiumReport.consoleErrors,
        error: chromiumReport.error,
      },
      webkit: {
        home: webkitReport.home?.map((t) => ({ idea: t.ideaText, badge: t.badgeText, border: t.border, clipped: t.clipped, overlap: t.overlapLabel })),
        ideas: Object.fromEntries(
          Object.entries(webkitReport.ideas || {}).map(([slug, v]) => [
            slug,
            {
              defaultUrl: v.beforePrompt.url,
              defaultAria: v.beforePrompt.aria,
              stored: v.beforePrompt.stored,
              origAria: v.afterOrig.aria,
              backAria: v.afterEdit.aria,
            },
          ]),
        ),
        pageErrors: webkitReport.pageErrors,
        consoleErrors: webkitReport.consoleErrors,
        error: webkitReport.error,
      },
    },
    null,
    2,
  ),
)
if (!ok) process.exit(1)
