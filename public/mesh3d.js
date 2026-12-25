import { bagLoad, clamp, noise } from './land.js'
import { buildingFloors, buildingFootprint, buildingProfile, buildingSpec, buildingVariant } from './city.js'
import { WALL_THICKNESS, generateFloorPlan } from './floorplan.js'
import { emitCrystalPrism, emitRock3D, MAT_BASALT, MAT_GRANITE, MAT_QUARTZ, MAT_SANDSTONE } from './rocks3d.js'
import { MAT_BARK_FISSURED } from './trees3d.js'
import { emitBackpack3D } from './creature3d.js'

// Motor de geometria 3D procedural esculpida em tempo real para o Orbe Vivo.
// Constrói malhas 3D completas (arquitetura 360°, mobília torneada/esculpida, rochas geológicas,
// fontes, postes ornamentais, bancos curvos, troncos e objetos orgânicos sem caixas genéricas).

export const VERTEX_STRIDE = 13 // pos(3), norm(3), uv(2), color(4), matAo(1)
export const Z_SCALE = 0.88
export const FLOOR_H = 18

// IDs de material interpretados no fragment shader MESH3D_FS (padrão gokayfem PBR + micro-bump):
// 0=reboco, 1=tijolinho, 2=telha, 3=madeira, 4=pedra lavrada, 5=vidro, 6=metal martelado/latão,
// 7=cerâmica/piso, 8=tecido tramado, 9=emissivo, 10=casca fissurada, 11=casca descamante,
// 12=basalto, 13=arenito estratificado, 14=quartzo cristalino, 15=granito com mica, 16=água de chafariz
const MAT = {
  PLASTER: 0,
  BRICK: 1,
  TILE_ROOF: 2,
  WOOD: 3,
  STONE: 4,
  GLASS: 5,
  METAL: 6,
  FLOOR_TILE: 7,
  FABRIC: 8,
  EMISSIVE: 9,
  BASALT: MAT_BASALT,
  SANDSTONE: MAT_SANDSTONE,
  QUARTZ: MAT_QUARTZ,
  GRANITE: MAT_GRANITE,
  WATER_BASIN: 16,
}

export const MESH_TYPES = new Set([
  'casa',
  'predio',
  'loja',
  'farmacia',
  'cabana',
  'comodo',
  'abrigo',
  'parede',
  'mureta',
  'teto',
  'escada_obra',
  'escada_interior',
  'porta_saida',
  'pedra',
  'fonte',
  'tronco',
  'mesa',
  'cadeira',
  'armario',
  'estante',
  'cama',
  'bau',
  'fogao',
  'lareira',
  'sofa',
  'escrivaninha',
  'vaso_planta',
  'bancada',
  'banco',
  'poste',
  'placa',
  'luminaria',
  'escultura',
  'bloco_pedra',
  'tabua_madeira',
  'graveto',
  'fibra_vegetal',
  'argila',
  'tijolo',
  'ferro',
  'vidro',
  'tecido',
  'quartzo',
  'farinha',
  'mel',
  'grao',
  'especiaria',
  'refeicao',
  'livro',
  'vela',
  'fruto',
  'mala',
])

export class MeshBatch {
  constructor(maxVerts = 120000) {
    this.maxVerts = maxVerts
    this.data = new Float32Array(maxVerts * VERTEX_STRIDE)
    this.count = 0
  }

  reset() {
    this.count = 0
  }

  vert(x, y, z, nx, ny, nz, u, v, r, g, b, a, mat, ao) {
    if (this.count >= this.maxVerts) return
    const o = this.count * VERTEX_STRIDE
    const d = this.data
    d[o] = x
    d[o + 1] = y
    d[o + 2] = z
    d[o + 3] = nx
    d[o + 4] = ny
    d[o + 5] = nz
    d[o + 6] = u
    d[o + 7] = v
    d[o + 8] = r
    d[o + 9] = g
    d[o + 10] = b
    d[o + 11] = a
    d[o + 12] = mat + clamp(ao, 0.05, 0.99) * 0.99 // empacota mat (inteiro) + ao (fração 0..0.99)
    this.count++
  }

  tri(p0, p1, p2, n, uv0, uv1, uv2, col, mat, ao = 0.9) {
    this.triAO(p0, p1, p2, n, uv0, uv1, uv2, col, mat, ao, ao, ao)
  }

  triAO(p0, p1, p2, n, uv0, uv1, uv2, col, mat, ao0 = 0.9, ao1 = ao0, ao2 = ao0) {
    if (this.count + 3 > this.maxVerts) return
    const [r, g, b, a = 1] = col
    this.vert(p0[0], p0[1], p0[2], n[0], n[1], n[2], uv0[0], uv0[1], r, g, b, a, mat, ao0)
    this.vert(p1[0], p1[1], p1[2], n[0], n[1], n[2], uv1[0], uv1[1], r, g, b, a, mat, ao1)
    this.vert(p2[0], p2[1], p2[2], n[0], n[1], n[2], uv2[0], uv2[1], r, g, b, a, mat, ao2)
  }

  // Emite uma água plana de telhado (triângulo ou trapézio) com UVs planares ortonormais
  // no espaço real do mundo (u paralelo ao beiral, v subindo perpendicularmente pela água).
  // Garante derivada UV constante entre triângulos — ZERO distorção diagonal em "Z"!
  roofSlope(verts, col, mat = MAT.TILE_ROOF, aoEave = 0.78, aoRidge = 0.98) {
    const p0 = verts[0],
      p1 = verts[1]
    const topRef = verts[verts.length - 1]
    const e1x = p1[0] - p0[0],
      e1y = p1[1] - p0[1],
      e1z = p1[2] - p0[2]
    const e2x = topRef[0] - p0[0],
      e2y = topRef[1] - p0[1],
      e2z = topRef[2] - p0[2]
    let nx = e1y * e2z - e1z * e2y,
      ny = e1z * e2x - e1x * e2z,
      nz = e1x * e2y - e1y * e2x
    if (nz < 0) {
      nx = -nx
      ny = -ny
      nz = -nz
    }
    const nLen = Math.hypot(nx, ny, nz) || 1
    const n = [nx / nLen, ny / nLen, nz / nLen]

    // Base ortonormal (uHat ao longo do beiral p0->p1, vHat subindo a água ortogonal ao beiral)
    const uLen = Math.hypot(e1x, e1y, e1z) || 1
    const ux = e1x / uLen,
      uy = e1y / uLen,
      uz = e1z / uLen
    let vx = n[1] * uz - n[2] * uy,
      vy = n[2] * ux - n[0] * uz,
      vz = n[0] * uy - n[1] * ux
    if (vx * e2x + vy * e2y + vz * e2z < 0) {
      vx = -vx
      vy = -vy
      vz = -vz
    }
    const vLen = Math.hypot(vx, vy, vz) || 1
    vx /= vLen
    vy /= vLen
    vz /= vLen

    const projectUV = (p) => {
      const dx = p[0] - p0[0],
        dy = p[1] - p0[1],
        dz = p[2] - p0[2]
      return [dx * ux + dy * uy + dz * uz, dx * vx + dy * vy + dz * vz]
    }

    if (verts.length === 3) {
      const p2 = verts[2]
      this.triAO(p0, p1, p2, n, projectUV(p0), projectUV(p1), projectUV(p2), col, mat, aoEave, aoEave, aoRidge)
    } else {
      const p2 = verts[2],
        p3 = verts[3]
      const uv0 = projectUV(p0),
        uv1 = projectUV(p1),
        uv2 = projectUV(p2),
        uv3 = projectUV(p3)
      this.triAO(p0, p1, p2, n, uv0, uv1, uv2, col, mat, aoEave, aoEave, aoRidge)
      this.triAO(p0, p2, p3, n, uv0, uv2, uv3, col, mat, aoEave, aoRidge, aoRidge)
    }
  }

  quad(p0, p1, p2, p3, n, uScale, vScale, col, mat, ao0 = 0.9, ao1 = ao0) {
    if (this.count + 6 > this.maxVerts) return
    const [r, g, b, a = 1] = col
    this.vert(p0[0], p0[1], p0[2], n[0], n[1], n[2], 0, 0, r, g, b, a, mat, ao0)
    this.vert(p1[0], p1[1], p1[2], n[0], n[1], n[2], uScale, 0, r, g, b, a, mat, ao0)
    this.vert(p2[0], p2[1], p2[2], n[0], n[1], n[2], uScale, vScale, r, g, b, a, mat, ao1)
    this.vert(p0[0], p0[1], p0[2], n[0], n[1], n[2], 0, 0, r, g, b, a, mat, ao0)
    this.vert(p2[0], p2[1], p2[2], n[0], n[1], n[2], uScale, vScale, r, g, b, a, mat, ao1)
    this.vert(p3[0], p3[1], p3[2], n[0], n[1], n[2], 0, vScale, r, g, b, a, mat, ao1)
  }

