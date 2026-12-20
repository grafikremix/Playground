import * as THREE from 'three'
import { N, S, HALF, cellCenter } from './terrain.js'
import { creature, placeAt, cellOf, heightAt, randomCell, jitterIn, makeLoop, nearestOnLoop, pointOnLoop } from './kit.js'
import { birdMesh } from './forest.js'

export const CITY_ARCH = ['park', 'grid', 'waterfront']
export const CITY_NAMES = { park: 'Central Park', grid: 'Skyline Grid', waterfront: 'Waterfront' }

const ROADS = [2, 7, 12, 17]
const GROUND = 0.2
const COL = {
  road: 0x1b2129,
  lot: 0x3d444e,
  park: 0x2e5c39,
  path: 0x6b6552,
  plaza: 0x4d535d,
  bed: 0x17323f,
  prom: 0x5b5346,
}

export function shapeCity({ grid, rand, archetype }) {
  const flip = rand() < 0.5
  const tr = (i, j) => (flip ? [j, i] : [i, j])
  grid.flip = flip
  for (const c of grid.cells) {
    const [a, b] = tr(c.i, c.j)
    c.h = GROUND
    c.type = ROADS.includes(c.i) || ROADS.includes(c.j) ? 'road' : 'lot'
    if (archetype === 'park' && a >= 8 && a <= 11 && b >= 3 && b <= 16) {
      c.type = a === 8 || a === 11 || b === 3 || b === 16 || b === 10 ? 'path' : 'park'
      if (Math.hypot(a - 9.5, b - 6.5) < 1.6) {
        c.h = 0
        c.water = 0.12
        c.type = 'bed'
      }
    }
    if (archetype === 'waterfront') {
      const side = flip ? c.i : c.j
      if (side >= 16) {
        c.h = -0.35
        c.water = 0.02
        c.type = 'bed'
        c.tag = 'harbor'
      } else if (side === 15) c.type = 'prom'
    }
  }
  if (archetype === 'grid') {
    const bi = [3, 8, 13][(rand() * 3) | 0]
    const bj = [3, 8, 13][(rand() * 3) | 0]
    for (const c of grid.cells) if (c.i >= bi && c.i <= bi + 3 && c.j >= bj && c.j <= bj + 3) c.type = 'plaza'
    grid.plaza = { i: bi, j: bj }
  }
  for (const c of grid.cells) c.color = COL[c.type] || COL.lot
}

function intervals() {
  const out = []
  let start = 0
  for (const r of [...ROADS, N]) {
    if (r - start >= 1) out.push([start, r - 1])
    start = r + 1
  }
  return out
}

function windowTexture(kit, litChance, seed) {
  let s = seed
  const r = () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
  const cv = document.createElement('canvas')
  cv.width = 256
  cv.height = 256
  const g = cv.getContext('2d')
  g.fillStyle = '#1e252f'
  g.fillRect(0, 0, 256, 256)
  const warm = ['#ffcf7a', '#ffd99a', '#ffb866', '#9fdcff', '#ffc6dd', '#d8f4ff']
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const lit = r() < litChance
      g.fillStyle = lit ? warm[(r() * warm.length) | 0] : '#0d131b'
      g.fillRect(x * 32 + 6, y * 32 + 6, 20, 18)
      g.fillStyle = 'rgba(0,0,0,0.35)'
      g.fillRect(x * 32 + 15, y * 32 + 6, 2, 18)
    }
  }
  const t = kit.tex(new THREE.CanvasTexture(cv))
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.magFilter = THREE.NearestFilter
  return t
}

const INTERIOR_VERT = `
attribute float aRoom;
attribute float aPhase;
attribute float aLit;
varying vec2 vUv;
varying float vRoom;
varying float vPhase;
varying float vLit;
void main() {
  vUv = uv;
  vRoom = aRoom;
  vPhase = aPhase;
  vLit = aLit;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
}`

