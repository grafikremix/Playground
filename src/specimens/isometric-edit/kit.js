import * as THREE from 'three'
import { N, S, HALF, cellAt, cellCenter } from './terrain.js'

export const NEAR = 1.8
export const CLOSE = 3.0

export function smooth(a, b, v) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// Owns every geometry/material a world allocates so a world switch frees the GPU.
export function createKit(uTime) {
  const geos = []
  const mats = []
  const texs = []
  const geoCache = new Map()
  const lodMats = { near: [], close: [] }

  function track(g) {
    geos.push(g)
    return g
  }

  function box(w, h, d) {
    const k = `b${w.toFixed(3)}:${h.toFixed(3)}:${d.toFixed(3)}`
    if (!geoCache.has(k)) geoCache.set(k, track(new THREE.BoxGeometry(w, h, d)))
    return geoCache.get(k)
  }

  function cached(key, make) {
    if (!geoCache.has(key)) geoCache.set(key, track(make()))
    return geoCache.get(key)
  }

  function mat(color, opts = {}) {
    const m = new THREE.MeshLambertMaterial({ color, ...opts })
    mats.push(m)
    return m
  }

  function basic(color, opts = {}) {
    const m = new THREE.MeshBasicMaterial({ color, ...opts })
    mats.push(m)
    return m
  }

  function registerLod(layer, m) {
    if (!mats.includes(m)) mats.push(m)
    m.transparent = true
    if (m.userData.base == null) m.userData.base = 1
    lodMats[layer].push(m)
    return m
  }

  function trackMat(m) {
    mats.push(m)
    return m
  }

  function lod(layer, color, opts = {}, kind = 'lambert') {
    const m = kind === 'basic' ? basic(color, { transparent: true, ...opts }) : mat(color, { transparent: true, ...opts })
    m.userData.base = opts.opacity ?? 1
    lodMats[layer].push(m)
    return m
  }

  function swayMat(color, opts = {}, amount = 0.05) {
    const m = mat(color, opts)
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
            float sw = sin(uTime * 1.35 + instanceMatrix[3].x * 0.9 + instanceMatrix[3].z * 0.6);
            transformed.x += sw * ${amount.toFixed(3)} * max(0.0, position.y + 0.4);
            transformed.z += cos(uTime * 1.1 + instanceMatrix[3].z * 0.8) * ${(amount * 0.6).toFixed(3)} * max(0.0, position.y + 0.4);
          #endif`,
        )
    }
    m.customProgramCacheKey = () => `sway${amount}`
    return m
  }

  function tex(t) {
    texs.push(t)
    return t
  }

  const dummy = new THREE.Object3D()
  function instanced(geo, material, items, parent) {
    if (!items.length) return null
    const im = new THREE.InstancedMesh(geo, material, items.length)
    items.forEach((it, k) => {
      dummy.position.set(it.x, it.y, it.z)
      dummy.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0)
      const s = it.s ?? 1
      dummy.scale.set(it.sx ?? s, it.sy ?? s, it.sz ?? s)
      dummy.updateMatrix()
      im.setMatrixAt(k, dummy.matrix)
      if (it.color != null) im.setColorAt(k, new THREE.Color(it.color))
    })
    im.instanceMatrix.needsUpdate = true
    if (im.instanceColor) im.instanceColor.needsUpdate = true
    parent.add(im)
    return im
  }

  function mesh(geo, material, x, y, z, parent) {
    const m = new THREE.Mesh(geo, material)
    m.position.set(x, y, z)
    parent?.add(m)
    return m
  }

  function setLod(zoom) {
    const fades = { near: smooth(NEAR - 0.3, NEAR + 0.25, zoom), close: smooth(CLOSE - 0.4, CLOSE + 0.3, zoom) }
    for (const layer of ['near', 'close']) {
      for (const m of lodMats[layer]) {
        m.opacity = m.userData.base * fades[layer]
        m.visible = fades[layer] > 0.01
      }
    }
    return fades
  }

  function dispose() {
    for (const g of geos) g.dispose()
    for (const m of mats) m.dispose()
    for (const t of texs) t.dispose()
  }

  return { box, cached, mat, basic, lod, registerLod, trackMat, swayMat, tex, instanced, mesh, setLod, dispose, track }
}

export function heightAt(grid, x, z, { swim = false } = {}) {
  const c = cellAt(x, z)
  if (!c) return 0
  const cell = grid.at(c.i, c.j)
  if (cell.water != null) return swim ? cell.water : cell.water
  return cell.h
}

export function cellOf(grid, x, z) {
  const c = cellAt(x, z)
  return c ? grid.at(c.i, c.j) : null
}

