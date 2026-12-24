import { cell, clamp, dist, label, radius, stream, tile } from './land.js'
import { fruit, grassAt, rocks, trees } from './nature.js'
import { canalFlow, moisture, spacing } from './soil.js'
import { shade, sky } from './environment.js'
import { buildingSpec, buildingVariant, cityZone } from './city.js'
import { buildAtlas, FOUNTAIN_FRAMES } from './atlas.js'
import { loadGroundMaterials } from './materials.js'
import { OrbeMotion } from './pose.js'
import {
  ORBE_FS,
  ORBE_VS,
  PARTICLE_FS,
  PARTICLE_VS,
  POST_FS,
  POST_VS,
  SHADOW_FS,
  SHADOW_VS,
  SPRITE_FS,
  SPRITE_VS,
  TERRAIN_FS,
  TERRAIN_VS,
} from './shaders.js'

const MAX_INSTANCES = 1600
const MAX_PARTICLES = 520
const MAX_LIGHTS = 12
const FIELD_STEP = 4

function compile(gl, type, src) {
  const sh = gl.createShader(type)
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh)
    gl.deleteShader(sh)
    throw new Error('Shader compile error: ' + log)
  }
  return sh
}

function makeProgram(gl, vsSrc, fsSrc) {
  const p = gl.createProgram()
  const vs = compile(gl, gl.VERTEX_SHADER, vsSrc)
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc)
  gl.attachShader(p, vs)
  gl.attachShader(p, fs)
  gl.linkProgram(p)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p)
    gl.deleteProgram(p)
    throw new Error('Program link error: ' + log)
  }
  const uniforms = {}
  const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS)
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(p, i)
    if (!info) continue
    const base = info.name.replace(/\[0\]$/, '')
    uniforms[base] = gl.getUniformLocation(p, base)
  }
  return { program: p, u: uniforms }
}

function lerp3(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

export function computeAtmosphere(clock, weather) {
  const hour = (((clock % 86400) + 86400) % 86400) / 3600
  const rain = weather === 'Chuva' ? 1 : 0
  const cloudy = weather === 'Nublado' ? 1 : 0

  const dayFrac = clamp((hour - 5.5) / 13.0, 0, 1)
  const sunAmt = hour > 5.75 && hour < 18.25 ? Math.sin(((hour - 5.75) * Math.PI) / 12.5) : 0
  const nightAmt = clamp(1 - smoothstep(0.0, 0.24, sunAmt), 0, 1)
  const golden =
    (smoothstep(5.4, 6.7, hour) * (1 - smoothstep(7.2, 9.2, hour)) +
      smoothstep(15.2, 17.0, hour) * (1 - smoothstep(17.7, 18.8, hour))) *
    (1 - rain * 0.75)

  let dirX, dirY, dirZ
  if (sunAmt > 0.04) {
    const az = (dayFrac - 0.5) * Math.PI * 0.92
    const elev = 0.28 + sunAmt * 0.62
    dirX = -Math.sin(az) * Math.cos(elev)
    dirY = -0.42 * Math.cos(elev)
    dirZ = Math.sin(elev)
  } else {
    const mPhase = ((hour + 6) % 24) / 24
    dirX = Math.cos(mPhase * Math.PI * 2) * 0.45
    dirY = -0.36
    dirZ = 0.82
  }
  const len = Math.hypot(dirX, dirY, dirZ)
  const sunDir = [dirX / len, dirY / len, dirZ / len]

  const noonSun = [1.42, 1.35, 1.22]
  const goldenSun = [1.48, 0.84, 0.42]
  const moonLight = [0.20, 0.29, 0.46]
  let sunCol = sunAmt > 0.04 ? lerp3(goldenSun, noonSun, clamp((sunAmt - 0.12) / 0.55, 0, 1)) : moonLight
  if (sunAmt > 0.04 && sunAmt < 0.18) {
    sunCol = lerp3(moonLight, sunCol, (sunAmt - 0.04) / 0.14)
  }

  const noonSky = [0.38, 0.56, 0.82]
  const goldenSky = [0.54, 0.42, 0.48]
  const nightSky = [0.055, 0.092, 0.175]
  let skyCol = lerp3(nightSky, lerp3(noonSky, goldenSky, golden * 0.72), smoothstep(0.0, 0.25, sunAmt))

  const noonGround = [0.15, 0.19, 0.11]
  const goldenGround = [0.20, 0.15, 0.09]
  const nightGround = [0.022, 0.038, 0.044]
  let groundCol = lerp3(nightGround, lerp3(noonGround, goldenGround, golden * 0.7), smoothstep(0.0, 0.25, sunAmt))

  const noonFog = [0.21, 0.29, 0.28]
  const goldenFog = [0.36, 0.28, 0.22]
  const nightFog = [0.024, 0.044, 0.068]
  let fogCol = lerp3(nightFog, lerp3(noonFog, goldenFog, golden * 0.78), smoothstep(0.0, 0.28, sunAmt))

  if (cloudy) {
    sunCol = sunCol.map((c) => c * 0.76)
    skyCol = lerp3(skyCol, [0.38, 0.45, 0.50].map((c) => c * (0.28 + 0.72 * (1 - nightAmt))), 0.42)
    fogCol = lerp3(fogCol, [0.26, 0.32, 0.34].map((c) => c * (0.2 + 0.8 * (1 - nightAmt))), 0.42)
  }
  if (rain) {
    sunCol = sunCol.map((c) => c * 0.46)
    skyCol = lerp3(skyCol, [0.22, 0.29, 0.35].map((c) => c * (0.25 + 0.75 * (1 - nightAmt))), 0.65)
    fogCol = lerp3(fogCol, [0.19, 0.25, 0.28].map((c) => c * (0.22 + 0.78 * (1 - nightAmt))), 0.6)
  }

  const castScale = 1 / Math.max(0.45, sunDir[2])
  const castVec = [clamp(-sunDir[0] * castScale * 0.72, -1, 1), clamp(-sunDir[1] * castScale * 0.8 + 0.18, 0.36, 0.85)]
  const shadowAlpha = (0.24 + 0.48 * smoothstep(0.04, 0.32, sunAmt)) * (1 - rain * 0.55) * (1 - cloudy * 0.24)
  const shadowTint = lerp3([0.016, 0.036, 0.032], [0.010, 0.020, 0.042], nightAmt)

  const period =
    hour < 5.5
      ? 'Madrugada'
      : hour < 7.5
        ? 'Amanhecer'
        : hour < 12
          ? 'Manhã'
          : hour < 15.5
            ? 'Tarde'
            : hour < 18.2
              ? 'Entardecer'
              : hour < 19.8
                ? 'Crepúsculo'
                : 'Noite'

  return {
    hour,
    period,
    sunAmt,
    nightAmt,
    golden,
    rain,
    cloudy,
    sunDir,
    sunCol,
    skyCol,
    groundCol,
    fogCol,
    castVec,
    shadowAlpha,
    shadowTint,
  }
}

function createSpriteTextures(gl) {
  const atlas = buildAtlas()
  function uploadAtlas(src) {
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, atlas.width, atlas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, src)
    gl.generateMipmap(gl.TEXTURE_2D)
    return tex
  }
  return { albedoTex: uploadAtlas(atlas.albedo), normalTex: uploadAtlas(atlas.normal), sprites: atlas.sprites }
}

