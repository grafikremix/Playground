// Honor Bound: every troop, tile and tower, drawn as neon line work and baked
// once into sprites. Origin is the ground under the thing; up is negative y.

import { FACTIONS } from './data.js'

export const HW = 32 // half a tile across
export const HH = 17 // half a tile down
const TAU = Math.PI * 2
const HI = '#e7f8ff'
const ICE = '#b7ecff'
const BG = '#02050c'

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
export function mix(a, b, t) {
  const A = hex(a)
  const B = hex(b)
  return `#${A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')}`
}

export function bake(w, h, ox, oy, scale, fn) {
  const c = document.createElement('canvas')
  c.width = Math.ceil(w * scale)
  c.height = Math.ceil(h * scale)
  const g = c.getContext('2d')
  g.scale(scale, scale)
  g.translate(ox, oy)
  g.lineJoin = g.lineCap = 'round'
  fn(g)
  return { c, w, h, ox, oy }
}
export function stamp(ctx, s, x, y, k = 1, flip = false) {
  if (!flip) ctx.drawImage(s.c, x - s.ox * k, y - s.oy * k, s.w * k, s.h * k)
  else {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(-1, 1)
    ctx.drawImage(s.c, -s.ox * k, -s.oy * k, s.w * k, s.h * k)
    ctx.restore()
  }
}

const shape = (g, pts, fill, line, lw = 1, open) => {
  g.beginPath()
  pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y))
  if (!open) g.closePath()
  if (fill) {
    g.fillStyle = fill
    g.fill()
  }
  if (line) {
    g.strokeStyle = line
    g.lineWidth = lw
    g.stroke()
  }
}
const seg = (g, line, lw, ...pts) => shape(g, pts, null, line, lw, true)
const disc = (g, x, y, rx, ry, fill, line, lw = 1, rot = 0) => {
  g.beginPath()
  g.ellipse(x, y, rx, ry, rot, 0, TAU)
  if (fill) {
    g.fillStyle = fill
    g.fill()
  }
  if (line) {
    g.strokeStyle = line
    g.lineWidth = lw
    g.stroke()
  }
}
const curve = (g, line, lw, a, c, b) => {
  g.beginPath()
  g.moveTo(...a)
  g.quadraticCurveTo(...c, ...b)
  g.strokeStyle = line
  g.lineWidth = lw
  g.stroke()
}

/* ---------- people ---------- */

const HATS = {
  japan(g, c, d, big) {
    shape(g, [[-6, -20.5], [-4.6, -24.5], [0, -26.5], [4.6, -24.5], [6, -20.5]], d, c)
    curve(g, HI, big ? 1.5 : 1.2, [-1, -25], [-5.5, -27], [-5.6, -32])
    curve(g, HI, big ? 1.5 : 1.2, [1, -25], [5.5, -27], [5.6, -32])
  },
  rome(g, c, d) {
    shape(g, [[-4.6, -21], [-4.2, -25], [0, -26.5], [4.2, -25], [4.6, -21]], d, HI)
    g.beginPath()
    g.moveTo(-6, -25)
    g.quadraticCurveTo(0, -33, 6, -25)
    g.quadraticCurveTo(0, -28, -6, -25)
    g.fillStyle = c
    g.fill()
  },
  britain(g, c, d) {
    shape(g, [[-4.4, -18.5], [-4.4, -25.5], [0, -27], [4.4, -25.5], [4.4, -18.5], [0, -17]], d, HI)
    seg(g, c, 1.4, [-2.8, -22.6], [4, -22.6])
    curve(g, c, 1.8, [0, -27], [-3, -33], [-8, -29])
  },
  persia(g, c, d) {
    shape(g, [[-4.2, -22], [-3.4, -29], [1, -31], [3.8, -28], [4.2, -22]], d, c)
    seg(g, HI, 1.6, [-4.6, -22.5], [4.6, -22.5])
    curve(g, c, 1.2, [-4, -22], [-7, -20], [-6.4, -16])
  },
  vikings(g, c, d) {
    shape(g, [[-4.6, -21], [-3.6, -25], [0, -27.5], [3.6, -25], [4.6, -21]], d, c)
    seg(g, c, 1.2, [1.4, -21], [1.4, -18.6])
    curve(g, HI, 1.6, [-4, -24], [-9, -25], [-8.4, -30.5])
    curve(g, HI, 1.6, [4, -24], [9, -25], [8.4, -30.5])
    shape(g, [[-2.6, -18.4], [3, -18.4], [0.4, -13.6]], c)
  },
  sparta(g, c, d) {
    g.beginPath()
    g.moveTo(5, -27)
    g.quadraticCurveTo(-2, -36, -9, -26)
    g.quadraticCurveTo(-10, -20, -8, -16)
    g.quadraticCurveTo(-6, -23, -3, -26)
    g.closePath()
    g.fillStyle = c
    g.fill()
    shape(g, [[-4.6, -18], [-4.6, -24.6], [0, -27], [4.6, -24.6], [4.8, -21.4], [2, -21], [3.2, -17.4]], d, HI)
  },
  mongols(g, c, d) {
    shape(g, [[-4, -24], [0, -32], [4, -24]], d, c)
    seg(g, HI, 2.6, [-4.8, -23.4], [4.8, -23.4])
    curve(g, c, 1.2, [0, -32], [-3, -35], [-6, -33])
  },
  monks(g, c, d, big, bare) {
    if (bare) {
      disc(g, 0, -22.4, 4, 4.2, d, HI)
      for (const x of [-1.6, 0.4, 2.4]) disc(g, x, -25, 0.5, 0.5, HI)
      if (big) shape(g, [[-2, -18.6], [3, -18.6], [1.6, -11], [-0.4, -11]], HI)
    } else shape(g, [[-9, -21.4], [0, -28.5], [9, -21.4]], d, c, 1.2)
  },
}

