import * as THREE from 'three'
import { N, S, cellCenter } from './terrain.js'
import { creature, placeAt, cellOf, heightAt, randomCell, jitterIn, clampWorld } from './kit.js'

export const FOREST_ARCH = ['mountain', 'river', 'lakes']
export const FOREST_NAMES = { mountain: 'Mountain Scape', river: 'River Valley', lakes: 'Twin Lakes' }

const q = (v, step = 0.2) => Math.round(v / step) * step

const COL = {
  grass: 0x2f603b,
  meadow: 0x47703a,
  alpine: 0x3b5a46,
  rock: 0x5d6670,
  snow: 0xb9ccd8,
  sand: 0x7a6f52,
  bed: 0x1f3c48,
}

export function shapeForest({ grid, rand, nz, archetype }) {
  for (const c of grid.cells) {
    const base = 0.3 + (nz(c.i * 0.17, c.j * 0.17) + 0.5) * 0.5
    c.h = base
    c.type = nz(c.i * 0.21 + 31, c.j * 0.21 + 9) > 0.18 ? 'meadow' : 'grass'
  }
  if (archetype === 'mountain') {
    const cx = rand() < 0.5 ? 4.5 : 15.5
    const cz = rand() < 0.5 ? 4.5 : 15.5
    for (const c of grid.cells) {
      const d = Math.hypot(c.i - cx, c.j - cz)
      const m = Math.max(0, 1 - d / 8.8)
      const ridge = 1 - Math.abs(nz(c.i * 0.24 + 7, c.j * 0.24 + 3)) * 2.2
      c.h += Math.pow(m, 1.45) * 3.9 + m * ridge * 0.8
    }
    let i = Math.round(cx + (cx < 10 ? 2 : -2))
    let j = Math.round(cz + (cz < 10 ? 2 : -2))
    const si = cx < 10 ? 1 : -1
    const sj = cz < 10 ? 1 : -1
    const stream = []
    for (let k = 0; k < 16; k++) {
      const c = grid.at(i, j)
      if (!c) break
      stream.push(c)
      if (c.h < 0.75 && k > 3) break
      const a = grid.at(i + si, j)
      const b = grid.at(i, j + sj)
      if (a && (!b || a.h < b.h || rand() < 0.3)) i += si
      else j += sj
    }
    for (const c of stream) {
      c.h = q(c.h) - 0.1
      c.water = c.h + 0.06
      c.type = 'bed'
      c.tag = 'stream'
    }
    const end = stream[stream.length - 1]
    if (end) {
      for (const c of grid.cells) {
        const d = Math.hypot(c.i - end.i - si * 1.2, c.j - end.j - sj * 1.2)
        if (d < 2.1) {
          c.h = 0
          c.water = 0.12
          c.type = 'bed'
          c.tag = 'pool'
        }
      }
    }
    grid.stream = stream
  } else if (archetype === 'river') {
    const axis = rand() < 0.5 ? 'x' : 'z'
    const p1 = rand() * 6
    const p2 = rand() * 6
    grid.riverAxis = axis
    grid.riverCenter = (t) => N / 2 + Math.sin(t * 0.33 + p1) * 3.1 + Math.sin(t * 0.8 + p2) * 1.0
    for (const c of grid.cells) {
      const t = axis === 'x' ? c.i : c.j
      const cross = axis === 'x' ? c.j : c.i
      const d = Math.abs(cross + 0.5 - grid.riverCenter(t + 0.5))
      if (d < 1.3) {
        c.h = -0.2
        c.water = 0.08
        c.type = 'bed'
        c.tag = 'river'
      } else if (d < 2.2) {
        c.h = Math.min(c.h, 0.3)
        c.type = 'sand'
      } else {
        c.h += (nz(c.i * 0.3 + 70, c.j * 0.3) + 0.4) * 0.5
      }
    }
  } else {
    const a = { i: 4 + rand() * 4, j: 4 + rand() * 4, r: 2.4 + rand() * 0.8 }
    const b = { i: 12 + rand() * 4, j: 12 + rand() * 4, r: 2.2 + rand() * 0.9 }
    if (rand() < 0.5) [a.i, b.i] = [b.i, a.i]
    for (const c of grid.cells) {
      for (const L of [a, b]) {
        const wob = nz(c.i * 0.5 + L.i, c.j * 0.5) * 0.9
        const d = Math.hypot(c.i + 0.5 - L.i, c.j + 0.5 - L.j)
        if (d < L.r + wob) {
          c.h = -0.25
          c.water = 0.06
          c.type = 'bed'
          c.tag = 'lake'
        } else if (d < L.r + wob + 1 && c.water == null) {
          c.h = Math.min(c.h, 0.3)
          c.type = 'sand'
        }
      }
    }
    const hill = { i: rand() < 0.5 ? 3 : 16, j: rand() < 0.5 ? 16 : 3 }
    for (const c of grid.cells) {
      if (c.water != null) continue
      const d = Math.hypot(c.i - hill.i, c.j - hill.j)
      c.h += Math.max(0, 1 - d / 4.5) * 1.3
    }
    grid.lakes = [a, b]
  }
  for (const c of grid.cells) {
    if (c.water == null) c.h = Math.max(0.2, q(c.h))
    if (c.type !== 'bed' && c.type !== 'sand') {
      if (c.h > 3.2) c.type = 'snow'
      else if (c.h > 2.1) c.type = 'rock'
      else if (c.h > 1.3) c.type = 'alpine'
    }
    c.color = COL[c.type] || COL.grass
  }
  for (const c of grid.cells) {
    c.shore = c.water == null && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([di, dj]) => grid.at(c.i + di, c.j + dj)?.water != null)
  }
}

