import { clamp, noise } from './land.js'
import { BUILDING_ARCH, HOUSE_ARCH, SHOP_ARCH } from './city.js'

// Atlas PBR procedural de alta resolução (Albedo+Alpha e Normal+AO+Material).
// Zero brilho plástico em vegetação e frutos; arquitetura urbana brasileira
// variada em dimensões e tipologias (12 casas, 8 edifícios, comércios com portas
// em escala humana compatíveis com a passagem do Orbe) e botânica brasileira fiel.

const ATLAS_W = 2048
const ATLAS_H = 2560
const PAD = 4

function rng(a, b, seed) {
  return noise(Math.round(a) | 0, Math.round(b) | 0, seed | 0)
}

function fbm2(x, y, seed, octaves = 3) {
  let sum = 0,
    amp = 0.5,
    freq = 1,
    norm = 0
  for (let o = 0; o < octaves; o++) {
    const fx = x * freq,
      fy = y * freq
    const ix = Math.floor(fx),
      iy = Math.floor(fy)
    const tx = fx - ix,
      ty = fy - iy
    const ux = tx * tx * (3 - 2 * tx),
      uy = ty * ty * (3 - 2 * ty)
    const s = seed + o * 97
    const a = noise(ix, iy, s),
      b = noise(ix + 1, iy, s)
    const c = noise(ix, iy + 1, s),
      d = noise(ix + 1, iy + 1, s)
    sum += ((a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy) * amp
    norm += amp
    amp *= 0.5
    freq *= 2.07
  }
  return sum / norm
}

function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360
  s = clamp(s, 0, 1)
  l = clamp(l, 0, 1)
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  let r = 0,
    g = 0,
    b = 0
  if (h < 60) [r, g, b] = [c, x, 0]
  else if (h < 120) [r, g, b] = [x, c, 0]
  else if (h < 180) [r, g, b] = [0, c, x]
  else if (h < 240) [r, g, b] = [0, x, c]
  else if (h < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)]
}

class PBRCanvas {
  constructor(w, h) {
    this.w = w
    this.h = h
    const n = w * h
    this.albedo = new Uint8ClampedArray(n * 4)
    this.normal = new Uint8ClampedArray(n * 4)
    this.depth = new Float32Array(n).fill(-1e9)
    for (let i = 0; i < n; i++) {
      const k = i * 4
      this.normal[k] = 128
      this.normal[k + 1] = 128
      this.normal[k + 2] = 255
      this.normal[k + 3] = 18
    }
  }

  plot(x, y, z, r, g, b, a, nx, ny, ao, mat) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || a <= 0.004) return
    const idx = y * this.w + x
    const curZ = this.depth[idx]
    if (z < curZ - 0.15) return
    const k = idx * 4
    const oldA = this.albedo[k + 3] / 255
    const alpha = clamp(a, 0, 1)
    if (alpha >= 0.985 || oldA < 0.01) {
      this.albedo[k] = clamp(Math.round(r), 0, 255)
      this.albedo[k + 1] = clamp(Math.round(g), 0, 255)
      this.albedo[k + 2] = clamp(Math.round(b), 0, 255)
      this.albedo[k + 3] = Math.round(alpha * 255)
      this.normal[k] = clamp(Math.round((nx * 0.5 + 0.5) * 255), 0, 255)
      this.normal[k + 1] = clamp(Math.round((ny * 0.5 + 0.5) * 255), 0, 255)
      this.normal[k + 2] = clamp(Math.round(clamp(ao, 0, 1) * 255), 0, 255)
      this.normal[k + 3] = clamp(Math.round(mat), 0, 255)
      if (alpha > 0.35) this.depth[idx] = Math.max(curZ, z)
    } else {
      const inv = 1 - alpha
      const outA = alpha + oldA * inv
      const wNew = alpha / outA
      const wOld = 1 - wNew
      this.albedo[k] = Math.round(r * wNew + this.albedo[k] * wOld)
      this.albedo[k + 1] = Math.round(g * wNew + this.albedo[k + 1] * wOld)
      this.albedo[k + 2] = Math.round(b * wNew + this.albedo[k + 2] * wOld)
      this.albedo[k + 3] = Math.round(outA * 255)
      const onx = (this.normal[k] / 255) * 2 - 1
      const ony = (this.normal[k + 1] / 255) * 2 - 1
      const oao = this.normal[k + 2] / 255
      this.normal[k] = clamp(Math.round(((nx * wNew + onx * wOld) * 0.5 + 0.5) * 255), 0, 255)
      this.normal[k + 1] = clamp(Math.round(((ny * wNew + ony * wOld) * 0.5 + 0.5) * 255), 0, 255)
      this.normal[k + 2] = clamp(Math.round(clamp(ao * wNew + oao * wOld, 0, 1) * 255), 0, 255)
      this.normal[k + 3] = Math.round(mat * wNew + this.normal[k + 3] * wOld)
      if (outA > 0.45) this.depth[idx] = Math.max(curZ, z)
    }
  }

  // Folha botânica fosca/natural com micro-textura orgânica (zero aspecto plástico)
  leaf(cx, cy, rx, ry, angle, z, rgb, domeNx, domeNy, ao, mat = 68, pointed = 0.5) {
    const cos = Math.cos(angle),
      sin = Math.sin(angle)
    const bound = Math.ceil(Math.max(rx, ry) + 1.5)
    const x0 = Math.max(0, Math.floor(cx - bound))
    const x1 = Math.min(this.w - 1, Math.ceil(cx + bound))
    const y0 = Math.max(0, Math.floor(cy - bound))
    const y1 = Math.min(this.h - 1, Math.ceil(cy + bound))
    for (let py = y0; py <= y1; py++) {
      const dy = py - cy
      for (let px = x0; px <= x1; px++) {
        const dx = px - cx
        const lx = (dx * cos + dy * sin) / rx
        const ly = (-dx * sin + dy * cos) / ry
        const taper = 1 - pointed * Math.min(0.88, lx * lx)
        const d2 = lx * lx + (ly / Math.max(0.22, taper)) ** 2
        if (d2 > 1.12) continue
        const edge = clamp((1.03 - d2) * 4.2, 0, 1)
        const vein = Math.exp(-Math.abs(ly) * 7.5) * 0.1
        const speck = (noise(px, py, 31) - 0.5) * 0.12
        const shade = 0.96 + vein - d2 * 0.14 + speck
        const lnx = lx * 0.42
        const lny = ly * 0.45 + (ly > 0 ? 0.1 : -0.1)
        const rnx = lnx * cos - lny * sin
        const rny = lnx * sin + lny * cos
        const nx = clamp(domeNx * 0.62 + rnx * 0.52, -0.92, 0.92)
        const ny = clamp(domeNy * 0.62 + rny * 0.52, -0.92, 0.92)
        const lz = z + Math.sqrt(Math.max(0, 1 - Math.min(1, d2))) * 1.1
        this.plot(
          px,
          py,
          lz,
          rgb[0] * shade,
          rgb[1] * shade,
          rgb[2] * shade,
          edge,
          nx,
          ny,
          ao * (0.86 + 0.14 * (1 - d2)),
          mat,
        )
      }
    }
  }

  sphere(cx, cy, rx, ry, z, rgb, ao = 0.9, mat = 28, bumpSeed = 0, bumpAmp = 0, depthScale = 0.25) {
    const x0 = Math.max(0, Math.floor(cx - rx - 1.5))
    const x1 = Math.min(this.w - 1, Math.ceil(cx + rx + 1.5))
    const y0 = Math.max(0, Math.floor(cy - ry - 1.5))
    const y1 = Math.min(this.h - 1, Math.ceil(cy + ry + 1.5))
    for (let py = y0; py <= y1; py++) {
      const ny0 = (py - cy) / ry
      for (let px = x0; px <= x1; px++) {
        const nx0 = (px - cx) / rx
        const d2 = nx0 * nx0 + ny0 * ny0
        if (d2 > 1.06) continue
        const edge = clamp((1.02 - d2) * 5.0, 0, 1)
        const nz = Math.sqrt(Math.max(0.02, 1 - Math.min(0.99, d2)))
        let bx = 0,
          by = 0,
          tint = 1
        if (bumpAmp > 0) {
          const n0 = fbm2(px * 0.42, py * 0.42, bumpSeed, 2)
          const nx1 = fbm2((px + 1) * 0.42, py * 0.42, bumpSeed, 2)
          const ny1 = fbm2(px * 0.42, (py + 1) * 0.42, bumpSeed, 2)
          bx = (n0 - nx1) * bumpAmp
          by = (n0 - ny1) * bumpAmp
          tint = 0.88 + n0 * 0.24
        }
        const nx = clamp(nx0 * 0.86 + bx, -0.95, 0.95)
        const ny = clamp(ny0 * 0.86 + by, -0.95, 0.95)
        this.plot(
          px,
          py,
          z + nz * Math.min(rx, ry) * depthScale,
          rgb[0] * tint,
          rgb[1] * tint,
          rgb[2] * tint,
          edge,
          nx,
          ny,
          ao * (0.65 + 0.35 * nz),
          mat,
        )
      }
    }
  }

  branch(x0, y0, r0, x1, y1, r1, z0, z1, barkRgb, darkRgb, seed, aoBase = 0.65, mat = 16) {
    const dx = x1 - x0,
      dy = y1 - y0
    const len = Math.hypot(dx, dy)
    if (len < 0.01) return
    const tx = dx / len,
      ty = dy / len
    const pxN = -ty,
      pyN = tx
    const maxR = Math.max(r0, r1) + 2
    const minX = Math.max(0, Math.floor(Math.min(x0, x1) - maxR))
    const maxX = Math.min(this.w - 1, Math.ceil(Math.max(x0, x1) + maxR))
    const minY = Math.max(0, Math.floor(Math.min(y0, y1) - maxR))
    const maxY = Math.min(this.h - 1, Math.ceil(Math.max(y0, y1) + maxR))
    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const vx = px - x0,
          vy = py - y0
        const along = (vx * tx + vy * ty) / len
        if (along < -0.04 || along > 1.04) continue
        const t = clamp(along, 0, 1)
        const rad = r0 + (r1 - r0) * t
        const across = vx * pxN + vy * pyN
        const u = across / Math.max(0.45, rad)
        const endCap = along < 0 ? (-along * len) / rad : along > 1 ? ((along - 1) * len) / rad : 0
        const d2 = u * u + endCap * endCap
        if (d2 > 1.08) continue
        const alpha = clamp((1.04 - d2) * 4.5, 0, 1)
        const ridge = fbm2(u * 4.5 + seed * 0.1, t * len * 0.25, seed, 3)
        const ridge2 = fbm2(u * 4.5 + 0.35 + seed * 0.1, t * len * 0.25, seed, 3)
        const furrow = (ridge - ridge2) * 1.4
        const mix = clamp(ridge * 1.2 - 0.12, 0, 1)
        const r = darkRgb[0] + (barkRgb[0] - darkRgb[0]) * mix
        const g = darkRgb[1] + (barkRgb[1] - darkRgb[1]) * mix
        const b = darkRgb[2] + (barkRgb[2] - darkRgb[2]) * mix
        const cyl = Math.sqrt(Math.max(0.05, 1 - Math.min(0.98, u * u)))
        const nx = clamp(pxN * (u * 0.82 + furrow * 0.35), -0.94, 0.94)
        const ny = clamp(pyN * (u * 0.82 + furrow * 0.35) - 0.15, -0.94, 0.94)
        const z = z0 + (z1 - z0) * t + cyl * rad * 0.35
        const ao = aoBase * (0.55 + 0.45 * cyl) * (0.82 + 0.18 * t)
        this.plot(px, py, z, r, g, b, alpha, nx, ny, ao, mat)
      }
    }
  }

  box(x, y, w, h, z, rgb, nx, ny, ao, mat = 20, grain = 0, seed = 1) {
    const x0 = Math.max(0, Math.floor(x))
    const x1 = Math.min(this.w - 1, Math.ceil(x + w - 1))
    const y0 = Math.max(0, Math.floor(y))
    const y1 = Math.min(this.h - 1, Math.ceil(y + h - 1))
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        let m = 1,
          bnx = 0,
          bny = 0
        if (grain > 0) {
          const n = fbm2(px * 0.28, py * 0.48, seed, 2)
          m = 1 + (n - 0.5) * grain
          bnx = (n - 0.5) * grain * 0.32
          bny = (fbm2(px * 0.28, (py + 1) * 0.48, seed, 2) - n) * grain * 0.45
        }
        this.plot(
          px,
          py,
          z,
          rgb[0] * m,
          rgb[1] * m,
          rgb[2] * m,
          1,
          clamp(nx + bnx, -0.95, 0.95),
          clamp(ny + bny, -0.95, 0.95),
          ao,
          mat,
        )
      }
    }
  }
}

