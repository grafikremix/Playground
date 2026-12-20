import * as THREE from 'three'
import { createGrid, meshTerrain, rimLines, noise2, rng } from './terrain.js'
import { createKit, createRings, createGrowth, stepCreature, NEAR } from './kit.js'
import { shapeForest, decorateForest, FOREST_ARCH, FOREST_NAMES } from './forest.js'
import { shapeCity, decorateCity, CITY_ARCH, CITY_NAMES } from './city.js'
import { shapeSpace, decorateSpace, SPACE_ARCH, SPACE_NAMES } from './space.js'

export const THEMES = {
  forest: { arch: FOREST_ARCH, names: FOREST_NAMES, shape: shapeForest, decorate: decorateForest },
  city: { arch: CITY_ARCH, names: CITY_NAMES, shape: shapeCity, decorate: decorateCity },
  space: { arch: SPACE_ARCH, names: SPACE_NAMES, shape: shapeSpace, decorate: decorateSpace },
}

export function archetypeFor(theme, seed) {
  const list = THEMES[theme].arch
  return list[(seed >>> 3) % list.length]
}

export function buildWorld(theme, seed, uTime) {
  const def = THEMES[theme] || THEMES.forest
  const archetype = archetypeFor(theme, seed)
  const rand = rng(seed)
  const nz = noise2(seed)
  const kit = createKit(uTime)
  const group = new THREE.Group()
  const root = new THREE.Group()
  const near = new THREE.Group()
  const close = new THREE.Group()
  group.add(root, near, close)
  const grid = createGrid()
  def.shape({ grid, rand, nz, archetype, seed })

  const terrain = meshTerrain(grid, theme, seed)
  kit.track(terrain.geometry)
  const ground = new THREE.Mesh(terrain.geometry, kit.mat(0xffffff, { vertexColors: true }))
  ground.name = 'ground'
  root.add(ground)
  const rimGeo = kit.track(rimLines(grid))
  const rim = new THREE.LineSegments(rimGeo, kit.trackMat(new THREE.LineBasicMaterial({ color: 0xb7ecff, transparent: true, opacity: 0.55 })))
  root.add(rim)

  let fades = { near: 0, close: 0 }
  const rings = createRings(kit, near, 0xd8f4ff)
  const fx = createRings(kit, root, 0xb7ecff)
  const glow = createRings(kit, root, 0x7dffc8)
  const growth = createGrowth()
  const ctx = {
    kit,
    grid,
    rand,
    nz,
    seed,
    archetype,
    root,
    near,
    close,
    rings,
    fx,
    glow,
    growth,
    uTime,
    fades: () => fades,
    registerLod: (layer, m) => kit.registerLod(layer, m),
    registerShader: (layer, m) => kit.trackMat(m),
  }
  const life = def.decorate(ctx)
  const world = {
    theme,
    seed,
    archetype,
    name: def.names[archetype],
    group,
    grid,
    ground,
    creatures: life.creatures,
    roofs: life.roofs,
    sky: !!life.sky,
    extra: life.extra || {},
    rand: rng(seed ^ 0xbeef),
    reactions: 0,
    lastReaction: '',
    reactionLog: [],
    splash: life.splash,
  }

  world.setLod = (zoom) => {
    fades = kit.setLod(zoom)
    return fades
  }

  world.fades = () => fades

  world.update = (t, dt, zoom) => {
    for (const c of world.creatures) {
      stepCreature(c, dt, t, world)
      if (c.minZoom) {
        const show = c.held ? 1 : Math.min(1, Math.max(0, (zoom - c.minZoom + 0.2) / 0.3))
        c.mesh.visible = show > 0.02
        if (c.ai !== 'lane') c.mesh.scale.setScalar(Math.max(0.001, show))
      }
    }
    life.update(t, dt, zoom)
    rings.update(dt)
    fx.update(dt)
    glow.update(dt)
    growth.update(dt)
  }

  world.drop = (c, x, z) => {
    const kind = life.drop(c, x, z)
    if (kind) {
      world.reactions += 1
      world.lastReaction = kind
      world.reactionLog.push(kind)
    }
    return kind
  }

  world.pickable = (c, zoom) => !c.minZoom || zoom >= c.minZoom - 0.1 || zoom >= NEAR

  world.dispose = () => {
    group.removeFromParent()
    kit.dispose()
  }

  return world
}