const SHIELDS = {
  rome: (g, c, d) => {
    shape(g, [[4, -18], [11, -17], [11, -5], [4, -4]], d, c, 1.2)
    disc(g, 7.5, -11, 1.6, 1.6, HI)
    seg(g, c, 0.8, [7.5, -16], [7.5, -6])
  },
  britain: (g, c, d) => {
    shape(g, [[3.6, -17], [10.6, -17], [10.4, -10], [7, -4], [3.8, -10]], d, HI, 1)
    seg(g, c, 1.5, [7, -16], [7, -6])
    seg(g, c, 1.5, [4.2, -12.6], [10, -12.6])
  },
  vikings: (g, c, d) => {
    disc(g, 7, -11, 5, 5.6, d, c, 1.3)
    disc(g, 7, -11, 1.3, 1.4, HI)
  },
  sparta: (g, c, d) => {
    disc(g, 6.6, -11, 5.8, 6.4, d, HI, 1.2)
    seg(g, c, 1.8, [3.8, -7.6], [6.6, -14.6], [9.4, -7.6])
  },
  persia: (g, c, d) => {
    disc(g, 7, -10.5, 3.8, 6.6, d, c, 1.2)
    seg(g, c, 0.7, [4.4, -13], [9.6, -13])
    seg(g, c, 0.7, [4.2, -9], [9.8, -9])
  },
  mongols: (g, c, d) => disc(g, 6, -12, 3.6, 3.8, d, c, 1.2),
}