// =========================================================================
// BOTÂNICA BRASILEIRA AUTÊNTICA (ZERO BRILHO PLÁSTICO, SILHUETAS NATURAIS)
// =========================================================================
function makeTree(speciesIdx, stage, variant) {
  const scale = [0.60, 0.80, 1.0][stage] ?? 1.0
  const W = stage === 0 ? 116 : stage === 1 ? 156 : 196
  const H = stage === 0 ? 124 : stage === 1 ? 166 : 208
  const pxPerWorld = 3.7
  const buf = new PBRCanvas(W, H)
  const cx = W * 0.5
  const baseY = H - 14
  const seed = speciesIdx * 1013 + stage * 317 + variant * 73 + 29

  // Configurações botânicas autênticas por espécie brasileira
  const speciesDef = [
    // 0: PITANGUEIRA (Eugenia uniflora) — multicaules finos cinza-acastanhados, copa aberta plumosa,
    // folhinhas pequenas verde-oliva com brotações novas cobre-avermelhadas nas pontas e pitanguinhas rubi!
    {
      style: 'pitangueira',
      bark: [122, 108, 92],
      barkDark: [64, 54, 44],
      hue: 102,
      sat: 0.34,
      light: 0.24,
      flushHue: 18, // cobre-bronze característico dos brotos de pitangueira!
      flushSat: 0.46,
      flushLight: 0.31,
      flushProb: 0.22,
      leafLen: 2.75,
      leafWid: 1.35,
      fruitRgb: [164, 24, 22],
      fruitR: 2.1,
    },
    // 1: AMOREIRA — tronco tortuoso, copa larga rústica com folhas largas verde-escuro fosco e amoras negras
    {
      style: 'amoreira',
      bark: [94, 76, 58],
      barkDark: [44, 34, 24],
      hue: 112,
      sat: 0.33,
      light: 0.24,
      flushHue: 92,
      flushSat: 0.36,
      flushLight: 0.28,
      flushProb: 0.12,
      leafLen: 4.5,
      leafWid: 2.7,
      fruitRgb: [46, 18, 56],
      fruitR: 2.2,
    },
    // 2: LARANJEIRA — copa cítrica densa e irregular verde-viridiano com laranjas foscas entremeadas
    {
      style: 'laranjeira',
      bark: [88, 74, 56],
      barkDark: [42, 34, 24],
      hue: 108,
      sat: 0.38,
      light: 0.21,
      flushHue: 94,
      flushSat: 0.42,
      flushLight: 0.29,
      flushProb: 0.14,
      leafLen: 3.4,
      leafWid: 1.85,
      fruitRgb: [198, 104, 22],
      fruitR: 2.5,
    },
    // 3: MANGUEIRA — copa tropical majestosa, folhas longas lanceoladas pendentes verde-mata e brotos ocre-bronze
    {
      style: 'mangueira',
      bark: [78, 62, 48],
      barkDark: [34, 26, 19],
      hue: 114,
      sat: 0.37,
      light: 0.20,
      flushHue: 42,
      flushSat: 0.36,
      flushLight: 0.30,
      flushProb: 0.15,
      leafLen: 5.9,
      leafWid: 1.45,
      fruitRgb: [198, 146, 36],
      fruitR: 3.0,
    },
    // 4: GOIABEIRA — casca lisa descamante canela-acinzentada, galhos abertos tortos, folhas sálvia foscas
    {
      style: 'goiabeira',
      bark: [142, 114, 92],
      barkDark: [84, 66, 52],
      hue: 94,
      sat: 0.29,
      light: 0.27,
      flushHue: 80,
      flushSat: 0.32,
      flushLight: 0.31,
      flushProb: 0.12,
      leafLen: 3.9,
      leafWid: 2.1,
      fruitRgb: [134, 158, 56],
      fruitR: 2.5,
    },
    // 5: ARAUCÁRIA — tronco reto escamoso, braços horizontais abertos em candelabro e grimpas verde-pinho
    {
      style: 'araucaria',
      bark: [82, 62, 48],
      barkDark: [36, 26, 20],
      hue: 138,
      sat: 0.30,
      light: 0.18,
      flushHue: 120,
      flushSat: 0.32,
      flushLight: 0.23,
      flushProb: 0.1,
      leafLen: 4.8,
      leafWid: 1.15,
      fruitRgb: null,
      fruitR: 0,
    },
    // 6: IPÊ-ROXO — tronco escuro tortuoso e nuvens assimétricas de flores ameixa-magenta naturais (sem neon!)
    {
      style: 'ipe',
      bark: [70, 58, 48],
      barkDark: [32, 25, 20],
      hue: 320,
      sat: 0.42,
      light: 0.34,
      flushHue: 332,
      flushSat: 0.38,
      flushLight: 0.44,
      flushProb: 0.28,
      leafLen: 3.1,
      leafWid: 2.2,
      fruitRgb: null,
      fruitR: 0,
    },
  ]
  const sp = speciesDef[speciesIdx] ?? speciesDef[0]

  // Sub-copas / ramificações orgânicas com esqueleto lenhoso real
  const tufts = []
  const lean = (rng(1, 2, seed) - 0.5) * 10 * scale

  // O colo se abre em raízes baixas que desaparecem entre as folhas da base.
  for (let i = 0; i < 6; i++) {
    const side = i % 2 ? 1 : -1
    const x = cx + side * (10 + 12 * rng(i, 31, seed)) * scale
    const y = baseY + (rng(i, 32, seed) * 11 - 4) * scale
    buf.branch(cx, baseY - 6 * scale, 4 * scale, x, y, 0.6, 7, 1, sp.bark, sp.barkDark, seed + i, 0.52)
    for (let j = 0; j < 5; j++) {
      const bend = (rng(i, j, seed) - 0.5) * 1.2
      buf.leaf(x + bend * 9, y - 1.5, 4 * scale, 0.95, 1.57 + bend, 5, [89, 111, 47], bend, -0.28, 0.75)
    }
  }

  if (sp.style === 'pitangueira') {
    // PITANGUEIRA: tronco curto bifurcando baixo em 3–4 hastes finas sinuosas (arbóreo-arbustivo!)
    const stems = stage === 0 ? 2 : 4
    buf.branch(cx, baseY, 1.92 * scale * pxPerWorld, cx + lean * 0.25, baseY - 6 * scale * pxPerWorld, 2.2 * scale * pxPerWorld, 4, 8, sp.bark, sp.barkDark, seed + 1, 0.54)
    for (let s = 0; s < stems; s++) {
      const side = (s / Math.max(1, stems - 1) - 0.5) * 2
      const mx = cx + side * (5 + rng(s, 4, seed) * 3) * scale * pxPerWorld + lean * 0.3
      const my = baseY - (14 + rng(s, 5, seed) * 5) * scale * pxPerWorld
      const ex = mx + side * (4 + rng(s, 6, seed) * 3) * scale * pxPerWorld
      const ey = my - (10 + rng(s, 7, seed) * 7) * scale * pxPerWorld
      // Tronco secundário fino + raminho sinuoso visível por entre a copa leve
      buf.branch(cx + lean * 0.2, baseY - 5 * scale * pxPerWorld, 1.8 * scale * pxPerWorld, mx, my, 1.05 * scale * pxPerWorld, 8, 14, sp.bark, sp.barkDark, seed + 10 + s, 0.56)
      buf.branch(mx, my, 1.0 * scale * pxPerWorld, ex, ey, 0.45 * scale * pxPerWorld, 14, 20, sp.bark, sp.barkDark, seed + 20 + s, 0.62)

      // Ramificações finas irregulares com tufos pequenos de folhas delicadas (copa plumosa e vazada!)
      const twigs = 4 + stage
      for (let t = 0; t < twigs; t++) {
        const ang = (t / twigs) * Math.PI * 2 + rng(s, t + 9, seed) * 0.9
        const distT = (3.3 + rng(t, s + 13, seed) * 3.9) * scale * pxPerWorld
        const tx = (t % 2 ? ex : mx) + Math.cos(ang) * distT
        const ty = (t % 2 ? ey : my - 3 * scale * pxPerWorld) + Math.sin(ang) * distT * 0.62
        buf.branch(t % 2 ? ex : mx, t % 2 ? ey : my, 0.55 * scale * pxPerWorld, tx, ty, 0.25 * scale * pxPerWorld, 16, 22, sp.bark, sp.barkDark, seed + s * 31 + t, 0.6)
        tufts.push({
          x: tx,
          y: ty,
          z: 22 + t * 5 + (baseY - ty) * 0.25 + rng(s, t, seed) * 6,
          rx: (4.4 + rng(t, s + 21, seed) * 2.5) * scale * pxPerWorld,
          ry: (3.3 + rng(t, s + 22, seed) * 1.8) * scale * pxPerWorld,
          ao: clamp(0.45 + ((baseY - ty) / (36 * scale * pxPerWorld)) * 0.5, 0.38, 0.96),
          outer: t >= twigs - 2,
        })
      }
    }
    // Tufos superiores assimétricos
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + rng(k, 40, seed)
      const r = (3.5 + rng(k, 41, seed) * 5.0) * scale * pxPerWorld
      tufts.push({
        x: cx + lean * 0.4 + Math.cos(a) * r,
        y: baseY - (25 + rng(k, 42, seed) * 8) * scale * pxPerWorld + Math.sin(a) * r * 0.45,
        z: 56 + k * 4,
        rx: (4.6 + rng(k, 43, seed) * 2.2) * scale * pxPerWorld,
        ry: (3.4 + rng(k, 44, seed) * 1.6) * scale * pxPerWorld,
        ao: 0.88,
        outer: true,
      })
    }
  } else if (sp.style === 'araucaria') {
    const trunkH = 30 * scale * pxPerWorld
    const trunkR = 2.9 * scale * pxPerWorld
    buf.branch(cx, baseY, trunkR * 1.1, cx + lean * 0.35, baseY - trunkH, trunkR * 0.48, 6, 16, sp.bark, sp.barkDark, seed + 3, 0.56)
    const tiers = stage === 0 ? 3 : 4
    for (let t = 0; t < tiers; t++) {
      const f = t / Math.max(1, tiers - 1)
      const tierY = baseY - trunkH * (0.56 + f * 0.50) - t * 8 * scale
      const arms = 6 - Math.floor(f * 2)
      const span = (17.5 - f * 4.8) * scale * pxPerWorld
      for (let i = 0; i < arms; i++) {
        const ang = (i / arms) * Math.PI * 2 + t * 0.78 + (rng(t, i, seed) - 0.5) * 0.36
        const ex = cx + lean * 0.35 + Math.cos(ang) * span
        const ey = tierY + Math.sin(ang) * span * 0.38 - 7 * scale
        buf.branch(cx + lean * 0.35, tierY + 5 * scale, trunkR * 0.32 * (1 - f * 0.3), ex, ey, trunkR * 0.11, 12 + t * 6, 16 + t * 8, sp.bark, sp.barkDark, seed + t * 31 + i, 0.58)
        tufts.push({
          x: ex,
          y: ey - 2,
          z: 24 + t * 14 + Math.sin(ang) * 4,
          rx: (6.0 + rng(i, t + 5, seed) * 2.1) * scale * pxPerWorld,
          ry: (2.9 + rng(i, t + 9, seed) * 1.0) * scale * pxPerWorld,
          ao: 0.56 + f * 0.38,
          outer: true,
        })
      }
    }
    tufts.push({
      x: cx + lean * 0.35,
      y: baseY - trunkH * 1.15 - tiers * 7.5 * scale,
      z: 92,
      rx: 7.8 * scale * pxPerWorld,
      ry: 3.8 * scale * pxPerWorld,
      ao: 0.96,
      outer: true,
    })
  } else {
    // Árvores urbanas / frutíferas com galhos assimétricos e coroa recortada irregular
    const trunkH = (sp.style === 'mangueira' ? 16 : sp.style === 'goiabeira' ? 14 : 18) * scale * pxPerWorld
    const trunkR = (sp.style === 'mangueira' ? 2.85 : sp.style === 'goiabeira' ? 2.0 : 2.3) * scale * pxPerWorld
    // Raízes discretas no chão
    for (let r = 0; r < 3; r++) {
      const a = 0.4 + r * 1.15 + (rng(r, 1, seed) - 0.5) * 0.3
      buf.branch(cx, baseY - 3, trunkR * 0.45, cx + Math.cos(a) * trunkR * 1.45, baseY + Math.sin(a) * trunkR * 0.25, trunkR * 0.15, 3, 0, sp.bark, sp.barkDark, seed + r * 7, 0.48)
    }
    buf.branch(cx, baseY, trunkR, cx + lean, baseY - trunkH, trunkR * 0.54, 6, 14, sp.bark, sp.barkDark, seed + 3, 0.56)

    // Galhos primários assimétricos visíveis sob a copa
    const bCount = sp.style === 'goiabeira' || sp.style === 'ipe' ? 5 : 4
    for (let b = 0; b < bCount; b++) {
      const ang = -Math.PI * 0.88 + (b / (bCount - 1)) * Math.PI * 0.76 + (rng(b, 8, seed) - 0.5) * 0.28
      const lenB = (12 + rng(b, 9, seed) * 6.5) * scale * pxPerWorld
      const bx = cx + lean + Math.cos(ang) * lenB
      const by = baseY - trunkH * 0.78 + Math.sin(ang) * lenB * 0.85
      buf.branch(cx + lean * 0.8, baseY - trunkH * 0.68, trunkR * 0.44, bx, by, trunkR * 0.16, 10, 18, sp.bark, sp.barkDark, seed + 40 + b, 0.52)

      // Sub-nuvens folhosas irregulares ancoradas em cada galho real
      const subN = sp.style === 'mangueira' ? 5 : sp.style === 'ipe' ? 4 : 4
      for (let s = 0; s < subN; s++) {
        const sa = (s / subN) * Math.PI * 2 + rng(b, s + 15, seed) * 1.2
        const sr = (3.5 + rng(b, s + 16, seed) * 5.8) * scale * pxPerWorld
        const tx = bx + Math.cos(sa) * sr
        const ty = by + Math.sin(sa) * sr * 0.58 - (s === subN - 1 ? 3.5 * scale * pxPerWorld : 0)
        const rad = (5.4 + rng(b, s + 17, seed) * 3.0) * (sp.style === 'mangueira' ? 1.15 : 0.94) * scale * pxPerWorld
        tufts.push({
          x: tx,
          y: ty,
          z: 20 + s * 9 + (baseY - ty) * 0.22 + rng(b, s, seed) * 6,
          rx: rad,
          ry: rad * (0.72 + rng(b, s + 18, seed) * 0.18),
          ao: clamp(0.36 + ((baseY - ty) / (40 * scale * pxPerWorld)) * 0.6, 0.30, 0.96),
          outer: s >= subN - 2,
        })
      }
    }
    // Coroa superior assimétrica
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + rng(k, 51, seed) * 0.9
      const r = (2.8 + rng(k, 52, seed) * 5.2) * scale * pxPerWorld
      const rad = (5.8 + rng(k, 53, seed) * 2.5) * scale * pxPerWorld
      tufts.push({
        x: cx + lean + Math.cos(a) * r,
        y: baseY - (25 + rng(k, 54, seed) * 7) * scale * pxPerWorld + Math.sin(a) * r * 0.45,
        z: 62 + k * 5,
        rx: rad,
        ry: rad * 0.78,
        ao: 0.88 + k * 0.03,
        outer: true,
      })
    }
  }

  tufts.sort((a, b) => a.z - b.z)
  const crownX = cx + lean * 0.6
  const crownY = baseY - 24 * scale * pxPerWorld
  const crownR = 24 * scale * pxPerWorld
  const isPine = sp.style === 'araucaria'
  const isIpe = sp.style === 'ipe'
  const isPitanga = sp.style === 'pitangueira'
  const matLeaf = 66 // faixa fosca orgânica sem brilho plástico!

  for (let ti = 0; ti < tufts.length; ti++) {
    const tf = tufts[ti]
    const pad = sp.leafLen + 2
    tf.x = clamp(tf.x, tf.rx + pad, W - tf.rx - pad)
    tf.y = Math.max(tf.ry + pad, tf.y)
    // Fundo sombreado irregular (menor e mais orgânico na pitangueira vazada)
    const coreScale = isPitanga ? 0.66 : 0.74
    const coreRgb = hslToRgb(sp.hue + 8, sp.sat * 0.75, sp.light * 0.58)
    const domeNx0 = clamp((tf.x - crownX) / crownR, -0.72, 0.72)
    const domeNy0 = clamp((tf.y - crownY) / crownR, -0.72, 0.72)
    buf.sphere(tf.x, tf.y, tf.rx * coreScale, tf.ry * coreScale, tf.z - 8, coreRgb, tf.ao * 0.55, 46, seed + ti, 0.7, 0.08)

    const count = Math.round((isPitanga ? 164 : isPine ? 120 : 186) * (0.76 + stage * 0.22))
    for (let k = 0; k < count; k++) {
      const h1 = rng(k * 3 + ti * 79, 1, seed)
      const h2 = rng(k * 3 + ti * 79, 2, seed)
      const h3 = rng(k * 3 + ti * 79, 3, seed)
      const ang = h1 * Math.PI * 2
      const radF = Math.sqrt(h2)
      const ox = Math.cos(ang) * tf.rx * radF
      const oy = Math.sin(ang) * tf.ry * radF
      const lx = tf.x + ox
      const ly = tf.y + oy

      const domeZ = Math.sqrt(Math.max(0, 1 - radF * radF))
      const lz = tf.z + domeZ * 7.5 + (h3 - 0.5) * 3.0
      const dnx = clamp(domeNx0 * 0.5 + (ox / tf.rx) * 0.58, -0.9, 0.9)
      const dny = clamp(domeNy0 * 0.5 + (oy / tf.ry) * 0.58 - 0.16, -0.9, 0.9)

      const outer = clamp(domeZ * 0.5 + tf.ao * 0.55 - 0.18, 0, 1)
      // Brotações novas (cobre-bronze na pitangueira, florzinhas claras no ipê, ramos jovens na mangueira)
      const isFlush = tf.outer && radF > 0.42 && h3 < sp.flushProb
      const hue = isFlush ? sp.flushHue + (h1 - 0.5) * 10 : sp.hue - 8 + (h3 - 0.5) * 22
      const sat = isFlush ? sp.flushSat : sp.sat + (h1 - 0.5) * 0.09
      const light = (isFlush ? sp.flushLight : sp.light) * (0.68 + outer * 0.78 + (h2 - 0.5) * 0.28)
      const rgb = hslToRgb(hue, sat, light)

      const leafAng = isPine
        ? Math.atan2(oy - 3, ox) + (h3 - 0.5) * 0.4
        : sp.style === 'mangueira'
          ? Math.atan2(oy + 2, ox) + (h3 - 0.5) * 0.6
          : ang + (h3 - 0.5) * 1.5
      const lfLen = sp.leafLen * (0.6 + h3 * 0.48) * (0.88 + scale * 0.16)
      const lfWid = sp.leafWid * (0.62 + h1 * 0.42) * (0.88 + scale * 0.16)
      const leafAo = clamp(tf.ao * (0.44 + 0.58 * domeZ), 0.22, 1.0)

      buf.leaf(lx, ly, lfLen, lfWid, leafAng, lz, rgb, dnx, dny, leafAo, matLeaf, isIpe ? 0.2 : 0.56)
    }
  }

  // Frutos discretos e foscos (nunca bolinhas brilhantes de plástico!)
  if (stage === 2 && sp.fruitRgb) {
    const fCount = isPitanga ? 7 : 5
    for (let f = 0; f < fCount; f++) {
      const tf = tufts[Math.floor((tufts.length * (f + 1.2)) / (fCount + 2))]
      const fx = tf.x + (rng(f, 51, seed) - 0.5) * tf.rx * 0.85
      const fy = tf.y + (rng(f, 52, seed) - 0.2) * tf.ry * 0.8
      buf.sphere(fx, fy, sp.fruitR, sp.fruitR * 1.04, tf.z + 11, sp.fruitRgb, 0.86, 30, seed + f, 0.5, 0.2)
    }
  }

  return { buf, anchorX: cx / W, anchorY: baseY / H, worldW: W / pxPerWorld, worldH: H / pxPerWorld }
}