  // Paralelepípedo 3D completo com 5 faces (ou 6) e AO mais escuro na base
  box(x0, y0, z0, x1, y1, z1, col, mat = MAT.PLASTER, opts = {}) {
    const w = Math.abs(x1 - x0),
      d = Math.abs(y1 - y0),
      h = Math.abs(z1 - z0)
    const aoBot = opts.aoBot ?? 0.62
    const aoTop = opts.aoTop ?? 0.96
    const topCol = opts.topCol ?? col
    const sideCol = opts.sideCol ?? col

    // Topo (+Z)
    if (opts.top !== false) {
      this.quad(
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z1],
        [0, 0, 1],
        w,
        d,
        topCol,
        opts.topMat ?? mat,
        aoTop,
        aoTop,
      )
    }
    // Sul (+Y)
    if (opts.south !== false) {
      this.quad(
        [x0, y1, z0],
        [x1, y1, z0],
        [x1, y1, z1],
        [x0, y1, z1],
        [0, 1, 0],
        w,
        h,
        sideCol,
        mat,
        aoBot,
        aoTop,
      )
    }
    // Norte (-Y)
    if (opts.north !== false) {
      this.quad(
        [x1, y0, z0],
        [x0, y0, z0],
        [x0, y0, z1],
        [x1, y0, z1],
        [0, -1, 0],
        w,
        h,
        sideCol,
        mat,
        aoBot,
        aoTop,
      )
    }
    // Leste (+X)
    if (opts.east !== false) {
      this.quad(
        [x1, y1, z0],
        [x1, y0, z0],
        [x1, y0, z1],
        [x1, y1, z1],
        [1, 0, 0],
        d,
        h,
        sideCol,
        mat,
        aoBot,
        aoTop,
      )
    }
    // Oeste (-X)
    if (opts.west !== false) {
      this.quad(
        [x0, y0, z0],
        [x0, y1, z0],
        [x0, y1, z1],
        [x0, y0, z1],
        [-1, 0, 0],
        d,
        h,
        sideCol,
        mat,
        aoBot,
        aoTop,
      )
    }
  }

  // Telhado 3D de 4 águas (hipped roof) com UVs planares retas (ZERO "Z"), cumeeira alinhada ao maior eixo e espigões 3D!
  hippedRoof(x0, y0, x1, y1, z0, ridgeH, col, mat = MAT.TILE_ROOF) {
    const w = x1 - x0,
      d = y1 - y0
    const mx = (x0 + x1) * 0.5,
      my = (y0 + y1) * 0.5
    const z1 = z0 + ridgeH
    const ridgeCol = [
      clamp(col[0] * 1.06, 0, 1),
      clamp(col[1] * 1.05, 0, 1),
      clamp(col[2] * 1.04, 0, 1),
      1,
    ]
    const fasciaCol = [col[0] * 0.62, col[1] * 0.62, col[2] * 0.62, 1]

    // Testeiras finas de beiral dando espessura real sob a borda do telhado
    this.box(x0, y0, z0 - 0.52, x1, y1, z0, fasciaCol, MAT.WOOD, { top: false, aoBot: 0.55, aoTop: 0.72 })

    const sw = [x0, y1, z0],
      se = [x1, y1, z0],
      nw = [x0, y0, z0],
      ne = [x1, y0, z0]

    if (Math.abs(w - d) < 1.5) {
      // Telhado piramidal limpo de 4 águas perfeitas em planta quadrada
      const apex = [mx, my, z1]
      this.roofSlope([sw, se, apex], col, mat)
      this.roofSlope([ne, nw, apex], col, mat)
      this.roofSlope([nw, sw, apex], col, mat)
      this.roofSlope([se, ne, apex], col, mat)
      for (const c of [sw, se, nw, ne]) {
        this.cylinder([c[0], c[1], z0 + 0.12], [mx, my, z1 + 0.16], 0.48, 0.42, 6, ridgeCol, mat, { capEnds: true })
      }
      this.dome(mx, my, z1 + 0.05, 0.58, 0.58, 0.48, 7, 3, ridgeCol, mat)
      return
    }

    if (w > d) {
      // Cumeeira Leste-Oeste (águas de inclinação equilibrada!)
      const inset = Math.min(d * 0.48, w * 0.44)
      const rW = [x0 + inset, my, z1]
      const rE = [x1 - inset, my, z1]
      this.roofSlope([sw, se, rE, rW], col, mat)
      this.roofSlope([ne, nw, rW, rE], col, mat)
      this.roofSlope([nw, sw, rW], col, mat)
      this.roofSlope([se, ne, rE], col, mat)
      // 4 espigões diagonais + cumeeira central cilíndrica arredondada!
      this.cylinder([sw[0], sw[1], z0 + 0.12], [rW[0], rW[1], z1 + 0.16], 0.48, 0.44, 6, ridgeCol, mat, { capEnds: true })
      this.cylinder([nw[0], nw[1], z0 + 0.12], [rW[0], rW[1], z1 + 0.16], 0.48, 0.44, 6, ridgeCol, mat, { capEnds: true })
      this.cylinder([se[0], se[1], z0 + 0.12], [rE[0], rE[1], z1 + 0.16], 0.48, 0.44, 6, ridgeCol, mat, { capEnds: true })
      this.cylinder([ne[0], ne[1], z0 + 0.12], [rE[0], rE[1], z1 + 0.16], 0.48, 0.44, 6, ridgeCol, mat, { capEnds: true })
      this.cylinder([rW[0] - 0.3, my, z1 + 0.2], [rE[0] + 0.3, my, z1 + 0.2], 0.56, 0.56, 7, ridgeCol, mat, { capEnds: true })
    } else {
      // Cumeeira Norte-Sul para lotes estreitos e profundos
      const inset = Math.min(w * 0.48, d * 0.44)
      const rN = [mx, y0 + inset, z1]
      const rS = [mx, y1 - inset, z1]
      this.roofSlope([nw, sw, rS, rN], col, mat)
      this.roofSlope([se, ne, rN, rS], col, mat)
      this.roofSlope([ne, nw, rN], col, mat)
      this.roofSlope([sw, se, rS], col, mat)
      this.cylinder([nw[0], nw[1], z0 + 0.12], [rN[0], rN[1], z1 + 0.16], 0.48, 0.44, 6, ridgeCol, mat, { capEnds: true })
      this.cylinder([ne[0], ne[1], z0 + 0.12], [rN[0], rN[1], z1 + 0.16], 0.48, 0.44, 6, ridgeCol, mat, { capEnds: true })
      this.cylinder([sw[0], sw[1], z0 + 0.12], [rS[0], rS[1], z1 + 0.16], 0.48, 0.44, 6, ridgeCol, mat, { capEnds: true })
      this.cylinder([se[0], se[1], z0 + 0.12], [rS[0], rS[1], z1 + 0.16], 0.48, 0.44, 6, ridgeCol, mat, { capEnds: true })
      this.cylinder([mx, rN[1] - 0.3, z1 + 0.2], [mx, rS[1] + 0.3, z1 + 0.2], 0.56, 0.56, 7, ridgeCol, mat, { capEnds: true })
    }
  }

  // Telhado 3D de 2 águas com empenas triangulares, UVs planares exatas e cumeeira torneada
  gableRoof(x0, y0, x1, y1, z0, ridgeH, wallCol, roofCol, mat = MAT.TILE_ROOF) {
    const mx = (x0 + x1) * 0.5
    const w = x1 - x0
    const z1 = z0 + ridgeH
    const ov = 2.0
    const ridgeCol = [
      clamp(roofCol[0] * 1.06, 0, 1),
      clamp(roofCol[1] * 1.05, 0, 1),
      clamp(roofCol[2] * 1.04, 0, 1),
      1,
    ]

    // Empena sul e empena norte
    this.tri([x0, y1, z0], [x1, y1, z0], [mx, y1, z1], [0, 1, 0], [0, 0], [w, 0], [w * 0.5, ridgeH], wallCol, MAT.PLASTER, 0.88)
    this.tri([x1, y0, z0], [x0, y0, z0], [mx, y0, z1], [0, -1, 0], [0, 0], [w, 0], [w * 0.5, ridgeH], wallCol, MAT.PLASTER, 0.86)
    // Águas oeste e leste com beiral e UVs planares ortonormais exatas
    this.roofSlope(
      [
        [x0 - ov, y0 - ov, z0 - 0.8],
        [x0 - ov, y1 + ov, z0 - 0.8],
        [mx, y1 + ov, z1 + 0.6],
        [mx, y0 - ov, z1 + 0.6],
      ],
      roofCol,
      mat,
      0.8,
      0.98,
    )
    this.roofSlope(
      [
        [x1 + ov, y1 + ov, z0 - 0.8],
        [x1 + ov, y0 - ov, z0 - 0.8],
        [mx, y0 - ov, z1 + 0.6],
        [mx, y1 + ov, z1 + 0.6],
      ],
      roofCol,
      mat,
      0.8,
      0.98,
    )
    // Cumeeira central arredondada cobrindo a junção das duas águas
    this.cylinder([mx, y0 - ov - 0.15, z1 + 0.72], [mx, y1 + ov + 0.15, z1 + 0.72], 0.56, 0.56, 7, ridgeCol, mat, { capEnds: true })
  }

  // Telhado plano 3D com solário realista (caixa d'água cilíndrica torneada, casa de máquinas,
  // pergolado de madeira, espreguiçadeiras, guarda-sol + mesa, vasos de plantas, painéis solares e HVAC!)
  flatRoof(x0, y0, x1, y1, z0, parapetCol, roofCol, seed, opts = {}) {
    const ph = 3.2
    const t = 1.8
    const w = x1 - x0,
      d = y1 - y0
    const isOffice = opts.usage === 'escritorio'
    const isSolarium = Boolean(opts.garden || opts.solarium)
    const deckCol = isSolarium && !isOffice ? rgb(146, 108, 72) : roofCol
    const deckMat = isSolarium && !isOffice ? MAT.WOOD : MAT.STONE
    // Laje central / deck de madeira em solários residenciais
    this.box(x0 + t, y0 + t, z0, x1 - t, y1 - t, z0 + 1.0, deckCol, deckMat, { aoBot: 0.72, aoTop: 0.86 })
    // 4 muretas de platibanda com rufo chanfrado no topo
    const capCol = rgb(132, 128, 122)
    this.beveledBox(x0, y0, z0, x1, y0 + t, z0 + ph, 0.25, parapetCol, MAT.PLASTER, { topCol: capCol })
    this.beveledBox(x0, y1 - t, z0, x1, y1, z0 + ph, 0.25, parapetCol, MAT.PLASTER, { topCol: capCol })
    this.beveledBox(x0, y0 + t, z0, x0 + t, y1 - t, z0 + ph, 0.25, parapetCol, MAT.PLASTER, { topCol: capCol })
    this.beveledBox(x1 - t, y0 + t, z0, x1, y1 - t, z0 + ph, 0.25, parapetCol, MAT.PLASTER, { topCol: capCol })

    const ix0 = x0 + t + 1.0,
      ix1 = x1 - t - 1.0
    const iy0 = y0 + t + 1.0,
      iy1 = y1 - t - 1.0
    const iron = rgb(52, 56, 62)
    const wood = rgb(138, 96, 58)
    const woodDark = rgb(84, 54, 34)
    const terra = rgb(164, 84, 56)
    const leafCol = rgb(48, 104, 42)
    const leafLight = rgb(72, 132, 54)

    // 1. Casa de máquinas / saída de escada com laje de proteção, porta metálica e veneziana
    if (opts.penthouse !== false && w > 34 && d > 22) {
      const px0 = ix0 + 1.2,
        px1 = px0 + 11.5
      const py0 = iy0 + 0.8,
        py1 = py0 + 8.6
      this.box(px0, py0, z0 + 1, px1, py1, z0 + 7.2, parapetCol, MAT.PLASTER)
      this.beveledBox(px0 - 0.8, py0 - 0.8, z0 + 7.2, px1 + 0.8, py1 + 0.8, z0 + 8.1, 0.25, capCol, MAT.STONE)
      // Porta metálica voltada para o solário (+Y) + grade de ventilação
      this.box(px0 + 3.2, py1 - 0.1, z0 + 1.1, px0 + 7.6, py1 + 0.35, z0 + 6.4, rgb(76, 82, 88), MAT.METAL)
      this.box(px1 - 0.1, py0 + 2.2, z0 + 4.4, px1 + 0.35, py0 + 6.2, z0 + 6.2, iron, MAT.METAL)
    }

    // 2. Caixa d'água cilíndrica torneada elevada sobre tripé metálico (substitui o bloco azul genérico!)
    if (opts.tank !== false && w > 32) {
      const tx = ix1 - 4.8,
        ty = iy0 + 4.6
      for (const [dx, dy] of [[-2.1, -2.1], [2.1, -2.1], [-2.1, 2.1], [2.1, 2.1]])
        this.cylinder([tx + dx, ty + dy, z0 + 1], [tx + dx * 0.82, ty + dy * 0.82, z0 + 3.0], 0.3, 0.26, 5, iron, MAT.METAL)
      this.lathe(
        tx,
        ty,
        z0 + 2.8,
        [[3.1, 0], [3.35, 0.6], [3.25, 3.8], [3.45, 4.1], [2.6, 5.1], [0.8, 5.5]],
        10,
        rgb(62, 114, 152),
        MAT.METAL,
      )
    }

    // 3. Cobertura corporativa (escritório): painéis solares inclinados + unidades HVAC com ventilador circular!
    if (isOffice && w > 32 && d > 22) {
      // 2 fileiras de painéis fotovoltaicos inclinados em estruturas metálicas
      for (const rowY of [iy1 - 10.5, iy1 - 4.2]) {
        for (const px of [ix0 + 4.5, ix0 + 14.5, ix0 + 24.5]) {
          if (px + 7.5 > ix1 - 1.5) continue
          this.cylinder([px + 1, rowY - 1.5, z0 + 1], [px + 1, rowY - 1.5, z0 + 3.4], 0.22, 0.22, 5, iron, MAT.METAL)
          this.cylinder([px + 6, rowY - 1.5, z0 + 1], [px + 6, rowY - 1.5, z0 + 3.4], 0.22, 0.22, 5, iron, MAT.METAL)
          this.quad(
            [px, rowY + 1.8, z0 + 1.7],
            [px + 7.2, rowY + 1.8, z0 + 1.7],
            [px + 7.2, rowY - 1.8, z0 + 3.9],
            [px, rowY - 1.8, z0 + 3.9],
            [0, 0.52, 0.85],
            7.2,
            4.2,
            rgb(26, 48, 86),
            MAT.GLASS,
            0.88,
            0.98,
          )
        }
      }
      // Unidade condensadora HVAC esculpida com grade circular no topo
      const hx = ix1 - 7.5,
        hy = iy1 - 5.2
      this.beveledBox(hx - 3.0, hy - 2.2, z0 + 1, hx + 3.0, hy + 2.2, z0 + 4.4, 0.22, rgb(172, 174, 170), MAT.METAL)
      this.lathe(hx - 1.2, hy, z0 + 4.4, [[1.35, 0], [1.28, 0.35]], 8, rgb(42, 46, 52), MAT.METAL)
      this.lathe(hx + 1.4, hy, z0 + 4.4, [[1.15, 0], [1.08, 0.35]], 8, rgb(42, 46, 52), MAT.METAL)
    }

    // 4. Solário residencial / terraço gourmet: pergolado, guarda-sol com mesa, espreguiçadeiras e vasos!
    if (isSolarium && !isOffice && w > 30 && d > 20) {
      // Guarda-sol hexagonal colorido + mesa redonda de terraço no setor Sul-Leste
      const ux = ix1 - 8.2,
        uy = iy1 - 7.4
      this.lathe(ux, uy, z0 + 1, [[1.3, 0], [0.4, 0.5], [0.35, 3.6], [2.4, 3.7], [2.4, 4.1]], 9, wood, MAT.WOOD)
      this.cylinder([ux, uy, z0 + 1], [ux, uy, z0 + 10.6], 0.26, 0.22, 6, rgb(196, 162, 84), MAT.METAL)
      const umbCol = noise(seed, 3, 19) < 0.5 ? rgb(186, 78, 56) : rgb(52, 118, 128)
      this.lathe(ux, uy, z0 + 8.6, [[5.4, 0], [3.6, 1.3], [1.4, 2.0], [0.18, 2.3]], 8, umbCol, MAT.FABRIC, {
        flat: true,
        capTop: false,
      })

      // 2 espreguiçadeiras reclinadas de madeira com colchonete de tecido listrado!
      const loungerCol = rgb(228, 222, 206)
      for (let i = 0; i < 2; i++) {
        const lx = ix0 + 4.2 + i * 7.2
        const ly = iy1 - 6.8
        if (lx + 3.2 > ux - 4.2) continue
        this.beveledBox(lx - 2.1, ly - 3.6, z0 + 1.5, lx + 2.1, ly + 3.6, z0 + 2.3, 0.16, wood, MAT.WOOD)
        this.beveledBox(lx - 1.85, ly - 1.2, z0 + 2.3, lx + 1.85, ly + 3.4, z0 + 3.0, 0.22, loungerCol, MAT.FABRIC)
        // Encosto reclinado inclinado!
        this.quad(
          [lx - 1.85, ly - 1.2, z0 + 2.95],
          [lx + 1.85, ly - 1.2, z0 + 2.95],
          [lx + 1.85, ly - 3.7, z0 + 4.65],
          [lx - 1.85, ly - 3.7, z0 + 4.65],
          [0, 0.56, 0.83],
          3.7,
          3.0,
          loungerCol,
          MAT.FABRIC,
          0.9,
          0.98,
        )
      }

      // Pergolado ripado de madeira sobre o canto Oeste (em prédios largos com jardim!)
      if (opts.garden && w >= 42) {
        const px0 = ix0 + 1.2,
          px1 = ix0 + 14.2
        const py0 = iy1 - 12.2,
          py1 = iy1 - 1.4
        for (const [cx, cy] of [[px0, py0], [px1, py0], [px0, py1], [px1, py1]])
          this.cylinder([cx, cy, z0 + 1], [cx, cy, z0 + 9.2], 0.42, 0.38, 6, woodDark, MAT.WOOD)
        this.box(px0 - 0.4, py0 - 0.4, z0 + 8.8, px1 + 0.4, py0 + 0.4, z0 + 9.5, woodDark, MAT.WOOD)
        this.box(px0 - 0.4, py1 - 0.4, z0 + 8.8, px1 + 0.4, py1 + 0.4, z0 + 9.5, woodDark, MAT.WOOD)
        for (let b = 0; b <= 5; b++) {
          const bx = px0 + ((px1 - px0) * b) / 5
          this.box(bx - 0.24, py0 - 0.5, z0 + 9.4, bx + 0.24, py1 + 0.5, z0 + 9.9, wood, MAT.WOOD)
        }
      }

      // Vasos cerâmicos torneados com arbustos tropicais esculpidos nos cantos!
      const planters = [
        [ix0 + 2.4, iy1 - 2.4],
        [ix1 - 2.4, iy1 - 2.4],
        [ix1 - 2.4, iy0 + 11.2],
      ]
      for (const [px, py] of planters) {
        if (py > iy1 - 1.5 || py < iy0 + 1.5) continue
        this.lathe(px, py, z0 + 1, [[1.15, 0], [1.62, 1.8], [1.76, 2.2], [1.45, 2.25]], 8, terra, MAT.FLOOR_TILE, {
          topCol: rgb(62, 46, 34),
        })
        this.dome(px, py, z0 + 3.0, 2.0, 1.9, 2.2, 7, 3, leafCol, MAT.FABRIC)
        this.dome(px + 0.6, py - 0.4, z0 + 4.1, 1.3, 1.2, 1.4, 6, 2, leafLight, MAT.FABRIC)
      }
    }
  }

  // Superfície de revolução 3D (torneamento): jarros, cúpulas de abajur, chafariz, pés torneados, pratos, sacos!
  lathe(cx, cy, zBase, profile, segs, col, mat, opts = {}) {
    const { rxScale = 1, ryScale = 1, yaw = 0, flat = false, capTop = true, capBot = false, aoBot = 0.62, aoTop = 0.96 } = opts
    const nRings = profile.length
    if (nRings < 2 || segs < 3) return
    const [cr, cg, cb, ca = 1] = col
    const cyaw = Math.cos(yaw),
      syaw = Math.sin(yaw)
    const zMin = profile[0][1],
      zMax = profile[nRings - 1][1]
    const zSpan = Math.max(0.01, zMax - zMin)

    const rings = []
    const rNorms = []
    for (let k = 0; k < nRings; k++) {
      const [rk, zk] = profile[k]
      const prev = profile[Math.max(0, k - 1)]
      const next = profile[Math.min(nRings - 1, k + 1)]
      const dr = next[0] - prev[0]
      const dz = next[1] - prev[1]
      const nLen = Math.hypot(dz, -dr) || 1
      const nr = dz / nLen,
        nz = -dr / nLen
      const ring = []
      const rN = []
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2
        const ca0 = Math.cos(a),
          sa0 = Math.sin(a)
        const lx = ca0 * rk * rxScale
        const ly = sa0 * rk * ryScale
        ring.push([cx + lx * cyaw - ly * syaw, cy + lx * syaw + ly * cyaw, zBase + zk])
        const nxL = (ca0 / Math.max(0.1, rxScale)) * nr
        const nyL = (sa0 / Math.max(0.1, ryScale)) * nr
        const nl = Math.hypot(nxL, nyL, nz) || 1
        rN.push([(nxL * cyaw - nyL * syaw) / nl, (nxL * syaw + nyL * cyaw) / nl, nz / nl])
      }
      rings.push(ring)
      rNorms.push(rN)
    }

    for (let k = 0; k < nRings - 1; k++) {
      const t0 = clamp((profile[k][1] - zMin) / zSpan, 0, 1)
      const t1 = clamp((profile[k + 1][1] - zMin) / zSpan, 0, 1)
      const ao0 = aoBot + (aoTop - aoBot) * t0
      const ao1 = aoBot + (aoTop - aoBot) * t1
      const v0 = profile[k][1],
        v1 = profile[k + 1][1]
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs
        const p0 = rings[k][i],
          p1 = rings[k][j],
          p2 = rings[k + 1][j],
          p3 = rings[k + 1][i]
        const u0 = (i / segs) * 6.28 * Math.max(0.4, (profile[k][0] + profile[k + 1][0]) * 0.5)
        const u1 = ((i + 1) / segs) * 6.28 * Math.max(0.4, (profile[k][0] + profile[k + 1][0]) * 0.5)
        if (flat) {
          const ux = p1[0] - p0[0],
            uy = p1[1] - p0[1],
            uz = p1[2] - p0[2]
          const vx = p3[0] - p0[0],
            vy = p3[1] - p0[1],
            vz = p3[2] - p0[2]
          let nx = uy * vz - uz * vy,
            ny = uz * vx - ux * vz,
            nz = ux * vy - uy * vx
          const nl = Math.hypot(nx, ny, nz) || 1
          const fn = [nx / nl, ny / nl, nz / nl]
          this.quad(p0, p1, p2, p3, fn, u1 - u0, Math.abs(v1 - v0), col, mat, ao0, ao1)
        } else {
          const n0 = rNorms[k][i],
            n1 = rNorms[k][j],
            n2 = rNorms[k + 1][j],
            n3 = rNorms[k + 1][i]
          if (this.count + 6 > this.maxVerts) return
          this.vert(p0[0], p0[1], p0[2], n0[0], n0[1], n0[2], u0, v0, cr, cg, cb, ca, mat, ao0)
          this.vert(p1[0], p1[1], p1[2], n1[0], n1[1], n1[2], u1, v0, cr, cg, cb, ca, mat, ao0)
          this.vert(p2[0], p2[1], p2[2], n2[0], n2[1], n2[2], u1, v1, cr, cg, cb, ca, mat, ao1)
          this.vert(p0[0], p0[1], p0[2], n0[0], n0[1], n0[2], u0, v0, cr, cg, cb, ca, mat, ao0)
          this.vert(p2[0], p2[1], p2[2], n2[0], n2[1], n2[2], u1, v1, cr, cg, cb, ca, mat, ao1)
          this.vert(p3[0], p3[1], p3[2], n3[0], n3[1], n3[2], u0, v1, cr, cg, cb, ca, mat, ao1)
        }
      }
    }

    if (capTop && profile[nRings - 1][0] > 0.08) {
      const topR = rings[nRings - 1]
      const tc = [cx, cy, zBase + profile[nRings - 1][1]]
      const topCol = opts.topCol ?? col
      const topMat = opts.topMat ?? mat
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs
        const pA = topR[i],
          pB = topR[j]
        this.tri(pA, pB, tc, [0, 0, 1], [pA[0] - cx, pA[1] - cy], [pB[0] - cx, pB[1] - cy], [0, 0], topCol, topMat, aoTop)
      }
    }
    if (capBot && profile[0][0] > 0.08) {
      const botR = rings[0]
      const bc = [cx, cy, zBase + profile[0][1]]
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs
        this.tri(botR[j], botR[i], bc, [0, 0, -1], [0, 0], [1, 0], [0.5, 1], col, mat, aoBot)
      }
    }
  }

  // Cilindro / tubo cônico 3D entre dois pontos arbitrários (troncos, hastes curvas, balaústres, chaminés!)
  cylinder(p0, p1, r0, r1, segs, col, mat, opts = {}) {
    const dx = p1[0] - p0[0],
      dy = p1[1] - p0[1],
      dz = p1[2] - p0[2]
    const len = Math.hypot(dx, dy, dz)
    if (len < 0.01) return
    const dir = [dx / len, dy / len, dz / len]
    const up = Math.abs(dir[2]) < 0.92 ? [0, 0, 1] : [1, 0, 0]
    const ux = dir[1] * up[2] - dir[2] * up[1],
      uy = dir[2] * up[0] - dir[0] * up[2],
      uz = dir[0] * up[1] - dir[1] * up[0]
    const ul = Math.hypot(ux, uy, uz) || 1
    const u = [ux / ul, uy / ul, uz / ul]
    const v = [
      dir[1] * u[2] - dir[2] * u[1],
      dir[2] * u[0] - dir[0] * u[2],
      dir[0] * u[1] - dir[1] * u[0],
    ]
    const [cr, cg, cb, ca = 1] = col
    const ao0 = opts.ao0 ?? 0.68,
      ao1 = opts.ao1 ?? 0.94
    const ring0 = [],
      ring1 = [],
      norms = []
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2
      const ca0 = Math.cos(a),
        sa0 = Math.sin(a)
      const nx = u[0] * ca0 + v[0] * sa0
      const ny = u[1] * ca0 + v[1] * sa0
      const nz = u[2] * ca0 + v[2] * sa0
      norms.push([nx, ny, nz])
      ring0.push([p0[0] + nx * r0, p0[1] + ny * r0, p0[2] + nz * r0])
      ring1.push([p1[0] + nx * r1, p1[1] + ny * r1, p1[2] + nz * r1])
    }
    const perim = Math.PI * (r0 + r1)
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs
      const u0 = (i / segs) * perim,
        u1 = ((i + 1) / segs) * perim
      if (this.count + 6 > this.maxVerts) return
      const a0 = ring0[i],
        a1 = ring0[j],
        b1 = ring1[j],
        b0 = ring1[i]
      const ni = norms[i],
        nj = norms[j]
      this.vert(a0[0], a0[1], a0[2], ni[0], ni[1], ni[2], u0, 0, cr, cg, cb, ca, mat, ao0)
      this.vert(a1[0], a1[1], a1[2], nj[0], nj[1], nj[2], u1, 0, cr, cg, cb, ca, mat, ao0)
      this.vert(b1[0], b1[1], b1[2], nj[0], nj[1], nj[2], u1, len, cr, cg, cb, ca, mat, ao1)
      this.vert(a0[0], a0[1], a0[2], ni[0], ni[1], ni[2], u0, 0, cr, cg, cb, ca, mat, ao0)
      this.vert(b1[0], b1[1], b1[2], nj[0], nj[1], nj[2], u1, len, cr, cg, cb, ca, mat, ao1)
      this.vert(b0[0], b0[1], b0[2], ni[0], ni[1], ni[2], u0, len, cr, cg, cb, ca, mat, ao1)
    }
    if (opts.capEnds) {
      const capCol = opts.capCol ?? col
      const capMat = opts.capMat ?? mat
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs
        if (r1 > 0.06) this.tri(ring1[i], ring1[j], p1, dir, [0, 0], [1, 0], [0.5, 1], capCol, capMat, ao1)
        if (r0 > 0.06)
          this.tri(ring0[j], ring0[i], p0, [-dir[0], -dir[1], -dir[2]], [0, 0], [1, 0], [0.5, 1], capCol, capMat, ao0)
      }
    }
  }

  // Cúpula elipsoidal macia (travesseiros fofos, almofadas, tortas, bolos, montículos de argila, maçãs!)
  dome(cx, cy, zBase, rx, ry, rz, segs, rings, col, mat, opts = {}) {
    const prof = []
    for (let k = 0; k <= rings; k++) {
      const phi = (k / rings) * (Math.PI * 0.5)
      prof.push([Math.max(0.02, Math.cos(phi)), Math.sin(phi) * rz])
    }
    this.lathe(cx, cy, zBase, prof, segs, col, mat, {
      rxScale: rx,
      ryScale: ry,
      yaw: opts.yaw ?? 0,
      capTop: false,
      aoBot: opts.aoBot ?? 0.68,
      aoTop: opts.aoTop ?? 0.98,
    })
  }

  // Bloco com topo chanfrado em 45° (pega brilho realista nas quinas em vez de cubo de aresta dura!)
  beveledBox(x0, y0, z0, x1, y1, z1, bevel, col, mat, opts = {}) {
    const b = Math.min(bevel, Math.abs(x1 - x0) * 0.25, Math.abs(y1 - y0) * 0.25, Math.abs(z1 - z0) * 0.35)
    if (b < 0.04) {
      this.box(x0, y0, z0, x1, y1, z1, col, mat, opts)
      return
    }
    const zMid = z1 - b
    this.box(x0, y0, z0, x1, y1, zMid, col, mat, { ...opts, top: false })
    const topCol = opts.topCol ?? col
    const topMat = opts.topMat ?? mat
    // Tampo superior recuado pelo chanfro
    this.quad(
      [x0 + b, y0 + b, z1],
      [x1 - b, y0 + b, z1],
      [x1 - b, y1 - b, z1],
      [x0 + b, y1 - b, z1],
      [0, 0, 1],
      Math.abs(x1 - x0) - b * 2,
      Math.abs(y1 - y0) - b * 2,
      topCol,
      topMat,
      0.95,
      0.98,
    )
    const s = 0.7071
    // 4 chanfros inclinados em 45°
    this.quad([x0, y1, zMid], [x1, y1, zMid], [x1 - b, y1 - b, z1], [x0 + b, y1 - b, z1], [0, s, s], Math.abs(x1 - x0), b * 1.4, col, mat, 0.88, 0.96)
    this.quad([x1, y0, zMid], [x0, y0, zMid], [x0 + b, y0 + b, z1], [x1 - b, y0 + b, z1], [0, -s, s], Math.abs(x1 - x0), b * 1.4, col, mat, 0.86, 0.95)
    this.quad([x1, y1, zMid], [x1, y0, zMid], [x1 - b, y0 + b, z1], [x1 - b, y1 - b, z1], [s, 0, s], Math.abs(y1 - y0), b * 1.4, col, mat, 0.88, 0.96)
    this.quad([x0, y0, zMid], [x0, y1, zMid], [x0 + b, y1 - b, z1], [x0 + b, y0 + b, z1], [-s, 0, s], Math.abs(y1 - y0), b * 1.4, col, mat, 0.86, 0.95)
  }
}

