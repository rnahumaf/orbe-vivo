import { clamp } from './land.js'

// Motor botânico generativo/estocástico 3D para árvores do Orbe Vivo.
// Gera cada árvore individualmente (tronco curvo com raízes tubulares, ramificação
// recursiva obedecendo à lei de Leonardo da Vinci r_p^n = sum(r_c^n), galhos primários,
// secundários, raminhos terminais e tufos de folhas/flores 3D acoplados aos galhos).
// Sem sprites pixelados: geometria vetorial 3D real + shader analítico de folhas em alta resolução.

export const FOLIAGE_STRIDE = 10 // x, y, z, size, seed, shapeSpecies, r, g, b, ao

// IDs de material de casca no MESH3D_FS
export const MAT_BARK_FISSURED = 10 // casca fissurada (ipê, mangueira, amoreira, laranjeira, araucária)
export const MAT_BARK_PEELING = 11 // casca lisa descamante rajada (pitangueira, goiabeira)

const rgb = (r, g, b, a = 1) => [
  Math.pow(r / 255, 2.2),
  Math.pow(g / 255, 2.2),
  Math.pow(b / 255, 2.2),
  a,
]

// PRNG determinístico de alta qualidade (Mulberry32) para geração estocástica reprodutível por árvore
function makeRng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Perfis botânicos reais das 7 espécies de public/nature.js
// shape: 0=elíptica pequena (pitangueira/goiabeira), 1=lobada/citrus (amoreira/laranjeira),
//        2=lanceolada longa pendente (mangueira), 3=leque de acículas (araucária), 4=flor de ipê
export const SPECIES_BOTANY = [
  // 0: Pitangueira (Eugenia uniflora) — múltiplos troncos sinuosos, casca canela-acinzentada lisa descamante,
  // galhos abertos e sinuosos, folhagem miúda densa verde-escura com brotos novos acobreados/avermelhados e pitangas rubras
  {
    name: 'pitangueira',
    arch: 'multistem',
    barkMat: MAT_BARK_PEELING,
    barkCol: rgb(118, 92, 74),
    twigCol: rgb(96, 74, 58),
    shape: 0,
    height: [16, 23, 30],
    trunkR: [0.95, 1.45, 2.05],
    spread: [0.68, 0.85, 1.05],
    leafCol: rgb(42, 86, 36),
    tipCol: rgb(134, 62, 34), // brotos jovens bronze-avermelhados típicos da pitangueira!
    leafSize: [3.2, 4.0, 4.7],
    leafDensity: 1.28,
    fruitCol: rgb(198, 28, 24),
  },
  // 1: Amoreira (Morus nigra) — tronco escuro nodoso, copa ampla e generosa verde-escura com amoras arroxeadas
  {
    name: 'amoreira',
    arch: 'spreading',
    barkMat: MAT_BARK_FISSURED,
    barkCol: rgb(78, 60, 46),
    twigCol: rgb(68, 52, 40),
    shape: 1,
    height: [17, 25, 34],
    trunkR: [1.1, 1.75, 2.55],
    spread: [0.72, 0.92, 1.12],
    leafCol: rgb(46, 90, 38),
    tipCol: rgb(74, 118, 46),
    leafSize: [3.8, 4.8, 5.6],
    leafDensity: 1.15,
    fruitCol: rgb(74, 24, 72),
  },
  // 2: Laranjeira (Citrus sinensis) — porte equilibrado, tronco firme, copa densa arredondada verde-cítrica com laranjas
  {
    name: 'laranjeira',
    arch: 'citrus',
    barkMat: MAT_BARK_FISSURED,
    barkCol: rgb(92, 76, 58),
    twigCol: rgb(74, 64, 48),
    shape: 1,
    height: [15, 22, 29],
    trunkR: [1.0, 1.55, 2.15],
    spread: [0.62, 0.78, 0.92],
    leafCol: rgb(38, 84, 34),
    tipCol: rgb(72, 122, 44),
    leafSize: [3.4, 4.2, 4.9],
    leafDensity: 1.22,
    fruitCol: rgb(228, 122, 22),
  },
  // 3: Mangueira (Mangifera indica) — tronco largo com raízes tubulares, grandes ramos arqueados, copa frondosa pendente
  {
    name: 'mangueira',
    arch: 'grand',
    barkMat: MAT_BARK_FISSURED,
    barkCol: rgb(72, 58, 46),
    twigCol: rgb(64, 52, 42),
    shape: 2,
    height: [19, 29, 41],
    trunkR: [1.3, 2.15, 3.25],
    spread: [0.78, 1.02, 1.26],
    leafCol: rgb(34, 74, 32),
    tipCol: rgb(88, 114, 38),
    leafSize: [4.2, 5.4, 6.4],
    leafDensity: 1.32,
    fruitCol: rgb(232, 168, 34),
  },
  // 4: Goiabeira (Psidium guajava) — casca muito clara, lisa, rajada e descamante, ramos tortuosos abertos
  {
    name: 'goiabeira',
    arch: 'tortuous',
    barkMat: MAT_BARK_PEELING,
    barkCol: rgb(146, 126, 102),
    twigCol: rgb(118, 102, 82),
    shape: 0,
    height: [15, 22, 29],
    trunkR: [0.95, 1.48, 2.08],
    spread: [0.72, 0.92, 1.12],
    leafCol: rgb(62, 96, 48),
    tipCol: rgb(94, 128, 62),
    leafSize: [3.5, 4.4, 5.2],
    leafDensity: 1.08,
    fruitCol: rgb(142, 178, 62),
  },
  // 5: Araucária (Araucaria angustifolia) — tronco alto, reto e nu na base; copa candelabro aberta no topo!
  {
    name: 'araucaria',
    arch: 'araucaria',
    barkMat: MAT_BARK_FISSURED,
    barkCol: rgb(84, 66, 54),
    twigCol: rgb(72, 58, 48),
    shape: 3,
    height: [22, 34, 48],
    trunkR: [1.05, 1.65, 2.25],
    spread: [0.78, 1.08, 1.38],
    leafCol: rgb(26, 62, 32),
    tipCol: rgb(52, 98, 46),
    leafSize: [2.4, 3.1, 3.8],
    leafDensity: 1.05,
    fruitCol: null,
  },
  // 6: Ipê-Roxo (Handroanthus impetiginosus) — tronco escuro profundamente fissurado, galhos esculturais abertos
  // e nuvens floridas magenta-violeta deixando os galhos escuros visíveis por entre as flores
  {
    name: 'ipe',
    arch: 'flowering',
    barkMat: MAT_BARK_FISSURED,
    barkCol: rgb(64, 54, 48),
    twigCol: rgb(54, 46, 42),
    shape: 4,
    height: [18, 28, 39],
    trunkR: [1.15, 1.85, 2.7],
    spread: [0.76, 1.02, 1.24],
    leafCol: rgb(176, 54, 128),
    tipCol: rgb(228, 122, 186),
    leafSize: [4.0, 5.1, 6.2],
    leafDensity: 1.18,
    fruitCol: null,
  },
]