function weapon(g, f, cls, c) {
  switch (cls) {
    case 'spear':
      seg(g, HI, 1.1, [-7.4, 1], [-7.4, -34])
      if (f === 'japan' || f === 'monks') curve(g, HI, 1.7, [-7.4, -33], [-6, -38], [-9, -40])
      else shape(g, [[-9, -34], [-7.4, -40], [-5.8, -34]], HI)
      break
    case 'archer':
      curve(g, HI, 1.5, [5, -26], [13.5, -15], [5, -4])
      seg(g, c, 0.6, [5, -26], [3, -15], [5, -4])
      seg(g, HI, 0.9, [0, -15], [11, -15])
      break
    case 'blade':
      if (f === 'vikings') {
        seg(g, HI, 1.2, [-7, -6], [-9, -26])
        shape(g, [[-9.4, -27], [-14, -29], [-15, -22], [-9, -22]], c, HI, 0.8)
      } else if (f === 'japan') curve(g, HI, 1.6, [-5, -13], [-11, -20], [-12, -31])
      else if (f === 'monks') {
        seg(g, HI, 1.3, [-6, -14], [-13, -20])
        seg(g, HI, 1.3, [6, -14], [13, -19])
        curve(g, c, 1, [13, -19], [17, -24], [13, -28])
      } else {
        seg(g, HI, 1.7, [-7, -13], [-10.6, -29])
        seg(g, c, 1.4, [-9.6, -14.6], [-5, -15.6])
      }
      break
    case 'horse':
      seg(g, HI, 1.2, [-9, -10], [15, -21])
      shape(g, [[13.4, -22], [20, -23.4], [14.6, -18.8]], HI)
      break
    case 'scout':
      seg(g, HI, 0.9, [-6, -8], [-6, -31])
      shape(g, [[-6, -31], [-16, -28.4], [-6, -25]], c)
      break
    case 'champion':
      if (f === 'japan') {
        curve(g, HI, 1.4, [-5, -13], [-12, -17], [-15, -25])
        curve(g, HI, 1.4, [5, -13], [12, -14], [16, -21])
      } else if (f === 'rome') {
        seg(g, HI, 1.2, [-8, 1], [-8, -34])
        shape(g, [[-10, -34], [-8, -42], [-6, -34]], HI)
      } else if (f === 'vikings') {
        seg(g, HI, 1.4, [-7, -4], [-10, -32])
        shape(g, [[-10.4, -34], [-17, -37], [-18, -26], [-9.6, -27]], c, HI, 0.9)
      } else if (f === 'sparta') {
        seg(g, HI, 1.3, [-10, -20], [16, -27])
        shape(g, [[14.6, -29], [23, -29], [15.6, -25]], HI)
      } else if (f === 'monks') {
        seg(g, HI, 1.8, [-13, -4], [12, -28])
        disc(g, -13, -4, 1.6, 1.6, c)
        disc(g, 12, -28, 1.6, 1.6, c)
      } else if (f === 'mongols') {
        curve(g, HI, 1.5, [6, -27], [15, -16], [6, -5])
        seg(g, HI, 0.9, [0, -16], [13, -16])
      } else {
        seg(g, HI, 1.6, [-9, -8], [20, -24])
        shape(g, [[14, -23.4], [6, -24], [12, -17.6]], c)
      }
      break
    default:
  }
}

function person(g, f, cls, c, seated) {
  const d = mix(c, BG, 0.8)
  const m = mix(c, BG, 0.55)
  const big = cls === 'champion'
  if (big || (f === 'sparta' && cls !== 'archer') || (f === 'rome' && cls === 'blade')) {
    shape(g, [[-4, -18], [3, -18], [-1, seated ? -7 : -1], [-12, seated ? -6 : -0.5]], m, c, 0.8)
  }
  const back = cls === 'spear' || cls === 'blade' || cls === 'scout'
  if (back) weapon(g, f, cls, c)
  if (!seated) {
    shape(g, [[-4.4, -9], [-5.4, 0], [-2, 0], [0, -6.5], [2.4, 0], [5.6, 0], [4.4, -9]], d, c, 1)
  }
  // robes for those who wear them, armour for those who do not
  if (f === 'monks' || f === 'persia' || (f === 'japan' && cls !== 'blade')) {
    shape(g, [[-4.6, -18.4], [4.6, -18.4], [6.8, seated ? -7 : -4], [-6.8, seated ? -7 : -4]], d, c, 1.1)
    seg(g, HI, 0.8, [-3, -18], [2.4, -11], [2.4, -5.5])
  } else {
    shape(g, [[-5.4, -18.4], [5.4, -18.4], [4.8, -8], [-4.8, -8]], d, c, 1.1)
    seg(g, c, 0.7, [-4.6, -14.6], [4.6, -14.6])
    seg(g, HI, 1, [-4.8, -10.6], [4.8, -10.6])
    if (f === 'japan') {
      shape(g, [[-9, -18], [-4.6, -19], [-5.4, -12]], m, c, 0.8)
      shape(g, [[9, -18], [4.6, -19], [5.4, -12]], m, c, 0.8)
    }
  }
  disc(g, 0, -21.6, 3.5, 3.8, mix(ICE, BG, 0.25))
  seg(g, BG, 1.1, [0.8, -21.6], [3, -21.6])
  if (big && f === 'japan') {
    shape(g, [[-4.6, -17.6], [-4.8, -24], [0, -27], [4.8, -24], [4.6, -17.6]], d, c)
    seg(g, HI, 1.6, [-0.6, -21.8], [3.8, -21.8])
    curve(g, c, 1.4, [-4, -22], [-10, -24], [-14, -20])
  } else HATS[f](g, c, d, big, f === 'monks' && (cls === 'blade' || big))
  const shield = SHIELDS[f]
  if (shield && ((cls === 'spear' || cls === 'blade') && !(f === 'vikings' && cls === 'blade') || (big && !seated && f !== 'vikings'))) shield(g, c, d)
  if (!back) weapon(g, f, cls, c)
}