// =========================================================================
// ARQUITETURA URBANA BRASILEIRA (CASAS, SOBRADOS, LOJAS, FARMÁCIAS, MOBILIÁRIO)
// =========================================================================
function drawClayRoof(buf, x0, y0, w, h, zBase, ridgeY, tileRgb, darkRgb, seed) {
  // Telhado inclinado com fileiras reais de telha colonial portuguesa, cumeeira e leve intemperismo
  for (let py = Math.floor(y0); py <= Math.ceil(y0 + h); py++) {
    const aboveRidge = py < ridgeY
    const slopeV = aboveRidge ? (ridgeY - py) / Math.max(1, ridgeY - y0) : (py - ridgeY) / Math.max(1, y0 + h - ridgeY)

    for (let px = Math.floor(x0); px <= Math.ceil(x0 + w); px++) {
      const side = Math.min(px - x0, x0 + w - px)
      const hip = 1 - side / (h * 0.54)
      const endPlane = hip > slopeV
      const rowF = (endPlane ? h * 0.54 - side : Math.abs(py - ridgeY)) * 0.24
      const rowIdx = Math.floor(rowF)
      const rowFrac = rowF - rowIdx
      const stepShade = rowFrac < 0.16 ? 0.74 : 0.92 + (1 - rowFrac) * 0.14
      const colF = (endPlane ? py - y0 : px - x0) * 0.22 + (rowIdx % 2) * 0.15
      const colFrac = (colF - Math.floor(colF)) * 2 - 1 // -1..1 curva da telha canal
      const curve = Math.sqrt(Math.max(0.05, 1 - colFrac * colFrac * 0.8))
      const weather = fbm2(px * 0.14, py * 0.14, seed, 3)
      const tileVar = 0.79 + noise(Math.floor(colF), rowIdx, seed + 17) * 0.40
      const soot = clamp((weather - 0.58) * 1.6, 0, 0.45)

      let r = (darkRgb[0] + (tileRgb[0] - darkRgb[0]) * (0.45 + 0.55 * curve)) * tileVar * stepShade
      let g = (darkRgb[1] + (tileRgb[1] - darkRgb[1]) * (0.45 + 0.55 * curve)) * tileVar * stepShade
      let b = (darkRgb[2] + (tileRgb[2] - darkRgb[2]) * (0.45 + 0.55 * curve)) * tileVar * stepShade
      // Ligeiro limo/fuligem natural de telhado envelhecido
      r = r * (1 - soot) + 52 * soot
      g = g * (1 - soot) + 50 * soot
      b = b * (1 - soot) + 42 * soot

      // Cumeeira central em telha redonda
      const onRidge = (Math.abs(py - ridgeY) < 2.1 && !endPlane) || Math.abs(hip - slopeV) < 0.053
      if (onRidge) {
        r = tileRgb[0] * 1.05
        g = tileRgb[1] * 1.04
        b = tileRgb[2] * 1.02
      }
      const nx = endPlane ? Math.sign(px - x0 - w * 0.5) * (0.56 + colFrac * 0.09) : colFrac * 0.35
      const ny = onRidge ? 0 : endPlane ? colFrac * 0.32 : (aboveRidge ? -0.53 : 0.6) + (rowFrac < 0.18 ? 0.18 : 0)
      const z = zBase + (1 - Math.max(hip, slopeV)) * 18 + curve * 1.5
      const ao = clamp(0.76 + (1 - Math.max(hip, slopeV)) * 0.22 - (rowFrac < 0.16 ? 0.16 : 0), 0.52, 1.0)
      buf.plot(px, py, z, r, g, b, 1, nx, ny, ao, 20)
    }
  }
}

// O reboco acumula sujeira junto ao chão e nas linhas de escoamento.
// A oclusão sob a cornija cai com a distância ao beiral.
function finishFacade(buf, x0, x1, baseY, height, seed) {
  const left = Math.max(0, Math.floor(x0))
  const right = Math.min(buf.w, Math.ceil(x1))
  const top = Math.max(0, Math.floor(baseY - height))
  const bot = Math.min(buf.h, Math.ceil(baseY))
  for (let x = left; x < right; x++) {
    for (let y = top; y < bot; y++) {
      const i = (x + y * buf.w) * 4
      if (buf.albedo[i + 3] < 40) continue
      const streak = fbm2(x * 0.23, y * 0.045, seed, 3)
      const splash = smoothstep(18, 0, baseY - y + (streak - 0.5) * 11)
      const contact = Math.exp((top - y) / 6.5)
      const factor = (0.91 + 0.16 * streak) * (1 - 0.27 * splash - 0.34 * contact)
      for (let c = 0; c < 3; c++) buf.albedo[i + c] *= factor
      buf.normal[i + 2] *= 1 - 0.48 * contact
    }
  }
  const pipe = seed % 2 ? right - 4 : left + 3
  buf.box(pipe - 2, top, 4, bot - top, 19, [74, 72, 64], 0, 0.24, 0.52)
  buf.box(pipe - 1, top, 2.5, bot - top, 20, [132, 125, 111], 0.38, 0.1, 0.81, 24, 0.18, seed)
  for (let y = top + 10; y < bot; y += 30) buf.box(pipe - 2, y, 4.5, 2, 21, [76, 73, 69], 0, -0.3, 0.84)
}

function drawBrickTexture(buf, x, y, w, h, z, baseRgb, seed) {
  const x0 = Math.max(0, Math.floor(x)),
    x1 = Math.min(buf.w - 1, Math.ceil(x + w - 1))
  const y0 = Math.max(0, Math.floor(y)),
    y1 = Math.min(buf.h - 1, Math.ceil(y + h - 1))
  for (let py = y0; py <= y1; py++) {
    const row = Math.floor((py - y0) / 5)
    const mortarY = (py - y0) % 5 === 0
    for (let px = x0; px <= x1; px++) {
      const colF = (px - x0 + (row % 2) * 5) / 11
      const mortarX = Math.floor(colF * 11) % 11 === 0
      if (mortarY || mortarX) {
        buf.plot(px, py, z, 152, 146, 136, 1, 0, 0.15, 0.68, 18)
      } else {
        const v = 0.82 + noise(Math.floor(colF), row, seed) * 0.34
        buf.plot(px, py, z, baseRgb[0] * v, baseRgb[1] * v, baseRgb[2] * v, 1, 0, 0.24, 0.84, 20)
      }
    }
  }
}

function drawFlatRoof(buf, x0, y0, w, h, zBase, parapetRgb, roofRgb, seed, opts = {}) {
  buf.box(x0, y0, w, h, zBase, parapetRgb, 0, -0.1, 0.9, 20, 0.16, seed)
  const pad = opts.pad ?? 7
  const ix = x0 + pad,
    iy = y0 + pad,
    iw = Math.max(8, w - pad * 2),
    ih = Math.max(8, h - pad * 2)
  buf.box(ix, iy, iw, ih, zBase + 2, roofRgb, 0, 0, 0.74, 20, 0.28, seed + 1)
  buf.box(ix, iy, iw, 7, zBase + 3, roofRgb.map((c) => c * 0.64), 0, 0, 0.5, 20)
  buf.box(ix, iy, 7, ih, zBase + 3, roofRgb.map((c) => c * 0.68), 0, 0, 0.54, 20)
  if (opts.penthouse !== false && iw > 48 && ih > 28) {
    const pw = Math.round(iw * 0.3),
      ph = Math.round(ih * 0.45)
    buf.box(ix + 10, iy + 8, pw, ph, zBase + 7, parapetRgb.map((c) => c * 0.94), 0, -0.12, 0.88, 20, 0.14, seed + 2)
    buf.box(ix + 10, iy + 8, pw, 4, zBase + 8, parapetRgb.map((c) => c * 1.06), 0, -0.25, 0.92, 20)
  }
  if (opts.tank !== false && iw > 56 && ih > 26) {
    buf.sphere(ix + iw - 18, iy + Math.round(ih * 0.45), 10, 9.5, zBase + 9, [78, 110, 128], 0.88, 28, seed + 3, 0.35, 0.25)
  }
  if (opts.garden) {
    for (let i = 0; i < 16; i++) {
      const gx = ix + 10 + noise(i, 1, seed + 9) * Math.max(8, iw - 20)
      const gy = iy + 10 + noise(i, 2, seed + 9) * Math.max(8, ih - 20)
      buf.sphere(gx, gy, 5.5, 4.4, zBase + 8 + i * 0.1, i % 3 ? [68, 108, 46] : [92, 130, 56], 0.85, 64, seed + i, 0.5)
    }
  }
}

function drawGableRoof(buf, x0, y0, w, h, zBase, wallRgb, roofRgb, darkRgb, seed) {
  // Telhado em duas águas voltado para a frente (chalé / sobradinho)
  const midX = x0 + w * 0.5
  for (let py = Math.floor(y0); py <= Math.ceil(y0 + h); py++) {
    const t = clamp((py - y0) / Math.max(1, h), 0, 1)
    const halfSpan = Math.max(4, w * 0.5 * (0.28 + 0.72 * t))
    for (let px = Math.floor(midX - halfSpan); px <= Math.ceil(midX + halfSpan); px++) {
      const side = px < midX ? -1 : 1
      const distEdge = halfSpan - Math.abs(px - midX)
      const isTrim = distEdge < 4.5
      if (isTrim) {
        buf.plot(px, py, zBase + 16, 82, 58, 42, 1, side * 0.4, 0.2, 0.84, 22)
        continue
      }
      const rowF = (py - y0) * 0.24
      const rowFrac = rowF - Math.floor(rowF)
      const colF = Math.abs(px - midX) * 0.22
      const colFrac = (colF - Math.floor(colF)) * 2 - 1
      const curve = Math.sqrt(Math.max(0.05, 1 - colFrac * colFrac * 0.8))
      const varT = 0.84 + noise(Math.floor(colF), Math.floor(rowF), seed) * 0.32
      const shade = rowFrac < 0.16 ? 0.76 : 0.94 + (1 - rowFrac) * 0.12
      const r = (darkRgb[0] + (roofRgb[0] - darkRgb[0]) * (0.45 + 0.55 * curve)) * varT * shade
      const g = (darkRgb[1] + (roofRgb[1] - darkRgb[1]) * (0.45 + 0.55 * curve)) * varT * shade
      const b = (darkRgb[2] + (roofRgb[2] - darkRgb[2]) * (0.45 + 0.55 * curve)) * varT * shade
      buf.plot(px, py, zBase + (1 - Math.abs(px - midX) / Math.max(1, halfSpan)) * 16, r, g, b, 1, side * 0.52, 0.34, 0.84, 20)
    }
  }
  // Empena triangular frontal sob o beiral
  const gableH = Math.round(h * 0.44)
  const gableTop = y0 + h - gableH
  for (let py = Math.floor(gableTop); py <= Math.ceil(y0 + h); py++) {
    const f = clamp((py - gableTop) / Math.max(1, gableH), 0, 1)
    const hw = Math.round(w * 0.42 * f)
    for (let px = Math.floor(midX - hw); px <= Math.ceil(midX + hw); px++) {
      const m = 0.94 + (fbm2(px * 0.25, py * 0.25, seed + 5, 2) - 0.5) * 0.12
      buf.plot(px, py, zBase + 14, wallRgb[0] * m, wallRgb[1] * m, wallRgb[2] * m, 1, 0, 0.2, 0.84, 18)
    }
  }
  // Oculinho / ventilação no frontão
  buf.sphere(midX, gableTop + gableH * 0.55, 6.5, 6.5, zBase + 16, [66, 54, 44], 0.82, 22)
  buf.sphere(midX, gableTop + gableH * 0.55, 4.5, 4.5, zBase + 17, [198, 162, 102], 0.9, 170)
}

// Porta em escala humana real (~38–54 px no atlas = 9,0–12,8 px no mundo vs Orbe de 6,7 px!)
function drawHumanDoor(buf, cx, baseY, doorW, doorH, frameRgb, panelRgb, seed, opts = {}) {
  const hw = Math.round(doorW * 0.5)
  const frame = opts.frame ?? 4
  // Degraus largos de pedra/cimento à frente da porta
  for (let i = 0; i < 2; i++) {
    const sw = doorW + 14 - i * 4
    buf.box(cx - sw * 0.5, baseY + 3 - i * 3, sw, 3.5, 23, [152, 144, 130], 0, -0.25, 0.86, 20, 0.15, seed + i)
    buf.box(cx - sw * 0.5, baseY + 5.5 - i * 3, sw, 1, 24, [82, 74, 66], 0, 0.4, 0.65)
  }
  // Moldura e vão arquitetônico da porta
  buf.box(cx - hw - frame, baseY - doorH - frame, doorW + frame * 2, doorH + frame, 14, frameRgb, 0, 0.2, 0.8, 22, 0.14, seed + 4)
  if (opts.glass) {
    // Entrada envidraçada (hall de prédio, casa moderna ou loja)
    buf.box(cx - hw, baseY - doorH, doorW, doorH, 15, [44, 48, 52], 0, 0.16, 0.72, 22)
    buf.box(cx - hw + 2, baseY - doorH + 2, doorW - 4, doorH - 4, 16, opts.lit !== false ? [216, 180, 120] : [56, 68, 76], 0, 0.12, 0.9, opts.lit !== false ? 176 : 114, 0.08, seed + 5)
    // Divisão central de porta dupla de vidro + puxadores
    buf.box(cx - 1, baseY - doorH + 2, 2, doorH - 4, 17, frameRgb, 0, 0.2, 0.84, 24)
    buf.box(cx - 5, baseY - Math.round(doorH * 0.48), 2, 10, 18, [196, 172, 118], 0, 0.1, 0.95, 110)
    buf.box(cx + 3, baseY - Math.round(doorH * 0.48), 2, 10, 18, [196, 172, 118], 0, 0.1, 0.95, 110)
  } else {
    // Porta de madeira maciça (simples ou dupla) com bandeira luminosa superior
    const transom = opts.transom ? 10 : 0
    if (transom) {
      buf.box(cx - hw, baseY - doorH, doorW, transom - 1, 16, [212, 176, 116], 0, 0.12, 0.9, 174, 0.08, seed + 6)
      buf.box(cx - hw, baseY - doorH + transom - 1, doorW, 2, 17, frameRgb, 0, 0.2, 0.84, 22)
    }
    const leafTop = baseY - doorH + transom
    const leafH = doorH - transom
    buf.box(cx - hw, leafTop, doorW, leafH, 15, panelRgb, 0, 0.24, 0.76, 22, 0.24, seed + 7)
    const leaves = opts.double ? 2 : 1
    const leafW = Math.floor((doorW - (leaves + 1) * 3) / leaves)
    for (let li = 0; li < leaves; li++) {
      const lx = cx - hw + 3 + li * (leafW + 3)
      for (let row = 0; row < 2; row++) {
        const py = leafTop + 4 + row * Math.floor((leafH - 8) / 2)
        const ph = Math.max(8, Math.floor((leafH - 14) / 2))
        buf.box(lx, py, leafW, ph, 16, panelRgb.map((c) => c * 0.56), 0, 0.3, 0.6)
        buf.box(lx + 1.5, py + 1.5, Math.max(4, leafW - 3), Math.max(5, ph - 3), 17, panelRgb.map((c) => Math.min(255, c * 1.12)), -0.14, 0.2, 0.82, 22, 0.28, seed + li * 7 + row)
      }
    }
    if (opts.double) buf.box(cx - 1, leafTop, 2, leafH, 18, panelRgb.map((c) => c * 0.45), 0, 0.3, 0.55)
    // Maçaneta de latão
    buf.sphere(opts.double ? cx - 4 : cx + hw - 6, baseY - Math.round(leafH * 0.46), 1.9, 1.9, 19, [202, 158, 84], 0.96, 112)
  }
  // Verga ou marquise acima da porta
  if (opts.canopy) {
    buf.box(cx - hw - 10, baseY - doorH - frame - 6, doorW + 20, 7, 20, opts.canopyRgb ?? [102, 98, 92], 0, -0.35, 0.9, 22, 0.12, seed + 8)
    buf.box(cx - hw - 8, baseY - doorH - frame + 1, doorW + 16, 3, 19, [48, 44, 40], 0, 0.3, 0.5)
  } else {
    buf.box(cx - hw - frame - 3, baseY - doorH - frame - 3, doorW + frame * 2 + 6, 4, 18, [182, 168, 144], 0, -0.32, 0.88, 20)
  }
}