const rgb = (r, g, b, a = 1) => [Math.pow(r / 255, 2.2), Math.pow(g / 255, 2.2), Math.pow(b / 255, 2.2), a]

const HOUSE_PALETTES = [
  { wall: rgb(212, 198, 174), roof: rgb(156, 76, 46), trim: rgb(104, 74, 52), style: 'gable', floors: 1 },
  { wall: rgb(206, 188, 158), roof: rgb(168, 92, 52), trim: rgb(96, 68, 46), style: 'veranda', floors: 1 },
  { wall: rgb(188, 150, 134), roof: rgb(134, 62, 42), trim: rgb(124, 114, 100), style: 'lshape', floors: 1 },
  { wall: rgb(198, 194, 186), roof: rgb(144, 142, 136), trim: rgb(62, 66, 70), style: 'modern', floors: 1 },
  { wall: rgb(164, 180, 176), roof: rgb(148, 78, 54), trim: rgb(72, 88, 92), style: 'hipped', floors: 2 },
  { wall: rgb(168, 96, 72), roof: rgb(92, 82, 76), trim: rgb(84, 62, 46), style: 'brick', floors: 1 },
  { wall: rgb(152, 166, 184), roof: rgb(76, 84, 94), trim: rgb(212, 208, 198), style: 'hipped', floors: 2 },
  { wall: rgb(196, 162, 114), roof: rgb(162, 82, 44), trim: rgb(92, 66, 46), style: 'hipped', floors: 1 },
  { wall: rgb(206, 198, 182), roof: rgb(84, 90, 86), trim: rgb(86, 62, 42), style: 'stonebase', floors: 1 },
  { wall: rgb(212, 184, 156), roof: rgb(174, 152, 132), trim: rgb(92, 74, 62), style: 'modern', floors: 1 },
  { wall: rgb(198, 184, 154), roof: rgb(142, 68, 46), trim: rgb(96, 70, 50), style: 'duplex', floors: 1 },
  { wall: rgb(198, 180, 146), roof: rgb(134, 92, 54), trim: rgb(96, 68, 44), style: 'crafted', floors: 1 },
]

const BLDG_PALETTES = [
  { wall: rgb(188, 164, 128), band: rgb(146, 122, 92), trim: rgb(74, 62, 50), roof: 'hipped', floors: 2 },
  { wall: rgb(178, 172, 160), band: rgb(132, 128, 120), trim: rgb(62, 68, 70), roof: 'flat', floors: 3 },
  { wall: rgb(152, 162, 166), band: rgb(108, 118, 124), trim: rgb(54, 62, 68), roof: 'flat', floors: 4 },
  { wall: rgb(182, 152, 128), band: rgb(138, 110, 90), trim: rgb(68, 56, 48), roof: 'hipped', floors: 3, awning: rgb(52, 98, 86) },
  { wall: rgb(204, 200, 190), band: rgb(142, 142, 136), trim: rgb(56, 64, 68), roof: 'garden', floors: 3 },
  { wall: rgb(164, 96, 74), band: rgb(132, 118, 108), trim: rgb(58, 54, 52), roof: 'flat', floors: 4, brick: true },
  { wall: rgb(194, 178, 154), band: rgb(148, 134, 114), trim: rgb(70, 64, 56), roof: 'hipped', floors: 2 },
  { wall: rgb(168, 174, 166), band: rgb(122, 128, 122), trim: rgb(58, 66, 62), roof: 'garden', floors: 4 },
]

function floorColor(mat) {
  if (mat === 'ceramica') return [rgb(206, 202, 192), MAT.FLOOR_TILE]
  if (mat === 'pedra') return [rgb(142, 138, 130), MAT.STONE]
  if (mat === 'taco') return [rgb(156, 110, 66), MAT.WOOD]
  return [rgb(138, 96, 58), MAT.WOOD]
}

// =========================================================================
// MOBÍLIA 3D ORIENTADA, ESCADAS ARQUITETÔNICAS REAIS E DETALHES DE INTERIOR
// =========================================================================

// Converte ponto local (ox, oy, oz, facing: +Y = frente, ±X = largura) para coordenadas do mundo 3D
function localToWorld(ox, oy, oz, facing, lx, ly, lz) {
  if (facing === 'N') return [ox - lx, oy - ly, oz + lz]
  if (facing === 'E') return [ox + ly, oy - lx, oz + lz]
  if (facing === 'W') return [ox - ly, oy + lx, oz + lz]
  return [ox + lx, oy + ly, oz + lz]
}

function facingYaw(facing = 'S') {
  if (facing === 'N') return Math.PI
  if (facing === 'E') return -Math.PI * 0.5
  if (facing === 'W') return Math.PI * 0.5
  return 0
}

// Rotaciona uma caixa em coordenadas locais (+Y = frente, -Y = costas/parede, ±X = largura)
// para o espaço do mundo conforme `facing` ('S' | 'N' | 'E' | 'W').
function emitOrientedBox(batch, ox, oy, oz, facing, lx0, ly0, lz0, lx1, ly1, lz1, col, mat, opts = {}) {
  const f = facing || 'S'
  let x0, y0, x1, y1
  let o2 = opts
  if (f === 'N') {
    x0 = ox - lx1
    x1 = ox - lx0
    y0 = oy - ly1
    y1 = oy - ly0
    if (opts.front === false) o2 = { ...opts, north: false }
  } else if (f === 'E') {
    x0 = ox + ly0
    x1 = ox + ly1
    y0 = oy - lx1
    y1 = oy - lx0
    if (opts.front === false) o2 = { ...opts, east: false }
  } else if (f === 'W') {
    x0 = ox - ly1
    x1 = ox - ly0
    y0 = oy + lx0
    y1 = oy + lx1
    if (opts.front === false) o2 = { ...opts, west: false }
  } else {
    x0 = ox + lx0
    x1 = ox + lx1
    y0 = oy + ly0
    y1 = oy + ly1
    if (opts.front === false) o2 = { ...opts, south: false }
  }
  if (opts.bevel) batch.beveledBox(x0, y0, oz + lz0, x1, y1, oz + lz1, opts.bevel, col, mat, o2)
  else batch.box(x0, y0, oz + lz0, x1, y1, oz + lz1, col, mat, o2)
}

// Tampa abobadada curva (baú de madeira arqueado, encostos curvos) em coordenadas locais de `facing`
function emitOrientedArch(batch, ox, oy, oz, facing, lx0, lx1, ly0, ly1, lz0, archH, segs, col, mat) {
  const ym = (ly0 + ly1) * 0.5
  const ry = Math.abs(ly1 - ly0) * 0.5
  const ptsA = [],
    ptsB = []
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI
    const ly = ym - Math.cos(a) * ry
    const lz = lz0 + Math.sin(a) * archH
    ptsA.push(localToWorld(ox, oy, oz, facing, lx0, ly, lz))
    ptsB.push(localToWorld(ox, oy, oz, facing, lx1, ly, lz))
  }
  for (let i = 0; i < segs; i++) {
    const p0 = ptsA[i],
      p1 = ptsB[i],
      p2 = ptsB[i + 1],
      p3 = ptsA[i + 1]
    const ux = p1[0] - p0[0],
      uy = p1[1] - p0[1],
      uz = p1[2] - p0[2]
    const vx = p3[0] - p0[0],
      vy = p3[1] - p0[1],
      vz = p3[2] - p0[2]
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx
    if (nz < 0) {
      nx = -nx
      ny = -ny
      nz = -nz
    }
    const nl = Math.hypot(nx, ny, nz) || 1
    batch.quad(p0, p1, p2, p3, [nx / nl, ny / nl, nz / nl], Math.abs(lx1 - lx0), ry * 0.6, col, mat, 0.84, 0.96)
  }
  // Tampas semicirculares nas duas pontas do arco
  const cA = localToWorld(ox, oy, oz, facing, lx0, ym, lz0)
  const cB = localToWorld(ox, oy, oz, facing, lx1, ym, lz0)
  const nA = localToWorld(0, 0, 0, facing, -1, 0, 0)
  const nB = localToWorld(0, 0, 0, facing, 1, 0, 0)
  for (let i = 0; i < segs; i++) {
    batch.tri(ptsA[i], ptsA[i + 1], cA, nA, [0, 0], [1, 0], [0.5, 1], col, mat, 0.85)
    batch.tri(ptsB[i + 1], ptsB[i], cB, nB, [0, 0], [1, 0], [0.5, 1], col, mat, 0.85)
  }
}

// Emite uma viga inclinada 3D real (longarinas e corrimão diagonal de escada!)
function emitSlopedRailX(batch, x0, z0, x1, z1, y0, y1, thickZ, col, mat) {
  const dx = x1 - x0,
    dz = z1 - z0
  const len = Math.hypot(dx, dz) || 1
  const nx = -dz / len,
    nz = dx / len
  const nTop = nz >= 0 ? [nx, 0, nz] : [-nx, 0, -nz]
  const w = Math.abs(y1 - y0)
  // Face superior inclinada
  batch.quad([x0, y0, z0 + thickZ], [x1, y0, z1 + thickZ], [x1, y1, z1 + thickZ], [x0, y1, z0 + thickZ], nTop, len, w, col, mat, 0.92, 0.96)
  // Face inferior inclinada
  batch.quad([x0, y1, z0], [x1, y1, z1], [x1, y0, z1], [x0, y0, z0], [-nTop[0], 0, -nTop[2]], len, w, col, mat, 0.62, 0.68)
  // Lateral Sul (+Y)
  batch.quad([x0, y1, z0], [x1, y1, z1], [x1, y1, z1 + thickZ], [x0, y1, z0 + thickZ], [0, 1, 0], len, thickZ, col, mat, 0.78, 0.90)
  // Lateral Norte (-Y)
  batch.quad([x1, y0, z1], [x0, y0, z0], [x0, y0, z0 + thickZ], [x1, y0, z1 + thickZ], [0, -1, 0], len, thickZ, col, mat, 0.72, 0.85)
}

// Emite laje de piso 3D com recorte retangular real de poço de escada (sem cobrir o lance abaixo!)
function emitFloorSlabWithHole(batch, x0, y0, x1, y1, z0, z1, hole, col, mat) {
  if (!hole) {
    batch.box(x0, y0, z0, x1, y1, z1, col, mat, { aoBot: 0.78, aoTop: 0.92 })
    return
  }
  const hx0 = Math.max(x0, hole.x0),
    hx1 = Math.min(x1, hole.x1)
  const hy0 = Math.max(y0, hole.y0),
    hy1 = Math.min(y1, hole.y1)
  if (hx1 <= hx0 + 0.5 || hy1 <= hy0 + 0.5) {
    batch.box(x0, y0, z0, x1, y1, z1, col, mat, { aoBot: 0.78, aoTop: 0.92 })
    return
  }
  // Faixa a Oeste do poço
  if (hx0 > x0 + 0.2) batch.box(x0, y0, z0, hx0, y1, z1, col, mat, { aoBot: 0.78, aoTop: 0.92 })
  // Faixa a Leste do poço
  if (x1 > hx1 + 0.2) batch.box(hx1, y0, z0, x1, y1, z1, col, mat, { aoBot: 0.78, aoTop: 0.92 })
  // Faixa ao Norte do poço (entre hx0 e hx1)
  if (hy0 > y0 + 0.2) batch.box(hx0, y0, z0, hx1, hy0, z1, col, mat, { aoBot: 0.78, aoTop: 0.92 })
  // Faixa ao Sul do poço (entre hx0 e hx1)
  if (y1 > hy1 + 0.2) batch.box(hx0, hy1, z0, hx1, y1, z1, col, mat, { aoBot: 0.78, aoTop: 0.92 })
  // Moldura/testeira de madeira contornando a abertura da laje
  const trim = rgb(92, 62, 38)
  batch.box(hx0 - 0.35, hy1 - 0.15, z0 - 0.1, hx1 + 0.2, hy1 + 0.45, z1 + 0.15, trim, MAT.WOOD)
  batch.box(hx0 - 0.45, hy0, z0 - 0.1, hx0 + 0.1, hy1 + 0.45, z1 + 0.15, trim, MAT.WOOD)
}