function horse(g, c, heavy) {
  const d = mix(c, BG, 0.84)
  const line = heavy ? HI : ICE
  seg(g, line, 1.5, [-9, -9], [-11, -4], [-9, 0])
  seg(g, line, 1.5, [-6, -8], [-5, -3], [-7, 0])
  seg(g, line, 1.5, [7, -8], [10, -4], [8, 0])
  seg(g, line, 1.5, [10, -9], [14, -5], [13, -1])
  curve(g, c, 1.8, [-12, -14], [-18, -12], [-16, -5])
  shape(g, [[-12, -15], [-6, -16.4], [4, -15.6], [9, -18], [13, -25], [16, -27.6], [17, -25], [22, -20.4], [20.6, -18], [16, -19.4], [13.4, -12], [10, -8], [-9, -8], [-12.6, -11]], d, line, 1.2)
  curve(g, c, 1.8, [14, -26], [9.4, -22], [8.4, -17])
  disc(g, 17.6, -22.8, 0.7, 0.7, HI)
  if (heavy) {
    shape(g, [[-12.6, -14], [11, -14], [13, -5], [-13, -4.6]], mix(c, BG, 0.68), c, 1)
    for (let x = -9; x <= 9; x += 6) seg(g, c, 0.6, [x, -13], [x, -5.4])
  }
}

function elephant(g, c) {
  const d = mix(ICE, BG, 0.86)
  for (const x of [-13, -6, 6, 12]) shape(g, [[x - 2.8, -12], [x - 2.6, 0], [x + 2.6, 0], [x + 2.8, -12]], d, ICE, 1)
  shape(g, [[-17, -14], [-14, -24], [-4, -28], [8, -27], [15, -30], [22, -27], [24, -20], [20, -13], [12, -10], [-14, -9]], d, ICE, 1.3)
  curve(g, ICE, 3, [23, -21], [29, -14], [26, -3])
  curve(g, HI, 1.6, [21, -15], [27, -12], [30, -17])
  shape(g, [[13, -28], [8, -21], [12, -14], [17, -19]], mix(c, BG, 0.6), c, 1)
  disc(g, 20.4, -23.4, 0.9, 0.9, HI)
  shape(g, [[-13, -25.6], [6, -26.6], [7, -13], [-13.6, -13]], mix(c, BG, 0.66), c, 1)
  shape(g, [[-10, -26], [-11, -36], [5, -36], [4, -26]], mix(c, BG, 0.78), c, 1.2)
  seg(g, HI, 0.8, [-10.6, -31], [4.6, -31])
}

function ship(g, c) {
  const d = mix(c, BG, 0.8)
  seg(g, HI, 1.4, [0, -6], [0, -36])
  g.beginPath()
  g.moveTo(-13, -34)
  g.lineTo(13, -34)
  g.quadraticCurveTo(17, -23, 12, -13)
  g.lineTo(-12, -13)
  g.quadraticCurveTo(-8, -23, -13, -34)
  g.fillStyle = mix(c, BG, 0.62)
  g.fill()
  g.strokeStyle = c
  g.lineWidth = 1.2
  g.stroke()
  for (const x of [-7, 0, 7]) seg(g, c, 1, [x, -33], [x + 1.6, -14])
  g.beginPath()
  g.moveTo(-24, -16)
  g.quadraticCurveTo(-20, 0, -8, 1)
  g.lineTo(10, 1)
  g.quadraticCurveTo(21, 0, 25, -18)
  g.quadraticCurveTo(17, -8, 8, -7.4)
  g.lineTo(-10, -7.4)
  g.quadraticCurveTo(-18, -8, -24, -16)
  g.fillStyle = d
  g.fill()
  g.strokeStyle = HI
  g.stroke()
  shape(g, [[25, -18], [22.6, -23], [28, -24], [31, -20.4]], d, HI, 1.1)
  for (let x = -13; x <= 13; x += 6.5) disc(g, x, -5.4, 2.5, 2.7, d, c, 1)
}