export function randomCell(grid, r, test, tries = 60) {
  for (let k = 0; k < tries; k++) {
    const i = (r() * N) | 0
    const j = (r() * N) | 0
    const c = grid.at(i, j)
    if (test(c)) return c
  }
  return null
}

export function jitterIn(c, r, pad = 0.15) {
  const p = cellCenter(c.i, c.j)
  return { x: p.x + (r() - 0.5) * (S - pad * 2), z: p.z + (r() - 0.5) * (S - pad * 2) }
}

const LIMIT = HALF - 0.2

export function clampWorld(v) {
  return Math.max(-LIMIT, Math.min(LIMIT, v))
}

// Creature brains. Each creature is { kind, mesh, ai, x, z, y, ... }.
export function stepCreature(c, dt, t, world) {
  if (c.held) return
  const g = world.grid
  switch (c.ai) {
    case 'walk': {
      if (c.wait > 0) {
        c.wait -= dt
      } else if (c.tx == null) {
        for (let k = 0; k < 10; k++) {
          const ang = world.rand() * Math.PI * 2
          const d = 0.6 + world.rand() * (c.range || 2.4)
          const tx = clampWorld(c.x + Math.cos(ang) * d)
          const tz = clampWorld(c.z + Math.sin(ang) * d)
          const cell = cellOf(g, tx, tz)
          const here = heightAt(g, c.x, c.z)
          if (cell && c.habitat(cell, tx, tz) && Math.abs(heightAt(g, tx, tz) - here) < (c.climb ?? 0.75)) {
            c.tx = tx
            c.tz = tz
            break
          }
        }
        if (c.tx == null) c.wait = 0.4
      } else {
        const dx = c.tx - c.x
        const dz = c.tz - c.z
        const d = Math.hypot(dx, dz)
        const sp = (c.fleeT > 0 ? c.speed * 3 : c.speed) * dt
        if (d < sp + 0.01) {
          c.x = c.tx
          c.z = c.tz
          c.tx = null
          c.wait = 0.5 + world.rand() * (c.pause || 2.4)
        } else {
          c.x += (dx / d) * sp
          c.z += (dz / d) * sp
          c.heading = Math.atan2(dx, dz)
        }
      }
      if (c.fleeT > 0) c.fleeT -= dt
      const ground = heightAt(g, c.x, c.z)
      const moving = c.tx != null
      const hop = c.hop ? Math.abs(Math.sin(t * c.hop + c.phase)) * (moving ? c.hopH || 0.08 : 0) : moving ? Math.abs(Math.sin(t * 9 + c.phase)) * 0.02 : 0
      c.y += (ground + hop - c.y) * Math.min(1, dt * 14)
      break
    }
    case 'fly': {
      if (c.perch) {
        c.perchT -= dt
        c.x += (c.perch.x - c.x) * Math.min(1, dt * 3)
        c.z += (c.perch.z - c.z) * Math.min(1, dt * 3)
        c.y += (c.perch.y - c.y) * Math.min(1, dt * 3)
        if (c.perchT <= 0) c.perch = null
      } else {
        c.ang += dt * c.speed * c.dir
        const tx = c.ax + Math.cos(c.ang) * c.rad
        const tz = c.az + Math.sin(c.ang) * c.rad * 0.8
        c.heading = Math.atan2(tx - c.x, tz - c.z)
        c.x = tx
        c.z = tz
        c.y += (c.alt + Math.sin(t * 1.3 + c.phase) * 0.18 - c.y) * Math.min(1, dt * 2)
        if (c.perches?.length && world.rand() < dt * 0.05) {
          c.perch = c.perches[(world.rand() * c.perches.length) | 0]
          c.perchT = 2 + world.rand() * 4
        }
      }
      if (c.wings) {
        const flap = c.perch ? 0.1 : Math.sin(t * 16 + c.phase) * 0.7
        c.wings[0].rotation.z = flap
        c.wings[1].rotation.z = -flap
      }
      break
    }
    case 'swim': {
      if (c.jump) {
        c.jump.t += dt
        const k = c.jump.t / c.jump.d
        c.x = c.jump.x0 + (c.jump.x1 - c.jump.x0) * k
        c.z = c.jump.z0 + (c.jump.z1 - c.jump.z0) * k
        c.y = c.jump.y + Math.sin(Math.PI * Math.min(1, k)) * c.jump.hgt
        c.mesh.rotation.x = -Math.cos(Math.PI * Math.min(1, k)) * 0.9
        if (k >= 1) {
          world.splash?.(c.x, c.jump.y, c.z)
          c.jump = null
          c.mesh.rotation.x = 0
          c.next = 2 + world.rand() * 5
        }
        break
      }
      c.next -= dt
      if (c.tx == null || Math.hypot(c.tx - c.x, c.tz - c.z) < 0.05) {
        for (let k = 0; k < 8; k++) {
          const tx = clampWorld(c.x + (world.rand() - 0.5) * 2)
          const tz = clampWorld(c.z + (world.rand() - 0.5) * 2)
          const cell = cellOf(g, tx, tz)
          if (cell && cell.water != null) {
            c.tx = tx
            c.tz = tz
            break
          }
        }
      }
      if (c.tx != null) {
        const dx = c.tx - c.x
        const dz = c.tz - c.z
        const d = Math.hypot(dx, dz) || 1
        c.x += (dx / d) * c.speed * dt
        c.z += (dz / d) * c.speed * dt
        c.heading = Math.atan2(dx, dz)
      }
      const wl = heightAt(g, c.x, c.z)
      c.y = wl - 0.03
      if (c.next <= 0 && c.tx != null) {
        const ang = c.heading
        const dist = 0.5 + world.rand() * 0.4
        const x1 = clampWorld(c.x + Math.sin(ang) * dist)
        const z1 = clampWorld(c.z + Math.cos(ang) * dist)
        const cell = cellOf(g, x1, z1)
        if (cell && cell.water != null) {
          world.splash?.(c.x, wl, c.z)
          c.jump = { t: 0, d: 0.75, x0: c.x, z0: c.z, x1, z1, y: wl, hgt: 0.45 + world.rand() * 0.25 }
        } else c.next = 1
      }
      break
    }
    case 'lane': {
      const l = c.lane
      if (c.stopT > 0) c.stopT -= dt
      else {
        const v = c.speed * l.dir * dt
        if (l.axis === 'x') c.x += v
        else c.z += v
      }
      const along = l.axis === 'x' ? c.x : c.z
      if (along > HALF + 0.2) {
        if (l.axis === 'x') c.x = -HALF - 0.2
        else c.z = -HALF - 0.2
      } else if (along < -HALF - 0.2) {
        if (l.axis === 'x') c.x = HALF + 0.2
        else c.z = HALF + 0.2
      }
      if (l.axis === 'x') c.z += (l.c - c.z) * Math.min(1, dt * 4)
      else c.x += (l.c - c.x) * Math.min(1, dt * 4)
      c.heading = l.axis === 'x' ? (l.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : l.dir > 0 ? 0 : Math.PI
      const edge = Math.max(Math.abs(c.x), Math.abs(c.z))
      const s = edge > HALF - 0.1 ? Math.max(0.001, (HALF + 0.2 - edge) / 0.3) : 1
      c.mesh.scale.setScalar(s)
      c.y = 0.18
      break
    }
    case 'loop': {
      const p = c.loop
      if (c.fleeT > 0) {
        c.fleeT -= dt
        c.x = clampWorld(c.x + c.fvx * dt)
        c.z = clampWorld(c.z + c.fvz * dt)
        c.heading = Math.atan2(c.fvx, c.fvz)
        c.y = heightAt(g, c.x, c.z) + Math.abs(Math.sin(t * 16 + c.phase)) * 0.03
        if (c.fleeT <= 0) c.s = nearestOnLoop(p, c.x, c.z)
        break
      }
      c.s = (c.s + c.speed * c.dir * dt + p.len) % p.len
      const q = pointOnLoop(p, c.s)
      c.x += (q.x - c.x) * Math.min(1, dt * 6)
      c.z += (q.z - c.z) * Math.min(1, dt * 6)
      c.heading = q.heading + (c.dir < 0 ? Math.PI : 0)
      c.y = heightAt(g, c.x, c.z) + Math.abs(Math.sin(t * 10 + c.phase)) * 0.015
      if (world.rand() < dt * 0.05) c.dir *= -1
      break
    }
    case 'perch': {
      if (c.hopTo) {
        c.hopTo.t += dt
        const k = Math.min(1, c.hopTo.t / c.hopTo.d)
        c.x = c.hopTo.x0 + (c.hopTo.x1 - c.hopTo.x0) * k
        c.z = c.hopTo.z0 + (c.hopTo.z1 - c.hopTo.z0) * k
        c.y = c.hopTo.y0 + (c.hopTo.y1 - c.hopTo.y0) * k + Math.sin(Math.PI * k) * 0.6
        c.heading = Math.atan2(c.hopTo.x1 - c.hopTo.x0, c.hopTo.z1 - c.hopTo.z0)
        if (c.wings) {
          const f = Math.sin(t * 20) * 0.8
          c.wings[0].rotation.z = f
          c.wings[1].rotation.z = -f
        }
        if (k >= 1) {
          c.hopTo = null
          c.wait = 1.5 + world.rand() * 4
        }
      } else {
        c.wait -= dt
        if (c.head) c.head.position.y = c.headY - Math.max(0, Math.sin(t * 5 + c.phase)) * 0.02
        if (c.wings) {
          c.wings[0].rotation.z = 0
          c.wings[1].rotation.z = 0
        }
        if (c.wait <= 0 && world.roofs?.length) {
          const roof = world.roofs[(world.rand() * world.roofs.length) | 0]
          c.hopTo = { t: 0, d: 1.2, x0: c.x, z0: c.z, y0: c.y, x1: roof.x + (world.rand() - 0.5) * roof.w * 0.6, z1: roof.z + (world.rand() - 0.5) * roof.d * 0.6, y1: roof.y }
        }
      }
      break
    }
    case 'hover': {
      c.ang += dt * c.speed
      c.x = clampWorld(c.ax + Math.cos(c.ang) * c.rad)
      c.z = clampWorld(c.az + Math.sin(c.ang * 1.3) * c.rad)
      c.y = heightAt(g, c.x, c.z) + c.alt + Math.sin(t * 2 + c.phase) * 0.08
      c.heading = c.ang
      break
    }
    default:
      break
  }
  c.mesh.position.set(c.x, c.y, c.z)
  c.mesh.rotation.y = c.heading || 0
}

export function makeLoop(x0, z0, x1, z1) {
  const w = x1 - x0
  const d = z1 - z0
  return { x0, z0, x1, z1, len: 2 * (w + d) }
}

export function pointOnLoop(p, s) {
  const w = p.x1 - p.x0
  const d = p.z1 - p.z0
  if (s < w) return { x: p.x0 + s, z: p.z0, heading: Math.PI / 2 }
  s -= w
  if (s < d) return { x: p.x1, z: p.z0 + s, heading: 0 }
  s -= d
  if (s < w) return { x: p.x1 - s, z: p.z1, heading: -Math.PI / 2 }
  s -= w
  return { x: p.x0, z: p.z1 - s, heading: Math.PI }
}

export function nearestOnLoop(p, x, z) {
  let best = 0
  let bestD = Infinity
  for (let s = 0; s < p.len; s += 0.1) {
    const q = pointOnLoop(p, s)
    const d = Math.hypot(q.x - x, q.z - z)
    if (d < bestD) {
      bestD = d
      best = s
    }
  }
  return best
}

export function creature(kind, mesh, props) {
  return { kind, mesh, x: 0, y: 0, z: 0, heading: 0, phase: Math.random() * 6, wait: 0, tx: null, held: false, minZoom: 0, ...props }
}

export function placeAt(c, x, z, y) {
  c.x = x
  c.z = z
  c.y = y
  c.mesh.position.set(x, y, z)
}

// Expanding ring used by splashes, pings and bioluminescent ripples.
export function createRings(kit, parent, color, { basic = true, max = 24 } = {}) {
  const geo = kit.cached('ring', () => new THREE.RingGeometry(0.86, 1, 28))
  const list = []
  for (let k = 0; k < max; k++) {
    const m = (basic ? kit.basic : kit.mat)(color, { transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
    const r = new THREE.Mesh(geo, m)
    r.rotation.x = -Math.PI / 2
    r.visible = false
    parent.add(r)
    list.push({ mesh: r, t: 1, d: 1, size: 1 })
  }
  let cursor = 0
  return {
    spawn(x, y, z, size = 0.5, dur = 0.9, peak = 0.8) {
      const it = list[cursor++ % list.length]
      it.mesh.position.set(x, y + 0.02, z)
      it.t = 0
      it.d = dur
      it.size = size
      it.peak = peak
      it.mesh.visible = true
    },
    update(dt) {
      for (const it of list) {
        if (it.t >= it.d) {
          it.mesh.visible = false
          continue
        }
        it.t += dt
        const k = Math.min(1, it.t / it.d)
        it.mesh.scale.setScalar(0.05 + it.size * k)
        it.mesh.material.opacity = (1 - k) * (it.peak ?? 0.8)
      }
    },
  }
}

// Things that grow in after a drop: scale from 0 with a little overshoot.
export function createGrowth() {
  const items = []
  return {
    add(obj, delay = 0, dur = 0.8, target = 1) {
      obj.scale.setScalar(0.0001)
      items.push({ obj, t: -delay, dur, target })
    },
    update(dt) {
      for (let k = items.length - 1; k >= 0; k--) {
        const it = items[k]
        it.t += dt
        if (it.t < 0) continue
        const x = Math.min(1, it.t / it.dur)
        const back = 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2)
        it.obj.scale.setScalar(Math.max(0.0001, back * it.target))
        if (x >= 1) {
          it.obj.scale.setScalar(it.target)
          items.splice(k, 1)
        }
      }
    },
    get active() {
      return items.length
    },
  }
}
