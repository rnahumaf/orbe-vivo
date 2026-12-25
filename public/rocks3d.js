import { clamp } from './land.js'

// Motor geológico generativo/estocástico 3D para rochas do Orbe Vivo.
// Gera formações rochosas tridimensionais distintas por composição mineral (public/nature.js):
//   0: basalto  — colunas vulcânicas prismáticas angulares com fratura plana e lascas basais
//   1: arenito  — afloramento sedimentar estratificado em camadas horizontais erodidas
//   2: quartzo  — matriz rochosa cravejada de cristais hexagonais terminados em pirâmide
//   3: granito  — matacões monolíticos geodésicos facetados com clivagem e seixos satélites
//
// Pares exatos com os 4 shaders minerais (MAT 12..15) em public/shaders.js.

export const MAT_BASALT = 12
export const MAT_SANDSTONE = 13
export const MAT_QUARTZ = 14
export const MAT_GRANITE = 15

const rgb = (r, g, b, a = 1) => [
  Math.pow(r / 255, 2.2),
  Math.pow(g / 255, 2.2),
  Math.pow(b / 255, 2.2),
  a,
]

function makeRng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
}

function triNormal(p0, p1, p2) {
  return norm3(
    cross3(
      [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]],
      [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]],
    ),
  )
}

// Icosaedro subdividido (nível 1 = 80 faces triangulares) para esculturas geodésicas orgânicas!
const PHI = (1 + Math.sqrt(5)) * 0.5
const ICO_VERTS = [
  [-1, PHI, 0],
  [1, PHI, 0],
  [-1, -PHI, 0],
  [1, -PHI, 0],
  [0, -1, PHI],
  [0, 1, PHI],
  [0, -1, -PHI],
  [0, 1, -PHI],
  [PHI, 0, -1],
  [PHI, 0, 1],
  [-PHI, 0, -1],
  [-PHI, 0, 1],
].map(norm3)

const ICO_FACES = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
]

// Subdivide uma vez para gerar esfera geodésica unitária de 80 triângulos (pré-calculada 1x no módulo!)
const SUB_VERTS = ICO_VERTS.map((v) => [...v])
const SUB_FACES = (() => {
  const midCache = new Map()
  const mid = (a, b) => {
    const key = a < b ? a + ':' + b : b + ':' + a
    if (midCache.has(key)) return midCache.get(key)
    const va = SUB_VERTS[a],
      vb = SUB_VERTS[b]
    const idx = SUB_VERTS.length
    SUB_VERTS.push(norm3([va[0] + vb[0], va[1] + vb[1], va[2] + vb[2]]))
    midCache.set(key, idx)
    return idx
  }
  const faces = []
  for (const [a, b, c] of ICO_FACES) {
    const ab = mid(a, b),
      bc = mid(b, c),
      ca = mid(c, a)
    faces.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca])
  }
  return faces
})()

