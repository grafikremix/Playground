// Water is drawn as a field, not as dots: particles splat soft kernels into a half-res density
// buffer (r = body, g = foam, b = mist) and a full-screen pass thresholds it into one surface.

const SPLAT_VS = `
attribute vec2 aPos;
attribute vec2 aData;
uniform vec2 uView;
uniform float uScale;
uniform float uBody;
uniform float uMist;
varying vec2 vData;
void main() {
  vec2 clip = vec2(aPos.x / uView.x * 2.0 - 1.0, 1.0 - aPos.y / uView.y * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);
  float mist = step(1.5, aData.y);
  gl_PointSize = mix(uBody, uMist * (0.6 + aData.x * 0.8), mist) * uScale;
  vData = aData;
}`

const SPLAT_FS = `
precision mediump float;
varying vec2 vData;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float k = 1.0 - r2;
  k = k * k * k;
  if (vData.y > 1.5) {
    gl_FragColor = vec4(0.0, 0.0, k * 0.07 * vData.x, 0.0);
  } else {
    gl_FragColor = vec4(k * 0.24, k * 0.24 * vData.x, 0.0, 0.0);
  }
}`

const POOL_VS = `
attribute vec2 aPos;
attribute float aFoam;
uniform vec2 uView;
varying float vFoam;
void main() {
  vec2 clip = vec2(aPos.x / uView.x * 2.0 - 1.0, 1.0 - aPos.y / uView.y * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);
  vFoam = aFoam;
}`

const POOL_FS = `
precision mediump float;
varying float vFoam;
void main() {
  gl_FragColor = vec4(1.0, vFoam, 0.0, 0.0);
}`