function norm3(v) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1
  return [v[0] / len, v[1] / len, v[2] / len]
}

function add3(a, b, s = 1) {
  return [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]
}

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
}

function perpBasis(dir) {
  const up = Math.abs(dir[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]
  const u = norm3(cross3(dir, up))
  const v = norm3(cross3(dir, u))
  return [u, v]
}

// Gera o esqueleto 3D completo (raízes, tronco, galhos recursivos, tufos de folhagem e frutos)
// de forma 100% estocástica e determinística para qualquer árvore.
export function generateTreeData(tree, worldSeed = 0) {
  const spIdx = clamp(tree.species ?? 0, 0, SPECIES_BOTANY.length - 1)
  const stage = clamp(tree.stage ?? 2, 0, 2)
  const sp = SPECIES_BOTANY[spIdx]
  const treeSeed =
    ((tree.id ?? 1) * 2654435761 + spIdx * 1013904223 + stage * 1664525 + (worldSeed | 0) * 374761393) >>> 0
  const rand = makeRng(treeSeed)
  const jitter = (amp) => (rand() - 0.5) * 2 * amp

  const baseH = sp.height[stage] * (0.88 + rand() * 0.24)
  const baseR = sp.trunkR[stage] * (0.9 + rand() * 0.2)
  const spread = sp.spread[stage]
  const ox = tree.x ?? 0
  const oy = tree.y ?? 0

  const segments = [] // { p0, p1, r0, r1, depth, col, mat, isRoot }
  const foliage = [] // { x, y, z, size, seed, shape, col, ao, depth }
  const fruits = [] // { x, y, z, r, col }

  const pushSeg = (p0, p1, r0, r1, depth, isRoot = false) => {
    segments.push({
      p0,
      p1,
      r0,
      r1,
      depth,
      isRoot,
      col: depth <= 1 ? sp.barkCol : sp.twigCol,
      mat: sp.barkMat,
    })
  }

  // 1. Colo radicular orgânico contínuo com o tronco (sem degrau nem "pernas de aranha")
  pushSeg([ox, oy, -0.2], [ox, oy, baseR * 0.95], baseR * 1.38, baseR, 0, true)
  const rootCount = stage === 0 ? 3 : sp.arch === 'grand' ? 5 : 4
  const rootAngle0 = rand() * Math.PI * 2
  for (let i = 0; i < rootCount; i++) {
    const ang = rootAngle0 + (i / rootCount) * Math.PI * 2 + jitter(0.28)
    const reach = baseR * (1.32 + rand() * 0.42)
    const startZ = baseR * (0.55 + rand() * 0.28)
    const pTop = [ox + Math.cos(ang) * baseR * 0.48, oy + Math.sin(ang) * baseR * 0.48, startZ]
    const pFoot = [ox + Math.cos(ang) * reach, oy + Math.sin(ang) * reach, 0]
    pushSeg(pTop, pFoot, baseR * 0.42, baseR * 0.14, 0, true)
  }

  const addCanopyCluster = (tip, dir, sizeScale, depth) => {
    const baseSize = sp.leafSize[stage] * sizeScale * (0.82 + rand() * 0.36)
    const count = Math.max(1, Math.round((stage === 0 ? 1.5 : 2.3) * sp.leafDensity * sizeScale))
    for (let k = 0; k < count; k++) {
      const offAng = rand() * Math.PI * 2
      const offRad = baseSize * (0.18 + rand() * 0.56)
      const offZ = (rand() - 0.35) * baseSize * 0.62
      const cx = tip[0] + Math.cos(offAng) * offRad + dir[0] * baseSize * 0.25
      const cy = tip[1] + Math.sin(offAng) * offRad + dir[1] * baseSize * 0.25
      const cz = Math.max(4.0, tip[2] + offZ + dir[2] * baseSize * 0.18)
      // Mistura orgânica entre folha madura e ponta/broto iluminado pelo sol
      const sunMix = clamp((cz / Math.max(8, baseH)) * 0.65 + rand() * 0.45 - 0.25, 0, 1)
      const isNewShoot = sp.name === 'pitangueira' && rand() < 0.22
      const mixT = isNewShoot ? 0.58 + rand() * 0.34 : sunMix * (sp.name === 'ipe' ? 0.65 : 0.42)
      const col = [
        sp.leafCol[0] + (sp.tipCol[0] - sp.leafCol[0]) * mixT,
        sp.leafCol[1] + (sp.tipCol[1] - sp.leafCol[1]) * mixT,
        sp.leafCol[2] + (sp.tipCol[2] - sp.leafCol[2]) * mixT,
      ]
      // Variação natural entre tufos individuais
      const lum = 0.84 + rand() * 0.32
      foliage.push({
        x: cx,
        y: cy,
        z: cz,
        size: baseSize * (0.78 + rand() * 0.42),
        seed: rand() * 997.0,
        shape: sp.shape,
        col: [col[0] * lum, col[1] * lum, col[2] * lum],
        ao: clamp(0.45 + (cz / Math.max(10, baseH)) * 0.55, 0.42, 1.0),
        depth,
      })
    }
    if (stage === 2 && sp.fruitCol && rand() < 0.24) {
      fruits.push({
        x: tip[0] + jitter(2.0),
        y: tip[1] + jitter(2.0),
        z: Math.max(4.5, tip[2] - 0.8 + jitter(1.2)),
        r: sp.name === 'pitangueira' || sp.name === 'amoreira' ? 0.55 : 0.82,
        col: sp.fruitCol,
      })
    }
  }

  // Cresce um ramo curvo subdividido em `steps` segmentos e retorna { end, dir, endR, midPoints, nodes }
  const growCurvedLimb = (start, startDir, length, rStart, rEndRaw, steps, curl, droop, depth) => {
    const rEnd = Math.min(rStart * 0.94, Math.max(0.08, rEndRaw))
    let cur = start
    let dir = norm3(startDir)
    const stepLen = length / steps
    const midPoints = []
    const nodes = [cur]
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps
      const t1 = (i + 1) / steps
      const r0 = rStart + (rEnd - rStart) * t0
      const r1 = rStart + (rEnd - rStart) * t1
      // Curvatura estocástica + fototropismo (ou queda suave em mangueira)
      const [u, v] = perpBasis(dir)
      const wobbleU = jitter(curl)
      const wobbleV = jitter(curl)
      dir = norm3([
        dir[0] + u[0] * wobbleU + v[0] * wobbleV,
        dir[1] + u[1] * wobbleU + v[1] * wobbleV,
        dir[2] + u[2] * wobbleU + v[2] * wobbleV + droop * (1 / steps),
      ])
      const next = add3(cur, dir, stepLen)
      pushSeg(cur, next, r0, r1, depth)
      cur = next
      nodes.push(cur)
      if (i >= Math.floor(steps * 0.45) && i < steps - 1) {
        midPoints.push({ pos: cur, dir, r: r1 })
      }
    }
    return { end: cur, dir, endR: rEnd, midPoints, nodes }
  }

  // =========================================================================
  // ARQUITETURA ESPECIAL: ARAUCÁRIA (fuste longo limpo + candelabro aberto em taça no topo!)
  // =========================================================================
  if (sp.arch === 'araucaria') {
    const trunk = growCurvedLimb(
      [ox, oy, 0],
      [jitter(0.04), jitter(0.04), 1],
      baseH * 0.88,
      baseR,
      baseR * 0.38,
      6,
      0.025,
      0.05,
      0,
    )
    // Apenas 1–2 verticilos bem altos e abertos (78% e 98% da altura) deixando o candelabro nítido
    const whorls = stage === 0 ? 1 : 2
    for (let w = 0; w < whorls; w++) {
      const nodeIdx = whorls === 1 ? trunk.nodes.length - 1 : w === 0 ? trunk.nodes.length - 2 : trunk.nodes.length - 1
      const anchor = trunk.nodes[nodeIdx]
      const limbs = w === 0 ? 6 : 5
      const phase = rand() * Math.PI * 2 + w * 0.62
      const limbScale = (w === 0 ? 1.18 : 0.78) * spread
      for (let i = 0; i < limbs; i++) {
        const ang = phase + (i / limbs) * Math.PI * 2 + jitter(0.18)
        const limbLen = baseH * (0.30 + rand() * 0.08) * limbScale
        const rLimb = baseR * (w === 0 ? 0.28 : 0.22)
        // Arco contínuo suave em 4 segmentos (sai horizontal e curva-se organicamente para cima em taça!)
        const arcSteps = 4
        let cur = anchor
        let rCur = rLimb
        for (let st = 0; st < arcSteps; st++) {
          const t0 = st / arcSteps
          const t1 = (st + 1) / arcSteps
          const pitch = -0.10 + Math.pow(t1, 1.85) * 1.32 // curva suave sem cotovelo seco!
          const segDir = norm3([Math.cos(ang) * Math.cos(pitch), Math.sin(ang) * Math.cos(pitch), Math.sin(pitch)])
          const next = add3(cur, segDir, limbLen / arcSteps)
          const rNext = Math.max(0.16, rLimb * (1 - t1 * 0.72))
          pushSeg(cur, next, rCur, rNext, st < 2 ? 1 : 2)
          cur = next
          rCur = rNext
        }
        // Prato compacto e achatado de acículas somente na ponta erguida do candelabro!
        addCanopyCluster(cur, [0, 0, 1], 0.92, 2)
        addCanopyCluster(add3(cur, [Math.cos(ang), Math.sin(ang), 0.15], 1.6), [0, 0, 1], 0.72, 2)
      }
    }
    addCanopyCluster(add3(trunk.end, [0, 0, 1], 2.0), [0, 0, 1], 0.98, 2)
    return { segments, foliage, fruits, height: baseH, baseR, species: spIdx, stage }
  }

  // =========================================================================
  // RAMIFICAÇÃO RECURSIVA ESTOCÁSTICA (PITANGUEIRA, IPÊ, MANGUEIRA, GOIABEIRA...)
  // =========================================================================
  const maxDepth = stage === 0 ? 2 : stage === 1 ? 3 : 3

  const branchRecursive = (origin, dir, len, rStart, depth) => {
    const rEnd = Math.max(0.16, rStart * (depth === 1 ? 0.58 : 0.54))
    const steps = depth === 1 ? 3 : 2
    const curl = sp.arch === 'tortuous' || sp.arch === 'multistem' ? 0.28 : sp.arch === 'flowering' ? 0.24 : 0.18
    const droop = sp.arch === 'grand' && depth >= 2 ? -0.18 : 0.16
    const limb = growCurvedLimb(origin, dir, len, rStart, rEnd, steps, curl, droop, depth)

    if (depth >= maxDepth) {
      addCanopyCluster(limb.end, limb.dir, 1.0, depth)
      // Pequeno broto lateral na ponta para volume natural da copa
      if (limb.midPoints.length && rand() < 0.65) {
        addCanopyCluster(limb.midPoints[0].pos, limb.midPoints[0].dir, 0.72, depth)
      }
      return
    }

    // Lei de Leonardo da Vinci: área transversal conservada entre ramo-pai e filhos
    const children = depth === 1 ? (stage === 0 ? 2 : 3) : 2 + (rand() < 0.42 ? 1 : 0)
    const pipeFactor = Math.pow(1 / children, 1 / 2.15) * 1.04
    const basePhi = rand() * Math.PI * 2
    const [u, v] = perpBasis(limb.dir)

    for (let c = 0; c < children; c++) {
      const phi = basePhi + (c / children) * Math.PI * 2 + jitter(0.55)
      const tilt = (0.48 + rand() * 0.42) * spread
      const childDir = norm3([
        limb.dir[0] * 0.62 + (u[0] * Math.cos(phi) + v[0] * Math.sin(phi)) * tilt,
        limb.dir[1] * 0.62 + (u[1] * Math.cos(phi) + v[1] * Math.sin(phi)) * tilt,
        Math.max(
          sp.arch === 'grand' ? -0.1 : 0.14,
          limb.dir[2] * 0.65 + (u[2] * Math.cos(phi) + v[2] * Math.sin(phi)) * tilt + 0.18,
        ),
      ])
      const childLen = len * (0.64 + rand() * 0.22)
      const childR = Math.min(limb.endR * 0.92, Math.max(0.2, limb.endR * pipeFactor))
      // Alterna origem entre a ponta e nós intermediários para silhueta verdadeiramente orgânica
      const spawnFrom =
        c === children - 1 && limb.midPoints.length && rand() < 0.55 ? limb.midPoints[0].pos : limb.end
      branchRecursive(spawnFrom, childDir, childLen, childR, depth + 1)
    }

    // Folhagem interna preenchendo os nós secundários (menos densa no ipê para mostrar galhos!)
    if (depth === maxDepth - 1 && rand() < (sp.arch === 'flowering' ? 0.35 : 0.62)) {
      addCanopyCluster(limb.end, limb.dir, 0.78, depth)
    }
  }

  // Tronco principal ou múltiplos caules sinuosos (Pitangueira!)
  if (sp.arch === 'multistem') {
    // Base curta compartilhada que se bifurca baixo em 2–3 caules sinuosos (característica marcante da Pitangueira)
    const stumpH = baseH * (0.16 + rand() * 0.08)
    const stump = growCurvedLimb([ox, oy, 0], [jitter(0.14), jitter(0.14), 1], stumpH, baseR, baseR * 0.82, 2, 0.14, 0.1, 0)
    const stems = stage === 0 ? 2 : 3
    const phase = rand() * Math.PI * 2
    for (let sIdx = 0; sIdx < stems; sIdx++) {
      const ang = phase + (sIdx / stems) * Math.PI * 2 + jitter(0.45)
      const lean = 0.28 + rand() * 0.26
      const sDir = norm3([Math.cos(ang) * lean, Math.sin(ang) * lean, 0.9])
      const sLen = baseH * (0.36 + rand() * 0.14)
      const sR = stump.endR * (0.58 + rand() * 0.12)
      branchRecursive(stump.end, sDir, sLen, sR, 1)
    }
  } else {
    const trunkFrac = sp.arch === 'tortuous' ? 0.34 : sp.arch === 'flowering' ? 0.44 : 0.4
    const trunkH = baseH * (trunkFrac + rand() * 0.08)
    const trunkLean = sp.arch === 'tortuous' ? 0.24 : 0.14
    const trunk = growCurvedLimb(
      [ox, oy, 0],
      [jitter(trunkLean), jitter(trunkLean), 1],
      trunkH,
      baseR,
      baseR * 0.68,
      3,
      sp.arch === 'tortuous' ? 0.22 : 0.12,
      0.1,
      0,
    )
    const primaryCount = stage === 0 ? 3 : sp.arch === 'grand' ? 5 : 4
    const pipeFactor = Math.pow(1 / primaryCount, 1 / 2.15) * 1.08
    const phase = rand() * Math.PI * 2
    for (let i = 0; i < primaryCount; i++) {
      const ang = phase + (i / primaryCount) * Math.PI * 2 + jitter(0.42)
      const out = (0.46 + rand() * 0.34) * spread
      const up = 0.56 + rand() * 0.36
      const pDir = norm3([Math.cos(ang) * out, Math.sin(ang) * out, up])
      const pLen = baseH * (0.32 + rand() * 0.14)
      const pR = Math.min(trunk.endR * 0.92, trunk.endR * pipeFactor)
      const anchor = i === 0 && trunk.midPoints.length && rand() < 0.45 ? trunk.midPoints[0].pos : trunk.end
      branchRecursive(anchor, pDir, pLen, pR, 1)
    }
  }

  return { segments, foliage, fruits, height: baseH, baseR, species: spIdx, stage }
}