function waterMesh(kit, grid, parent, color = 0x2f86ad) {
  const pos = []
  for (const c of grid.cells) {
    if (c.water == null) continue
    const p = cellCenter(c.i, c.j)
    const x0 = p.x - S / 2
    const z0 = p.z - S / 2
    const y = c.water
    pos.push(x0, y, z0, x0, y, z0 + S, x0 + S, y, z0 + S, x0, y, z0, x0 + S, y, z0 + S, x0 + S, y, z0)
  }
  if (!pos.length) return null
  const g = kit.track(new THREE.BufferGeometry())
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  const m = kit.mat(color, { transparent: true, opacity: 0.8, emissive: 0x0d3a52, emissiveIntensity: 0.6, depthWrite: false })
  const mesh = new THREE.Mesh(g, m)
  mesh.renderOrder = 2
  parent.add(mesh)
  return mesh
}

function leggy(kit, { body, color, legH = 0.12, head = true, scale = 1, tail = null, antlers = false, ears = false }) {
  const g = new THREE.Group()
  const m = kit.mat(color)
  const [bw, bh, bd] = body
  kit.mesh(kit.box(bw, bh, bd), m, 0, legH + bh / 2, 0, g)
  if (legH > 0) {
    const lg = kit.box(0.03, legH, 0.03)
    for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) kit.mesh(lg, m, (lx * bw) / 2.6, legH / 2, (lz * bd) / 2.4, g)
  }
  if (head) {
    const hd = kit.mesh(kit.box(bw * 0.55, bh * 0.75, bw * 0.55), m, 0, legH + bh * 1.05, bd / 2 + bw * 0.15, g)
    if (antlers) {
      const am = kit.mat(0xcab79a)
      kit.mesh(kit.box(0.012, 0.12, 0.012), am, -0.04, 0.1, 0, hd).rotation.z = 0.4
      kit.mesh(kit.box(0.012, 0.12, 0.012), am, 0.04, 0.1, 0, hd).rotation.z = -0.4
    }
    if (ears) {
      kit.mesh(kit.box(0.02, 0.09, 0.015), m, -0.025, 0.07, 0, hd)
      kit.mesh(kit.box(0.02, 0.09, 0.015), m, 0.025, 0.07, 0, hd)
    }
    kit.mesh(kit.box(0.012, 0.012, 0.01), kit.basic(0x0a0c10), 0.03, 0.01, bw * 0.28, hd)
    kit.mesh(kit.box(0.012, 0.012, 0.01), kit.basic(0x0a0c10), -0.03, 0.01, bw * 0.28, hd)
  }
  if (tail) kit.mesh(kit.box(tail[0], tail[1], tail[2]), kit.mat(tail[3]), 0, legH + bh * 0.7, -bd / 2 - tail[2] / 2, g)
  g.scale.setScalar(scale)
  return g
}