function drawWindow(buf, wx, wy, ww, wh, trimRgb, lit, seed, opts = {}) {
  const hw = Math.round(ww * 0.5),
    hh = Math.round(wh * 0.5)
  if (opts.shutters) {
    for (const side of [-1, 1]) {
      const sx = side < 0 ? wx - hw - 7 : wx + hw + 1
      buf.box(sx, wy - hh, 6, wh, 14, trimRgb, side * 0.16, 0.2, 0.78, 22, 0.12, seed + side)
      for (let ly = wy - hh + 2; ly < wy + hh - 1; ly += 3) {
        buf.box(sx + 1, ly, 4, 1, 15, trimRgb.map((c) => c * 0.5), 0, 0.42, 0.56)
      }
    }
  }
  buf.box(wx - hw, wy - hh, ww, wh, 14, [62, 58, 54], 0, 0.2, 0.7, 20)
  buf.box(wx - hw + 2, wy - hh + 2, ww - 4, wh - 4, 16, lit ? [214, 172, 108] : [48, 58, 66], 0, 0.15, 0.9, lit ? 176 : 114, 0.08, seed)
  buf.box(wx - 1, wy - hh + 2, 2, wh - 4, 17, trimRgb, 0, 0.2, 0.82, 22)
  buf.box(wx - hw + 2, wy - 1, ww - 4, 2, 17, trimRgb, 0, 0.22, 0.82, 22)
  buf.box(wx - hw - 3, wy - hh - 3, ww + 6, 3, 18, [190, 176, 150], 0, -0.34, 0.88, 20)
  buf.box(wx - hw - 2, wy + hh, ww + 4, 3, 18, [150, 144, 134], 0, -0.3, 0.86, 20)
  if (opts.flowers) {
    buf.box(wx - hw, wy + hh + 2, ww, 4, 20, [122, 66, 46], 0, 0.18, 0.7, 20)
    for (let i = 0; i < 16; i++) {
      const dx = noise(wx, i, seed) * ww - hw
      const dy = noise(wx + 5, i, seed) * 5 - 2
      buf.sphere(wx + dx, wy + hh + 1 + dy, 2.3, 1.9, 22 + i * 0.06, i % 5 ? [88, 124, 50] : [206, 94, 68], 0.84, 64)
    }
  }
  if (opts.balcony) {
    buf.box(wx - hw - 5, wy + hh - 6, ww + 10, 3, 19, [44, 48, 52], 0, 0.35, 0.78, 28)
    buf.box(wx - hw - 5, wy + hh + 2, ww + 10, 3, 19, [78, 78, 76], 0, 0.25, 0.74, 22)
    for (let gx = -hw - 3; gx <= hw + 3; gx += 6) buf.box(wx + gx, wy + hh - 5, 2, 8, 20, [40, 44, 48], 0, 0.3, 0.72, 28)
  }
}

function makeHouse(variant) {
  const arch = HOUSE_ARCH[variant] ?? HOUSE_ARCH[0]
  const W = arch.w,
    H = arch.h
  const pxPerWorld = 4.2
  const buf = new PBRCanvas(W, H)
  const cx = Math.round(W * 0.5),
    baseY = H - 14
  const seed = 700 + variant * 89

  if (variant === 0) {
    // 0: Chalé compacto estreito com telhado duas águas frontal
    const x0 = cx - 54,
      fw = 108,
      fh = 86
    buf.box(x0, baseY - fh, fw, fh, 10, [210, 196, 172], 0, 0.22, 0.82, 18, 0.16, seed)
    buf.box(x0 - 1, baseY - 12, fw + 2, 12, 11, [118, 112, 104], 0, 0.25, 0.76, 20, 0.24, seed + 1)
    drawHumanDoor(buf, cx - 22, baseY, 38, 66, [98, 72, 50], [112, 72, 44], seed + 2, { transom: true })
    drawWindow(buf, cx + 28, baseY - 44, 24, 26, [98, 72, 50], true, seed + 3, { shutters: true, flowers: true })
    finishFacade(buf, x0, x0 + fw, baseY, fh, seed)
    drawGableRoof(buf, cx - 64, baseY - 156, 128, 74, 24, [210, 196, 172], [146, 72, 48], [76, 36, 24], seed + 5)
  } else if (variant === 1) {
    // 1: Casa colonial larga com varanda coberta e pilares de madeira
    const x0 = cx - 98,
      fw = 196,
      fh = 88
    buf.box(x0, baseY - fh, fw, fh, 10, [202, 186, 158], 0, 0.22, 0.82, 18, 0.16, seed)
    buf.box(x0 - 2, baseY - 11, fw + 4, 11, 11, [120, 114, 106], 0, 0.26, 0.74, 20, 0.22, seed + 1)
    // Alpendre / varanda sombreada à esquerda com 3 pilares
    buf.box(x0 + 4, baseY - 76, 98, 76, 11, [164, 148, 124], 0, 0.2, 0.66, 18, 0.12, seed + 2)
    drawHumanDoor(buf, x0 + 52, baseY, 40, 68, [104, 74, 52], [96, 62, 38], seed + 3, { transom: true })
    for (const px of [x0 + 10, x0 + 96]) {
      buf.box(px, baseY - 82, 6, 82, 22, [106, 74, 48], 0.15, 0.2, 0.84, 22, 0.22, seed + px)
    }
    buf.box(x0 + 2, baseY - 84, 102, 6, 23, [94, 66, 44], 0, -0.3, 0.86, 22)
    drawWindow(buf, cx + 22, baseY - 46, 24, 28, [86, 98, 84], true, seed + 4, { shutters: true, flowers: true })
    drawWindow(buf, cx + 68, baseY - 46, 24, 28, [86, 98, 84], false, seed + 5, { shutters: true })
    finishFacade(buf, x0, x0 + fw, baseY, fh, seed)
    drawClayRoof(buf, cx - 108, baseY - 166, 216, 82, 26, baseY - 126, [154, 78, 50], [78, 38, 24], seed + 6)
    buf.box(cx + 58, baseY - 156, 14, 22, 50, [130, 74, 54], 0.15, 0.3, 0.8, 20, 0.35, seed + 7)
  } else if (variant === 2) {
    // 2: Casa em L assimétrica (volume principal à esquerda + ala baixa e pátio à direita)
    const lx = cx - 104,
      lw = 122,
      lh = 98
    const rx = cx + 14,
      rw = 92,
      rh = 76
    buf.box(lx, baseY - lh, lw, lh, 10, [186, 148, 132], 0, 0.22, 0.82, 18, 0.18, seed)
    buf.box(rx, baseY - rh, rw, rh, 9, [196, 162, 146], 0, 0.22, 0.78, 18, 0.18, seed + 1)
    buf.box(lx - 1, baseY - 10, lw + rw + 2, 10, 11, [112, 106, 100], 0, 0.26, 0.74, 20, 0.22, seed + 2)
    drawHumanDoor(buf, rx + 30, baseY, 38, 66, [126, 114, 100], [92, 62, 42], seed + 3, { canopy: true })
    drawWindow(buf, lx + 34, baseY - 52, 24, 28, [134, 124, 110], true, seed + 4, { shutters: true, flowers: true })
    drawWindow(buf, lx + 86, baseY - 52, 24, 28, [134, 124, 110], true, seed + 5, { shutters: true })
    drawWindow(buf, rx + 72, baseY - 42, 22, 24, [134, 124, 110], false, seed + 6)
    finishFacade(buf, lx, rx + rw, baseY, lh, seed)
    drawClayRoof(buf, rx - 4, baseY - 134, rw + 12, 62, 24, baseY - 106, [136, 70, 48], [68, 34, 22], seed + 7)
    drawClayRoof(buf, lx - 10, baseY - 178, lw + 18, 84, 30, baseY - 136, [148, 76, 52], [74, 38, 24], seed + 8)
  } else if (variant === 3) {
    // 3: Casa moderna de platibanda com painel ripado de madeira e porta ampla de vidro
    const x0 = cx - 88,
      fw = 176,
      fh = 86
    buf.box(x0, baseY - fh, fw, fh, 10, [196, 192, 184], 0, 0.2, 0.84, 18, 0.12, seed)
    // Painel vertical de madeira ripada quente
    buf.box(x0 + 8, baseY - fh + 4, 52, fh - 4, 11, [142, 98, 62], 0, 0.22, 0.82, 22, 0.26, seed + 1)
    for (let sx = x0 + 12; sx < x0 + 58; sx += 5) buf.box(sx, baseY - fh + 4, 1.5, fh - 4, 12, [84, 54, 34], 0, 0.3, 0.62)
    drawHumanDoor(buf, cx - 4, baseY, 42, 70, [62, 66, 70], [72, 52, 38], seed + 2, { glass: true, canopy: true, canopyRgb: [86, 88, 88] })
    drawWindow(buf, cx + 54, baseY - 46, 38, 30, [58, 62, 66], true, seed + 3)
    buf.box(x0 - 4, baseY - fh - 4, fw + 8, 7, 19, [118, 118, 114], 0, -0.3, 0.9, 20)
    finishFacade(buf, x0, x0 + fw, baseY, fh, seed)
    drawFlatRoof(buf, x0 - 4, baseY - 150, fw + 8, 64, 24, [144, 142, 136], [102, 102, 98], seed + 4, { tank: false, garden: true })
  } else if (variant === 4) {
    // 4: Sobradinho estreito de vila (2 pavimentos altos e esguios)
    const x0 = cx - 54,
      fw = 108,
      fh = 148
    buf.box(x0, baseY - fh, fw, fh, 10, [162, 178, 174], 0, 0.22, 0.82, 18, 0.16, seed)
    buf.box(x0 - 2, baseY - 78, fw + 4, 5, 13, [126, 138, 134], 0, -0.25, 0.88, 20)
    drawHumanDoor(buf, cx - 20, baseY, 38, 66, [72, 88, 92], [88, 60, 40], seed + 1, { transom: true })
    drawWindow(buf, cx + 28, baseY - 40, 22, 26, [72, 88, 92], false, seed + 2, { shutters: true })
    drawWindow(buf, cx - 22, baseY - 112, 24, 30, [72, 88, 92], true, seed + 3, { balcony: true })
    drawWindow(buf, cx + 24, baseY - 112, 24, 30, [72, 88, 92], true, seed + 4, { balcony: true })
    finishFacade(buf, x0, x0 + fw, baseY, fh, seed)
    drawClayRoof(buf, cx - 64, baseY - 216, 128, 72, 26, baseY - 182, [144, 72, 48], [72, 36, 24], seed + 5)
  } else if (variant === 5) {
    // 5: Casa de tijolo aparente com anexo/garagem lateral
    const lx = cx - 102,
      lw = 132,
      lh = 88
    const gx = cx + 30,
      gw = 74,
      gh = 68
    drawBrickTexture(buf, lx, baseY - lh, lw, lh, 10, [168, 96, 72], seed)
    buf.box(gx, baseY - gh, gw, gh, 9, [186, 176, 162], 0, 0.22, 0.8, 18, 0.16, seed + 1)
    // Portão ripado de madeira na garagem lateral
    buf.box(gx + 10, baseY - 52, 54, 52, 13, [96, 68, 46], 0, 0.24, 0.74, 22, 0.24, seed + 2)
    for (let gy = baseY - 48; gy < baseY; gy += 6) buf.box(gx + 10, gy, 54, 1.5, 14, [58, 38, 24], 0, 0.35, 0.56)
    drawHumanDoor(buf, lx + 42, baseY, 38, 66, [84, 62, 46], [96, 66, 42], seed + 3, { canopy: true })
    drawWindow(buf, lx + 98, baseY - 46, 26, 26, [202, 196, 186], true, seed + 4, { flowers: true })
    finishFacade(buf, lx, gx + gw, baseY, lh, seed)
    drawFlatRoof(buf, gx - 2, baseY - 112, gw + 6, 48, 22, [154, 146, 136], [104, 102, 98], seed + 5, { penthouse: false, tank: false })
    drawClayRoof(buf, lx - 10, baseY - 166, lw + 18, 82, 26, baseY - 126, [122, 64, 46], [62, 32, 22], seed + 6)
  } else if (variant === 6) {
    // 6: Casarão histórico de frontão com porta dupla larga
    const x0 = cx - 94,
      fw = 188,
      fh = 104
    buf.box(x0, baseY - fh, fw, fh, 10, [148, 162, 180], 0, 0.22, 0.82, 18, 0.16, seed)
    buf.box(x0 - 2, baseY - 14, fw + 4, 14, 11, [118, 118, 122], 0, 0.26, 0.76, 20, 0.22, seed + 1)
    // Cornija clássica e frontão triangular decorado
    buf.box(x0 - 5, baseY - fh - 6, fw + 10, 7, 18, [212, 208, 198], 0, -0.32, 0.9, 20)
    for (let py = 0; py < 28; py++) {
      const span = Math.round(78 * (py / 28))
      buf.box(cx - span, baseY - fh - 34 + py, span * 2, 2, 19, [162, 174, 190], 0, 0.12, 0.86, 18)
      buf.box(cx - span - 3, baseY - fh - 34 + py, 4, 2, 20, [212, 208, 198], -0.3, -0.2, 0.92, 20)
      buf.box(cx + span - 1, baseY - fh - 34 + py, 4, 2, 20, [212, 208, 198], 0.3, -0.2, 0.92, 20)
    }
    drawHumanDoor(buf, cx, baseY, 48, 72, [212, 208, 198], [84, 54, 38], seed + 2, { double: true, transom: true })
    drawWindow(buf, cx - 60, baseY - 54, 24, 34, [212, 208, 198], true, seed + 3, { shutters: true, flowers: true })
    drawWindow(buf, cx + 60, baseY - 54, 24, 34, [212, 208, 198], true, seed + 4, { shutters: true, flowers: true })
    finishFacade(buf, x0, x0 + fw, baseY, fh, seed)
    drawClayRoof(buf, cx - 104, baseY - 196, 208, 94, 24, baseY - 150, [86, 90, 96], [44, 46, 52], seed + 5)
  } else if (variant === 7) {
    // 7: Casa rústica ocre com alpendre lateral
    const x0 = cx - 76,
      fw = 152,
      fh = 84
    buf.box(x0, baseY - fh, fw, fh, 10, [196, 162, 114], 0, 0.22, 0.82, 18, 0.18, seed)
    buf.box(x0 - 1, baseY - 11, fw + 2, 11, 11, [118, 108, 96], 0, 0.26, 0.74, 20, 0.24, seed + 1)
    drawHumanDoor(buf, cx + 34, baseY, 38, 66, [92, 66, 46], [102, 66, 40], seed + 2, { canopy: true, canopyRgb: [138, 72, 48] })
    drawWindow(buf, cx - 44, baseY - 46, 24, 26, [92, 66, 46], true, seed + 3, { shutters: true, flowers: true })
    drawWindow(buf, cx - 6, baseY - 46, 24, 26, [92, 66, 46], false, seed + 4, { shutters: true })
    finishFacade(buf, x0, x0 + fw, baseY, fh, seed)
    drawClayRoof(buf, cx - 86, baseY - 158, 172, 78, 26, baseY - 120, [144, 72, 46], [74, 36, 22], seed + 5)
  } else if (variant === 8) {
    // 8: Residência de pedra na base e madeira/reboco no topo
    const x0 = cx - 90,
      fw = 180,
      fh = 88
    buf.box(x0, baseY - fh, fw, fh, 10, [206, 198, 182], 0, 0.22, 0.82, 18, 0.14, seed)
    // Embasamento alto em pedra rústica
    for (let ry = 0; ry < 3; ry++)
      for (let rx = 0; rx < 11; rx++) {
        const tone = 102 + noise(rx, ry, seed + 3) * 40
        buf.box(x0 + rx * 16 + (ry % 2) * 4, baseY - 30 + ry * 10, 15, 9, 12, [tone, tone - 3, tone - 8], 0, 0.22, 0.78, 22, 0.34, seed + rx + ry)
      }
    // Vigas aparentes de madeira
    for (const bx of [x0 + 4, x0 + fw - 9]) buf.box(bx, baseY - fh, 5, fh, 13, [86, 62, 42], 0, 0.22, 0.78, 22)
    buf.box(x0, baseY - 34, fw, 4, 13, [86, 62, 42], 0, -0.2, 0.82, 22)
    drawHumanDoor(buf, cx - 38, baseY, 40, 68, [86, 62, 42], [98, 68, 44], seed + 4, { transom: true })
    drawWindow(buf, cx + 16, baseY - 52, 26, 28, [86, 62, 42], true, seed + 5, { flowers: true })
    drawWindow(buf, cx + 58, baseY - 52, 26, 28, [86, 62, 42], true, seed + 6)
    finishFacade(buf, x0, x0 + fw, baseY, fh, seed)
    drawClayRoof(buf, cx - 100, baseY - 168, 200, 82, 26, baseY - 128, [94, 92, 88], [48, 48, 46], seed + 7)
  } else if (variant === 9) {
    // 9: Casa térrea estreita de bairro com platibanda escalonada e faixa de azulejos
    const x0 = cx - 60,
      fw = 120,
      fh = 86
    buf.box(x0, baseY - fh, fw, fh, 10, [212, 184, 156], 0, 0.22, 0.82, 18, 0.14, seed)
    buf.box(x0, baseY - 76, fw, 7, 12, [96, 134, 132], 0, 0.16, 0.84, 34, 0.18, seed + 1)
    buf.box(x0 - 3, baseY - fh - 12, fw + 6, 14, 15, [196, 168, 142], 0, 0.15, 0.86, 18)
    buf.box(cx - 26, baseY - fh - 20, 52, 10, 16, [196, 168, 142], 0, 0.15, 0.88, 18)
    drawHumanDoor(buf, cx - 24, baseY, 38, 66, [92, 74, 62], [116, 76, 52], seed + 2)
    drawWindow(buf, cx + 28, baseY - 44, 26, 28, [92, 74, 62], true, seed + 3, { shutters: true })
    finishFacade(buf, x0, x0 + fw, baseY, fh, seed)
    drawFlatRoof(buf, x0 - 2, baseY - 144, fw + 4, 52, 22, [174, 152, 132], [118, 92, 74], seed + 4, { penthouse: false, tank: false })
  } else if (variant === 10) {
    // 10: Casas geminadas (par lado a lado com duas cores e duas portas humanas!)
    const lx = cx - 114,
      mw = 114,
      lh = 88,
      rh = 82
    buf.box(lx, baseY - lh, mw, lh, 10, [198, 184, 154], 0, 0.22, 0.82, 18, 0.16, seed)
    buf.box(cx, baseY - rh, mw, rh, 10, [174, 184, 172], 0, 0.22, 0.82, 18, 0.16, seed + 1)
    buf.box(cx - 2, baseY - lh, 4, lh, 12, [132, 126, 118], 0, 0.2, 0.74, 20)
    drawHumanDoor(buf, lx + 34, baseY, 38, 66, [96, 70, 50], [108, 68, 42], seed + 2, { transom: true })
    drawWindow(buf, lx + 84, baseY - 46, 24, 26, [96, 70, 50], true, seed + 3, { flowers: true })
    drawHumanDoor(buf, cx + 80, baseY, 38, 66, [74, 88, 78], [76, 98, 86], seed + 4, { transom: true })
    drawWindow(buf, cx + 30, baseY - 44, 24, 26, [74, 88, 78], false, seed + 5, { shutters: true })
    finishFacade(buf, lx, cx + mw, baseY, lh, seed)
    drawClayRoof(buf, cx - 2, baseY - 156, mw + 12, 76, 24, baseY - 118, [132, 68, 48], [68, 34, 22], seed + 6)
    drawClayRoof(buf, lx - 10, baseY - 168, mw + 14, 82, 28, baseY - 128, [152, 80, 52], [78, 40, 24], seed + 7)
  } else {
    // 11: Casa artesanal construída pelo Orbe (aconchegante, pedra, troncos, janela redonda e porta acolhedora!)
    const x0 = cx - 58,
      fw = 116,
      fh = 84
    buf.box(x0, baseY - fh, fw, fh, 10, [196, 178, 146], 0, 0.22, 0.84, 18, 0.22, seed)
    for (let rx = 0; rx < 8; rx++) {
      const tone = 114 + noise(rx, 3, seed) * 34
      buf.sphere(x0 + 8 + rx * 14, baseY - 7, 9, 6.5, 12, [tone, tone - 4, tone - 10], 0.8, 22, seed + rx, 0.9)
    }
    buf.branch(x0 + 3, baseY, 4.2, x0 + 3, baseY - fh, 3.8, 13, 14, [118, 84, 52], [62, 42, 24], seed + 1, 0.82)
    buf.branch(x0 + fw - 3, baseY, 4.2, x0 + fw - 3, baseY - fh, 3.8, 13, 14, [118, 84, 52], [62, 42, 24], seed + 2, 0.82)
    drawHumanDoor(buf, cx - 18, baseY, 40, 66, [96, 68, 44], [126, 86, 52], seed + 3, { transom: true })
    // Janela redonda charmosa
    buf.sphere(cx + 30, baseY - 46, 13, 13, 15, [96, 68, 44], 0.84, 22)
    buf.sphere(cx + 30, baseY - 46, 9.5, 9.5, 16, [224, 186, 114], 0.92, 178)
    buf.box(cx + 29, baseY - 56, 2, 20, 17, [96, 68, 44], 0, 0.2, 0.84, 22)
    buf.box(cx + 20, baseY - 47, 20, 2, 17, [96, 68, 44], 0, 0.2, 0.84, 22)
    finishFacade(buf, x0, x0 + fw, baseY, fh, seed)
    drawGableRoof(buf, cx - 68, baseY - 154, 136, 74, 24, [196, 178, 146], [134, 96, 58], [72, 48, 28], seed + 4)
  }

  return { buf, anchorX: cx / W, anchorY: baseY / H, worldW: W / pxPerWorld, worldH: H / pxPerWorld }
}