// Escada arquitetônica 3D real com corpo estrutural sólido (nunca oca vista por trás!),
// 10 degraus finos com bocel, longarinas diagonais, balaústres e guarda-corpo limpo no topo.
function emitArchitecturalStaircase3D(batch, o, zBase) {
  const wood = rgb(148, 104, 62)
  const woodLight = rgb(168, 122, 76)
  const woodDark = rgb(86, 56, 34)
  const riserCol = rgb(198, 188, 170)
  const spandrelCol = rgb(126, 86, 52)
  const x0 = o.x - 6.2,
    x1 = o.x + 6.2
  const y0 = o.y - 3.0,
    y1 = o.y + 3.0

  // 1) ÚLTIMO ANDAR (`down && !up`): abertura real na laje + guarda-corpo de proteção
  //    ao longo da borda Sul aberta (deixando a chegada a Oeste livre para desembarque!)
  //    JAMAIS desenha um segundo lance subindo para o vazio!
  if (o.down && !o.up) {
    const railY = y1 + 0.15
    const postH = 5.4
    // Pilares torneados de canto com esfera de arremate (sem blocos quadrados pontiagudos!)
    batch.cylinder([x0, railY, zBase], [x0, railY, zBase + postH + 0.3], 0.42, 0.38, 8, woodDark, MAT.WOOD)
    batch.dome(x0, railY, zBase + postH + 0.25, 0.48, 0.48, 0.48, 8, 3, wood, MAT.WOOD)
    batch.cylinder([x1, railY, zBase], [x1, railY, zBase + postH + 0.3], 0.42, 0.38, 8, woodDark, MAT.WOOD)
    batch.dome(x1, railY, zBase + postH + 0.25, 0.48, 0.48, 0.48, 8, 3, wood, MAT.WOOD)
    // Barra inferior e corrimão superior contínuo cilíndrico/chanfrado
    batch.beveledBox(x0, railY - 0.24, zBase + 0.3, x1, railY + 0.24, zBase + 0.85, 0.1, woodDark, MAT.WOOD)
    batch.cylinder([x0 - 0.35, railY, zBase + postH - 0.05], [x1 + 0.35, railY, zBase + postH - 0.05], 0.34, 0.34, 8, woodLight, MAT.WOOD, { capEnds: true })
    // Balaústres cilíndricos verticais espaçados uniformemente
    const posts = 7
    for (let i = 1; i < posts; i++) {
      const bx = x0 + ((x1 - x0) * i) / posts
      batch.cylinder([bx, railY, zBase + 0.85], [bx, railY, zBase + postH - 0.3], 0.16, 0.15, 6, woodDark, MAT.WOOD)
    }
    return
  }

  if (!o.up) return

  // 2) Lance real subindo do pavimento atual (zBase) até o pavimento superior (zBase + FLOOR_H - 0.15)
  //    Todos os lances sobem no mesmo sentido ('W': Leste -> Oeste), empilhando limpo sem cruzamento!
  const steps = 10
  const climbWest = o.climbDir !== 'E'
  const runTotal = x1 - x0
  const stepRun = runTotal / steps
  const totalRise = FLOOR_H - 0.15
  const stepRise = totalRise / steps
  const startX = climbWest ? x1 : x0
  const dir = climbWest ? -1 : 1
  const solidCarriage = !o.down // No térreo, fecha o triângulo sob a escada em painel sólido de madeira!

  for (let i = 0; i < steps; i++) {
    const sxA = startX + dir * i * stepRun
    const sxB = startX + dir * (i + 1) * stepRun
    const bx0 = Math.min(sxA, sxB)
    const bx1 = Math.max(sxA, sxB)
    const zBot = zBase + i * stepRise
    const zTop = zBase + (i + 1) * stepRise

    // Corpo estrutural sólido sob cada degrau (garante leitura impecável por trás em +45° / 135°!)
    const underZ = solidCarriage ? zBase : Math.max(zBase, zBot - 1.6)
    batch.box(bx0 + 0.05, y0 + 0.32, underZ, bx1 - 0.05, y1 - 0.32, zTop - 0.56, spandrelCol, MAT.WOOD, {
      aoBot: 0.56,
      aoTop: 0.84,
    })

    // Espelho frontal claro contrastando contra o piso escuro de madeira
    const rX0 = climbWest ? bx1 - 0.28 : bx0
    const rX1 = climbWest ? bx1 : bx0 + 0.28
    batch.box(rX0, y0 + 0.28, zBot, rX1, y1 - 0.28, zTop - 0.56, riserCol, MAT.PLASTER)

    // Piso fino de madeira nobre com bocel (aba frontal saliente)
    const nose = 0.22
    batch.box(
      bx0 - (climbWest ? 0 : nose),
      y0 + 0.2,
      zTop - 0.58,
      bx1 + (climbWest ? nose : 0),
      y1 - 0.2,
      zTop,
      woodLight,
      MAT.WOOD,
    )
  }

  // Longarinas diagonais robustas nas duas laterais dos degraus (suporte estrutural visível em 360°)
  const strStartX = startX
  const strEndX = startX + dir * runTotal
  emitSlopedRailX(batch, strStartX, zBase, strEndX, zBase + totalRise - 0.9, y1 - 0.42, y1 + 0.06, 1.45, woodDark, MAT.WOOD)
  emitSlopedRailX(batch, strStartX, zBase, strEndX, zBase + totalRise - 0.9, y0 - 0.06, y0 + 0.42, 1.45, woodDark, MAT.WOOD)

  // Corrimão inclinado contínuo + pilares + balaústres na lateral Sul aberta,
  // arrematado rente ao plano de corte (zBase + FLOOR_H) sem sobrar acima das paredes!
  const railH = 4.6
  const topRailZ = zBase + FLOOR_H - 0.5
  batch.box(strStartX - 0.36, y1 - 0.44, zBase, strStartX + 0.36, y1 + 0.22, zBase + railH + 0.35, woodDark, MAT.WOOD)
  batch.box(strEndX - 0.36, y1 - 0.44, zBase + totalRise - 2.2, strEndX + 0.36, y1 + 0.22, topRailZ + 0.45, woodDark, MAT.WOOD)
  emitSlopedRailX(batch, strStartX, zBase + railH, strEndX, topRailZ, y1 - 0.36, y1 + 0.18, 0.55, wood, MAT.WOOD)
  for (let i = 1; i < steps; i += 2) {
    const frac = (i + 0.5) / steps
    const bx = strStartX + dir * runTotal * frac
    const bz0 = zBase + totalRise * frac
    const bz1 = zBase + railH + (topRailZ - (zBase + railH)) * frac
    if (bz1 > bz0 + 0.5) {
      batch.box(bx - 0.16, y1 - 0.28, bz0, bx + 0.16, y1 + 0.08, bz1, woodDark, MAT.WOOD)
    }
  }
}

function emitInteriorDecor3D(batch, floorData, x0, y0, x1, y1, z0, wt, hN, hW, hE, hS, doorX, doorW, hasStairs) {
  const baseCol = rgb(98, 68, 44)
  // Rodapés contínuos em madeira nas paredes internas
  batch.box(x0 + wt, y0 + wt, z0 + 0.9, x1 - wt, y0 + wt + 0.26, z0 + 2.1, baseCol, MAT.WOOD)
  batch.box(x0 + wt, y0 + wt, z0 + 0.9, x0 + wt + 0.26, y1 - wt, z0 + 2.1, baseCol, MAT.WOOD)
  batch.box(x1 - wt - 0.26, y0 + wt, z0 + 0.9, x1 - wt, y1 - wt, z0 + 2.1, baseCol, MAT.WOOD)
  if (doorX != null) {
    batch.box(x0 + wt, y1 - wt - 0.26, z0 + 0.9, doorX - doorW * 0.5, y1 - wt, z0 + 2.1, baseCol, MAT.WOOD)
    batch.box(doorX + doorW * 0.5, y1 - wt - 0.26, z0 + 0.9, x1 - wt, y1 - wt, z0 + 2.1, baseCol, MAT.WOOD)
  } else {
    batch.box(x0 + wt, y1 - wt - 0.26, z0 + 0.9, x1 - wt, y1 - wt, z0 + 2.1, baseCol, MAT.WOOD)
  }

  // Janelas internas unificadas vindas da planta baixa validada (ZERO conflito com quadros ou armários!)
  const sillCol = rgb(116, 84, 54)
  const dayPane = rgb(168, 206, 224)
  if (floorData?.windows) {
    for (const win of floorData.windows) {
      const hw = win.w * 0.5
      const zBot = z0 + win.z - win.h * 0.5
      const zTop = z0 + win.z + win.h * 0.5
      const zMid = (zBot + zTop) * 0.5
      if (win.wall === 'N' && hN === FLOOR_H) {
        const yw = y0 + wt
        batch.beveledBox(win.x - hw - 0.35, yw, zBot - 0.65, win.x + hw + 0.35, yw + 0.68, zBot, 0.14, sillCol, MAT.WOOD)
        batch.beveledBox(win.x - hw, yw, zBot, win.x + hw, yw + 0.36, zTop, 0.1, sillCol, MAT.WOOD)
        batch.quad([win.x - hw + 0.45, yw + 0.39, zBot + 0.4], [win.x + hw - 0.45, yw + 0.39, zBot + 0.4], [win.x + hw - 0.45, yw + 0.39, zTop - 0.4], [win.x - hw + 0.45, yw + 0.39, zTop - 0.4], [0, 1, 0], win.w - 0.9, win.h - 0.8, dayPane, MAT.GLASS, 0.95, 0.98)
        batch.box(win.x - 0.14, yw + 0.36, zBot + 0.35, win.x + 0.14, yw + 0.52, zTop - 0.35, sillCol, MAT.WOOD)
        batch.box(win.x - hw + 0.35, yw + 0.36, zMid - 0.14, win.x + hw - 0.35, yw + 0.52, zMid + 0.14, sillCol, MAT.WOOD)
      } else if (win.wall === 'W' && hW === FLOOR_H) {
        const xw = x0 + wt
        batch.beveledBox(xw, win.y - hw - 0.35, zBot - 0.65, xw + 0.68, win.y + hw + 0.35, zBot, 0.14, sillCol, MAT.WOOD)
        batch.beveledBox(xw, win.y - hw, zBot, xw + 0.36, win.y + hw, zTop, 0.1, sillCol, MAT.WOOD)
        batch.quad([xw + 0.39, win.y + hw - 0.45, zBot + 0.4], [xw + 0.39, win.y - hw + 0.45, zBot + 0.4], [xw + 0.39, win.y - hw + 0.45, zTop - 0.4], [xw + 0.39, win.y + hw - 0.45, zTop - 0.4], [1, 0, 0], win.w - 0.9, win.h - 0.8, dayPane, MAT.GLASS, 0.95, 0.98)
        batch.box(xw + 0.36, win.y - 0.14, zBot + 0.35, xw + 0.52, win.y + 0.14, zTop - 0.35, sillCol, MAT.WOOD)
        batch.box(xw + 0.36, win.y - hw + 0.35, zMid - 0.14, xw + 0.52, win.y + hw - 0.35, zMid + 0.14, sillCol, MAT.WOOD)
      } else if (win.wall === 'E' && hE === FLOOR_H) {
        const xw = x1 - wt
        batch.beveledBox(xw - 0.68, win.y - hw - 0.35, zBot - 0.65, xw, win.y + hw + 0.35, zBot, 0.14, sillCol, MAT.WOOD)
        batch.beveledBox(xw - 0.36, win.y - hw, zBot, xw, win.y + hw, zTop, 0.1, sillCol, MAT.WOOD)
        batch.quad([xw - 0.39, win.y - hw + 0.45, zBot + 0.4], [xw - 0.39, win.y + hw - 0.45, zBot + 0.4], [xw - 0.39, win.y + hw - 0.45, zTop - 0.4], [xw - 0.39, win.y - hw + 0.45, zTop - 0.4], [-1, 0, 0], win.w - 0.9, win.h - 0.8, dayPane, MAT.GLASS, 0.95, 0.98)
        batch.box(xw - 0.52, win.y - 0.14, zBot + 0.35, xw - 0.36, win.y + 0.14, zTop - 0.35, sillCol, MAT.WOOD)
        batch.box(xw - 0.52, win.y - hw + 0.35, zMid - 0.14, xw - 0.36, win.y + hw - 0.35, zMid + 0.14, sillCol, MAT.WOOD)
      }
    }
  }

  // Tapete tecido aconchegante sob a mesa ou ao lado da cama
  if (floorData?.rug) {
    const r = floorData.rug
    const borderCol =
      r.style === 'teal'
        ? rgb(56, 98, 94)
        : r.style === 'terracotta'
          ? rgb(146, 76, 54)
          : r.style === 'slate'
            ? rgb(64, 74, 86)
            : rgb(138, 108, 72)
    const innerCol =
      r.style === 'teal'
        ? rgb(82, 132, 124)
        : r.style === 'terracotta'
          ? rgb(186, 128, 92)
          : r.style === 'slate'
            ? rgb(104, 114, 126)
            : rgb(182, 156, 118)
    batch.beveledBox(r.x - r.hw, r.y - r.hd, z0 + 0.9, r.x + r.hw, r.y + r.hd, z0 + 1.08, 0.08, borderCol, MAT.FABRIC)
    batch.box(r.x - r.hw + 0.9, r.y - r.hd + 0.8, z0 + 1.08, r.x + r.hw - 0.9, r.y + r.hd - 0.8, z0 + 1.14, innerCol, MAT.FABRIC)
  }

  // Quadros emoldurados apenas em vãos livres validados (ZERO colisão com janelas/móveis altos!)
  if (floorData?.paintings) {
    const artCols = [rgb(74, 116, 86), rgb(164, 108, 74), rgb(84, 106, 134)]
    for (const pt of floorData.paintings) {
      const frame = rgb(72, 48, 30)
      const matCol = rgb(232, 226, 212)
      const art = artCols[(pt.palette ?? 0) % artCols.length]
      if (pt.wall === 'N' && hN === FLOOR_H) {
        const yw = y0 + wt
        batch.beveledBox(pt.x - pt.w * 0.5, yw, z0 + pt.z - pt.h * 0.5, pt.x + pt.w * 0.5, yw + 0.45, z0 + pt.z + pt.h * 0.5, 0.12, frame, MAT.WOOD)
        batch.box(pt.x - pt.w * 0.42, yw + 0.45, z0 + pt.z - pt.h * 0.4, pt.x + pt.w * 0.42, yw + 0.55, z0 + pt.z + pt.h * 0.4, matCol, MAT.PLASTER)
        batch.box(pt.x - pt.w * 0.34, yw + 0.55, z0 + pt.z - pt.h * 0.3, pt.x + pt.w * 0.34, yw + 0.62, z0 + pt.z + pt.h * 0.3, art, MAT.FABRIC)
      } else if (pt.wall === 'W' && hW === FLOOR_H) {
        const xw = x0 + wt
        batch.beveledBox(xw, pt.y - pt.w * 0.5, z0 + pt.z - pt.h * 0.5, xw + 0.45, pt.y + pt.w * 0.5, z0 + pt.z + pt.h * 0.5, 0.12, frame, MAT.WOOD)
        batch.box(xw + 0.45, pt.y - pt.w * 0.42, z0 + pt.z - pt.h * 0.4, xw + 0.55, pt.y + pt.w * 0.42, z0 + pt.z + pt.h * 0.4, matCol, MAT.PLASTER)
        batch.box(xw + 0.55, pt.y - pt.w * 0.34, z0 + pt.z - pt.h * 0.3, xw + 0.62, pt.y + pt.w * 0.34, z0 + pt.z + pt.h * 0.3, art, MAT.FABRIC)
      } else if (pt.wall === 'E' && hE === FLOOR_H) {
        const xw = x1 - wt
        batch.beveledBox(xw - 0.45, pt.y - pt.w * 0.5, z0 + pt.z - pt.h * 0.5, xw, pt.y + pt.w * 0.5, z0 + pt.z + pt.h * 0.5, 0.12, frame, MAT.WOOD)
        batch.box(xw - 0.55, pt.y - pt.w * 0.42, z0 + pt.z - pt.h * 0.4, xw - 0.45, pt.y + pt.w * 0.42, z0 + pt.z + pt.h * 0.4, matCol, MAT.PLASTER)
        batch.box(xw - 0.62, pt.y - pt.w * 0.34, z0 + pt.z - pt.h * 0.3, xw - 0.55, pt.y + pt.w * 0.34, z0 + pt.z + pt.h * 0.3, art, MAT.FABRIC)
      }
    }
  }
}