function engine(g, art, c) {
  const d = mix(c, BG, 0.8)
  const wheel = (x, r = 5) => {
    disc(g, x, -r, r, r, d, ICE, 1.2)
    seg(g, ICE, 0.8, [x - r, -r], [x + r, -r])
    seg(g, ICE, 0.8, [x, -r * 2], [x, 0])
  }
  if (art === 'cannon') {
    shape(g, [[-15, -6], [8, -8], [10, -4], [-15, -2]], d, c, 1.1)
    shape(g, [[-13, -15], [16, -21], [18, -15], [-10, -8]], d, HI, 1.3)
    disc(g, 17, -18, 1.8, 3.2, BG, HI, 1.2, 0.2)
    wheel(-6)
    wheel(7)
  } else if (art === 'ballista') {
    shape(g, [[-14, -9], [12, -13], [12, -10], [-14, -5]], d, c, 1.1)
    curve(g, HI, 1.8, [4, -29], [16, -18], [10, 1])
    seg(g, c, 0.8, [4, -29], [-9, -11], [10, 1])
    seg(g, HI, 1.2, [-12, -10], [19, -15])
    shape(g, [[17, -17.4], [24, -16], [18, -12.4]], HI)
    wheel(-7)
    wheel(5, 4)
  } else if (art === 'cart') {
    shape(g, [[-13, -10], [9, -10], [15, -26], [-7, -26]], d, c, 1.2)
    for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) disc(g, -6 + j * 4.6 + i * 1.6, -13 - i * 4.4, 1, 1, i === 1 ? c : HI)
    for (let j = 0; j < 4; j++) seg(g, HI, 0.8, [0 + j * 4, -26], [4 + j * 4, -33])
    wheel(-6)
    wheel(8)
    seg(g, ICE, 1.2, [-13, -8], [-21, -3])
  } else {
    seg(g, c, 1.6, [-12, 0], [0, -21], [11, 0])
    seg(g, c, 1.2, [-15, 0], [15, 0])
    seg(g, c, 1, [-6, -10], [6, -10])
    seg(g, HI, 1.9, [11, -13], [-15, -36])
    shape(g, [[8, -14], [15, -14], [14, -5], [9, -5]], d, HI, 1.2)
    seg(g, HI, 0.8, [-15, -36], [-18, -26])
    disc(g, -18, -24.4, 2, 2, HI)
    disc(g, 0, -21, 1.6, 1.6, HI)
  }
}

export function drawTroop(g, f, cls, { afloat = false } = {}) {
  const F = FACTIONS[f]
  const u = F.units[cls]
  const c = F.color
  g.shadowColor = c
  g.shadowBlur = 5
  const mount = u.mount !== undefined ? u.mount : cls === 'scout' || cls === 'horse' ? 'horse' : null
  if (afloat && cls === 'champion' && f === 'vikings') ship(g, c)
  else if (cls === 'siege') engine(g, u.art, c)
  else if (mount === 'elephant') {
    elephant(g, c)
    g.save()
    g.translate(-3, -22)
    g.scale(0.72, 0.72)
    person(g, f, 'spear', c, true)
    g.restore()
  } else if (mount === 'horse') {
    horse(g, c, cls === 'champion' || (f === 'persia' && cls === 'horse'))
    g.save()
    g.translate(-1.5, -7.5)
    g.scale(0.86, 0.86)
    person(g, f, cls, c, true)
    g.restore()
  } else {
    const k = cls === 'champion' ? 1.12 : 1
    g.scale(k, k)
    person(g, f, cls, c, false)
  }
}

export const troopSprite = (f, cls, scale, opt) => bake(72, 60, 34, 54, scale, (g) => drawTroop(g, f, cls, opt))

/* ---------- land ---------- */

export const LIFT = { plain: 0, road: 0, bridge: -1, forest: 0, hill: 9, mountain: 4, river: -4, water: -6, marsh: -3, dune: 1 }