function makeBuilding(variant) {
  const arch = BUILDING_ARCH[variant] ?? BUILDING_ARCH[0]
  const W = arch.w,
    H = arch.h
  const pxPerWorld = 4.2
  const buf = new PBRCanvas(W, H)
  const cx = Math.round(W * 0.5),
    baseY = H - 14
  const seed = 910 + variant * 73

  const palettes = [
    { wall: [188, 164, 128], band: [146, 122, 92], trim: [74, 62, 50] },   // 0: sobrado histórico ocre
    { wall: [178, 172, 160], band: [132, 128, 120], trim: [62, 68, 70] },  // 1: residencial 3 andares pedra
    { wall: [152, 162, 166], band: [108, 118, 124], trim: [54, 62, 68] },  // 2: torre esguia 4 andares ardósia
    { wall: [182, 152, 128], band: [138, 110, 90], trim: [68, 56, 48] },   // 3: prédio misto terracota
    { wall: [204, 200, 190], band: [142, 142, 136], trim: [56, 64, 68] },  // 4: modernista pilotis claro
    { wall: [164, 96, 74], band: [132, 118, 108], trim: [58, 54, 52] },    // 5: tijolinho 4 andares
    { wall: [194, 178, 154], band: [148, 134, 114], trim: [70, 64, 56] },  // 6: sobrado esquina escalonado
    { wall: [168, 174, 166], band: [122, 128, 122], trim: [58, 66, 62] },  // 7: bloco escalonado verde-pedra
  ]
  const pal = palettes[variant % palettes.length]

  if (variant === 0) {
    // 0: Sobrado histórico de 2 andares com telhado colonial
    const fw = 152,
      fh = 156,
      x0 = cx - fw * 0.5
    buf.box(x0, baseY - fh, fw, fh, 10, pal.wall, 0, 0.22, 0.82, 18, 0.18, seed)
    buf.box(x0 - 2, baseY - 82, fw + 4, 6, 13, pal.band, 0, -0.25, 0.88, 20)
    drawHumanDoor(buf, cx, baseY, 48, 72, pal.trim, [88, 58, 38], seed + 1, { double: true, transom: true })
    drawWindow(buf, cx - 50, baseY - 42, 22, 30, pal.trim, false, seed + 2, { shutters: true })
    drawWindow(buf, cx + 50, baseY - 42, 22, 30, pal.trim, true, seed + 3, { shutters: true })
    for (const dx of [-46, 0, 46]) {
      drawWindow(buf, cx + dx, baseY - 118, 24, 34, pal.trim, noise(dx, 1, seed) > 0.35, seed + dx, { shutters: true, balcony: true })
    }
    finishFacade(buf, x0, x0 + fw, baseY, fh, seed)
    drawClayRoof(buf, x0 - 12, baseY - 226, fw + 24, 74, 24, baseY - 190, [138, 70, 48], [68, 34, 24], seed + 5)
  } else if (variant === 1) {
    // 1: Edifício residencial largo de 3 andares com 4 colunas de sacadas
    const fw = 228,
      fh = 226,
      x0 = cx - fw * 0.5
    buf.box(x0, baseY - fh, fw, fh, 10, pal.wall, 0, 0.22, 0.82, 18, 0.18, seed)
    buf.box(x0, baseY - 76, fw, 76, 11, pal.band.map((c) => c * 0.9), 0, 0.24, 0.76, 20, 0.18, seed + 1)
    for (const fy of [baseY - 78, baseY - 150, baseY - 224]) {
      buf.box(x0 - 3, fy, fw + 6, 5, 13, pal.band, 0, -0.25, 0.88, 20)
    }
    drawHumanDoor(buf, cx, baseY, 56, 72, pal.trim, [56, 58, 60], seed + 2, { glass: true, canopy: true })
    for (const dx of [-76, 76]) drawWindow(buf, cx + dx, baseY - 40, 32, 28, pal.trim, dx < 0, seed + dx)
    for (let fl = 0; fl < 2; fl++) {
      const wy = baseY - 114 - fl * 72
      for (let wi = 0; wi < 4; wi++) {
        const wx = x0 + 30 + wi * 56
        drawWindow(buf, wx, wy, 28, 30, pal.trim, noise(wx, wy, seed) > 0.42, seed + wi + fl * 9, { balcony: true })
      }
    }
    finishFacade(buf, x0, x0 + fw, baseY, fh, seed)
    drawFlatRoof(buf, x0 - 4, baseY - 296, fw + 8, 74, 24, pal.band, [98, 98, 96], seed + 8)
  } else if (variant === 2) {
    // 2: Torre residencial estreita de 4 andares com brises verticais
    const fw = 136,
      fh = 304,
      x0 = cx - fw * 0.5
    buf.box(x0, baseY - fh, fw, fh, 10, pal.wall, 0, 0.22, 0.82, 18, 0.16, seed)
    for (const fx of [x0, x0 + fw - 7]) buf.box(fx, baseY - fh, 7, fh, 12, pal.band, 0, 0.2, 0.84, 20)
    for (let fl = 1; fl <= 4; fl++) buf.box(x0 - 2, baseY - fl * 75, fw + 4, 4, 13, pal.band, 0, -0.25, 0.88, 20)
    drawHumanDoor(buf, cx, baseY, 46, 72, pal.trim, [54, 58, 62], seed + 1, { glass: true, canopy: true })
    for (let fl = 0; fl < 3; fl++) {
      const wy = baseY - 112 - fl * 75
      for (const dx of [-30, 30]) {
        drawWindow(buf, cx + dx, wy, 28, 30, pal.trim, noise(dx, fl, seed) > 0.38, seed + fl * 11 + dx, { balcony: true })
      }
    }
    finishFacade(buf, x0, x0 + fw, baseY, fh, seed)
    drawFlatRoof(buf, x0 - 3, baseY - 370, fw + 6, 68, 24, pal.band, [92, 96, 100], seed + 9)
  } else if (variant === 3) {
    // 3: Prédio misto de 3 andares (comércio com toldo no térreo + 2 pavimentos residenciais)
    const fw = 216,
      fh = 214,
      x0 = cx - fw * 0.5
    buf.box(x0, baseY - fh, fw, fh, 10, pal.wall, 0, 0.22, 0.82, 18, 0.18, seed)
    drawBrickTexture(buf, x0, baseY - 76, fw, 76, 11, [142, 86, 66], seed + 1)
    drawHumanDoor(buf, cx - 54, baseY, 48, 70, [68, 52, 42], [90, 62, 42], seed + 2, { glass: true })
    // Vitrine comercial ao lado da entrada térrea
    buf.box(cx - 8, baseY - 56, 98, 42, 13, [46, 44, 42], 0, 0.18, 0.66, 20)
    buf.box(cx - 4, baseY - 52, 90, 34, 15, [228, 192, 128], 0, 0.12, 0.92, 190, 0.06, seed + 3)
    // Toldo comercial listrado acima da vitrine e porta
    for (let i = 0; i < 12; i++) {
      const sx = x0 + 6 + i * 17
      buf.box(sx, baseY - 78, 17, 14, 20, i % 2 ? [222, 214, 196] : [52, 98, 86], 0, 0.42, 0.86, 20)
    }
    for (let fl = 0; fl < 2; fl++) {
      const wy = baseY - 114 - fl * 64
      for (let wi = 0; wi < 4; wi++) {
        const wx = x0 + 28 + wi * 53
        drawWindow(buf, wx, wy, 24, 28, pal.trim, noise(wx, fl, seed) > 0.4, seed + wi + fl * 7, { shutters: true })
      }
    }
    finishFacade(buf, x0, x0 + fw, baseY, fh, seed)
    drawClayRoof(buf, x0 - 10, baseY - 284, fw + 20, 74, 26, baseY - 248, [146, 74, 50], [74, 36, 24], seed + 6)
  } else if (variant === 4) {
    // 4: Edifício modernista brasileiro largo com pilotis, brise-soleil e terraço verde
    const fw = 244,
      fh = 224,
      x0 = cx - fw * 0.5
    // Térreo recuado sob pilotis (colunas de concreto + hall envidraçado largo)
    buf.box(x0 + 8, baseY - 76, fw - 16, 76, 9, [132, 134, 130], 0, 0.18, 0.62, 18)
    drawHumanDoor(buf, cx, baseY, 58, 72, [58, 64, 68], [68, 72, 76], seed + 1, { glass: true })
    for (const px of [x0 + 6, x0 + 64, x0 + fw - 72, x0 + fw - 14]) {
      buf.box(px, baseY - 78, 9, 78, 19, [186, 184, 178], 0.12, 0.2, 0.86, 20, 0.14, seed + px)
    }
    // Corpo elevado em 2 pavimentos com janelas em fita e brises
    buf.box(x0, baseY - fh, fw, fh - 76, 11, pal.wall, 0, 0.22, 0.84, 18, 0.12, seed + 2)
    for (let fl = 0; fl < 2; fl++) {
      const fy = baseY - 118 - fl * 68
      buf.box(x0 - 3, fy + 22, fw + 6, 5, 16, pal.band, 0, -0.3, 0.9, 20)
      buf.box(x0 + 14, fy - 12, fw - 28, 30, 14, [54, 62, 68], 0, 0.16, 0.78, 22)
      for (let bi = 0; bi < 6; bi++) {
        const bx = x0 + 18 + bi * 35
        const lit = noise(bi, fl, seed + 4) > 0.44
        buf.box(bx, fy - 9, 30, 24, 15, lit ? [216, 178, 116] : [58, 72, 82], 0, 0.12, 0.9, lit ? 176 : 114, 0.08, seed + bi)
        // Brise vertical fino
        buf.box(bx + 10, fy - 11, 2, 28, 17, [196, 192, 182], 0.2, 0.2, 0.88, 20)
        buf.box(bx + 21, fy - 11, 2, 28, 17, [196, 192, 182], 0.2, 0.2, 0.88, 20)
      }
    }
    finishFacade(buf, x0, x0 + fw, baseY, fh, seed)
    drawFlatRoof(buf, x0 - 4, baseY - 292, fw + 8, 72, 24, pal.band, [106, 106, 102], seed + 7, { garden: true })
  } else if (variant === 5) {
    // 5: Edifício de tijolinho de 4 andares com cobertura recuada
    const fw = 188,
      fh = 278,
      x0 = cx - fw * 0.5
    drawBrickTexture(buf, x0, baseY - fh, fw, fh, 10, pal.wall, seed)
    buf.box(x0, baseY - 76, fw, 76, 11, [142, 134, 126], 0, 0.24, 0.76, 20, 0.2, seed + 1)
    drawHumanDoor(buf, cx, baseY, 48, 72, [68, 60, 56], [90, 58, 40], seed + 2, { double: true, transom: true, canopy: true })
    for (const dx of [-58, 58]) drawWindow(buf, cx + dx, baseY - 40, 24, 26, pal.trim, dx > 0, seed + dx)
    for (let fl = 0; fl < 3; fl++) {
      const wy = baseY - 110 - fl * 66
      for (const dx of [-56, 0, 56]) {
        drawWindow(buf, cx + dx, wy, 26, 28, pal.trim, noise(dx, fl, seed) > 0.4, seed + fl * 13 + dx, { balcony: true })
      }
    }
    finishFacade(buf, x0, x0 + fw, baseY, fh, seed)
    // Cobertura recuada no 4º andar
    const cw = fw - 44
    buf.box(cx - cw * 0.5, baseY - fh - 38, cw, 40, 22, [196, 186, 174], 0, 0.2, 0.86, 18, 0.14, seed + 5)
    for (const dx of [-34, 34]) drawWindow(buf, cx + dx, baseY - fh - 18, 28, 20, pal.trim, true, seed + dx + 80)
    drawFlatRoof(buf, cx - cw * 0.5 - 3, baseY - 360, cw + 6, 48, 26, pal.band, [98, 96, 94], seed + 6, { penthouse: false })
  } else if (variant === 6) {
    // 6: Sobrado comercial de esquina escalonado (2 andares à esquerda + terraço baixo à direita)
    const lx = cx - 94,
      lw = 114,
      lh = 166
    const rx = cx + 18,
      rw = 76,
      rh = 92
    buf.box(lx, baseY - lh, lw, lh, 10, pal.wall, 0, 0.22, 0.82, 18, 0.16, seed)
    buf.box(rx, baseY - rh, rw, rh, 10, [186, 166, 142], 0, 0.22, 0.8, 18, 0.16, seed + 1)
    buf.box(lx - 2, baseY - 82, lw + 4, 5, 13, pal.band, 0, -0.25, 0.88, 20)
    drawHumanDoor(buf, lx + 46, baseY, 46, 70, pal.trim, [92, 62, 40], seed + 2, { glass: true, canopy: true })
    drawWindow(buf, rx + 38, baseY - 46, 36, 32, pal.trim, true, seed + 3)
    drawWindow(buf, lx + 34, baseY - 122, 24, 32, pal.trim, true, seed + 4, { balcony: true })
    drawWindow(buf, lx + 82, baseY - 122, 24, 32, pal.trim, false, seed + 5, { balcony: true })
    finishFacade(buf, lx, rx + rw, baseY, lh, seed)
    drawFlatRoof(buf, rx - 2, baseY - 138, rw + 6, 50, 22, pal.band, [112, 108, 102], seed + 6, { penthouse: false, tank: false, garden: true })
    drawClayRoof(buf, lx - 10, baseY - 234, lw + 20, 72, 26, baseY - 198, [144, 76, 50], [72, 38, 24], seed + 7)
  } else {
    // 7: Bloco residencial em degraus (4 andares à esquerda descendo para 3 andares com jardim à direita)
    const lx = cx - 114,
      lw = 128,
      lh = 276
    const rx = cx + 10,
      rw = 104,
      rh = 208
    buf.box(lx, baseY - lh, lw, lh, 10, pal.wall, 0, 0.22, 0.82, 18, 0.16, seed)
    buf.box(rx, baseY - rh, rw, rh, 9, pal.wall.map((c) => c * 0.94), 0, 0.22, 0.8, 18, 0.16, seed + 1)
    buf.box(lx, baseY - 76, lw + rw - 4, 76, 11, pal.band.map((c) => c * 0.92), 0, 0.24, 0.76, 20, 0.2, seed + 2)
    drawHumanDoor(buf, cx - 22, baseY, 52, 72, pal.trim, [56, 62, 60], seed + 3, { glass: true, canopy: true })
    drawWindow(buf, rx + 58, baseY - 40, 32, 28, pal.trim, true, seed + 4)
    for (let fl = 0; fl < 3; fl++) {
      const wy = baseY - 112 - fl * 66
      drawWindow(buf, lx + 34, wy, 26, 28, pal.trim, noise(fl, 1, seed) > 0.4, seed + fl * 5, { balcony: true })
      drawWindow(buf, lx + 92, wy, 26, 28, pal.trim, noise(fl, 2, seed) > 0.4, seed + fl * 7, { balcony: true })
      if (fl < 2) {
        drawWindow(buf, rx + 54, wy, 36, 28, pal.trim, noise(fl, 3, seed) > 0.35, seed + fl * 11, { balcony: true })
      }
    }
    finishFacade(buf, lx, rx + rw, baseY, lh, seed)
    drawFlatRoof(buf, rx - 2, baseY - 260, rw + 6, 56, 22, pal.band, [98, 104, 98], seed + 8, { penthouse: false, tank: false, garden: true })
    drawFlatRoof(buf, lx - 4, baseY - 340, lw + 8, 68, 26, pal.band, [96, 98, 96], seed + 9)
  }

  return { buf, anchorX: cx / W, anchorY: baseY / H, worldW: W / pxPerWorld, worldH: H / pxPerWorld }
}

