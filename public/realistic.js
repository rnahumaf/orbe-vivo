import { bagLoad, BAG_MAX_KG, cell, clamp, dist, enterableBuilding, label, radius, stream, tile } from './land.js'
import { fruit, grassAt, rocks, trees } from './nature.js'
import { canalFlow, moisture, spacing } from './soil.js'
import { shade, sky } from './environment.js'
import { buildingFloors, buildingProfile, buildingSpec, buildingVariant, cityZone } from './city.js'
import { generateFloorPlan } from './floorplan.js'
import { buildAtlas, FOUNTAIN_FRAMES } from './atlas.js'
import { loadGroundMaterials } from './materials.js'
import { OrbeMotion } from './pose.js'
import { DEFAULT_PITCH, cameraDepth, project3D, viewBounds3D } from './view.js'
import { buildWorldMeshes, FLOOR_H, MESH_TYPES, MeshBatch, VERTEX_STRIDE, Z_SCALE } from './mesh3d.js'
import { FOLIAGE_STRIDE, emitShrub3D, emitTree3D, shrubSpeciesInfo } from './trees3d.js'
import { emitFauna3D, faunaSpeciesInfo } from './fauna3d.js'
import { emitCreature3D } from './creature3d.js'
import {
  FOLIAGE_FS,
  FOLIAGE_VS,
  MESH3D_FS,
  MESH3D_VS,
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
  const meshProg = makeProgram(gl, MESH3D_VS, MESH3D_FS)
  const folProg = makeProgram(gl, FOLIAGE_VS, FOLIAGE_FS)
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
  const reflDepthRb = gl.createRenderbuffer()
  const fieldTexA = createDataTex()
  const fieldTexB = createDataTex()
  const fieldTexC = createDataTex()
  let hasCanal = false
  let fieldKey = ''
  let fieldRect = [0, 0, 1, 1]

  const fbo = gl.createFramebuffer()
  const depthRb = gl.createRenderbuffer()
  const sceneTex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, sceneTex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const maskFbo = gl.createFramebuffer()
  const maskTex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, maskTex)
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
    const rw = Math.max(1, Math.ceil(w / 3)),
      rh = Math.max(1, Math.ceil(h / 3))
    gl.bindTexture(gl.TEXTURE_2D, reflectionTex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, rw, rh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.bindRenderbuffer(gl.RENDERBUFFER, reflDepthRb)
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, rw, rh)
    gl.bindFramebuffer(gl.FRAMEBUFFER, reflectionFbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, reflectionTex, 0)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, reflDepthRb)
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
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb)
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, w, h)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, depthRb)
    gl.bindTexture(gl.TEXTURE_2D, maskTex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, maskFbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, maskTex, 0)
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

  const meshBatch = new MeshBatch(320000)
  const meshBuf = gl.createBuffer()
  const meshVao = gl.createVertexArray()
  gl.bindVertexArray(meshVao)
  gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf)
  gl.bufferData(gl.ARRAY_BUFFER, meshBatch.data.byteLength, gl.DYNAMIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, VERTEX_STRIDE * 4, 0)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, VERTEX_STRIDE * 4, 12)
  gl.enableVertexAttribArray(2)
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, VERTEX_STRIDE * 4, 24)
  gl.enableVertexAttribArray(3)
  gl.vertexAttribPointer(3, 4, gl.FLOAT, false, VERTEX_STRIDE * 4, 32)
  gl.enableVertexAttribArray(4)
  gl.vertexAttribPointer(4, 1, gl.FLOAT, false, VERTEX_STRIDE * 4, 48)

  // Buffer dinâmico leve dedicado exclusivamente à fauna 3D articulada (sem invalidar o cache estático!)
  const dynMeshBatch = new MeshBatch(28000)
  const dynMeshBuf = gl.createBuffer()
  const dynMeshVao = gl.createVertexArray()
  gl.bindVertexArray(dynMeshVao)
  gl.bindBuffer(gl.ARRAY_BUFFER, dynMeshBuf)
  gl.bufferData(gl.ARRAY_BUFFER, dynMeshBatch.data.byteLength, gl.STREAM_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, VERTEX_STRIDE * 4, 0)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, VERTEX_STRIDE * 4, 12)
  gl.enableVertexAttribArray(2)
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, VERTEX_STRIDE * 4, 24)
  gl.enableVertexAttribArray(3)
  gl.vertexAttribPointer(3, 4, gl.FLOAT, false, VERTEX_STRIDE * 4, 32)
  gl.enableVertexAttribArray(4)
  gl.vertexAttribPointer(4, 1, gl.FLOAT, false, VERTEX_STRIDE * 4, 48)

  // Buffer 3D dinâmico dedicado ao corpo bípede orgânico + mochila física do Orbe!
  const creatureBatch = new MeshBatch(10000)
  const creatureBuf = gl.createBuffer()
  const creatureVao = gl.createVertexArray()
  gl.bindVertexArray(creatureVao)
  gl.bindBuffer(gl.ARRAY_BUFFER, creatureBuf)
  gl.bufferData(gl.ARRAY_BUFFER, creatureBatch.data.byteLength, gl.STREAM_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, VERTEX_STRIDE * 4, 0)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, VERTEX_STRIDE * 4, 12)
  gl.enableVertexAttribArray(2)
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, VERTEX_STRIDE * 4, 24)
  gl.enableVertexAttribArray(3)
  gl.vertexAttribPointer(3, 4, gl.FLOAT, false, VERTEX_STRIDE * 4, 32)
  gl.enableVertexAttribArray(4)
  gl.vertexAttribPointer(4, 1, gl.FLOAT, false, VERTEX_STRIDE * 4, 48)

  const MAX_FOLIAGE = 20000
  const folData = new Float32Array(MAX_FOLIAGE * FOLIAGE_STRIDE)
  const folBuf = gl.createBuffer()
  const folVao = gl.createVertexArray()
  gl.bindVertexArray(folVao)
  gl.bindBuffer(gl.ARRAY_BUFFER, folBuf)
  gl.bufferData(gl.ARRAY_BUFFER, folData.byteLength, gl.DYNAMIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, FOLIAGE_STRIDE * 4, 0)
  gl.vertexAttribDivisor(0, 1)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, FOLIAGE_STRIDE * 4, 16)
  gl.vertexAttribDivisor(1, 1)
  gl.enableVertexAttribArray(2)
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, FOLIAGE_STRIDE * 4, 32)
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
  let currentRainWind = [0.06, 0.04]

  // Buffers reutilizáveis de campo e blur (elimina GC spikes periódicos no syncField!)
  let fieldCap = 0
  let fBufA = null,
    fBufB = null,
    fBufC = null,
    fExpGrid = null,
    fSpGrid = null,
    fStGrid = null,
    fWearGrid = null,
    fSandGrid = null,
    fCanalWater = null,
    fCanalDry = null,
    fBlurTmp = null

  // Buffers reutilizáveis e cache estático GPU (elimina reconstrução de 200k vértices a cada quadro!)
  const lights = new Float32Array(MAX_LIGHTS * 4)
  const lightCols = new Float32Array(MAX_LIGHTS * 3)
  let cachedMeshKey = ''
  let cachedMeshBounds = null
  let cachedMeshCount = 0
  let cachedFolCount = 0
  let cachedMeshAoList = []

  function boxBlur2D(grid, cols, rows, rad) {
    const size = cols * rows
    if (!fBlurTmp || fBlurTmp.length < size) fBlurTmp = new Float32Array(size)
    const tmp = fBlurTmp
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

  function syncField(s, mode, x0, y0, w, h, objects, stopped = false) {
    const pad = 96
    const left = Math.floor((x0 - pad) / 64) * 64
    const top = Math.floor((y0 - pad) / 64) * 64
    const fw = Math.ceil((w + pad * 2) / 64) * 64
    const fh = Math.ceil((h + pad * 2) / 64) * 64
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
      stopped ? 0 : Math.floor(s.t / 15),
    ].join(':')
    if (key === fieldKey) return
    fieldKey = key
    fieldRect = [left, top, fw, fh]

    const cols = Math.max(2, Math.ceil(fw / FIELD_STEP))
    const rows = Math.max(2, Math.ceil(fh / FIELD_STEP))
    const cells = cols * rows
    if (cells > fieldCap) {
      fieldCap = cells
      fBufA = new Uint8Array(cells * 4)
      fBufB = new Uint8Array(cells * 4)
      fBufC = new Uint8Array(cells * 4)
      fExpGrid = new Float32Array(cells)
      fSpGrid = new Float32Array(cells)
      fStGrid = new Float32Array(cells)
      fWearGrid = new Float32Array(cells)
      fSandGrid = new Float32Array(cells)
      fCanalWater = new Float32Array(cells)
      fCanalDry = new Float32Array(cells)
    }
    const bufA = fBufA.subarray(0, cells * 4)
    const bufB = fBufB.subarray(0, cells * 4)
    const bufC = fBufC.subarray(0, cells * 4)
    const expGrid = fExpGrid.subarray(0, cells)
    const spGrid = fSpGrid.subarray(0, cells)
    const stGrid = fStGrid.subarray(0, cells)
    const wearGrid = fWearGrid.subarray(0, cells)
    const sandGrid = fSandGrid.subarray(0, cells)
    const canalWaterGrid = fCanalWater.subarray(0, cells)
    const canalDryGrid = fCanalDry.subarray(0, cells)
    bufA.fill(0)
    bufB.fill(0)
    bufC.fill(0)
    wearGrid.fill(0)
    sandGrid.fill(0)
    canalWaterGrid.fill(0)
    canalDryGrid.fill(0)
    const wearMap = s.wear || {}
    const soilMap = s.soil || {}
    const roofs = s.roofs || []
    const floodedCanals = canalFlow(s)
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

  // Cinemática 3D suave por animal (rumo contínuo, inclinação lateral em curvas de voo, altitude e velocidade).
  function updateFaunaSmooth(faunaList, dt) {
    const aliveIds = new Set()
    const out = []
    for (const a of faunaList || []) {
      aliveIds.add(a.id)
      const spd = Math.hypot(a.vx || 0, a.vy || 0)
      const moving = spd > 0.3
      const altitude = !moving ? 0 : a.family === 'ave' ? 13.5 : a.family === 'inseto' ? 3.2 : 0
      const targetYaw = moving ? Math.atan2(a.vy || 0, a.vx || 0) : null
      let st = faunaSmooth.get(a.id)
      if (!st || dist(st, a) > 40) {
        st = {
          x: a.x,
          y: a.y,
          alt: altitude,
          vz: 0,
          yaw: targetYaw ?? ((a.id || 1) * 1.37) % (Math.PI * 2),
          bank: 0,
          face: a.id % 2 ? 1 : -1,
        }
        faunaSmooth.set(a.id, st)
      }
      const k = dt ? -Math.expm1(-dt * 7.5) : 1
      st.x += (a.x - st.x) * k
      st.y += (a.y - st.y) * k
      const prevAlt = st.alt
      st.alt += (altitude - st.alt) * -Math.expm1(-dt * (altitude ? 3.5 : 5))
      st.vz = dt ? (st.alt - prevAlt) / Math.max(0.004, dt) : 0
      let yawDelta = 0
      if (targetYaw !== null) {
        yawDelta = ((targetYaw - st.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI
        st.yaw += yawDelta * (dt ? -Math.expm1(-dt * 9.0) : 1)
      }
      const wantBank = a.family === 'ave' && moving ? clamp(-yawDelta * 0.85, -0.5, 0.5) : 0
      st.bank += (wantBank - st.bank) * (dt ? -Math.expm1(-dt * 7.0) : 1)
      if (Math.abs(a.vx) > 0.2) st.face = Math.sign(a.vx)
      out.push({
        ...a,
        x: st.x,
        y: st.y,
        _alt: st.alt,
        _vz: st.vz,
        _yaw: st.yaw,
        _bank: st.bank,
        _spd: spd,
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
    // Vento turbulento coerente em 3D para inclinar sutilmente a chuva vertical e carregar pétalas/folhas
    const gustX = 0.86 * (0.45 + 0.55 * Math.sin(animTime * 0.42)) * (0.5 + 0.8 * atmo.rain)
    const gustY = 0.51 * (0.45 + 0.55 * Math.cos(animTime * 0.31)) * (0.5 + 0.8 * atmo.rain)
    currentRainWind = [gustX * 0.14, gustY * 0.14]

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]
      p.age += dt
      if (p.age >= p.life) {
        particles.splice(i, 1)
        continue
      }
      p.x += p.vx * dt
      p.y += p.vy * dt
      if (p.kind === 2) {
        // Queda real em 3D ao longo de -Z até tocar o chão (z = 0)!
        p.z += p.vz * dt
        if (p.z <= 0) {
          if (Math.random() < 0.24 && particles.length < MAX_PARTICLES - 4) {
            particles[i] = {
              x: p.x,
              y: p.y,
              z: 0,
              vx: 0,
              vy: 0,
              vz: 0,
              sx: 0.24,
              sy: 0.18,
              r: 0.68,
              g: 0.78,
              b: 0.86,
              a: 0.20,
              rot: 0,
              vrot: 0,
              kind: 3,
              age: 0,
              life: 0.16 + Math.random() * 0.12,
              seed: p.seed,
            }
          } else {
            particles.splice(i, 1)
          }
        }
        continue
      }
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

    // A densidade acompanha a superfície observada, mantendo chuva natural mesmo em zoom aproximado.
    const density = clamp((w * h) / 65000, 0.16, 1.6)
    const wantAmbient =
      atmo.rain > 0.5
        ? Math.max(150, Math.round(density * 320))
        : Math.round(density * (atmo.nightAmt > 0.35 ? 24 : 18))
    const foliage = atmo.nightAmt > 0.35 && particles.length < wantAmbient && !atmo.rain
      ? items.filter((o) => (o.type === 'arvore' || o.type === 'erva') && o.x > x0 && o.x < x0 + w && o.y > y0 && o.y < y0 + h)
      : []
    const ipes = !atmo.rain && particles.length < wantAmbient
      ? items.filter((o) => o.type === 'arvore' && o.species === 6)
      : []
    const rainPad = 56
    while (particles.length < wantAmbient && particles.length < MAX_PARTICLES - 20) {
      if (atmo.rain > 0.5) {
        // Chuva 3D verdadeira caindo verticalmente do céu (z = 8..62) até o solo (z = 0)
        const px = x0 - rainPad + Math.random() * (w + rainPad * 2)
        const py = y0 - rainPad + Math.random() * (h + rainPad * 2)
        const depth = 0.55 + Math.random() * 0.9
        const fallZ = 155 + depth * 85
        const startZ = 8 + Math.random() * 54
        particles.push({
          x: px,
          y: py,
          z: startZ,
          vx: gustX * 0.14 * fallZ,
          vy: gustY * 0.14 * fallZ,
          vz: -fallZ,
          sx: 0.125 * depth,
          sy: 2.6 + depth * 2.2,
          r: 0.74,
          g: 0.84,
          b: 0.92,
          a: 0.14 + 0.16 * depth,
          rot: 0,
          vrot: 0,
          kind: 2,
          age: 0,
          life: 0.65,
          seed: Math.random() * 60,
        })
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

  function setCamera(u, focus, rotation, pitch = DEFAULT_PITCH) {
    if (u.u_camFocus) gl.uniform2f(u.u_camFocus, focus.x, focus.y)
    if (u.u_camRot) gl.uniform2f(u.u_camRot, Math.cos(rotation), Math.sin(rotation))
    if (u.u_camPitch) gl.uniform2f(u.u_camPitch, Math.sin(pitch), Math.cos(pitch))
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

  function draw(
    map,
    state,
    mode,
    focus,
    w,
    h,
    position,
    phase,
    pointerWorld = null,
    carePulse = null,
    rotation = 0,
    peek = null,
    pitch = DEFAULT_PITCH,
  ) {
    if (gl.isContextLost()) return null
    const tFrameStart = performance.now()
    const now = tFrameStart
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
      cachedMeshKey = ''
      cachedMeshBounds = null
    }
    const stopped = (state.id && state.paused) || state.ended
    const dt = stopped ? 0 : rawDt
    animTime += dt

    const knownMode = mode === 'known'
    const inside = state.inside || null
    const inFurniture = state.inFurniture || null
    const activeCutaway = inside ? { buildingId: inside.buildingId, floor: inside.floor } : !knownMode ? peek : null
    const x0 = focus.x - w / 2,
      y0 = focus.y - h / 2
    const bounds = viewBounds3D(focus, w, h, rotation, pitch)
    const body = {
      ...s.body,
      ...position,
      sleepUntil: s.body.sleepUntil || s.plan?.kind === 'descanso',
      end: s.ended,
    }
    let bodyZ = inside ? inside.floor * FLOOR_H + 0.95 : (s.body.z || 0)
    if (inFurniture?.type === 'cama') bodyZ += 4.3
    else if (inFurniture?.type === 'bau') bodyZ += 1.4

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
    syncField(s, mode, bounds.x, bounds.y, bounds.width, bounds.height, sourceItems, stopped)

    const visible = (o) =>
      o.x > bounds.x - 96 &&
      o.x < bounds.x + bounds.width + 96 &&
      o.y > bounds.y - 148 &&
      o.y < bounds.y + bounds.height + 130
    const items = sourceItems.filter(visible)
    const fauna = animals.filter(visible)

    // Iluminação urbana e interna calibrada (buffers reutilizados sem alocação por quadro)
    const lampStrength = clamp(atmo.nightAmt * 1.1 + atmo.golden * 0.38 + atmo.rain * 0.28, 0, 1.1)
    let lightIdx = 0
    const addLight = (lx, ly, rad, power, r, g, b) => {
      if (lightIdx >= MAX_LIGHTS) return
      lights[lightIdx * 4] = lx
      lights[lightIdx * 4 + 1] = ly
      lights[lightIdx * 4 + 2] = rad
      lights[lightIdx * 4 + 3] = power
      lightCols[lightIdx * 3] = r
      lightCols[lightIdx * 3 + 1] = g
      lightCols[lightIdx * 3 + 2] = b
      lightIdx++
    }
    if (activeCutaway) {
      const bldg = sourceItems.find((o) => o.id === activeCutaway.buildingId)
      const roomItems = map.interiors?.[activeCutaway.buildingId]?.floors?.[activeCutaway.floor]?.items || []
      for (const item of roomItems) {
        if (item.type === 'luminaria' || item.type === 'vela') {
          addLight(item.x, item.y, 34, 0.52 + atmo.nightAmt * 0.45, 1.25, 0.92, 0.52)
        } else if (item.type === 'fogao' || item.type === 'lareira') {
          addLight(item.x, item.y, 32, 0.62 + atmo.nightAmt * 0.42, 1.40, 0.64, 0.22)
        }
      }
      if (bldg) addLight(bldg.x, bldg.y - 14, 42, 0.28 + atmo.nightAmt * 0.55, 1.15, 0.94, 0.68)
    }
    if (lampStrength > 0.04 || items.some((o) => o.type === 'luminaria' || o.type === 'fogao')) {
      const emitters = items
        .filter((o) => ['poste', 'luminaria', 'fogao', 'loja', 'farmacia', 'casa', 'predio'].includes(o.type))
        .sort((a, b) => {
          const rank = (t) => (t === 'luminaria' || t === 'fogao' ? 0 : t === 'poste' ? 1 : t === 'loja' || t === 'farmacia' ? 2 : 3)
          return rank(a.type) - rank(b.type) || dist(a, focus) - dist(b, focus)
        })
      for (const o of emitters) {
        if (lightIdx >= MAX_LIGHTS) break
        if (o.type === 'luminaria') {
          addLight(o.x, o.y, 38, Math.max(0.45, lampStrength * 0.85), 1.24, 0.90, 0.48)
          continue
        }
        if (o.type === 'fogao') {
          addLight(o.x, o.y, 26, 0.58, 1.35, 0.62, 0.22)
          continue
        }
        if (lampStrength <= 0.04) continue
        const isPost = o.type === 'poste'
        const isShop = o.type === 'loja' || o.type === 'farmacia'
        addLight(
          o.x + (isPost ? 2 : 0),
          o.y + (isPost ? 0 : 12),
          isPost ? 48 : isShop ? 40 : 28,
          lampStrength * (isPost ? 0.68 : isShop ? 0.56 : 0.26),
          o.type === 'farmacia' ? 0.95 : 1.15,
          o.type === 'farmacia' ? 0.92 : 0.74,
          o.type === 'farmacia' ? 0.78 : 0.34,
        )
      }
    }
    const bodyGlow =
      clamp(atmo.nightAmt * 0.95 + atmo.golden * 0.2 + (inside ? 0.35 : 0), 0, 1) *
      (0.45 + 0.55 * (body.energy / 100)) *
      motion.pulse

    // =========================================================================
    // CACHE ESTÁTICO DE MALHAS 3D E FOLHAGEM NA GPU (0,0 ms durante órbita 360°!)
    // =========================================================================
    const frontX = -Math.sin(rotation),
      frontY = Math.cos(rotation)
    const cutBits = activeCutaway
      ? (frontY > 0.3 ? 1 : 0) | (frontY < -0.3 ? 2 : 0) | (frontX > 0.3 ? 4 : 0) | (frontX < -0.3 ? 8 : 0)
      : 0
    let nearDoorId = 0
    if (!inside) {
      for (const o of items) {
        if (['casa', 'predio', 'loja', 'farmacia', 'cabana', 'comodo'].includes(o.type) && dist(o, body) < 28) {
          nearDoorId = o.id
          break
        }
      }
    }
    const insideItemsCount = activeCutaway
      ? (map.interiors?.[activeCutaway.buildingId]?.floors?.[activeCutaway.floor]?.items?.length ?? 0)
      : 0
    const meshKey = [
      state.sceneId,
      mode,
      s.changed,
      sourceItems.length,
      activeCutaway?.buildingId ?? '',
      activeCutaway?.floor ?? '',
      insideItemsCount,
      inFurniture?.id ?? '',
      cutBits,
      nearDoorId,
    ].join(':')
    const boundsCovered =
      cachedMeshBounds &&
      bounds.x >= cachedMeshBounds.x &&
      bounds.y >= cachedMeshBounds.y &&
      bounds.x + bounds.width <= cachedMeshBounds.x + cachedMeshBounds.w &&
      bounds.y + bounds.height <= cachedMeshBounds.y + cachedMeshBounds.h &&
      cachedMeshBounds.w <= bounds.width * 2.5 + 240 &&
      cachedMeshBounds.h <= bounds.height * 2.5 + 240

    let meshRebuilt = false
    if (meshKey !== cachedMeshKey || !boundsCovered) {
      meshRebuilt = true
      cachedMeshKey = meshKey
      const padM = Math.round(clamp(Math.max(w, h) * 0.32, 48, 128))
      cachedMeshBounds = {
        x: bounds.x - padM,
        y: bounds.y - padM,
        w: bounds.width + padM * 2,
        h: bounds.height + padM * 2,
      }
      const meshItems = sourceItems.filter(
        (o) =>
          o.x > cachedMeshBounds.x - 40 &&
          o.x < cachedMeshBounds.x + cachedMeshBounds.w + 40 &&
          o.y > cachedMeshBounds.y - 60 &&
          o.y < cachedMeshBounds.y + cachedMeshBounds.h + 60,
      )
      buildWorldMeshes(meshBatch, meshItems, {
        inside,
        inFurniture,
        interiors: map.interiors || {},
        peek: activeCutaway && !inside ? activeCutaway : null,
        camAngle: rotation,
        body,
        worldSeed: s.seed,
      })
      const foliageList = []
      const aoCache = []
      for (const o of meshItems) {
        if (o.type === 'arvore') {
          emitTree3D(meshBatch, foliageList, o, s.seed)
          aoCache.push({ x: o.x, y: o.y, aoRadius: 10 + (o.stage ?? 2) * 3.8 })
          continue
        }
        if (o.type === 'arbusto' || o.type === 'erva' || o.type === 'muda' || o.type === 'broto') {
          emitShrub3D(meshBatch, foliageList, o, s.seed)
          aoCache.push({
            x: o.x,
            y: o.y,
            aoRadius: o.type === 'arbusto' ? 4.4 : o.type === 'erva' ? 2.6 : o.type === 'muda' ? 1.8 : 1.2,
          })
          continue
        }
        if (MESH_TYPES.has(o.type) && activeCutaway?.buildingId !== o.id) {
          const r = ['casa', 'predio', 'loja', 'farmacia', 'cabana', 'comodo'].includes(o.type)
            ? Math.max(18, radius(o) * 1.4)
            : o.type === 'pedra'
              ? (o.size ?? 6) * 1.42
              : o.type === 'fonte'
                ? 16.5
                : o.type === 'tronco'
                  ? 9.5
                  : o.type === 'abrigo' || o.type === 'teto'
                    ? 13
                    : o.type === 'parede' || o.type === 'mureta' || o.type === 'banco'
                      ? 8.5
                      : o.type === 'poste'
                        ? 4.2
                        : o.type === 'mala'
                          ? 2.6
                          : o.type === 'fruto'
                            ? 1.35
                          : ['vela', 'vidro', 'mel', 'especiaria', 'quartzo'].includes(o.type)
                            ? 1.55
                            : ['livro', 'farinha', 'grao', 'refeicao', 'tecido', 'ferro', 'argila', 'graveto', 'fibra_vegetal'].includes(o.type)
                              ? 2.2
                              : ['bloco_pedra', 'tijolo', 'tabua_madeira'].includes(o.type)
                                ? 2.8
                                : 5.5
          aoCache.push({ x: o.x, y: o.y, aoRadius: r })
        }
      }
      cachedMeshCount = meshBatch.count
      cachedMeshAoList = aoCache
      if (cachedMeshCount > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf)
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, meshBatch.data.subarray(0, cachedMeshCount * VERTEX_STRIDE))
      }
      cachedFolCount = Math.min(foliageList.length, MAX_FOLIAGE)
      for (let i = 0; i < cachedFolCount; i++) {
        const f = foliageList[i]
        const off = i * FOLIAGE_STRIDE
        folData[off] = f.x
        folData[off + 1] = f.y
        folData[off + 2] = f.z
        folData[off + 3] = f.size
        folData[off + 4] = f.col[0]
        folData[off + 5] = f.col[1]
        folData[off + 6] = f.col[2]
        folData[off + 7] = f.seed
        folData[off + 8] = f.shape
        folData[off + 9] = f.ao
      }
      if (cachedFolCount > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, folBuf)
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, folData.subarray(0, cachedFolCount * FOLIAGE_STRIDE))
      }
    }
    const meshCount = cachedMeshCount
    const folCount = cachedFolCount
    const meshAoList = cachedMeshAoList

    const drawList = []
    for (const o of items) {
      if (o.type === 'arvore' || o.type === 'arbusto' || o.type === 'erva' || o.type === 'broto' || o.type === 'muda' || MESH_TYPES.has(o.type)) continue
      const key = spriteKeyFor(o, animTime)
      const sp = sprites.get(key)
      if (!sp) continue
      const scale = o.type === 'pedra' ? (o.size ?? 6) / 6 : 1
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
        depth: cameraDepth(o.x, o.y, focus, rotation),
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
            : o.type === 'fonte'
              ? 17
              : o.type === 'pedra'
                ? (o.size ?? 6) * 1.55
                : o.type === 'tronco'
                  ? 10.5
                  : o.type === 'fruto' || o.type === 'material' || o.type === 'remedio'
                    ? 3.4
                    : 5.0,
      })
    }
    // Itens botânicos / alimentos em sprite dentro do andar ativo em corte 3D (ervas, remédios)
    if (activeCutaway) {
      let roomItems = map.interiors?.[activeCutaway.buildingId]?.floors?.[activeCutaway.floor]?.items
      if (!roomItems) {
        const b = sourceItems.find((o) => o.id === activeCutaway.buildingId)
        if (b) roomItems = generateFloorPlan(b, activeCutaway.floor, buildingFloors(b), s.seed).items
      }
      roomItems ||= []
      for (const o of roomItems) {
        if (MESH_TYPES.has(o.type)) continue
        const sp = sprites.get(spriteKeyFor(o, animTime))
        if (!sp) continue
        const surfScale = o.onSurface ? 0.52 : 1
        const floorLift = (activeCutaway.floor * FLOOR_H + 1.05 + (o.surfaceZ || 0)) * Z_SCALE
        drawList.push({
          y: o.y,
          depth: cameraDepth(o.x, o.y, focus, rotation),
          x: o.x,
          worldW: sp.worldW * surfScale,
          worldH: sp.worldH * surfScale,
          u0: sp.u0,
          v0: sp.v0,
          u1: sp.u1,
          v1: sp.v1,
          anchorX: sp.anchorX,
          anchorY: sp.anchorY,
          wind: 0,
          flipAlt: floorLift,
          aoRadius: 0,
        })
      }
    }
    // Fauna 3D articulada (aves, borboletas, anfíbios, lagartos e roedores) no buffer dinâmico!
    dynMeshBatch.reset()
    const faunaAoList = []
    for (const a of fauna) {
      emitFauna3D(dynMeshBatch, a, animTime)
      if ((a._alt || 0) < 1.8) {
        const aoR = a.family === 'inseto' ? 0.95 : a.family === 'anfibio' ? 1.05 : 1.65
        faunaAoList.push({ x: a.x, y: a.y, aoRadius: aoR })
      }
    }
    const dynMeshCount = dynMeshBatch.count
    if (dynMeshCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, dynMeshBuf)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, dynMeshBatch.data.subarray(0, dynMeshCount * VERTEX_STRIDE))
    }

    // Corpo 3D orgânico articulado (braços, pernas, rosto, sono encolhido real e mochila física!)
    creatureBatch.reset()
    emitCreature3D(creatureBatch, body, motion, animTime, bodyZ)
    const creatureCount = creatureBatch.count
    if (creatureCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, creatureBuf)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, creatureBatch.data.subarray(0, creatureCount * VERTEX_STRIDE))
    }
    const depth = (o) => o.depth ?? o.y
    drawList.sort((a, b) => depth(a) - depth(b))

    const count = Math.min(drawList.length, MAX_INSTANCES)
    const bodyDepth = cameraDepth(body.x, body.y, focus, rotation)
    let splitIdx = count
    if (!body.held) {
      for (let i = 0; i < count; i++) {
        if (depth(drawList[i]) > bodyDepth) {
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

    if (dt) updateParticles(dt, s, bounds.x, bounds.y, bounds.width, bounds.height, atmo, body, items)
    const pCount = Math.min(particles.length, MAX_PARTICLES)
    for (let i = 0; i < pCount; i++) {
      const p = particles[i]
      const fade =
        p.kind === 2
          ? smoothstep(0, 4, p.z)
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
      particleData[off + 8] = p.kind === 2 ? p.z : p.rot
      particleData[off + 9] = p.kind
    }

    if (count > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuf)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, spriteData.subarray(0, count * SPRITE_STRIDE))
    }

    const bodyCamDist = (bodyDepth - focus.y) * Math.cos(pitch) + (bodyZ + motion.height + 3.6) * Math.sin(pitch)

    function bindMeshProgram(opts = {}) {
      gl.useProgram(meshProg.program)
      gl.bindVertexArray(meshVao)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, fieldTexA)
      gl.uniform1i(meshProg.u.u_fieldA, 0)
      gl.uniform4fv(meshProg.u.u_fieldRect, fieldRect)
      gl.uniform4f(meshProg.u.u_viewRect, x0, y0, w, h)
      setCamera(meshProg.u, focus, rotation, pitch)
      gl.uniform1f(meshProg.u.u_zScale, Z_SCALE)
      if (meshProg.u.u_skipExplore) gl.uniform1f(meshProg.u.u_skipExplore, opts.skipExplore ? 1 : 0)
      gl.uniform1f(meshProg.u.u_shadowPass, opts.shadow ? 1 : 0)
      gl.uniform1f(meshProg.u.u_mirror, opts.mirror ? 1 : 0)
      gl.uniform1f(meshProg.u.u_mask, opts.mask === 2 ? 2 : opts.mask ? 1 : 0)
      gl.uniform2fv(meshProg.u.u_castVec, atmo.castVec)
      gl.uniform1f(meshProg.u.u_shadowAlpha, atmo.shadowAlpha)
      gl.uniform3fv(meshProg.u.u_shadowTint, atmo.shadowTint)
      gl.uniform1f(meshProg.u.u_bodyCamDist, bodyCamDist)
      setCommonLighting(meshProg.u, atmo, air, s, lights, lightCols, lightIdx, body, bodyGlow, knownMode)
    }

    function bindFoliageProgram(opts = {}) {
      gl.useProgram(folProg.program)
      gl.bindVertexArray(folVao)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, fieldTexA)
      gl.uniform1i(folProg.u.u_fieldA, 0)
      gl.uniform4fv(folProg.u.u_fieldRect, fieldRect)
      gl.uniform4f(folProg.u.u_viewRect, x0, y0, w, h)
      setCamera(folProg.u, focus, rotation, pitch)
      gl.uniform1f(folProg.u.u_zScale, Z_SCALE)
      if (folProg.u.u_skipExplore) gl.uniform1f(folProg.u.u_skipExplore, 0)
      gl.uniform1f(folProg.u.u_shadowPass, opts.shadow ? 1 : 0)
      gl.uniform1f(folProg.u.u_mirror, opts.mirror ? 1 : 0)
      gl.uniform1f(folProg.u.u_mask, opts.mask ? 1 : 0)
      gl.uniform2fv(folProg.u.u_castVec, atmo.castVec)
      gl.uniform1f(folProg.u.u_shadowAlpha, atmo.shadowAlpha)
      gl.uniform3fv(folProg.u.u_shadowTint, atmo.shadowTint)
      gl.uniform1f(folProg.u.u_bodyCamDist, bodyCamDist)
      setCommonLighting(folProg.u, atmo, air, s, lights, lightCols, lightIdx, body, bodyGlow, knownMode)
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
      setCamera(spriteProg.u, focus, rotation, pitch)
      gl.uniform1f(spriteProg.u.u_mirror, 0)
      gl.uniform1f(spriteProg.u.u_mask, 0)
      setCommonLighting(spriteProg.u, atmo, air, s, lights, lightCols, lightIdx, body, bodyGlow, knownMode)
    }

    // Reflexão otimizada em 1/3 da resolução (pula quando câmera está zenital ou sem água/chuva)
    const rw = Math.max(1, Math.ceil(cw / 3)),
      rh = Math.max(1, Math.ceil(ch / 3))
    gl.bindFramebuffer(gl.FRAMEBUFFER, reflectionFbo)
    gl.viewport(0, 0, rw, rh)
    gl.clearColor(0, 0, 0, 0)
    gl.depthMask(true)
    gl.clearDepth(1.0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    const riverVisible = bounds.y < 164 && bounds.y + bounds.height > 70
    if (pitch < 1.36 && (riverVisible || hasCanal || atmo.rain > 0)) {
      if (meshCount > 0 || dynMeshCount > 0 || creatureCount > 0 || folCount > 0) {
        gl.enable(gl.DEPTH_TEST)
        gl.depthFunc(gl.LEQUAL)
        gl.depthMask(true)
        gl.disable(gl.BLEND)
        if (meshCount > 0) {
          bindMeshProgram({ mirror: true })
          gl.drawArrays(gl.TRIANGLES, 0, meshCount)
        }
        if (dynMeshCount > 0) {
          bindMeshProgram({ mirror: true })
          gl.bindVertexArray(dynMeshVao)
          gl.drawArrays(gl.TRIANGLES, 0, dynMeshCount)
        }
        if (creatureCount > 0 && !inside) {
          bindMeshProgram({ mirror: true, skipExplore: true })
          gl.bindVertexArray(creatureVao)
          gl.drawArrays(gl.TRIANGLES, 0, creatureCount)
        }
        if (folCount > 0) {
          bindFoliageProgram({ mirror: true })
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, folCount)
        }
        gl.disable(gl.DEPTH_TEST)
      }
      if (count > 0) {
        gl.enable(gl.BLEND)
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
        bindSpriteProgram()
        gl.uniform1f(spriteProg.u.u_mirror, 1)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count)
        gl.uniform1f(spriteProg.u.u_mirror, 0)
      }
    }

    // PASSO 1: CENA HDR 3D NO FRAMEBUFFER (COM DEPTH24 + STENCIL8)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.viewport(0, 0, cw, ch)
    gl.depthMask(true)
    gl.clearDepth(1.0)
    gl.clearStencil(0)
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT)
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.STENCIL_TEST)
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
    setCamera(terrainProg.u, focus, rotation, pitch)
    gl.uniform1f(terrainProg.u.u_seedMod5, s.seed % 5)
    gl.uniform1f(terrainProg.u.u_level, s.level)
    gl.uniform2f(terrainProg.u.u_bodyVel, smoothVel.x, smoothVel.y)
    setCommonLighting(terrainProg.u, atmo, air, s, lights, lightCols, lightIdx, body, bodyGlow, knownMode)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)

    // 1B-0. Oclusão Ambiental de Contato (sprites e bases 3D)
    {
      let aoCount = 0
      const pushAo = (ax, ay, rad) => {
        if (!rad || aoCount >= PARTICLE_CAP) return
        const off = aoCount * PARTICLE_STRIDE
        aoData[off] = ax
        aoData[off + 1] = ay + 1.2
        aoData[off + 2] = rad
        aoData[off + 3] = rad * 0.44
        aoData[off + 4] = atmo.shadowTint[0]
        aoData[off + 5] = atmo.shadowTint[1]
        aoData[off + 6] = atmo.shadowTint[2]
        aoData[off + 7] = 0.56 * (0.65 + 0.35 * (1 - atmo.rain * 0.4))
        aoData[off + 8] = 0
        aoData[off + 9] = 0
        aoCount++
      }
      for (let i = 0; i < count; i++) pushAo(drawList[i].x, drawList[i].y, drawList[i].aoRadius)
      for (let i = 0; i < meshAoList.length; i++) pushAo(meshAoList[i].x, meshAoList[i].y, meshAoList[i].aoRadius)
      for (let i = 0; i < faunaAoList.length; i++) pushAo(faunaAoList[i].x, faunaAoList[i].y, faunaAoList[i].aoRadius)
      if (!inside && (motion.height || 0) < 3.5 && !body.held) {
        pushAo(body.x, body.y, motion.sleep > 0.45 ? 3.2 : 2.35)
      }
      if (aoCount > 0) {
        gl.useProgram(particleProg.program)
        gl.bindVertexArray(particleVao)
        gl.bindBuffer(gl.ARRAY_BUFFER, particleBuf)
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, aoData.subarray(0, aoCount * PARTICLE_STRIDE))
        gl.uniform4f(particleProg.u.u_viewRect, x0, y0, w, h)
        if (particleProg.u.u_rainWind) gl.uniform2fv(particleProg.u.u_rainWind, currentRainWind)
        setCamera(particleProg.u, focus, rotation, pitch)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, aoCount)
      }
    }

    // 1B-1. Sombras projetadas direcionais (botânica e fauna)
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
      setCamera(shadowProg.u, focus, rotation, pitch)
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

    // 1B-2. Sombras arquitetônicas, botânicas, fauna 3D e corpo bípede do Orbe com stencil único (zero escurecimento duplo!)
    if ((meshCount > 0 || dynMeshCount > 0 || creatureCount > 0 || folCount > 0) && atmo.shadowAlpha > 0.02) {
      gl.enable(gl.STENCIL_TEST)
      gl.stencilFunc(gl.EQUAL, 0, 0xff)
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR)
      if (meshCount > 0) {
        bindMeshProgram({ shadow: true })
        gl.drawArrays(gl.TRIANGLES, 0, meshCount)
      }
      if (dynMeshCount > 0) {
        bindMeshProgram({ shadow: true })
        gl.bindVertexArray(dynMeshVao)
        gl.drawArrays(gl.TRIANGLES, 0, dynMeshCount)
      }
      if (creatureCount > 0 && (!inside || inside.floor === 0)) {
        bindMeshProgram({ shadow: true, skipExplore: true })
        gl.bindVertexArray(creatureVao)
        gl.drawArrays(gl.TRIANGLES, 0, creatureCount)
      }
      if (folCount > 0) {
        bindFoliageProgram({ shadow: true })
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, folCount)
      }
      gl.disable(gl.STENCIL_TEST)
    }

    // 1C-0. Geometria 3D opaca (arquitetura, interiores, rochas, fauna 3D, corpo bípede + mala 3D, árvores)
    // + folhagem botânica 3D analítica de alta resolução com alpha-cutout e Z-buffer real
    if (meshCount > 0 || dynMeshCount > 0 || creatureCount > 0 || folCount > 0) {
      gl.enable(gl.DEPTH_TEST)
      gl.depthFunc(gl.LEQUAL)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
      if (meshCount > 0) {
        bindMeshProgram()
        gl.drawArrays(gl.TRIANGLES, 0, meshCount)
      }
      if (dynMeshCount > 0) {
        bindMeshProgram()
        gl.bindVertexArray(dynMeshVao)
        gl.drawArrays(gl.TRIANGLES, 0, dynMeshCount)
      }
      if (creatureCount > 0) {
        bindMeshProgram({ skipExplore: true })
        gl.bindVertexArray(creatureVao)
        gl.drawArrays(gl.TRIANGLES, 0, creatureCount)
      }
      if (folCount > 0) {
        bindFoliageProgram()
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, folCount)
      }
    }

    // Ativa teste de profundidade 3D contra paredes/telhados/móveis para sprites remanescentes
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.depthMask(false)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)

    // 1C. Sprites atrás do Orbe
    if (splitIdx > 0) {
      bindSpriteProgram()
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, splitIdx)
    }

    // 1E. Sprites à frente do Orbe
    let frontCount = 0
    if (splitIdx < count) {
      frontCount = count - splitIdx
      gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuf)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, spriteData.subarray(splitIdx * SPRITE_STRIDE, count * SPRITE_STRIDE))
      bindSpriteProgram()
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, frontCount)
    }

    gl.disable(gl.DEPTH_TEST)

    // 1F. Partículas atmosféricas, chafariz, anel de arrasto (se segurado) e chuva 3D vertical!
    let totalParticles = pCount
    if (body.held && totalParticles < MAX_PARTICLES) {
      const off = totalParticles * PARTICLE_STRIDE
      const ringR = 4.2 + Math.sin(animTime * 5.0) * 0.35
      particleData[off] = body.x
      particleData[off + 1] = body.y
      particleData[off + 2] = ringR
      particleData[off + 3] = ringR
      particleData[off + 4] = 0.34
      particleData[off + 5] = 0.86
      particleData[off + 6] = 0.72
      particleData[off + 7] = 0.75
      particleData[off + 8] = 0
      particleData[off + 9] = 3
      totalParticles++
    }
    if (totalParticles > 0) {
      gl.useProgram(particleProg.program)
      gl.bindVertexArray(particleVao)
      gl.bindBuffer(gl.ARRAY_BUFFER, particleBuf)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, particleData.subarray(0, totalParticles * PARTICLE_STRIDE))
      gl.uniform4f(particleProg.u.u_viewRect, x0, y0, w, h)
      if (particleProg.u.u_rainWind) gl.uniform2fv(particleProg.u.u_rainWind, currentRainWind)
      setCamera(particleProg.u, focus, rotation, pitch)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, totalParticles)
    }

    // 1G. Máscara de oclusão com SCISSOR estrito ao redor do corpo 3D + mala do Orbe (50x mais rápido na GPU!)
    gl.bindFramebuffer(gl.FRAMEBUFFER, maskFbo)
    gl.viewport(0, 0, cw, ch)
    gl.disable(gl.BLEND)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    const projB = project3D(body.x, body.y, bodyZ + 3.5, focus, rotation, pitch)
    const sxPx = ((projB.x + w / 2) / w) * cw
    const syTopPx = ((projB.y + h / 2) / h) * ch
    const radPx = Math.ceil(((13 + 2.5 * motion.height) / Math.min(w, h)) * Math.max(cw, ch)) + 10
    const scX = Math.max(0, Math.floor(sxPx - radPx))
    const scY = Math.max(0, Math.floor(ch - syTopPx - radPx))
    const scW = Math.min(cw - scX, Math.ceil(sxPx + radPx) - scX)
    const scH = Math.min(ch - scY, Math.ceil(ch - syTopPx + radPx) - scY)
    if (scW > 0 && scH > 0 && creatureCount > 0) {
      gl.enable(gl.SCISSOR_TEST)
      gl.scissor(scX, scY, scW, scH)
      bindMeshProgram({ mask: 2, skipExplore: true })
      gl.bindVertexArray(creatureVao)
      gl.drawArrays(gl.TRIANGLES, 0, creatureCount)
      if (frontCount > 0 || meshCount > 0 || dynMeshCount > 0 || folCount > 0) {
        gl.enable(gl.BLEND)
        gl.blendFunc(gl.ONE, gl.ONE)
        if (frontCount > 0) {
          bindSpriteProgram()
          gl.uniform1f(spriteProg.u.u_mask, 1)
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, frontCount)
        }
        if (meshCount > 0) {
          bindMeshProgram({ mask: 1 })
          gl.drawArrays(gl.TRIANGLES, 0, meshCount)
        }
        if (dynMeshCount > 0) {
          bindMeshProgram({ mask: 1 })
          gl.bindVertexArray(dynMeshVao)
          gl.drawArrays(gl.TRIANGLES, 0, dynMeshCount)
        }
        if (folCount > 0) {
          bindFoliageProgram({ mask: true })
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, folCount)
        }
      }
      gl.disable(gl.SCISSOR_TEST)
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
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, maskTex)
    gl.uniform1i(postProg.u.u_mask, 1)
    gl.uniform2f(postProg.u.u_texel, 1 / Math.max(1, cw), 1 / Math.max(1, ch))
    gl.uniform3fv(postProg.u.u_sunCol, atmo.sunCol)
    gl.uniform1f(postProg.u.u_golden, atmo.golden)
    gl.uniform1f(postProg.u.u_rain, atmo.rain)
    gl.uniform1f(postProg.u.u_nightAmt, atmo.nightAmt)
    gl.uniform1f(postProg.u.u_lightning, lightningVal)
    gl.uniform1f(postProg.u.u_time, animTime)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

    return {
      atmo,
      speed: Math.hypot(smoothVel.x, smoothVel.y),
      lightning: lightningVal,
      frameMs: performance.now() - tFrameStart,
      meshRebuilt,
      meshVerts: meshCount,
      folCount,
    }
  }

  function pick(wx, wy, map, state, mode, peek = null, pitch = DEFAULT_PITCH, rotation = 0) {
    if (!map || !state) return null
    const origin = { x: wx, y: wy }
    const hitDist3D = (px, py, pz = 0) => {
      const p3 = project3D(px, py, pz, origin, rotation, pitch)
      return Math.hypot(p3.x, p3.y)
    }
    const body = state.body
    const shown = motion?.previous ?? body
    const inside = state.inside || null
    const bodyZ = inside ? inside.floor * FLOOR_H + 0.95 : (body.z || 0)
    if (hitDist3D(shown.x, shown.y, bodyZ + 3.2 + (motion?.height ?? 0) * 1.2) < 7.8) {
      const resting = body.sleepUntil || state.plan?.kind === 'descanso'
      const careKind = state.care?.kind
      const wearingBag = body.bagWorn !== false
      const load = bagLoad(body.items || [], wearingBag)
      const bagTag = wearingBag
        ? `mala ${load.weightKg.toFixed(1).replace('.', ',')}/${BAG_MAX_KG} kg`
        : `sem mala (${(body.items || []).length} nas mãos)`
      const where = state.inFurniture
        ? `dentro de ${label[state.inFurniture.type] ?? state.inFurniture.type}`
        : inside
          ? `em ${inside.name} · ${inside.floor === 0 ? 'térreo' : (inside.floor + 1) + 'º andar'}`
          : ''
      const cond = body.ill
        ? 'indisposto'
        : resting
          ? 'dormindo encolhido'
          : careKind === 'carinho'
            ? 'apreciando carinho'
            : careKind === 'cocegas'
              ? 'rindo de cócegas'
              : careKind === 'brincar'
                ? 'brincando'
                : state.plan?.kind === 'rolar'
                  ? 'caminhando'
                  : (state.joy ?? 0) >= 0.6
                    ? 'muito alegre'
                    : 'atento'
      return {
        title: 'Orbe Vivo',
        detail: [cond, where, bagTag, `alegria ${Math.round((state.joy ?? 0.28) * 100)}%`, `${body.temperature.toFixed(1).replace('.', ',')} °C`]
          .filter(Boolean)
          .join(' · '),
        x: body.x,
        y: body.y,
        r: 10,
      }
    }
    const activeCutaway = inside ? { buildingId: inside.buildingId, floor: inside.floor } : mode !== 'known' ? peek : null
    if (activeCutaway) {
      let roomItems = map.interiors?.[activeCutaway.buildingId]?.floors?.[activeCutaway.floor]?.items
      if (!roomItems) {
        const b = (map.items || []).find((o) => o.id === activeCutaway.buildingId)
        if (b) roomItems = generateFloorPlan(b, activeCutaway.floor, buildingFloors(b), state.seed).items
      }
      roomItems ||= []
      const floorBaseZ = activeCutaway.floor * FLOOR_H
      let bestSurf = null,
        bestSurfDist = Infinity
      let bestIn = null,
        bestInDist = Infinity
      for (const o of roomItems) {
        if (o.onSurface) {
          const itemZ = floorBaseZ + 0.9 + (o.surfaceZ || 0) + 0.55
          const d = hitDist3D(o.x, o.y, itemZ)
          if (d < 2.6 && d < bestSurfDist) {
            bestSurf = o
            bestSurfDist = d
          }
          continue
        }
        const hitR = Math.max(5.5, radius(o) + 2)
        const itemZ = o.type === 'escada_interior' ? floorBaseZ + (o.up ? FLOOR_H * 0.45 : 1.0) : floorBaseZ + 3.2
        let d = hitDist3D(o.x, o.y, itemZ)
        if (o.type === 'mesa' || o.type === 'bancada' || o.type === 'escrivaninha') {
          d = Math.min(d, hitDist3D(o.x, o.y, floorBaseZ + 6.5))
        }
        if (d < hitR && d < bestInDist) {
          bestIn = o
          bestInDist = d
        }
      }
      const pickedIn = bestSurf ?? bestIn
      if (pickedIn) {
        if (pickedIn.type === 'fruto') {
          const f = fruit[pickedIn.species ?? 0]
          const onSurf = pickedIn.surfaceType ? `sobre ${(label[pickedIn.surfaceType] ?? pickedIn.surfaceType).toLowerCase()}` : 'interior'
          return {
            title: f?.name ?? 'Fruto',
            detail: pickedIn.rot ? `estragado · ${onSurf}` : `fresco · ${onSurf}`,
            x: pickedIn.x,
            y: pickedIn.y,
            r: 2.5,
          }
        }
        const title = pickedIn.traits?.form
          ? pickedIn.traits.form[0].toUpperCase() + pickedIn.traits.form.slice(1)
          : label[pickedIn.type] ?? pickedIn.type
        const onSurf = pickedIn.surfaceType ? `Sobre ${(label[pickedIn.surfaceType] ?? pickedIn.surfaceType).toLowerCase()}` : null
        return {
          title,
          detail:
            pickedIn.type === 'escada_interior'
              ? pickedIn.up && pickedIn.down
                ? 'Escada entre andares com patamar e guarda-corpo'
                : pickedIn.up
                  ? 'Escada de madeira subindo para o andar superior'
                  : 'Abertura da escada com guarda-corpo de madeira'
              : pickedIn.type === 'porta_saida'
                ? 'Porta de saída para a rua'
                : onSurf
                  ? pickedIn.traits?.material
                    ? `${onSurf} · ${pickedIn.traits.material}`
                    : onSurf
                  : pickedIn.traits?.material
                    ? `Interior · ${pickedIn.traits.material}`
                    : 'Mobília / item interno',
          x: pickedIn.x,
          y: pickedIn.y,
          r: radius(pickedIn),
        }
      }
    }
    const items = mode === 'known' ? Object.values(map.seen || {}) : map.items || []
    let best = null,
      bestDist = Infinity
    for (const o of items) {
      const isBldg = enterableBuilding(o.type)
      const hitR =
        o.type === 'arvore'
          ? 14
          : isBldg
            ? Math.max(18, radius(o) + 6)
            : Math.max(6, radius(o) + 2)
      const hitZ =
        o.type === 'arvore'
          ? 14
          : o.type === 'predio'
            ? 24
            : isBldg
              ? 13
              : 3
      const d = isBldg ? Math.min(hitDist3D(o.x, o.y, hitZ), hitDist3D(o.x, o.y, 4)) : hitDist3D(o.x, o.y, hitZ)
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
      if (best.type === 'arbusto' || best.type === 'erva') {
        const sp = shrubSpeciesInfo(best)
        return {
          title: sp.name,
          detail: best.type === 'arbusto' ? 'Arbusto ornamental com flores' : 'Erva silvestre aromática com flores',
          x: best.x,
          y: best.y,
          r: radius(best),
        }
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
      if (best.type === 'mala') {
        const itemsIn = best.items || []
        const load = bagLoad(itemsIn, true)
        return {
          title: 'Mala do Orbe',
          detail: `${load.weightKg.toFixed(1).replace('.', ',')}/${BAG_MAX_KG} kg · ${itemsIn.length} ${itemsIn.length === 1 ? 'item' : 'itens'} guardados`,
          x: best.x,
          y: best.y,
          r: 5,
        }
      }
      const details = {
        casa: 'Residência de bairro',
        predio: 'Edifício urbano multi-andar',
        loja: 'Comércio de esquina',
        farmacia: 'Farmácia de bairro',
        cabana: 'Cabana 3D construída',
        comodo: 'Cômodo fechado com porta',
        fonte: 'Chafariz da praça',
        banco: 'Banco de madeira e ferro',
        poste: 'Poste de iluminação pública',
        parede: 'Parede construída pelo Orbe',
        teto: 'Cobertura de teto 3D',
        escada_obra: 'Escada de madeira construída',
        refeicao: 'Refeição preparada pelo Orbe',
      }
      const spec = buildingSpec(best)
      const prof = buildingProfile(best, state.seed)
      const isBldg = enterableBuilding(best.type)
      const floors = map.interiors?.[best.id]?.totalFloors ?? buildingFloors(best)
      const usageTag =
        prof.usage === 'escritorio'
          ? 'Edifício de escritórios'
          : prof.usage === 'misto'
            ? 'Prédio misto (comércio + residencial)'
            : details[best.type] ?? 'Edificação urbana'
      const featTag = prof.heating === 'lareira' ? ' · com lareira e chaminé' : prof.heating === 'fogao' ? ' · com fogão a lenha' : prof.hasSolarium ? ' · com solário' : ''
      return {
        id: best.id,
        enterable: isBldg,
        floors,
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
            ? 'Casa artesanal · interior 3D acessível'
            : isBldg
              ? `${usageTag} · ${floors === 1 ? 'térreo' : floors + ' andares'}${featTag}`
              : details[best.type] ?? best.traits?.material ?? 'Objeto 3D do mundo',
        x: best.x,
        y: best.y,
        r: radius(best),
      }
    }
    if (mode !== 'known') {
      for (const a of state.fauna || []) {
        const st = faunaSmooth.get(a.id) ?? a
        if (hitDist3D(st.x, st.y, (st.alt || 0) / 0.88 + 0.7) < 4.5) {
          const sp = faunaSpeciesInfo(a)
          const moving = Math.hypot(a.vx || 0, a.vy || 0) > 0.3
          const act =
            a.family === 'ave'
              ? moving
                ? 'voando'
                : 'pousada'
              : a.family === 'inseto'
                ? moving
                  ? 'voando'
                  : 'pousada'
                : a.family === 'anfibio'
                  ? moving
                    ? 'saltando'
                    : 'à beira da água'
                  : a.family === 'reptil'
                    ? moving
                      ? 'rastejando'
                      : 'tomando sol'
                    : moving
                      ? 'correndo'
                      : 'farejando'
          return { title: sp.name, detail: `Fauna 3D · ${act}`, x: st.x, y: st.y, r: 5 }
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