const FACE = {
  plain: ['#0a2530', '#2f7488'], road: ['#0a2530', '#2f7488'], bridge: ['#06233c', '#3f86b8'], forest: ['#082c2e', '#2f8a82'],
  hill: ['#123344', '#7fb6cc'], mountain: ['#122a3a', '#7fb6cc'], river: ['#07305a', '#3d9be0'], water: ['#051a3c', '#2561ac'],
  marsh: ['#12203a', '#6a62b8'], dune: ['#2b2413', '#a88a45'],
}
export const face = (t) => FACE[t]

const diamond = (g, y = 0, k = 1) => {
  g.beginPath()
  g.moveTo(0, y - HH * k)
  g.lineTo(HW * k, y)
  g.lineTo(0, y + HH * k)
  g.lineTo(-HW * k, y)
  g.closePath()
}

export function tileSprite(t, variant, scale, ice) {
  const frozen = ice && (t === 'river' || t === 'marsh')
  const [fill, line] = frozen ? ['#1d4a63', '#b7ecff'] : FACE[t]
  const lift = LIFT[t]
  let r = variant * 97 + 13
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647)
  return bake(68, 62, 34, 32, scale, (g) => {
    const y = -lift
    // the sides of the slab
    const deep = 11
    shape(g, [[-HW, y], [0, y + HH], [0, HH + deep], [-HW, deep]], mix(fill, BG, 0.55), mix(line, BG, 0.62), 0.6)
    shape(g, [[HW, y], [0, y + HH], [0, HH + deep], [HW, deep]], mix(fill, BG, 0.72), mix(line, BG, 0.7), 0.6)
    diamond(g, y)
    const grd = g.createLinearGradient(-20, y - HH, 20, y + HH)
    grd.addColorStop(0, mix(fill, line, 0.12))
    grd.addColorStop(1, mix(fill, BG, 0.25))
    g.fillStyle = grd
    g.fill()
    g.strokeStyle = line
    g.globalAlpha = 0.5
    g.lineWidth = 0.7
    g.stroke()
    g.globalAlpha = 1
    g.save()
    diamond(g, y, 0.92)
    g.clip()
    const spot = () => {
      const a = rnd() * 2 - 1
      const b = (rnd() * 2 - 1) * (1 - Math.abs(a))
      return [a * HW * 0.8, y + b * HH * 0.8]
    }
    if (t === 'plain' || t === 'road') {
      for (let i = 0; i < 5; i++) {
        const [x, v] = spot()
        g.globalAlpha = 0.5
        seg(g, line, 0.7, [x - 1.4, v - 2.6], [x, v], [x + 1.6, v - 2.2])
      }
    } else if (t === 'hill') {
      g.globalAlpha = 0.55
      for (const k of [0.72, 0.44]) {
        diamond(g, y - (1 - k) * 5, k)
        g.strokeStyle = line
        g.lineWidth = 0.7
        g.stroke()
      }
    } else if (t === 'dune') {
      g.globalAlpha = 0.6
      for (let i = -2; i <= 2; i++) curve(g, line, 0.8, [-26, y + i * 6 + rnd() * 3], [-4 + rnd() * 10, y + i * 6 - 6], [26, y + i * 6 + rnd() * 3])
    } else if (t === 'marsh') {
      for (let i = 0; i < 4; i++) {
        const [x, v] = spot()
        g.globalAlpha = 0.55
        disc(g, x, v, 5, 2, null, line, 0.7)
        seg(g, '#7dffea', 0.8, [x, v], [x + 0.6, v - 6])
        seg(g, '#7dffea', 0.8, [x + 2, v], [x + 3.4, v - 4.6])
      }
    } else if (frozen) {
      g.globalAlpha = 0.55
      for (let i = 0; i < 3; i++) {
        const a = spot()
        const b = spot()
        seg(g, HI, 0.6, a, [(a[0] + b[0]) / 2 + 3, (a[1] + b[1]) / 2 - 2], b)
      }
    }
    g.restore()
  })
}

