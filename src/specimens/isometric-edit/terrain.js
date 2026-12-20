import * as THREE from 'three'

export const N = 20
export const S = 0.8
export const HALF = (N * S) / 2

export function rng(seed) {
  let a = seed >>> 0 || 1
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function noise2(seed) {
  const perm = new Uint8Array(512)
  const r = rng(seed ^ 0x9e3779b9)
  const p = [...Array(256).keys()]
  for (let i = 255; i > 0; i--) {
    const j = (r() * (i + 1)) | 0
    ;[p[i], p[j]] = [p[j], p[i]]
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255]
  const grad = (h, x, y) => {
    const g = h & 3
    return (g & 1 ? -x : x) + (g & 2 ? -y : y)
  }
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10)
  const one = (x, y) => {
    const xi = Math.floor(x) & 255
    const yi = Math.floor(y) & 255
    const xf = x - Math.floor(x)
    const yf = y - Math.floor(y)
    const u = fade(xf)
    const v = fade(yf)
    const aa = perm[perm[xi] + yi]
    const ab = perm[perm[xi] + yi + 1]
    const ba = perm[perm[xi + 1] + yi]
    const bb = perm[perm[xi + 1] + yi + 1]
    const x1 = grad(aa, xf, yf) + u * (grad(ba, xf - 1, yf) - grad(aa, xf, yf))
    const x2 = grad(ab, xf, yf - 1) + u * (grad(bb, xf - 1, yf - 1) - grad(ab, xf, yf - 1))
    return x1 + v * (x2 - x1)
  }
  return (x, y, oct = 3) => {
    let s = 0
    let amp = 1
    let f = 1
    let norm = 0
    for (let o = 0; o < oct; o++) {
      s += one(x * f, y * f) * amp
      norm += amp
      amp *= 0.5
      f *= 2
    }
    return s / norm
  }
}

export function cellCenter(i, j) {
  return { x: (i + 0.5) * S - HALF, z: (j + 0.5) * S - HALF }
}

export function cellAt(x, z) {
  const i = Math.floor((x + HALF) / S)
  const j = Math.floor((z + HALF) / S)
  if (i < 0 || j < 0 || i >= N || j >= N) return null
  return { i, j }
}

export function createGrid() {
  const cells = []
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      cells.push({ i, j, h: 0.2, type: 'grass', water: null, color: 0x2a5a36, tag: '' })
    }
  }
  const at = (i, j) => (i < 0 || j < 0 || i >= N || j >= N ? null : cells[j * N + i])
  return { cells, at }
}

// Geological bands keyed by absolute depth below the surface plane (y = 0).
export const STRATA = {
  forest: {
    lip: 0x2f6a3c,
    bands: [
      [9, 0x6c727c],
      [2.4, 0x585e68],
      [1.6, 0x5c4a3a],
      [0.8, 0x56402c],
      [0.0, 0x4b3220],
      [-0.55, 0x6a4428],
      [-0.95, 0x7b5a3a],
      [-1.5, 0x55504a],
      [-2.2, 0x34323a],
      [-9, 0x24232a],
    ],
    seam: 0.86,
  },
  city: {
    lip: 0x59606c,
    bands: [
      [0.0, 0x464c56],
      [-0.35, 0x2d343e],
      [-0.75, 0x5a4b3b],
      [-1.4, 0x4a4038],
      [-2.1, 0x2a2a30],
      [-9, 0x1d1d23],
    ],
    seam: 0.8,
  },
  space: {
    lip: 0x9a8a76,
    bands: [
      [9, 0xa58c72],
      [2.0, 0x8a6650],
      [1.5, 0x9b5a42],
      [1.0, 0x6e5a4c],
      [0.5, 0x84705a],
      [0.0, 0x7c6a56],
      [-0.5, 0x5f4d3e],
      [-1.0, 0x3a3440],
      [-1.45, 0x5d3c6e],
      [-1.7, 0x2f2a36],
      [-9, 0x1a1822],
    ],
    seam: 0.82,
  },
}

function bandFor(theme, y) {
  const bands = STRATA[theme].bands
  for (let k = 0; k < bands.length - 1; k++) {
    if (y > bands[k + 1][0]) return k
  }
  return bands.length - 1
}

const tmpC = new THREE.Color()

function pushQuad(pos, nor, col, a, b, c, d, n, color) {
  pos.push(...a, ...b, ...c, ...a, ...c, ...d)
  for (let k = 0; k < 6; k++) {
    nor.push(n[0], n[1], n[2])
    col.push(color.r, color.g, color.b)
  }
}