const COMP_VS = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`

const COMP_FS = `
precision mediump float;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uTime;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(uTex, vUv);
  float d = c.r;
  float l = texture2D(uTex, vUv - vec2(uTexel.x, 0.0)).r;
  float r = texture2D(uTex, vUv + vec2(uTexel.x, 0.0)).r;
  float b = texture2D(uTex, vUv - vec2(0.0, uTexel.y)).r;
  float t = texture2D(uTex, vUv + vec2(0.0, uTexel.y)).r;
  vec3 n = normalize(vec3(l - r, b - t, 0.16));
  float body = smoothstep(0.22, 0.30, d);
  float rim = body * (1.0 - smoothstep(0.30, 0.46, d));
  float depth = smoothstep(0.8, 1.0, d) * 0.85;
  float foam = clamp(c.g / max(d, 0.08), 0.0, 1.0);
  foam = smoothstep(0.18, 0.75, foam) * body;
  vec3 ice = vec3(0.72, 0.93, 1.0);
  vec3 shallow = vec3(0.26, 0.64, 0.82);
  vec3 deep = vec3(0.10, 0.36, 0.54);
  float ripple = 0.5 + 0.5 * sin(vUv.y * 180.0 - uTime * 7.0 + n.x * 6.0);
  vec3 col = mix(shallow, deep, depth);
  col += ice * rim * 0.26;
  col += ice * (1.0 - depth) * smoothstep(0.3, 0.6, d) * 0.12;
  float spec = pow(max(dot(n, normalize(vec3(-0.35, 0.55, 0.76))), 0.0), 18.0);
  col += ice * spec * 0.55 * body;
  col += ice * (1.0 - depth) * 0.06 * ripple * body;
  col = mix(col, vec3(0.9, 0.98, 1.0), foam * 0.8);
  float a = body * mix(0.9, 0.97, depth);
  float halo = smoothstep(0.05, 0.26, d) * (1.0 - body);
  float mist = clamp(c.b, 0.0, 1.0);
  vec3 outc = col * a + ice * halo * 0.16 + ice * mist * 0.55;
  float outa = a + (halo * 0.16 + mist * 0.45) * (1.0 - a);
  gl_FragColor = vec4(outc, outa);
}`

function compile(gl, type, src) {
  const sh = gl.createShader(type)
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'shader')
  return sh
}

function program(gl, vs, fs) {
  const p = gl.createProgram()
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs))
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs))
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link')
  return p
}

export function createWaterRenderer(canvas, maxPoints, { force2d = false } = {}) {
  if (force2d) return createCanvasWater(canvas)
  let gl = null
  try {
    const opts = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false }
    gl = canvas.getContext('webgl2', opts) || canvas.getContext('webgl', opts)
  } catch {
    gl = null
  }
  if (!gl) return createCanvasWater(canvas)
  const splat = program(gl, SPLAT_VS, SPLAT_FS)
  const poolP = program(gl, POOL_VS, POOL_FS)
  const comp = program(gl, COMP_VS, COMP_FS)
  const pointBuf = gl.createBuffer()
  const poolBuf = gl.createBuffer()
  const quad = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, quad)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const pts = new Float32Array(maxPoints * 4)
  let poolData = new Float32Array(0)
  const tex = gl.createTexture()
  const fbo = gl.createFramebuffer()
  let fw = 1
  let fh = 1
  let w = 1
  let h = 1
  let dpr = 1
  const range = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)
  const maxPoint = range ? range[1] : 64
  const loc = {
    sPos: gl.getAttribLocation(splat, 'aPos'),
    sData: gl.getAttribLocation(splat, 'aData'),
    sView: gl.getUniformLocation(splat, 'uView'),
    sScale: gl.getUniformLocation(splat, 'uScale'),
    sBody: gl.getUniformLocation(splat, 'uBody'),
    sMist: gl.getUniformLocation(splat, 'uMist'),
    pPos: gl.getAttribLocation(poolP, 'aPos'),
    pFoam: gl.getAttribLocation(poolP, 'aFoam'),
    pView: gl.getUniformLocation(poolP, 'uView'),
    cPos: gl.getAttribLocation(comp, 'aPos'),
    cTex: gl.getUniformLocation(comp, 'uTex'),
    cTexel: gl.getUniformLocation(comp, 'uTexel'),
    cTime: gl.getUniformLocation(comp, 'uTime'),
  }

  function resize(nw, nh, ratio) {
    w = nw
    h = nh
    dpr = ratio
    canvas.width = Math.max(1, Math.round(w * dpr))
    canvas.height = Math.max(1, Math.round(h * dpr))
    fw = Math.max(1, Math.round(w * 0.5 * Math.min(dpr, 1.5)))
    fh = Math.max(1, Math.round(h * 0.5 * Math.min(dpr, 1.5)))
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }

  // frame: { camY, fluid, mist: [{x,y,life}], pool: { xs, ys, foam } in world coords, time }
  function render(frame) {
    const { camY, fluid, mist, pool } = frame
    let k = 0
    const n = fluid.count
    const top = camY - 40
    const bot = camY + h + 40
    for (let i = 0; i < n && k < maxPoints; i++) {
      const yy = fluid.y[i]
      if (yy < top || yy > bot) continue
      pts[k * 4] = fluid.x[i]
      pts[k * 4 + 1] = yy - camY
      const sp = Math.hypot(fluid.vx[i], fluid.vy[i])
      pts[k * 4 + 2] = Math.min(1, fluid.foam[i] + Math.max(0, sp - 700) / 900)
      pts[k * 4 + 3] = 0
      k++
      if (sp > 300) {
        const lag = Math.min(0.02, 10 / sp)
        const f0 = pts[(k - 1) * 4 + 2]
        for (let s = 1; s <= 1 && k < maxPoints; s++) {
          pts[k * 4] = fluid.x[i] - fluid.vx[i] * lag * s
          pts[k * 4 + 1] = yy - camY - fluid.vy[i] * lag * s
          pts[k * 4 + 2] = f0
          pts[k * 4 + 3] = 0
          k++
        }
      }
    }
    for (const m of mist) {
      if (k >= maxPoints) break
      if (m.y < top || m.y > bot) continue
      pts[k * 4] = m.x
      pts[k * 4 + 1] = m.y - camY
      pts[k * 4 + 2] = Math.max(0, m.life)
      pts[k * 4 + 3] = 2
      k++
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.viewport(0, 0, fw, fh)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    const scale = fw / w
    if (k) {
      gl.useProgram(splat)
      gl.uniform2f(loc.sView, w, h)
      gl.uniform1f(loc.sScale, scale)
      gl.uniform1f(loc.sBody, Math.min(maxPoint / scale, 30))
      gl.uniform1f(loc.sMist, Math.min(maxPoint / scale, 46))
      gl.bindBuffer(gl.ARRAY_BUFFER, pointBuf)
      gl.bufferData(gl.ARRAY_BUFFER, pts.subarray(0, k * 4), gl.DYNAMIC_DRAW)
      gl.enableVertexAttribArray(loc.sPos)
      gl.vertexAttribPointer(loc.sPos, 2, gl.FLOAT, false, 16, 0)
      gl.enableVertexAttribArray(loc.sData)
      gl.vertexAttribPointer(loc.sData, 2, gl.FLOAT, false, 16, 8)
      gl.drawArrays(gl.POINTS, 0, k)
      gl.disableVertexAttribArray(loc.sData)
    }
    if (pool && pool.xs.length > 1) {
      const m = pool.xs.length
      if (poolData.length < m * 6) poolData = new Float32Array(m * 6)
      const floor = pool.bottom - camY
      for (let i = 0; i < m; i++) {
        const sy = pool.ys[i] - camY
        poolData[i * 6] = pool.xs[i]
        poolData[i * 6 + 1] = sy
        poolData[i * 6 + 2] = 0
        poolData[i * 6 + 3] = pool.xs[i]
        poolData[i * 6 + 4] = Math.max(floor, sy)
        poolData[i * 6 + 5] = 0
      }
      if (floor > -20 && pool.ys[0] - camY < h + 40) {
        gl.useProgram(poolP)
        gl.uniform2f(loc.pView, w, h)
        gl.bindBuffer(gl.ARRAY_BUFFER, poolBuf)
        gl.bufferData(gl.ARRAY_BUFFER, poolData.subarray(0, m * 6), gl.DYNAMIC_DRAW)
        gl.enableVertexAttribArray(loc.pPos)
        gl.vertexAttribPointer(loc.pPos, 2, gl.FLOAT, false, 12, 0)
        gl.enableVertexAttribArray(loc.pFoam)
        gl.vertexAttribPointer(loc.pFoam, 1, gl.FLOAT, false, 12, 8)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, m * 2)
        gl.disableVertexAttribArray(loc.pFoam)
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.useProgram(comp)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.uniform1i(loc.cTex, 0)
    gl.uniform2f(loc.cTexel, 1 / fw, 1 / fh)
    gl.uniform1f(loc.cTime, frame.time || 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, quad)
    gl.enableVertexAttribArray(loc.cPos)
    gl.vertexAttribPointer(loc.cPos, 2, gl.FLOAT, false, 8, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    return k
  }

  return {
    backend: gl instanceof (globalThis.WebGL2RenderingContext || class {}) ? 'webgl2' : 'webgl',
    resize,
    render,
    lost: () => gl.isContextLost(),
    dispose() {
      try {
        gl.getExtension('WEBGL_lose_context')?.loseContext()
      } catch {
        /* */
      }
    },
  }
}

function createCanvasWater(canvas) {
  const ctx = canvas.getContext('2d')
  let w = 1
  let h = 1
  let dpr = 1
  return {
    backend: 'canvas',
    resize(nw, nh, ratio) {
      w = nw
      h = nh
      dpr = ratio
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
    },
    render({ camY, fluid, pool }) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = 'rgba(64,150,196,0.55)'
      for (let i = 0; i < fluid.count; i++) {
        const yy = fluid.y[i] - camY
        if (yy < -10 || yy > h + 10) continue
        ctx.beginPath()
        ctx.arc(fluid.x[i], yy, 6, 0, Math.PI * 2)
        ctx.fill()
      }
      if (pool) {
        ctx.beginPath()
        ctx.moveTo(pool.xs[0], pool.bottom - camY)
        for (let i = 0; i < pool.xs.length; i++) ctx.lineTo(pool.xs[i], pool.ys[i] - camY)
        ctx.lineTo(pool.xs[pool.xs.length - 1], pool.bottom - camY)
        ctx.fill()
      }
      return fluid.count
    },
    lost: () => false,
    dispose() {},
  }
}
