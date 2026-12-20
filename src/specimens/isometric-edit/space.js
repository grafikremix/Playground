import * as THREE from 'three'
import { N, S, cellCenter } from './terrain.js'
import { creature, placeAt, cellOf, heightAt, randomCell, jitterIn } from './kit.js'

export const SPACE_ARCH = ['desert', 'alien', 'canyon']
export const SPACE_NAMES = { desert: 'Desolate Desert', alien: 'Alien Life', canyon: 'Canyon Outpost' }

const q = (v, step = 0.1) => Math.round(v / step) * step
const COL = {
  rego: 0x6e5d4c,
  dust: 0x87735f,
  crater: 0x4a3e36,
  mesa: 0x8c6f58,
  bio: 0x1f4c4a,
  bio2: 0x3b2552,
  floor: 0x4a3a34,
  pad: 0x3a3e46,
}

export function shapeSpace({ grid, rand, nz, archetype }) {
  for (const c of grid.cells) {
    c.h = 0.3 + (nz(c.i * 0.16, c.j * 0.16) + 0.5) * (archetype === 'alien' ? 0.3 : 0.45)
    c.type = nz(c.i * 0.3 + 11, c.j * 0.3) > 0.15 ? 'dust' : 'rego'
  }
  grid.craters = []
  const crater = (ci, cj, r, depth) => {
    grid.craters.push({ i: ci, j: cj, r })
    for (const c of grid.cells) {
      const d = Math.hypot(c.i + 0.5 - ci, c.j + 0.5 - cj)
      if (d < r) {
        c.h -= depth * (1 - (d / r) ** 2)
        c.type = 'crater'
        c.tag = 'crater'
      }
      c.h += 0.38 * Math.exp(-(((d - r) / 0.7) ** 2))
    }
  }
  const mesa = (ci, cj, r, hgt) => {
    for (const c of grid.cells) {
      const d = Math.hypot(c.i + 0.5 - ci, c.j + 0.5 - cj) + nz(c.i * 0.5 + ci, c.j * 0.5) * 0.9
      if (d < r) {
        c.h = Math.max(c.h, hgt + (d < r * 0.5 ? 0.6 : 0))
        c.type = 'mesa'
        c.tag = 'mesa'
      }
    }
  }
  if (archetype === 'desert') {
    for (let k = 0; k < 4; k++) crater(3.5 + rand() * 13, 3.5 + rand() * 13, 1.6 + rand() * 1.6, 0.8 + rand() * 0.5)
    mesa(rand() < 0.5 ? 3.5 : 16.5, 3 + rand() * 14, 2 + rand() * 0.8, 1.6 + rand() * 0.4)
    if (rand() < 0.7) mesa(3 + rand() * 14, rand() < 0.5 ? 3.5 : 16.5, 1.6 + rand() * 0.6, 1.3 + rand() * 0.4)
  } else if (archetype === 'alien') {
    for (const c of grid.cells) {
      const b = nz(c.i * 0.22 + 50, c.j * 0.22 + 50)
      if (b > 0.12) c.type = 'bio'
      else if (b < -0.22) c.type = 'bio2'
    }
    crater(4 + rand() * 12, 4 + rand() * 12, 1.4 + rand(), 0.5)
  } else {
    const axis = rand() < 0.5 ? 'x' : 'z'
    const ph = rand() * 6
    grid.canyon = { axis, center: (t) => N / 2 + Math.sin(t * 0.3 + ph) * 2.4 }
    for (const c of grid.cells) {
      const t = axis === 'x' ? c.i : c.j
      const cross = axis === 'x' ? c.j : c.i
      const d = Math.abs(cross + 0.5 - grid.canyon.center(t + 0.5))
      if (d < 1.5) {
        c.h = -1.3
        c.type = 'floor'
        c.tag = 'canyon'
      } else if (d < 2.4) {
        c.h = -0.55
        c.type = 'floor'
        c.tag = 'ledge'
      } else c.h += 0.55
    }
    crater(rand() < 0.5 ? 4 : 16, rand() < 0.5 ? 4 : 16, 1.6, 0.7)
  }
  for (const c of grid.cells) {
    c.h = q(c.h)
    c.color = COL[c.type] || COL.rego
  }
}