// Emite um matacão/bloco geodésico esculpido por planos de clivagem + ruído angular (zero esfera lisa!)
function emitSculptedBoulder(batch, cx, cy, zBase, rx, ry, rz, rng, col, mat, opts = {}) {
  const { planes = 5, stratify = 0, flatSharp = 0.75, baseSink = 0.22 } = opts
  // Planos de fratura/clivagem aleatórios achatando facetas geológicas naturais
  const cuts = []
  for (let i = 0; i < planes; i++) {
    const th = rng() * Math.PI * 2
    const ph = 0.18 + rng() * 1.15
    const dir = [Math.cos(th) * Math.sin(ph), Math.sin(th) * Math.sin(ph), Math.cos(ph)]
    cuts.push({ dir, dist: 0.62 + rng() * 0.34, strength: 0.55 + rng() * 0.4 })
  }
  // Eixos de ondas harmônicas determinísticas para relevo assimétrico orgânico
  const ph1 = rng() * 6.28,
    ph2 = rng() * 6.28,
    ph3 = rng() * 6.28
  const yaw = rng() * 6.28
  const cyaw = Math.cos(yaw),
    syaw = Math.sin(yaw)

  const worldVerts = SUB_VERTS.map((v) => {
    let x = v[0],
      y = v[1],
      z = v[2]
    // Ondulação angular de baixa e média frequência
    let r =
      1.0 +
      0.16 * Math.sin(x * 3.1 + y * 2.4 + ph1) * Math.cos(z * 2.8 + ph2) +
      0.10 * Math.cos(y * 4.5 - z * 3.6 + ph3) +
      0.06 * Math.sin((x - y) * 6.0 + ph1)
    // Aplica planos de clivagem (achata o vértice contra planos geológicos de fratura)
    for (const c of cuts) {
      const proj = x * c.dir[0] + y * c.dir[1] + z * c.dir[2]
      if (proj > c.dist) {
        const excess = proj - c.dist
        r -= excess * c.strength * 0.72
      }
    }
    // Estratos horizontais escalonados para arenito!
    if (stratify > 0) {
      const layer = Math.sin(z * 11.0 + ph1) * 0.5 + 0.5
      const step = Math.floor(z * 4.2 + 4.0) * 0.14
      r *= 0.88 + stratify * (0.14 * layer + 0.08 * Math.sin(step * 7.0 + ph2))
    }
    r = clamp(r, 0.42, 1.28)
    let px = x * r * rx
    let py = y * r * ry
    // Base assentada firmemente no solo (nunca flutuando como bola!)
    let pz = (z * r + (1 - baseSink)) * rz * 0.62
    if (z < -0.15) {
      const flatten = clamp((-z - 0.15) / 0.85, 0, 1)
      pz = Math.max(0, pz * (1 - flatten * 0.82))
      px *= 1 + flatten * 0.18
      py *= 1 + flatten * 0.18
    }
    const wx = cx + px * cyaw - py * syaw
    const wy = cy + px * syaw + py * cyaw
    return [wx, wy, zBase + Math.max(0, pz)]
  })

  // Normais facetadas + semi-suaves conforme flatSharp (rocha real tem arestas nítidas!)
  const smoothN = worldVerts.map(() => [0, 0, 0])
  const faceN = SUB_FACES.map(([a, b, c]) => {
    const n = triNormal(worldVerts[a], worldVerts[b], worldVerts[c])
    for (const idx of [a, b, c]) {
      smoothN[idx][0] += n[0]
      smoothN[idx][1] += n[1]
      smoothN[idx][2] += n[2]
    }
    return n
  })
  for (let i = 0; i < smoothN.length; i++) smoothN[i] = norm3(smoothN[i])

  const zTopRef = zBase + Math.max(1, rz * 1.15)
  for (let f = 0; f < SUB_FACES.length; f++) {
    const [ia, ib, ic] = SUB_FACES[f]
    const pa = worldVerts[ia],
      pb = worldVerts[ib],
      pc = worldVerts[ic]
    // Pula faces totalmente planas debaixo do chão (z == zBase)
    if (pa[2] <= zBase + 0.02 && pb[2] <= zBase + 0.02 && pc[2] <= zBase + 0.02) continue
    const fn = faceN[f]
    const verts = [
      [pa, ia],
      [pb, ib],
      [pc, ic],
    ]
    const [cr, cg, cb, ca = 1] = col
    for (const [p, idx] of verts) {
      const sn = smoothN[idx]
      const n = norm3([
        sn[0] + (fn[0] - sn[0]) * flatSharp,
        sn[1] + (fn[1] - sn[1]) * flatSharp,
        sn[2] + (fn[2] - sn[2]) * flatSharp,
      ])
      const hFrac = clamp((p[2] - zBase) / Math.max(0.5, zTopRef - zBase), 0, 1)
      const ao = clamp(0.42 + hFrac * 0.44 + Math.max(0, n[2]) * 0.14, 0.34, 0.98)
      const u = (p[0] - cx) * 0.55 + (p[1] - cy) * 0.35
      const v = (p[2] - zBase) * 0.95
      batch.vert(p[0], p[1], p[2], n[0], n[1], n[2], u, v, cr, cg, cb, ca, mat, ao)
    }
  }
}

// Emite uma coluna poligonal angulosa (basalto colunar) com topo clivado inclinado!
function emitBasaltColumn(batch, cx, cy, zBase, rad, height, sides, tiltX, tiltY, yaw, col, mat, rng) {
  const ringBot = []
  const ringTop = []
  const slantX = (rng() - 0.5) * rad * 0.55
  const slantY = (rng() - 0.5) * rad * 0.55
  for (let i = 0; i < sides; i++) {
    const ang = yaw + (i / sides) * Math.PI * 2 + (rng() - 0.5) * 0.18
    const rJitter = rad * (0.86 + rng() * 0.28)
    const lx = Math.cos(ang) * rJitter
    const ly = Math.sin(ang) * rJitter
    ringBot.push([cx + lx * 1.12, cy + ly * 1.12, zBase])
    const topZ = zBase + height + (lx * slantX + ly * slantY) * 0.35
    ringTop.push([cx + lx * 0.92 + tiltX, cy + ly * 0.92 + tiltY, Math.max(zBase + 1.0, topZ)])
  }
  // Faces laterais prismáticas (normais planas nítidas!)
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides
    const p0 = ringBot[i],
      p1 = ringBot[j],
      p2 = ringTop[j],
      p3 = ringTop[i]
    const n = triNormal(p0, p1, p2)
    const w = Math.hypot(p1[0] - p0[0], p1[1] - p0[1])
    batch.quad(p0, p1, p2, p3, n, w, height, col, mat, 0.46, 0.92)
  }
  // Topo clivado em leque triangular
  const tc = [
    ringTop.reduce((s, p) => s + p[0], 0) / sides,
    ringTop.reduce((s, p) => s + p[1], 0) / sides,
    ringTop.reduce((s, p) => s + p[2], 0) / sides + rad * 0.14,
  ]
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides
    const n = triNormal(ringTop[i], ringTop[j], tc)
    batch.tri(ringTop[i], ringTop[j], tc, n, [0, 0], [rad, 0], [rad * 0.5, rad * 0.8], col, mat, 0.95)
  }
}