function makeKiosk(kind, variant = 0) {
  const isPharmacy = kind === 'farmacia'
  const isShelter = kind === 'abrigo'
  const pxPerWorld = 4.2

  if (isShelter) {
    const W = 176,
      H = 160
    const buf = new PBRCanvas(W, H)
    const cx = W * 0.5,
      baseY = H - 14
    const wood = [116, 82, 54],
      woodDark = [58, 38, 24]
    for (const dir of [-1, 1]) {
      buf.branch(cx + dir * 50, baseY, 4.2, cx + dir * 50, baseY - 78, 3.8, 20, 22, wood, woodDark, 51 + dir, 0.78)
    }
    drawClayRoof(buf, cx - 62, baseY - 114, 124, 52, 28, baseY - 110, [132, 102, 66], [76, 56, 34], 404)
    return { buf, anchorX: cx / W, anchorY: baseY / H, worldW: W / pxPerWorld, worldH: H / pxPerWorld }
  }

  const arch = SHOP_ARCH[kind]?.[variant] ?? { w: 204, h: 186 }
  const W = arch.w,
    H = arch.h
  const buf = new PBRCanvas(W, H)
  const cx = Math.round(W * 0.5),
    baseY = H - 14
  const seed = (isPharmacy ? 511 : 522) + variant * 47
  const fw = W - 44,
    fh = 86,
    x0 = cx - Math.round(fw * 0.5)
  const wood = [116, 82, 54],
    woodDark = [58, 38, 24]

  const wall = isPharmacy
    ? variant % 2
      ? [214, 222, 220]
      : [226, 224, 216]
    : variant % 2
      ? [196, 174, 146]
      : [208, 190, 160]
  buf.box(x0, baseY - fh, fw, fh, 10, wall, 0, 0.22, 0.84, 18, 0.14, seed)

  // Porta real de entrada em escala humana (~42 px = 10 world px de largura!) ao lado da vitrine
  const doorX = variant % 2 ? cx : x0 + fw - 32
  drawHumanDoor(buf, doorX, baseY, 42, 68, woodDark, wood, seed + 2, { glass: true })

  // Vitrine comercial iluminada com produtos visíveis
  const vitrines = variant % 2 ? [[x0 + 10, 56], [x0 + fw - 66, 56]] : [[x0 + 10, fw - 72]]
  for (const [vx, vw] of vitrines) {
    buf.box(vx, baseY - 62, vw, 42, 12, [42, 46, 44], 0, 0.12, 0.42, 18)
    buf.box(vx + 3, baseY - 59, vw - 6, 36, 13, isPharmacy ? [214, 232, 224] : [234, 194, 126], 0, 0.1, 0.92, 196, 0.06, seed + vx)
    const itemCount = Math.max(2, Math.floor((vw - 12) / 13))
    for (let i = 0; i < itemCount; i++) {
      const ix = vx + 10 + i * 13
      const iy = baseY - 26
      if (isPharmacy) {
        buf.box(ix - 3, iy - 11, 6, 10, 16, i % 2 ? [134, 188, 184] : [196, 146, 76], -0.2, 0.1, 0.88, 114)
      } else {
        const cols = [
          [176, 42, 34],
          [204, 116, 28],
          [198, 158, 44],
          [124, 154, 52],
          [72, 34, 84],
        ]
        buf.sphere(ix, iy - 4, 4.6, 4.3, 16, cols[i % cols.length], 0.88, 28)
      }
    }
    buf.box(vx - 1, baseY - 20, vw + 2, 20, 18, wood, 0, 0.28, 0.78, 20, 0.22, seed + 5)
    buf.box(vx - 2, baseY - 23, vw + 4, 4, 19, [152, 110, 70], 0, -0.38, 0.9, 22)
  }

  finishFacade(buf, x0, x0 + fw, baseY, fh, seed)

  // Toldo listrado fosco sobre a entrada e vitrine
  const stripes = 11
  const awnTop = baseY - 94,
    awnBot = baseY - 70
  const stA = isPharmacy ? (variant % 2 ? [42, 116, 98] : [158, 48, 40]) : variant % 2 ? [146, 78, 48] : [36, 88, 112]
  const stB = [224, 214, 194]
  for (let py = Math.floor(awnTop); py <= Math.ceil(awnBot + 4); py++) {
    const v = clamp((py - awnTop) / (awnBot - awnTop), 0, 1)
    const halfW = fw * 0.5 + 2 + v * 5
    for (let px = Math.floor(cx - halfW); px <= Math.ceil(cx + halfW); px++) {
      const u = (px - (cx - halfW)) / (2 * halfW)
      const segF = u * stripes
      const segI = Math.floor(segF)
      const locU = (segF - segI) * 2 - 1
      const scallop = Math.sqrt(Math.max(0, 1 - locU * locU * 0.85)) * 3.5
      if (py > awnBot + scallop) continue
      const col = segI % 2 ? stB : stA
      const weave = fbm2(px * 0.55, py * 0.55, 81 + variant, 2)
      const sh = (0.74 + weave * 0.24) * (py > awnBot ? 0.6 : 1.0)
      buf.plot(px, py, 34 + (1 - v) * 14, col[0] * sh, col[1] * sh, col[2] * sh, 1, locU * 0.32, 0.45, 0.82 + (1 - v) * 0.16, 20)
    }
  }

  if (variant % 2 === 1) {
    drawFlatRoof(buf, x0 - 4, baseY - 156, fw + 8, 66, 38, [168, 158, 144], [108, 104, 98], seed + 9, { penthouse: false, tank: false })
  } else {
    drawClayRoof(buf, x0 - 8, baseY - 154, fw + 16, 66, 40, baseY - 124, isPharmacy ? [138, 66, 48] : [148, 76, 52], [72, 34, 24], seed + 8)
  }

  if (isPharmacy) {
    const my = baseY - 102
    buf.sphere(cx, my + 1, 18, 17, 63, [93, 69, 55], 0.75, 22)
    buf.sphere(cx, my, 16, 15, 68, [238, 234, 222], 0.96, 28, 0, 0, 0.08)
    const crossCol = variant % 2 ? [36, 134, 92] : [172, 38, 32]
    buf.box(cx - 8.5, my - 3.2, 17, 6.4, 74, crossCol, 0, 0.1, 0.96, 28)
    buf.box(cx - 3.2, my - 8.5, 6.4, 17, 74, crossCol, 0, 0.1, 0.96, 28)
  }

  return { buf, anchorX: cx / W, anchorY: baseY / H, worldW: W / pxPerWorld, worldH: H / pxPerWorld }
}

export const FOUNTAIN_FRAMES = 12

function makeFountain(frame) {
  const phase = (frame / FOUNTAIN_FRAMES) * Math.PI * 2
  // Chafariz circular de granito esculpido para praças urbanas
  const W = 128,
    H = 112
  const pxPerWorld = 4.5
  const buf = new PBRCanvas(W, H)
  const cx = W * 0.5,
    cy = H * 0.56
  const rx = 46,
    ry = 34
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const nx = (px - cx) / rx
      const ny = (py - cy) / ry
      const d = Math.hypot(nx, ny)
      // A face vertical da borda se projeta para a frente da bacia.
      if (d > 1.05) {
        const front = Math.hypot(nx, ny - 0.19)
        if (front <= 1.03) {
          const v = 76 + 30 * fbm2(px * 0.25, py * 0.2, 612)
          buf.plot(px, py, 7, v, v - 1, v - 8, 1, nx * 0.75, ny * 0.42, 0.64, 24)
        }
        continue
      }
      const n = fbm2(px * 0.25, py * 0.25, 612, 3)
      if (d > 0.78) {
        // Borda de granito lavrado com musgo/umidade interna
        const rimT = (d - 0.78) / 0.27
        const edge = clamp((1.03 - d) * 16, 0, 1)
        const cut = Math.abs(Math.sin(Math.atan2(ny, nx) * 10))
        const joint = 0.68 + 0.32 * smoothstep(0, 0.23, cut)
        const stone = (148 + (n - 0.5) * 58 - rimT * 22) * joint
        const damp = smoothstep(0.35, 0.0, rimT) * 0.22
        buf.plot(px, py, 14 + (1 - Math.abs(rimT - 0.4)) * 6, stone * (1 - damp), stone * (1 - damp * 0.9), (stone - 4) * (1 - damp * 0.8), edge, nx * 0.55, ny * 0.55, 0.84, 24)
      } else {
        // Ondas circulares irradiam do jato e se cruzam com o retorno na borda.
        const wave = Math.sin(d * 33 - phase + (n - 0.5) * 1.8)
        const rip = (wave + 0.42 * Math.sin(d * 49 + phase + nx * 3)) * 0.14
        const depth = 1 - d / 0.78
        const edge = smoothstep(0, 0.16, depth)
        const foam = (0.5 + 0.5 * Math.cos(phase - d * 33)) ** 8 * (0.6 + n * 0.4)
        const r = 34 + depth * 8 + foam * 23
        const g = 76 + depth * 30 + rip * 32 + foam * 19
        const b = 83 + depth * 26 + rip * 34 + foam * 17
        buf.plot(px, py, 12, r, g, b, 1, nx * rip, ny * rip, 0.55 + 0.36 * edge, 118)
      }
    }
  }
  // Coluna central de granito + espuma clara no topo
  buf.sphere(cx, cy - 8, 12, 10, 22, [144, 142, 136], 0.9, 26, 614, 0.8, 0.25)
  buf.sphere(cx, cy - 16, 7, 5, 28, [168, 166, 160], 0.94, 28, 615, 0.6, 0.2)
  buf.sphere(cx, cy - 20, 4.5, 3.2, 32, [212, 228, 228], 0.98, 96, 0, 0, 0.1)
  return { buf, anchorX: cx / W, anchorY: (cy + ry * 0.45) / H, worldW: W / pxPerWorld, worldH: H / pxPerWorld }
}