// Emite um tubo 3D poligonal suave (tronco, raiz ou galho) com sobreposição de junção sem fissuras
function emitTaperedTube(batch, seg, sides) {
  const { p0, p1, r0, r1, col, mat, depth, isRoot } = seg
  const dx = p1[0] - p0[0],
    dy = p1[1] - p0[1],
    dz = p1[2] - p0[2]
  const len = Math.hypot(dx, dy, dz)
  if (len < 0.05) return
  const dir = [dx / len, dy / len, dz / len]
  // Recua ligeiramente a base do ramo para dentro do nó pai para eliminar qualquer fresta em close-up!
  const overlap = !isRoot && p0[2] > 0.1 ? Math.min(len * 0.25, r0 * 0.55) : 0
  const s0 = [p0[0] - dir[0] * overlap, p0[1] - dir[1] * overlap, p0[2] - dir[2] * overlap]
  const [u, v] = perpBasis(dir)
  const ao0 = clamp(0.55 + p0[2] * 0.028 - depth * 0.04, 0.46, 0.92)
  const ao1 = clamp(0.55 + p1[2] * 0.028 - depth * 0.04, 0.46, 0.94)

  const ring0 = []
  const ring1 = []
  const norms = []
  for (let i = 0; i <= sides; i++) {
    const a = (i / sides) * Math.PI * 2
    const ca = Math.cos(a),
      sa = Math.sin(a)
    const nx = u[0] * ca + v[0] * sa
    const ny = u[1] * ca + v[1] * sa
    const nz = u[2] * ca + v[2] * sa
    norms.push([nx, ny, nz])
    ring0.push([s0[0] + nx * r0, s0[1] + ny * r0, s0[2] + nz * r0])
    ring1.push([p1[0] + nx * r1, p1[1] + ny * r1, p1[2] + nz * r1])
  }
  const uStep = (Math.PI * 2 * Math.max(r0, r1)) / sides
  for (let i = 0; i < sides; i++) {
    if (batch.count + 6 > batch.maxVerts) return
    const n0 = norms[i],
      n1 = norms[i + 1]
    const a0 = ring0[i],
      b0 = ring0[i + 1],
      b1 = ring1[i + 1],
      a1 = ring1[i]
    const u0 = i * uStep,
      u1 = (i + 1) * uStep
    const [r, g, b, a = 1] = col
    batch.vert(a0[0], a0[1], a0[2], n0[0], n0[1], n0[2], u0, 0, r, g, b, a, mat, ao0)
    batch.vert(b0[0], b0[1], b0[2], n1[0], n1[1], n1[2], u1, 0, r, g, b, a, mat, ao0)
    batch.vert(b1[0], b1[1], b1[2], n1[0], n1[1], n1[2], u1, len, r, g, b, a, mat, ao1)
    batch.vert(a0[0], a0[1], a0[2], n0[0], n0[1], n0[2], u0, 0, r, g, b, a, mat, ao0)
    batch.vert(b1[0], b1[1], b1[2], n1[0], n1[1], n1[2], u1, len, r, g, b, a, mat, ao1)
    batch.vert(a1[0], a1[1], a1[2], n0[0], n0[1], n0[2], u0, len, r, g, b, a, mat, ao1)
  }
}