// Emite um prisma de cristal hexagonal terminado em ponta piramidal (quartzo natural!)
export function emitCrystalPrism(batch, base, axis, rad, len, tipLen, col, mat = MAT_QUARTZ) {
  const dir = norm3(axis)
  const up = Math.abs(dir[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]
  const u = norm3(cross3(dir, up))
  const v = norm3(cross3(dir, u))
  const sides = 6
  const bot = []
  const mid = []
  const tip = [
    base[0] + dir[0] * (len + tipLen),
    base[1] + dir[1] * (len + tipLen),
    base[2] + dir[2] * (len + tipLen),
  ]
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2
    const ca = Math.cos(a),
      sa = Math.sin(a)
    const r0 = rad * (1.06 + (i % 2) * 0.08)
    const r1 = rad * (0.86 + (i % 2) * 0.06)
    bot.push([
      base[0] + (u[0] * ca + v[0] * sa) * r0,
      base[1] + (u[1] * ca + v[1] * sa) * r0,
      base[2] + (u[2] * ca + v[2] * sa) * r0,
    ])
    mid.push([
      base[0] + dir[0] * len + (u[0] * ca + v[0] * sa) * r1,
      base[1] + dir[1] * len + (u[1] * ca + v[1] * sa) * r1,
      base[2] + dir[2] * len + (u[2] * ca + v[2] * sa) * r1,
    ])
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides
    const nSide = triNormal(bot[i], bot[j], mid[j])
    batch.quad(bot[i], bot[j], mid[j], mid[i], nSide, rad, len, col, mat, 0.62, 0.95)
    const nTip = triNormal(mid[i], mid[j], tip)
    batch.tri(mid[i], mid[j], tip, nTip, [0, 0], [rad, 0], [rad * 0.5, tipLen], col, mat, 0.98)
  }
}