// Columns from a jagged underside up to each cell's height; cliff and rim faces
// are split at strata boundaries so every exposed side reads as layered earth.
export function meshTerrain(grid, theme, seed) {
  const r = rng(seed ^ 0x51ab)
  const nz = noise2(seed ^ 0x77)
  const pos = []
  const nor = []
  const col = []
  const bottom = new Float32Array(N * N)
  for (const c of grid.cells) {
    const edge = Math.min(c.i, c.j, N - 1 - c.i, N - 1 - c.j)
    const base = theme === 'city' ? -2.5 : -2.8
    bottom[c.j * N + c.i] = base - (edge === 0 ? (nz(c.i * 0.35, c.j * 0.35) + 0.6) * 0.9 + r() * 0.35 : 0)
  }
  const dirs = [
    [1, 0, [1, 0, 0]],
    [-1, 0, [-1, 0, 0]],
    [0, 1, [0, 0, 1]],
    [0, -1, [0, 0, -1]],
  ]
  const st = STRATA[theme]
  for (const c of grid.cells) {
    const x0 = c.i * S - HALF
    const z0 = c.j * S - HALF
    const x1 = x0 + S
    const z1 = z0 + S
    const top = c.h
    tmpC.setHex(c.color)
    const checker = (c.i + c.j) % 2 ? 1.0 : 0.93
    tmpC.multiplyScalar(checker * (0.96 + r() * 0.08))
    pushQuad(pos, nor, col, [x0, top, z0], [x0, top, z1], [x1, top, z1], [x1, top, z0], [0, 1, 0], tmpC.clone())
    for (const [di, dj, n] of dirs) {
      const nb = grid.at(c.i + di, c.j + dj)
      const lo = nb ? nb.h : bottom[c.j * N + c.i]
      if (lo >= top - 1e-4) continue
      const cuts = [top]
      const lipY = top - 0.12
      if (lipY > lo) cuts.push(lipY)
      for (const [y] of st.bands) if (y < lipY && y > lo) cuts.push(y)
      cuts.push(lo)
      for (let k = 0; k < cuts.length - 1; k++) {
        const ya = cuts[k]
        const yb = cuts[k + 1]
        const mid = (ya + yb) / 2
        if (k === 0 && lipY > lo) tmpC.setHex(c.water ? 0x30424c : st.lip)
        else tmpC.setHex(st.bands[bandFor(theme, mid)][1])
        const shade = (n[0] !== 0 ? 0.82 : 0.68) * (0.94 + r() * 0.1)
        tmpC.multiplyScalar(shade)
        let a
        let b
        let cc
        let d
        if (di === 1) {
          a = [x1, ya, z0]; b = [x1, ya, z1]; cc = [x1, yb, z1]; d = [x1, yb, z0]
        } else if (di === -1) {
          a = [x0, ya, z1]; b = [x0, ya, z0]; cc = [x0, yb, z0]; d = [x0, yb, z1]
        } else if (dj === 1) {
          a = [x1, ya, z1]; b = [x0, ya, z1]; cc = [x0, yb, z1]; d = [x1, yb, z1]
        } else {
          a = [x0, ya, z0]; b = [x1, ya, z0]; cc = [x1, yb, z0]; d = [x0, yb, z0]
        }
        pushQuad(pos, nor, col, a, b, cc, d, n, tmpC.clone())
        if (k > 0 && ya - yb > 0.2) {
          const seam = tmpC.clone().multiplyScalar(st.seam)
          const off = (p, yy) => [p[0] + n[0] * 0.004, yy, p[2] + n[2] * 0.004]
          pushQuad(pos, nor, col, off(a, ya), off(b, ya), off(cc, ya - 0.05), off(d, ya - 0.05), n, seam)
        }
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.computeBoundingSphere()
  return { geometry: g, bottom }
}

export function rimLines(grid) {
  const pts = []
  const y = (i, j) => grid.at(Math.min(N - 1, Math.max(0, i)), Math.min(N - 1, Math.max(0, j))).h + 0.015
  for (let i = 0; i < N; i++) {
    const xa = i * S - HALF
    const xb = xa + S
    pts.push(xa, y(i, 0), -HALF, xb, y(i, 0), -HALF)
    pts.push(xa, y(i, N - 1), HALF, xb, y(i, N - 1), HALF)
    pts.push(-HALF, y(0, i), xa, -HALF, y(0, i), xb)
    pts.push(HALF, y(N - 1, i), xa, HALF, y(N - 1, i), xb)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
  return g
}