// Cache LRU leve para não regenerar o esqueleto estocástico da mesma árvore a cada quadro
const treeCache = new Map()

export function getCachedTree(tree, worldSeed = 0) {
  const key = `${worldSeed}:${tree.id ?? 0}:${tree.species ?? 0}:${tree.stage ?? 2}:${Math.round(tree.x)}:${Math.round(tree.y)}`
  let data = treeCache.get(key)
  if (!data) {
    if (treeCache.size > 360) treeCache.clear()
    data = generateTreeData(tree, worldSeed)
    treeCache.set(key, data)
  }
  return data
}

function emitFruitOcta(batch, fr) {
  const { x, y, z, r, col } = fr
  const top = [x, y, z + r],
    bot = [x, y, z - r]
  const ring = [
    [x + r, y, z],
    [x, y + r, z],
    [x - r, y, z],
    [x, y - r, z],
  ]
  for (let i = 0; i < 4; i++) {
    const a = ring[i],
      b = ring[(i + 1) % 4]
    const nUp = norm3([(a[0] + b[0]) * 0.5 - x, (a[1] + b[1]) * 0.5 - y, r * 0.7])
    const nDn = norm3([(a[0] + b[0]) * 0.5 - x, (a[1] + b[1]) * 0.5 - y, -r * 0.7])
    batch.tri(a, b, top, nUp, [0, 0], [1, 0], [0.5, 1], col, 8, 0.95)
    batch.tri(b, a, bot, nDn, [0, 0], [1, 0], [0.5, 1], col, 8, 0.72)
  }
}

