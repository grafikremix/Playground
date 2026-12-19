import * as THREE from 'three'

const HALF = 8

function rng(seed) {
  let s = (seed >>> 0) || 1
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

function lambert(color, extra = {}) {
  return new THREE.MeshLambertMaterial({ color, ...extra })
}

function box(w, h, d) {
  return new THREE.BoxGeometry(w, h, d)
}

function cyl(r, h, seg = 8) {
  return new THREE.CylinderGeometry(r, r, h, seg)
}

function cone(r, h, seg = 8) {
  return new THREE.ConeGeometry(r, h, seg)
}

function add(parent, geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, rotY = 0) {
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.set(x, y, z)
  mesh.scale.set(sx, sy, sz)
  mesh.rotation.y = rotY
  parent.add(mesh)
  return mesh
}

function facadeTex(rand, floors, lit = true) {
  const w = 32
  const h = Math.max(32, floors * 10)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  g.fillStyle = '#071018'
  g.fillRect(0, 0, w, h)
  g.fillStyle = '#0c1824'
  g.fillRect(1, 1, w - 2, h - 2)
  for (let y = 3; y < h - 3; y += 5) {
    for (let x = 3; x < w - 3; x += 4) {
      const on = rand() > 0.32
      g.fillStyle = on ? (lit ? (rand() > 0.15 ? '#c9f4ff' : '#7fb6cc') : '#1a3344') : '#0a1520'
      g.fillRect(x, y, 2, 3)
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

function pathPoint(pts, u) {
  const n = pts.length
  const x = ((u % 1) + 1) % 1
  const f = x * n
  const i = f | 0
  const t = f - i
  const a = pts[i % n]
  const b = pts[(i + 1) % n]
  return {
    x: lerp(a[0], b[0], t),
    y: lerp(a[1] ?? 0, b[1] ?? 0, t),
    z: lerp(a[2], b[2], t),
  }
}

function heading(a, b) {
  return Math.atan2(b.x - a.x, b.z - a.z)
}

export function createWorlds() {
  const root = new THREE.Group()
  const actors = []
  const extras = []

  const geo = {
    box: box(1, 1, 1),
    slab: box(16.4, 0.55, 16.4),
    tile: box(0.96, 0.04, 0.96),
    trunk: cyl(0.12, 1, 6),
    canopy: cone(0.62, 1.35, 7),
    canopy2: cone(0.42, 0.9, 7),
    leaf: box(0.18, 0.08, 0.28),
    bird: cone(0.07, 0.22, 5),
    body: box(0.34, 0.22, 0.16),
    head: box(0.14, 0.12, 0.12),
    leg: box(0.05, 0.2, 0.05),
    ear: box(0.04, 0.08, 0.03),
    drop: box(0.08, 0.22, 0.08),
    road: box(1, 0.03, 1),
    car: box(0.42, 0.16, 0.22),
    cabin: box(0.22, 0.12, 0.2),
    wheel: cyl(0.05, 0.04, 6),
    person: cyl(0.045, 0.16, 5),
    desk: box(0.28, 0.08, 0.16),
    chair: box(0.1, 0.1, 0.1),
    lamp: cyl(0.02, 0.12, 5),
    crater: cyl(1, 0.12, 14),
    rim: cyl(1.15, 0.16, 14),
    hull: cyl(0.42, 1.8, 10),
    nose: cone(0.42, 0.7, 10),
    fin: box(0.06, 0.46, 0.7),
    pad: cyl(0.12, 0.08, 6),
    rover: box(0.5, 0.18, 0.32),
    dish: cone(0.12, 0.08, 8),
    alien: cyl(0.09, 0.22, 6),
    eye: box(0.04, 0.04, 0.03),
    star: box(0.04, 0.04, 0.04),
    beacon: cyl(0.04, 0.08, 6),
    cross: box(0.9, 0.02, 0.12),
  }

  const mat = {
    slab: lambert(0x071018),
    edge: lambert(0x1a3344),
    grid: lambert(0x163044),
    dirt: lambert(0x0c2418),
    moss: lambert(0x163a28),
    pine: lambert(0x1c4a38, { emissive: 0x082018, emissiveIntensity: 0.25 }),
    pineHi: lambert(0x2a6a52, { emissive: 0x0a3020, emissiveIntensity: 0.2 }),
    bark: lambert(0x2a1c14),
    rock: lambert(0x243848),
    snow: lambert(0xd7f4ff, { emissive: 0x7fb6cc, emissiveIntensity: 0.18 }),
    water: lambert(0x3aa0c8, { transparent: true, opacity: 0.82, emissive: 0x1a6080, emissiveIntensity: 0.35 }),
    foam: lambert(0xb7ecff, { emissive: 0x7af0ff, emissiveIntensity: 0.55 }),
    bird: lambert(0xb7ecff, { emissive: 0x3d6f88, emissiveIntensity: 0.4 }),
    deer: lambert(0x8a6a48),
    fox: lambert(0xb45a32),
    rabbit: lambert(0xc8c0b0),
    street: lambert(0x101820),
    walk: lambert(0x1a2834),
    mark: lambert(0xb7ecff, { emissive: 0x3d6f88, emissiveIntensity: 0.5 }),
    glass: lambert(0x7fb6cc, { emissive: 0x3d6f88, emissiveIntensity: 0.35 }),
    wall: lambert(0x0d1a24),
    floor: lambert(0x152230),
    skin: lambert(0xb7ecff, { emissive: 0x3d6f88, emissiveIntensity: 0.25 }),
    skin2: lambert(0x7fb6cc),
    carA: lambert(0xb7ecff, { emissive: 0x4aa0c0, emissiveIntensity: 0.35 }),
    carB: lambert(0x3d6f88, { emissive: 0x1a3344, emissiveIntensity: 0.2 }),
    carC: lambert(0xe7f8ff, { emissive: 0x7fb6cc, emissiveIntensity: 0.3 }),
    tire: lambert(0x05080c),
    moon: lambert(0x1a2430),
    crater: lambert(0x0c1218),
    rim: lambert(0x3d4a58, { emissive: 0x1a2834, emissiveIntensity: 0.15 }),
    hull: lambert(0xc5d8e6, { emissive: 0x7fb6cc, emissiveIntensity: 0.22 }),
    accent: lambert(0xb7ecff, { emissive: 0x7af0ff, emissiveIntensity: 0.8 }),
    beacon: lambert(0xb7ecff, { emissive: 0x7af0ff, emissiveIntensity: 0.8 }),
    scan: lambert(0x7af0ff, { transparent: true, opacity: 0.55, emissive: 0x7af0ff, emissiveIntensity: 0.8 }),
    rover: lambert(0x8aa4b4),
    track: lambert(0x0a1016),
    alien: lambert(0x7dffb0, { emissive: 0x2a8858, emissiveIntensity: 0.45 }),
    star: lambert(0xe7f8ff, { emissive: 0xb7ecff, emissiveIntensity: 1.1 }),
  }

  function makeSlab(group, topMat) {
    add(group, geo.slab, mat.slab, 0, -0.28, 0)
    add(group, box(16.6, 0.12, 16.6), mat.edge, 0, -0.58, 0)
    for (let x = -7.5; x <= 7.5; x += 1) {
      for (let z = -7.5; z <= 7.5; z += 1) {
        if ((x + z) % 2 === 0) add(group, geo.tile, topMat || mat.grid, x, 0.01, z)
      }
    }
  }

  function buildForest() {
    const g = new THREE.Group()
    g.name = 'forest'
    makeSlab(g, mat.moss)
    add(g, box(16.2, 0.06, 16.2), mat.dirt, 0, 0.0, 0)

    const rand = rng(42)
    const mountain = new THREE.Group()
    mountain.position.set(-2.2, 0, -5.1)
    g.add(mountain)
    add(mountain, box(5.2, 1.4, 4.4), mat.rock, 0, 0.7, 0)
    add(mountain, box(3.6, 1.8, 3.1), mat.rock, 0.3, 1.9, -0.2)
    add(mountain, box(2.2, 1.6, 2.0), mat.snow, 0.15, 3.4, -0.15)
    add(mountain, cone(0.7, 1.1, 6), mat.snow, 0.1, 4.5, -0.1)

    const riverPts = [
      [-0.2, 0.04, -3.6],
      [0.4, 0.04, -1.6],
      [0.9, 0.04, 0.4],
      [1.5, 0.04, 2.6],
      [2.2, 0.04, 4.8],
      [2.8, 0.04, 7.2],
    ]
    for (let i = 0; i < riverPts.length - 1; i++) {
      const a = riverPts[i]
      const b = riverPts[i + 1]
      const dx = b[0] - a[0]
      const dz = b[2] - a[2]
      const len = Math.hypot(dx, dz)
      const m = add(g, box(1, 1, 1), mat.water, (a[0] + b[0]) / 2, 0.06, (a[2] + b[2]) / 2)
      m.scale.set(0.95, 0.08, len + 0.2)
      m.rotation.y = Math.atan2(dx, dz)
      extras.push(m)
    }

    add(mountain, box(0.55, 3.4, 0.18), mat.water, 0.7, 2.4, 1.62)
    add(mountain, box(0.85, 0.18, 0.55), mat.foam, 0.7, 0.22, 1.85)
    const falls = []
    for (let i = 0; i < 28; i++) {
      const d = add(mountain, geo.drop, mat.foam, 0.55 + rand() * 0.35, 3.8 - rand() * 2.8, 1.55)
      d.userData.base = d.position.y
      d.userData.speed = 1.8 + rand() * 1.6
      falls.push(d)
    }
    actors.push({
      kind: 'falls',
      step(t) {
        for (const d of falls) {
          d.position.y = ((d.userData.base - t * d.userData.speed) % 3.6) + 1.1
          d.scale.y = 0.7 + (d.position.y % 1) * 0.5
        }
      },
    })

    const trunkMesh = new THREE.InstancedMesh(geo.trunk, mat.bark, 96)
    const canopyMesh = new THREE.InstancedMesh(geo.canopy, mat.pine, 96)
    const canopy2 = new THREE.InstancedMesh(geo.canopy2, mat.pineHi, 96)
    const dummy = new THREE.Object3D()
    const treeSpots = []
    let n = 0
    for (let i = 0; i < 220 && n < 96; i++) {
      const x = (rand() - 0.5) * 14.6
      const z = (rand() - 0.5) * 14.6
      if (Math.hypot(x + 2.2, z + 5.1) < 3.4) continue
      const nearRiver = riverPts.some((p) => Math.hypot(x - p[0], z - p[2]) < 0.95)
      if (nearRiver) continue
      const s = 0.78 + rand() * 0.7
      dummy.position.set(x, 0.5 * s, z)
      dummy.scale.set(s, s, s)
      dummy.rotation.y = rand() * 6.28
      dummy.updateMatrix()
      trunkMesh.setMatrixAt(n, dummy.matrix)
      dummy.position.y = 1.15 * s
      dummy.updateMatrix()
      canopyMesh.setMatrixAt(n, dummy.matrix)
      dummy.position.y = 1.75 * s
      dummy.scale.set(s * 0.85, s * 0.85, s * 0.85)
      dummy.updateMatrix()
      canopy2.setMatrixAt(n, dummy.matrix)
      treeSpots.push([x, 1.7 * s, z])
      n += 1
    }
    trunkMesh.count = n
    canopyMesh.count = n
    canopy2.count = n
    trunkMesh.instanceMatrix.needsUpdate = true
    canopyMesh.instanceMatrix.needsUpdate = true
    canopy2.instanceMatrix.needsUpdate = true
    g.add(trunkMesh, canopyMesh, canopy2)

    const birds = []
    for (let i = 0; i < 10; i++) {
      const b = add(g, geo.bird, mat.bird, 0, 4, 0)
      b.userData.i = i
      b.userData.perch = treeSpots[i * 7] || treeSpots[i] || [0, 2.4, 0]
      birds.push(b)
    }
    actors.push({
      kind: 'birds',
      step(t) {
        for (const b of birds) {
          const i = b.userData.i
          if (i < 4) {
            const perch = b.userData.perch
            const hop = Math.abs(Math.sin(t * 1.4 + i)) * 0.06
            b.position.set(perch[0], perch[1] + hop, perch[2])
            b.rotation.y = Math.sin(t * 0.6 + i) * 0.8
            b.rotation.z = 0.15
          } else {
            const a = t * 0.35 + i * 0.7
            b.position.set(Math.sin(a) * 4.4 + Math.sin(a * 0.4) * 1.2, 3.6 + Math.sin(t * 2 + i) * 0.45, Math.cos(a * 0.9) * 4.8)
            b.rotation.y = a + Math.PI / 2
            b.rotation.z = Math.sin(t * 12 + i) * 0.5
          }
        }
      },
    })

    function critter(kind, color, path, speed, scale) {
      const body = add(g, geo.body, color, 0, 0.22, 0)
      body.scale.setScalar(scale)
      const head = add(body, geo.head, color, 0.2, 0.08, 0)
      if (kind === 'rabbit') {
        add(head, geo.ear, color, 0.02, 0.1, 0.04)
        add(head, geo.ear, color, 0.02, 0.1, -0.04)
      }
      const legs = [
        add(body, geo.leg, color, 0.1, -0.16, 0.06),
        add(body, geo.leg, color, 0.1, -0.16, -0.06),
        add(body, geo.leg, color, -0.1, -0.16, 0.06),
        add(body, geo.leg, color, -0.1, -0.16, -0.06),
      ]
      actors.push({
        kind,
        step(t) {
          const u = (t * speed) % 1
          const p = pathPoint(path, u)
          const q = pathPoint(path, u + 0.02)
          body.position.set(p.x, 0.18 * scale + (kind === 'rabbit' ? Math.abs(Math.sin(t * 8)) * 0.08 : 0), p.z)
          body.rotation.y = heading(p, q)
          const w = Math.sin(t * (kind === 'rabbit' ? 10 : 6))
          legs[0].rotation.x = w * 0.6
          legs[1].rotation.x = -w * 0.6
          legs[2].rotation.x = -w * 0.6
          legs[3].rotation.x = w * 0.6
        },
      })
    }

    const bank = [
      [-1.2, 0, -3.2],
      [-0.6, 0, -1.2],
      [0.1, 0, 0.8],
      [0.8, 0, 2.8],
      [1.4, 0, 5.0],
      [2.0, 0, 6.8],
      [1.4, 0, 5.0],
      [0.1, 0, 0.8],
    ]
    critter('deer', mat.deer, bank, 0.035, 1.15)
    critter('fox', mat.fox, [
      [4.2, 0, -3],
      [5.4, 0, 0.2],
      [4.6, 0, 3.4],
      [2.8, 0, 4.2],
      [4.6, 0, 1.2],
    ], 0.05, 0.72)
    critter('rabbit', mat.rabbit, [
      [5.5, 0, 5.2],
      [6.2, 0, 3.4],
      [5.1, 0, 2.2],
      [4.4, 0, 4.1],
    ], 0.07, 0.48)
    critter('rabbit', mat.rabbit, [
      [-5.8, 0, 2.2],
      [-4.6, 0, 3.8],
      [-6.1, 0, 5.1],
      [-6.6, 0, 3.2],
    ], 0.064, 0.46)

    return g
  }

  function buildCity() {
    const g = new THREE.Group()
    g.name = 'city'
    makeSlab(g, mat.street)
    const rand = rng(99)

    add(g, box(16.1, 0.04, 16.1), mat.street, 0, 0.02, 0)
    const ring = 5.7
    add(g, box(12.2, 0.05, 1.15), mat.street, 0, 0.04, ring)
    add(g, box(12.2, 0.05, 1.15), mat.street, 0, 0.04, -ring)
    add(g, box(1.15, 0.05, 12.2), mat.street, ring, 0.04, 0)
    add(g, box(1.15, 0.05, 12.2), mat.street, -ring, 0.04, 0)
    add(g, box(1.05, 0.05, 11.4), mat.street, 0, 0.04, 0)
    add(g, box(11.4, 0.05, 1.05), mat.street, 0, 0.04, 0)
    add(g, box(12.4, 0.045, 0.55), mat.walk, 0, 0.055, ring + 0.72)
    add(g, box(12.4, 0.045, 0.55), mat.walk, 0, 0.055, -ring - 0.72)
    add(g, box(0.55, 0.045, 12.4), mat.walk, ring + 0.72, 0.055, 0)
    add(g, box(0.55, 0.045, 12.4), mat.walk, -ring - 0.72, 0.055, 0)
    for (const z of [ring, -ring, 0]) {
      add(g, geo.cross, mat.mark, 0, 0.07, z)
      add(g, geo.cross, mat.mark, 0, 0.07, z, 1, 1, 1, Math.PI / 2)
    }
    add(g, box(1.6, 0.7, 1.1), mat.wall, ring + 0.1, -0.55, 0)
    add(g, box(1.6, 0.7, 1.1), mat.wall, -ring - 0.1, -0.55, 0)
    add(g, box(1.1, 0.7, 1.6), mat.wall, 0, -0.55, ring + 0.1)
    add(g, box(1.1, 0.7, 1.6), mat.wall, 0, -0.55, -ring - 0.1)

    const plots = []
    for (const x of [-4.2, -2.1, 2.1, 4.2]) {
      for (const z of [-4.2, -2.1, 2.1, 4.2]) plots.push([x, z])
    }
    plots.push([-3.1, 0], [3.1, 0], [0, -3.1], [0, 3.1])

    plots.forEach(([x, z], idx) => {
      const floors = 2 + ((idx * 3) % 5)
      const w = 1.35 + (idx % 3) * 0.12
      const d = 1.28 + ((idx + 1) % 3) * 0.1
      const h = 0.55 + floors * 0.52
      const cutaway = idx % 4 === 1 || idx === 8
      const tex = facadeTex(rand, floors, true)
      const facade = new THREE.MeshLambertMaterial({
        map: tex,
        emissive: new THREE.Color(0x1a3344),
        emissiveIntensity: 0.35,
      })
      extras.push(tex, facade)
      if (!cutaway) {
        add(g, box(w, h, d), facade, x, h / 2, z)
        add(g, box(w + 0.08, 0.08, d + 0.08), mat.edge, x, h + 0.02, z)
      } else {
        const shell = add(g, box(w, h, d), mat.wall, x, h / 2, z)
        shell.scale.x = 0.92
        add(g, box(w * 0.9, 0.04, d * 0.9), mat.floor, x, 0.55, z)
        add(g, box(w * 0.9, 0.04, d * 0.9), mat.floor, x, 1.15, z)
        if (floors > 3) add(g, box(w * 0.9, 0.04, d * 0.9), mat.floor, x, 1.75, z)
        add(g, geo.desk, mat.edge, x - 0.25, 0.68, z + 0.15)
        add(g, geo.chair, mat.glass, x - 0.25, 0.58, z + 0.32)
        add(g, geo.desk, mat.edge, x + 0.22, 1.28, z - 0.1)
        add(g, box(0.16, 0.12, 0.22), mat.glass, x + 0.28, 0.7, z - 0.22)
        add(g, box(0.18, 0.04, 0.12), mat.mark, x - 0.18, 1.22, z + 0.18)
        add(g, box(0.22, 0.08, 0.16), mat.carB, x + 0.2, 0.62, z + 0.18)
        const lives = [
          { kind: 'desk', p: [x - 0.25, 0.86, z + 0.18] },
          { kind: 'cook', p: [x + 0.28, 0.78, z - 0.18] },
          { kind: 'read', p: [x - 0.18, 1.38, z + 0.16] },
          { kind: 'lounge', p: [x + 0.22, 1.32, z - 0.12] },
        ]
        lives.forEach((life, i) => {
          const person = add(g, geo.person, i % 2 ? mat.skin : mat.skin2, life.p[0], life.p[1], life.p[2])
          actors.push({
            kind: 'indoor',
            step(t) {
              const [px, py, pz] = life.p
              if (life.kind === 'desk') {
                person.position.set(px, py + Math.abs(Math.sin(t * 7 + i)) * 0.03, pz)
                person.rotation.y = Math.sin(t * 2 + i) * 0.15
              } else if (life.kind === 'cook') {
                person.position.set(px + Math.sin(t * 1.6) * 0.08, py, pz + Math.cos(t * 1.6) * 0.04)
                person.rotation.y = t * 0.4
              } else if (life.kind === 'read') {
                person.position.set(px, py + Math.sin(t * 1.2 + i) * 0.01, pz)
                person.rotation.z = 0.18
              } else {
                person.position.set(px, py - 0.04, pz)
                person.rotation.x = 0.7 + Math.sin(t * 0.8) * 0.05
              }
            },
          })
        })
        const walker = add(g, geo.person, mat.skin, x, 0.78, z)
        const rooms = [
          [x - 0.22, 0.78, z + 0.18],
          [x + 0.2, 0.78, z - 0.2],
          [x + 0.16, 1.38, z + 0.1],
          [x - 0.16, 1.38, z - 0.08],
        ]
        actors.push({
          kind: 'indoor-walk',
          step(t) {
            const u = (t * 0.08 + idx * 0.11) % 1
            const a = pathPoint(rooms, u)
            const b = pathPoint(rooms, u + 0.04)
            walker.position.set(a.x, a.y, a.z)
            walker.rotation.y = heading(a, b)
          },
        })
      }
    })

    const pedestrians = []
    const walk = [
      [ring + 0.72, 0.14, -5],
      [ring + 0.72, 0.14, 5],
      [-ring - 0.72, 0.14, 5],
      [-ring - 0.72, 0.14, -5],
    ]
    for (let i = 0; i < 10; i++) {
      const p = add(g, geo.person, i % 2 ? mat.skin : mat.skin2, 0, 0.14, 0)
      p.userData.i = i
      pedestrians.push(p)
    }
    actors.push({
      kind: 'walk',
      step(t) {
        for (const p of pedestrians) {
          const u = (t * 0.04 + p.userData.i * 0.09) % 1
          const pos = pathPoint(
            walk.map((q) => [q[0], q[1], q[2]]),
            u,
          )
          const nxt = pathPoint(
            walk.map((q) => [q[0], q[1], q[2]]),
            u + 0.01,
          )
          p.position.set(pos.x, 0.14, pos.z)
          p.rotation.y = heading(pos, nxt)
        }
      },
    })

    const loop = []
    const s = 5.7
    const steps = 48
    for (let i = 0; i < steps; i++) {
      const u = i / steps
      let x = 0
      let z = 0
      if (u < 0.25) {
        x = lerp(-s, s, u / 0.25)
        z = -s
      } else if (u < 0.5) {
        x = s
        z = lerp(-s, s, (u - 0.25) / 0.25)
      } else if (u < 0.75) {
        x = lerp(s, -s, (u - 0.5) / 0.25)
        z = s
      } else {
        x = -s
        z = lerp(s, -s, (u - 0.75) / 0.25)
      }
      const portal = Math.abs(x) > 5.35 || Math.abs(z) > 5.35
      const y = portal ? -0.55 * Math.min(1, (Math.max(Math.abs(x), Math.abs(z)) - 5.35) / 0.4) : 0.12
      loop.push([x, y, z])
    }

    const cars = []
    const colors = [mat.carA, mat.carB, mat.carC]
    for (let i = 0; i < 7; i++) {
      const body = add(g, geo.car, colors[i % 3], 0, 0.16, 0)
      add(body, geo.cabin, mat.glass, 0.04, 0.12, 0)
      add(body, geo.wheel, mat.tire, 0.12, -0.06, 0.12).rotation.z = Math.PI / 2
      add(body, geo.wheel, mat.tire, 0.12, -0.06, -0.12).rotation.z = Math.PI / 2
      add(body, geo.wheel, mat.tire, -0.12, -0.06, 0.12).rotation.z = Math.PI / 2
      add(body, geo.wheel, mat.tire, -0.12, -0.06, -0.12).rotation.z = Math.PI / 2
      body.userData.i = i
      cars.push(body)
    }
    actors.push({
      kind: 'cars',
      step(t) {
        for (const c of cars) {
          const u = (t * 0.055 + c.userData.i / cars.length) % 1
          const p = pathPoint(loop, u)
          const q = pathPoint(loop, u + 0.018)
          c.position.set(p.x, 0.16 + p.y, p.z)
          c.rotation.y = heading(p, q)
          c.visible = p.y > -0.52
        }
      },
    })

    return g
  }

  function buildSpace() {
    const g = new THREE.Group()
    g.name = 'space'
    makeSlab(g, mat.moon)
    const rand = rng(7)
    add(g, box(16.2, 0.08, 16.2), mat.moon, 0, 0.02, 0)

    const craters = [
      [3.2, 2.4, 1.6],
      [-4.1, -1.2, 2.1],
      [1.1, -4.6, 1.3],
      [-2.4, 4.0, 1.1],
      [5.4, -3.2, 0.9],
      [-5.6, 2.8, 1.4],
      [0.2, 0.6, 0.8],
    ]
    for (const [x, z, r] of craters) {
      const rim = add(g, geo.rim, mat.rim, x, 0.08, z)
      rim.scale.set(r, 1, r)
      const hole = add(g, geo.crater, mat.crater, x, 0.04, z)
      hole.scale.set(r * 0.78, 1, r * 0.78)
    }

    for (let i = 0; i < 40; i++) {
      const x = (rand() - 0.5) * 14
      const z = (rand() - 0.5) * 14
      if (craters.some((c) => Math.hypot(x - c[0], z - c[1]) < c[2] * 0.7)) continue
      add(g, box(0.18 + rand() * 0.3, 0.08 + rand() * 0.16, 0.16 + rand() * 0.28), mat.rim, x, 0.08, z, 1, 1, 1, rand() * 6)
    }

    const ship = new THREE.Group()
    ship.position.set(-3.4, 0.9, -3.2)
    ship.rotation.z = -0.18
    ship.rotation.y = 0.5
    g.add(ship)
    add(ship, geo.hull, mat.hull, 0, 0.7, 0)
    add(ship, geo.nose, mat.accent, 0, 1.85, 0)
    add(ship, geo.fin, mat.hull, 0.42, 0.2, 0)
    add(ship, geo.fin, mat.hull, -0.42, 0.2, 0)
    add(ship, geo.pad, mat.edge, 0.55, -0.7, 0.3)
    add(ship, geo.pad, mat.edge, -0.55, -0.7, 0.3)
    add(ship, geo.pad, mat.edge, 0, -0.7, -0.5)
    const beacons = [
      add(ship, geo.beacon, mat.beacon, 0.2, 1.4, 0.2),
      add(ship, geo.beacon, mat.beacon, -0.2, 1.1, -0.2),
    ]
    actors.push({
      kind: 'beacons',
      step(t) {
        mat.beacon.emissiveIntensity = Math.sin(t * 4) > 0 ? 1.4 : 0.18
      },
    })

    const rover = new THREE.Group()
    g.add(rover)
    add(rover, geo.rover, mat.rover, 0, 0.16, 0)
    add(rover, geo.dish, mat.accent, 0.12, 0.32, 0)
    const scan = add(rover, box(0.04, 0.02, 1.6), mat.scan, 0.22, 0.12, 0.7)
    add(rover, geo.wheel, mat.tire, 0.16, 0.06, 0.16).rotation.z = Math.PI / 2
    add(rover, geo.wheel, mat.tire, 0.16, 0.06, -0.16).rotation.z = Math.PI / 2
    add(rover, geo.wheel, mat.tire, -0.16, 0.06, 0.16).rotation.z = Math.PI / 2
    add(rover, geo.wheel, mat.tire, -0.16, 0.06, -0.16).rotation.z = Math.PI / 2
    const roverPath = [
      [2.4, 0, 1.6],
      [4.8, 0, 0.2],
      [4.2, 0, -2.4],
      [1.6, 0, -3.8],
      [-0.6, 0, -2.2],
      [0.8, 0, 0.4],
      [2.4, 0, 1.6],
    ]
    const tracks = []
    for (let i = 0; i < 36; i++) {
      const t = add(g, box(0.12, 0.02, 0.18), mat.track, 0, -2, 0)
      t.visible = false
      tracks.push(t)
    }
    let trackI = 0
    let lastDrop = 0
    actors.push({
      kind: 'rover',
      step(t) {
        const u = (t * 0.03) % 1
        const p = pathPoint(roverPath, u)
        const q = pathPoint(roverPath, u + 0.02)
        rover.position.set(p.x, 0.12, p.z)
        rover.rotation.y = heading(p, q)
        scan.scale.z = 0.7 + Math.abs(Math.sin(t * 4)) * 0.8
        scan.material.emissiveIntensity = 0.4 + Math.abs(Math.sin(t * 6)) * 0.9
        if (t - lastDrop > 0.18) {
          lastDrop = t
          const tr = tracks[trackI % tracks.length]
          trackI += 1
          tr.visible = true
          tr.position.set(p.x, 0.03, p.z)
          tr.rotation.y = rover.rotation.y
        }
      },
    })

    const alien = new THREE.Group()
    g.add(alien)
    add(alien, geo.alien, mat.alien, 0, 0.12, 0)
    add(alien, geo.head, mat.alien, 0, 0.22, 0).scale.set(1.1, 1.1, 1.1)
    add(alien, geo.eye, mat.accent, 0.05, 0.26, 0.06)
    add(alien, geo.eye, mat.accent, -0.05, 0.26, 0.06)
    const hideAt = craters[1]
    actors.push({
      kind: 'alien',
      step(t) {
        const cycle = 7.5
        const u = t % cycle
        let y = -0.35
        let look = 0
        if (u < 1.1) y = lerp(-0.35, 0.22, u / 1.1)
        else if (u < 3.4) {
          y = 0.22
          look = Math.sin((u - 1.1) * 3) * 0.7
        } else if (u < 4.4) y = lerp(0.22, -0.35, (u - 3.4) / 1)
        alien.position.set(hideAt[0], y, hideAt[1])
        alien.rotation.y = look
      },
    })

    for (let i = 0; i < 24; i++) {
      const st = add(g, geo.star, mat.star, (rand() - 0.5) * 18, 6 + rand() * 5, (rand() - 0.5) * 18)
      st.userData.ph = rand() * 6
      actors.push({
        kind: 'star',
        step(t) {
          st.material.emissiveIntensity = 0.4 + Math.sin(t * 3 + st.userData.ph) * 0.6
        },
      })
    }

    return g
  }

  const forest = buildForest()
  const city = buildCity()
  const space = buildSpace()
  city.visible = false
  space.visible = false
  root.add(forest, city, space)

  const worlds = { forest, city, space }

  return {
    root,
    worlds,
    setWorld(name) {
      const key = worlds[name] ? name : 'forest'
      forest.visible = key === 'forest'
      city.visible = key === 'city'
      space.visible = key === 'space'
      return key
    },
    update(t, dt) {
      for (const a of actors) a.step(t, dt)
    },
    dispose() {
      root.traverse((obj) => {
        if (obj.geometry && obj.geometry.dispose && !Object.values(geo).includes(obj.geometry)) {
          try {
            obj.geometry.dispose()
          } catch {
            /* */
          }
        }
      })
      for (const g of Object.values(geo)) g.dispose()
      for (const m of Object.values(mat)) m.dispose()
      for (const e of extras) e.dispose?.()
    },
  }
}
