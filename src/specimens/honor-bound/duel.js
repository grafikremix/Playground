// The cut-away when two troops meet. Drawn over the board; the numbers come
// straight from the fight that already happened.

import { FACTIONS } from './data.js'
import { stamp, face, mix } from './art.js'

const TAU = Math.PI * 2
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const ease = (t) => 1 - (1 - clamp(t, 0, 1)) ** 3

const GROUND = {
  forest(g, w, y, c) {
    for (let i = 0; i < 9; i++) {
      const x = (i / 8) * w
      const h = 26 + ((i * 37) % 23)
      g.beginPath()
      g.moveTo(x - 11, y)
      g.lineTo(x, y - h)
      g.lineTo(x + 11, y)
      g.stroke()
      g.beginPath()
      g.moveTo(x - 8, y - h * 0.45)
      g.lineTo(x, y - h - 8)
      g.lineTo(x + 8, y - h * 0.45)
      g.stroke()
    }
  },
  mountain(g, w, y) {
    g.beginPath()
    g.moveTo(-10, y)
    ;[[0.12, 44], [0.26, 18], [0.45, 62], [0.6, 26], [0.78, 50], [1.05, 4]].forEach(([k, h]) => g.lineTo(k * w, y - h))
    g.stroke()
  },
  hill(g, w, y) {
    for (const [k, r] of [[0.2, 0.34], [0.72, 0.42]]) {
      g.beginPath()
      g.ellipse(w * k, y, w * r, 26, 0, Math.PI, TAU)
      g.stroke()
    }
  },
  dune(g, w, y) {
    g.beginPath()
    g.moveTo(0, y - 6)
    g.quadraticCurveTo(w * 0.3, y - 34, w * 0.55, y - 4)
    g.quadraticCurveTo(w * 0.8, y - 24, w, y - 8)
    g.stroke()
  },
  wet(g, w, y, c, t) {
    for (let i = 0; i < 5; i++) {
      g.beginPath()
      for (let x = 0; x <= w; x += 8) g.lineTo(x, y + 8 + i * 10 + Math.sin(x * 0.07 + t * 3 + i) * 1.8)
      g.stroke()
    }
  },
  walls(g, w, y) {
    g.beginPath()
    g.moveTo(0, y - 30)
    for (let x = 0; x < w; x += 16) {
      g.lineTo(x, y - 38)
      g.lineTo(x + 8, y - 38)
      g.lineTo(x + 8, y - 30)
      g.lineTo(x + 16, y - 30)
    }
    g.stroke()
  },
}

export const duelLength = (f) => (f.back || f.first ? 2.35 : 1.75)

