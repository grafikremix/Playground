const VS = `attribute vec2 aPos; varying vec2 vUv;
void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`

const FS = `precision mediump float;
varying vec2 vUv;
uniform float uTime;
uniform float uEnergy;
uniform float uBass;
uniform float uHit;
uniform float uPlaying;
uniform vec2 uRes;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p);
  float a = hash(i); float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0)); float d = hash(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}
float fbm(vec2 p){
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.05; a *= 0.5; }
  return v;
}

void main(){
  vec2 uv = vUv;
  vec2 p = (uv - 0.5) * vec2(uRes.x / max(uRes.y, 1.0), 1.0);
  float t = uTime;
  float pulse = uBass * 0.55 + uHit * 0.7 + uEnergy * 0.35;
  float play = clamp(uPlaying, 0.0, 1.0);

  // Calm dark field when paused.
  vec3 calm = vec3(0.012, 0.02, 0.035);
  float grid = smoothstep(0.02, 0.0, abs(fract(uv.x * 18.0) - 0.5) - 0.47)
             + smoothstep(0.02, 0.0, abs(fract(uv.y * 28.0) - 0.5) - 0.47);
  calm += vec3(0.04, 0.09, 0.12) * grid * 0.18;

  float wobble = pulse * 0.35;
  vec2 q = p;
  q += 0.18 * vec2(sin(t * 0.7 + p.y * 2.2), cos(t * 0.55 + p.x * 2.0));
  q *= 1.0 + wobble * 0.25;
  float n1 = fbm(q * 1.6 + t * 0.12);
  float n2 = fbm(q * 2.4 - t * 0.09 + n1);
  float n3 = fbm(q * 3.1 + t * 0.07 - n2);

  vec3 c1 = vec3(0.55, 0.12, 0.55);
  vec3 c2 = vec3(0.08, 0.55, 0.72);
  vec3 c3 = vec3(0.85, 0.35, 0.12);
  vec3 c4 = vec3(0.15, 0.75, 0.45);
  vec3 melt = mix(c1, c2, n1);
  melt = mix(melt, c3, n2 * 0.75);
  melt = mix(melt, c4, n3 * 0.55);
  melt += vec3(0.2, 0.35, 0.5) * pow(pulse, 1.4);
  float vign = smoothstep(1.35, 0.2, length(p));
  melt *= vign;
  melt += vec3(0.9, 0.7, 1.0) * uHit * 0.35 * (1.0 - length(p));

  vec3 col = mix(calm, melt, play);
  gl_FragColor = vec4(col, 1.0);
}`

function compile(gl, type, src) {
  const sh = gl.createShader(type)
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'shader')
  return sh
}

function link(gl, vs, fs) {
  const p = gl.createProgram()
  gl.attachShader(p, vs)
  gl.attachShader(p, fs)
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link')
  return p
}

export function createPsychedelic(canvas) {
  let gl = null
  let program = null
  let buf = null
  let locs = null
  let use2d = false
  let ctx2d = null
  let w = 1
  let h = 1
  let lost = false

  try {
    gl = canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true })
      || canvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true })
    if (!gl) throw new Error('no gl')
    const vs = compile(gl, gl.VERTEX_SHADER, VS)
    const fs = compile(gl, gl.FRAGMENT_SHADER, FS)
    program = link(gl, vs, fs)
    buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    locs = {
      aPos: gl.getAttribLocation(program, 'aPos'),
      uTime: gl.getUniformLocation(program, 'uTime'),
      uEnergy: gl.getUniformLocation(program, 'uEnergy'),
      uBass: gl.getUniformLocation(program, 'uBass'),
      uHit: gl.getUniformLocation(program, 'uHit'),
      uPlaying: gl.getUniformLocation(program, 'uPlaying'),
      uRes: gl.getUniformLocation(program, 'uRes'),
    }
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      lost = true
    })
  } catch {
    use2d = true
    ctx2d = canvas.getContext('2d')
  }

  function resize(cssW, cssH, dpr = 1) {
    w = Math.max(1, Math.round(cssW * Math.min(dpr, 1.5)))
    h = Math.max(1, Math.round(cssH * Math.min(dpr, 1.5)))
    canvas.width = w
    canvas.height = h
  }

  function render2d(time, energy, playing) {
    if (!ctx2d) return
    const e = energy || { rms: 0, bass: 0, hit: 0 }
    ctx2d.fillStyle = '#02050c'
    ctx2d.fillRect(0, 0, w, h)
    if (!playing) {
      ctx2d.strokeStyle = 'rgba(183,236,255,0.06)'
      ctx2d.lineWidth = 1
      for (let x = 0; x < w; x += 40) {
        ctx2d.beginPath()
        ctx2d.moveTo(x, 0)
        ctx2d.lineTo(x, h)
        ctx2d.stroke()
      }
      return
    }
    const t = time * 0.001
    const pulse = e.bass * 0.5 + e.hit * 0.7 + e.rms * 0.4
    for (let i = 0; i < 6; i++) {
      const x = w * (0.2 + 0.15 * i) + Math.sin(t * (0.6 + i * 0.2) + i) * 40 * (1 + pulse)
      const y = h * (0.35 + 0.1 * Math.sin(t * 0.4 + i)) + Math.cos(t * 0.5 + i) * 30
      const r = (90 + i * 35) * (1 + pulse * 0.8)
      const g = ctx2d.createRadialGradient(x, y, 0, x, y, r)
      const hues = [
        [180, 60, 180],
        [40, 160, 200],
        [220, 90, 40],
        [50, 190, 120],
        [120, 80, 220],
        [240, 140, 80],
      ]
      const [cr, cg, cb] = hues[i % hues.length]
      g.addColorStop(0, `rgba(${cr},${cg},${cb},${0.35 + pulse * 0.25})`)
      g.addColorStop(1, 'rgba(2,5,12,0)')
      ctx2d.fillStyle = g
      ctx2d.beginPath()
      ctx2d.arc(x, y, r, 0, Math.PI * 2)
      ctx2d.fill()
    }
  }

  function render(time, energy, playing) {
    if (use2d || lost || !gl || !program) {
      render2d(time, energy, playing)
      return use2d ? 'canvas' : 'webgl-lost'
    }
    const e = energy || { rms: 0, bass: 0, hit: 0 }
    gl.viewport(0, 0, w, h)
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.enableVertexAttribArray(locs.aPos)
    gl.vertexAttribPointer(locs.aPos, 2, gl.FLOAT, false, 0, 0)
    gl.uniform1f(locs.uTime, time * 0.001)
    gl.uniform1f(locs.uEnergy, e.rms || 0)
    gl.uniform1f(locs.uBass, e.bass || 0)
    gl.uniform1f(locs.uHit, e.hit || 0)
    gl.uniform1f(locs.uPlaying, playing ? 1 : 0)
    gl.uniform2f(locs.uRes, w, h)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    return 'webgl'
  }

  function dispose() {
    if (gl && program) {
      try {
        gl.deleteProgram(program)
      } catch {
        /* */
      }
    }
  }

  return { resize, render, dispose, get backend() { return use2d ? 'canvas' : 'webgl' } }
}