export function birdMesh(kit, color = 0xc8dce8) {
  const g = new THREE.Group()
  const m = kit.mat(color, { emissive: 0x1d3440, emissiveIntensity: 0.4 })
  kit.mesh(kit.box(0.06, 0.05, 0.14), m, 0, 0, 0, g)
  kit.mesh(kit.box(0.04, 0.04, 0.04), m, 0, 0.03, 0.08, g)
  kit.mesh(kit.box(0.015, 0.01, 0.03), kit.basic(0xf2c14e), 0, 0.03, 0.115, g)
  const wing = kit.box(0.14, 0.01, 0.07)
  const l = new THREE.Group()
  const r = new THREE.Group()
  kit.mesh(wing, m, -0.07, 0, 0, l)
  kit.mesh(wing, m, 0.07, 0, 0, r)
  l.position.x = -0.02
  r.position.x = 0.02
  g.add(l, r)
  return { g, wings: [l, r] }
}

function fishMesh(kit) {
  const g = new THREE.Group()
  const m = kit.mat(0xe0a050, { emissive: 0x6a3a10, emissiveIntensity: 0.5 })
  kit.mesh(kit.box(0.05, 0.05, 0.16), m, 0, 0, 0, g)
  const tail = kit.mesh(kit.box(0.01, 0.06, 0.05), m, 0, 0, -0.1, g)
  tail.rotation.x = 0.3
  return g
}

function frogMesh(kit) {
  const g = new THREE.Group()
  const m = kit.mat(0x5fae4a, { emissive: 0x1a3a12, emissiveIntensity: 0.4 })
  kit.mesh(kit.box(0.1, 0.05, 0.1), m, 0, 0.03, 0, g)
  const eye = kit.mat(0xe8f0a0)
  kit.mesh(kit.box(0.025, 0.025, 0.025), eye, -0.03, 0.065, 0.035, g)
  kit.mesh(kit.box(0.025, 0.025, 0.025), eye, 0.03, 0.065, 0.035, g)
  return g
}