export function emitFurniture3D(batch, o, zBase = 0, bodyInsideFurnId = null) {
  const x = o.x,
    y = o.y
  const facing = o.facing || 'S'
  const yaw = facingYaw(facing)
  const wood = rgb(142, 98, 58)
  const woodLight = rgb(166, 120, 74)
  const woodDark = rgb(84, 54, 32)
  const brass = rgb(218, 176, 88)
  const copper = rgb(186, 108, 66)
  const stone = rgb(138, 136, 130)
  const iron = rgb(48, 52, 58)
  const ceramic = rgb(228, 222, 210)
  const opened = bodyInsideFurnId === o.id
  const ob = (lx0, ly0, lz0, lx1, ly1, lz1, col, mat, opts) =>
    emitOrientedBox(batch, x, y, zBase, facing, lx0, ly0, lz0, lx1, ly1, lz1, col, mat, opts)
  const pt = (lx, ly, lz) => localToWorld(x, y, zBase, facing, lx, ly, lz)
  const cyl = (a, b, r0, r1, segs, col, mat, opts) => batch.cylinder(pt(...a), pt(...b), r0, r1, segs, col, mat, opts)
  const latheL = (lx, ly, lz, prof, segs, col, mat, opts) => {
    const p = pt(lx, ly, lz)
    batch.lathe(p[0], p[1], p[2], prof, segs, col, mat, { ...opts, yaw: yaw + (opts?.yaw ?? 0) })
  }
  const domeL = (lx, ly, lz, rx, ry, rz, segs, rings, col, mat, opts) => {
    const p = pt(lx, ly, lz)
    batch.dome(p[0], p[1], p[2], rx, ry, rz, segs, rings, col, mat, { ...opts, yaw: yaw + (opts?.yaw ?? 0) })
  }

  switch (o.type) {
    case 'mesa': {
      // 4 pés torneados em balaústre de madeira nobre (sem pernas quadradas!)
      const legProf = [[0.46, 0], [0.30, 0.9], [0.52, 2.2], [0.34, 3.6], [0.46, 4.9]]
      for (const [dx, dy] of [[-3.5, -2.2], [3.5, -2.2], [-3.5, 2.2], [3.5, 2.2]])
        latheL(dx, dy, 0, legProf, 7, woodDark, MAT.WOOD, { capTop: false })
      // Saia estrutural recuada + tampo chanfrado em 45°
      ob(-3.5, -2.2, 4.2, 3.5, 2.2, 4.9, woodDark, MAT.WOOD)
      ob(-4.4, -3.0, 4.9, 4.4, 3.0, 5.85, woodLight, MAT.WOOD, { bevel: 0.32 })
      // Fruteira de cerâmica torneada com frutas arredondadas no centro!
      latheL(0, 0, 5.85, [[0.65, 0], [1.18, 0.45], [1.32, 0.95], [1.12, 1.0]], 10, ceramic, MAT.FLOOR_TILE, {
        topCol: rgb(198, 192, 180),
      })
      domeL(-0.35, -0.15, 6.45, 0.45, 0.45, 0.45, 6, 3, rgb(196, 54, 42), MAT.FABRIC)
      domeL(0.36, -0.12, 6.45, 0.44, 0.44, 0.44, 6, 3, rgb(224, 152, 36), MAT.FABRIC)
      domeL(0.02, 0.34, 6.5, 0.42, 0.42, 0.42, 6, 3, rgb(118, 162, 54), MAT.FABRIC)
      break
    }
    case 'cadeira': {
      // 4 pernas cilíndricas afiladas + assento chanfrado com almofada macia + encosto com balaústres torneados!
      for (const [dx, dy] of [[-1.35, -1.35], [1.35, -1.35], [-1.35, 1.35], [1.35, 1.35]])
        cyl([dx, dy, 0], [dx * 0.92, dy * 0.92, 3.4], 0.28, 0.22, 6, woodDark, MAT.WOOD)
      ob(-1.82, -1.82, 3.3, 1.82, 1.82, 3.85, wood, MAT.WOOD, { bevel: 0.22 })
      domeL(0, 0.06, 3.82, 1.52, 1.48, 0.56, 8, 3, rgb(174, 114, 88), MAT.FABRIC)
      // Montantes torneados + 3 fusos verticais + barra superior arredondada em -Y local
      cyl([-1.52, -1.55, 3.8], [-1.62, -1.78, 7.6], 0.26, 0.22, 6, woodDark, MAT.WOOD, { capEnds: true })
      cyl([1.52, -1.55, 3.8], [1.62, -1.78, 7.6], 0.26, 0.22, 6, woodDark, MAT.WOOD, { capEnds: true })
      for (const sx of [-0.82, 0, 0.82])
        cyl([sx, -1.55, 3.85], [sx, -1.72, 7.15], 0.14, 0.12, 5, wood, MAT.WOOD)
      cyl([-1.68, -1.78, 7.25], [1.68, -1.78, 7.25], 0.36, 0.36, 6, woodLight, MAT.WOOD, { capEnds: true })
      break
    }
    case 'cama': {
      // 4 postes torneados com esferas de arremate, cabeceira arqueada, travesseiros macios e edredom drapeado!
      const postHead = [[0.42, 0], [0.34, 2.2], [0.46, 5.2], [0.32, 7.2], [0.50, 7.9], [0.08, 8.4]]
      const postFoot = [[0.40, 0], [0.32, 2.2], [0.42, 3.9], [0.46, 4.4], [0.08, 4.85]]
      latheL(-3.75, -4.75, 0, postHead, 7, woodDark, MAT.WOOD, { capTop: false })
      latheL(3.75, -4.75, 0, postHead, 7, woodDark, MAT.WOOD, { capTop: false })
      latheL(-3.75, 4.75, 0, postFoot, 7, woodDark, MAT.WOOD, { capTop: false })
      latheL(3.75, 4.75, 0, postFoot, 7, woodDark, MAT.WOOD, { capTop: false })
      // Estrado chanfrado + cabeceira com arco suave
      ob(-3.7, -4.7, 1.1, 3.7, 4.7, 2.5, woodDark, MAT.WOOD, { bevel: 0.2 })
      ob(-3.55, -4.85, 2.5, 3.55, -4.25, 6.7, wood, MAT.WOOD)
      emitOrientedArch(batch, x, y, zBase, facing, -3.55, 3.55, -4.88, -4.22, 6.65, 1.15, 5, woodDark, MAT.WOOD)
      ob(-3.55, 4.25, 2.5, 3.55, 4.75, 3.85, wood, MAT.WOOD, { bevel: 0.2 })
      // Colchão acolchoado chanfrado + 2 travesseiros elipsoidais fofos!
      ob(-3.45, -3.95, 2.5, 3.45, 4.15, 4.25, rgb(234, 230, 220), MAT.FABRIC, { bevel: 0.35 })
      domeL(-1.62, -2.7, 4.18, 1.48, 1.12, 1.05, 8, 3, rgb(246, 242, 234), MAT.FABRIC)
      domeL(1.62, -2.7, 4.18, 1.48, 1.12, 1.05, 8, 3, rgb(246, 242, 234), MAT.FABRIC)
      // Dobra arredondada do lençol + edredom fofo com caimento chanfrado
      cyl([-3.45, -0.75, 4.42], [3.45, -0.75, 4.42], 0.48, 0.48, 6, rgb(240, 236, 226), MAT.FABRIC, { capEnds: true })
      ob(-3.62, -0.35, 2.85, 3.62, 4.25, 4.92, rgb(64, 122, 112), MAT.FABRIC, { bevel: 0.45 })
      break
    }
    case 'armario': {
      // Guarda-roupa clássico: pés bolacha torneados, portas almofadadas chanfradas, puxadores redondos e frontão arqueado!
      const footProf = [[0.38, 0], [0.56, 0.45], [0.42, 0.95]]
      for (const [dx, dy] of [[-3.15, -1.75], [3.15, -1.75], [-3.15, 1.75], [3.15, 1.75]])
        latheL(dx, dy, 0, footProf, 7, woodDark, MAT.WOOD, { capTop: false })
      ob(-3.75, -2.25, 0.9, 3.75, 2.25, 12.2, wood, MAT.WOOD, { front: !opened, bevel: 0.18 })
      // Cornija moldurada + arco decorativo no topo (silhueta clássica sem parecer caixa reta!)
      ob(-4.05, -2.48, 12.2, 4.05, 2.55, 12.95, woodDark, MAT.WOOD, { bevel: 0.25 })
      emitOrientedArch(batch, x, y, zBase, facing, -2.9, 2.9, -2.2, 2.35, 12.9, 1.05, 5, woodDark, MAT.WOOD)
      if (opened) {
        ob(-3.75, 2.25, 1.1, -3.18, 5.4, 11.8, woodLight, MAT.WOOD, { bevel: 0.14 })
        ob(3.18, 2.25, 1.1, 3.75, 5.4, 11.8, woodLight, MAT.WOOD, { bevel: 0.14 })
      } else {
        ob(-3.35, 2.25, 6.7, -0.34, 2.52, 11.6, woodLight, MAT.WOOD, { bevel: 0.16 })
        ob(0.34, 2.25, 6.7, 3.35, 2.52, 11.6, woodLight, MAT.WOOD, { bevel: 0.16 })
        ob(-3.35, 2.25, 1.45, -0.34, 2.52, 6.0, woodLight, MAT.WOOD, { bevel: 0.16 })
        ob(0.34, 2.25, 1.45, 3.35, 2.52, 6.0, woodLight, MAT.WOOD, { bevel: 0.16 })
        ob(-0.16, 2.25, 1.1, 0.16, 2.6, 12.0, woodDark, MAT.WOOD)
        // Puxadores torneados de latão brilhante!
        domeL(-0.78, 2.75, 6.45, 0.34, 0.36, 0.34, 6, 3, brass, MAT.METAL)
        domeL(0.78, 2.75, 6.45, 0.34, 0.36, 0.34, 6, 3, brass, MAT.METAL)
      }
      break
    }
    case 'bau': {
      // Baú artesanal com tampa abobadada curva, cintas de ferro forjado e cadeado dourado!
      ob(-3.55, -2.15, 0.25, 3.55, 2.15, 3.8, wood, MAT.WOOD, { top: !opened, bevel: 0.16 })
      // 4 pés curtos de ferro forjado
      for (const [dx, dy] of [[-3.1, -1.7], [3.1, -1.7], [-3.1, 1.7], [3.1, 1.7]])
        ob(dx - 0.35, dy - 0.35, 0, dx + 0.35, dy + 0.35, 0.4, iron, MAT.METAL)
      // Cintas metálicas horizontais e verticais
      ob(-3.65, -2.25, 1.25, 3.65, 2.25, 1.75, iron, MAT.METAL)
      for (const bx of [-2.35, 2.35]) ob(bx - 0.32, -2.26, 0.3, bx + 0.32, 2.26, 3.85, iron, MAT.METAL)
      if (opened) {
        emitOrientedArch(batch, x, y, zBase, facing, -3.6, 3.6, -2.5, -1.6, 3.85, 3.4, 5, woodDark, MAT.WOOD)
      } else {
        // Tampa curva em abóbada (6 segmentos) + tiras curvas de ferro + fechadura de latão!
        emitOrientedArch(batch, x, y, zBase, facing, -3.65, 3.65, -2.2, 2.2, 3.78, 1.72, 6, woodDark, MAT.WOOD)
        for (const bx of [-2.35, 2.35])
          emitOrientedArch(batch, x, y, zBase, facing, bx - 0.34, bx + 0.34, -2.28, 2.28, 3.78, 1.82, 6, iron, MAT.METAL)
        ob(-0.68, 2.15, 2.9, 0.68, 2.62, 4.2, brass, MAT.METAL, { bevel: 0.18 })
      }
      break
    }
    case 'estante': {
      // Estante de madeira nobre com arco superior, livros inclinados variados e vaso cerâmico torneado!
      ob(-3.75, -1.75, 0, 3.75, -1.2, 11.8, woodDark, MAT.WOOD)
      ob(-3.75, -1.2, 0, -3.22, 1.75, 11.8, woodDark, MAT.WOOD)
      ob(3.22, -1.2, 0, 3.75, 1.75, 11.8, woodDark, MAT.WOOD)
      ob(-3.95, -1.8, 11.4, 3.95, 2.0, 12.15, woodDark, MAT.WOOD, { bevel: 0.22 })
      emitOrientedArch(batch, x, y, zBase, facing, -2.8, 2.8, -1.65, 1.8, 12.1, 0.9, 5, woodDark, MAT.WOOD)
      ob(-3.7, -1.6, 0, 3.7, 1.75, 0.85, woodDark, MAT.WOOD)
      const bookCols = [rgb(164, 54, 48), rgb(52, 102, 136), rgb(76, 122, 66), rgb(192, 146, 54), rgb(124, 70, 114)]
      for (const sz of [3.1, 6.0, 8.9]) {
        ob(-3.22, -1.2, sz - 0.42, 3.22, 1.78, sz, woodLight, MAT.WOOD)
        for (let b = 0; b < 5; b++) {
          const bh = 1.65 + ((b * 7 + Math.round(sz)) % 3) * 0.42
          const bc = bookCols[(b + Math.round(sz)) % bookCols.length]
          ob(-2.95 + b * 1.22, -0.7, sz, -2.02 + b * 1.22, 1.55, sz + bh, bc, MAT.FABRIC, { bevel: 0.14 })
        }
      }
      // Pequeno vaso cerâmico torneado no topo da estante!
      latheL(2.1, 0.1, 12.15, [[0.52, 0], [0.85, 0.8], [0.46, 1.6], [0.64, 2.1]], 8, rgb(76, 126, 138), MAT.FLOOR_TILE)
      break
    }
    case 'fogao': {
      // Fogão a lenha artesanal em pedra lavrada + ferro fundido, 4 bocas redondas, chaminé cilíndrica e chaleira de cobre!
      for (const [dx, dy] of [[-3.1, -2.1], [3.1, -2.1], [-3.1, 2.1], [3.1, 2.1]])
        latheL(dx, dy, 0, [[0.34, 0], [0.54, 0.55], [0.46, 1.0]], 6, iron, MAT.METAL, { capTop: false })
      ob(-3.55, -2.55, 0.9, 3.55, 2.55, 6.3, rgb(148, 144, 136), MAT.STONE, { bevel: 0.2 })
      ob(-3.8, -2.8, 6.3, 3.8, 2.8, 6.95, iron, MAT.METAL, { bevel: 0.22 })
      // 4 bocas circulares de ferro fundido
      for (const [bx, by] of [[-1.75, -1.05], [1.75, -1.05], [-1.75, 1.05], [1.75, 1.05]]) {
        latheL(bx, by, 6.95, [[0.92, 0], [0.95, 0.25], [0.78, 0.34]], 9, rgb(28, 30, 34), MAT.METAL)
      }
      // Chaleira de cobre torneada pousada na boca frontal esquerda!
      latheL(
        -1.75,
        1.05,
        7.28,
        [[0.72, 0], [1.05, 0.55], [0.96, 1.25], [0.55, 1.65], [0.62, 1.85], [0.22, 2.12]],
        9,
        copper,
        MAT.METAL,
      )
      // Porta do forno aceso + puxador cilíndrico de latão voltados para +Y local!
      ob(-1.95, 2.5, 1.5, 1.95, 2.9, 4.85, iron, MAT.METAL, { bevel: 0.18 })
      ob(-1.55, 2.84, 1.9, 1.55, 3.08, 4.35, rgb(252, 142, 46), MAT.EMISSIVE)
      cyl([-1.55, 3.12, 5.15], [1.55, 3.12, 5.15], 0.18, 0.18, 6, brass, MAT.METAL, { capEnds: true })
      // Chaminé cilíndrica de ferro com colarinho cônico junto à parede (-Y)!
      latheL(0, -1.5, 6.95, [[1.35, 0], [1.05, 0.9], [0.92, 1.4]], 9, iron, MAT.METAL, { capTop: false })
      cyl([0, -1.5, 8.2], [0, -1.5, 14.5], 0.92, 0.86, 9, iron, MAT.METAL, { capEnds: true })
      break
    }
    case 'lareira': {
      // Lareira de pedra e tijolinho com base de lareira, fornalha acesa, toras em brasa, cornija e duto até o teto!
      ob(-4.0, -2.2, 0, 4.0, 2.5, 0.85, rgb(146, 142, 134), MAT.STONE, { bevel: 0.16 })
      // Colunas laterais de pedra/tijolo + fundo escuro da fornalha
      ob(-3.8, -2.15, 0.85, -1.9, 1.9, 6.8, rgb(156, 86, 64), MAT.BRICK)
      ob(1.9, -2.15, 0.85, 3.8, 1.9, 6.8, rgb(156, 86, 64), MAT.BRICK)
      ob(-2.0, -2.15, 0.85, 2.0, -1.1, 6.8, rgb(42, 38, 36), MAT.BRICK)
      // Verga superior + prateleira chanfrada de madeira (cornija)
      ob(-3.8, -2.15, 5.4, 3.8, 1.95, 6.9, rgb(156, 86, 64), MAT.BRICK)
      ob(-4.2, -2.2, 6.9, 4.2, 2.3, 7.7, woodDark, MAT.WOOD, { bevel: 0.2 })
      // Coifa/duto cônico subindo até o teto (conectando visualmente com a chaminé no telhado!)
      ob(-2.6, -2.15, 7.7, 2.6, 1.0, 15.6, rgb(178, 170, 156), MAT.PLASTER, { bevel: 0.25 })
      // Toras de lenha cruzadas + brasa viva brilhante no interior da fornalha (+Y voltado p/ sala!)
      cyl([-1.3, 0.3, 1.35], [1.2, 0.6, 1.6], 0.38, 0.32, 6, woodDark, MAT_BARK_FISSURED, { capEnds: true })
      cyl([-1.0, 0.7, 1.6], [1.3, 0.15, 1.35], 0.34, 0.30, 6, woodDark, MAT_BARK_FISSURED, { capEnds: true })
      domeL(0, 0.45, 1.35, 1.35, 0.95, 1.85, 7, 3, rgb(255, 138, 38), MAT.EMISSIVE)
      // Relógio de mesa + castiçal sobre a cornija
      ob(-0.7, 0.2, 7.7, 0.7, 1.1, 9.2, woodDark, MAT.WOOD, { bevel: 0.16 })
      latheL(2.4, 0.6, 7.7, [[0.55, 0], [0.22, 0.6], [0.28, 1.4]], 6, brass, MAT.METAL)
      break
    }
    case 'sofa': {
      // Sofá estofado acolhedor de 2 lugares com pés torneados, braços cilíndricos e almofadas macias!
      for (const [dx, dy] of [[-3.7, -1.7], [3.7, -1.7], [-3.7, 1.7], [3.7, 1.7]])
        latheL(dx, dy, 0, [[0.32, 0], [0.42, 0.8]], 6, woodDark, MAT.WOOD, { capTop: false })
      const uph = rgb(92, 114, 126)
      const uphLight = rgb(116, 138, 148)
      ob(-4.2, -2.15, 0.75, 4.2, 2.1, 2.6, uph, MAT.FABRIC, { bevel: 0.22 })
      // 2 almofadas de assento macias + encosto acolchoado em -Y local
      ob(-3.45, -1.2, 2.5, -0.08, 2.15, 3.65, uphLight, MAT.FABRIC, { bevel: 0.36 })
      ob(0.08, -1.2, 2.5, 3.45, 2.15, 3.65, uphLight, MAT.FABRIC, { bevel: 0.36 })
      ob(-4.1, -2.2, 2.5, 4.1, -0.95, 6.85, uph, MAT.FABRIC, { bevel: 0.42 })
      // Braços laterais arredondados (cilindros!)
      cyl([-3.85, -1.5, 4.35], [-3.85, 1.85, 4.35], 0.58, 0.58, 7, uph, MAT.FABRIC, { capEnds: true })
      cyl([3.85, -1.5, 4.35], [3.85, 1.85, 4.35], 0.58, 0.58, 7, uph, MAT.FABRIC, { capEnds: true })
      ob(-4.25, -1.8, 2.4, -3.45, 1.9, 4.2, uph, MAT.FABRIC)
      ob(3.45, -1.8, 2.4, 4.25, 1.9, 4.2, uph, MAT.FABRIC)
      // Almofada decorativa terracota no canto
      domeL(-2.4, -0.25, 3.6, 0.95, 0.65, 1.15, 7, 3, rgb(184, 102, 72), MAT.FABRIC)
      break
    }
    case 'escrivaninha': {
      // Escrivaninha executiva de escritório: gaveteiro lateral, mata-borrão verde, luminária de mesa e livros!
      // Gaveteiro à direita + pernas torneadas à esquerda
      ob(1.4, -2.0, 0.3, 4.0, 2.0, 5.1, woodDark, MAT.WOOD, { bevel: 0.14 })
      ob(1.75, 2.0, 3.2, 3.65, 2.2, 4.6, woodLight, MAT.WOOD)
      ob(1.75, 2.0, 1.2, 3.65, 2.2, 2.7, woodLight, MAT.WOOD)
      domeL(2.7, 2.32, 3.9, 0.24, 0.24, 0.24, 6, 2, brass, MAT.METAL)
      domeL(2.7, 2.32, 1.95, 0.24, 0.24, 0.24, 6, 2, brass, MAT.METAL)
      for (const dy of [-1.85, 1.85])
        latheL(-3.75, dy, 0, [[0.32, 0], [0.42, 5.1]], 6, woodDark, MAT.WOOD, { capTop: false })
      // Tampo chanfrado + mata-borrão verde-musgo + luminária de mesa de latão + pasta aberta
      ob(-4.4, -2.35, 5.1, 4.4, 2.35, 5.95, woodLight, MAT.WOOD, { bevel: 0.26 })
      ob(-2.4, -1.35, 5.95, 1.2, 1.45, 6.1, rgb(44, 92, 68), MAT.FABRIC)
      ob(-1.4, -0.8, 6.1, 0.4, 0.85, 6.28, rgb(238, 234, 222), MAT.PLASTER)
      // Luminária de mesa articulada
      latheL(-3.2, -1.1, 5.95, [[0.72, 0], [0.22, 0.5], [0.18, 2.4]], 7, brass, MAT.METAL)
      latheL(-2.8, -0.8, 8.15, [[0.85, 0], [0.55, 0.65]], 7, rgb(255, 232, 168), MAT.EMISSIVE)
      break
    }
    case 'vaso_planta': {
      // Vaso cerâmico torneado + terra escura + 6 folhas tropicais arqueadas em 3D!
      batch.lathe(
        x,
        y,
        zBase,
        [[1.05, 0], [1.48, 1.6], [1.62, 2.8], [1.78, 3.2], [1.45, 3.25]],
        9,
        rgb(166, 86, 56),
        MAT.FLOOR_TILE,
        { topCol: rgb(56, 42, 30) },
      )
      const leafCol = rgb(44, 108, 46)
      const leafTip = rgb(72, 142, 58)
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + (o.id ?? 1) * 0.4
        const ca = Math.cos(ang),
          sa = Math.sin(ang)
        const h = 5.2 + (i % 2) * 1.4
        const reach = 1.65 + (i % 2) * 0.45
        batch.cylinder([x, y, zBase + 3.0], [x + ca * reach * 0.55, y + sa * reach * 0.55, zBase + h], 0.16, 0.1, 5, leafCol, MAT.FABRIC)
        batch.dome(
          x + ca * reach,
          y + sa * reach,
          zBase + h - 0.35,
          0.95,
          0.55,
          0.35,
          6,
          2,
          i % 2 ? leafTip : leafCol,
          MAT.FABRIC,
          { yaw: ang },
        )
      }
      break
    }
    case 'bancada': {
      ob(-4.55, -2.15, 0.4, 4.55, 2.15, 5.8, wood, MAT.WOOD, { bevel: 0.16 })
      for (const [dx, dy] of [[-4.1, -1.75], [4.1, -1.75], [-4.1, 1.75], [4.1, 1.75]])
        latheL(dx, dy, 0, [[0.36, 0], [0.46, 0.55]], 6, woodDark, MAT.WOOD, { capTop: false })
      ob(-4.85, -2.45, 5.8, 4.85, 2.45, 6.55, rgb(196, 192, 184), MAT.GRANITE, { bevel: 0.24 })
      ob(-3.75, 2.15, 3.7, -0.35, 2.38, 5.35, woodLight, MAT.WOOD, { bevel: 0.14 })
      ob(0.35, 2.15, 3.7, 3.75, 2.38, 5.35, woodLight, MAT.WOOD, { bevel: 0.14 })
      domeL(-2.05, 2.55, 4.52, 0.30, 0.30, 0.30, 6, 3, brass, MAT.METAL)
      domeL(2.05, 2.55, 4.52, 0.30, 0.30, 0.30, 6, 3, brass, MAT.METAL)
      // Jarra cerâmica torneada e tigela de madeira pousadas na bancada!
      latheL(-2.4, -0.2, 6.55, [[0.58, 0], [0.92, 0.85], [0.76, 1.75], [0.42, 2.3], [0.58, 2.7]], 9, ceramic, MAT.FLOOR_TILE)
      latheL(2.2, 0.2, 6.55, [[0.62, 0], [1.15, 0.52], [1.22, 0.85]], 8, woodLight, MAT.WOOD)
      break
    }
    case 'luminaria': {
      // Abajur de chão torneado: base circular de latão, haste fina e cúpula cônica de linho iluminada!
      batch.lathe(
        x,
        y,
        zBase,
        [[1.45, 0], [1.38, 0.35], [0.85, 0.72], [0.34, 1.1], [0.24, 5.2], [0.38, 5.6], [0.24, 8.2]],
        10,
        brass,
        MAT.METAL,
        { capTop: false },
      )
      // Cúpula cônica de linho translúcido aceso
      batch.lathe(
        x,
        y,
        zBase + 8.0,
        [[1.92, 0], [1.62, 1.4], [1.16, 3.1], [0.92, 3.3]],
        10,
        rgb(255, 232, 170),
        MAT.EMISSIVE,
        { topCol: rgb(236, 206, 148), topMat: MAT.FABRIC },
      )
      batch.dome(x, y, zBase + 11.25, 0.26, 0.26, 0.42, 6, 3, brass, MAT.METAL)
      break
    }
    case 'escultura': {
      // Pedestal clássico torneado em pedra lavrada + coroa de cristais hexagonais de quartzo esculpidos!
      batch.lathe(
        x,
        y,
        zBase,
        [[3.6, 0], [3.5, 0.8], [2.7, 1.4], [2.2, 2.2], [2.0, 5.4], [2.5, 6.0], [3.1, 6.6]],
        10,
        rgb(166, 162, 152),
        MAT.STONE,
      )
      emitCrystalPrism(batch, [x, y, zBase + 6.4], [0.08, -0.05, 1], 1.45, 4.6, 2.2, rgb(224, 238, 248), MAT.QUARTZ)
      emitCrystalPrism(batch, [x - 1.1, y + 0.7, zBase + 6.3], [-0.42, 0.24, 0.88], 0.85, 3.2, 1.5, rgb(206, 228, 242), MAT.QUARTZ)
      emitCrystalPrism(batch, [x + 1.0, y - 0.6, zBase + 6.3], [0.38, -0.32, 0.86], 0.9, 3.5, 1.6, rgb(232, 242, 250), MAT.QUARTZ)
      break
    }
    case 'fonte': {
      // Chafariz esculpido em pedra-sabão/granito lavrado com bacia circular, água concêntrica animada e bico de latão!
      const gCol = rgb(168, 164, 154)
      const gLight = rgb(188, 184, 174)
      // Bacia externa circular moldurada + degrau basal
      batch.lathe(
        x,
        y,
        zBase,
        [[14.2, 0], [14.0, 0.9], [12.8, 1.2], [12.4, 4.2], [13.2, 4.8], [13.0, 5.5], [11.6, 5.5], [11.2, 3.6]],
        16,
        gCol,
        MAT.STONE,
        { capTop: false },
      )
      // Superfície d'água esmeralda profunda com ondas concêntricas reais (MAT.WATER_BASIN)!
      batch.lathe(
        x,
        y,
        zBase + 4.35,
        [[11.5, 0], [11.4, 0.08]],
        16,
        rgb(48, 134, 148),
        MAT.WATER_BASIN,
        { capTop: true, aoTop: 0.98 },
      )
      // Coluna central canelada + bacia superior esculpida + bico de latão
      batch.lathe(
        x,
        y,
        zBase + 3.8,
        [
          [3.6, 0],
          [3.1, 1.4],
          [2.1, 3.4],
          [1.8, 6.2],
          [2.6, 7.2],
          [6.2, 8.6],
          [6.5, 9.5],
          [5.5, 9.6],
          [4.8, 8.8],
          [1.6, 8.8],
          [1.3, 12.0],
          [2.5, 13.0],
          [1.2, 13.4],
        ],
        12,
        gLight,
        MAT.STONE,
      )
      batch.lathe(x, y, zBase + 17.0, [[0.9, 0], [0.55, 1.1], [0.75, 1.6], [0.22, 2.5]], 8, brass, MAT.METAL)
      break
    }
    case 'tronco': {
      // Tronco caído cilíndrico com casca fissurada, miolo claro nas pontas e toco de galho lateral!
      const ang = (o.id ?? 1) * 1.17
      const ca = Math.cos(ang),
        sa = Math.sin(ang)
      const len = 6.2
      const p0 = [x - ca * len, y - sa * len, zBase + 1.75]
      const p1 = [x + ca * len, y + sa * len, zBase + 1.55]
      batch.cylinder(p0, p1, 1.95, 1.55, 8, rgb(92, 68, 48), MAT_BARK_FISSURED, {
        capEnds: true,
        capCol: rgb(186, 148, 98),
        capMat: MAT.WOOD,
        ao0: 0.65,
        ao1: 0.72,
      })
      // Toco de ramo quebrado saindo do tronco
      const b0 = [x + ca * 1.2, y + sa * 1.2, zBase + 2.2]
      const b1 = [x + ca * 2.4 - sa * 2.6, y + sa * 2.4 + ca * 2.6, zBase + 4.0]
      batch.cylinder(b0, b1, 0.85, 0.52, 6, rgb(86, 64, 46), MAT_BARK_FISSURED, {
        capEnds: true,
        capCol: rgb(176, 138, 92),
        capMat: MAT.WOOD,
      })
      break
    }
    case 'parede': {
      const mat = /madeira/i.test(o.traits?.material ?? '') ? MAT.WOOD : MAT.GRANITE
      const col = mat === MAT.WOOD ? wood : rgb(146, 142, 134)
      batch.beveledBox(x - 6.5, y - 2.4, zBase, x + 6.5, y + 2.4, zBase + 15.5, 0.35, col, mat)
      batch.beveledBox(x - 6.8, y - 2.7, zBase + 15.5, x + 6.8, y + 2.7, zBase + 16.5, 0.3, rgb(166, 162, 154), MAT.GRANITE)
      break
    }
    case 'mureta': {
      batch.beveledBox(x - 6.8, y - 2.4, zBase, x + 6.8, y + 2.4, zBase + 6.6, 0.35, rgb(134, 130, 122), MAT.GRANITE)
      batch.beveledBox(x - 7.1, y - 2.7, zBase + 6.6, x + 7.1, y + 2.7, zBase + 7.6, 0.35, rgb(156, 152, 144), MAT.GRANITE)
      break
    }
    case 'teto': {
      for (const [dx, dy] of [[-7.2, -6.2], [7.2, -6.2], [-7.2, 6.2], [7.2, 6.2]])
        batch.cylinder([x + dx, y + dy, zBase], [x + dx, y + dy, zBase + 14.6], 0.72, 0.64, 7, woodDark, MAT.WOOD)
      batch.gableRoof(x - 8, y - 7, x + 8, y + 7, zBase + 14.5, 5.5, wood, rgb(148, 86, 54), MAT.TILE_ROOF)
      break
    }
    case 'abrigo': {
      for (const [dx, dy] of [[-8.5, -5.5], [8.5, -5.5], [-8.5, 5.5], [8.5, 5.5]])
        batch.cylinder([x + dx, y + dy, zBase], [x + dx, y + dy, zBase + 13.1], 0.82, 0.72, 7, woodDark, MAT.WOOD)
      batch.hippedRoof(x - 10.5, y - 7.5, x + 10.5, y + 7.5, zBase + 13.0, 5.8, rgb(146, 108, 66), MAT.TILE_ROOF)
      break
    }
    case 'escada_interior': {
      emitArchitecturalStaircase3D(batch, o, zBase)
      break
    }
    case 'escada_obra': {
      emitArchitecturalStaircase3D(batch, { ...o, up: true, down: false, climbDir: 'W' }, zBase)
      break
    }
    case 'porta_saida': {
      batch.beveledBox(x - 4.4, y - 1.1, zBase, x + 4.4, y + 1.1, zBase + 0.35, 0.12, rgb(152, 118, 82), MAT.FABRIC)
      break
    }
    case 'banco': {
      // Banco de praça em ferro forjado curvo + ripas ergonômicas de madeira!
      for (const dx of [-5.2, 5.2]) {
        // Pernas dianteira e traseira arqueadas + braço curvo em ferro forjado
        batch.cylinder([x + dx, y + 1.7, zBase], [x + dx, y + 1.5, zBase + 3.1], 0.34, 0.28, 6, iron, MAT.METAL)
        batch.cylinder([x + dx, y - 1.5, zBase], [x + dx, y - 1.6, zBase + 3.1], 0.34, 0.28, 6, iron, MAT.METAL)
        batch.cylinder([x + dx, y - 1.6, zBase + 3.1], [x + dx, y - 2.25, zBase + 6.4], 0.28, 0.24, 6, iron, MAT.METAL, { capEnds: true })
        batch.cylinder([x + dx, y - 1.8, zBase + 4.4], [x + dx, y + 1.65, zBase + 4.35], 0.24, 0.24, 6, iron, MAT.METAL, { capEnds: true })
        batch.cylinder([x + dx, y + 1.65, zBase + 4.35], [x + dx, y + 1.5, zBase + 3.1], 0.24, 0.24, 6, iron, MAT.METAL)
      }
      // 3 ripas curvas de assento + 2 ripas inclinadas de encosto
      for (const [ry, rz] of [[1.35, 3.05], [0.05, 2.95], [-1.2, 3.1]])
        batch.beveledBox(x - 6.4, y + ry - 0.52, zBase + rz, x + 6.4, y + ry + 0.52, zBase + rz + 0.55, 0.14, wood, MAT.WOOD)
      batch.beveledBox(x - 6.4, y - 2.05, zBase + 4.15, x + 6.4, y - 1.52, zBase + 5.05, 0.14, woodLight, MAT.WOOD)
      batch.beveledBox(x - 6.4, y - 2.38, zBase + 5.45, x + 6.4, y - 1.85, zBase + 6.38, 0.14, woodLight, MAT.WOOD)
      break
    }
    case 'poste': {
      // Poste ornamental clássico: coluna canelada cônica, braço pescoço-de-cisne curvo e lanterna hexagonal!
      batch.lathe(
        x,
        y,
        zBase,
        [
          [1.45, 0],
          [1.35, 0.9],
          [1.05, 1.9],
          [0.95, 3.4],
          [0.62, 4.2],
          [0.52, 12.0],
          [0.66, 12.5],
          [0.44, 13.0],
          [0.36, 19.8],
        ],
        8,
        iron,
        MAT.METAL,
        { capTop: false },
      )
      // Braço curvo em pescoço-de-cisne (3 segmentos)
      batch.cylinder([x, y, zBase + 19.6], [x + 0.9, y, zBase + 21.4], 0.34, 0.28, 6, iron, MAT.METAL)
      batch.cylinder([x + 0.9, y, zBase + 21.4], [x + 2.4, y, zBase + 21.9], 0.28, 0.24, 6, iron, MAT.METAL)
      batch.cylinder([x + 2.4, y, zBase + 21.9], [x + 3.2, y, zBase + 20.8], 0.24, 0.22, 6, iron, MAT.METAL)
      // Lanterna hexagonal luminosa com chapéu cônico e ponta!
      batch.lathe(
        x + 3.2,
        y,
        zBase + 17.6,
        [[0.75, 0], [1.38, 1.9], [1.52, 2.7]],
        6,
        rgb(255, 224, 148),
        MAT.EMISSIVE,
        { flat: true },
      )
      batch.lathe(
        x + 3.2,
        y,
        zBase + 20.2,
        [[1.85, 0], [1.15, 0.75], [0.42, 1.3], [0.08, 2.0]],
        6,
        iron,
        MAT.METAL,
        { flat: true, capTop: false },
      )
      break
    }
    case 'placa': {
      batch.cylinder([x, y, zBase], [x, y, zBase + 11.2], 0.56, 0.44, 7, woodDark, MAT.WOOD, { capEnds: true })
      batch.cylinder([x, y, zBase + 5.8], [x + 2.8, y, zBase + 8.0], 0.26, 0.22, 5, woodDark, MAT.WOOD)
      batch.beveledBox(x - 5.2, y - 0.72, zBase + 7.8, x + 5.2, y + 0.72, zBase + 12.1, 0.28, rgb(176, 134, 82), MAT.WOOD)
      break
    }
    // Objetos naturais, artesanais, ingredientes e refeições 3D ESCULPIDOS (zero caixinhas genéricas!)
    case 'bloco_pedra':
      batch.beveledBox(x - 2.2, y - 1.75, zBase, x + 2.2, y + 1.75, zBase + 2.5, 0.48, stone, MAT.GRANITE)
      break
    case 'tijolo':
      batch.beveledBox(x - 2.3, y - 1.2, zBase, x - 0.1, y + 1.2, zBase + 1.15, 0.18, rgb(172, 82, 58), MAT.BRICK)
      batch.beveledBox(x + 0.15, y - 1.1, zBase, x + 2.35, y + 1.25, zBase + 1.15, 0.18, rgb(164, 76, 54), MAT.BRICK)
      batch.beveledBox(x - 1.15, y - 1.15, zBase + 1.15, x + 1.25, y + 1.15, zBase + 2.25, 0.18, rgb(182, 88, 62), MAT.BRICK)
      break
    case 'tabua_madeira':
      batch.beveledBox(x - 3.2, y - 1.1, zBase, x + 3.2, y + 1.1, zBase + 0.65, 0.14, wood, MAT.WOOD)
      batch.beveledBox(x - 3.0, y - 0.9, zBase + 0.65, x + 3.1, y + 1.25, zBase + 1.25, 0.14, woodLight, MAT.WOOD)
      break
    case 'graveto':
      batch.cylinder([x - 2.6, y - 0.6, zBase + 0.45], [x + 2.5, y + 0.5, zBase + 0.55], 0.42, 0.26, 6, woodDark, MAT_BARK_FISSURED, { capEnds: true })
      batch.cylinder([x + 0.2, y + 0.05, zBase + 0.5], [x + 2.0, y - 1.3, zBase + 1.05], 0.24, 0.14, 5, woodDark, MAT_BARK_FISSURED, { capEnds: true })
      break
    case 'fibra_vegetal':
      // Rolo trançado circular de corda vegetal
      batch.lathe(x, y, zBase, [[1.85, 0], [1.95, 0.55], [1.75, 1.1], [1.05, 1.15], [0.85, 0.5]], 10, rgb(172, 152, 88), MAT.FABRIC, { capTop: false })
      break
    case 'argila':
      batch.dome(x, y, zBase, 2.05, 1.75, 1.85, 9, 4, rgb(156, 104, 72), MAT.SANDSTONE)
      batch.dome(x + 1.1, y + 0.7, zBase, 1.05, 0.92, 0.95, 7, 3, rgb(146, 96, 66), MAT.SANDSTONE)
      break
    case 'ferro':
      // Lingote forjado trapezoidal chanfrado!
      batch.beveledBox(x - 2.5, y - 0.95, zBase, x + 2.5, y + 0.95, zBase + 1.25, 0.42, rgb(92, 98, 108), MAT.METAL)
      break
    case 'vidro':
      // Garrafa / frasco soprado de vidro translúcido em escala humana de mesa/bancada!
      batch.lathe(x, y, zBase, [[0.58, 0], [0.72, 0.52], [0.68, 1.22], [0.28, 1.8], [0.34, 2.25]], 9, rgb(176, 218, 232), MAT.GLASS)
      break
    case 'tecido':
      // Dois rolos cilíndricos de tecido tramado empilhados!
      batch.cylinder([x - 1.4, y - 0.45, zBase + 0.55], [x + 1.4, y - 0.45, zBase + 0.55], 0.55, 0.55, 8, rgb(218, 208, 192), MAT.FABRIC, { capEnds: true })
      batch.cylinder([x - 1.4, y + 0.58, zBase + 0.52], [x + 1.4, y + 0.58, zBase + 0.52], 0.52, 0.52, 8, rgb(176, 134, 114), MAT.FABRIC, { capEnds: true })
      break
    case 'quartzo':
      // Aglomerado miniaturizado de 3 cristais hexagonais pontudos!
      emitCrystalPrism(batch, [x, y, zBase], [0.08, -0.05, 1], 0.62, 1.5, 0.85, rgb(228, 240, 250), MAT.QUARTZ)
      emitCrystalPrism(batch, [x - 0.48, y + 0.25, zBase], [-0.4, 0.25, 0.88], 0.42, 1.05, 0.6, rgb(206, 228, 244), MAT.QUARTZ)
      emitCrystalPrism(batch, [x + 0.44, y - 0.2, zBase], [0.35, -0.25, 0.9], 0.38, 0.95, 0.56, rgb(220, 236, 248), MAT.QUARTZ)
      break
    case 'farinha':
      // Saco bojudo de estopa amarrado no topo (escala proporcional de bancada/despensa)!
      batch.lathe(
        x,
        y,
        zBase,
        [[0.95, 0], [1.18, 0.58], [1.04, 1.32], [0.46, 1.82], [0.72, 2.15]],
        9,
        rgb(226, 218, 200),
        MAT.FABRIC,
        { rxScale: 1.08, ryScale: 0.92 },
      )
      break
    case 'mel':
      // Pote redondo de vidro âmbar com rolha de cortiça em escala real de mesa/balcão!
      batch.lathe(x, y, zBase, [[0.58, 0], [0.80, 0.48], [0.76, 1.08], [0.52, 1.48]], 9, rgb(226, 158, 34), MAT.GLASS)
      batch.lathe(x, y, zBase + 1.46, [[0.46, 0], [0.50, 0.36]], 8, woodDark, MAT.WOOD)
      break
    case 'grao':
      // Saco aberto de grãos dourados
      batch.lathe(
        x,
        y,
        zBase,
        [[0.95, 0], [1.14, 0.52], [1.02, 1.12], [0.86, 1.35]],
        9,
        rgb(186, 156, 98),
        MAT.FABRIC,
        { topCol: rgb(214, 182, 82) },
      )
      break
    case 'especiaria':
      // Pote cerâmico bojudo de especiarias com tampa arredondada
      batch.lathe(x, y, zBase, [[0.56, 0], [0.78, 0.46], [0.70, 0.98], [0.48, 1.22]], 9, rgb(168, 76, 52), MAT.PLASTER)
      batch.dome(x, y, zBase + 1.20, 0.52, 0.52, 0.32, 8, 3, woodDark, MAT.WOOD)
      break
    case 'refeicao':
      // Prato cerâmico redondo proporcional (~24 cm) + torta artesanal dourada em cúpula!
      batch.lathe(x, y, zBase, [[1.15, 0], [1.65, 0.25], [1.58, 0.40]], 12, ceramic, MAT.FLOOR_TILE)
      batch.lathe(x, y, zBase + 0.38, [[1.12, 0], [1.24, 0.48], [1.08, 0.78]], 10, rgb(206, 134, 58), MAT.FABRIC)
      batch.dome(x, y, zBase + 0.76, 1.05, 1.05, 0.52, 10, 3, rgb(196, 74, 52), MAT.FABRIC)
      break
    case 'livro':
      // Pilha de livros encadernados proporcionais sobre mesa ou escrivaninha!
      batch.beveledBox(x - 1.05, y - 0.78, zBase, x + 1.05, y + 0.78, zBase + 0.48, 0.1, rgb(138, 50, 46), MAT.FABRIC)
      batch.box(x - 0.96, y - 0.7, zBase + 0.08, x + 1.08, y + 0.7, zBase + 0.4, rgb(236, 228, 208), MAT.PLASTER)
      batch.beveledBox(x - 0.92, y - 0.66, zBase + 0.48, x + 0.92, y + 0.68, zBase + 0.9, 0.1, rgb(56, 98, 126), MAT.FABRIC)
      break
    case 'vela':
      // Castiçal circular delicado de latão + vela de cera + chama em gota!
      batch.lathe(x, y, zBase, [[0.72, 0], [0.78, 0.18], [0.40, 0.32], [0.44, 0.52]], 9, brass, MAT.METAL)
      batch.cylinder([x, y, zBase + 0.44], [x, y, zBase + 1.68], 0.28, 0.25, 8, rgb(238, 230, 208), MAT.PLASTER, { capEnds: true })
      batch.lathe(x, y, zBase + 1.66, [[0.10, 0], [0.22, 0.24], [0.12, 0.52], [0.02, 0.70]], 7, rgb(255, 212, 92), MAT.EMISSIVE, { capTop: false })
      break
    case 'fruto': {
      // Frutos botânicos 3D esculpidos em escala humana real (~6 a 11 cm — NUNCA bolas de futebol!)
      const leafCol = rgb(62, 108, 44)
      const stemCol = rgb(78, 58, 36)
      const sp = o.species ?? 0
      const fYaw = ((o.id ?? 1) * 1.618) % (Math.PI * 2)
      if (o.rot) {
        batch.dome(x, y, zBase + 0.04, 0.62, 0.56, 0.42, 8, 3, rgb(92, 66, 44), MAT.PLASTER, { yaw: fYaw })
        batch.cylinder([x, y, zBase + 0.42], [x + 0.08, y, zBase + 0.68], 0.06, 0.04, 5, stemCol, MAT.WOOD)
        break
      }
      if (sp === 0) {
        // Pitanga: mini-abóbora vermelho-rubi gomada (~1.12 unid de diâmetro!)
        const pitCol = rgb(186, 30, 26)
        const pitHi = rgb(206, 44, 34)
        batch.dome(x, y, zBase + 0.04, 0.48, 0.48, 0.46, 8, 3, pitHi, MAT.PLASTER)
        for (let g = 0; g < 6; g++) {
          const a = fYaw + (g / 6) * Math.PI * 2
          batch.dome(x + Math.cos(a) * 0.22, y + Math.sin(a) * 0.22, zBase + 0.04, 0.34, 0.34, 0.44, 6, 3, pitCol, MAT.PLASTER)
        }
        batch.cylinder([x, y, zBase + 0.46], [x + 0.06, y, zBase + 0.74], 0.05, 0.04, 5, stemCol, MAT.WOOD)
        batch.dome(x + 0.24, y - 0.04, zBase + 0.62, 0.26, 0.13, 0.06, 5, 2, leafCol, MAT.PLASTER, { yaw: fYaw })
      } else if (sp === 1) {
        // Amora: cacho delicado de drupéolas roxo-escuras (~1.05 unid!)
        const amCol = rgb(54, 22, 68)
        const amHi = rgb(74, 30, 88)
        for (let i = 0; i < 6; i++) {
          const a = fYaw + (i / 6) * Math.PI * 2
          batch.dome(x + Math.cos(a) * 0.24, y + Math.sin(a) * 0.22, zBase + 0.08 + (i % 2) * 0.14, 0.26, 0.26, 0.28, 6, 2, i % 2 ? amHi : amCol, MAT.PLASTER)
        }
        batch.dome(x, y, zBase + 0.28, 0.34, 0.34, 0.36, 7, 3, amHi, MAT.PLASTER)
        batch.cylinder([x, y, zBase + 0.60], [x, y, zBase + 0.84], 0.05, 0.04, 5, leafCol, MAT.WOOD)
      } else if (sp === 2) {
        // Laranja: cítrico fosco levemente achatado (~1.42 unid de diâmetro!)
        batch.dome(x, y, zBase + 0.05, 0.71, 0.71, 0.66, 10, 4, rgb(218, 118, 22), MAT.PLASTER)
        batch.dome(x, y, zBase + 0.66, 0.14, 0.14, 0.06, 6, 2, leafCol, MAT.PLASTER)
        batch.cylinder([x, y, zBase + 0.68], [x + 0.08, y - 0.04, zBase + 0.94], 0.055, 0.045, 5, stemCol, MAT.WOOD)
        batch.dome(x + 0.30, y - 0.06, zBase + 0.80, 0.30, 0.15, 0.07, 5, 2, leafCol, MAT.PLASTER, { yaw: fYaw })
      } else if (sp === 3) {
        // Manga: oval tropical assimétrica dourada com rubor carmim (~1.64 × 1.20 unid!)
        batch.dome(x, y, zBase + 0.05, 0.82, 0.60, 0.62, 10, 4, rgb(216, 152, 38), MAT.PLASTER, { yaw: fYaw })
        batch.dome(
          x + Math.cos(fYaw) * 0.26,
          y + Math.sin(fYaw) * 0.26,
          zBase + 0.16,
          0.56,
          0.48,
          0.48,
          8,
          3,
          rgb(198, 66, 44),
          MAT.PLASTER,
          { yaw: fYaw },
        )
        batch.cylinder(
          [x - Math.cos(fYaw) * 0.52, y - Math.sin(fYaw) * 0.52, zBase + 0.44],
          [x - Math.cos(fYaw) * 0.72, y - Math.sin(fYaw) * 0.72, zBase + 0.70],
          0.06,
          0.045,
          5,
          stemCol,
          MAT.WOOD,
        )
      } else {
        // Goiaba: verde-sálvia fosca arredondada com coroa marrom seca (~1.36 unid!)
        batch.dome(x, y, zBase + 0.05, 0.68, 0.68, 0.72, 10, 4, rgb(138, 168, 56), MAT.PLASTER)
        batch.dome(x, y, zBase + 0.72, 0.15, 0.15, 0.08, 6, 2, stemCol, MAT.WOOD)
        batch.cylinder([x, y, zBase + 0.74], [x + 0.08, y, zBase + 0.98], 0.05, 0.04, 5, stemCol, MAT.WOOD)
        batch.dome(x + 0.28, y - 0.05, zBase + 0.84, 0.28, 0.14, 0.06, 5, 2, leafCol, MAT.PLASTER, { yaw: fYaw })
      }
      break
    }
    case 'mala': {
      const mYaw = ((o.id ?? 1) * 1.1) % (Math.PI * 2)
      const items = o.items || []
      const fill = o.fillRatio ?? bagLoad(items, true).fillRatio
      emitBackpack3D(batch, x, y, zBase, mYaw, 0.14, 0, fill, items, false)
      break
    }
  }
}