// Emite uma formação rochosa 3D completa de acordo com a composição mineral (0..3) e tamanho
export function emitRock3D(batch, o, worldSeed = 0) {
  const comp = o.composition ?? 0
  const size = clamp(o.size ?? 6, 3.5, 9.5)
  const scale = size / 6.0
  const rng = makeRng(((o.id || 1) * 2654435761) ^ ((worldSeed | 0) * 1597334677) ^ (comp * 97 + 19))
  const cx = o.x,
    cy = o.y
  const z0 = 0

  if (comp === 0) {
    // 0: BASALTO VULCÂNICO — aglomerado de colunas prismáticas angulares e lascas escuras!
    const colMain = rgb(62, 66, 72)
    const colDark = rgb(46, 50, 56)
    const cols = 4 + Math.floor(rng() * 3)
    // Coluna central dominante
    emitBasaltColumn(
      batch,
      cx,
      cy,
      z0,
      3.1 * scale,
      (6.4 + rng() * 3.0) * scale,
      6,
      (rng() - 0.5) * 1.1 * scale,
      (rng() - 0.5) * 1.1 * scale,
      rng() * 6.28,
      colMain,
      MAT_BASALT,
      rng,
    )
    // Colunas adjacentes escalonadas formando degrau vulcânico natural
    for (let i = 1; i < cols; i++) {
      const ang = ((i - 1) / (cols - 1)) * Math.PI * 2 + (rng() - 0.5) * 0.65
      const d = (2.4 + rng() * 2.1) * scale
      const r = (1.6 + rng() * 1.45) * scale
      const h = (2.6 + rng() * 4.4) * scale
      emitBasaltColumn(
        batch,
        cx + Math.cos(ang) * d,
        cy + Math.sin(ang) * d * 0.88,
        z0,
        r,
        h,
        5 + (i % 2),
        Math.cos(ang) * 0.6 * scale,
        Math.sin(ang) * 0.6 * scale,
        rng() * 6.28,
        i % 2 ? colDark : colMain,
        MAT_BASALT,
        rng,
      )
    }
    return
  }

  if (comp === 1) {
    // 1: ARENITO ESTRATIFICADO — lajes sedimentares sobrepostas com erosão em degraus!
    const colBase = rgb(174, 134, 88)
    const colMid = rgb(192, 146, 94)
    const colTop = rgb(162, 114, 72)
    emitSculptedBoulder(batch, cx, cy, z0, 5.8 * scale, 4.7 * scale, 4.2 * scale, rng, colBase, MAT_SANDSTONE, {
      planes: 6,
      stratify: 1.0,
      flatSharp: 0.82,
      baseSink: 0.34,
    })
    emitSculptedBoulder(
      batch,
      cx + (rng() - 0.5) * 1.8 * scale,
      cy + (rng() - 0.5) * 1.4 * scale,
      z0 + 2.2 * scale,
      4.4 * scale,
      3.6 * scale,
      3.6 * scale,
      rng,
      colMid,
      MAT_SANDSTONE,
      { planes: 5, stratify: 1.0, flatSharp: 0.85, baseSink: 0.38 },
    )
    // Seixo satélite deslocado
    const sa = rng() * 6.28
    emitSculptedBoulder(
      batch,
      cx + Math.cos(sa) * 4.6 * scale,
      cy + Math.sin(sa) * 3.8 * scale,
      z0,
      2.4 * scale,
      1.9 * scale,
      2.1 * scale,
      rng,
      colTop,
      MAT_SANDSTONE,
      { planes: 4, stratify: 0.8, flatSharp: 0.78, baseSink: 0.3 },
    )
    return
  }

  if (comp === 2) {
    // 2: QUARTZO CRISTALINO — matriz mineral cinza-bege cravejada de prismas hexagonais brilhantes!
    const hostCol = rgb(146, 140, 134)
    const qzBright = rgb(228, 238, 246)
    const qzTint = rgb(206, 224, 240)
    emitSculptedBoulder(batch, cx, cy, z0, 4.8 * scale, 4.2 * scale, 3.6 * scale, rng, hostCol, MAT_GRANITE, {
      planes: 5,
      flatSharp: 0.82,
      baseSink: 0.3,
    })
    const points = 5 + Math.floor(rng() * 3)
    for (let i = 0; i < points; i++) {
      const main = i === 0
      const ang = (i / points) * Math.PI * 2 + (rng() - 0.5) * 0.45
      const tilt = main ? 0.14 + rng() * 0.16 : 0.35 + rng() * 0.52
      const offR = main ? 0.4 * scale : (1.2 + rng() * 1.8) * scale
      const base = [cx + Math.cos(ang) * offR, cy + Math.sin(ang) * offR * 0.9, z0 + (main ? 1.8 : 1.0 + rng() * 1.3) * scale]
      const axis = [Math.cos(ang) * Math.sin(tilt), Math.sin(ang) * Math.sin(tilt), Math.cos(tilt)]
      const rad = (main ? 1.55 : 0.78 + rng() * 0.58) * scale
      const len = (main ? 5.6 : 2.8 + rng() * 2.8) * scale
      const tipLen = rad * (1.25 + rng() * 0.4)
      emitCrystalPrism(batch, base, axis, rad, len, tipLen, i % 2 ? qzTint : qzBright, MAT_QUARTZ)
    }
    return
  }

  // 3: GRANITO SALPICADO — grande matacão monolítico facetado + 2 seixos satélites naturais!
  const colMain = rgb(148, 146, 140)
  const colAlt = rgb(132, 130, 126)
  emitSculptedBoulder(batch, cx, cy, z0, 5.6 * scale, 4.7 * scale, 6.2 * scale, rng, colMain, MAT_GRANITE, {
    planes: 6,
    flatSharp: 0.72,
    baseSink: 0.25,
  })
  const nSat = 2 + (rng() > 0.5 ? 1 : 0)
  for (let i = 0; i < nSat; i++) {
    const ang = rng() * 6.28
    const distR = (3.4 + rng() * 2.2) * scale
    emitSculptedBoulder(
      batch,
      cx + Math.cos(ang) * distR,
      cy + Math.sin(ang) * distR * 0.88,
      z0,
      (2.1 + rng() * 1.5) * scale,
      (1.8 + rng() * 1.3) * scale,
      (2.4 + rng() * 2.0) * scale,
      rng,
      colAlt,
      MAT_GRANITE,
      { planes: 5, flatSharp: 0.78, baseSink: 0.28 },
    )
  }
}