function alienMesh(kit, color) {
  const g = new THREE.Group()
  const m = kit.mat(color, { emissive: color, emissiveIntensity: 0.45 })
  kit.mesh(kit.cached('aBody', () => new THREE.CylinderGeometry(0.035, 0.055, 0.13, 7)), m, 0, 0.065, 0, g)
  kit.mesh(kit.cached('aHead', () => new THREE.SphereGeometry(0.05, 8, 6)), m, 0, 0.16, 0, g)
  kit.mesh(kit.box(0.008, 0.07, 0.008), m, 0, 0.23, 0, g)
  kit.mesh(kit.box(0.03, 0.03, 0.03), kit.basic(0xfff6b0), 0, 0.27, 0, g)
  kit.mesh(kit.box(0.04, 0.014, 0.01), kit.basic(0x0a0c10), 0, 0.165, 0.048, g)
  return g
}

function critterMesh(kit, color) {
  const g = new THREE.Group()
  const m = kit.mat(color, { emissive: color, emissiveIntensity: 0.3 })
  kit.mesh(kit.cached('cBody', () => new THREE.SphereGeometry(0.05, 7, 5)), m, 0, 0.055, 0, g)
  const lg = kit.box(0.01, 0.04, 0.01)
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2
    const l = kit.mesh(lg, m, Math.cos(a) * 0.045, 0.02, Math.sin(a) * 0.045, g)
    l.rotation.z = Math.cos(a) * 0.6
    l.rotation.x = Math.sin(a) * 0.6
  }
  const eye = kit.basic(0x9affef)
  kit.mesh(kit.box(0.014, 0.014, 0.01), eye, -0.018, 0.07, 0.045, g)
  kit.mesh(kit.box(0.014, 0.014, 0.01), eye, 0.018, 0.07, 0.045, g)
  return g
}

function roverMesh(kit) {
  const g = new THREE.Group()
  kit.mesh(kit.box(0.2, 0.07, 0.28), kit.mat(0xd8dde2, { emissive: 0x2a3036, emissiveIntensity: 0.4 }), 0, 0.09, 0, g)
  kit.mesh(kit.box(0.16, 0.01, 0.12), kit.mat(0x2a4a7a, { emissive: 0x1a3a6a, emissiveIntensity: 0.6 }), 0, 0.13, -0.06, g)
  const w = kit.mat(0x2a2a30)
  for (const z of [-0.1, 0, 0.1]) {
    kit.mesh(kit.box(0.03, 0.06, 0.06), w, -0.115, 0.04, z, g)
    kit.mesh(kit.box(0.03, 0.06, 0.06), w, 0.115, 0.04, z, g)
  }
  kit.mesh(kit.box(0.015, 0.12, 0.015), kit.mat(0x9aa4ae), 0.05, 0.19, 0.08, g)
  const head = kit.mesh(kit.box(0.06, 0.035, 0.035), kit.mat(0xe8ecef), 0.05, 0.26, 0.08, g)
  kit.mesh(kit.box(0.015, 0.015, 0.01), kit.basic(0x7af0ff), 0, 0, 0.02, head)
  return g
}

function droneMesh(kit) {
  const g = new THREE.Group()
  kit.mesh(kit.cached('dBody', () => new THREE.OctahedronGeometry(0.07, 0)), kit.mat(0xb7ecff, { emissive: 0x3a7a9a, emissiveIntensity: 0.8 }), 0, 0, 0, g)
  kit.mesh(kit.cached('dRing', () => new THREE.TorusGeometry(0.1, 0.008, 4, 16)), kit.basic(0x7af0ff), 0, 0, 0, g).rotation.x = Math.PI / 2
  return g
}

function shipMesh(kit) {
  const g = new THREE.Group()
  const hull = kit.mat(0xd2dbe2, { emissive: 0x3a4a56, emissiveIntensity: 0.35 })
  kit.mesh(kit.cached('hull', () => new THREE.CylinderGeometry(0.22, 0.28, 0.9, 10)), hull, 0, 0.6, 0, g)
  kit.mesh(kit.cached('nose', () => new THREE.ConeGeometry(0.22, 0.42, 10)), hull, 0, 1.26, 0, g)
  const fin = kit.mat(0x8a2a3a, { emissive: 0x3a0a14, emissiveIntensity: 0.5 })
  for (let k = 0; k < 3; k++) {
    const f = kit.mesh(kit.box(0.04, 0.35, 0.3), fin, Math.cos((k * 2 * Math.PI) / 3) * 0.28, 0.28, Math.sin((k * 2 * Math.PI) / 3) * 0.28, g)
    f.rotation.y = (-k * 2 * Math.PI) / 3
  }
  kit.mesh(kit.box(0.12, 0.1, 0.01), kit.basic(0x9adcff), 0, 0.82, 0.25, g)
  const beacon = kit.mesh(kit.box(0.07, 0.07, 0.07), kit.basic(0xff5a6a), 0, 1.5, 0, g)
  return { g, beacon }
}