// =========================================================================
// EDIFICAÇÕES 3D COMPLETAS (EXTERIOR 360° + CORTE ARQUITETÔNICO DE INTERIOR)
// =========================================================================
function emitWindowsOnFace(batch, face, x0, y0, x1, y1, zFloor, trimCol, litSeed, skipDoorX = null) {
  const z0 = zFloor + 5.2,
    z1 = zFloor + 12.2
  const eps = 0.25
  if (face === 'south' || face === 'north') {
    const w = x1 - x0
    const count = Math.max(1, Math.min(4, Math.floor((w - 8) / 11)))
    const y = face === 'south' ? y1 + eps : y0 - eps
    const ny = face === 'south' ? 1 : -1
    for (let i = 0; i < count; i++) {
      const wx = x0 + ((i + 0.5) * w) / count
      if (skipDoorX != null && Math.abs(wx - skipDoorX) < 8.5) continue
      const lit = noise(Math.round(wx), Math.round(zFloor), litSeed) > 0.45
      const gCol = lit ? rgb(230, 184, 114) : rgb(52, 66, 76)
      const gMat = lit ? MAT.EMISSIVE : MAT.GLASS
      batch.beveledBox(wx - 3.2, y - 0.35, z0 - 0.5, wx + 3.2, y + 0.35, z1 + 0.5, 0.14, trimCol, MAT.WOOD)
      batch.beveledBox(wx - 3.45, y - 0.42, z0 - 0.72, wx + 3.45, y + 0.52, z0 - 0.2, 0.12, trimCol, MAT.STONE)
      if (ny > 0)
        batch.quad([wx - 2.6, y + 0.38, z0], [wx + 2.6, y + 0.38, z0], [wx + 2.6, y + 0.38, z1], [wx - 2.6, y + 0.38, z1], [0, 1, 0], 5.2, 7.0, gCol, gMat, 0.9, 0.95)
      else
        batch.quad([wx + 2.6, y - 0.38, z0], [wx - 2.6, y - 0.38, z0], [wx - 2.6, y - 0.38, z1], [wx + 2.6, y - 0.38, z1], [0, -1, 0], 5.2, 7.0, gCol, gMat, 0.9, 0.95)
    }
  } else {
    const d = y1 - y0
    const count = Math.max(1, Math.min(3, Math.floor((d - 6) / 11)))
    const x = face === 'east' ? x1 + eps : x0 - eps
    const nx = face === 'east' ? 1 : -1
    for (let i = 0; i < count; i++) {
      const wy = y0 + ((i + 0.5) * d) / count
      const lit = noise(Math.round(wy), Math.round(zFloor + 7), litSeed) > 0.45
      const gCol = lit ? rgb(230, 184, 114) : rgb(52, 66, 76)
      const gMat = lit ? MAT.EMISSIVE : MAT.GLASS
      batch.beveledBox(x - 0.35, wy - 3.0, z0 - 0.5, x + 0.35, wy + 3.0, z1 + 0.5, 0.14, trimCol, MAT.WOOD)
      batch.beveledBox(x - 0.42, wy - 3.25, z0 - 0.72, x + 0.52, wy + 3.25, z0 - 0.2, 0.12, trimCol, MAT.STONE)
      if (nx > 0)
        batch.quad([x + 0.38, wy + 2.4, z0], [x + 0.38, wy - 2.4, z0], [x + 0.38, wy - 2.4, z1], [x + 0.38, wy + 2.4, z1], [1, 0, 0], 4.8, 7.0, gCol, gMat, 0.9, 0.95)
      else
        batch.quad([x - 0.38, wy - 2.4, z0], [x - 0.38, wy + 2.4, z0], [x - 0.38, wy + 2.4, z1], [x - 0.38, wy - 2.4, z1], [-1, 0, 0], 4.8, 7.0, gCol, gMat, 0.9, 0.95)
    }
  }
}