const INTERIOR_FRAG = `
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;
varying float vRoom;
varying float vPhase;
varying float vLit;
float box(vec2 p, vec2 a, vec2 b) { return step(a.x, p.x) * step(p.x, b.x) * step(a.y, p.y) * step(p.y, b.y); }
void main() {
  vec2 p = vUv;
  float room = floor(vRoom + 0.5);
  vec3 pal[6];
  pal[0] = vec3(0.95, 0.72, 0.45);
  pal[1] = vec3(0.48, 0.76, 0.8);
  pal[2] = vec3(0.9, 0.6, 0.66);
  pal[3] = vec3(0.66, 0.8, 0.6);
  pal[4] = vec3(0.42, 0.5, 0.8);
  pal[5] = vec3(0.93, 0.86, 0.7);
  vec3 wall = pal[0];
  for (int k = 1; k < 6; k++) if (abs(room - float(k)) < 0.5) wall = pal[k];
  float lit = clamp(vLit, 0.0, 1.0);
  vec3 col = wall * (0.12 + 0.62 * lit);
  float lx = 0.18 + 0.64 * fract(vPhase * 3.7);
  float halo = exp(-dot(p - vec2(lx, 0.66), p - vec2(lx, 0.66)) * 28.0);
  col += vec3(1.0, 0.78, 0.45) * halo * 0.9 * lit;
  col = mix(col, vec3(1.0, 0.92, 0.7) * lit, box(p, vec2(lx - 0.035, 0.7), vec2(lx + 0.035, 0.76)));
  col = mix(col, vec3(0.42, 0.28, 0.18) * (0.25 + 0.6 * lit), step(p.y, 0.2));
  col = mix(col, wall * 0.35 * (0.3 + 0.7 * lit), box(p, vec2(0.04, 0.2), vec2(0.17, 0.78)) * step(mod(room, 2.0), 0.5));
  col = mix(col, vec3(0.1, 0.08, 0.06), box(p, vec2(0.04, 0.4), vec2(0.17, 0.42)) * step(mod(room, 2.0), 0.5));
  vec3 sofa = vec3(0.55, 0.18, 0.2) * (0.3 + 0.7 * lit);
  col = mix(col, sofa, box(p, vec2(0.24, 0.2), vec2(0.6, 0.33)));
  col = mix(col, sofa * 0.7, box(p, vec2(0.24, 0.33), vec2(0.3, 0.42)));
  float tvOn = step(0.45, fract(vPhase * 7.3));
  float flick = 0.7 + 0.3 * sin(uTime * 13.0 + vPhase * 40.0) * sin(uTime * 5.0);
  vec3 tv = mix(vec3(0.05), vec3(0.45, 0.75, 1.0) * flick, tvOn);
  col = mix(col, tv, box(p, vec2(0.66, 0.38), vec2(0.88, 0.56)));
  col += vec3(0.25, 0.45, 0.8) * tvOn * flick * 0.25 * exp(-dot(p - vec2(0.77, 0.47), p - vec2(0.77, 0.47)) * 12.0);
  float plant = smoothstep(0.075, 0.06, length(p - vec2(0.9, 0.36)));
  col = mix(col, vec3(0.22, 0.55, 0.3) * (0.3 + 0.7 * lit), plant);
  col = mix(col, vec3(0.5, 0.3, 0.2), box(p, vec2(0.86, 0.2), vec2(0.94, 0.3)));
  float speed = 0.35 + fract(vPhase * 5.1) * 0.5;
  float rx = 0.5 + 0.34 * sin(uTime * speed + vPhase * 6.283);
  float body = box(p, vec2(rx - 0.045, 0.2), vec2(rx + 0.045, 0.5));
  float head = smoothstep(0.055, 0.045, length((p - vec2(rx, 0.57)) * vec2(1.0, 1.2)));
  vec3 skin = vec3(0.12, 0.1, 0.14) + wall * 0.08;
  col = mix(col, skin, max(body, head) * (0.35 + 0.65 * lit));
  col = mix(col, vec3(0.05, 0.06, 0.08), box(p, vec2(0.485, 0.0), vec2(0.515, 1.0)) * 0.8);
  float edge = min(min(p.x, 1.0 - p.x), min(p.y, 1.0 - p.y));
  col *= smoothstep(0.0, 0.08, edge) * 0.5 + 0.5;
  gl_FragColor = vec4(col, uOpacity);
  #include <colorspace_fragment>
}`

function carMesh(kit, color) {
  const g = new THREE.Group()
  kit.mesh(kit.box(0.15, 0.08, 0.3), kit.mat(color, { emissive: color, emissiveIntensity: 0.15 }), 0, 0.07, 0, g)
  kit.mesh(kit.box(0.13, 0.06, 0.15), kit.mat(0x8fb8cc, { emissive: 0x1a3a4a, emissiveIntensity: 0.6 }), 0, 0.14, -0.02, g)
  const head = kit.basic(0xfff2c0)
  kit.mesh(kit.box(0.03, 0.02, 0.01), head, -0.05, 0.08, 0.152, g)
  kit.mesh(kit.box(0.03, 0.02, 0.01), head, 0.05, 0.08, 0.152, g)
  const tail = kit.basic(0xff4a5a)
  kit.mesh(kit.box(0.03, 0.02, 0.01), tail, -0.05, 0.08, -0.152, g)
  kit.mesh(kit.box(0.03, 0.02, 0.01), tail, 0.05, 0.08, -0.152, g)
  const tire = kit.mat(0x07090c)
  for (const [x, z] of [[-0.075, 0.09], [0.075, 0.09], [-0.075, -0.09], [0.075, -0.09]]) kit.mesh(kit.box(0.02, 0.05, 0.05), tire, x, 0.025, z, g)
  return g
}

export function personMesh(kit, color, scale = 1) {
  const g = new THREE.Group()
  kit.mesh(kit.box(0.05, 0.1, 0.035), kit.mat(color, { emissive: color, emissiveIntensity: 0.2 }), 0, 0.11, 0, g)
  kit.mesh(kit.box(0.035, 0.035, 0.035), kit.mat(0xe0c2a4), 0, 0.185, 0, g)
  const leg = kit.mat(0x1a1e28)
  kit.mesh(kit.box(0.018, 0.06, 0.02), leg, -0.012, 0.03, 0, g)
  kit.mesh(kit.box(0.018, 0.06, 0.02), leg, 0.012, 0.03, 0, g)
  g.scale.setScalar(scale)
  return g
}