export function treeSprite(variant, scale, season) {
  let r = variant * 131 + 7
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647)
  const col = season === 2 ? '#ff9a3a' : season === 3 ? '#b7ecff' : '#4fd6c4'
  return bake(68, 58, 34, 40, scale, (g) => {
    const spots = [[-13, -4], [4, -9], [15, -1], [-4, 3], [8, 7], [-17, 3]].slice(0, 5 + (variant % 2))
    spots.sort((a, b) => a[1] - b[1])
    g.shadowColor = col
    g.shadowBlur = 3
    for (const [x0, y0] of spots) {
      const x = x0 + rnd() * 4 - 2
      const h = 14 + rnd() * 8
      seg(g, mix(col, BG, 0.4), 1, [x, y0], [x, y0 - 4])
      for (let i = 0; i < 3; i++) {
        const b = y0 - 3 - i * h * 0.24
        const w = 6.4 - i * 1.6
        shape(g, [[x - w, b], [x, b - h * 0.48], [x + w, b], [x, b + 1.8]], mix(col, BG, 0.8), mix(col, BG, 0.18), 0.8)
      }
    }
  })
}

export function peakSprite(variant, scale) {
  return bake(76, 72, 38, 54, scale, (g) => {
    const s = variant % 2 ? -1 : 1
    g.scale(s, 1)
    g.shadowColor = ICE
    g.shadowBlur = 3
    const lit = '#1e4a62'
    const dim = '#091a26'
    const peak = (x, y, w, h) => {
      const tip = [x + w * 0.06, y - h]
      shape(g, [tip, [x - w, y - 2], [x - w * 0.1, y + w * 0.42]], lit, ICE, 0.9)
      shape(g, [tip, [x + w, y - 2], [x - w * 0.1, y + w * 0.42]], dim, '#7fb6cc', 0.8)
      shape(g, [tip, [x - w * 0.3, y - h * 0.68], [x - w * 0.1, y - h * 0.6], [x + w * 0.04, y - h * 0.72], [x + w * 0.3, y - h * 0.7]], HI)
    }
    peak(9, -8, 15, 26 + variant * 2)
    peak(-10, -4, 17, 36 - variant * 2)
    peak(6, 5, 12, 15)
  })
}

export function outpostSprite(type, color, scale) {
  const c = color || ICE
  const d = mix(c, BG, 0.82)
  const m = mix(c, BG, 0.62)
  return bake(76, 80, 38, 60, scale, (g) => {
    g.shadowColor = c
    g.shadowBlur = 5
    const box = (x, y, w, h, roof) => {
      shape(g, [[x - w, y - w * 0.5], [x, y], [x, y - h], [x - w, y - h - w * 0.5]], m, c, 1)
      shape(g, [[x + w, y - w * 0.5], [x, y], [x, y - h], [x + w, y - h - w * 0.5]], d, c, 1)
      if (roof) {
        shape(g, [[x - w - 1.6, y - h - w * 0.5], [x, y - h + 1], [x + w * 0.1, y - h - roof - w * 0.5]], mix(c, BG, 0.42), HI, 0.9)
        shape(g, [[x + w + 1.6, y - h - w * 0.5], [x, y - h + 1], [x + w * 0.1, y - h - roof - w * 0.5]], m, HI, 0.9)
      } else shape(g, [[x, y - h], [x + w, y - h - w * 0.5], [x, y - h - w], [x - w, y - h - w * 0.5]], mix(c, BG, 0.5), HI, 0.9)
    }
    if (type === 'village') {
      box(-12, -5, 8, 7, 9)
      box(10, -8, 7, 6, 8)
      box(0, 7, 8, 7, 9)
      disc(g, 3, 1.4, 0.9, 1.4, HI)
    } else if (type === 'fort') {
      box(-17, 0, 6, 15)
      box(17, 0, 6, 15)
      box(0, -8, 11, 24)
      box(0, 8, 7, 13)
      for (const x of [-9, -3, 3, 9]) seg(g, HI, 1.6, [x, -36 - (Math.abs(x) < 5 ? -3 : 2)], [x, -39 - (Math.abs(x) < 5 ? -3 : 2)])
      shape(g, [[1.4, 5], [1.4, -1], [4.6, -2.6], [4.6, 3.4]], HI)
    } else if (type === 'mine') {
      shape(g, [[-20, 1], [-9, -19], [2, -13], [9, -21], [21, 0], [2, 9]], d, c, 1.1)
      shape(g, [[-7, 4], [-6, -7], [3, -8], [5, 5]], BG, HI, 1.2)
      for (const [x, y, h] of [[13, 3, 11], [17, 0, 7], [-15, 4, 8]]) shape(g, [[x - 2.4, y], [x - 2.4, y - h * 0.6], [x, y - h], [x + 2.4, y - h * 0.6], [x + 2.4, y]], '#5a4a1a', '#ffe08a', 1)
    } else {
      disc(g, 0, 0, 18, 9, d, c, 1)
      disc(g, 0, -2, 12, 6, m, c, 0.8)
      seg(g, c, 2.4, [-9, -2], [-8, -26])
      seg(g, c, 2.4, [9, -2], [8, -26])
      curve(g, HI, 2.4, [-14, -29], [0, -25.6], [14, -29])
      seg(g, c, 1.6, [-10, -21.6], [10, -21.6])
      disc(g, 0, -11, 2.8, 2.8, HI)
    }
  })
}