// Porta arquitetônica 3D vedada: soleira contínua em toda a espessura da parede (ZERO buraco no chão!),
// batente/forra embutido exatamente no vão da parede (ZERO folga/buraco na parede!) e degrau chanfrado.
function emitDoorway3D(batch, doorX, ySouth, doorW, doorH, trimCol, leafCol, openAmt, glass = false, cutH = null, isExterior = false) {
  const hw = doorW * 0.5
  const wt = WALL_THICKNESS
  const jambW = 0.72
  const innerHw = hw - jambW
  const floorZ = 0.92
  const isCut = cutH != null && cutH < doorH
  const topZ = isCut ? cutH : doorH

  // 1) Degrau externo de pedra chanfrado rente ao piso interno (sem quinas pontiagudas!)
  batch.beveledBox(doorX - hw - 1.5, ySouth, 0, doorX + hw + 1.5, ySouth + 2.5, floorZ - 0.02, 0.22, rgb(156, 148, 134), MAT.STONE)

  // 2) Soleira contínua cobrindo 100% da espessura da parede [ySouth - wt .. ySouth], vedando o chão!
  batch.box(
    doorX - hw - 0.08,
    ySouth - wt - 0.14,
    0,
    doorX + hw + 0.08,
    ySouth + 0.14,
    floorZ,
    rgb(166, 152, 130),
    MAT.STONE,
    { aoBot: 0.72, aoTop: 0.92 },
  )

  // 3) Batentes laterais (forras) embutidos DENTRO do vão da parede, envolvendo toda a espessura [ySouth - wt .. ySouth]
  const yIn = ySouth - wt - 0.08
  const yOut = ySouth + 0.08
  batch.box(doorX - hw, yIn, floorZ, doorX - innerHw, yOut, topZ, trimCol, MAT.WOOD)
  batch.box(doorX + innerHw, yIn, floorZ, doorX + hw, yOut, topZ, trimCol, MAT.WOOD)

  // Alisares chanfrados (moldura externa + interna cobrindo a junta batente/alvenaria sem folga!)
  const casW = 0.62
  batch.beveledBox(doorX - hw - casW, ySouth, floorZ, doorX - innerHw + 0.05, ySouth + 0.34, topZ, 0.08, trimCol, MAT.WOOD)
  batch.beveledBox(doorX + innerHw - 0.05, ySouth, floorZ, doorX + hw + casW, ySouth + 0.34, topZ, 0.08, trimCol, MAT.WOOD)
  if (!isExterior) {
    batch.beveledBox(doorX - hw - casW, ySouth - wt - 0.26, floorZ, doorX - innerHw + 0.05, ySouth - wt, topZ, 0.08, trimCol, MAT.WOOD)
    batch.beveledBox(doorX + innerHw - 0.05, ySouth - wt - 0.26, floorZ, doorX + hw + casW, ySouth - wt, topZ, 0.08, trimCol, MAT.WOOD)
  }

  if (isCut) return

  // 4) Batente superior (cabeceira) + alisar superior chanfrado, selando exatamente até z = doorH!
  batch.box(doorX - hw, yIn, doorH - jambW, doorX + hw, yOut, doorH, trimCol, MAT.WOOD)
  batch.beveledBox(doorX - hw - casW, ySouth, doorH - jambW, doorX + hw + casW, ySouth + 0.38, doorH + 0.68, 0.1, trimCol, MAT.WOOD)
  if (!isExterior) {
    batch.beveledBox(doorX - hw - casW, ySouth - wt - 0.26, doorH - jambW, doorX + hw + casW, ySouth - wt, doorH + 0.68, 0.1, trimCol, MAT.WOOD)
  }

  // 5) Folha da porta dimensionada exatamente para o vão livre [doorX - innerHw .. doorX + innerHw] x [floorZ .. doorH - jambW]
  const leafTop = doorH - jambW
  if (isExterior) {
    // Em fachada externa fechada, nicho sombreado interno + folha encaixada no batente
    if (openAmt > 0.35) {
      batch.quad(
        [doorX - innerHw, ySouth + 0.04, floorZ],
        [doorX + innerHw, ySouth + 0.04, floorZ],
        [doorX + innerHw, ySouth + 0.04, leafTop],
        [doorX - innerHw, ySouth + 0.04, leafTop],
        [0, 1, 0],
        innerHw * 2,
        leafTop - floorZ,
        rgb(48, 36, 26),
        MAT.WOOD,
        0.55,
        0.65,
      )
    } else {
      batch.beveledBox(doorX - innerHw, ySouth - 0.08, floorZ, doorX + innerHw, ySouth + 0.24, leafTop, 0.08, leafCol, glass ? MAT.GLASS : MAT.WOOD)
      if (!glass) {
        batch.dome(doorX + innerHw - 0.95, ySouth + 0.34, floorZ + (leafTop - floorZ) * 0.47, 0.28, 0.26, 0.28, 6, 3, rgb(212, 168, 86), MAT.METAL)
      }
    }
  } else if (openAmt > 0.35) {
    // Porta fisicamente aberta para dentro, articulada na dobradiça esquerda do batente!
    const innerW = innerHw * 2
    batch.beveledBox(
      doorX - innerHw,
      ySouth - wt - innerW * 0.78,
      floorZ,
      doorX - innerHw + 0.62,
      ySouth - wt + 0.06,
      leafTop,
      0.08,
      leafCol,
      glass ? MAT.GLASS : MAT.WOOD,
    )
  } else {
    batch.beveledBox(doorX - innerHw, ySouth - 0.72, floorZ, doorX + innerHw, ySouth - 0.14, leafTop, 0.08, leafCol, glass ? MAT.GLASS : MAT.WOOD)
    if (!glass) {
      batch.dome(doorX + innerHw - 0.95, ySouth - 0.04, floorZ + (leafTop - floorZ) * 0.47, 0.26, 0.24, 0.26, 6, 3, rgb(212, 168, 86), MAT.METAL)
    }
  }
}