export function drawDuel(ctx, W, H, f, t, sprites, names, topY) {
  const total = duelLength(f)
  const w = Math.min(560, W - 20)
  const h = clamp(H * 0.27, 170, 250)
  const inn = ease(t / 0.22) * (1 - ease((t - total + 0.2) / 0.2))
  if (inn <= 0) return
  const x0 = (W - w) / 2
  const y0 = topY
  const half = w / 2
  // who swings when
  const swings = []
  const A = { who: 0, at: f.first ? 1.12 : 0.4, on: !(f.first && f.ahp <= 0) }
  const D = { who: 1, at: f.first ? 0.4 : 1.12, on: f.back && !(!f.first && f.dhp <= 0) }
  if (A.on) swings.push(A)
  if (D.on) swings.push(D)
  const HIT = 0.26

  ctx.save()
  ctx.globalAlpha = inn
  ctx.fillStyle = 'rgba(2,5,12,.72)'
  ctx.fillRect(0, y0 - 10, W, h + 20)
  ctx.fillStyle = '#02050c'
  ctx.fillRect(x0, y0, w, h)
  for (const s of [0, 1]) {
    const u = s ? f.d : f.a
    const F = FACTIONS[names[s].f]
    const ter = f.ter[s]
    const post = f.out0[s]
    const [fill, line] = face(ter)
    const slide = (1 - inn) * (s ? 60 : -60)
    ctx.save()
    ctx.translate(x0 + s * half + slide, y0)
    ctx.beginPath()
    ctx.rect(s ? 2 : 0, 0, half - 2, h)
    ctx.clip()
    const g = ctx.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#02050c')
    g.addColorStop(0.55, mix(fill, '#02050c', 0.4))
    g.addColorStop(1, fill)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, half, h)
    const horizon = h * 0.52
    ctx.strokeStyle = line
    ctx.lineWidth = 1
    ctx.globalAlpha = inn * 0.4
    ctx.beginPath()
    ctx.moveTo(0, horizon)
    ctx.lineTo(half, horizon)
    ctx.stroke()
    if (post) GROUND.walls(ctx, half, horizon)
    else if (ter === 'river' || ter === 'water' || ter === 'marsh') GROUND.wet(ctx, half, horizon, line, t)
    else GROUND[ter]?.(ctx, half, horizon, line, t)
    ctx.globalAlpha = inn

    // the troop, thinning as it is hurt
    const mine = swings.find((q) => q.who === s)
    const theirs = swings.find((q) => q.who !== s)
    const after = s ? f.dhp : f.ahp
    const k = theirs ? ease((t - theirs.at - HIT) / 0.22) : 0
    const hp = u.hp + (after - u.hp) * k
    const lone = u.cls === 'champion' || u.cls === 'siege'
    const slots = lone ? 2 : u.cls === 'horse' || u.cls === 'scout' ? 3 : 5
    const was = Math.max(1, Math.ceil((u.hp / 100) * slots))
    const now = after <= 0 ? 0 : Math.max(1, Math.ceil((after / 100) * slots))
    const spr = sprites[s]
    const size = clamp(h / 150, 1.15, 1.6) * (lone ? 1.35 : slots === 3 ? 1.12 : 1)
    const spot = slots === 5 ? [[0.3, 0.7], [0.56, 0.7], [0.42, 0.83], [0.68, 0.83], [0.24, 0.92]] : slots === 3 ? [[0.36, 0.7], [0.62, 0.82], [0.3, 0.93]] : [[0.5, 0.78], [0.3, 0.93]]
    const range = Math.abs(f.a.x - f.d.x) + Math.abs(f.a.y - f.d.y) > 1 || ['archer', 'siege'].includes(u.cls)
    for (let i = was - 1; i >= 0; i--) {
      const gone = i >= now ? k : 0
      if (gone >= 1) continue
      const [px, py] = spot[i]
      let x = (s ? 1 - px : px) * half
      let y = py * h
      const dir = s ? -1 : 1
      let lunge = 0
      if (mine) {
        const q = (t - mine.at - i * 0.035) / 0.34
        if (q > 0 && q < 1) lunge = Math.sin(q * Math.PI)
      }
      if (lunge) x += dir * lunge * (range ? -6 : half * 0.24)
      else y += Math.sin(t * 7 + i * 1.7) * 0.8
      if (theirs) {
        const q = (t - theirs.at - HIT) / 0.2
        if (q > 0 && q < 1) x -= dir * Math.sin(q * Math.PI) * 7
      }
      ctx.globalAlpha = inn * (1 - gone)
      stamp(ctx, spr, x, y + gone * 8, size, !!s)
      if (gone > 0) {
        ctx.fillStyle = F.color
        for (let n = 0; n < 9; n++) {
          const a = n * 2.4 + i
          ctx.fillRect(x + Math.cos(a) * gone * 24, y - 16 * size + Math.sin(a) * gone * 18 - gone * 10, 2, 2)
        }
      }
    }
    ctx.globalAlpha = inn
    // name and health
    ctx.font = '11px "IBM Plex Mono", monospace'
    ctx.textAlign = s ? 'right' : 'left'
    ctx.textBaseline = 'alphabetic'
    const tx = s ? half - 12 : 12
    ctx.fillStyle = F.color
    ctx.fillText(names[s].name, tx, 20)
    const bw = half - 24
    ctx.fillStyle = 'rgba(183,236,255,.14)'
    ctx.fillRect(12, 28, bw, 3)
    ctx.fillStyle = F.color
    const fw = (bw * hp) / 100
    ctx.fillRect(s ? half - 12 - fw : 12, 28, fw, 3)
    ctx.font = '22px Silkscreen, monospace'
    ctx.fillStyle = '#e7f8ff'
    ctx.fillText(String(Math.round(hp)), tx, 54)
    const lost = u.hp - after
    if (theirs && k > 0 && lost > 0) {
      ctx.globalAlpha = inn * clamp(1.8 - (t - theirs.at - HIT) * 1.2, 0, 1)
      ctx.fillStyle = '#ff4fd8'
      ctx.textAlign = 'center'
      ctx.fillText(`-${lost}`, half / 2, h * 0.5 - k * 16)
    }
    // the blow landing
    if (theirs) {
      const q = (t - theirs.at - HIT) / 0.16
      if (q > 0 && q < 1) {
        ctx.globalAlpha = inn * (1 - q) * 0.3
        ctx.fillStyle = '#e7f8ff'
        ctx.fillRect(0, 0, half, h)
      }
    }
    ctx.restore()
  }
  // arrows and stones cross the divide
  for (const q of swings) {
    const u = q.who ? f.d : f.a
    if (!['archer', 'siege'].includes(u.cls) && Math.abs(f.a.x - f.d.x) + Math.abs(f.a.y - f.d.y) === 1) continue
    const p = (t - q.at - 0.06) / HIT
    if (p <= 0 || p >= 1) continue
    const F = FACTIONS[names[q.who].f]
    const dir = q.who ? -1 : 1
    const n = u.cls === 'siege' ? 3 : 7
    for (let i = 0; i < n; i++) {
      const pp = clamp(p * 1.15 - i * 0.02, 0, 1)
      const sx = x0 + half - dir * half * (0.55 - (i % 3) * 0.08)
      const ex = x0 + half + dir * half * (0.4 + (i % 4) * 0.08)
      const X = sx + (ex - sx) * pp
      const Y = y0 + h * (0.66 + (i % 3) * 0.06) - Math.sin(pp * Math.PI) * h * 0.34
      const slope = -Math.cos(pp * Math.PI) * 0.9
      ctx.globalAlpha = inn
      ctx.strokeStyle = '#e7f8ff'
      ctx.fillStyle = F.color
      if (u.cls === 'siege') {
        ctx.beginPath()
        ctx.arc(X, Y, 4, 0, TAU)
        ctx.fill()
      } else {
        ctx.lineWidth = 1.4
        ctx.beginPath()
        ctx.moveTo(X, Y)
        ctx.lineTo(X - dir * 12, Y - slope * 9)
        ctx.stroke()
      }
    }
  }
  ctx.globalAlpha = inn
  ctx.strokeStyle = 'rgba(183,236,255,.4)'
  ctx.lineWidth = 1
  ctx.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1)
  ctx.beginPath()
  ctx.moveTo(x0 + half + 8, y0)
  ctx.lineTo(x0 + half - 8, y0 + h)
  ctx.strokeStyle = '#e7f8ff'
  ctx.stroke()
  ctx.restore()
}