function domeMesh(kit, color) {
  const g = new THREE.Group()
  const shell = kit.mat(color, { transparent: true, opacity: 0.42, emissive: color, emissiveIntensity: 0.5, depthWrite: false })
  const d = kit.mesh(kit.cached('dome', () => new THREE.SphereGeometry(0.38, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)), shell, 0, 0, 0, g)
  d.renderOrder = 5
  kit.mesh(kit.cached('domeBase', () => new THREE.CylinderGeometry(0.4, 0.42, 0.05, 14)), kit.mat(0x4a4458), 0, 0.02, 0, g)
  kit.mesh(kit.box(0.1, 0.14, 0.04), kit.basic(0xffe6a0), 0, 0.07, 0.37, g)
  return { g, shell }
}

export function decorateSpace(ctx) {
  const { kit, grid, rand, archetype, root, near, close, growth } = ctx
  const creatures = []
  const ships = []
  const domes = []

  const boulders = []
  for (let k = 0; k < (archetype === 'alien' ? 20 : 44); k++) {
    const c = grid.cells[(rand() * grid.cells.length) | 0]
    const p = jitterIn(c, rand)
    const s = 0.08 + rand() * 0.22
    boulders.push({ x: p.x, y: c.h + s * 0.25, z: p.z, s, sy: s * (0.6 + rand() * 0.5), ry: rand() * 6, color: rand() < 0.5 ? 0x5a4c42 : 0x6e6054 })
  }
  kit.instanced(kit.cached('rock', () => new THREE.DodecahedronGeometry(1, 0)), kit.mat(0xffffff), boulders, root)

  const shipSpot = randomCell(grid, rand, (c) => c.tag !== 'crater' && c.tag !== 'canyon' && c.tag !== 'mesa' && c.tag !== 'ledge' && Math.abs(c.i - 10) < 7 && Math.abs(c.j - 10) < 7)
  if (shipSpot) {
    const p = cellCenter(shipSpot.i, shipSpot.j)
    const s = shipMesh(kit)
    s.g.position.set(p.x, shipSpot.h, p.z)
    root.add(s.g)
    if (archetype !== 'alien') {
      kit.mesh(kit.cached('pad', () => new THREE.CylinderGeometry(0.6, 0.62, 0.04, 16)), kit.mat(0x3a3e46), p.x, shipSpot.h + 0.02, p.z, root)
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2
        kit.mesh(kit.box(0.04, 0.02, 0.04), kit.basic(0x7af0ff), p.x + Math.cos(a) * 0.55, shipSpot.h + 0.05, p.z + Math.sin(a) * 0.55, root)
      }
    }
    ships.push({ x: p.x, z: p.z, y: shipSpot.h, beacon: s.beacon, pulse: 0 })
  }

  let dish = null
  if (archetype === 'canyon') {
    const spot = randomCell(grid, rand, (c) => !c.tag && Math.abs(c.i - 10) < 7 && Math.abs(c.j - 10) < 7)
    if (spot) {
      const p = cellCenter(spot.i, spot.j)
      const base = new THREE.Group()
      base.position.set(p.x, spot.h, p.z)
      const mod = kit.mat(0xd8dde2, { emissive: 0x2a3036, emissiveIntensity: 0.4 })
      for (let k = 0; k < 3; k++) {
        const m = kit.mesh(kit.cached('module', () => new THREE.CylinderGeometry(0.16, 0.16, 0.5, 10)), mod, k * 0.45 - 0.45, 0.17, 0, base)
        m.rotation.z = Math.PI / 2
        kit.mesh(kit.box(0.08, 0.05, 0.01), kit.basic(0xffd48a), k * 0.45 - 0.45, 0.2, 0.16, base)
      }
      const mast = kit.mesh(kit.box(0.03, 0.5, 0.03), kit.mat(0x9aa4ae), 0.2, 0.5, -0.35, base)
      dish = kit.mesh(kit.cached('dish', () => new THREE.ConeGeometry(0.2, 0.1, 12, 1, true)), kit.mat(0xe8ecef, { side: THREE.DoubleSide }), 0, 0.3, 0, mast)
      dish.rotation.x = Math.PI / 2.6
      root.add(base)
    }
  }

  const flora = []
  const domeCount = archetype === 'alien' ? 7 : archetype === 'canyon' ? 1 : 0
  for (let k = 0; k < domeCount; k++) {
    const c = randomCell(grid, rand, (cc) => cc.tag !== 'crater' && cc.tag !== 'canyon' && cc.tag !== 'ledge' && !cc.used)
    if (!c) break
    c.used = true
    const p = cellCenter(c.i, c.j)
    const d = domeMesh(kit, [0x7dffc8, 0xb68aff, 0x7ad6ff][k % 3])
    d.g.position.set(p.x, c.h, p.z)
    d.g.rotation.y = rand() * 6
    root.add(d.g)
    const inner = new THREE.Group()
    inner.position.copy(d.g.position)
    inner.rotation.y = d.g.rotation.y
    kit.mesh(kit.cached('iTable', () => new THREE.CylinderGeometry(0.08, 0.06, 0.06, 8)), kit.lod('close', 0xffd48a, { emissive: 0xffa040, emissiveIntensity: 1.2 }), 0, 0.06, 0, inner)
    kit.mesh(kit.box(0.05, 0.1, 0.05), kit.lod('close', 0x8affc8, { emissive: 0x2a9a6a, emissiveIntensity: 0.8 }), -0.18, 0.06, -0.1, inner)
    kit.mesh(kit.box(0.14, 0.06, 0.08), kit.lod('close', 0x6a4a8a), 0.15, 0.04, -0.12, inner)
    const sitter = alienMesh(kit, 0x9affd0)
    sitter.scale.setScalar(0.8)
    sitter.position.set(0.1, 0.02, 0.08)
    sitter.traverse((o) => {
      if (o.material) {
        o.material = o.material.clone()
        o.material.transparent = true
        o.material.userData.base = 1
        ctx.registerLod('close', o.material)
      }
    })
    inner.add(sitter)
    close.add(inner)
    domes.push({ x: p.x, z: p.z, shell: d.shell, ph: rand() * 6 })
  }

  const floraN = archetype === 'alien' ? 46 : archetype === 'canyon' ? 8 : 0
  const stalkMat = kit.mat(0x2a6a5a)
  const bulbMat = kit.mat(0x7dffc8, { emissive: 0x3affb0, emissiveIntensity: 0.9 })
  const bulbMat2 = kit.mat(0xd08aff, { emissive: 0x9a3aff, emissiveIntensity: 0.9 })
  const stalks = []
  const bulbs = []
  const bulbs2 = []
  const capItems = []
  for (let k = 0; k < floraN; k++) {
    const c = randomCell(grid, rand, (cc) => cc.tag !== 'canyon' && (archetype !== 'alien' || cc.type === 'bio' || cc.type === 'bio2' || rand() < 0.3))
    if (!c) continue
    const p = jitterIn(c, rand)
    const hgt = 0.2 + rand() * 0.45
    if (rand() < 0.25) {
      stalks.push({ x: p.x, y: c.h + hgt / 2, z: p.z, sx: 1.6, sy: hgt / 0.3, sz: 1.6 })
      capItems.push({ x: p.x, y: c.h + hgt, z: p.z, s: 0.8 + rand() * 0.8, color: rand() < 0.5 ? 0x7dffc8 : 0xd08aff })
    } else {
      stalks.push({ x: p.x, y: c.h + hgt / 2, z: p.z, sx: 1, sy: hgt / 0.3, sz: 1 })
      ;(rand() < 0.5 ? bulbs : bulbs2).push({ x: p.x, y: c.h + hgt, z: p.z, s: 0.7 + rand() * 0.6 })
    }
    flora.push({ x: p.x, z: p.z })
  }
  const stalkGeo = kit.cached('stalk', () => new THREE.CylinderGeometry(0.012, 0.02, 0.3, 5))
  const bulbGeo = kit.cached('bulb', () => new THREE.SphereGeometry(0.045, 7, 5))
  kit.instanced(stalkGeo, stalkMat, stalks, root)
  kit.instanced(bulbGeo, bulbMat, bulbs, root)
  kit.instanced(bulbGeo, bulbMat2, bulbs2, root)
  kit.instanced(kit.cached('capBig', () => new THREE.SphereGeometry(0.16, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2)), kit.mat(0xffffff, { emissive: 0x2a5a6a, emissiveIntensity: 0.9 }), capItems, root)

  // Near layer: crater striations, mineral veins on cliffs, dust motes, rover tracks.
  for (const cr of grid.craters) {
    const p = cellCenter(cr.i - 0.5, cr.j - 0.5)
    const base = heightAt(grid, p.x, p.z)
    for (let k = 1; k <= 4; k++) {
      const r = (cr.r * S * k) / 4.6
      const pts = []
      for (let a = 0; a <= 40; a++) {
        const t = (a / 40) * Math.PI * 2
        const x = p.x + Math.cos(t) * r
        const z = p.z + Math.sin(t) * r
        pts.push(new THREE.Vector3(x, heightAt(grid, x, z) + 0.02, z))
      }
      const g = kit.track(new THREE.BufferGeometry().setFromPoints(pts))
      const m = new THREE.LineBasicMaterial({ color: k % 2 ? 0xb89a7a : 0x7af0ff, transparent: true, opacity: 0 })
      m.userData.base = k % 2 ? 0.55 : 0.35
      ctx.registerLod('near', m)
      near.add(new THREE.Line(g, m))
    }
    void base
  }
  const veins = []
  const veinMatNear = kit.lod('near', 0x9a6aff, { emissive: 0x7a3aff, emissiveIntensity: 1.2 })
  for (const c of grid.cells) {
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nb = grid.at(c.i + di, c.j + dj)
      const lo = nb ? nb.h : -2.6
      if (c.h - lo < 0.6 || rand() > 0.55) continue
      const p = cellCenter(c.i, c.j)
      const y = lo + (c.h - lo) * (0.3 + rand() * 0.4)
      const x = p.x + di * (S / 2 + 0.004)
      const z = p.z + dj * (S / 2 + 0.004)
      veins.push({ x, y, z, sx: di ? 0.01 : S * (0.4 + rand() * 0.5), sy: 0.025, sz: dj ? 0.01 : S * (0.4 + rand() * 0.5), rz: di ? 0 : (rand() - 0.5) * 0.5, rx: dj ? 0 : (rand() - 0.5) * 0.5 })
    }
  }
  kit.instanced(kit.box(1, 1, 1), veinMatNear, veins, near)
  const motes = 90
  const motePos = new Float32Array(motes * 3)
  const moteSeed = []
  for (let k = 0; k < motes; k++) moteSeed.push({ x: (rand() - 0.5) * 15, y: 0.4 + rand() * 1.8, z: (rand() - 0.5) * 15, sp: 0.1 + rand() * 0.3, ph: rand() * 6 })
  const moteGeo = kit.track(new THREE.BufferGeometry())
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3))
  const moteMat = new THREE.PointsMaterial({ color: 0xe8d8c0, size: 2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false })
  moteMat.userData.base = 0.6
  ctx.registerLod('near', moteMat)
  near.add(new THREE.Points(moteGeo, moteMat))
  const trackMat = kit.lod('near', 0x2a2420, { opacity: 0.8 })
  const tracks = []
  for (let k = 0; k < 140; k++) {
    const m = kit.mesh(kit.box(0.05, 0.006, 0.03), trackMat, 0, -9, 0, near)
    tracks.push(m)
  }
  let trackCursor = 0

  // Close layer: crystals, critter eyes peeking from boulders, hidden crater veins.
  const crystals = []
  for (let k = 0; k < 40; k++) {
    const c = randomCell(grid, rand, (cc) => cc.tag === 'crater' || cc.tag === 'mesa' || cc.tag === 'canyon' || rand() < 0.15)
    if (!c) continue
    const p = jitterIn(c, rand)
    for (let m = 0; m < 3; m++) crystals.push({ x: p.x + (rand() - 0.5) * 0.1, y: c.h + 0.05, z: p.z + (rand() - 0.5) * 0.1, s: 0.6 + rand() * 0.7, rx: (rand() - 0.5) * 0.7, rz: (rand() - 0.5) * 0.7, color: rand() < 0.5 ? 0x7af0ff : 0xd08aff })
  }
  kit.instanced(kit.cached('crystal', () => new THREE.ConeGeometry(0.025, 0.12, 5)), kit.lod('close', 0xffffff, { emissive: 0x3a6a9a, emissiveIntensity: 1.1 }), crystals, close)
  const eyes = []
  for (const b of boulders.slice(0, 16)) {
    const pair = new THREE.Group()
    pair.position.set(b.x + b.s * 0.7, b.y - b.s * 0.1, b.z + b.s * 0.7)
    const em = kit.lod('close', 0xfff6a0, {}, 'basic')
    kit.mesh(kit.box(0.018, 0.018, 0.018), em, -0.014, 0, 0, pair)
    kit.mesh(kit.box(0.018, 0.018, 0.018), em, 0.014, 0, 0, pair)
    close.add(pair)
    eyes.push({ pair, ph: rand() * 20 })
  }
  const revealVeins = []
  for (const cr of grid.craters) {
    const p = cellCenter(cr.i - 0.5, cr.j - 0.5)
    const g = new THREE.Group()
    for (let k = 0; k < 7; k++) {
      const a = rand() * Math.PI * 2
      const r = rand() * cr.r * S * 0.6
      const x = p.x + Math.cos(a) * r
      const z = p.z + Math.sin(a) * r
      const v = kit.mesh(kit.box(0.5 + rand() * 0.4, 0.015, 0.03), kit.basic(0xb88aff), x, heightAt(grid, x, z) + 0.02, z, g)
      v.rotation.y = rand() * 6
    }
    g.visible = false
    root.add(g)
    revealVeins.push({ g, x: p.x, z: p.z, r: cr.r * S })
  }

  const add = (c) => {
    creatures.push(c)
    root.add(c.mesh)
    return c
  }
  const groundHab = () => true
  const spawn = (c, test = () => true) => {
    const cell = randomCell(grid, rand, test) || grid.cells[(N * N) / 2]
    const p = jitterIn(cell, rand)
    placeAt(c, p.x, p.z, heightAt(grid, p.x, p.z))
    return c
  }
  const alienCols = [0x7dffb0, 0x9adcff, 0xd08aff, 0xffb07a]
  const alienN = archetype === 'alien' ? 12 : 4
  for (let k = 0; k < alienN; k++) spawn(add(creature('alien', alienMesh(kit, alienCols[k % alienCols.length]), { ai: 'walk', speed: 0.3, range: 2, hop: 7, hopH: 0.07, habitat: groundHab })), (c) => c.tag !== 'mesa')
  for (let k = 0; k < (archetype === 'desert' ? 3 : 5); k++) spawn(add(creature('critter', critterMesh(kit, [0xff8a5a, 0x7af0ff, 0xc8ff7a][k % 3]), { ai: 'walk', speed: 0.55, range: 1.2, hop: 14, hopH: 0.05, pause: 1, habitat: groundHab })))
  for (let k = 0; k < (archetype === 'alien' ? 1 : 2); k++) spawn(add(creature('rover', roverMesh(kit), { ai: 'walk', speed: 0.18, range: 3, pause: 3.5, habitat: (c) => c.tag !== 'mesa' })), (c) => c.tag !== 'mesa')
  for (let k = 0; k < (archetype === 'desert' ? 1 : 2); k++) {
    const c = add(creature('drone', droneMesh(kit), { ai: 'hover', ax: (rand() - 0.5) * 8, az: (rand() - 0.5) * 8, rad: 1.5 + rand() * 2, ang: rand() * 6, speed: 0.4, alt: 0.9 + rand() * 0.6 }))
    placeAt(c, c.ax, c.az, 1.5)
  }

  const beams = []
  function scanBeam(x, z, y) {
    const cone = kit.mesh(kit.cached('beam', () => new THREE.ConeGeometry(0.9, 2.4, 20, 1, true)), kit.basic(0x7af0ff, { transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }), x, y + 1.2, z, root)
    cone.rotation.x = Math.PI
    beams.push({ cone, t: 0 })
  }

  function drop(c, x, z) {
    const cell = cellOf(grid, x, z)
    if (!cell) return null
    c.tx = null
    for (const s of ships) {
      if (Math.hypot(s.x - x, s.z - z) < 1.3) {
        s.pulse = 2.4
        for (let k = 0; k < 4; k++) setTimeout(() => ctx.fx.spawn(s.x, s.y, s.z, 1.8 + k * 0.4, 1.2, 0.8), k * 250)
        return 'beacon'
      }
    }
    if (c.kind === 'rover' || c.kind === 'drone') {
      scanBeam(x, z, cell.h)
      for (const v of revealVeins) {
        if (Math.hypot(v.x - x, v.z - z) < v.r + 0.6 && !v.g.visible) {
          v.g.visible = true
          v.g.children.forEach((m, k) => growth.add(m, 0.2 + k * 0.08, 0.5))
        }
      }
      ctx.fx.spawn(x, cell.h, z, 2.2, 1.4, 0.8)
      return 'scan'
    }
    if (cell.type === 'bio' || cell.type === 'bio2') {
      for (let k = 0; k < 4; k++) setTimeout(() => ctx.glow.spawn(x, cell.h, z, 0.8 + k * 0.5, 1.4, 0.9), k * 180)
      bulbMat.emissiveIntensity = 2.2
      bulbMat2.emissiveIntensity = 2.2
      return 'glow'
    }
    const grove = new THREE.Group()
    grove.position.set(x, cell.h, z)
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + rand()
      const r = 0.18 + rand() * 0.25
      const hgt = 0.2 + rand() * 0.35
      const s = kit.mesh(stalkGeo, stalkMat, Math.cos(a) * r, hgt / 2, Math.sin(a) * r, grove)
      s.scale.y = hgt / 0.3
      kit.mesh(bulbGeo, k % 2 ? bulbMat : bulbMat2, Math.cos(a) * r, hgt, Math.sin(a) * r, grove)
    }
    const mini = domeMesh(kit, 0x7dffc8)
    mini.g.scale.setScalar(0.55)
    mini.g.position.set(0.05, 0, -0.05)
    grove.add(mini.g)
    root.add(grove)
    growth.add(grove, 0, 0.9)
    cell.type = 'bio'
    for (let k = 0; k < 3; k++) setTimeout(() => ctx.glow.spawn(x, cell.h, z, 0.9 + k * 0.6, 1.3, 0.9), k * 200)
    return 'sprout'
  }

  function update(t, dt) {
    for (const s of ships) {
      s.pulse = Math.max(0, s.pulse - dt)
      const on = s.pulse > 0 ? Math.sin(t * 18) > 0 : Math.sin(t * 2.2) > 0.5
      s.beacon.visible = on
      s.beacon.scale.setScalar(s.pulse > 0 ? 1.8 : 1)
    }
    if (dish) dish.parent.rotation.y = t * 0.4
    for (const d of domes) d.shell.emissiveIntensity = 0.45 + Math.sin(t * 1.4 + d.ph) * 0.15
    bulbMat.emissiveIntensity += (0.9 + Math.sin(t * 2) * 0.2 - bulbMat.emissiveIntensity) * Math.min(1, dt * 1.5)
    bulbMat2.emissiveIntensity += (0.9 + Math.sin(t * 2 + 2) * 0.2 - bulbMat2.emissiveIntensity) * Math.min(1, dt * 1.5)
    for (let k = beams.length - 1; k >= 0; k--) {
      const b = beams[k]
      b.t += dt
      b.cone.rotation.y = b.t * 3
      b.cone.material.opacity = Math.sin(Math.min(1, b.t / 2.4) * Math.PI) * 0.35
      if (b.t > 2.4) {
        root.remove(b.cone)
        beams.splice(k, 1)
      }
    }
    const fades = ctx.fades()
    if (fades.near > 0.01) {
      for (let k = 0; k < motes; k++) {
        const m = moteSeed[k]
        motePos[k * 3] = m.x + Math.sin(t * m.sp + m.ph) * 0.6
        motePos[k * 3 + 1] = m.y + Math.sin(t * m.sp * 0.7 + m.ph) * 0.2
        motePos[k * 3 + 2] = m.z + Math.cos(t * m.sp + m.ph) * 0.6
      }
      moteGeo.attributes.position.needsUpdate = true
      for (const c of creatures) {
        if (c.kind !== 'rover' || c.held || c.tx == null) continue
        c.trail = (c.trail || 0) + dt * c.speed
        if (c.trail > 0.07) {
          c.trail = 0
          const m = tracks[trackCursor++ % tracks.length]
          m.position.set(c.x, heightAt(grid, c.x, c.z) + 0.006, c.z)
          m.rotation.y = c.heading
        }
      }
    }
    if (fades.close > 0.01) {
      for (const e of eyes) e.pair.visible = Math.sin(t * 0.7 + e.ph) > -0.3 && Math.sin(t * 9 + e.ph) > -0.95
    }
  }

  return { creatures, update, drop, sky: true, extra: { domes: domes.length, craters: grid.craters.length } }
}