export function emitBuilding3D(batch, o, opts = {}) {
  const { cutaway = false, activeFloor = 0, interior = null, camAngle = 0, bodyInsideFurnId = null, doorOpen = false, worldSeed = 0 } = opts
  const fp = buildingFootprint(o)
  const { x0, x1, y0, y1 } = fp
  const v = buildingVariant(o)
  const seed = 700 + (o.id || 0) * 43 + v * 17

  const isPredio = o.type === 'predio'
  const isShop = o.type === 'loja' || o.type === 'farmacia'
  const isCabin = o.type === 'cabana'
  const isRoom = o.type === 'comodo'

  const pal = isPredio
    ? BLDG_PALETTES[v % BLDG_PALETTES.length]
    : isShop
      ? {
          wall: o.type === 'farmacia' ? rgb(224, 222, 214) : rgb(206, 188, 158),
          band: rgb(156, 142, 122),
          trim: rgb(88, 62, 42),
          roof: v % 2 ? 'flat' : 'hipped',
          floors: 1,
          awning:
            o.type === 'farmacia'
              ? v % 2
                ? rgb(42, 118, 98)
                : rgb(162, 52, 44)
              : v % 2
                ? rgb(152, 82, 48)
                : rgb(40, 92, 118),
        }
      : isCabin
        ? { wall: rgb(146, 102, 62), roof: rgb(118, 78, 44), trim: rgb(84, 54, 32), style: 'gable', floors: 1, wood: true }
        : isRoom
          ? { wall: rgb(174, 166, 154), roof: rgb(138, 134, 126), trim: rgb(86, 66, 48), style: 'modern', floors: 1 }
          : HOUSE_PALETTES[v % HOUSE_PALETTES.length]

  const totalFloors = interior?.totalFloors ?? buildingFloors(o)
  const wallMat = pal.brick ? MAT.BRICK : pal.wood ? MAT.WOOD : MAT.PLASTER
  const wallCol = pal.wall
  const trimCol = pal.trim ?? rgb(86, 64, 46)
  const doorX = Math.round((x0 + x1) * 0.5)
  const doorW = isPredio ? 11.4 : isShop ? 10.0 : 9.0
  const doorH = 14.8

  // =========================================================================
  // MODO CORTE ARQUITETÔNICO 3D (mostra interior completo do andar ativo!)
  // =========================================================================
  if (cutaway) {
    // Determina quais paredes estão voltadas para a câmera para rebaixá-las no corte 3D
    // worldToCam().y = -dx*sin(a) + dy*cos(a) -> vetor frontal na direção da câmera = (-sin(a), cos(a))
    const frontX = -Math.sin(camAngle),
      frontY = Math.cos(camAngle)
    const cutSouth = frontY > 0.30
    const cutNorth = frontY < -0.30
    const cutEast = frontX > 0.30
    const cutWest = frontX < -0.30
    const wt = 1.6

    for (let f = 0; f <= Math.min(activeFloor, totalFloors - 1); f++) {
      const z0 = f * FLOOR_H
      const isTop = f === activeFloor
      // Usa o interior persistido ou a MESMA planta baixa validada de floorplan.js (zero gambiarra!)
      const floorData = interior?.floors?.[f] ?? generateFloorPlan(o, f, totalFloors, worldSeed)
      const [fCol, fMat] = floorColor(floorData?.material ?? (f === 0 ? 'madeira' : 'taco'))

      // Piso 3D interno do andar com abertura real de poço de escada nos andares superiores!
      emitFloorSlabWithHole(batch, x0 + wt, y0 + wt, x1 - wt, y1 - wt, z0, z0 + 0.9, floorData?.stairs?.hole ?? null, fCol, fMat)

      const hN = isTop && cutNorth ? 3.2 : FLOOR_H
      const hS = isTop && cutSouth ? 3.2 : FLOOR_H
      const hE = isTop && cutEast ? 3.2 : FLOOR_H
      const hW = isTop && cutWest ? 3.2 : FLOOR_H
      const capCol = rgb(44, 42, 40)

      // 4 paredes 3D com espessura real e recorte limpo nas voltadas à câmera
      batch.box(x0, y0, z0, x1, y0 + wt, z0 + hN, wallCol, wallMat, { topCol: hN < FLOOR_H ? capCol : wallCol })
      // Parede sul com vão real da porta no térreo + VERGA/BANDEIRA fechando acima do batente (ZERO buraco!)
      if (f === 0) {
        batch.box(x0, y1 - wt, z0, doorX - doorW * 0.5, y1, z0 + hS, wallCol, wallMat, { topCol: hS < FLOOR_H ? capCol : wallCol })
        batch.box(doorX + doorW * 0.5, y1 - wt, z0, x1, y1, z0 + hS, wallCol, wallMat, { topCol: hS < FLOOR_H ? capCol : wallCol })
        if (hS > doorH) {
          batch.box(doorX - doorW * 0.5, y1 - wt, z0 + doorH, doorX + doorW * 0.5, y1, z0 + hS, wallCol, wallMat, {
            topCol: hS < FLOOR_H ? capCol : wallCol,
          })
        }
        emitDoorway3D(batch, doorX, y1, doorW, doorH, trimCol, rgb(104, 68, 42), 1, isPredio || isShop, hS < FLOOR_H ? hS : null, false)
      } else {
        batch.box(x0, y1 - wt, z0, x1, y1, z0 + hS, wallCol, wallMat, { topCol: hS < FLOOR_H ? capCol : wallCol })
      }
      batch.box(x0, y0 + wt, z0, x0 + wt, y1 - wt, z0 + hW, wallCol, wallMat, { topCol: hW < FLOOR_H ? capCol : wallCol })
      batch.box(x1 - wt, y0 + wt, z0, x1, y1 - wt, z0 + hE, wallCol, wallMat, { topCol: hE < FLOOR_H ? capCol : wallCol })

      // Janelas nas paredes internas inteiras
      if (hN === FLOOR_H) emitWindowsOnFace(batch, 'north', x0, y0, x1, y1, z0, trimCol, seed + f)
      if (hW === FLOOR_H) emitWindowsOnFace(batch, 'west', x0, y0, x1, y1, z0, trimCol, seed + f)
      if (hE === FLOOR_H) emitWindowsOnFace(batch, 'east', x0, y0, x1, y1, z0, trimCol, seed + f)

      // Rodapés, janelas internas, tapete e quadros nas paredes inteiras
      if (isTop)
        emitInteriorDecor3D(
          batch,
          floorData,
          x0,
          y0,
          x1,
          y1,
          z0,
          wt,
          hN,
          hW,
          hE,
          hS,
          f === 0 ? doorX : null,
          doorW,
          Boolean(floorData?.stairs),
        )

      // Mobília 3D orientada, escadas arquitetônicas e objetos colecionáveis deste andar!
      // Em pavimentos fechados abaixo do andar ativo, emite apenas a escada visível pelo poço (otimização 3D!)
      if (floorData?.items) {
        for (const item of floorData.items) {
          if (isTop || item.type === 'escada_interior') {
            emitFurniture3D(batch, item, z0 + 0.9 + (item.surfaceZ || 0), bodyInsideFurnId)
          }
        }
      }
    }
    return
  }

  // =========================================================================
  // MODO EXTERIOR 3D COMPLETO (4 FACHADAS + TELHADO 3D + SACADAS + TOLDOS)
  // =========================================================================
  const totalH = totalFloors * FLOOR_H
  // Embasamento de pedra chanfrado (sem cantos pontiagudos!)
  batch.beveledBox(x0 - 0.5, y0 - 0.5, 0, x1 + 0.5, y1 + 0.5, 2.4, 0.32, rgb(118, 114, 108), MAT.STONE)
  // Corpo principal 3D com 4 paredes reais
  batch.box(x0, y0, 2.4, x1, y1, totalH, wallCol, wallMat, { top: false })

  // Frisos horizontais chanfrados de laje e janelas em todas as 4 fachadas de cada andar
  for (let f = 0; f < totalFloors; f++) {
    const zf = f * FLOOR_H
    if (f > 0) {
      batch.beveledBox(x0 - 0.8, y0 - 0.8, zf - 0.6, x1 + 0.8, y1 + 0.8, zf + 0.9, 0.24, pal.band ?? trimCol, MAT.PLASTER)
    }
    emitWindowsOnFace(batch, 'south', x0, y0, x1, y1, zf, trimCol, seed + f, f === 0 ? doorX : null)
    emitWindowsOnFace(batch, 'north', x0, y0, x1, y1, zf, trimCol, seed + f + 10)
    emitWindowsOnFace(batch, 'east', x0, y0, x1, y1, zf, trimCol, seed + f + 20)
    emitWindowsOnFace(batch, 'west', x0, y0, x1, y1, zf, trimCol, seed + f + 30)

    // Sacadas de ferro com laje chanfrada e gradil tubular cilíndrico nos andares superiores
    if (f > 0 && (isPredio || v === 4)) {
      batch.beveledBox(x0 + 3, y1, zf + 0.8, x1 - 3, y1 + 2.8, zf + 1.8, 0.22, pal.band ?? rgb(126, 126, 122), MAT.STONE)
      const ironR = rgb(48, 52, 56)
      batch.cylinder([x0 + 3.2, y1 + 2.55, zf + 5.1], [x1 - 3.2, y1 + 2.55, zf + 5.1], 0.22, 0.22, 6, ironR, MAT.METAL, { capEnds: true })
      batch.cylinder([x0 + 3.2, y1 + 0.1, zf + 5.1], [x0 + 3.2, y1 + 2.55, zf + 5.1], 0.2, 0.2, 6, ironR, MAT.METAL)
      batch.cylinder([x1 - 3.2, y1 + 0.1, zf + 5.1], [x1 - 3.2, y1 + 2.55, zf + 5.1], 0.2, 0.2, 6, ironR, MAT.METAL)
      const bars = Math.max(4, Math.floor((x1 - x0 - 6.4) / 3.5))
      for (let bi = 0; bi <= bars; bi++) {
        const bx = x0 + 3.2 + ((x1 - x0 - 6.4) * bi) / bars
        batch.cylinder([bx, y1 + 2.55, zf + 1.8], [bx, y1 + 2.55, zf + 5.1], 0.14, 0.14, 5, ironR, MAT.METAL)
      }
    }
  }

  // Porta de entrada humana 3D na fachada sul (vedada com soleira e batente rente!)
  emitDoorway3D(
    batch,
    doorX,
    y1,
    doorW,
    doorH,
    trimCol,
    isPredio || isShop || pal.style === 'modern' ? rgb(196, 168, 122) : rgb(104, 68, 42),
    doorOpen ? 1 : 0,
    isPredio || isShop || pal.style === 'modern',
    null,
    true,
  )

  // Detalhes arquitetônicos por tipologia (varanda com colunas torneadas, toldo chanfrado, chaminé chanfrada)
  if (pal.style === 'veranda') {
    batch.beveledBox(x0 + 2, y1, totalH - 2.2, x1 - 2, y1 + 5.5, totalH - 0.6, 0.24, trimCol, MAT.WOOD)
    for (const px of [x0 + 3.5, (x0 + x1) * 0.5 - 8, x1 - 3.5]) {
      batch.beveledBox(px - 1.0, y1 + 3.7, 0, px + 1.0, y1 + 5.7, 1.35, 0.2, rgb(146, 140, 130), MAT.STONE)
      batch.cylinder([px, y1 + 4.7, 1.35], [px, y1 + 4.7, totalH - 2.2], 0.68, 0.58, 8, trimCol, MAT.WOOD)
    }
  }
  if (pal.awning) {
    batch.roofSlope(
      [
        [x0 - 1.0, y1 + 4.8, 13.8],
        [x1 + 1.0, y1 + 4.8, 13.8],
        [x1 + 1.0, y1, 16.0],
        [x0 - 1.0, y1, 16.0],
      ],
      pal.awning,
      MAT.FABRIC,
      0.78,
      0.96,
    )
    batch.cylinder([x0 - 1.0, y1 + 4.8, 13.8], [x1 + 1.0, y1 + 4.8, 13.8], 0.28, 0.28, 6, pal.awning, MAT.FABRIC, { capEnds: true })
  }
  if (o.type === 'farmacia') {
    const cx = (x0 + x1) * 0.5
    batch.beveledBox(cx - 4.2, y1 + 0.3, totalH - 4.2, cx + 4.2, y1 + 1.4, totalH + 4.2, 0.24, rgb(238, 236, 226), MAT.PLASTER)
    batch.box(cx - 2.8, y1 + 1.4, totalH - 0.9, cx + 2.8, y1 + 1.8, totalH + 0.9, rgb(196, 42, 36), MAT.EMISSIVE)
    batch.box(cx - 0.9, y1 + 1.4, totalH - 2.8, cx + 0.9, y1 + 1.8, totalH + 2.8, rgb(196, 42, 36), MAT.EMISSIVE)
  }

  // Telhado 3D real no topo + sincronia 1-para-1 entre chaminé externa e lareira/fogão interno!
  const profile = buildingProfile(o, worldSeed)
  const floor0 = interior?.floors?.[0] ?? generateFloorPlan(o, 0, totalFloors, worldSeed)
  const chimney = floor0?.chimney ?? null

  const emitRoofChimney = (ch, roofBaseZ) => {
    if (!ch) return
    const cx = clamp(ch.x, x0 + 4.5, x1 - 4.5)
    const cy = clamp(ch.y, y0 + 4.5, y1 - 4.5)
    const topZ = roofBaseZ + 11.8
    const brickCol = ch.kind === 'lareira' ? rgb(146, 76, 54) : rgb(126, 72, 54)
    batch.beveledBox(cx - 2.1, cy - 2.1, roofBaseZ + 1.2, cx + 2.1, cy + 2.1, topZ, 0.22, brickCol, MAT.BRICK)
    // Remate de tijolo escalonado + chaminé cerâmica cilíndrica torneada no topo!
    batch.beveledBox(cx - 2.45, cy - 2.45, topZ, cx + 2.45, cy + 2.45, topZ + 1.0, 0.24, rgb(124, 118, 110), MAT.STONE)
    batch.lathe(cx, cy, topZ + 1.0, [[0.95, 0], [0.82, 1.4], [1.05, 1.9], [0.75, 2.0]], 8, rgb(164, 86, 56), MAT.TILE_ROOF)
  }

  if (isPredio) {
    if (pal.roof === 'hipped') {
      batch.hippedRoof(x0 - 2, y0 - 2, x1 + 2, y1 + 2, totalH, 9.5, v === 6 ? rgb(104, 88, 78) : rgb(148, 74, 48), MAT.TILE_ROOF)
      emitRoofChimney(chimney, totalH)
    } else {
      batch.flatRoof(x0 - 0.6, y0 - 0.6, x1 + 0.6, y1 + 0.6, totalH, pal.band ?? wallCol, rgb(110, 108, 102), seed, {
        garden: pal.roof === 'garden',
        solarium: profile.hasSolarium,
        usage: profile.usage,
      })
    }
  } else if (isShop) {
    if (pal.roof === 'flat') {
      batch.flatRoof(x0 - 0.6, y0 - 0.6, x1 + 0.6, y1 + 0.6, totalH, pal.band, rgb(110, 106, 100), seed, {
        penthouse: false,
        tank: false,
        usage: 'comercial',
      })
    } else {
      batch.hippedRoof(x0 - 2.2, y0 - 2.2, x1 + 2.2, y1 + 2.2, totalH, 8.8, v % 2 ? rgb(154, 80, 50) : rgb(122, 74, 56), MAT.TILE_ROOF)
    }
  } else if (pal.style === 'gable' || pal.style === 'crafted') {
    batch.gableRoof(x0, y0, x1, y1, totalH, 10.5, wallCol, pal.roof, MAT.TILE_ROOF)
    emitRoofChimney(chimney, totalH)
  } else if (pal.style === 'modern') {
    batch.flatRoof(x0 - 0.8, y0 - 0.8, x1 + 0.8, y1 + 0.8, totalH, pal.roof, rgb(112, 110, 104), seed, {
      penthouse: false,
      tank: false,
      garden: v === 3,
      solarium: v === 3,
      usage: 'residencial',
    })
  } else {
    batch.hippedRoof(x0 - 2.4, y0 - 2.4, x1 + 2.4, y1 + 2.4, totalH, 9.5, pal.roof, MAT.TILE_ROOF)
    emitRoofChimney(chimney, totalH)
  }
}

export function buildWorldMeshes(batch, items, opts = {}) {
  batch.reset()
  const {
    inside = null,
    inFurniture = null,
    interiors = {},
    peek = null,
    camAngle = 0,
    body = null,
    worldSeed = 0,
  } = opts
  const bodyInsideFurnId = inFurniture?.id ?? null

  for (const o of items) {
    if (!MESH_TYPES.has(o.type)) continue
    if (o.type === 'pedra') {
      emitRock3D(batch, o, worldSeed)
    } else if (['casa', 'predio', 'loja', 'farmacia', 'cabana', 'comodo'].includes(o.type)) {
      const isInsideThis = inside?.buildingId === o.id
      const isPeekingThis = !inside && peek?.buildingId === o.id
      const cutaway = isInsideThis || isPeekingThis
      const activeFloor = isInsideThis ? inside.floor : isPeekingThis ? peek.floor : 0
      const nearDoor = body && !inside && Math.hypot(body.x - o.x, body.y - o.y) < 28
      emitBuilding3D(batch, o, {
        cutaway,
        activeFloor,
        interior: interiors[o.id] ?? null,
        camAngle,
        bodyInsideFurnId: isInsideThis ? bodyInsideFurnId : null,
        doorOpen: cutaway || nearDoor,
        worldSeed,
      })
    } else {
      emitFurniture3D(batch, o, 0, !inside ? bodyInsideFurnId : null)
    }
  }
  return batch.count
}