// Emite troncos/raízes/galhos 3D (em `woodBatch`) e coleta instâncias de tufos de folhas 3D (em `foliageOut`)
export function emitTree3D(woodBatch, foliageOut, tree, worldSeed = 0, includeFruits = true) {
  const data = getCachedTree(tree, worldSeed)
  for (const seg of data.segments) {
    const sides = seg.depth === 0 ? 7 : seg.depth === 1 ? 5 : 4
    emitTaperedTube(woodBatch, seg, sides)
  }
  if (includeFruits) {
    for (const fr of data.fruits) emitFruitOcta(woodBatch, fr)
  }
  for (const lf of data.foliage) {
    foliageOut.push(lf)
  }
  return data
}

// =========================================================================
// ARBUSTOS ORNAMENTAIS FLORIDOS, ERVAS SILVESTRES, MUDAS E BROTOS EM 3D NÍTIDO!
// Usa ramos 3D reais + folhas analíticas (`shape=5`) + flores 5 pétalas (`shape=6`)
// =========================================================================
export const SHRUB_SPECIES = [
  { name: 'Hibisco florido', leaf: rgb(36, 86, 34), tip: rgb(64, 122, 44), flower: rgb(216, 42, 48), flowerAlt: rgb(238, 82, 74) },
  { name: 'Azaleia rosa', leaf: rgb(42, 92, 38), tip: rgb(72, 126, 48), flower: rgb(222, 74, 138), flowerAlt: rgb(246, 134, 178) },
  { name: 'Manacá-da-serra', leaf: rgb(38, 84, 36), tip: rgb(68, 114, 44), flower: rgb(118, 66, 186), flowerAlt: rgb(234, 224, 246) },
  { name: 'Jasmim-branco', leaf: rgb(34, 82, 36), tip: rgb(62, 118, 48), flower: rgb(244, 242, 232), flowerAlt: rgb(236, 224, 188) },
  { name: 'Alamanda dourada', leaf: rgb(44, 96, 38), tip: rgb(78, 132, 48), flower: rgb(238, 188, 28), flowerAlt: rgb(248, 212, 66) },
  { name: 'Hortênsia azul', leaf: rgb(38, 88, 42), tip: rgb(66, 120, 56), flower: rgb(88, 138, 218), flowerAlt: rgb(146, 182, 238) },
]