function dogMesh(kit, color) {
  const g = new THREE.Group()
  const m = kit.mat(color)
  kit.mesh(kit.box(0.05, 0.045, 0.1), m, 0, 0.06, 0, g)
  kit.mesh(kit.box(0.04, 0.04, 0.045), m, 0, 0.095, 0.06, g)
  const lg = kit.box(0.014, 0.04, 0.014)
  for (const [x, z] of [[-0.018, 0.035], [0.018, 0.035], [-0.018, -0.035], [0.018, -0.035]]) kit.mesh(lg, m, x, 0.02, z, g)
  kit.mesh(kit.box(0.012, 0.012, 0.04), m, 0, 0.085, -0.065, g).rotation.x = -0.6
  return g
}

export function decorateCity(ctx) {
  const { kit, grid, rand, archetype, root, near, close, growth } = ctx
  const creatures = []
  const roofs = []
  const buildings = []
  const blocks = []
  const iv = intervals()

  const waterCells = grid.cells.filter((c) => c.water != null)
  if (waterCells.length) {
    const pos = []
    for (const c of waterCells) {
      const p = cellCenter(c.i, c.j)
      const x0 = p.x - S / 2
      const z0 = p.z - S / 2
      const y = c.water
      pos.push(x0, y, z0, x0, y, z0 + S, x0 + S, y, z0 + S, x0, y, z0, x0 + S, y, z0 + S, x0 + S, y, z0)
    }
    const g = kit.track(new THREE.BufferGeometry())
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.computeVertexNormals()
    const wm = new THREE.Mesh(g, kit.mat(0x1f6688, { transparent: true, opacity: 0.82, emissive: 0x0b2e44, emissiveIntensity: 0.7, depthWrite: false }))
    wm.renderOrder = 2
    root.add(wm)
  }

  const texSet = [0, 1, 2, 3].map((k) => windowTexture(kit, 0.42, 1000 + k * 77 + (ctx.seed & 255)))
  const texAll = windowTexture(kit, 0.95, 4242)
  const roofMat = kit.mat(0x2a2f38)
  const parkRect = archetype === 'park'

  function blockKind(bi, bj) {
    let lot = 0
    let other = 0
    for (let j = bj[0]; j <= bj[1]; j++) {
      for (let i = bi[0]; i <= bi[1]; i++) {
        const c = grid.at(i, j)
        if (c.water != null && c.tag === 'harbor') return 'water'
        if (c.type === 'lot') lot++
        else other++
      }
    }
    return lot > 0 && other === 0 ? 'lot' : 'other'
  }

  function nearPark(x, z) {
    if (!parkRect) return 0
    let best = 99
    for (const c of grid.cells) {
      if (c.type !== 'park' && c.type !== 'path') continue
      const p = cellCenter(c.i, c.j)
      best = Math.min(best, Math.hypot(p.x - x, p.z - z))
    }
    return Math.max(0, 1 - best / 3.2)
  }

  for (const bi of iv) {
    for (const bj of iv) {
      const x0 = bi[0] * S - HALF
      const x1 = (bi[1] + 1) * S - HALF
      const z0 = bj[0] * S - HALF
      const z1 = (bj[1] + 1) * S - HALF
      const kind = blockKind(bi, bj)
      blocks.push({ x0, x1, z0, z1, kind, loop: makeLoop(x0 + 0.07, z0 + 0.07, x1 - 0.07, z1 - 0.07) })
      if (kind !== 'lot') continue
      const inset = 0.16
      const bw = x1 - x0 - inset * 2
      const bd = z1 - z0 - inset * 2
      const splitX = bw > 2 && rand() < 0.75 ? 2 : 1
      const splitZ = bd > 2 && rand() < 0.75 ? 2 : 1
      for (let sx = 0; sx < splitX; sx++) {
        for (let sz = 0; sz < splitZ; sz++) {
          const gap = 0.06
          const w = (bw - gap * (splitX - 1)) / splitX
          const d = (bd - gap * (splitZ - 1)) / splitZ
          const cx = x0 + inset + sx * (w + gap) + w / 2
          const cz = z0 + inset + sz * (d + gap) + d / 2
          const np = nearPark(cx, cz)
          let h
          if (archetype === 'grid') h = 1.4 + Math.pow(rand(), 1.4) * 6.4
          else if (archetype === 'park') h = 1.2 + rand() * 2.2 + np * (2 + rand() * 3)
          else h = 1.0 + rand() * 2.4 + (rand() < 0.15 ? 3 : 0)
          if (w < 1 && d < 1) h = Math.min(h, 4.2)
          h = Math.round(h / 0.3) * 0.3
          buildings.push({ x: cx, z: cz, w, d, h })
        }
      }
    }
  }

  const interiors = []
  for (const b of buildings) {
    const floors = Math.max(2, Math.round(b.h / 0.3))
    const colsX = Math.max(1, Math.round(b.w / 0.28))
    const colsZ = Math.max(1, Math.round(b.d / 0.28))
    const geo = kit.track(new THREE.BoxGeometry(b.w, b.h, b.d))
    const uv = geo.attributes.uv
    const ou = ((rand() * 8) | 0) / 8
    const ov = ((rand() * 8) | 0) / 8
    for (let f = 0; f < 6; f++) {
      if (f === 2 || f === 3) continue
      const cols = f < 2 ? colsZ : colsX
      for (let k = 0; k < 4; k++) {
        const idx = f * 4 + k
        uv.setXY(idx, uv.getX(idx) * (cols / 8) + ou, uv.getY(idx) * (floors / 8) + ov)
      }
    }
    uv.needsUpdate = true
    const facade = kit.mat(0x8a94a2, { map: texSet[(rand() * 4) | 0], emissive: 0xffffff, emissiveIntensity: 0.85 })
    facade.emissiveMap = facade.map
    const mesh = new THREE.Mesh(geo, [facade, facade, roofMat, roofMat, facade, facade])
    mesh.position.set(b.x, GROUND + b.h / 2, b.z)
    root.add(mesh)
    b.mesh = mesh
    b.facade = facade
    b.floors = floors
    b.lit = 0.85
    roofs.push({ x: b.x, z: b.z, y: GROUND + b.h, w: b.w, d: b.d })
    b.iStart = interiors.length
    const shown = Math.min(floors, 7)
    const faces = [
      { n: [1, 0], cols: colsZ, span: b.d },
      { n: [-1, 0], cols: colsZ, span: b.d },
      { n: [0, 1], cols: colsX, span: b.w },
      { n: [0, -1], cols: colsX, span: b.w },
    ]
    const fh = b.h / floors
    for (const f of faces) {
      const cw = f.span / f.cols
      for (let fl = 0; fl < shown; fl++) {
        for (let k = 0; k < f.cols; k++) {
          const along = -f.span / 2 + cw * (k + 0.5)
          const y = GROUND + fh * (fl + 0.52)
          const off = 0.006
          let x
          let z
          let ry
          if (f.n[0] !== 0) {
            x = b.x + f.n[0] * (b.w / 2 + off)
            z = b.z - f.n[0] * along
            ry = f.n[0] > 0 ? Math.PI / 2 : -Math.PI / 2
          } else {
            x = b.x + f.n[1] * along
            z = b.z + f.n[1] * (b.d / 2 + off)
            ry = f.n[1] > 0 ? 0 : Math.PI
          }
          interiors.push({ x, y, z, ry, sx: cw * 0.66, sy: fh * 0.62, room: (rand() * 6) | 0, phase: rand(), lit: rand() < 0.55 ? 1 : 0.15 })
        }
      }
    }
    b.iCount = interiors.length - b.iStart
  }

  const intMat = new THREE.ShaderMaterial({
    uniforms: { uTime: ctx.uTime, uOpacity: { value: 0 } },
    vertexShader: INTERIOR_VERT,
    fragmentShader: INTERIOR_FRAG,
    transparent: true,
  })
  const intGeo = kit.track(new THREE.PlaneGeometry(1, 1))
  let intMesh = null
  let aLit = null
  if (interiors.length) {
    const room = new Float32Array(interiors.length)
    const phase = new Float32Array(interiors.length)
    const lit = new Float32Array(interiors.length)
    interiors.forEach((it, k) => {
      room[k] = it.room
      phase[k] = it.phase
      lit[k] = it.lit
    })
    const geo = kit.track(intGeo.clone())
    geo.setAttribute('aRoom', new THREE.InstancedBufferAttribute(room, 1))
    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1))
    aLit = new THREE.InstancedBufferAttribute(lit, 1)
    geo.setAttribute('aLit', aLit)
    intMesh = kit.instanced(geo, intMat, interiors.map((it) => ({ x: it.x, y: it.y, z: it.z, ry: it.ry, sx: it.sx, sy: it.sy, sz: 1 })), close)
    intMesh.renderOrder = 4
  }
  ctx.registerShader('close', intMat)

  // Street furniture that always reads from afar.
  const dashes = []
  const lamps = []
  for (const r of ROADS) {
    for (let k = 0; k < N; k++) {
      if (ROADS.includes(k)) continue
      const a = cellCenter(r, k)
      const b = cellCenter(k, r)
      const ca = grid.at(r, k)
      const cb = grid.at(k, r)
      if (ca.type === 'road') dashes.push({ x: a.x, y: GROUND + 0.006, z: a.z, sx: 0.025, sy: 0.01, sz: 0.3 })
      if (cb.type === 'road') dashes.push({ x: b.x, y: GROUND + 0.006, z: b.z, sx: 0.3, sy: 0.01, sz: 0.025 })
    }
  }
  kit.instanced(kit.box(1, 1, 1), kit.mat(0xd8d2a8, { emissive: 0x3a3828, emissiveIntensity: 0.6 }), dashes, root)
  for (const bl of blocks) {
    if (bl.kind === 'water' || (bl.kind === 'other' && !parkRect)) continue
    for (const [x, z] of [[bl.x0 + 0.06, bl.z0 + 0.06], [bl.x1 - 0.06, bl.z1 - 0.06]]) {
      if (Math.abs(x) > HALF - 0.1 || Math.abs(z) > HALF - 0.1) continue
      const c = cellOf(grid, x, z)
      if (!c || c.water != null) continue
      lamps.push({ x, z })
    }
  }
  kit.instanced(kit.box(0.02, 0.32, 0.02), kit.mat(0x2a3038), lamps.map((l) => ({ x: l.x, y: GROUND + 0.16, z: l.z })), root)
  kit.instanced(kit.box(0.06, 0.03, 0.06), kit.basic(0xffe2a8), lamps.map((l) => ({ x: l.x, y: GROUND + 0.33, z: l.z })), root)
  kit.instanced(kit.cached('glowDisc', () => new THREE.CircleGeometry(0.22, 14)), kit.basic(0xffd48a, { transparent: true, opacity: 0.12, depthWrite: false }), lamps.map((l) => ({ x: l.x, y: GROUND + 0.008, z: l.z, rx: -Math.PI / 2 })), root)

  const beacons = []
  for (const b of buildings) {
    if (b.h < 3.6) continue
    const m = kit.mesh(kit.box(0.05, 0.05, 0.05), kit.basic(0xff3a4a), b.x, GROUND + b.h + 0.18, b.z, root)
    kit.mesh(kit.box(0.015, 0.16, 0.015), kit.mat(0x3a404a), b.x, GROUND + b.h + 0.08, b.z, root)
    beacons.push({ m, ph: rand() * 6 })
  }

  const parkTrees = []
  for (const c of grid.cells) {
    if (c.type !== 'park' && !(c.type === 'lot' && rand() < 0)) continue
    const n = rand() < 0.75 ? 2 : 1
    for (let k = 0; k < n; k++) {
      const p = jitterIn(c, rand, 0.1)
      const s = 0.65 + rand() * 0.4
      parkTrees.push({ x: p.x, y: c.h + 0.5 * s, z: p.z, s, color: [0x2f6a3e, 0x3a7442, 0x285e3a][(rand() * 3) | 0], ry: rand() * 6 })
    }
  }
  kit.instanced(kit.cached('broad', () => new THREE.IcosahedronGeometry(0.3, 0)), kit.swayMat(0xffffff, { emissive: 0x06140c, emissiveIntensity: 0.5 }, 0.03), parkTrees, root)
  kit.instanced(kit.cached('trunk', () => new THREE.CylinderGeometry(0.035, 0.055, 0.34, 5)), kit.mat(0x3a2818), parkTrees.map((t) => ({ x: t.x, y: t.y - 0.33 * t.s, z: t.z, s: t.s })), root)

  let fountain = null
  if (grid.plaza) {
    const p = cellCenter(grid.plaza.i + 1.5, grid.plaza.j + 1.5)
    kit.mesh(kit.cached('basin', () => new THREE.CylinderGeometry(0.55, 0.6, 0.12, 20)), kit.mat(0x6a707a), p.x, GROUND + 0.06, p.z, root)
    kit.mesh(kit.cached('basinW', () => new THREE.CylinderGeometry(0.5, 0.5, 0.02, 20)), kit.mat(0x3a9ac8, { emissive: 0x145a7a, emissiveIntensity: 0.8 }), p.x, GROUND + 0.12, p.z, root)
    fountain = kit.mesh(kit.cached('spout', () => new THREE.CylinderGeometry(0.03, 0.08, 0.5, 8)), kit.mat(0xcff0ff, { transparent: true, opacity: 0.7, emissive: 0x7ac8e8, emissiveIntensity: 0.8 }), p.x, GROUND + 0.37, p.z, root)
  }

  const boats = []
  if (archetype === 'waterfront') {
    const wood = kit.mat(0x5a3e28)
    for (let k = 0; k < 4; k++) {
      const along = -HALF + 2 + k * 4 + rand()
      const pier = grid.flip ? { x: HALF - 1.6, z: along, w: 2.4, d: 0.35 } : { x: along, z: HALF - 1.6, w: 0.35, d: 2.4 }
      kit.mesh(kit.box(pier.w, 0.06, pier.d), wood, pier.x, 0.18, pier.z, root)
      const boat = new THREE.Group()
      kit.mesh(kit.box(0.22, 0.08, 0.5), kit.mat(0xe8eef2), 0, 0, 0, boat)
      kit.mesh(kit.box(0.14, 0.08, 0.18), kit.mat(0x2a4a6a, { emissive: 0x0a2a4a, emissiveIntensity: 0.6 }), 0, 0.08, -0.05, boat)
      boat.position.set(pier.x + (grid.flip ? 0 : 0.35), 0.06, pier.z + (grid.flip ? 0.35 : 0))
      if (grid.flip) boat.rotation.y = Math.PI / 2
      root.add(boat)
      boats.push({ g: boat, ph: rand() * 6 })
    }
  }

  // Near layer: crosswalks, rooftop clutter, sidewalk cafés.
  const stripes = []
  for (const ri of ROADS) {
    for (const rj of ROADS) {
      const p = cellCenter(ri, rj)
      if (grid.at(ri, rj).type !== 'road') continue
      for (let k = -2; k <= 2; k++) {
        stripes.push({ x: p.x + k * 0.1, y: GROUND + 0.008, z: p.z - 0.47, sx: 0.05, sy: 0.01, sz: 0.14 })
        stripes.push({ x: p.x + k * 0.1, y: GROUND + 0.008, z: p.z + 0.47, sx: 0.05, sy: 0.01, sz: 0.14 })
        stripes.push({ x: p.x - 0.47, y: GROUND + 0.008, z: p.z + k * 0.1, sx: 0.14, sy: 0.01, sz: 0.05 })
        stripes.push({ x: p.x + 0.47, y: GROUND + 0.008, z: p.z + k * 0.1, sx: 0.14, sy: 0.01, sz: 0.05 })
      }
    }
  }
  kit.instanced(kit.box(1, 1, 1), kit.lod('near', 0xf2f2e8, { emissive: 0x404038, emissiveIntensity: 0.5 }), stripes, near)
  const ac = []
  const tanks = []
  const gardens = []
  for (const r of roofs) {
    const n = 1 + ((rand() * 3) | 0)
    for (let k = 0; k < n; k++) ac.push({ x: r.x + (rand() - 0.5) * r.w * 0.6, y: r.y + 0.04, z: r.z + (rand() - 0.5) * r.d * 0.6, sx: 0.1, sy: 0.07, sz: 0.08 })
    if (rand() < 0.35) tanks.push({ x: r.x + r.w * 0.22, y: r.y + 0.12, z: r.z - r.d * 0.2, s: 1 })
    if (rand() < 0.25) gardens.push({ x: r.x - r.w * 0.15, y: r.y + 0.03, z: r.z + r.d * 0.15, sx: r.w * 0.4, sy: 0.05, sz: r.d * 0.35 })
  }
  kit.instanced(kit.box(1, 1, 1), kit.lod('near', 0x7a828c), ac, near)
  kit.instanced(kit.cached('tank', () => new THREE.CylinderGeometry(0.07, 0.07, 0.16, 8)), kit.lod('near', 0x6a4a32), tanks, near)
  kit.instanced(kit.box(1, 1, 1), kit.lod('near', 0x3f7a44, { emissive: 0x0e2a12, emissiveIntensity: 0.5 }), gardens, near)
  const tables = []
  const umbrellas = []
  for (const bl of blocks.filter((b) => b.kind === 'lot').slice(0, 6)) {
    if (rand() < 0.4) continue
    for (let k = 0; k < 3; k++) {
      const x = bl.x0 + 0.1 + k * 0.18
      const z = bl.z0 + 0.08
      tables.push({ x, y: GROUND + 0.04, z, s: 1 })
      umbrellas.push({ x, y: GROUND + 0.16, z, s: 1, color: [0xd65a5a, 0xf2e6c8, 0x4a9ac8][k] })
    }
  }
  kit.instanced(kit.cached('table', () => new THREE.CylinderGeometry(0.035, 0.035, 0.08, 6)), kit.lod('near', 0xd8d8d8), tables, near)
  kit.instanced(kit.cached('umb', () => new THREE.ConeGeometry(0.08, 0.06, 8)), kit.lod('near', 0xffffff), umbrellas, near)
  const benches = []
  for (const c of grid.cells) if (c.type === 'path' && rand() < 0.2) benches.push({ ...jitterIn(c, rand), y: c.h + 0.03, sx: 0.16, sy: 0.04, sz: 0.05 })
  kit.instanced(kit.box(1, 1, 1), kit.lod('near', 0x6a4a2c), benches, near)

  // Inhabitants.
  const add = (c) => {
    creatures.push(c)
    root.add(c.mesh)
    return c
  }
  const lotBlocks = blocks.filter((b) => b.kind !== 'water')
  const shirt = [0xd65a5a, 0x4a9ac8, 0xf2c14e, 0x7ad6a0, 0xe8e8f0, 0xb07ad6, 0xff9a5a]
  const parkHab = (c) => c.type === 'park' || c.type === 'path' || c.type === 'plaza' || c.type === 'prom'
  for (let k = 0; k < 14; k++) {
    const bl = lotBlocks[(rand() * lotBlocks.length) | 0]
    const c = add(creature('person', personMesh(kit, shirt[k % shirt.length]), { ai: 'loop', loop: bl.loop, s: rand() * bl.loop.len, speed: 0.22 + rand() * 0.12, dir: rand() < 0.5 ? 1 : -1 }))
    const q = pointOnLoop(bl.loop, c.s)
    placeAt(c, q.x, q.z, GROUND)
  }
  const openCells = grid.cells.filter(parkHab)
  for (let k = 0; k < (openCells.length ? 6 : 0); k++) {
    const cell = openCells[(rand() * openCells.length) | 0]
    const p = jitterIn(cell, rand)
    const c = add(creature('person', personMesh(kit, shirt[(k + 3) % shirt.length]), { ai: 'walk', speed: 0.2, range: 1.6, habitat: parkHab }))
    placeAt(c, p.x, p.z, heightAt(grid, p.x, p.z))
  }
  for (let k = 0; k < 4; k++) {
    const bl = lotBlocks[(rand() * lotBlocks.length) | 0]
    const c = add(creature('dog', dogMesh(kit, [0xc89a62, 0x3a2a22, 0xe8e0d0, 0x8a6a4a][k]), { ai: 'loop', loop: bl.loop, s: rand() * bl.loop.len, speed: 0.3, dir: 1 }))
    const q = pointOnLoop(bl.loop, c.s)
    placeAt(c, q.x, q.z, GROUND)
  }
  const lanes = []
  for (const r of ROADS) {
    const p = cellCenter(r, r)
    const roadOK = (axis) => {
      let ok = 0
      for (let k = 0; k < N; k++) {
        const cell = axis === 'x' ? grid.at(k, r) : grid.at(r, k)
        if (cell.type === 'road') ok++
      }
      return ok > N * 0.7
    }
    if (roadOK('x')) {
      lanes.push({ axis: 'x', c: p.z - 0.17, dir: 1 })
      lanes.push({ axis: 'x', c: p.z + 0.17, dir: -1 })
    }
    if (roadOK('z')) {
      lanes.push({ axis: 'z', c: p.x + 0.17, dir: 1 })
      lanes.push({ axis: 'z', c: p.x - 0.17, dir: -1 })
    }
  }
  const carCols = [0xd65a5a, 0xf2c14e, 0x4a9ac8, 0xe8eef2, 0x2a2f38, 0x7ad6a0, 0xff9a5a]
  for (let k = 0; k < Math.min(12, lanes.length * 2); k++) {
    const lane = lanes[k % lanes.length]
    const c = add(creature('car', carMesh(kit, carCols[k % carCols.length]), { ai: 'lane', lane, speed: 0.8 + rand() * 0.6, stopT: 0 }))
    const along = -HALF + rand() * HALF * 2
    placeAt(c, lane.axis === 'x' ? along : lane.c, lane.axis === 'x' ? lane.c : along, GROUND)
  }
  for (let k = 0; k < 8; k++) {
    const r = roofs[(rand() * roofs.length) | 0]
    if (!r) break
    const b = birdMesh(kit, 0x9aa4b4)
    b.g.scale.setScalar(0.8)
    const head = b.g.children[1]
    const c = add(creature('pigeon', b.g, { ai: 'perch', wings: b.wings, head, headY: head.position.y, wait: rand() * 4 }))
    placeAt(c, r.x + (rand() - 0.5) * r.w * 0.5, r.z + (rand() - 0.5) * r.d * 0.5, r.y)
  }
  const gather = []
  for (let k = 0; k < 7; k++) {
    const b = birdMesh(kit, 0xb4bcc8)
    b.g.scale.setScalar(0.8)
    b.g.visible = false
    root.add(b.g)
    gather.push({ ...b, t: 9, d: 0 })
  }

  function nearestBuilding(x, z, max) {
    let best = null
    let bd = max
    for (const b of buildings) {
      const dx = Math.max(0, Math.abs(x - b.x) - b.w / 2)
      const dz = Math.max(0, Math.abs(z - b.z) - b.d / 2)
      const d = Math.hypot(dx, dz)
      if (d < bd) {
        bd = d
        best = b
      }
    }
    return best
  }

  function nearestLane(x, z) {
    let best = lanes[0]
    let bd = Infinity
    for (const l of lanes) {
      const d = Math.abs((l.axis === 'x' ? z : x) - l.c)
      if (d < bd) {
        bd = d
        best = l
      }
    }
    return best
  }

  function nearestLoop(x, z) {
    let best = lotBlocks[0]
    let bd = Infinity
    for (const b of lotBlocks) {
      const cx = Math.max(b.x0, Math.min(b.x1, x))
      const cz = Math.max(b.z0, Math.min(b.z1, z))
      const d = Math.hypot(cx - x, cz - z)
      if (d < bd) {
        bd = d
        best = b
      }
    }
    return best.loop
  }

  const glowing = []
  function lightUp(b) {
    b.facade.emissiveMap = texAll
    b.facade.map = texAll
    b.facade.needsUpdate = true
    glowing.push({ b, t: 0 })
    if (aLit) {
      for (let k = 0; k < b.iCount; k++) aLit.array[b.iStart + k] = 1
      aLit.needsUpdate = true
    }
  }

  function drop(c, x, z) {
    const cell = cellOf(grid, x, z)
    if (!cell) return null
    if (c.kind === 'car') {
      const lane = nearestLane(x, z)
      const onRoad = cell.type === 'road'
      let scattered = 0
      for (const o of creatures) {
        if (o === c || (o.kind !== 'person' && o.kind !== 'dog' && o.kind !== 'pigeon')) continue
        const d = Math.hypot(o.x - x, o.z - z)
        if (d < 2.6) {
          const k = 1 / Math.max(0.2, d)
          if (o.ai === 'loop' || o.ai === 'walk') {
            o.fleeT = 1.6
            o.fvx = ((o.x - x) || 0.1) * k * 0.9
            o.fvz = ((o.z - z) || 0.1) * k * 0.9
            if (o.ai === 'walk') {
              o.tx = Math.max(-HALF + 0.3, Math.min(HALF - 0.3, o.x + o.fvx * 1.4))
              o.tz = Math.max(-HALF + 0.3, Math.min(HALF - 0.3, o.z + o.fvz * 1.4))
            }
          }
          scattered++
        }
      }
      for (const o of creatures) {
        if (o.kind === 'car' && o !== c && o.lane === lane && Math.abs((lane.axis === 'x' ? o.x : o.z) - (lane.axis === 'x' ? x : z)) < 3) o.stopT = 1.4
      }
      c.ai = 'lane'
      c.lane = lane
      c.stopT = 0.6
      ctx.fx.spawn(x, GROUND, z, 1.4, 0.8, 0.7)
      return onRoad && !scattered ? 'reroute' : 'scatter'
    }
    if (c.kind === 'pigeon') {
      const roof = roofs.reduce((a, r) => (Math.hypot(r.x - x, r.z - z) < Math.hypot(a.x - x, a.z - z) ? r : a), roofs[0])
      gather.forEach((g, k) => {
        g.t = 0
        g.from = { x: x + (rand() - 0.5) * 3, y: GROUND + 1.5 + rand(), z: z + (rand() - 0.5) * 3 }
        g.to = { x: roof.x + (rand() - 0.5) * roof.w * 0.6, y: roof.y + 0.02, z: roof.z + (rand() - 0.5) * roof.d * 0.6 }
        g.d = 1.2 + k * 0.12
        g.g.visible = true
      })
      c.ai = 'perch'
      c.wait = 0.4
      return 'flock'
    }
    if (parkHab(cell)) {
      const blanket = new THREE.Group()
      blanket.position.set(x, cell.h + 0.01, z)
      kit.mesh(kit.box(0.3, 0.01, 0.22), kit.mat([0xd65a5a, 0x4a9ac8, 0xf2c14e][(rand() * 3) | 0], { emissive: 0x201010, emissiveIntensity: 0.4 }), 0, 0, 0, blanket)
      kit.mesh(kit.box(0.03, 0.05, 0.03), kit.basic(0xffd48a), 0.11, 0.03, 0.07, blanket)
      kit.mesh(kit.cached('glowDisc', () => new THREE.CircleGeometry(0.22, 14)), kit.basic(0xffd48a, { transparent: true, opacity: 0.22, depthWrite: false }), 0.11, 0.004, 0.07, blanket).rotation.x = -Math.PI / 2
      for (let k = 0; k < 2; k++) {
        const p = personMesh(kit, shirt[(k + 4) % shirt.length], 0.9)
        p.position.set(k ? 0.12 : -0.12, -0.03, k ? -0.08 : 0.04)
        p.rotation.y = k ? 2.4 : -0.6
        blanket.add(p)
      }
      root.add(blanket)
      growth.add(blanket, 0, 0.6)
      c.ai = 'walk'
      c.habitat = parkHab
      c.speed = c.speed || 0.2
      c.range = 1.4
      c.tx = null
      return 'picnic'
    }
    const b = nearestBuilding(x, z, 2.8)
    if (c.ai !== 'walk') {
      c.ai = 'loop'
      c.loop = nearestLoop(x, z)
      c.s = nearestOnLoop(c.loop, x, z)
      c.speed = c.speed || 0.25
      c.dir = c.dir || 1
    }
    if (b) {
      lightUp(b)
      return 'lights'
    }
    return 'scatter'
  }

  function update(t, dt) {
    for (const bc of beacons) bc.m.visible = Math.sin(t * 2.4 + bc.ph) > 0.4
    for (const g of glowing) {
      g.t += dt
      g.b.facade.emissiveIntensity = 0.85 + Math.min(1, g.t / 0.8) * 0.75
    }
    if (fountain) fountain.scale.set(1, 0.9 + Math.sin(t * 6) * 0.1, 1)
    for (const b of boats) {
      b.g.position.y = 0.06 + Math.sin(t * 1.4 + b.ph) * 0.025
      b.g.rotation.z = Math.sin(t * 1.1 + b.ph) * 0.05
    }
    intMat.uniforms.uOpacity.value = ctx.fades().close
    intMat.visible = ctx.fades().close > 0.01
    for (const g of gather) {
      if (!g.from || g.t > g.d + 0.1) {
        if (g.t < 8) {
          g.t += dt
          if (g.t >= 8) g.g.visible = false
        }
        continue
      }
      g.t += dt
      const k = Math.min(1, g.t / g.d)
      g.g.position.set(g.from.x + (g.to.x - g.from.x) * k, g.from.y + (g.to.y - g.from.y) * k + Math.sin(Math.PI * k) * 0.4, g.from.z + (g.to.z - g.from.z) * k)
      g.g.rotation.y = Math.atan2(g.to.x - g.from.x, g.to.z - g.from.z)
      const f = k < 1 ? Math.sin(t * 20) * 0.8 : 0
      g.wings[0].rotation.z = f
      g.wings[1].rotation.z = -f
    }
  }

  return { creatures, roofs, update, drop, extra: { buildings: buildings.length, interiors: interiors.length } }
}
