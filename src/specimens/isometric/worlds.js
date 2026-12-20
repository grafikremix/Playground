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

function facadeTex(rand, floors) {
  const w = 32
  const h = Math.max(32, floors * 10)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  g.fillStyle = '#0a1520'
  g.fillRect(0, 0, w, h)
  for (let y = 3; y < h - 3; y += 5) {
    for (let x = 3; x < w - 3; x += 4) {
      const on = rand() > 0.38
      g.fillStyle = on ? (rand() > 0.2 ? '#c9f4ff' : '#7fb6cc') : '#071018'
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

const ARCH = {
  forest: ['mountain', 'river', 'lakes'],
  city: ['park', 'grid', 'waterfront'],
  space: ['desert', 'alien', 'canyon'],
}

const STRATA = {
  forest: [
    [0x163a28, 0.2],
    [0x3a2414, 0.46],
    [0x6a3a18, 0.4],
    [0x4a4038, 0.58],
    [0x1a1814, 0.72],
  ],
  city: [
    [0x1a2430, 0.16],
    [0x2c323c, 0.42],
    [0x3a3428, 0.4],
    [0x4a4440, 0.52],
    [0x12141a, 0.74],
  ],
  space: [
    [0x3a342c, 0.16],
    [0x2a241c, 0.44],
    [0x1a1c24, 0.5],
    [0x4a2840, 0.42],
    [0x0c0e14, 0.72],
  ],
}

export function createStudio() {
  const root = new THREE.Group()
  const geo = {
    box: box(1, 1, 1),
    tile: box(0.96, 0.05, 0.96),
    trunk: cyl(0.12, 1, 6),
    canopy: cone(0.62, 1.35, 7),
    canopy2: cone(0.42, 0.9, 7),
    bird: cone(0.07, 0.22, 5),
    body: box(0.34, 0.22, 0.16),
    head: box(0.14, 0.12, 0.12),
    leg: box(0.05, 0.2, 0.05),
    ear: box(0.04, 0.08, 0.03),
    drop: box(0.08, 0.22, 0.08),
    car: box(0.42, 0.16, 0.22),
    cabin: box(0.22, 0.12, 0.2),
    wheel: cyl(0.05, 0.04, 6),
    person: cyl(0.045, 0.16, 5),
    desk: box(0.28, 0.08, 0.16),
    crater: cyl(1, 0.12, 14),
    rim: cyl(1.15, 0.16, 14),
    hull: cyl(0.42, 1.8, 10),
    nose: cone(0.42, 0.7, 10),
    fin: box(0.06, 0.46, 0.7),
    rover: box(0.5, 0.18, 0.32),
    dish: cone(0.12, 0.08, 8),
    alien: cyl(0.09, 0.22, 6),
    eye: box(0.04, 0.04, 0.03),
    star: box(0.04, 0.04, 0.04),
    beacon: cyl(0.04, 0.08, 6),
    mushroom: cyl(0.05, 0.08, 5),
    cap: cone(0.09, 0.06, 6),
    fern: cone(0.12, 0.22, 5),
    pebble: box(0.1, 0.05, 0.08),
    fish: box(0.16, 0.06, 0.08),
    ring: cyl(0.28, 0.02, 10),
    crystal: cone(0.08, 0.28, 5),
    dome: new THREE.SphereGeometry(0.7, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    disc: cyl(1, 0.06, 16),
    shadow: cyl(0.28, 0.02, 10),
  }

  const mat = {
    moss: lambert(0x163a28),
    pine: lambert(0x1c4a38, { emissive: 0x082018, emissiveIntensity: 0.22 }),
    pineHi: lambert(0x2a6a52, { emissive: 0x0a3020, emissiveIntensity: 0.18 }),
    bark: lambert(0x2a1c14),
    rock: lambert(0x243848),
    snow: lambert(0xd7f4ff, { emissive: 0x7fb6cc, emissiveIntensity: 0.16 }),
    water: lambert(0x3aa0c8, { transparent: true, opacity: 0.82, emissive: 0x1a6080, emissiveIntensity: 0.32 }),
    foam: lambert(0xb7ecff, { emissive: 0x7af0ff, emissiveIntensity: 0.5 }),
    bird: lambert(0xb7ecff, { emissive: 0x3d6f88, emissiveIntensity: 0.4 }),
    deer: lambert(0x8a6a48),
    fox: lambert(0xb45a32),
    rabbit: lambert(0xc8c0b0),
    street: lambert(0x101820),
    walk: lambert(0x1a2834),
    mark: lambert(0xb7ecff, { emissive: 0x3d6f88, emissiveIntensity: 0.45 }),
    glass: lambert(0x7fb6cc, { emissive: 0x3d6f88, emissiveIntensity: 0.32 }),
    wall: lambert(0x0d1a24),
    floor: lambert(0x152230),
    skin: lambert(0xb7ecff, { emissive: 0x3d6f88, emissiveIntensity: 0.22 }),
    skin2: lambert(0x7fb6cc),
    carA: lambert(0xb7ecff, { emissive: 0x4aa0c0, emissiveIntensity: 0.3 }),
    carB: lambert(0x3d6f88),
    tire: lambert(0x05080c),
    moon: lambert(0x1a2430),
    crater: lambert(0x0c1218),
    rim: lambert(0x3d4a58, { emissive: 0x1a2834, emissiveIntensity: 0.12 }),
    hull: lambert(0xc5d8e6, { emissive: 0x7fb6cc, emissiveIntensity: 0.2 }),
    accent: lambert(0xb7ecff, { emissive: 0x7af0ff, emissiveIntensity: 0.8 }),
    beacon: lambert(0xb7ecff, { emissive: 0x7af0ff, emissiveIntensity: 0.8 }),
    rover: lambert(0x8aa4b4),
    alien: lambert(0x7dffb0, { emissive: 0x2a8858, emissiveIntensity: 0.42 }),
    star: lambert(0xe7f8ff, { emissive: 0xb7ecff, emissiveIntensity: 1 }),
    shroom: lambert(0x8a3048, { emissive: 0x4a1020, emissiveIntensity: 0.25 }),
    fern: lambert(0x2a6a42),
    flower: lambert(0xb7ecff, { emissive: 0x3d6f88, emissiveIntensity: 0.35 }),
    crystal: lambert(0x7af0ff, { emissive: 0x3aa0c8, emissiveIntensity: 0.7 }),
    dome: lambert(0x7dffb0, { transparent: true, opacity: 0.38, emissive: 0x2a8858, emissiveIntensity: 0.4 }),
    grass: lambert(0x1c4a32),
    park: lambert(0x163a28),
    shadow: lambert(0x02050c, { transparent: true, opacity: 0.45 }),
    glow: lambert(0xe7f8ff, { emissive: 0xb7ecff, emissiveIntensity: 0.9, transparent: true, opacity: 0.55 }),
  }

  let live = null
  const dummy = new THREE.Object3D()

  function makeSlab(group, theme, topMat) {
    let y = 0
    for (const [color, h] of STRATA[theme]) {
      y -= h / 2
      add(group, box(16.55, h, 16.55), lambert(color), 0, y, 0)
      y -= h / 2
    }
    add(group, box(16.75, 0.1, 16.75), lambert(theme === 'forest' ? 0x1c4a38 : theme === 'city' ? 0x243040 : 0x2a2c28), 0, 0.03, 0)
    for (let x = -7.5; x <= 7.5; x += 1) {
      for (let z = -7.5; z <= 7.5; z += 1) {
        if (((x + z) | 0) % 2 === 0) add(group, geo.tile, topMat, x, 0.08, z)
      }
    }
  }

  function trees(group, rand, spots, skip) {
    const trunkMesh = new THREE.InstancedMesh(geo.trunk, mat.bark, 90)
    const canopyMesh = new THREE.InstancedMesh(geo.canopy, mat.pine, 90)
    const canopy2 = new THREE.InstancedMesh(geo.canopy2, mat.pineHi, 90)
    let n = 0
    for (let i = 0; i < 240 && n < 90; i++) {
      const x = (rand() - 0.5) * 14.8
      const z = (rand() - 0.5) * 14.8
      if (skip && skip(x, z)) continue
      const s = 0.72 + rand() * 0.7
      dummy.position.set(x, 0.5 * s + 0.08, z)
      dummy.scale.set(s, s, s)
      dummy.rotation.y = rand() * 6.28
      dummy.updateMatrix()
      trunkMesh.setMatrixAt(n, dummy.matrix)
      dummy.position.y = 1.15 * s + 0.08
      dummy.updateMatrix()
      canopyMesh.setMatrixAt(n, dummy.matrix)
      dummy.position.y = 1.75 * s + 0.08
      dummy.scale.set(s * 0.85, s * 0.85, s * 0.85)
      dummy.updateMatrix()
      canopy2.setMatrixAt(n, dummy.matrix)
      spots.push([x, 1.7 * s, z])
      n += 1
    }
    trunkMesh.count = n
    canopyMesh.count = n
    canopy2.count = n
    trunkMesh.instanceMatrix.needsUpdate = true
    canopyMesh.instanceMatrix.needsUpdate = true
    canopy2.instanceMatrix.needsUpdate = true
    group.add(trunkMesh, canopyMesh, canopy2)
    return n
  }

  function critter(group, creatures, actors, kind, color, path, speed, scale) {
    const body = add(group, geo.body, color, 0, 0.22, 0)
    body.scale.setScalar(scale)
    const head = add(body, geo.head, color, 0.2, 0.08, 0)
    if (kind === 'rabbit' || kind === 'critter') {
      add(head, geo.ear, color, 0.02, 0.1, 0.04)
      add(head, geo.ear, color, 0.02, 0.1, -0.04)
    }
    const legs = [
      add(body, geo.leg, color, 0.1, -0.16, 0.06),
      add(body, geo.leg, color, 0.1, -0.16, -0.06),
      add(body, geo.leg, color, -0.1, -0.16, 0.06),
      add(body, geo.leg, color, -0.1, -0.16, -0.06),
    ]
    const rec = {
      kind,
      mesh: body,
      path,
      speed,
      scale,
      held: false,
      homeY: 0.18 * scale,
    }
    creatures.push(rec)
    actors.push({
      step(t) {
        if (rec.held) {
          body.rotation.z = Math.sin(t * 14) * 0.25
          return
        }
        const u = (t * speed) % 1
        const p = pathPoint(path, u)
        const q = pathPoint(path, u + 0.02)
        body.position.set(p.x, rec.homeY + (kind === 'rabbit' ? Math.abs(Math.sin(t * 8)) * 0.08 : 0), p.z)
        body.rotation.y = heading(p, q)
        body.rotation.z = 0
        const w = Math.sin(t * (kind === 'rabbit' ? 10 : 6))
        legs[0].rotation.x = w * 0.6
        legs[1].rotation.x = -w * 0.6
        legs[2].rotation.x = -w * 0.6
        legs[3].rotation.x = w * 0.6
      },
    })
    return rec
  }

  function makeBirds(group, creatures, actors, spots, nFly, nPerch) {
    for (let i = 0; i < nFly + nPerch; i++) {
      const b = add(group, geo.bird, mat.bird, 0, 4, 0)
      const rec = { kind: 'bird', mesh: b, held: false, homeY: 3.4, perch: spots[i * 5] || spots[0] || [0, 2.2, 0], fly: i >= nPerch }
      creatures.push(rec)
      actors.push({
        step(t) {
          if (rec.held) {
            b.rotation.z = Math.sin(t * 16) * 0.4
            return
          }
          if (!rec.fly) {
            const p = rec.perch
            b.position.set(p[0], p[1] + Math.abs(Math.sin(t * 1.3 + i)) * 0.05, p[2])
            b.rotation.y = Math.sin(t * 0.5 + i) * 0.7
            b.rotation.z = 0.12
          } else {
            const a = t * 0.38 + i * 0.7
            b.position.set(Math.sin(a) * 4.6, 3.5 + Math.sin(t * 2 + i) * 0.4, Math.cos(a * 0.9) * 4.6)
            b.rotation.y = a + Math.PI / 2
            b.rotation.z = Math.sin(t * 12 + i) * 0.5
          }
        },
      })
    }
  }

  function waterPoly(group, pts, extras) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]
      const b = pts[i + 1]
      const dx = b[0] - a[0]
      const dz = b[2] - a[2]
      const len = Math.hypot(dx, dz)
      const m = add(group, geo.box, mat.water, (a[0] + b[0]) / 2, 0.1, (a[2] + b[2]) / 2)
      m.scale.set(1.05, 0.1, len + 0.25)
      m.rotation.y = Math.atan2(dx, dz)
      extras.push(m)
    }
  }

  function nearWater(waters, x, z, r = 1.1) {
    return waters.some((p) => Math.hypot(x - p[0], z - p[2]) < r)
  }

  function buildForest(group, lodNear, lodClose, rand, archetype, extras, creatures, actors) {
    makeSlab(group, 'forest', mat.moss)
    add(group, box(16.2, 0.06, 16.2), mat.grass, 0, 0.07, 0)
    const spots = []
    const waters = []
    let skip = () => false

    if (archetype === 'mountain') {
      const mountain = new THREE.Group()
      mountain.position.set(-2.4, 0.08, -5)
      group.add(mountain)
      add(mountain, box(5.4, 1.5, 4.6), mat.rock, 0, 0.75, 0)
      add(mountain, box(3.7, 1.9, 3.2), mat.rock, 0.25, 2.0, -0.15)
      add(mountain, box(2.2, 1.5, 2.0), mat.snow, 0.12, 3.5, -0.12)
      add(mountain, cone(0.7, 1.1, 6), mat.snow, 0.08, 4.55, -0.08)
      add(mountain, box(0.55, 3.5, 0.2), mat.water, 0.72, 2.4, 1.7)
      add(mountain, box(0.9, 0.2, 0.6), mat.foam, 0.72, 0.28, 1.9)
      const falls = []
      for (let i = 0; i < 22; i++) {
        const d = add(mountain, geo.drop, mat.foam, 0.55 + rand() * 0.35, 3.6 - rand() * 2.6, 1.62)
        d.userData.base = d.position.y
        d.userData.speed = 1.8 + rand() * 1.5
        falls.push(d)
      }
      actors.push({
        step(t) {
          for (const d of falls) {
            d.position.y = ((d.userData.base - t * d.userData.speed) % 3.4) + 1.05
          }
        },
      })
      const river = [
        [-0.1, 0.1, -3.4],
        [0.6, 0.1, -1.2],
        [1.2, 0.1, 1.1],
        [2.0, 0.1, 3.6],
        [2.8, 0.1, 6.6],
      ]
      waterPoly(group, river, extras)
      waters.push(...river)
      skip = (x, z) => Math.hypot(x + 2.4, z + 5) < 3.5 || nearWater(waters, x, z, 1)
    } else if (archetype === 'river') {
      const river = [
        [-6.4, 0.1, -5.2],
        [-3.2, 0.1, -2.4],
        [-0.4, 0.1, 0.2],
        [2.2, 0.1, 2.6],
        [5.2, 0.1, 4.4],
        [7.0, 0.1, 6.6],
      ]
      waterPoly(group, river, extras)
      waters.push(...river)
      for (let i = 0; i < 6; i++) {
        add(group, geo.pebble, mat.rock, lerp(-2, 4, i / 5), 0.16, lerp(-1, 3.2, i / 5), 1.4, 1, 1.4, rand())
      }
      add(group, box(1.6, 0.08, 0.28), mat.bark, 0.4, 0.28, 0.6, 1, 1, 1, 0.4)
      skip = (x, z) => nearWater(waters, x, z, 1.15)
    } else {
      const lakes = [
        [-3.4, 2.1],
        [3.6, 2.4],
      ]
      for (const [x, r] of lakes) {
        const z = x < 0 ? -2.2 : 3.1
        const w = add(group, geo.disc, mat.water, x, 0.1, z)
        w.scale.set(r, 1, r * 0.82)
        extras.push(w)
        waters.push([x, 0.1, z, r])
      }
      for (let i = 0; i < 18; i++) {
        add(group, geo.fern, mat.flower, (rand() - 0.5) * 6, 0.18, (rand() - 0.5) * 4)
      }
      skip = (x, z) => lakes.some((l, i) => Math.hypot(x - l[0], z - (l[0] < 0 ? -2.2 : 3.1)) < l[1] * 0.9)
    }

    trees(group, rand, spots, skip)

    const bank = waters.length
      ? waters.map((p) => [p[0] + 0.9, 0, p[2] + 0.4])
      : [
          [-2, 0, -2],
          [2, 0, 0],
          [1, 0, 4],
        ]
    critter(group, creatures, actors, 'deer', mat.deer, bank, 0.032, 1.12)
    critter(group, creatures, actors, 'fox', mat.fox, [
      [4.4, 0, -3.2],
      [5.6, 0, 0.4],
      [3.8, 0, 3.6],
      [2.2, 0, 1.1],
    ], 0.05, 0.7)
    critter(group, creatures, actors, 'rabbit', mat.rabbit, [
      [5.4, 0, 5],
      [6.2, 0, 3.2],
      [4.6, 0, 2.4],
    ], 0.07, 0.48)
    critter(group, creatures, actors, 'rabbit', mat.rabbit, [
      [-5.6, 0, 2.4],
      [-4.4, 0, 4.2],
      [-6.4, 0, 5],
    ], 0.06, 0.46)
    critter(group, creatures, actors, 'frog', mat.fern, bank.slice().reverse(), 0.028, 0.42)
    makeBirds(group, creatures, actors, spots, 6, 4)

    for (let i = 0; i < 8; i++) {
      const fish = add(lodNear, geo.fish, mat.glass, 0, 0.16, 0)
      const wp = waters[i % Math.max(1, waters.length)] || [0, 0.1, 0]
      const rec = { kind: 'fish', mesh: fish, held: false, homeY: 0.16 }
      creatures.push(rec)
      actors.push({
        step(t) {
          if (rec.held) return
          const a = t * 0.7 + i
          const jump = Math.max(0, Math.sin(t * 2.1 + i * 1.3))
          fish.position.set(wp[0] + Math.sin(a) * 0.7, 0.14 + jump * 0.72, (wp[2] || 0) + Math.cos(a) * 0.5)
          fish.rotation.z = jump * 0.8
        },
      })
      const ring = add(lodNear, geo.ring, mat.foam, 0, 0.12, 0)
      ring.scale.setScalar(0.001)
      actors.push({
        step(t) {
          const jump = Math.max(0, Math.sin(t * 2.1 + i * 1.3))
          ring.position.copy(fish.position)
          ring.position.y = 0.12
          const s = jump > 0.55 ? (jump - 0.55) * 4 : 0.001
          ring.scale.set(s, 1, s)
        },
      })
    }

    for (let i = 0; i < 28; i++) {
      add(lodNear, geo.mushroom, mat.shroom, (rand() - 0.5) * 13, 0.14, (rand() - 0.5) * 13)
      add(lodNear, geo.cap, mat.shroom, (rand() - 0.5) * 13, 0.2, (rand() - 0.5) * 13)
      add(lodNear, geo.fern, mat.fern, (rand() - 0.5) * 13, 0.16, (rand() - 0.5) * 13)
      add(lodClose, geo.pebble, mat.rock, (rand() - 0.5) * 13, 0.12, (rand() - 0.5) * 13)
    }
    for (let i = 0; i < 16; i++) {
      const fly = add(lodClose, geo.star, mat.flower, 0, 1, 0)
      actors.push({
        step(t) {
          const a = t * 0.6 + i
          fly.position.set(Math.sin(a) * 5.5, 0.7 + Math.abs(Math.sin(t * 3 + i)) * 0.8, Math.cos(a * 0.8) * 5.5)
          fly.material.emissiveIntensity = 0.4 + Math.abs(Math.sin(t * 6 + i)) * 0.8
        },
      })
    }
    if (spots[2]) add(lodClose, geo.box, mat.bark, spots[2][0], spots[2][1], spots[2][2], 0.22, 0.08, 0.16)

    return { waters, spots }
  }

  function buildCity(group, lodNear, lodClose, rand, archetype, extras, creatures, actors) {
    makeSlab(group, 'city', mat.street)
    add(group, box(16.2, 0.05, 16.2), mat.street, 0, 0.08, 0)
    const buildings = []
    let waterEdge = null

    if (archetype === 'park') {
      add(group, box(7.4, 0.08, 7.4), mat.park, 0, 0.12, 0)
      const pond = add(group, geo.disc, mat.water, 0.4, 0.14, -0.2)
      pond.scale.set(1.6, 1, 1.3)
      extras.push(pond)
      add(group, box(0.35, 0.05, 6.8), mat.walk, 0, 0.16, 0)
      add(group, box(6.8, 0.05, 0.35), mat.walk, 0, 0.16, 0)
      for (let i = 0; i < 10; i++) add(lodNear, geo.fern, mat.pine, (rand() - 0.5) * 6, 0.2, (rand() - 0.5) * 6)
    } else if (archetype === 'waterfront') {
      add(group, box(16.2, 0.1, 5.2), mat.water, 0, 0.08, 5.6)
      waterEdge = 3.2
      add(group, box(10, 0.12, 0.5), mat.wall, 0, 0.18, 3.4)
      for (let i = -3; i <= 3; i++) add(group, box(0.18, 0.08, 1.4), mat.walk, i * 1.4, 0.16, 4.1)
    }

    const ring = 5.6
    if (archetype !== 'waterfront') {
      add(group, box(12.4, 0.05, 1.1), mat.street, 0, 0.1, ring)
      add(group, box(12.4, 0.05, 1.1), mat.street, 0, 0.1, -ring)
      add(group, box(1.1, 0.05, 12.4), mat.street, ring, 0.1, 0)
      add(group, box(1.1, 0.05, 12.4), mat.street, -ring, 0.1, 0)
      add(group, geo.box, mat.mark, 0, 0.14, 0, 0.9, 0.02, 0.12)
      add(group, geo.box, mat.mark, 0, 0.14, 0, 0.12, 0.02, 0.9)
    } else {
      add(group, box(12, 0.05, 1.05), mat.street, 0, 0.1, 0)
      add(group, box(1.05, 0.05, 8), mat.street, 0, 0.1, -2)
    }

    const plots = []
    if (archetype === 'park') {
      for (const x of [-5.4, -3.2, 3.2, 5.4]) {
        for (const z of [-5.4, -3.2, 3.2, 5.4]) plots.push([x, z])
      }
    } else if (archetype === 'waterfront') {
      for (const x of [-5.2, -2.6, 0, 2.6, 5.2]) {
        for (const z of [-5.4, -3.2, -1]) plots.push([x, z])
      }
    } else {
      for (const x of [-4.4, -2.2, 2.2, 4.4]) {
        for (const z of [-4.4, -2.2, 2.2, 4.4]) plots.push([x, z])
      }
      plots.push([-3.2, 0], [3.2, 0], [0, -3.2], [0, 3.2])
    }

    plots.forEach(([x, z], idx) => {
      if (waterEdge != null && z > waterEdge) return
      const floors = 2 + ((idx * 3 + (seedN(rand) % 4)) % 6)
      const w = 1.32 + (idx % 3) * 0.12
      const d = 1.26 + ((idx + 1) % 3) * 0.1
      const h = 0.55 + floors * 0.5
      const tex = facadeTex(rand, floors)
      const facade = new THREE.MeshLambertMaterial({
        map: tex,
        emissive: new THREE.Color(0x1a3344),
        emissiveIntensity: 0.28,
      })
      extras.push(tex, facade)
      const b = add(group, box(w, h, d), facade, x, h / 2 + 0.1, z)
      add(group, box(w + 0.08, 0.08, d + 0.08), mat.wall, x, h + 0.12, z)
      const rec = { mesh: b, x, z, h, lit: rand() > 0.55, facade }
      buildings.push(rec)
      if (idx % 3 === 0) {
        add(lodClose, geo.desk, mat.wall, x - 0.2, 0.72, z + 0.12)
        add(lodClose, geo.box, mat.glow, x + 0.22, 0.7, z - 0.16, 0.12, 0.08, 0.08)
        add(lodClose, geo.fern, mat.pine, x + 0.28, 0.62, z + 0.2)
        const person = add(lodClose, geo.person, idx % 2 ? mat.skin : mat.skin2, x, 0.82, z)
        actors.push({
          step(t) {
            person.position.x = x + Math.sin(t * 0.7 + idx) * 0.18
            person.position.z = z + Math.cos(t * 0.5 + idx) * 0.12
          },
        })
      }
      if (idx % 4 === 1) add(lodNear, geo.box, mat.wall, x + 0.2, h + 0.28, z, 0.22, 0.16, 0.22)
    })

    const walk = [
      [ring + 0.7, 0.2, -5],
      [ring + 0.7, 0.2, 5],
      [-ring - 0.7, 0.2, 5],
      [-ring - 0.7, 0.2, -5],
    ]
    for (let i = 0; i < 8; i++) {
      const p = add(group, geo.person, i % 2 ? mat.skin : mat.skin2, 0, 0.2, 0)
      const rec = { kind: 'walker', mesh: p, held: false, homeY: 0.2, scatter: 0 }
      creatures.push(rec)
      actors.push({
        step(t) {
          if (rec.held) return
          const u = (t * 0.038 + i * 0.1 + rec.scatter) % 1
          const pos = pathPoint(walk, u)
          const nxt = pathPoint(walk, u + 0.01)
          p.position.set(pos.x, 0.2, pos.z)
          p.rotation.y = heading(pos, nxt)
        },
      })
    }
    critter(group, creatures, actors, 'dog', mat.fox, walk, 0.055, 0.4)
    for (let i = 0; i < 5; i++) {
      const p = add(group, geo.bird, mat.skin2, 0, 2.4, 0)
      const rec = { kind: 'pigeon', mesh: p, held: false, homeY: 2.4 }
      creatures.push(rec)
      actors.push({
        step(t) {
          if (rec.held) return
          const a = t * 0.5 + i
          p.position.set(Math.sin(a) * 5.2, 2.2 + Math.sin(t * 3 + i) * 0.35, Math.cos(a) * 5.2)
          p.rotation.y = a + 1.2
        },
      })
    }

    const cars = []
    const loop = []
    const s = 5.6
    for (let i = 0; i < 40; i++) {
      const u = i / 40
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
      const portal = Math.abs(x) > 5.2 || Math.abs(z) > 5.2
      loop.push([x, portal ? -0.5 : 0.18, z])
    }
    for (let i = 0; i < 5; i++) {
      const body = add(group, geo.car, i % 2 ? mat.carA : mat.carB, 0, 0.22, 0)
      add(body, geo.cabin, mat.glass, 0.04, 0.12, 0)
      const rec = { kind: 'car', mesh: body, held: false, homeY: 0.22, reroute: 0 }
      creatures.push(rec)
      cars.push(rec)
      actors.push({
        step(t) {
          if (rec.held) return
          const u = (t * 0.05 + i / 5 + rec.reroute) % 1
          const p = pathPoint(loop, u)
          const q = pathPoint(loop, u + 0.02)
          body.position.set(p.x, 0.18 + p.y, p.z)
          body.rotation.y = heading(p, q)
          body.visible = p.y > -0.45
        },
      })
    }

    for (let i = 0; i < 4; i++) {
      add(lodNear, geo.desk, mat.wall, -6.4 + i * 0.7, 0.22, 6.4)
      add(lodNear, geo.person, mat.skin, -6.3 + i * 0.7, 0.32, 6.55)
    }

    return { buildings, cars, walk }
  }

  function seedN(rand) {
    return (rand() * 1000) | 0
  }

  function buildSpace(group, lodNear, lodClose, rand, archetype, extras, creatures, actors) {
    makeSlab(group, 'space', mat.moon)
    add(group, box(16.2, 0.08, 16.2), mat.moon, 0, 0.08, 0)
    const craters = []
    const homes = []
    let ship = null

    const craterList =
      archetype === 'canyon'
        ? [
            [0.2, 0.4, 1.1],
            [4.6, -4.2, 1.4],
            [-5.2, 3.6, 1.2],
          ]
        : [
            [3.2, 2.4, 1.6],
            [-4.1, -1.2, 2.0],
            [1.1, -4.6, 1.3],
            [-2.4, 4.0, 1.1],
            [5.4, -3.2, 0.95],
          ]
    if (archetype === 'desert') craterList.push([0.2, 0.6, 0.8], [-5.6, 2.8, 1.3])
    for (const [x, z, r] of craterList) {
      const rim = add(group, geo.rim, mat.rim, x, 0.12, z)
      rim.scale.set(r, 1, r)
      const hole = add(group, geo.crater, mat.crater, x, 0.08, z)
      hole.scale.set(r * 0.78, 1, r * 0.78)
      craters.push({ x, z, r })
      for (let i = 0; i < 5; i++) {
        const ring = add(lodClose, geo.ring, mat.rim, x, 0.14 + i * 0.02, z)
        ring.scale.set(r * (0.55 + i * 0.08), 1, r * (0.55 + i * 0.08))
      }
    }

    if (archetype === 'canyon') {
      add(group, box(16, 1.6, 2.4), mat.rim, 0, 0.9, -3.6)
      add(group, box(16, 1.3, 2.2), mat.rock, 0, 0.75, 3.8)
      add(group, box(2.2, 1.1, 2.2), mat.hull, -5.4, 0.7, 0.2)
    }

    for (let i = 0; i < 22; i++) {
      const x = (rand() - 0.5) * 14
      const z = (rand() - 0.5) * 14
      if (craters.some((c) => Math.hypot(x - c.x, z - c.z) < c.r * 0.75)) continue
      add(group, box(0.2 + rand() * 0.4, 0.1 + rand() * 0.22, 0.18 + rand() * 0.3), mat.rim, x, 0.16, z, 1, 1, 1, rand() * 6)
    }

    if (archetype !== 'alien') {
      ship = new THREE.Group()
      ship.position.set(-3.2, 0.95, -3.1)
      ship.rotation.z = -0.16
      ship.rotation.y = 0.46
      group.add(ship)
      add(ship, geo.hull, mat.hull, 0, 0.7, 0)
      add(ship, geo.nose, mat.accent, 0, 1.85, 0)
      add(ship, geo.fin, mat.hull, 0.42, 0.2, 0)
      add(ship, geo.fin, mat.hull, -0.42, 0.2, 0)
      add(ship, geo.beacon, mat.beacon, 0.18, 1.4, 0.18)
      actors.push({
        step(t) {
          mat.beacon.emissiveIntensity = ship.userData.pulse > 0 ? 1.6 : Math.sin(t * 4) > 0 ? 1.2 : 0.2
          if (ship.userData.pulse > 0) ship.userData.pulse -= 0.016
        },
      })
      ship.userData.pulse = 0
    }

    if (archetype === 'alien') {
      for (let i = 0; i < 7; i++) {
        const x = (rand() - 0.5) * 11
        const z = (rand() - 0.5) * 11
        const d = add(group, geo.dome, mat.dome, x, 0.1, z)
        d.scale.setScalar(0.7 + rand() * 0.45)
        homes.push({ x, z, mesh: d })
        add(lodClose, geo.person, mat.alien, x, 0.28, z)
        add(lodClose, geo.glow, mat.glow, x, 0.22, z, 0.5, 0.04, 0.5)
      }
      for (let i = 0; i < 20; i++) {
        add(group, geo.crystal, mat.crystal, (rand() - 0.5) * 12, 0.22, (rand() - 0.5) * 12)
      }
    }

    for (let i = 0; i < 12; i++) {
      add(lodNear, geo.crystal, mat.crystal, (rand() - 0.5) * 13, 0.2, (rand() - 0.5) * 13)
    }

    const rover = new THREE.Group()
    group.add(rover)
    add(rover, geo.rover, mat.rover, 0, 0.18, 0)
    add(rover, geo.dish, mat.accent, 0.12, 0.34, 0)
    const scan = add(rover, box(0.04, 0.02, 1.5), mat.accent, 0.22, 0.14, 0.7)
    const roverRec = { kind: 'rover', mesh: rover, held: false, homeY: 0.12, scan }
    creatures.push(roverRec)
    const roverPath = [
      [2.4, 0, 1.4],
      [4.6, 0, 0.1],
      [3.8, 0, -2.6],
      [1.2, 0, -3.4],
      [-0.4, 0, -1.6],
      [2.4, 0, 1.4],
    ]
    actors.push({
      step(t) {
        if (roverRec.held) return
        const u = (t * 0.028) % 1
        const p = pathPoint(roverPath, u)
        const q = pathPoint(roverPath, u + 0.02)
        rover.position.set(p.x, 0.12, p.z)
        rover.rotation.y = heading(p, q)
        scan.scale.z = 0.6 + Math.abs(Math.sin(t * 4)) * 0.8
      },
    })

    const hide = craters[1] || craters[0]
    const alien = new THREE.Group()
    group.add(alien)
    add(alien, geo.alien, mat.alien, 0, 0.14, 0)
    add(alien, geo.head, mat.alien, 0, 0.22, 0)
    add(alien, geo.eye, mat.accent, 0.05, 0.26, 0.06)
    add(alien, geo.eye, mat.accent, -0.05, 0.26, 0.06)
    const alienRec = { kind: 'alien', mesh: alien, held: false, homeY: 0.22 }
    creatures.push(alienRec)
    actors.push({
      step(t) {
        if (alienRec.held) return
        const u = t % 7.4
        let y = -0.28
        if (u < 1.1) y = lerp(-0.28, 0.22, u / 1.1)
        else if (u < 3.5) y = 0.22
        else if (u < 4.5) y = lerp(0.22, -0.28, (u - 3.5) / 1)
        alien.position.set(hide.x, y, hide.z)
        alien.rotation.y = u > 1.1 && u < 3.5 ? Math.sin((u - 1.1) * 3) * 0.7 : 0
      },
    })
    critter(group, creatures, actors, 'critter', mat.alien, [
      [4.2, 0, 4],
      [5.6, 0, 1.2],
      [3.4, 0, -1],
      [1.6, 0, 2.2],
    ], 0.045, 0.5)
    if (archetype === 'alien') {
      critter(group, creatures, actors, 'alien', mat.alien, [
        [-4, 0, 3],
        [-2, 0, 5],
        [1, 0, 4],
        [-1, 0, 1.4],
      ], 0.04, 0.7)
      critter(group, creatures, actors, 'critter', mat.crystal, [
        [-5.4, 0, -3],
        [-3.2, 0, -4.4],
        [-1.4, 0, -2.2],
      ], 0.05, 0.42)
    }

    for (let i = 0; i < 6; i++) {
      const peek = add(lodClose, geo.alien, mat.alien, 0, -0.2, 0)
      const c = craters[i % craters.length]
      actors.push({
        step(t) {
          const u = (t + i * 1.7) % 5
          peek.position.set(c.x + 0.4, u < 1.2 ? lerp(-0.2, 0.16, u / 1.2) : u < 2 ? 0.16 : -0.2, c.z + 0.3)
        },
      })
    }

    for (let i = 0; i < 18; i++) {
      const st = add(group, geo.star, mat.star, (rand() - 0.5) * 18, 6 + rand() * 4, (rand() - 0.5) * 18)
      actors.push({
        step(t) {
          st.material.emissiveIntensity = 0.4 + Math.sin(t * 3 + i) * 0.5
        },
      })
    }

    return { craters, homes, ship }
  }

  function build(theme, seed) {
    if (live) {
      try {
        live.dispose()
      } catch {
        /* */
      }
      live = null
    }
    const rand = rng(seed)
    const list = ARCH[theme] || ARCH.forest
    const archetype = list[seed % list.length]
    const group = new THREE.Group()
    const lodNear = new THREE.Group()
    const lodClose = new THREE.Group()
    group.add(lodNear, lodClose)
    const extras = []
    const creatures = []
    const actors = []
    let meta = {}
    if (theme === 'city') meta = buildCity(group, lodNear, lodClose, rand, archetype, extras, creatures, actors)
    else if (theme === 'space') meta = buildSpace(group, lodNear, lodClose, rand, archetype, extras, creatures, actors)
    else meta = buildForest(group, lodNear, lodClose, rand, archetype, extras, creatures, actors)

    const shadow = add(group, geo.shadow, mat.shadow, 0, -8, 0)
    shadow.visible = false

    let reactions = 0
    const bloom = []

    function drop(kind, x, z) {
      const tx = Math.max(-7, Math.min(7, Math.round(x)))
      const tz = Math.max(-7, Math.min(7, Math.round(z)))
      reactions += 1
      if (theme === 'forest') {
        if (kind === 'fish') {
          const pond = add(group, geo.disc, mat.water, tx, 0.12, tz)
          pond.scale.set(0.9, 1, 0.75)
          extras.push(pond)
          bloom.push(pond)
        } else if (kind === 'bird') {
          for (let i = 0; i < 4; i++) {
            const b = add(group, geo.bird, mat.bird, tx, 2.2, tz)
            extras.push(b)
            const t0 = performance.now() / 1000
            actors.push({
              step(t) {
                b.position.set(tx + Math.sin((t - t0) * 3 + i) * 1.2, 2.4 + Math.sin(t * 8 + i) * 0.3, tz + Math.cos((t - t0) * 3 + i) * 1.2)
              },
            })
          }
        } else {
          const fl = add(group, geo.fern, mat.flower, tx + 0.2, 0.18, tz)
          const tr = add(group, geo.canopy, mat.pine, tx, 1.1, tz)
          tr.scale.setScalar(0.55)
          extras.push(fl, tr)
          bloom.push(fl, tr)
        }
      } else if (theme === 'city') {
        if (kind === 'car') {
          for (const c of creatures) if (c.kind === 'walker') c.scatter = (c.scatter || 0) + 0.17
          for (const c of creatures) if (c.kind === 'car' && c !== arguments[3]) c.reroute = (c.reroute || 0) + 0.12
        } else if (kind === 'pigeon') {
          const p = add(group, geo.bird, mat.skin2, tx, 2.6, tz)
          extras.push(p)
        } else {
          const near = (meta.buildings || []).slice().sort((a, b) => Math.hypot(a.x - tx, a.z - tz) - Math.hypot(b.x - tx, b.z - tz))[0]
          if (near?.facade) {
            near.facade.emissiveIntensity = 0.85
            near.lit = true
            const glow = add(group, geo.glow, mat.glow, near.x, near.h * 0.55, near.z)
            glow.scale.set(1.1, near.h, 1.1)
            extras.push(glow)
          } else {
            add(group, geo.glow, mat.glow, tx, 0.2, tz, 1.2, 0.04, 1.2)
          }
        }
      } else {
        if (kind === 'rover') {
          const cr = (meta.craters || []).slice().sort((a, b) => Math.hypot(a.x - tx, a.z - tz) - Math.hypot(b.x - tx, b.z - tz))[0]
          if (cr) {
            for (let i = 0; i < 6; i++) {
              const v = add(group, geo.crystal, mat.crystal, cr.x + Math.cos(i) * cr.r * 0.4, 0.18, cr.z + Math.sin(i) * cr.r * 0.4)
              extras.push(v)
            }
          }
        } else if (kind === 'alien' || kind === 'critter') {
          const d = add(group, geo.dome, mat.dome, tx, 0.1, tz)
          d.scale.setScalar(0.55)
          add(group, geo.crystal, mat.crystal, tx + 0.35, 0.22, tz)
          extras.push(d)
        } else if (meta.ship) {
          meta.ship.userData.pulse = 1.4
        }
      }
      return reactions
    }

    const world = {
      group,
      theme,
      seed,
      archetype,
      creatures,
      lodNear,
      lodClose,
      shadow,
      meta,
      drop,
      reactions: () => reactions,
      setLod(zoom) {
        lodNear.visible = zoom >= 1.65
        lodClose.visible = zoom >= 2.55
      },
      update(t, dt) {
        for (const a of actors) a.step(t, dt)
      },
      dispose() {
        root.remove(group)
        group.traverse((obj) => {
          if (obj.geometry && obj.geometry.dispose && !Object.values(geo).includes(obj.geometry)) {
            try {
              obj.geometry.dispose()
            } catch {
              /* */
            }
          }
        })
        for (const e of extras) e.dispose?.()
      },
    }
    live = world
    root.add(group)
    world.setLod(1)
    return world
  }

  return {
    root,
    build,
    disposeAll() {
      live?.dispose()
      for (const g of Object.values(geo)) g.dispose()
      for (const m of Object.values(mat)) m.dispose()
    },
  }
}