export const HERB_SPECIES = [
  { name: 'Lavanda silvestre', leaf: rgb(62, 98, 52), tip: rgb(88, 126, 68), flower: rgb(146, 102, 198), flowerAlt: rgb(178, 136, 224) },
  { name: 'Camomila do campo', leaf: rgb(52, 96, 42), tip: rgb(82, 128, 54), flower: rgb(244, 242, 228), flowerAlt: rgb(236, 222, 152) },
  { name: 'Alecrim florido', leaf: rgb(46, 88, 46), tip: rgb(74, 118, 62), flower: rgb(124, 148, 216), flowerAlt: rgb(164, 184, 236) },
]

export function shrubSpeciesInfo(o) {
  if (!o) return SHRUB_SPECIES[0]
  const idx = Math.abs(o.species ?? o.id ?? 0)
  if (o.type === 'erva') return HERB_SPECIES[idx % HERB_SPECIES.length]
  return SHRUB_SPECIES[idx % SHRUB_SPECIES.length]
}

export function emitShrub3D(woodBatch, foliageOut, o, worldSeed = 0) {
  const ox = o.x ?? 0,
    oy = o.y ?? 0
  const seed = (((o.id ?? 1) * 1664525) ^ ((worldSeed | 0) * 1013904223) ^ (o.type === 'arbusto' ? 7919 : 3571)) >>> 0
  const rand = makeRng(seed)
  const sp = shrubSpeciesInfo(o)
  const barkCol = rgb(88, 68, 48)
  const greenStem = rgb(54, 96, 38)

  if (o.type === 'broto' || o.type === 'muda') {
    const isMuda = o.type === 'muda'
    const h = isMuda ? 4.4 + rand() * 1.4 : 2.1 + rand() * 0.7
    const leanX = (rand() - 0.5) * (isMuda ? 1.4 : 0.7)
    const leanY = (rand() - 0.5) * (isMuda ? 1.4 : 0.7)
    emitTaperedTube(
      woodBatch,
      { p0: [ox, oy, -0.1], p1: [ox + leanX, oy + leanY, h], r0: isMuda ? 0.24 : 0.14, r1: 0.08, depth: 1, col: isMuda ? barkCol : greenStem, mat: MAT_BARK_PEELING },
      5,
    )
    const count = isMuda ? 4 : 2
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2 + (i / count) * Math.PI * 2
      const reach = (isMuda ? 1.15 : 0.65) * (0.7 + rand() * 0.5)
      const lum = 0.88 + rand() * 0.28
      foliageOut.push({
        x: ox + leanX + Math.cos(a) * reach,
        y: oy + leanY + Math.sin(a) * reach,
        z: h * (0.72 + (i / count) * 0.34),
        size: isMuda ? 1.85 + rand() * 0.55 : 1.15 + rand() * 0.35,
        seed: rand() * 997,
        shape: 5,
        col: [sp.tip[0] * lum, sp.tip[1] * lum, sp.tip[2] * lum],
        ao: 0.88,
      })
    }
    return
  }

  // Arbusto ornamental florido (`arbusto`) ou moita aromática silvestre (`erva`)
  const isBush = o.type === 'arbusto'
  const radBase = isBush ? 3.4 + rand() * 0.9 : 2.0 + rand() * 0.55
  const hMax = isBush ? 5.2 + rand() * 1.3 : 2.9 + rand() * 0.75
  const stems = isBush ? 7 : 5

  // Ramos lenhosos/herbáceos irradiando da base até a copa arredondada
  const tips = []
  for (let i = 0; i < stems; i++) {
    const a = (i / stems) * Math.PI * 2 + (rand() - 0.5) * 0.55
    const rOut = radBase * (0.48 + rand() * 0.52)
    const tz = hMax * (0.58 + rand() * 0.42)
    const tip = [ox + Math.cos(a) * rOut, oy + Math.sin(a) * rOut, tz]
    emitTaperedTube(
      woodBatch,
      {
        p0: [ox + Math.cos(a) * 0.35, oy + Math.sin(a) * 0.35, -0.1],
        p1: tip,
        r0: isBush ? 0.26 : 0.14,
        r1: isBush ? 0.10 : 0.06,
        depth: 1,
        col: isBush ? barkCol : greenStem,
        mat: MAT_BARK_PEELING,
      },
      4,
    )
    tips.push({ pos: tip, a })
  }

  // Camadas densas de folhas nítidas serrilhadas (núcleo sombreado + coroa ensolarada!)
  const leafCount = isBush ? 13 : 8
  for (let i = 0; i < leafCount; i++) {
    const f = i / leafCount
    const a = i * 2.39996 + rand() * 0.45
    const distR = radBase * Math.sqrt(f) * (0.72 + rand() * 0.32)
    const z = (isBush ? 1.4 : 0.85) + (1.0 - f * 0.42) * (hMax * 0.74) + (rand() - 0.4) * 0.9
    const sunMix = clamp(z / hMax, 0, 1) * (0.5 + rand() * 0.45)
    const lum = 0.82 + rand() * 0.34
    const col = [
      (sp.leaf[0] + (sp.tip[0] - sp.leaf[0]) * sunMix) * lum,
      (sp.leaf[1] + (sp.tip[1] - sp.leaf[1]) * sunMix) * lum,
      (sp.leaf[2] + (sp.tip[2] - sp.leaf[2]) * sunMix) * lum,
    ]
    foliageOut.push({
      x: ox + Math.cos(a) * distR,
      y: oy + Math.sin(a) * distR,
      z: Math.max(0.9, z),
      size: (isBush ? 2.05 : 1.38) * (0.82 + rand() * 0.38),
      seed: rand() * 997,
      shape: 5,
      col,
      ao: clamp(0.46 + (z / hMax) * 0.54, 0.44, 0.98),
    })
  }

  // Flores coloridas de 5 pétalas com miolo dourado espalhadas sobre o topo e laterais do arbusto!
  const bloomCount = isBush ? 7 + Math.floor(rand() * 4) : 4 + Math.floor(rand() * 3)
  for (let i = 0; i < bloomCount; i++) {
    const tInfo = tips[i % tips.length]
    const a = tInfo.a + (rand() - 0.5) * 0.9
    const r = radBase * (0.28 + rand() * 0.72)
    const z = hMax * (0.56 + rand() * 0.48)
    const altMix = rand() < 0.42 ? 1 : 0
    const baseF = altMix ? sp.flowerAlt : sp.flower
    const lum = 0.90 + rand() * 0.22
    foliageOut.push({
      x: ox + Math.cos(a) * r,
      y: oy + Math.sin(a) * r,
      z: Math.max(1.4, z),
      size: (isBush ? 1.18 : 0.78) * (0.85 + rand() * 0.35),
      seed: rand() * 997,
      shape: 6,
      col: [baseF[0] * lum, baseF[1] * lum, baseF[2] * lum],
      ao: clamp(0.76 + (z / hMax) * 0.24, 0.72, 1.0),
    })
  }
}