export function decorateForest(ctx) {
  const { kit, grid, rand, nz, archetype, root, near, close, rings, growth } = ctx
  const water = waterMesh(kit, grid, root)
  const land = (c) => c && c.water == null
  const creatures = []
  const perches = []

  // Trees: pines climb the slopes, broadleaf crowds the lowland.
  const trunks = []
  const pineLo = []
  const pineHi = []
  const broad = []
  const greens = [0x1f4f35, 0x285c3a, 0x2f6a44, 0x37703d, 0x23563f]
  const treeSpots = []
  for (const c of grid.cells) {
    if (!land(c) || c.type === 'snow' || c.type === 'sand') continue
    const dens = nz(c.i * 0.23 + 40, c.j * 0.23 + 40) + (archetype === 'lakes' ? -0.05 : 0.08) + (c.type === 'meadow' ? -0.35 : 0) + (c.type === 'rock' ? -0.25 : 0)
    const count = dens > 0.12 ? 2 : dens > -0.08 ? 1 : rand() < 0.08 ? 1 : 0
    for (let k = 0; k < count; k++) {
      const p = jitterIn(c, rand, 0.12)
      const pine = c.h > 1.2 || c.type === 'rock' || rand() < (archetype === 'mountain' ? 0.6 : 0.32)
      const s = 0.75 + rand() * 0.6
      const y = c.h
      trunks.push({ x: p.x, y: y + 0.17 * s, z: p.z, s })
      const color = rand() < 0.04 ? 0x7a5a2a : greens[(rand() * greens.length) | 0]
      if (pine) {
        pineLo.push({ x: p.x, y: y + 0.48 * s, z: p.z, s, color, ry: rand() * 6 })
        pineHi.push({ x: p.x, y: y + 0.82 * s, z: p.z, s, color, ry: rand() * 6 })
        perches.push({ x: p.x, y: y + 1.05 * s, z: p.z })
      } else {
        broad.push({ x: p.x, y: y + 0.62 * s, z: p.z, s, color, ry: rand() * 6 })
        perches.push({ x: p.x, y: y + 0.92 * s, z: p.z })
      }
      treeSpots.push({ x: p.x, y, z: p.z, s, pine })
    }
  }
  kit.instanced(kit.cached('trunk', () => new THREE.CylinderGeometry(0.035, 0.055, 0.34, 5)), kit.mat(0x3a2818), trunks, root)
  const sway = kit.swayMat(0xffffff, { emissive: 0x06140c, emissiveIntensity: 0.5 }, 0.035)
  kit.instanced(kit.cached('pineLo', () => new THREE.ConeGeometry(0.3, 0.55, 7)), sway, pineLo, root)
  kit.instanced(kit.cached('pineHi', () => new THREE.ConeGeometry(0.2, 0.42, 7)), sway, pineHi, root)
  kit.instanced(kit.cached('broad', () => new THREE.IcosahedronGeometry(0.3, 0)), sway, broad, root)

  const rocks = []
  const wetRocks = []
  for (let k = 0; k < 46; k++) {
    const c = grid.cells[(rand() * grid.cells.length) | 0]
    const p = jitterIn(c, rand)
    const s = 0.08 + rand() * 0.16
    const it = { x: p.x, y: (c.water ?? c.h) + s * 0.3, z: p.z, s, ry: rand() * 6, color: c.type === 'snow' ? 0x9aaab6 : 0x5a626c }
    if (c.water != null) {
      if (wetRocks.length < 10) wetRocks.push(it)
      else continue
    }
    rocks.push(it)
  }
  kit.instanced(kit.cached('rock', () => new THREE.DodecahedronGeometry(1, 0)), kit.mat(0xffffff), rocks, root)

  const flowers = []
  const flowerCols = [0xffc6dd, 0xfff0a0, 0xb7ecff, 0xd8b6ff, 0xffffff]
  for (const c of grid.cells) {
    if (!land(c) || (c.type !== 'meadow' && rand() > 0.12)) continue
    const n = c.type === 'meadow' ? 5 : 1
    for (let k = 0; k < n; k++) {
      const p = jitterIn(c, rand, 0.05)
      flowers.push({ x: p.x, y: c.h + 0.03, z: p.z, s: 1, color: flowerCols[(rand() * flowerCols.length) | 0] })
    }
  }
  kit.instanced(kit.box(0.045, 0.05, 0.045), kit.mat(0xffffff, { emissive: 0x262030, emissiveIntensity: 0.6 }), flowers, root)

  // Waterfall sheets wherever the stream steps down.
  const drops = []
  if (grid.stream) {
    const st = grid.stream
    for (let k = 0; k < st.length - 1; k++) {
      const a = st[k]
      const b = st[k + 1]
      if (a.water - b.water < 0.25) continue
      const pa = cellCenter(a.i, a.j)
      const pb = cellCenter(b.i, b.j)
      const mx = (pa.x + pb.x) / 2
      const mz = (pa.z + pb.z) / 2
      const hgt = a.water - b.water
      const sheet = kit.mesh(kit.box(b.i !== a.i ? 0.03 : S * 0.7, hgt, b.j !== a.j ? 0.03 : S * 0.7), kit.mat(0xbfe8ff, { transparent: true, opacity: 0.55, emissive: 0x4a9ac0, emissiveIntensity: 0.5 }), mx, b.water + hgt / 2, mz, root)
      sheet.renderOrder = 3
      for (let d = 0; d < 6; d++) {
        const m = kit.mesh(kit.box(0.04, 0.14, 0.04), kit.mat(0xe8f8ff, { emissive: 0x9ad8f0, emissiveIntensity: 0.8 }), mx + (rand() - 0.5) * 0.4 * (b.i === a.i ? 1 : 0), b.water, mz + (rand() - 0.5) * 0.4 * (b.j === a.j ? 1 : 0), root)
        drops.push({ m, top: a.water, bot: b.water, t: rand() })
      }
    }
  }

  // River crossings.
  if (archetype === 'river') {
    const t = 5 + ((rand() * 10) | 0)
    const plank = kit.mat(0x6a4a2c)
    for (let k = -3; k <= 3; k++) {
      const cross = grid.riverCenter(t + 0.5) + k * 0.5
      const p = grid.riverAxis === 'x' ? cellCenter(t, 0) : cellCenter(0, t)
      const along = grid.riverAxis === 'x' ? p.x : p.z
      const c = (cross - N / 2) * S
      const x = grid.riverAxis === 'x' ? along : c
      const z = grid.riverAxis === 'x' ? c : along
      kit.mesh(kit.box(grid.riverAxis === 'x' ? 0.55 : 0.36, 0.05, grid.riverAxis === 'x' ? 0.36 : 0.55), plank, x, 0.32, z, root)
    }
  }

  const cabinSpot = randomCell(grid, rand, (c) => land(c) && c.type === 'meadow' && c.h < 1)
  let fire = null
  if (cabinSpot) {
    const p = cellCenter(cabinSpot.i, cabinSpot.j)
    const cabin = new THREE.Group()
    cabin.position.set(p.x, cabinSpot.h, p.z)
    kit.mesh(kit.box(0.5, 0.3, 0.38), kit.mat(0x5a3a22), 0, 0.15, 0, cabin)
    const roof = kit.mesh(kit.cached('roof', () => new THREE.ConeGeometry(0.42, 0.25, 4)), kit.mat(0x2b2f36), 0, 0.42, 0, cabin)
    roof.rotation.y = Math.PI / 4
    kit.mesh(kit.box(0.1, 0.08, 0.01), kit.basic(0xffc46a), 0.1, 0.17, 0.195, cabin)
    root.add(cabin)
    fire = kit.mesh(kit.box(0.08, 0.08, 0.08), kit.lod('near', 0xff8a3a, { emissive: 0xff6a1a, emissiveIntensity: 1.2 }), p.x + 0.45, cabinSpot.h + 0.04, p.z + 0.2, near)
  }

  // Near layer: forest-floor life only visible once you lean in.
  const fern = []
  const shroomStem = []
  const shroomCap = []
  const pebbles = []
  const tufts = []
  for (const t of treeSpots) {
    if (rand() < 0.55) fern.push({ x: t.x + (rand() - 0.5) * 0.35, y: t.y + 0.04, z: t.z + (rand() - 0.5) * 0.35, s: 0.7 + rand() * 0.6, sy: 0.6, ry: rand() * 6 })
    if (rand() < 0.3) {
      const x = t.x + (rand() - 0.5) * 0.3
      const z = t.z + (rand() - 0.5) * 0.3
      shroomStem.push({ x, y: t.y + 0.025, z, s: 1 })
      shroomCap.push({ x, y: t.y + 0.06, z, s: 1, color: rand() < 0.6 ? 0xd2423a : 0xe8d2b0 })
    }
  }
  for (const c of grid.cells) {
    if (c.shore) {
      for (let k = 0; k < 3; k++) {
        const p = jitterIn(c, rand, 0.05)
        pebbles.push({ x: p.x, y: c.h + 0.015, z: p.z, s: 0.6 + rand(), ry: rand() * 6, color: rand() < 0.5 ? 0x8a8f96 : 0x6e737a })
      }
    }
    if (land(c) && (c.type === 'grass' || c.type === 'meadow') && rand() < 0.7) {
      const p = jitterIn(c, rand, 0.05)
      tufts.push({ x: p.x, y: c.h + 0.04, z: p.z, s: 0.8 + rand() * 0.6, color: rand() < 0.5 ? 0x4c8a48 : 0x3a7a44 })
    }
  }
  kit.instanced(kit.cached('fern', () => new THREE.ConeGeometry(0.09, 0.14, 5)), kit.lod('near', 0x3f8a4c), fern, near)
  kit.instanced(kit.cached('stem', () => new THREE.CylinderGeometry(0.012, 0.016, 0.05, 5)), kit.lod('near', 0xeee4d0), shroomStem, near)
  kit.instanced(kit.cached('cap', () => new THREE.SphereGeometry(0.035, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2)), kit.lod('near', 0xffffff, { emissive: 0x200808, emissiveIntensity: 0.5 }), shroomCap, near)
  kit.instanced(kit.box(0.04, 0.02, 0.03), kit.lod('near', 0xffffff), pebbles, near)
  kit.instanced(kit.cached('tuft', () => new THREE.ConeGeometry(0.025, 0.08, 4)), kit.lod('near', 0xffffff), tufts, near)

  const flies = 70
  const flyPos = new Float32Array(flies * 3)
  const flySeed = []
  for (let k = 0; k < flies; k++) {
    const c = randomCell(grid, rand, (cc) => land(cc) && cc.h < 2) || grid.cells[0]
    const p = jitterIn(c, rand, 0)
    flySeed.push({ x: p.x, y: c.h + 0.25 + rand() * 0.4, z: p.z, ph: rand() * 6, sp: 0.4 + rand() * 0.6 })
  }
  const flyGeo = kit.track(new THREE.BufferGeometry())
  flyGeo.setAttribute('position', new THREE.BufferAttribute(flyPos, 3))
  const flyMat = new THREE.PointsMaterial({ color: 0xe6ff9a, size: 4, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
  flyMat.userData.base = 0.95
  ctx.registerLod('near', flyMat)
  near.add(new THREE.Points(flyGeo, flyMat))

  const butterflies = []
  for (let k = 0; k < 8; k++) {
    const c = randomCell(grid, rand, (cc) => land(cc) && (cc.type === 'meadow' || cc.type === 'grass'))
    if (!c) break
    const g = new THREE.Group()
    const col = [0xffd36a, 0xb7ecff, 0xff9ad0][k % 3]
    const wm = kit.lod('near', col, { emissive: col, emissiveIntensity: 0.35, side: THREE.DoubleSide })
    const wl = kit.mesh(kit.box(0.05, 0.004, 0.04), wm, -0.026, 0, 0, g)
    const wr = kit.mesh(kit.box(0.05, 0.004, 0.04), wm, 0.026, 0, 0, g)
    const p = cellCenter(c.i, c.j)
    near.add(g)
    butterflies.push({ g, wl, wr, ax: p.x, az: p.z, y: c.h + 0.25, ph: rand() * 6 })
  }

  // Close layer: nests tucked in canopies.
  const nestMat = kit.lod('close', 0x6a4a2a)
  const eggMat = kit.lod('close', 0xbfe6ff, { emissive: 0x3a5a6a, emissiveIntensity: 0.4 })
  for (let k = 0; k < Math.min(6, perches.length); k++) {
    const p = perches[(rand() * perches.length) | 0]
    const nest = new THREE.Group()
    nest.position.set(p.x + 0.08, p.y - 0.35, p.z + 0.08)
    kit.mesh(kit.cached('nest', () => new THREE.TorusGeometry(0.05, 0.02, 4, 8)), nestMat, 0, 0, 0, nest).rotation.x = Math.PI / 2
    for (let e = 0; e < 3; e++) kit.mesh(kit.box(0.022, 0.026, 0.022), eggMat, (e - 1) * 0.022, 0.01, 0, nest)
    close.add(nest)
  }
  const sparks = []
  if (fire) {
    for (let k = 0; k < 8; k++) {
      sparks.push({ m: kit.mesh(kit.box(0.015, 0.015, 0.015), kit.lod('close', 0xffd27a, { emissive: 0xffa040, emissiveIntensity: 1.5 }), fire.position.x, fire.position.y, fire.position.z, close), t: rand() })
    }
  }

  // Wildlife.
  const landHab = (c) => c.water == null && c.type !== 'snow'
  const add = (c) => {
    creatures.push(c)
    root.add(c.mesh)
    return c
  }
  const spawnOn = (c, test) => {
    const cell = randomCell(grid, rand, test) || grid.cells[(N * N) / 2]
    const p = jitterIn(cell, rand)
    placeAt(c, p.x, p.z, heightAt(grid, p.x, p.z))
    return c
  }
  for (let k = 0; k < 3; k++) spawnOn(add(creature('deer', leggy(kit, { body: [0.13, 0.12, 0.3], color: 0x8a6748, legH: 0.16, antlers: k === 0, tail: [0.04, 0.04, 0.03, 0xe8ddd0] }), { ai: 'walk', speed: 0.35, range: 2.6, habitat: landHab })), (c) => landHab(c) && c.h < 2.2)
  for (let k = 0; k < 2; k++) spawnOn(add(creature('fox', leggy(kit, { body: [0.09, 0.08, 0.22], color: 0xb85a2a, legH: 0.07, ears: true, tail: [0.05, 0.05, 0.14, 0xe8d8c8] }), { ai: 'walk', speed: 0.5, range: 2.2, habitat: landHab })), landHab)
  for (let k = 0; k < 4; k++) spawnOn(add(creature('rabbit', leggy(kit, { body: [0.07, 0.07, 0.1], color: 0xc8c2b8, legH: 0.02, ears: true }), { ai: 'walk', speed: 0.45, range: 1.4, hop: 9, hopH: 0.09, habitat: landHab })), (c) => landHab(c) && c.h < 1.6)
  const shoreHab = (c) => c.water == null && (c.shore || c.type === 'sand')
  for (let k = 0; k < 3; k++) spawnOn(add(creature('frog', frogMesh(kit), { ai: 'walk', speed: 0.3, range: 0.9, hop: 6, hopH: 0.12, pause: 3, habitat: shoreHab })), shoreHab)
  for (let k = 0; k < 8; k++) {
    const b = birdMesh(kit)
    const c = add(creature('bird', b.g, { ai: 'fly', wings: b.wings, ax: (rand() - 0.5) * 10, az: (rand() - 0.5) * 10, rad: 1.2 + rand() * 2.4, ang: rand() * 6, speed: 0.5 + rand() * 0.4, dir: rand() < 0.5 ? 1 : -1, alt: 2.2 + rand() * 1.6, perches }))
    placeAt(c, c.ax, c.az, c.alt)
  }
  for (let k = 0; k < 7; k++) {
    const c = add(creature('fish', fishMesh(kit), { ai: 'swim', speed: 0.25, next: 1 + rand() * 4, minZoom: 1.6 }))
    spawnOn(c, (cc) => cc.water != null)
    c.y = heightAt(grid, c.x, c.z) - 0.03
  }

  // Temporary flock used when a bird is set into the canopy.
  const flock = []
  for (let k = 0; k < 8; k++) {
    const b = birdMesh(kit, 0xe8f4ff)
    b.g.visible = false
    root.add(b.g)
    flock.push({ ...b, t: 9, ax: 0, az: 0, y0: 0, ph: k })
  }
  const blooms = []

  function bloom(x, z, rich) {
    const cell = cellOf(grid, x, z)
    const y = cell ? cell.h : 0.2
    const patch = new THREE.Group()
    patch.position.set(x, y + 0.012, z)
    kit.mesh(kit.cached('patch', () => new THREE.CylinderGeometry(0.42, 0.46, 0.02, 12)), kit.mat(0x3f7a40, { emissive: 0x0e2a12, emissiveIntensity: 0.5 }), 0, 0, 0, patch)
    root.add(patch)
    growth.add(patch, 0, 0.5)
    for (let k = 0; k < (rich ? 14 : 9); k++) {
      const a = rand() * Math.PI * 2
      const r = 0.1 + rand() * 0.5
      const f = kit.mesh(kit.box(0.05, 0.06, 0.05), kit.mat(flowerCols[k % flowerCols.length], { emissive: 0x302838, emissiveIntensity: 0.7 }), x + Math.cos(a) * r, y + 0.04, z + Math.sin(a) * r, root)
      growth.add(f, 0.1 + k * 0.04, 0.5)
    }
    if (rich) {
      for (let k = 0; k < 2; k++) {
        const sap = new THREE.Group()
        sap.position.set(x + (k ? 0.28 : -0.25), y, z + (k ? -0.2 : 0.22))
        kit.mesh(kit.cached('trunk', () => new THREE.CylinderGeometry(0.035, 0.055, 0.34, 5)), kit.mat(0x3a2818), 0, 0.17, 0, sap)
        kit.mesh(kit.cached('broad', () => new THREE.IcosahedronGeometry(0.3, 0)), kit.mat(0x3c7a44, { emissive: 0x0a2010, emissiveIntensity: 0.5 }), 0, 0.5, 0, sap)
        root.add(sap)
        growth.add(sap, 0.35 + k * 0.2, 0.9, 0.85)
      }
    }
    blooms.push(patch)
  }

  function splash(x, y, z) {
    if (ctx.fades().near > 0.3) rings.spawn(x, y, z, 0.35, 0.8, 0.9)
  }

  function drop(c, x, z) {
    const cell = cellOf(grid, x, z)
    if (!cell) return null
    if (c.kind === 'fish') {
      if (cell.water != null) {
        c.ai = 'swim'
        ctx.fx.spawn(x, cell.water, z, 0.6, 1, 0.9)
        return 'ripple'
      }
      cell.water = cell.h + 0.04
      const p = cellCenter(cell.i, cell.j)
      const pond = kit.mesh(kit.cached('pond', () => new THREE.CylinderGeometry(0.4, 0.4, 0.03, 16)), kit.mat(0x2f86ad, { transparent: true, opacity: 0.85, emissive: 0x0d3a52, emissiveIntensity: 0.7 }), p.x, cell.h + 0.03, p.z, root)
      growth.add(pond, 0, 0.6)
      for (let k = 0; k < 3; k++) setTimeout(() => ctx.fx.spawn(p.x, cell.water, p.z, 0.7, 1, 0.9), k * 220)
      c.x = p.x
      c.z = p.z
      c.ai = 'swim'
      c.tx = null
      return 'pond'
    }
    if (c.kind === 'bird') {
      let nearest = null
      let nd = 1.1
      for (const p of perches) {
        const d = Math.hypot(p.x - x, p.z - z)
        if (d < nd) {
          nd = d
          nearest = p
        }
      }
      const at = nearest || { x, y: (cell.water ?? cell.h) + 0.4, z }
      const count = nearest ? flock.length : 4
      for (let k = 0; k < count; k++) {
        const f = flock[k]
        f.t = 0
        f.ax = at.x
        f.az = at.z
        f.y0 = at.y
        f.g.visible = true
      }
      c.ai = 'fly'
      c.ax = x
      c.az = z
      c.perch = null
      return 'flock'
    }
    c.ai = 'walk'
    c.tx = null
    if (cell.water != null || cell.shore) {
      for (let k = 0; k < 3; k++) setTimeout(() => ctx.fx.spawn(x, cell.water ?? cell.h, z, 0.5 + k * 0.25, 1.1, 0.8), k * 160)
      if (cell.water != null) {
        const dry = randomCell(grid, rand, (cc) => cc.water == null && Math.hypot(cellCenter(cc.i, cc.j).x - x, cellCenter(cc.i, cc.j).z - z) < 2.5)
        if (dry && c.kind !== 'frog') {
          const p = cellCenter(dry.i, dry.j)
          c.tx = p.x
          c.tz = p.z
        }
      }
      return 'ripple'
    }
    const bare = cell.type === 'rock' || cell.type === 'snow' || cell.type === 'sand' || cell.type === 'alpine'
    bloom(x, z, bare)
    if (bare) {
      cell.type = 'meadow'
    }
    return 'bloom'
  }

  function update(t, dt) {
    if (water) water.material.emissiveIntensity = 0.5 + Math.sin(t * 1.3) * 0.12
    for (const d of drops) {
      d.t = (d.t + dt * 1.6) % 1
      d.m.position.y = d.top - (d.top - d.bot) * d.t
    }
    if (fire) {
      const f = 1 + Math.sin(t * 17) * 0.2 + Math.sin(t * 7.3) * 0.15
      fire.scale.set(f, f * 1.3, f)
      for (const s of sparks) {
        s.t = (s.t + dt * 0.8) % 1
        s.m.position.set(fire.position.x + Math.sin(s.t * 9 + s.m.id) * 0.05, fire.position.y + s.t * 0.4, fire.position.z + Math.cos(s.t * 7 + s.m.id) * 0.05)
      }
    }
    const fades = ctx.fades()
    if (fades.near > 0.01) {
      for (let k = 0; k < flies; k++) {
        const f = flySeed[k]
        flyPos[k * 3] = f.x + Math.sin(t * f.sp + f.ph) * 0.3
        flyPos[k * 3 + 1] = f.y + Math.sin(t * f.sp * 1.7 + f.ph) * 0.12
        flyPos[k * 3 + 2] = f.z + Math.cos(t * f.sp * 0.8 + f.ph) * 0.3
      }
      flyGeo.attributes.position.needsUpdate = true
      flyMat.size = 2 + 3 * (0.5 + 0.5 * Math.sin(t * 3))
      for (const b of butterflies) {
        b.g.position.set(b.ax + Math.sin(t * 0.5 + b.ph) * 0.7, b.y + Math.abs(Math.sin(t * 2 + b.ph)) * 0.12, b.az + Math.sin(t * 0.37 + b.ph * 2) * 0.7)
        b.g.rotation.y = t * 0.5 + b.ph
        const fl = Math.sin(t * 22 + b.ph) * 1.1
        b.wl.rotation.z = fl
        b.wr.rotation.z = -fl
      }
      if (rand() < dt * 1.2 && wetRocks.length) {
        const r = wetRocks[(rand() * wetRocks.length) | 0]
        rings.spawn(r.x, r.y - r.s * 0.3, r.z, 0.3 + r.s, 1.6, 0.5)
      }
    }
    for (const f of flock) {
      if (f.t > 6) {
        f.g.visible = false
        continue
      }
      f.t += dt
      const a = f.t * 2.2 + f.ph
      const r = 0.3 + f.t * 0.5
      f.g.position.set(f.ax + Math.cos(a) * r, f.y0 + Math.min(1.6, f.t * 1.2) + Math.sin(f.t * 3 + f.ph) * 0.1, f.az + Math.sin(a) * r)
      f.g.rotation.y = -a
      const fl = Math.sin(t * 18 + f.ph) * 0.8
      f.wings[0].rotation.z = fl
      f.wings[1].rotation.z = -fl
    }
  }

  return { creatures, perches, update, drop, splash, extra: { trees: treeSpots.length } }
}

export { clampWorld }