/* ---------- interface marks ---------- */

export function emblem(g, f, r = 20) {
  // a faction's mark, centred on 0,0
  const c = FACTIONS[f].color
  g.lineJoin = g.lineCap = 'round'
  g.scale(r / 20, r / 20)
  g.shadowColor = c
  g.shadowBlur = 8
  switch (f) {
    case 'japan':
      for (let i = 0; i < 3; i++) {
        g.save()
        g.rotate((i * TAU) / 3)
        shape(g, [[0, -2], [-6, -8], [0, -17], [6, -8]], mix(c, BG, 0.5), c, 1.4)
        g.restore()
      }
      break
    case 'rome':
      seg(g, c, 1.8, [0, 17], [0, -6])
      shape(g, [[0, -4], [-17, -13], [-13, -4], [-5, 2], [0, 5], [5, 2], [13, -4], [17, -13]], mix(c, BG, 0.5), c, 1.4)
      disc(g, 0, -10, 3, 3, HI)
      seg(g, c, 1.8, [-7, 10], [7, 10])
      break
    case 'britain':
      shape(g, [[-13, -15], [13, -15], [13, 0], [0, 17], [-13, 0]], mix(c, BG, 0.6), c, 1.6)
      seg(g, HI, 3, [0, -14], [0, 14])
      seg(g, HI, 3, [-12, -4], [12, -4])
      break
    case 'persia':
      disc(g, 0, -2, 6.4, 6.4, mix(c, BG, 0.5), c, 1.4)
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU
        seg(g, c, 1.5, [Math.cos(a) * 9, -2 + Math.sin(a) * 9], [Math.cos(a) * 13, -2 + Math.sin(a) * 13])
      }
      curve(g, HI, 2, [-18, 8], [0, 22], [18, 8])
      break
    case 'vikings':
      curve(g, HI, 2, [-16, 6], [0, 20], [16, 2])
      curve(g, HI, 2, [16, 2], [19, -8], [12, -12])
      seg(g, c, 1.8, [0, 12], [0, -16])
      shape(g, [[-11, -14], [11, -14], [9, 2], [-9, 2]], mix(c, BG, 0.5), c, 1.4)
      seg(g, c, 1.2, [-3.6, -13], [-3, 1])
      seg(g, c, 1.2, [3.6, -13], [3, 1])
      break
    case 'sparta':
      disc(g, 0, 0, 16.4, 16.4, mix(c, BG, 0.65), c, 1.8)
      seg(g, HI, 3.4, [-8.6, 9], [0, -10], [8.6, 9])
      break
    case 'mongols':
      seg(g, c, 1.8, [-1, 18], [-1, -16])
      curve(g, HI, 1.8, [6, -17], [21, 0], [6, 17])
      seg(g, c, 1, [6, -17], [-3, 0], [6, 17])
      seg(g, HI, 1.4, [-13, 0], [14, 0])
      shape(g, [[13, -3], [19, 0], [13, 3]], HI)
      break
    default:
      disc(g, 0, 0, 16, 16, mix(c, BG, 0.65), c, 1.6)
      g.beginPath()
      g.arc(0, 0, 16, -Math.PI / 2, Math.PI / 2)
      g.arc(0, 8, 8, Math.PI / 2, -Math.PI / 2, true)
      g.arc(0, -8, 8, Math.PI / 2, -Math.PI / 2)
      g.fillStyle = c
      g.fill()
      disc(g, 0, 8, 2.2, 2.2, c)
      disc(g, 0, -8, 2.2, 2.2, BG)
  }
}