function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

function makeBench() {
  const W = 76,
    H = 52
  const pxPerWorld = 4.6
  const buf = new PBRCanvas(W, H)
  const cx = W * 0.5,
    baseY = H - 12
  // Pés e braços de ferro fundido escuro
  for (const s of [-24, 22]) {
    buf.box(cx + s, baseY - 26, 3, 26, 12, [44, 48, 50], 0, 0.2, 0.76, 30)
    buf.box(cx + s - 1, baseY - 2, 6, 3, 13, [62, 60, 55], 0, -0.24, 0.72)
    buf.box(cx + s - 1, baseY - 14, 5, 3, 19, [56, 54, 52], 0, -0.35, 0.88)
  }
  // Ripas de madeira de lei envernizada fosca (encosto + assento)
  for (const [ry, h, ny] of [
    [baseY - 26, 5, 0.1],
    [baseY - 19, 5, 0.15],
    [baseY - 13, 3, -0.35],
    [baseY - 9, 3, -0.45],
  ]) {
    buf.box(cx - 26, ry, 52, h, 16, [126, 86, 54], 0, ny, 0.86, 22, 0.34, ry)
    buf.box(cx - 26, ry + h - 1, 52, 1, 17, [74, 44, 32], 0, 0.42, 0.64)
    for (const dx of [-22, 23]) buf.sphere(cx + dx, ry + 1, 0.9, 0.9, 18, [76, 72, 62], 0.8)
  }
  return { buf, anchorX: cx / W, anchorY: baseY / H, worldW: W / pxPerWorld, worldH: H / pxPerWorld }
}

function makeLamp() {
  // Poste clássico brasileiro de ferro fundido com globo de luz quente à noite
  const W = 56,
    H = 128
  const pxPerWorld = 4.6
  const buf = new PBRCanvas(W, H)
  const cx = W * 0.5,
    baseY = H - 10
  buf.branch(cx, baseY, 4.4, cx, baseY - 16, 2.8, 10, 12, [64, 68, 70], [30, 34, 36], 701, 0.78, 30)
  buf.branch(cx, baseY - 14, 2.3, cx, baseY - 94, 1.8, 12, 16, [58, 64, 66], [28, 32, 34], 702, 0.84, 30)
  // Braço curvo e luminária
  buf.branch(cx, baseY - 92, 1.8, cx + 10, baseY - 96, 1.4, 16, 18, [56, 62, 64], [28, 32, 34], 703, 0.88, 30)
  // Chapéu metálico + globo luminoso emissivo (mat = 248 acende forte ao anoitecer!)
  buf.sphere(cx + 10, baseY - 90, 6.2, 7.2, 22, [252, 222, 152], 1.0, 248, 0, 0, 0.15)
  buf.sphere(cx + 10, baseY - 97, 8.0, 3.6, 26, [44, 48, 50], 0.94, 34, 0, 0, 0.2)
  return { buf, anchorX: cx / W, anchorY: baseY / H, worldW: W / pxPerWorld, worldH: H / pxPerWorld }
}

// =========================================================================
// ROCHAS, FRUTOS FOSCOS NATURAIS, ERVAS SILVESTRES E FAUNA POUSADA/EM VOO
// =========================================================================
function makeRock(composition, variant) {
  const W = 88,
    H = 84
  const pxPerWorld = 4.1
  const buf = new PBRCanvas(W, H)
  const seed = composition * 541 + variant * 131 + 77
  const cx = W * 0.5,
    cy = H * 0.58
  const baseR = 24 + (variant % 3) * 2.4

  const planes = []
  const pCount = composition === 2 ? 12 : 10
  for (let i = 0; i < pCount; i++) {
    const a = (i / pCount) * Math.PI * 2 + (rng(i, 1, seed) - 0.5) * 0.45
    const tilt = 0.25 + rng(i, 2, seed) * 0.65
    planes.push({
      nx: Math.cos(a) * tilt,
      ny: Math.sin(a) * tilt,
      nz: Math.sqrt(Math.max(0.05, 1 - tilt * tilt)),
      d: baseR * (0.72 + rng(i, 3, seed) * 0.34),
    })
  }
  const height = new Float32Array(W * H)
  const ridgeScale = composition === 1 ? 0.15 : composition === 2 ? 0.09 : 0.19
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const dx = px - cx,
        dy = (py - cy) * 1.18
      let h = baseR * 0.88 - Math.hypot(dx, dy) * 0.72
      for (const pl of planes) {
        const planeH = (pl.d - (dx * pl.nx + dy * pl.ny)) / Math.max(0.28, pl.nz)
        h = Math.min(h, planeH)
      }
      const n = fbm2(px * ridgeScale, py * ridgeScale, seed + 17, 3)
      const crag = (0.5 - Math.abs(n - 0.5)) * (composition === 2 ? 3.2 : 6.0)
      height[py * W + px] = h + crag - 2.4
    }
  }
  const palettes = [
    { base: [52, 56, 60], hi: [86, 92, 96], low: [26, 29, 32], mat: 22 },
    { base: [144, 114, 84], hi: [178, 146, 110], low: [92, 68, 46], mat: 18 },
    { base: [194, 198, 202], hi: [232, 236, 240], low: [138, 146, 154], mat: 112 },
    { base: [118, 120, 118], hi: [164, 164, 158], low: [66, 68, 72], mat: 26 },
  ]
  const pal = palettes[composition] ?? palettes[0]
  for (let py = 1; py < H - 1; py++) {
    for (let px = 1; px < W - 1; px++) {
      const h = height[py * W + px]
      if (h <= -0.8) continue
      const alpha = clamp((h + 0.8) * 0.9, 0, 1)
      const gx = (height[py * W + px + 1] - height[py * W + px - 1]) * 0.42
      const gy = (height[(py + 1) * W + px] - height[(py - 1) * W + px]) * 0.42
      const inv = 1 / Math.hypot(gx, gy, 1)
      const nx = clamp(-gx * inv, -0.95, 0.95)
      const ny = clamp(-gy * inv, -0.95, 0.95)
      let m = clamp(0.45 + h / (baseR * 1.15), 0, 1)
      let r = pal.low[0] + (pal.base[0] - pal.low[0]) * m
      let g = pal.low[1] + (pal.base[1] - pal.low[1]) * m
      let b = pal.low[2] + (pal.base[2] - pal.low[2]) * m
      const micro = noise(px, py, seed + 41)
      if (composition === 1) {
        const band = Math.sin(py * 0.45 + px * 0.14 + fbm2(px * 0.1, py * 0.1, seed, 2) * 5) * 0.5 + 0.5
        r *= 0.84 + band * 0.28
        g *= 0.83 + band * 0.25
        b *= 0.81 + band * 0.22
      } else if (composition === 3) {
        const speck = micro > 0.8 ? 28 : micro < 0.18 ? -36 : (micro - 0.5) * 16
        r += speck
        g += speck
        b += speck
      } else {
        const pit = (micro - 0.5) * 14
        r += pit
        g += pit
        b += pit
      }
      const mossNoise = fbm2(px * 0.16, py * 0.16, seed + 99, 2)
      const baseProx = clamp((py - (cy + baseR * 0.15)) / (baseR * 0.55), 0, 1)
      const moss = composition !== 2 ? clamp((mossNoise - 0.52) * 3.0 * baseProx, 0, 0.72) : 0
      if (moss > 0.01) {
        r = r * (1 - moss) + 56 * moss
        g = g * (1 - moss) + 78 * moss
        b = b * (1 - moss) + 38 * moss
      }
      const ao = clamp(0.42 + (h / (baseR * 0.75)) * 0.58, 0.36, 1.0)
      buf.plot(px, py, h + 10, r, g, b, alpha, nx, ny, ao, moss > 0.35 ? 24 : pal.mat)
    }
  }
  return { buf, anchorX: cx / W, anchorY: (cy + baseR * 0.42) / H, worldW: W / pxPerWorld, worldH: H / pxPerWorld }
}

function makeFruit(species, rot) {
  // Frutos foscamente texturizados em escala botânica fiel (~8 a 11 cm reais, nunca bolas de futebol!)
  const W = 44,
    H = 44
  const pxPerWorld = 15.5
  const buf = new PBRCanvas(W, H)
  const cx = W * 0.5,
    cy = H * 0.62
  const r = 10.5

  if (rot) {
    buf.sphere(cx, cy, r * 0.92, r * 0.78, 8, [82, 58, 38], 0.8, 18, 900 + species, 1.8, 0.25)
    buf.branch(cx, cy - r * 0.7, 1.0, cx + 1.5, cy - r * 1.1, 0.7, 14, 15, [64, 48, 32], [38, 28, 18], 71)
    return { buf, anchorX: cx / W, anchorY: (cy + r * 0.65) / H, worldW: W / pxPerWorld, worldH: H / pxPerWorld }
  }

  if (species === 0) {
    // Pitanga: gomos profundos em formato de mini-abóbora vermelho-rubi fosco/acetinado
    for (let g = 0; g < 7; g++) {
      const a = (g / 7) * Math.PI * 2
      const gx = cx + Math.cos(a) * 4.4
      const gy = cy + Math.sin(a) * 3.4
      buf.sphere(gx, gy, 4.9, 4.5, 10 + Math.sin(a) * 1.8, [168, 26, 24], 0.86, 30, 100 + g, 0.4, 0.25)
    }
    buf.sphere(cx, cy - 0.8, 5.0, 4.4, 13, [182, 34, 28], 0.9, 32, 109, 0.35, 0.2)
  } else if (species === 1) {
    // Amora: cacho alongado orgânico de drupéolas roxo-negras foscas
    const berries = [
      [-3.5, -4],
      [0.5, -5.5],
      [4, -3.5],
      [-5, 0.5],
      [-1, 0],
      [2.8, 0.2],
      [5.2, 1.5],
      [-3, 4.8],
      [1, 5.2],
      [3.8, 4.5],
      [-0.5, 7.8],
    ]
    for (let i = 0; i < berries.length; i++) {
      const [bx, by] = berries[i]
      buf.sphere(cx + bx, cy + by - 1, 3.6, 3.6, 10 + i * 0.25, [52, 22, 64], 0.88, 32, 200 + i, 0.3, 0.2)
    }
  } else if (species === 2) {
    // Laranja: casca porosa fosca com textura cítrica natural
    buf.sphere(cx, cy, r, r * 0.94, 10, [202, 108, 24], 0.9, 26, 302, 1.65, 0.25)
  } else if (species === 3) {
    // Manga: formato ovalado assimétrico verde-dourado-avermelhado com pintinhas sutis
    const x0 = Math.floor(cx - r - 2),
      x1 = Math.ceil(cx + r + 2)
    const y0 = Math.floor(cy - r * 1.15 - 2),
      y1 = Math.ceil(cy + r * 1.15 + 2)
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const nx0 = (px - cx) / (r * 0.92)
        const ny0 = (py - cy) / (r * 1.12)
        const d2 = nx0 * nx0 + ny0 * ny0
        if (d2 > 1.04) continue
        const edge = clamp((1.02 - d2) * 5, 0, 1)
        const blush = clamp(0.35 - ny0 * 0.55 - nx0 * 0.3, 0, 1)
        const green = clamp(ny0 * 0.5 + 0.15, 0, 0.45)
        const speck = noise(px, py, 444) > 0.86 ? 0.78 : 1.0
        const rr = (196 + blush * 16 - green * 72) * speck
        const gg = (154 - blush * 64 - green * 14) * speck
        const bb = (44 - blush * 8 + green * 6) * speck
        const nz = Math.sqrt(Math.max(0.05, 1 - Math.min(0.99, d2)))
        buf.plot(px, py, 10 + nz * 3, rr, gg, bb, edge, nx0 * 0.82, ny0 * 0.82, 0.72 + 0.26 * nz, 28)
      }
    }
  } else {
    // Goiaba: verde-sálvia fosca levemente irregular com coroa seca marrom
    buf.sphere(cx, cy, r * 0.92, r * 0.96, 10, [132, 158, 56], 0.9, 24, 505, 0.95, 0.25)
  }

  // Cabinho seco fino e folhinha discreta
  buf.branch(cx, cy - r * 0.78, 0.9, cx + 1.2, cy - r * 1.18, 0.65, 22, 23, [76, 58, 36], [42, 32, 20], 12)
  buf.leaf(cx + 4.8, cy - r * 0.95, 4.4, 1.9, -0.45, 24, [58, 96, 42], 0.12, -0.3, 0.88, 66)

  return { buf, anchorX: cx / W, anchorY: (cy + r * 0.66) / H, worldW: W / pxPerWorld, worldH: H / pxPerWorld }
}

function makeHerb(kind, variant) {
  // Ervas silvestres e flores orgânicas finas e foscas (nunca bolinhas pastéis plásticas!)
  const W = 64,
    H = 64
  const pxPerWorld = 5.4
  const buf = new PBRCanvas(W, H)
  const cx = W * 0.5,
    baseY = H - 10
  const seed = (kind === 'erva' ? 401 : kind === 'muda' ? 501 : 601) + variant * 43
  const blades = kind === 'erva' ? 14 : 8
  for (let i = 0; i < blades; i++) {
    const f = (i / (blades - 1) - 0.5) * 2
    const ang = -Math.PI * 0.5 + f * 0.98 + (rng(i, 1, seed) - 0.5) * 0.34
    const len = (kind === 'erva' ? 18 : 14) * (0.62 + rng(i, 2, seed) * 0.48)
    const tx = cx + Math.cos(ang) * len
    const ty = baseY + Math.sin(ang) * len
    buf.branch(cx + f * 3, baseY, 0.95, tx, ty, 0.45, 6, 10, [62, 86, 40], [32, 48, 22], seed + i, 0.72, 64)
    const leafRgb =
      kind === 'erva'
        ? hslToRgb(106 + rng(i, 3, seed) * 18, 0.28, 0.23 + rng(i, 4, seed) * 0.07)
        : hslToRgb(96 + rng(i, 3, seed) * 14, 0.36, 0.29 + rng(i, 4, seed) * 0.07)
    buf.leaf((cx + tx) * 0.55, (baseY + ty) * 0.55, 5.2, 2.1, ang + (i % 2 ? 0.25 : -0.25), 11 + i * 0.2, leafRgb, f * 0.35, -0.3, 0.82, 66)
    if (kind === 'erva' && i % 3 === 1) {
      // Micro-inflorescências silvestres orgânicas em pétalas pontiagudas foscas
      const flCol = variant % 2 ? [154, 114, 158] : [182, 162, 104]
      for (let p = 0; p < 4; p++) {
        const pa = (p / 4) * Math.PI * 2 + rng(i, p, seed)
        buf.leaf(tx + Math.cos(pa) * 1.6, ty + Math.sin(pa) * 1.4, 2.2, 1.0, pa, 16 + p * 0.2, flCol, 0, -0.2, 0.88, 26, 0.3)
      }
      buf.sphere(tx, ty, 1.0, 1.0, 18, [122, 102, 54], 0.86, 22)
    }
  }
  return { buf, anchorX: cx / W, anchorY: baseY / H, worldW: W / pxPerWorld, worldH: H / pxPerWorld }
}