export function createRealisticRenderer(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
  })
  if (!gl) return null

  const materials = loadGroundMaterials(gl)
  const hasFloatFbo = Boolean(gl.getExtension('EXT_color_buffer_float'))
  const terrainProg = makeProgram(gl, TERRAIN_VS, TERRAIN_FS)
  const shadowProg = makeProgram(gl, SHADOW_VS, SHADOW_FS)
  const spriteProg = makeProgram(gl, SPRITE_VS, SPRITE_FS)
  const orbeProg = makeProgram(gl, ORBE_VS, ORBE_FS)
  const particleProg = makeProgram(gl, PARTICLE_VS, PARTICLE_FS)
  const postProg = makeProgram(gl, POST_VS, POST_FS)

  const { albedoTex, normalTex, sprites } = createSpriteTextures(gl)

  function createDataTex() {
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return tex
  }
  const reflectionFbo = gl.createFramebuffer()
  const reflectionTex = createDataTex()
  const fieldTexA = createDataTex()
  const fieldTexB = createDataTex()
  const fieldTexC = createDataTex()
  let hasCanal = false
  let fieldKey = ''
  let fieldRect = [0, 0, 1, 1]

  const fbo = gl.createFramebuffer()
  const sceneTex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, sceneTex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  let fboW = 0,
    fboH = 0

  function ensureFbo(w, h) {
    if (fboW === w && fboH === h) return
    fboW = w
    fboH = h
    gl.bindTexture(gl.TEXTURE_2D, reflectionTex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, Math.ceil(w / 2), Math.ceil(h / 2), 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, reflectionFbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, reflectionTex, 0)
    gl.bindTexture(gl.TEXTURE_2D, sceneTex)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      hasFloatFbo ? gl.RGBA16F : gl.RGBA8,
      w,
      h,
      0,
      gl.RGBA,
      hasFloatFbo ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
      null,
    )
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }

  const emptyVao = gl.createVertexArray()

  const SPRITE_STRIDE = 12
  const spriteData = new Float32Array(MAX_INSTANCES * SPRITE_STRIDE)
  const spriteBuf = gl.createBuffer()
  const spriteVao = gl.createVertexArray()
  gl.bindVertexArray(spriteVao)
  gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuf)
  gl.bufferData(gl.ARRAY_BUFFER, spriteData.byteLength, gl.DYNAMIC_DRAW)
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, SPRITE_STRIDE * 4, i * 16)
    gl.vertexAttribDivisor(i, 1)
  }

  const PARTICLE_STRIDE = 10
  const PARTICLE_CAP = Math.max(MAX_INSTANCES, MAX_PARTICLES)
  const aoData = new Float32Array(PARTICLE_CAP * PARTICLE_STRIDE)
  const particleData = new Float32Array(MAX_PARTICLES * PARTICLE_STRIDE)
  const particleBuf = gl.createBuffer()
  const particleVao = gl.createVertexArray()
  gl.bindVertexArray(particleVao)
  gl.bindBuffer(gl.ARRAY_BUFFER, particleBuf)
  gl.bufferData(gl.ARRAY_BUFFER, PARTICLE_CAP * PARTICLE_STRIDE * 4, gl.DYNAMIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, PARTICLE_STRIDE * 4, 0)
  gl.vertexAttribDivisor(0, 1)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, PARTICLE_STRIDE * 4, 16)
  gl.vertexAttribDivisor(1, 1)
  gl.enableVertexAttribArray(2)
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, PARTICLE_STRIDE * 4, 32)
  gl.vertexAttribDivisor(2, 1)
  gl.bindVertexArray(null)

  let motion
  let sceneId
  let lightningAt = 16
  let lightningVal = 0
  let lastWall = performance.now()
  let animTime = 0

  const faunaSmooth = new Map()
  const particles = []
  let trailAcc = 0

  function boxBlur2D(grid, cols, rows, rad) {
    const tmp = new Float32Array(cols * rows)
    const inv = 1 / (rad * 2 + 1)
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < rows; y++) {
        const row = y * cols
        let sum = 0
        for (let k = -rad; k <= rad; k++) sum += grid[row + clamp(k, 0, cols - 1)]
        for (let x = 0; x < cols; x++) {
          tmp[row + x] = sum * inv
          sum += grid[row + clamp(x + rad + 1, 0, cols - 1)] - grid[row + clamp(x - rad, 0, cols - 1)]
        }
      }
      for (let x = 0; x < cols; x++) {
        let sum = 0
        for (let k = -rad; k <= rad; k++) sum += tmp[clamp(k, 0, rows - 1) * cols + x]
        for (let y = 0; y < rows; y++) {
          grid[y * cols + x] = sum * inv
          sum += tmp[clamp(y + rad + 1, 0, rows - 1) * cols + x] - tmp[clamp(y - rad, 0, rows - 1) * cols + x]
        }
      }
    }
  }

  function syncField(s, mode, x0, y0, w, h, objects) {
    const pad = 64
    const left = Math.floor((x0 - pad) / 32) * 32
    const top = Math.floor((y0 - pad) / 32) * 32
    const fw = Math.ceil((w + pad * 2) / 32) * 32
    const fh = Math.ceil((h + pad * 2) / 32) * 32
    const knownMode = mode === 'known'
    const age = Math.floor(s.t / 60)
    const key = [
      mode,
      left,
      top,
      fw,
      fh,
      s.seed,
      s.level,
      age,
      s.changed,
      objects.length,
      Object.keys(s.tiles).length,
      knownMode ? Object.keys(s.known || {}).length : 0,
      Object.keys(s.wear || {}).length,
      Object.keys(s.soil || {}).length,
      (s.roofs || []).length,
      s.t >> 2,
    ].join(':')
    if (key === fieldKey) return
    fieldKey = key
    fieldRect = [left, top, fw, fh]

    const cols = Math.max(2, Math.ceil(fw / FIELD_STEP))
    const rows = Math.max(2, Math.ceil(fh / FIELD_STEP))
    const bufA = new Uint8Array(cols * rows * 4)
    const bufB = new Uint8Array(cols * rows * 4)
    const bufC = new Uint8Array(cols * rows * 4)
    const expGrid = new Float32Array(cols * rows)
    const spGrid = new Float32Array(cols * rows)
    const stGrid = new Float32Array(cols * rows)
    const wearMap = s.wear || {}
    const soilMap = s.soil || {}
    const roofs = s.roofs || []
    const floodedCanals = canalFlow(s)

    const wearGrid = new Float32Array(cols * rows)
    const sandGrid = new Float32Array(cols * rows)
    const canalWaterGrid = new Float32Array(cols * rows)
    const canalDryGrid = new Float32Array(cols * rows)
    hasCanal = false
    if (!knownMode) {
      for (const [ck, val] of Object.entries({ ...wearMap, ...soilMap })) {
        const [ci, cj] = ck.split(',').map(Number)
        const wx = ci * spacing + 4,
          wy = cj * spacing + 4
        if (wx < left - 16 || wy < top - 16 || wx > left + fw + 16 || wy > top + fh + 16) continue
        if (val === 'canal') {
          const wetCanal = floodedCanals.has(ck)
          if (wetCanal) hasCanal = true
          const gx0 = Math.max(0, Math.floor((wx - 11 - left) / FIELD_STEP))
          const gx1 = Math.min(cols - 1, Math.ceil((wx + 11 - left) / FIELD_STEP))
          const gy0 = Math.max(0, Math.floor((wy - 11 - top) / FIELD_STEP))
          const gy1 = Math.min(rows - 1, Math.ceil((wy + 11 - top) / FIELD_STEP))
          for (let gy = gy0; gy <= gy1; gy++) {
            const dy = top + (gy + 0.5) * FIELD_STEP - wy
            for (let gx = gx0; gx <= gx1; gx++) {
              const dx = left + (gx + 0.5) * FIELD_STEP - wx
              const p = Math.exp(-(dx * dx + dy * dy) / 28)
              const idx = gy * cols + gx
              if (wetCanal) canalWaterGrid[idx] = Math.min(1, canalWaterGrid[idx] + p)
              else canalDryGrid[idx] = Math.min(1, canalDryGrid[idx] + p)
            }
          }
          continue
        }
        const explicit = typeof val === 'string'
        const worn = explicit ? 1.2 : val / 900
        if (worn < 0.015) continue
        const gx0 = Math.max(0, Math.floor((wx - 12 - left) / FIELD_STEP))
        const gx1 = Math.min(cols - 1, Math.ceil((wx + 12 - left) / FIELD_STEP))
        const gy0 = Math.max(0, Math.floor((wy - 12 - top) / FIELD_STEP))
        const gy1 = Math.min(rows - 1, Math.ceil((wy + 12 - top) / FIELD_STEP))
        for (let gy = gy0; gy <= gy1; gy++) {
          const dy = top + (gy + 0.5) * FIELD_STEP - wy
          for (let gx = gx0; gx <= gx1; gx++) {
            const dx = left + (gx + 0.5) * FIELD_STEP - wx
            const p = worn * 0.85 * Math.exp(-(dx * dx + dy * dy) / 38)
            const idx = gy * cols + gx
            wearGrid[idx] += p
            if (val === 'caminho') sandGrid[idx] += p
          }
        }
      }
    } else {
      for (const [ck, rec] of Object.entries(s.known || {})) {
        if (rec?.soil !== 'canal') continue
        const [ci, cj] = ck.split(',').map(Number)
        const wx = ci * spacing + 4,
          wy = cj * spacing + 4
        if (wx < left - 16 || wy < top - 16 || wx > left + fw + 16 || wy > top + fh + 16) continue
        const wetCanal = floodedCanals.has(ck)
        if (wetCanal) hasCanal = true
        const gx0 = Math.max(0, Math.floor((wx - 11 - left) / FIELD_STEP))
        const gx1 = Math.min(cols - 1, Math.ceil((wx + 11 - left) / FIELD_STEP))
        const gy0 = Math.max(0, Math.floor((wy - 11 - top) / FIELD_STEP))
        const gy1 = Math.min(rows - 1, Math.ceil((wy + 11 - top) / FIELD_STEP))
        for (let gy = gy0; gy <= gy1; gy++) {
          const dy = top + (gy + 0.5) * FIELD_STEP - wy
          for (let gx = gx0; gx <= gx1; gx++) {
            const dx = left + (gx + 0.5) * FIELD_STEP - wx
            const p = Math.exp(-(dx * dx + dy * dy) / 28)
            const idx = gy * cols + gx
            if (wetCanal) canalWaterGrid[idx] = Math.min(1, canalWaterGrid[idx] + p)
            else canalDryGrid[idx] = Math.min(1, canalDryGrid[idx] + p)
          }
        }
      }
    }

    for (let gy = 0; gy < rows; gy++) {
      const wy = top + (gy + 0.5) * FIELD_STEP
      for (let gx = 0; gx < cols; gx++) {
        const wx = left + (gx + 0.5) * FIELD_STEP
        const idx = gy * cols + gx
        const k = idx * 4

        let exp = 0,
          moist = 0.3,
          bare = 0,
          sand = 0,
          recLevel = s.level,
          recTime = s.t
        if (knownMode) {
          const rec = s.known?.[cell(wx, wy)]
          if (rec) {
            exp = 1
            recLevel = rec.level ?? s.level
            recTime = rec.at ?? 0
            moist = rec.wet ? 0.82 : 0.32
            if (rec.soil === 'terra' || rec.soil === 'trilha' || rec.soil === 'caminho' || rec.soil === 'barro') {
              bare = 0.9
              if (rec.soil === 'caminho') sand = 0.9
            }
          }
        } else {
          exp = s.tiles[tile(wx, wy)] ? 1 : 0
          if (exp) {
            moist = moisture(s, wx, wy)
            bare = clamp(wearGrid[idx], 0, 1)
            sand = clamp(sandGrid[idx], 0, 1)
          }
        }

        const g = grassAt(wx, wy, s.seed, recTime)
        let roof = 0
        for (const r of roofs) {
          const d2 = (r.x - wx) ** 2 + (r.y - wy) ** 2
          if (d2 <= 21 * 21) roof = Math.max(roof, smoothstep(21, 13, Math.sqrt(d2)))
        }

        expGrid[idx] = exp
        spGrid[idx] = g.species / 2
        stGrid[idx] = g.stage / 2

        bufA[k + 1] = clamp(Math.round(moist * 255), 0, 255)
        bufA[k + 2] = clamp(Math.round(bare * 255), 0, 255)
        bufA[k + 3] = clamp(Math.round(sand * 255), 0, 255)
        bufB[k + 2] = Math.round(roof * 255)
        bufB[k + 3] = clamp(Math.round((recLevel / 32) * 255), 0, 255)
      }
    }

    // Terra aparente junto às raízes e áreas de passagem. Este detalhe é
    // local ao desenho e não altera o desgaste ou a umidade da simulação.
    for (const o of objects) {
      const tree = o.type === 'arvore'
      const bench = o.type === 'banco'
      const facade = o.type === 'loja' || o.type === 'farmacia' || o.type === 'casa' || o.type === 'predio'
      if (!tree && !bench && !facade) continue
      const spec = facade ? buildingSpec(o) : null
      const bScale = o.scale ?? 1
      const rx = tree ? 5 + (o.stage ?? 2) * 2 : bench ? 11 : Math.round(((spec?.w ?? 196) / 4.2) * bScale * 0.42)
      const ry = tree ? rx * 0.74 : bench ? 5 : 6.5
      const cx = (o.x - left) / FIELD_STEP - 0.5
      const cy = (o.y + (tree ? 0 : 1.8) - top) / FIELD_STEP - 0.5
      for (let y = Math.max(0, Math.ceil(cy - ry / FIELD_STEP)); y <= Math.min(rows - 1, cy + ry / FIELD_STEP); y++) {
        for (let x = Math.max(0, Math.ceil(cx - rx / FIELD_STEP)); x <= Math.min(cols - 1, cx + rx / FIELD_STEP); x++) {
          const d = Math.hypot(((cx - x) * FIELD_STEP) / rx, ((cy - y) * FIELD_STEP) / ry)
          const k = 4 * (y * cols + x) + 2
          bufA[k] = Math.max(bufA[k], (tree ? 165 : 112) * (1 - smoothstep(0.12, 1, d)))
        }
      }
    }

    boxBlur2D(expGrid, cols, rows, knownMode ? 2 : 6)
    boxBlur2D(spGrid, cols, rows, 4)
    boxBlur2D(stGrid, cols, rows, 3)

    for (let idx = 0; idx < cols * rows; idx++) {
      const k = idx * 4
      bufA[k] = clamp(Math.round(expGrid[idx] * 255), 0, 255)
      bufB[k] = clamp(Math.round(spGrid[idx] * 255), 0, 255)
      bufB[k + 1] = clamp(Math.round(stGrid[idx] * 255), 0, 255)
      bufC[k] = clamp(Math.round(canalWaterGrid[idx] * 255), 0, 255)
      bufC[k + 1] = clamp(Math.round(canalDryGrid[idx] * 255), 0, 255)
      bufC[k + 3] = 255
    }

    gl.bindTexture(gl.TEXTURE_2D, fieldTexA)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, bufA)
    gl.bindTexture(gl.TEXTURE_2D, fieldTexB)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, bufB)
    gl.bindTexture(gl.TEXTURE_2D, fieldTexC)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, bufC)
  }

  function spriteKeyFor(o, t) {
    if (o.type === 'fonte') return `fonte:${Math.floor(t * 16) % FOUNTAIN_FRAMES}`
    if (o.type === 'arvore') return `arvore:${o.species ?? 0}:${o.stage ?? 2}:${(o.id || 0) % 2}`
    if (o.type === 'casa') return `casa:${buildingVariant(o)}`
    if (o.type === 'predio') return `predio:${buildingVariant(o)}`
    if (o.type === 'loja') return `loja:${buildingVariant(o)}`
    if (o.type === 'farmacia') return `farmacia:${buildingVariant(o)}`
    if (o.type === 'pedra') return `pedra:${o.composition ?? 0}:${(o.id || 0) % 3}`
    if (o.type === 'fruto') return `fruto:${o.species ?? 0}:${o.rot ? 1 : 0}`
    if (o.type === 'erva' || o.type === 'broto' || o.type === 'muda') return `${o.type}:${(o.id || 0) % 2}`
    if (o.family === 'ave') {
      if (!o._flying) return 'fauna:ave:perched'
      // Cadência natural de voo: 3 batidas de asa + breve planeio suave
      const cycle = (t * 2.2 + (o.id || 0) * 0.7) % 2.4
      const f = cycle < 1.35 ? Math.floor(cycle * 9) % 4 : 1
      return `fauna:ave:${f}`
    }
    if (o.family === 'inseto') {
      if (o._resting) return 'fauna:inseto:1'
      return `fauna:inseto:${Math.floor(t * 16 + (o.id || 0)) % 4}`
    }
    if (o.family) {
      const moving = Math.hypot(o.vx || 0, o.vy || 0) > 0.3
      const f = moving ? Math.floor(t * 4.5 + (o.id || 0)) % 2 : 0
      return `fauna:${o.family}:${f}`
    }
    return o.type
  }

  // Mesma posição de solo para o voo, a sombra e o foco do olhar.
  function updateFaunaSmooth(faunaList, dt) {
    const aliveIds = new Set()
    const out = []
    for (const a of faunaList || []) {
      aliveIds.add(a.id)
      const moving = Math.hypot(a.vx, a.vy) > 0.3
      const altitude = !moving ? 0 : a.family === 'ave' ? 13.5 : a.family === 'inseto' ? 2.8 : 0
      let st = faunaSmooth.get(a.id)
      if (!st || dist(st, a) > 40) {
        st = { x: a.x, y: a.y, alt: altitude, face: a.id % 2 ? 1 : -1 }
        faunaSmooth.set(a.id, st)
      }
      const k = dt ? -Math.expm1(-dt * 7.5) : 1
      st.x += (a.x - st.x) * k
      st.y += (a.y - st.y) * k
      st.alt += (altitude - st.alt) * -Math.expm1(-dt * (altitude ? 3.5 : 5))
      if (Math.abs(a.vx) > 0.2) st.face = Math.sign(a.vx)
      out.push({
        ...a,
        x: st.x,
        y: st.y,
        _alt: st.alt,
        _face: st.face,
        _flying: a.family === 'ave' && (moving || st.alt > 2),
        _resting: !moving && st.alt < 0.5,
      })
    }
    for (const id of faunaSmooth.keys()) if (!aliveIds.has(id)) faunaSmooth.delete(id)
    return out
  }

  function visibleInterest(s, knownMode) {
    if (knownMode || !s.attention) return null
    const { signal } = s.attention
    if (signal.startsWith('v')) return s.attention
    const animal = faunaSmooth.get(Number(signal.slice(1)))
    return animal && { x: animal.x, y: animal.y - animal.alt }
  }

  function updateParticles(dt, s, x0, y0, w, h, atmo, body, items) {
    // Vento turbulento coerente para inclinar chuva e carregar pétalas/folhas
    const gustX = 0.86 * (0.45 + 0.55 * Math.sin(animTime * 0.42)) * (0.5 + 0.8 * atmo.rain)
    const gustY = 0.51 * (0.45 + 0.55 * Math.cos(animTime * 0.31)) * (0.5 + 0.8 * atmo.rain)

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]
      p.age += dt
      if (p.age >= p.life) {
        particles.splice(i, 1)
        continue
      }
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.rot += p.vrot * dt
      if (p.kind === 0) {
        p.x += Math.sin(animTime * 1.9 + p.seed) * 2.8 * dt
        p.y += Math.cos(animTime * 1.5 + p.seed * 1.3) * 2.2 * dt
      } else if (p.kind === 1) {
        // Folhas e pétalas acompanham rajadas turbulentas
        p.vx += (gustX * 14 - p.vx) * dt * 1.2
        p.vy += (gustY * 7 + 3.2 - p.vy) * dt * 1.2
      } else if (p.kind === 3) {
        p.sx += dt * 3.2
        p.sy += dt * 1.8
      }
    }

    // Respingo delicado de água nos chafarizes visíveis
    for (const o of items) {
      if (o.type === 'fonte' && Math.random() < dt * 18 && particles.length < MAX_PARTICLES - 10) {
        const ang = Math.random() * Math.PI * 2
        const spd = 3.5 + Math.random() * 5.0
        particles.push({
          x: o.x + (Math.random() - 0.5) * 2,
          y: o.y - 8,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd * 0.55 - 2.5,
          sx: 0.65,
          sy: 0.65,
          r: 0.72,
          g: 0.86,
          b: 0.90,
          a: 0.45,
          rot: 0,
          vrot: 0,
          kind: 0,
          age: 0,
          life: 0.42 + Math.random() * 0.25,
          seed: Math.random() * 30,
        })
      }
    }

    // A densidade acompanha a superfície observada, inclusive ao aproximar a câmera.
    const density = clamp((w * h) / 65000, 0.16, 1.6)
    const wantAmbient = Math.round(density * (atmo.rain > 0.5 ? 310 : atmo.nightAmt > 0.35 ? 24 : 18))
    const foliage = atmo.nightAmt > 0.35 && particles.length < wantAmbient && !atmo.rain
      ? items.filter((o) => (o.type === 'arvore' || o.type === 'erva') && o.x > x0 && o.x < x0 + w && o.y > y0 && o.y < y0 + h)
      : []
    const ipes = !atmo.rain && particles.length < wantAmbient
      ? items.filter((o) => o.type === 'arvore' && o.species === 6)
      : []
    while (particles.length < wantAmbient && particles.length < MAX_PARTICLES - 20) {
      if (atmo.rain > 0.5) {
        // Filamentos finos translúcidos em 3 planos de profundidade + respingos sutis
        const px = x0 + Math.random() * w
        const py = y0 + Math.random() * h
        const splash = Math.random() < 0.1 && cityZone(px, py, s.seed, s.level) === 'rua'
        if (splash) {
          particles.push({
            x: px,
            y: py,
            vx: 0,
            vy: 0,
            sx: 0.28,
            sy: 0.18,
            r: 0.66,
            g: 0.76,
            b: 0.84,
            a: 0.16,
            rot: 0,
            vrot: 0,
            kind: 3,
            age: 0,
            life: 0.18 + Math.random() * 0.14,
            seed: Math.random() * 60,
          })
        } else {
          const depth = 0.55 + Math.random() * 0.9
          const windTilt = -34 - gustX * 52
          const fallSpd = 270 + depth * 165
          particles.push({
            x: px + 6,
            y: py - Math.min(h * 0.25, 42),
            vx: windTilt * depth,
            vy: fallSpd,
            sx: 0.125 * depth,
            sy: 2.4 + depth * 2.2,
            r: 0.72,
            g: 0.82,
            b: 0.90,
            a: 0.10 + 0.12 * depth,
            rot: Math.atan2(-windTilt * depth, fallSpd),
            vrot: 0,
            kind: 2,
            age: 0,
            life: 0.22 + Math.random() * 0.24,
            seed: Math.random() * 60,
          })
        }
      } else if (atmo.nightAmt > 0.35) {
        // Os vaga-lumes acompanham a vegetação visível.
        if (!foliage.length) break
        const plant = foliage[Math.floor(Math.random() * foliage.length)]
        particles.push({
          x: plant.x + (Math.random() - 0.5) * 26,
          y: plant.y - 2 - Math.random() * 13,
          vx: (Math.random() - 0.5) * 3.5,
          vy: (Math.random() - 0.5) * 2.8,
          sx: 0.50 + Math.random() * 0.46,
          sy: 0.50 + Math.random() * 0.46,
          r: 1.25,
          g: 1.50,
          b: 0.38,
          a: 0.48 * atmo.nightAmt,
          rot: 0,
          vrot: 0,
          kind: 0,
          age: Math.random() * 2,
          life: 4.5 + Math.random() * 4.5,
          seed: Math.random() * 100,
        })
      } else {
        if (ipes.length && Math.random() < 0.25) {
          const tree = ipes[Math.floor(Math.random() * ipes.length)]
          particles.push({
            x: tree.x + (Math.random() - 0.5) * 24,
            y: tree.y - 14 - Math.random() * 20,
            vx: gustX * 10 + 2,
            vy: 2.5 + Math.random() * 3.0,
            sx: 0.75,
            sy: 0.45,
            r: 0.68,
            g: 0.26,
            b: 0.48,
            a: 0.72,
            rot: Math.random() * 6.28,
            vrot: (Math.random() - 0.5) * 4.2,
            kind: 1,
            age: 0,
            life: 3.0 + Math.random() * 2.8,
            seed: Math.random() * 60,
          })
        } else {
          particles.push({
            x: x0 + Math.random() * w,
            y: y0 + Math.random() * h,
            vx: 1.8 + gustX * 5,
            vy: (Math.random() - 0.5) * 1.2,
            sx: 0.34 + Math.random() * 0.38,
            sy: 0.34 + Math.random() * 0.38,
            r: 1.05,
            g: 1.0,
            b: 0.72,
            a: 0.22 * (0.4 + 0.6 * atmo.sunAmt),
            rot: 0,
            vrot: 0,
            kind: 0,
            age: Math.random() * 2,
            life: 5 + Math.random() * 4,
            seed: Math.random() * 100,
          })
        }
      }
    }

    const smoothVel = motion.velocity
    const speed = Math.hypot(smoothVel.x, smoothVel.y)
    if ((motion.pet > 0.12 || motion.tickle > 0.12 || motion.play > 0.12) && particles.length < MAX_PARTICLES - 6) {
      const rate = motion.tickle > 0.12 || motion.play > 0.12 ? 16 : 10
      if (Math.random() < dt * rate) {
        const isPet = motion.pet >= motion.tickle && motion.pet >= motion.play
        const ang = Math.random() * Math.PI * 2
        const rad = 2.6 + Math.random() * 3.4
        particles.push({
          x: body.x + Math.cos(ang) * rad,
          y: body.y - 1.5 - motion.height + Math.sin(ang) * rad * 0.45,
          vx: isPet ? (Math.random() - 0.5) * 3 : Math.cos(ang) * (5.5 + Math.random() * 6.5),
          vy: isPet ? -5.5 - Math.random() * 4.5 : -6.5 - Math.random() * 6.5,
          sx: isPet ? 0.54 : 0.46,
          sy: isPet ? 0.54 : 0.46,
          r: isPet ? 1.55 : 1.15,
          g: isPet ? 0.92 : 1.52,
          b: isPet ? 0.88 : 0.78,
          a: 0.78,
          rot: 0,
          vrot: 0,
          kind: 0,
          age: 0,
          life: isPet ? 1.0 + Math.random() * 0.45 : 0.6 + Math.random() * 0.3,
          seed: Math.random() * 80,
        })
      }
    }
    if (speed > 2.0 && (body.height || 0) < 1 && !body.held && particles.length < MAX_PARTICLES - 2) {
      trailAcc += speed * dt
      if (trailAcc > 3.8) {
        trailAcc = 0
        const wet = moisture(s, body.x, body.y)
        particles.push({
          x: body.x + (Math.random() - 0.5) * 2.6,
          y: body.y + 2.2 + (Math.random() - 0.5) * 1.2,
          vx: -smoothVel.x * 0.15 + (Math.random() - 0.5) * 3,
          vy: -2.2 - Math.random() * 2.5,
          sx: 0.52,
          sy: 0.52,
          r: wet > 0.55 ? 0.18 : 0.34,
          g: wet > 0.55 ? 0.14 : 0.38,
          b: wet > 0.55 ? 0.10 : 0.18,
          a: 0.45,
          rot: Math.random() * 6.28,
          vrot: 3,
          kind: 1,
          age: 0,
          life: 0.42 + Math.random() * 0.22,
          seed: Math.random() * 10,
        })
      }
    }
  }

  function setCommonLighting(u, atmo, air, s, lights, lightCols, lightCount, body, bodyGlow, knownMode) {
    gl.uniform3fv(u.u_sunDir, atmo.sunDir)
    gl.uniform3fv(u.u_sunCol, atmo.sunCol)
    gl.uniform3fv(u.u_skyCol, atmo.skyCol)
    gl.uniform3fv(u.u_groundCol, atmo.groundCol)
    gl.uniform3fv(u.u_fogCol, atmo.fogCol)
    gl.uniform1f(u.u_sunAmt, atmo.sunAmt)
    gl.uniform1f(u.u_rain, atmo.rain)
    gl.uniform1f(u.u_cloudCover, air.cover)
    gl.uniform1i(u.u_seedInt, s.seed | 0)
    gl.uniform2f(u.u_skyPos, air.x, air.y)
    gl.uniform1f(u.u_time, animTime)
    gl.uniform1f(u.u_knownMode, knownMode ? 1 : 0)
    if (u.u_nightAmt) gl.uniform1f(u.u_nightAmt, atmo.nightAmt)
    if (u.u_bodyPos) gl.uniform3f(u.u_bodyPos, body.x, body.y, motion.height)
    if (u.u_bodyGlow) gl.uniform1f(u.u_bodyGlow, bodyGlow)
    if (u.u_lightCount) {
      gl.uniform1i(u.u_lightCount, lightCount)
      if (lightCount > 0) {
        gl.uniform4fv(u.u_lights, lights)
        gl.uniform3fv(u.u_lightCols, lightCols)
      }
    }
  }

  function draw(map, state, mode, focus, w, h, position, phase, pointerWorld = null, carePulse = null) {
    if (gl.isContextLost()) return null
    const now = performance.now()
    const pulseActive = carePulse && now - carePulse.at < 2600 ? { kind: carePulse.kind, until: (state.t ?? 0) + 1 } : null
    const s = { ...map, ...state, care: state.care || pulseActive }
    const rawDt = clamp((now - lastWall) / 1000, 0.001, 0.064)
    lastWall = now
    if (!motion || sceneId !== state.sceneId) {
      sceneId = state.sceneId
      motion = new OrbeMotion()
      faunaSmooth.clear()
      particles.length = 0
      animTime = trailAcc = lightningVal = 0
      lightningAt = 16
    }
    const stopped = (state.id && state.paused) || state.ended
    const dt = stopped ? 0 : rawDt
    animTime += dt

    const knownMode = mode === 'known'
    const x0 = focus.x - w / 2,
      y0 = focus.y - h / 2
    const body = {
      ...s.body,
      ...position,
      sleepUntil: s.body.sleepUntil || s.plan?.kind === 'descanso',
      end: s.ended,
    }

    const animals = knownMode ? [] : updateFaunaSmooth(s.fauna, dt)
    motion.frame(s, body, dt, phase, visibleInterest(s, knownMode), pointerWorld)
    const smoothVel = motion.velocity
    body.height = motion.height

    const atmo = computeAtmosphere(s.clock, s.weather)
    const air = sky(s)

    if (atmo.rain > 0.5) {
      lightningAt -= dt
      if (lightningAt <= 0) {
        lightningVal = 0.82
        lightningAt = 15 + Math.random() * 22
      }
      lightningVal = Math.max(0, lightningVal - dt * 4.5)
    } else {
      lightningVal = 0
    }

    const cw = canvas.width,
      ch = canvas.height
    ensureFbo(cw, ch)
    const sourceItems = knownMode ? Object.values(s.seen || {}) : s.items || []
    syncField(s, mode, x0, y0, w, h, sourceItems)

    const visible = (o) => o.x > x0 - 72 && o.x < x0 + w + 72 && o.y > y0 - 120 && o.y < y0 + h + 110
    const items = sourceItems.filter(visible)
    const fauna = animals.filter(visible)

    // Iluminação urbana calibrada (poças âmbar sutis nos postes e vitrines sem estourar branco!)
    const lampStrength = clamp(atmo.nightAmt * 1.1 + atmo.golden * 0.38 + atmo.rain * 0.28, 0, 1.1)
    const lights = new Float32Array(MAX_LIGHTS * 4)
    const lightCols = new Float32Array(MAX_LIGHTS * 3)
    let lightIdx = 0
    if (lampStrength > 0.04) {
      const emitters = items
        .filter((o) => ['poste', 'loja', 'farmacia', 'casa', 'predio'].includes(o.type))
        .sort((a, b) => {
          const pa = a.type === 'poste' ? 0 : a.type === 'loja' || a.type === 'farmacia' ? 1 : 2
          const pb = b.type === 'poste' ? 0 : b.type === 'loja' || b.type === 'farmacia' ? 1 : 2
          return pa - pb || dist(a, focus) - dist(b, focus)
        })
      for (const o of emitters) {
        if (lightIdx >= MAX_LIGHTS) break
        const isPost = o.type === 'poste'
        const isShop = o.type === 'loja' || o.type === 'farmacia'
        lights[lightIdx * 4] = o.x + (isPost ? 2 : 0)
        lights[lightIdx * 4 + 1] = o.y + (isPost ? 0 : 12)
        lights[lightIdx * 4 + 2] = isPost ? 48 : isShop ? 40 : 28
        lights[lightIdx * 4 + 3] = lampStrength * (isPost ? 0.68 : isShop ? 0.56 : 0.26)
        if (o.type === 'farmacia') {
          lightCols[lightIdx * 3] = 0.95
          lightCols[lightIdx * 3 + 1] = 0.92
          lightCols[lightIdx * 3 + 2] = 0.78
        } else {
          lightCols[lightIdx * 3] = 1.15
          lightCols[lightIdx * 3 + 1] = 0.74
          lightCols[lightIdx * 3 + 2] = 0.34
        }
        lightIdx++
      }
    }
    const bodyGlow =
      clamp(atmo.nightAmt * 0.95 + atmo.golden * 0.2, 0, 1) * (0.45 + 0.55 * (body.energy / 100)) * motion.pulse

    const drawList = []
    for (const o of items) {
      const key = spriteKeyFor(o, animTime)
      const sp = sprites.get(key)
      if (!sp) continue
      const scale =
        o.type === 'pedra'
          ? (o.size ?? 6) / 6
          : ['casa', 'predio', 'loja', 'farmacia'].includes(o.type)
            ? (o.scale ?? 1)
            : 1
      const wind =
        o.type === 'arvore'
          ? 0.58 + atmo.rain * 0.48
          : o.type === 'erva' || o.type === 'broto' || o.type === 'muda'
            ? 0.36 + atmo.rain * 0.32
            : 0
      const worldW = sp.worldW * scale
      const worldH = sp.worldH * scale
      drawList.push({
        y: o.y,
        x: o.x,
        worldW,
        worldH,
        u0: sp.u0,
        v0: sp.v0,
        u1: sp.u1,
        v1: sp.v1,
        anchorX: sp.anchorX,
        anchorY: sp.anchorY,
        wind,
        flipAlt: 0,
        aoRadius:
          o.type === 'arvore'
            ? 14 + (o.stage ?? 2) * 4.5
            : ['loja', 'farmacia', 'abrigo', 'casa', 'predio'].includes(o.type)
              ? worldW * 0.46
              : o.type === 'fonte'
                ? 17
                : o.type === 'banco'
                  ? 9
                  : o.type === 'poste'
                    ? 4.5
                    : o.type === 'pedra'
                      ? (o.size ?? 6) * 1.55
                      : o.type === 'tronco' || o.type === 'mureta'
                        ? 10.5
                        : o.type === 'fruto' || o.type === 'material' || o.type === 'remedio'
                          ? 3.4
                          : 5.0,
      })
    }
    for (const a of fauna) {
      const key = spriteKeyFor(a, animTime)
      const sp = sprites.get(key)
      if (!sp) continue
      const flip = a._face < 0 ? -1 : 1
      const alt = a._alt || 0
      drawList.push({
        y: a.y,
        depth: a.y + (a._flying ? a._alt : 0),
        x: a.x,
        worldW: sp.worldW,
        worldH: sp.worldH,
        u0: sp.u0,
        v0: sp.v0,
        u1: sp.u1,
        v1: sp.v1,
        anchorX: sp.anchorX,
        anchorY: sp.anchorY,
        wind: 0,
        flipAlt: flip * Math.max(0.001, alt),
        aoRadius: alt > 1.5 ? 0 : 4.2,
      })
    }
    const depth = (o) => o.depth ?? o.y
    drawList.sort((a, b) => depth(a) - depth(b))

    const count = Math.min(drawList.length, MAX_INSTANCES)
    let splitIdx = count
    if (!body.held) {
      for (let i = 0; i < count; i++) {
        if (depth(drawList[i]) > body.y) {
          splitIdx = i
          break
        }
      }
    }

    for (let i = 0; i < count; i++) {
      const d = drawList[i]
      const off = i * SPRITE_STRIDE
      spriteData[off] = d.x
      spriteData[off + 1] = d.y
      spriteData[off + 2] = d.worldW
      spriteData[off + 3] = d.worldH
      spriteData[off + 4] = d.u0
      spriteData[off + 5] = d.v0
      spriteData[off + 6] = d.u1
      spriteData[off + 7] = d.v1
      spriteData[off + 8] = d.anchorX
      spriteData[off + 9] = d.anchorY
      spriteData[off + 10] = d.wind
      spriteData[off + 11] = d.flipAlt
    }

    if (dt) updateParticles(dt, s, x0, y0, w, h, atmo, body, items)
    const pCount = Math.min(particles.length, MAX_PARTICLES)
    for (let i = 0; i < pCount; i++) {
      const p = particles[i]
      const fade =
        p.kind === 2
          ? 1
          : smoothstep(0, 0.2, p.age / p.life) *
            (1 - smoothstep(0.72, 1, p.age / p.life)) *
            (p.kind === 0 && atmo.nightAmt > 0.35 ? 0.45 + 0.55 * Math.sin(animTime * 4.5 + p.seed) : 1)
      const off = i * PARTICLE_STRIDE
      particleData[off] = p.x
      particleData[off + 1] = p.y
      particleData[off + 2] = p.sx
      particleData[off + 3] = p.sy
      particleData[off + 4] = p.r
      particleData[off + 5] = p.g
      particleData[off + 6] = p.b
      particleData[off + 7] = p.a * fade * (p.kind >= 2 ? atmo.rain : 1)
      particleData[off + 8] = p.rot
      particleData[off + 9] = p.kind
    }

    if (count > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuf)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, spriteData.subarray(0, count * SPRITE_STRIDE))
    }

    // A reflexão usa os mesmos objetos visíveis, com a base apoiada no plano da água.
    gl.bindFramebuffer(gl.FRAMEBUFFER, reflectionFbo)
    gl.viewport(0, 0, Math.ceil(cw / 2), Math.ceil(ch / 2))
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    // O leito fica em y = 117 ± 13. Inclui a cheia e a posição registrada
    // no mapa reconhecido, mesmo quando o nível atual já tiver recuado.
    const riverVisible = y0 < 164 && y0 + h > 70
    if (count > 0 && (riverVisible || hasCanal || atmo.rain > 0)) {
      gl.enable(gl.BLEND)
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      bindSpriteProgram()
      gl.uniform1f(spriteProg.u.u_mirror, 1)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count)
      gl.uniform1f(spriteProg.u.u_mirror, 0)
    }

    // PASSO 1: CENA HDR NO FRAMEBUFFER
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.viewport(0, 0, cw, ch)
    gl.disable(gl.BLEND)

    // 1A. Cidade, Ruas, Calçadas, Grama por lâminas, Água reflexiva e Névoa
    gl.useProgram(terrainProg.program)
    gl.bindVertexArray(emptyVao)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, fieldTexA)
    gl.uniform1i(terrainProg.u.u_fieldA, 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, fieldTexB)
    gl.uniform1i(terrainProg.u.u_fieldB, 1)
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, reflectionTex)
    gl.uniform1i(terrainProg.u.u_reflection, 2)
    for (let i = 0; i < materials.length; i++) {
      gl.activeTexture(gl.TEXTURE3 + i)
      gl.bindTexture(gl.TEXTURE_2D, materials[i].texture)
      gl.uniform1i(terrainProg.u[materials[i].uniform], 3 + i)
    }
    gl.activeTexture(gl.TEXTURE3 + materials.length)
    gl.bindTexture(gl.TEXTURE_2D, fieldTexC)
    gl.uniform1i(terrainProg.u.u_fieldC, 3 + materials.length)
    gl.uniform4f(terrainProg.u.u_viewRect, x0, y0, w, h)
    gl.uniform4fv(terrainProg.u.u_fieldRect, fieldRect)
    gl.uniform1f(terrainProg.u.u_seedMod5, s.seed % 5)
    gl.uniform1f(terrainProg.u.u_level, s.level)
    gl.uniform2f(terrainProg.u.u_bodyVel, smoothVel.x, smoothVel.y)
    setCommonLighting(terrainProg.u, atmo, air, s, lights, lightCols, lightIdx, body, bodyGlow, knownMode)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)

    // 1B-0. Oclusão Ambiental de Contato
    {
      let aoCount = 0
      for (let i = 0; i < count; i++) {
        const d = drawList[i]
        if (!d.aoRadius) continue
        const off = aoCount * PARTICLE_STRIDE
        aoData[off] = d.x
        aoData[off + 1] = d.y + 1.2
        aoData[off + 2] = d.aoRadius
        aoData[off + 3] = d.aoRadius * 0.44
        aoData[off + 4] = atmo.shadowTint[0]
        aoData[off + 5] = atmo.shadowTint[1]
        aoData[off + 6] = atmo.shadowTint[2]
        aoData[off + 7] = 0.56 * (0.65 + 0.35 * (1 - atmo.rain * 0.4))
        aoData[off + 8] = 0
        aoData[off + 9] = 0
        aoCount++
      }
      if (aoCount > 0) {
        gl.useProgram(particleProg.program)
        gl.bindVertexArray(particleVao)
        gl.bindBuffer(gl.ARRAY_BUFFER, particleBuf)
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, aoData.subarray(0, aoCount * PARTICLE_STRIDE))
        gl.uniform4f(particleProg.u.u_viewRect, x0, y0, w, h)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, aoCount)
      }
    }

    // 1B. Sombras projetadas direcionais
    if (count > 0 && atmo.shadowAlpha > 0.02) {
      gl.useProgram(shadowProg.program)
      gl.bindVertexArray(spriteVao)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, albedoTex)
      gl.uniform1i(shadowProg.u.u_albedo, 0)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, fieldTexA)
      gl.uniform1i(shadowProg.u.u_fieldA, 1)
      gl.uniform4fv(shadowProg.u.u_fieldRect, fieldRect)
      gl.uniform4f(shadowProg.u.u_viewRect, x0, y0, w, h)
      gl.uniform2fv(shadowProg.u.u_castVec, atmo.castVec)
      gl.uniform1f(shadowProg.u.u_time, animTime)
      gl.uniform1f(shadowProg.u.u_shadowAlpha, atmo.shadowAlpha)
      gl.uniform3fv(shadowProg.u.u_shadowTint, atmo.shadowTint)
      gl.uniform2f(shadowProg.u.u_skyPos, air.x, air.y)
      gl.uniform1f(shadowProg.u.u_cloudCover, air.cover)
      gl.uniform1i(shadowProg.u.u_seedInt, s.seed | 0)
      gl.uniform1f(shadowProg.u.u_sunAmt, atmo.sunAmt)
      gl.uniform1f(shadowProg.u.u_rain, atmo.rain)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count)
    }

    function bindSpriteProgram() {
      gl.useProgram(spriteProg.program)
      gl.bindVertexArray(spriteVao)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, albedoTex)
      gl.uniform1i(spriteProg.u.u_albedo, 0)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, normalTex)
      gl.uniform1i(spriteProg.u.u_normal, 1)
      gl.activeTexture(gl.TEXTURE2)
      gl.bindTexture(gl.TEXTURE_2D, fieldTexA)
      gl.uniform1i(spriteProg.u.u_fieldA, 2)
      gl.uniform4f(spriteProg.u.u_viewRect, x0, y0, w, h)
      gl.uniform4fv(spriteProg.u.u_fieldRect, fieldRect)
      setCommonLighting(spriteProg.u, atmo, air, s, lights, lightCols, lightIdx, body, bodyGlow, knownMode)
    }

    // 1C. Sprites atrás do Orbe
    if (splitIdx > 0) {
      bindSpriteProgram()
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, splitIdx)
    }

    // 1D. Corpo, pele e olhos
    {
      const held = body.held ? 1 : 0
      const hOrbe = motion.height
      const cShadeBody = shade(air, body.x, body.y)

      gl.useProgram(orbeProg.program)
      gl.bindVertexArray(emptyVao)
      gl.uniform4f(orbeProg.u.u_viewRect, x0, y0, w, h)
      gl.uniform2f(orbeProg.u.u_center, body.x, body.y)
      gl.uniform1f(orbeProg.u.u_quadRadius, 11.5 + 2.0 * hOrbe)
      gl.uniform1f(orbeProg.u.u_time, animTime)
      gl.uniform1f(orbeProg.u.u_height, hOrbe)
      gl.uniform2f(orbeProg.u.u_squash, motion.sx, motion.sy)
      gl.uniform1f(orbeProg.u.u_pulse, motion.pulse)
      gl.uniform1f(orbeProg.u.u_sleep, motion.sleep)
      gl.uniform1f(orbeProg.u.u_ill, body.ill ? 1 : 0)
      gl.uniform1f(orbeProg.u.u_held, held)
      gl.uniform1f(orbeProg.u.u_wet, clamp((body.wet || 0) / 100, 0, 1))
      gl.uniform1f(orbeProg.u.u_energy, clamp((body.energy ?? 100) / 100, 0, 1))
      gl.uniform1f(orbeProg.u.u_blink, motion.blink)
      gl.uniform1f(orbeProg.u.u_happy, motion.happy)
      gl.uniform1f(orbeProg.u.u_bliss, motion.pet)
      gl.uniform1f(orbeProg.u.u_wiggle, Math.max(motion.tickle, motion.play * 0.7))
      gl.uniform2f(orbeProg.u.u_gaze, motion.gaze.x, motion.gaze.y)
      gl.uniformMatrix3fv(orbeProg.u.u_rotMat, false, motion.rotation)
      gl.uniform3fv(orbeProg.u.u_sunDir, atmo.sunDir)
      gl.uniform3fv(orbeProg.u.u_sunCol, atmo.sunCol)
      gl.uniform3fv(orbeProg.u.u_skyCol, atmo.skyCol)
      gl.uniform3fv(orbeProg.u.u_groundCol, atmo.groundCol)
      gl.uniform1f(orbeProg.u.u_rain, atmo.rain)
      gl.uniform1f(orbeProg.u.u_cloudShade, cShadeBody)
      gl.uniform1f(orbeProg.u.u_nightAmt, atmo.nightAmt)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }

    // 1E. Sprites à frente do Orbe
    if (splitIdx < count) {
      const rem = count - splitIdx
      gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuf)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, spriteData.subarray(splitIdx * SPRITE_STRIDE, count * SPRITE_STRIDE))
      bindSpriteProgram()
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, rem)
    }

    // 1F. Partículas atmosféricas, chafariz e filamentos finos de chuva
    if (pCount > 0) {
      gl.useProgram(particleProg.program)
      gl.bindVertexArray(particleVao)
      gl.bindBuffer(gl.ARRAY_BUFFER, particleBuf)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, particleData.subarray(0, pCount * PARTICLE_STRIDE))
      gl.uniform4f(particleProg.u.u_viewRect, x0, y0, w, h)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, pCount)
    }

    // PASSO 2: PÓS-PROCESSAMENTO ACES FILMIC
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, cw, ch)
    gl.disable(gl.BLEND)
    gl.useProgram(postProg.program)
    gl.bindVertexArray(emptyVao)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, sceneTex)
    gl.uniform1i(postProg.u.u_scene, 0)
    gl.uniform2f(postProg.u.u_texel, 1 / Math.max(1, cw), 1 / Math.max(1, ch))
    gl.uniform3fv(postProg.u.u_sunCol, atmo.sunCol)
    gl.uniform1f(postProg.u.u_golden, atmo.golden)
    gl.uniform1f(postProg.u.u_rain, atmo.rain)
    gl.uniform1f(postProg.u.u_nightAmt, atmo.nightAmt)
    gl.uniform1f(postProg.u.u_lightning, lightningVal)
    gl.uniform1f(postProg.u.u_time, animTime)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

    return { atmo, speed: Math.hypot(smoothVel.x, smoothVel.y), lightning: lightningVal }
  }

  function pick(wx, wy, map, state, mode) {
    if (!map || !state) return null
    const body = state.body
    const shown = motion?.previous ?? body
    if (Math.hypot(wx - shown.x, wy - shown.y + (motion?.height ?? 0)) < 7.5) {
      const resting = body.sleepUntil || state.plan?.kind === 'descanso'
      const careKind = state.care?.kind
      const cond = body.ill
        ? 'indisposto'
        : resting
          ? 'repousando'
          : careKind === 'carinho'
            ? 'apreciando carinho'
            : careKind === 'cocegas'
              ? 'rindo de cócegas'
              : careKind === 'brincar'
                ? 'brincando'
                : state.plan?.kind === 'rolar'
                  ? 'em movimento'
                  : (state.joy ?? 0) >= 0.6
                    ? 'muito alegre'
                    : 'atento'
      return {
        title: 'Orbe Vivo',
        detail: `${cond} · alegria ${Math.round((state.joy ?? 0.28) * 100)}% · ${body.temperature.toFixed(1).replace('.', ',')} °C`,
        x: body.x,
        y: body.y,
        r: 10,
      }
    }
    const items = mode === 'known' ? Object.values(map.seen || {}) : map.items || []
    let best = null,
      bestDist = Infinity
    for (const o of items) {
      const hitR =
        o.type === 'arvore'
          ? 14
          : ['casa', 'predio', 'loja', 'farmacia'].includes(o.type)
            ? Math.max(16, radius(o) + 4)
            : Math.max(6, radius(o) + 2)
      const hitY =
        o.type === 'arvore'
          ? 12
          : o.type === 'predio'
            ? 24
            : ['casa', 'loja', 'farmacia'].includes(o.type)
              ? 14
              : 3
      const d = dist({ x: wx, y: wy }, { x: o.x, y: o.y - hitY })
      if (d < hitR && d < bestDist) {
        best = o
        bestDist = d
      }
    }
    if (best) {
      if (best.type === 'arvore') {
        const sp = trees[best.species ?? 0] ?? 'árvore'
        const st = ['jovem', 'em crescimento', 'adulta'][best.stage ?? 2]
        return { title: sp[0].toUpperCase() + sp.slice(1), detail: `Árvore ${st}`, x: best.x, y: best.y, r: radius(best) }
      }
      if (best.type === 'fruto') {
        const f = fruit[best.species ?? 0]
        return { title: f?.name ?? 'Fruto', detail: best.rot ? 'estragado' : `fresco · aroma ${f?.scent ?? ''}`, x: best.x, y: best.y, r: 5 }
      }
      if (best.type === 'pedra') {
        const comp = rocks[best.composition ?? 0] ?? 'rocha'
        const sz = (best.size ?? 6) < 6 ? 'pequena' : (best.size ?? 6) > 6 ? 'grande' : 'média'
        return { title: comp[0].toUpperCase() + comp.slice(1), detail: `Rocha ${sz}`, x: best.x, y: best.y, r: best.size ?? 6 }
      }
      const details = {
        casa: 'Residência de bairro',
        predio: 'Sobrado urbano de 2 pavimentos',
        loja: 'Comércio de esquina',
        farmacia: 'Farmácia de bairro',
        fonte: 'Chafariz da praça',
        banco: 'Banco de madeira e ferro',
        poste: 'Poste de iluminação pública',
      }
      const spec = buildingSpec(best)
      return {
        title:
          best.type === 'casa' && best.crafted
            ? 'Casa do Orbe'
            : spec?.name
              ? spec.name
              : best.traits?.form
                ? best.traits.form[0].toUpperCase() + best.traits.form.slice(1)
                : label[best.type] ?? best.type,
        detail:
          best.type === 'casa' && best.crafted
            ? 'Casa artesanal construída pelo Orbe'
            : spec
              ? `${details[best.type] ?? 'Edificação urbana'} · frente ${((spec.w / 4.2) * (best.scale ?? 1) / 5.5).toFixed(1).replace('.', ',')} m`
              : details[best.type] ?? 'Elemento urbano',
        x: best.x,
        y: best.y,
        r: radius(best),
      }
    }
    if (mode !== 'known') {
      for (const a of state.fauna || []) {
        const st = faunaSmooth.get(a.id) ?? a
        const ax = st.x,
          ay = st.y - (st.alt || 0)
        if (dist({ x: wx, y: wy }, { x: ax, y: ay }) < 8) {
          const names = { ave: 'Ave urbana', inseto: 'Borboleta', roedor: 'Roedor', anfibio: 'Anfíbio ribeirinho', reptil: 'Lagarto' }
          return { title: names[a.family] ?? 'Fauna', detail: 'Fauna local', x: ax, y: ay, r: 5 }
        }
      }
    }
    if (map.tiles?.[tile(wx, wy)]) {
      const ck = cell(wx, wy)
      if (map.soil?.[ck] === 'canal') {
        const flooded = canalFlow({ ...map, ...state }).has(ck)
        return {
          title: flooded ? 'Canal de água' : 'Vala de canal',
          detail: flooded ? 'Água desviada do rio pelo Orbe' : 'Vala escavada pronta para conectar ao rio',
          x: wx,
          y: wy,
          r: 0,
        }
      }
      const z = cityZone(wx, wy, state.seed, state.level)
      const zoneNames = {
        ponte: ['Ponte da Avenida', 'Travessia urbana sobre o rio'],
        rio: ['Rio urbano', 'Água corrente sob a cidade'],
        rua: ['Rua asfaltada', 'Via de circulação urbana'],
        calcada: ['Calçada portuguesa', 'Passeio de pedestres'],
        praca: ['Praça pavimentada', 'Espaço público de convivência'],
        parque: ['Parque Beira-Rio', 'Área verde urbana'],
        quarteirao: ['Quarteirão residencial', 'Área urbana arborizada'],
      }
      const info = zoneNames[z]
      if (info) return { title: info[0], detail: info[1], x: wx, y: wy, r: 0 }
    }
    return null
  }

  return { draw, pick }
}