function makeMureta() {
  const W = 112,
    H = 80
  const pxPerWorld = 5.2
  const buf = new PBRCanvas(W, H)
  const cx = W * 0.5,
    baseY = H - 12
  for (let row = 0; row < 3; row++) {
    const y = baseY - 8 - row * 12
    for (let col = 0; col < 4; col++) {
      const stagger = (row % 2) * 8 - 4
      const x = cx - 30 + col * 20 + stagger
      const tone = 108 + rng(row, col, 61) * 38
      const warm = rng(col, row, 62) * 14
      buf.sphere(x, y, 10.5, 6.8, 10 + row * 4, [tone + warm, tone + warm * 0.7, tone - warm * 0.2], 0.72 + row * 0.1, 22, row * 11 + col, 1.4)
    }
  }
  return { buf, anchorX: cx / W, anchorY: baseY / H, worldW: W / pxPerWorld, worldH: H / pxPerWorld }
}

function makeTronco() {
  const W = 104,
    H = 72
  const pxPerWorld = 4.5
  const buf = new PBRCanvas(W, H)
  const cx = W * 0.5,
    baseY = H - 16
  buf.branch(cx - 27, baseY - 22, 13.0, cx + 25, baseY - 4, 12.5, 10, 14, [106, 76, 48], [48, 32, 20], 33, 0.82, 18)
  const ex = cx + 25,
    ey = baseY - 4
  for (let py = Math.floor(ey - 15); py <= Math.ceil(ey + 15); py++) {
    for (let px = Math.floor(ex - 11); px <= Math.ceil(ex + 11); px++) {
      const nx0 = (px - ex) / 9.0,
        ny0 = (py - ey) / 12.5
      const d2 = nx0 * nx0 + ny0 * ny0
      if (d2 > 1.02) continue
      const ring = Math.sin(Math.sqrt(d2) * 18) * 0.5 + 0.5
      buf.plot(px, py, 28, 166 + ring * 38, 128 + ring * 32, 82 + ring * 22, clamp((1.02 - d2) * 5, 0, 1), 0.76, 0.15, 0.88, 20)
    }
  }
  return { buf, anchorX: cx / W, anchorY: baseY / H, worldW: W / pxPerWorld, worldH: H / pxPerWorld }
}

function makePlaca() {
  const W = 72,
    H = 88
  const pxPerWorld = 4.6
  const buf = new PBRCanvas(W, H)
  const cx = W * 0.5,
    baseY = H - 12
  buf.branch(cx, baseY, 3.8, cx, baseY - 54, 3.4, 8, 10, [104, 74, 46], [52, 36, 22], 91, 0.8)
  buf.box(cx - 26, baseY - 54, 52, 22, 16, [168, 126, 78], 0, 0.15, 0.92, 20, 0.2, 92)
  buf.box(cx - 14, baseY - 44, 26, 3, 18, [56, 38, 24], 0, 0.1, 0.65, 18)
  buf.branch(cx + 4, baseY - 48, 1.8, cx + 13, baseY - 42.5, 1.6, 19, 19, [56, 38, 24], [38, 26, 16], 93, 0.7)
  buf.branch(cx + 4, baseY - 37, 1.8, cx + 13, baseY - 42.5, 1.6, 19, 19, [56, 38, 24], [38, 26, 16], 94, 0.7)
  return { buf, anchorX: cx / W, anchorY: baseY / H, worldW: W / pxPerWorld, worldH: H / pxPerWorld }
}

function makeProp(kind) {
  const W = 60,
    H = 60
  const pxPerWorld = 6.2
  const buf = new PBRCanvas(W, H)
  const cx = W * 0.5,
    baseY = H - 12
  if (kind === 'remedio') {
    buf.box(cx - 10, baseY - 24, 20, 22, 12, [206, 214, 208], -0.2, 0.15, 0.9, 114, 0.08, 14)
    buf.box(cx - 7, baseY - 19, 14, 13, 14, [168, 48, 36], 0, 0.1, 0.9, 32)
    buf.box(cx - 4.5, baseY - 30, 9, 6, 15, [146, 102, 64], 0, -0.2, 0.9, 20)
  } else {
    buf.box(cx - 15, baseY - 20, 30, 18, 12, [138, 96, 58], 0, 0.25, 0.86, 22, 0.22, 18)
    buf.box(cx - 15, baseY - 24, 30, 5, 14, [172, 128, 82], 0, -0.45, 0.94, 24, 0.15, 19)
    buf.box(cx - 2.5, baseY - 24, 5, 22, 16, [192, 164, 114], 0, 0.1, 0.92, 22)
  }
  return { buf, anchorX: cx / W, anchorY: baseY / H, worldW: W / pxPerWorld, worldH: H / pxPerWorld }
}

function makeAnimal(family, frame) {
  const W = 68,
    H = 56
  const pxPerWorld = 15.5
  const buf = new PBRCanvas(W, H)
  const cx = W * 0.5,
    cy = H * 0.62

  if (family === 'ave') {
    if (frame === 'perched') {
      // Ave pousada calmamente (asas recolhidas, patinhas firmes, zero flutuação estática!)
      buf.branch(cx - 2, cy + 4, 1.0, cx - 1, cy - 3, 0.9, 8, 9, [78, 66, 52], [44, 36, 28], 1)
      buf.branch(cx + 4, cy + 4, 1.0, cx + 3, cy - 3, 0.9, 8, 9, [78, 66, 52], [44, 36, 28], 2)
      buf.branch(cx - 9, cy - 6, 3.0, cx - 22, cy - 2, 1.5, 9, 8, [34, 76, 98], [18, 42, 58], 3, 0.82, 28)
      buf.sphere(cx, cy - 8, 12, 7.6, 11, [42, 86, 112], 0.9, 30, 0, 0, 0.2)
      buf.sphere(cx + 3, cy - 6, 9.2, 5.6, 13, [202, 164, 108], 0.92, 28, 0, 0, 0.2)
      // Asa dobrada rente ao corpo
      buf.leaf(cx - 2, cy - 8, 10.5, 4.4, 0.14, 15, [34, 72, 96], 0.1, -0.2, 0.88, 30)
      buf.sphere(cx + 9.5, cy - 15, 6.6, 6.2, 16, [34, 72, 96], 0.94, 30, 0, 0, 0.2)
      buf.sphere(cx + 12, cy - 16.5, 1.8, 1.8, 20, [18, 20, 22], 1.0, 124, 0, 0, 0.2)
      buf.leaf(cx + 17.5, cy - 14.5, 4.4, 1.7, 0.1, 18, [196, 136, 56], 0.2, -0.2, 0.92, 34)
    } else {
      const phase = (frame / 4) * Math.PI * 2
      const flap = Math.sin(phase)
      buf.branch(cx - 10, cy - 8, 3.2, cx - 25, cy - 11 - flap * 2, 1.6, 6, 5, [32, 76, 102], [16, 42, 60], 1, 0.84, 28)
      buf.leaf(cx - 4, cy - 16 - flap * 7, 13, 4.8, -0.45 - flap * 0.62, 7, [38, 88, 118], 0, -0.5, 0.84, 30)
      buf.sphere(cx, cy - 10, 13, 7.6, 10, [38, 86, 114], 0.9, 30, 0, 0, 0.2)
      buf.sphere(cx + 3, cy - 7, 9.6, 5.6, 13, [206, 168, 112], 0.92, 28, 0, 0, 0.2)
      buf.sphere(cx + 11, cy - 15, 6.8, 6.2, 16, [32, 72, 98], 0.94, 30, 0, 0, 0.2)
      buf.sphere(cx + 13.5, cy - 16.5, 1.8, 1.8, 20, [18, 20, 22], 1.0, 124, 0, 0, 0.2)
      buf.leaf(cx + 19.5, cy - 14.5, 4.6, 1.8, 0.1, 18, [198, 138, 54], 0.2, -0.2, 0.92, 34)
      buf.leaf(cx - 2, cy - 11 + flap * 6, 14, 5.2, -0.15 + flap * 0.68, 24, [48, 106, 138], 0.1, -0.4, 0.94, 32)
    }
  } else if (family === 'inseto') {
    const phase = (frame / 4) * Math.PI * 2
    const flap = Math.sin(phase)
    // Borboleta delicada realista em escala natural (sem brilho plástico)
    const wSpread = 0.35 + 0.65 * Math.abs(flap)
    buf.leaf(cx - 4.5, cy - 8, 7.5, 4.6 * wSpread, -0.65 - flap * 0.35, 10, [198, 152, 76], -0.2, -0.3, 0.92, 30, 0.25)
    buf.leaf(cx + 4.5, cy - 8, 7.5, 4.6 * wSpread, 0.65 + flap * 0.35, 10, [206, 164, 88], 0.2, -0.3, 0.92, 30, 0.25)
    buf.sphere(cx, cy - 6, 1.8, 4.8, 15, [48, 38, 28], 0.9, 24, 0, 0, 0.2)
  } else if (family === 'anfibio') {
    const hop = frame % 2 ? 3 : 0
    buf.sphere(cx - 3, cy - 3 - hop, 9.5, 6.0, 10, [62, 104, 42], 0.88, 106, 0, 0, 0.2)
    buf.sphere(cx + 4.5, cy - 6.5 - hop, 6.8, 5.8, 13, [104, 152, 58], 0.92, 110, 0, 0, 0.2)
    buf.sphere(cx + 7.2, cy - 10 - hop, 2.3, 2.3, 17, [196, 162, 56], 0.96, 120, 0, 0, 0.2)
    buf.sphere(cx + 7.8, cy - 10.2 - hop, 1.1, 1.3, 20, [18, 22, 16], 1.0, 124, 0, 0, 0.2)
  } else if (family === 'roedor') {
    const step = frame % 2 ? 2 : -2
    buf.branch(cx - 8, cy - 2, 1.4, cx - 20, cy - 7 + step * 0.5, 0.65, 8, 8, [142, 102, 78], [94, 64, 48], 4, 0.8)
    buf.sphere(cx - 2, cy - 5, 10.5, 6.8, 10, [114, 82, 56], 0.88, 24, 21, 1.0, 0.2)
    buf.sphere(cx + 8, cy - 6, 6.4, 5.2, 14, [148, 112, 80], 0.92, 24, 0, 0, 0.2)
    buf.sphere(cx + 4.5, cy - 12, 3.6, 3.6, 16, [156, 112, 92], 0.92, 22, 0, 0, 0.2)
    buf.sphere(cx + 11, cy - 7, 1.5, 1.5, 19, [20, 18, 16], 1.0, 124, 0, 0, 0.2)
  } else {
    const wig = frame % 2 ? 2.2 : -2.2
    buf.branch(cx - 22, cy + wig, 1.2, cx - 7, cy - 2, 3.2, 8, 10, [76, 98, 48], [44, 58, 28], 7, 0.84, 34)
    buf.sphere(cx, cy - 3, 11.5, 4.2, 11, [92, 116, 54], 0.9, 36, 33, 0.9, 0.2)
    buf.sphere(cx + 11, cy - 4.5 - wig * 0.25, 5.0, 3.8, 15, [128, 148, 66], 0.92, 38, 0, 0, 0.2)
    buf.sphere(cx + 13.5, cy - 5.8 - wig * 0.25, 1.1, 1.2, 19, [18, 22, 16], 1.0, 124, 0, 0, 0.2)
  }

  return { buf, anchorX: cx / W, anchorY: (cy + 4) / H, worldW: W / pxPerWorld, worldH: H / pxPerWorld }
}

export function buildAtlas() {
  // Os canais de material e oclusão são dados, não transparência. Copiar
  // os bytes preserva as normais sem a pré-multiplicação de um canvas 2D.
  const albedo = new Uint8Array(ATLAS_W * ATLAS_H * 4)
  const normal = new Uint8Array(albedo.length)
  const sprites = new Map()
  let curX = PAD,
    curY = PAD,
    rowH = 0

  function pack(key, item) {
    const { buf, anchorX, anchorY, worldW, worldH } = item
    const w = buf.w,
      h = buf.h
    if (curX + w + PAD > ATLAS_W) {
      curX = PAD
      curY += rowH + PAD
      rowH = 0
    }
    if (curY + h + PAD > ATLAS_H) {
      console.warn('Orbe Vivo: atlas cheio ao empacotar', key)
      return
    }
    for (let y = 0; y < h; y++) {
      const start = y * w * 4
      const offset = ((curY + y) * ATLAS_W + curX) * 4
      albedo.set(buf.albedo.subarray(start, start + w * 4), offset)
      normal.set(buf.normal.subarray(start, start + w * 4), offset)
    }
    sprites.set(key, {
      u0: curX / ATLAS_W,
      v0: curY / ATLAS_H,
      u1: (curX + w) / ATLAS_W,
      v1: (curY + h) / ATLAS_H,
      anchorX,
      anchorY,
      worldW,
      worldH,
    })
    curX += w + PAD
    rowH = Math.max(rowH, h)
  }

  // Monta e empacota por altura decrescente para aproveitamento máximo do atlas
  const queued = []
  const queue = (key, item) => queued.push([key, item])

  for (let v = 0; v < BUILDING_ARCH.length; v++) queue(`predio:${v}`, makeBuilding(v))
  for (let v = 0; v < HOUSE_ARCH.length; v++) queue(`casa:${v}`, makeHouse(v))
  for (let v = 0; v < SHOP_ARCH.loja.length; v++) queue(`loja:${v}`, makeKiosk('loja', v))
  for (let v = 0; v < SHOP_ARCH.farmacia.length; v++) queue(`farmacia:${v}`, makeKiosk('farmacia', v))
  queue('abrigo', makeKiosk('abrigo'))
  for (let f = 0; f < FOUNTAIN_FRAMES; f++) queue(`fonte:${f}`, makeFountain(f))
  queue('poste', makeLamp())
  queue('banco', makeBench())
  queue('mureta', makeMureta())
  queue('tronco', makeTronco())
  queue('placa', makePlaca())
  queue('material', makeProp('material'))
  queue('remedio', makeProp('remedio'))

  // Árvores botânicas brasileiras
  for (let stage = 2; stage >= 0; stage--)
    for (let sp = 0; sp < 7; sp++)
      for (let v = 0; v < 2; v++) queue(`arvore:${sp}:${stage}:${v}`, makeTree(sp, stage, v))

  // Rochas
  for (let c = 0; c < 4; c++) for (let v = 0; v < 3; v++) queue(`pedra:${c}:${v}`, makeRock(c, v))

  // Plantas rasteiras e flores silvestres
  for (const kind of ['erva', 'broto', 'muda'])
    for (let v = 0; v < 2; v++) queue(`${kind}:${v}`, makeHerb(kind, v))

  // Frutos foscamente texturizados
  for (let sp = 0; sp < 5; sp++) {
    queue(`fruto:${sp}:0`, makeFruit(sp, false))
    queue(`fruto:${sp}:1`, makeFruit(sp, true))
  }

  // Fauna (incluindo ave pousada + quadros de voo)
  queue('fauna:ave:perched', makeAnimal('ave', 'perched'))
  for (let f = 0; f < 4; f++) {
    queue(`fauna:ave:${f}`, makeAnimal('ave', f))
    queue(`fauna:inseto:${f}`, makeAnimal('inseto', f))
  }
  for (let f = 0; f < 2; f++) {
    queue(`fauna:anfibio:${f}`, makeAnimal('anfibio', f))
    queue(`fauna:roedor:${f}`, makeAnimal('roedor', f))
    queue(`fauna:reptil:${f}`, makeAnimal('reptil', f))
  }

  queued.sort((a, b) => b[1].buf.h - a[1].buf.h || b[1].buf.w - a[1].buf.w)
  for (const [key, item] of queued) pack(key, item)

  return { albedo, normal, sprites, width: ATLAS_W, height: ATLAS_H }
}
