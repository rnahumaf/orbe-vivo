import { clamp } from './land.js'

// Motor 3D articulado e realista para toda a fauna urbana e natural do Orbe Vivo.
// Gera malhas 3D orgânicas animadas quadro a quadro no buffer dinâmico (sem invalidar
// o cache estático do mundo!) com cinemática realista por família:
//   - ave:      4 espécies urbanas (sanhaço, bem-te-vi, sabiá, pombo) com asas em 2 segmentos,
//               cadência 3 batidas + planeio, inclinação lateral em curvas e pernas articuladas
//   - inseto:   4 espécies de borboletas (morpho azul iridescente, monarca, enxofre, esmeralda)
//               com 4 asas recortadas articuladas, antenas curvas e batimento rápido orgânico
//   - anfibio:  3 espécies ribeirinhas (perereca-esmeralda, rã-dourada, sapinho-cururu) com
//               pele úmida brilhante, olhos proeminentes, garganta pulsante e pernas traseiras
//               que se estendem em saltos parabólicos
//   - reptil:   3 espécies de lagartos (calango-verde, teiú rajado, lagartixa-bronze) com
//               escamas hexagonais em relevo, marcha diagonal tetrápode e cauda sinuosa em 5 elos
//   - roedor:   3 espécies de parques (esquilo-caxinguelê, preá, cutia) com pelagem direcional
//               e cauda felpuda em S articulada

export const MAT_FEATHER = 17
export const MAT_WING_IRID = 18
export const MAT_AMPHIBIAN = 19
export const MAT_REPTILE = 20
export const MAT_FUR = 21

const MAT_EYE_GLOSS = 5
const MAT_BEAK_HORN = 6

const rgb = (r, g, b, a = 1) => [
  Math.pow(r / 255, 2.2),
  Math.pow(g / 255, 2.2),
  Math.pow(b / 255, 2.2),
  a,
]

export const BIRD_SPECIES = [
  { name: 'Sanhaço-azul', body: rgb(62, 134, 178), breast: rgb(118, 176, 206), wing: rgb(32, 86, 134), head: rgb(52, 118, 166), beak: rgb(44, 46, 50) },
  { name: 'Bem-te-vi', body: rgb(124, 96, 62), breast: rgb(232, 194, 44), wing: rgb(94, 72, 46), head: rgb(38, 36, 36), beak: rgb(42, 40, 38) },
  { name: 'Sabiá-laranjeira', body: rgb(112, 98, 86), breast: rgb(196, 102, 52), wing: rgb(88, 76, 66), head: rgb(104, 92, 82), beak: rgb(188, 148, 52) },
  { name: 'Pombo-urbano', body: rgb(118, 126, 134), breast: rgb(94, 118, 112), wing: rgb(72, 78, 86), head: rgb(84, 104, 98), beak: rgb(56, 52, 50) },
]

export const BUTTERFLY_SPECIES = [
  { name: 'Borboleta Morpho-azul', main: rgb(22, 108, 224), edge: rgb(18, 24, 38), accent: rgb(18, 86, 198) },
  { name: 'Borboleta Monarca', main: rgb(228, 96, 18), edge: rgb(24, 20, 18), accent: rgb(198, 72, 16) },
  { name: 'Borboleta-enxofre', main: rgb(232, 196, 32), edge: rgb(96, 84, 24), accent: rgb(212, 168, 24) },
  { name: 'Borboleta-esmeralda', main: rgb(32, 164, 96), edge: rgb(16, 36, 28), accent: rgb(24, 134, 78) },
]

export const AMPHIBIAN_SPECIES = [
  { name: 'Perereca-esmeralda', back: rgb(62, 152, 56), belly: rgb(206, 214, 152), eye: rgb(236, 178, 42) },
  { name: 'Rã-dourada ribeirinha', back: rgb(146, 132, 48), belly: rgb(216, 208, 168), eye: rgb(228, 146, 38) },
  { name: 'Sapinho ribeirinho', back: rgb(108, 88, 64), belly: rgb(186, 174, 146), eye: rgb(218, 168, 54) },
]

export const REPTILE_SPECIES = [
  { name: 'Calango-verde', back: rgb(72, 136, 58), stripe: rgb(148, 182, 76), belly: rgb(184, 192, 142) },
  { name: 'Teiú rajado', back: rgb(74, 72, 66), stripe: rgb(186, 176, 148), belly: rgb(164, 156, 136) },
  { name: 'Lagartixa-bronze', back: rgb(138, 102, 66), stripe: rgb(196, 158, 98), belly: rgb(194, 178, 146) },
]

export const RODENT_SPECIES = [
  { name: 'Esquilo-caxinguelê', coat: rgb(156, 86, 46), tail: rgb(132, 66, 34), belly: rgb(214, 184, 146) },
  { name: 'Preá de parque', coat: rgb(118, 98, 76), tail: rgb(94, 76, 58), belly: rgb(182, 166, 142) },
  { name: 'Cutia dourada', coat: rgb(152, 108, 54), tail: rgb(112, 74, 38), belly: rgb(206, 176, 128) },
]

export function faunaSpeciesInfo(a) {
  const idx = Math.abs(a?.id ?? 0)
  if (a?.family === 'ave') return BIRD_SPECIES[idx % BIRD_SPECIES.length]
  if (a?.family === 'inseto') return BUTTERFLY_SPECIES[idx % BUTTERFLY_SPECIES.length]
  if (a?.family === 'anfibio') return AMPHIBIAN_SPECIES[idx % AMPHIBIAN_SPECIES.length]
  if (a?.family === 'reptil') return REPTILE_SPECIES[idx % REPTILE_SPECIES.length]
  if (a?.family === 'roedor') return RODENT_SPECIES[idx % RODENT_SPECIES.length]
  return { name: 'Fauna local' }
}

// Escala biológica real por família relativa à barra de 1 m (16 px = 1 m) e ao Orbe (~33 cm):
// pássaro ~18-26 cm, borboleta ~10-12 cm, perereca ~8 cm, calango ~22 cm com cauda, esquilo ~17 cm!
export const FAUNA_SCALE = {
  ave: 0.40,
  inseto: 0.34,
  anfibio: 0.42,
  reptil: 0.38,
  roedor: 0.46,
}

// Transforma ponto local do animal (+X = frente, +Y = esquerda, +Z = cima) com escala biológica, yaw, pitch e bank!
function makePose(ox, oy, oz, yaw, pitch = 0, bank = 0, scale = 1) {
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw)
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch)
  const cb = Math.cos(bank),
    sb = Math.sin(bank)
  const P = (lx, ly, lz) => {
    const sx = lx * scale,
      sy0 = ly * scale,
      sz = lz * scale
    // 1. Roll (inclinação lateral em curvas de voo!)
    const y1 = sy0 * cb - sz * sb
    const z1 = sy0 * sb + sz * cb
    // 2. Pitch (nariz sobe/desce)
    const x2 = sx * cp - z1 * sp
    const z2 = sx * sp + z1 * cp
    // 3. Yaw (rumo 360° no mundo)
    return [ox + x2 * cy - y1 * sy, oy + x2 * sy + y1 * cy, oz + z2]
  }
  P.scale = scale
  return P
}

function triNorm(p0, p1, p2) {
  const ux = p1[0] - p0[0],
    uy = p1[1] - p0[1],
    uz = p1[2] - p0[2]
  const vx = p2[0] - p0[0],
    vy = p2[1] - p0[1],
    vz = p2[2] - p0[2]
  const nx = uy * vz - uz * vy,
    ny = uz * vx - ux * vz,
    nz = ux * vy - uy * vx
  const l = Math.hypot(nx, ny, nz) || 1
  return [nx / l, ny / l, nz / l]
}

// Emite polígono de asa com espessura sutil (face superior e inferior para leitura perfeita em 360°!)
function emitWingBlade(batch, pts, col, mat, aoBase = 0.85, aoTip = 0.98) {
  if (pts.length < 3) return
  const n = triNorm(pts[0], pts[1], pts[2])
  const nUp = n[2] >= 0 ? n : [-n[0], -n[1], -n[2]]
  for (let i = 1; i < pts.length - 1; i++) {
    batch.tri(pts[0], pts[i], pts[i + 1], nUp, [0, 0], [1, i / pts.length], [1, (i + 1) / pts.length], col, mat, aoTip)
  }
  // Face oposta com leve deslocamento de normal para luz rasante sob as asas!
  const nDn = [-nUp[0], -nUp[1], -nUp[2]]
  for (let i = 1; i < pts.length - 1; i++) {
    batch.tri(pts[0], pts[i + 1], pts[i], nDn, [0, 0], [1, (i + 1) / pts.length], [1, i / pts.length], col, mat, aoBase)
  }
}

// Emite tubo segmentado orgânico no espaço do animal (respeitando a escala biológica!)
function seg(batch, P, a, b, r0, r1, segs, col, mat, opts = {}) {
  const sc = P.scale ?? 1
  batch.cylinder(P(...a), P(...b), r0 * sc, r1 * sc, segs, col, mat, { capEnds: true, ...opts })
}

function scaledDome(batch, P, lx, ly, lz, zOff, rx, ry, rz, segs, rings, col, mat) {
  const sc = P.scale ?? 1
  const p = P(lx, ly, lz)
  batch.dome(p[0], p[1], p[2] + zOff * sc, rx * sc, ry * sc, rz * sc, segs, rings, col, mat)
}

// =========================================================================
// 1. AVES URBANAS 3D (asas articuladas em 2 elos, planeio, curvas e passos!)
// =========================================================================
function emitBird3D(batch, a, t) {
  const sc = FAUNA_SCALE.ave
  const sp = BIRD_SPECIES[Math.abs(a.id ?? 0) % BIRD_SPECIES.length]
  const yaw = a._yaw ?? 0
  const flying = Boolean(a._flying)
  const spd = a._spd ?? 0
  const bank = clamp(a._bank ?? 0, -0.55, 0.55)
  const zBase = (a._alt ?? 0) / 0.88
  const seed = (a.id ?? 1) * 1.73
  const breath = Math.sin(t * 4.2 + seed) * 0.06
  const bodyPitch = flying ? clamp((a._vz ?? 0) * 0.04, -0.25, 0.3) - 0.08 : 0.24
  const hopZ = !flying && spd > 0.4 ? Math.abs(Math.sin(t * 11.5 + seed)) * 0.65 * sc : 0
  const P = makePose(a.x, a.y, zBase + (flying ? 0.8 * sc : 1.48 * sc + hopZ), yaw, bodyPitch, flying ? bank : 0, sc)

  // Corpo aerodinâmico em 3 seções (peito cheio -> dorso -> garupa)
  seg(batch, P, [-1.5, 0, -0.1], [0.2, 0, 0.15], 0.72, 1.38 + breath, 7, sp.body, MAT_FEATHER, { ao0: 0.74, ao1: 0.94 })
  seg(batch, P, [0.1, 0, 0.12], [1.75, 0, 0.38], 1.35 + breath, 0.72, 7, sp.breast, MAT_FEATHER, { ao0: 0.82, ao1: 0.96 })

  // Cabeça com leve movimento curioso de olhar + bico cônico + olhos brilhantes
  const headTurn = !flying ? Math.sin(t * 2.1 + seed) * 0.42 : 0
  const hc = [1.95 + Math.cos(headTurn) * 0.15, Math.sin(headTurn) * 0.22, 0.88]
  seg(batch, P, [1.45, 0, 0.42], hc, 0.72, 0.84, 7, sp.head, MAT_FEATHER)
  const bkTip = [hc[0] + Math.cos(headTurn) * 1.15, hc[1] + Math.sin(headTurn) * 1.15, hc[2] - 0.12]
  seg(batch, P, [hc[0] + Math.cos(headTurn) * 0.45, hc[1] + Math.sin(headTurn) * 0.45, hc[2] - 0.04], bkTip, 0.26, 0.04, 5, sp.beak, MAT_BEAK_HORN)
  for (const s of [-1, 1]) {
    scaledDome(batch, P, hc[0] + 0.32, hc[1] + s * 0.66, hc[2] + 0.14, -0.14, 0.18, 0.18, 0.22, 5, 2, rgb(16, 18, 22), MAT_EYE_GLOSS)
  }

  // Cauda aberta em leque de penas
  const tailFan = flying ? 0.95 : 0.55
  emitWingBlade(
    batch,
    [P(-1.3, 0, 0.02), P(-3.55, -tailFan, 0.18), P(-3.85, 0, 0.22), P(-3.55, tailFan, 0.18)],
    sp.wing,
    MAT_FEATHER,
    0.72,
    0.92,
  )

  // Asas articuladas em 2 segmentos (interno + ponta de penas primárias!)
  if (flying) {
    // Cadência real de voo: 3 batidas vigorosas + breve planeio suave
    const cyc = (t * 2.1 + seed) % 2.4
    const flap = cyc < 1.55 ? Math.sin((cyc / 1.55) * Math.PI * 6.0) : 0.14 * Math.sin(cyc * 3.0)
    const innerZ = flap * 1.85
    const outerZ = innerZ + Math.sin((cyc / 1.55) * Math.PI * 6.0 - 0.55) * (cyc < 1.55 ? 1.55 : 0.2)
    for (const side of [-1, 1]) {
      const sh = P(0.75, side * 0.85, 0.42)
      const rootBack = P(-0.85, side * 0.72, 0.22)
      const midFront = P(0.65, side * 2.95, 0.55 + innerZ)
      const midBack = P(-0.95, side * 2.75, 0.35 + innerZ * 0.9)
      const tipFront = P(-0.15, side * 5.25, 0.50 + outerZ)
      const tipBack = P(-1.45, side * 4.55, 0.25 + outerZ * 0.92)
      emitWingBlade(batch, [sh, midFront, midBack, rootBack], sp.wing, MAT_FEATHER, 0.78, 0.96)
      emitWingBlade(batch, [midFront, tipFront, tipBack, midBack], sp.body, MAT_FEATHER, 0.80, 0.98)
    }
  } else {
    // Asas fechadas elegantes contornando o dorso + pernas articuladas andando/pousadas!
    for (const side of [-1, 1]) {
      seg(batch, P, [0.7, side * 1.05, 0.32], [-1.6, side * 0.62, 0.18], 0.52, 0.28, 5, sp.wing, MAT_FEATHER)
      const stride = spd > 0.4 ? Math.sin(t * 11.5 + seed + (side > 0 ? Math.PI : 0)) * 0.55 : 0
      seg(batch, P, [-0.15, side * 0.52, -0.55], [-0.1 + stride, side * 0.55, -1.45], 0.12, 0.09, 4, sp.beak, MAT_BEAK_HORN)
      seg(batch, P, [-0.1 + stride, side * 0.55, -1.45], [0.45 + stride, side * 0.55, -1.48], 0.09, 0.06, 4, sp.beak, MAT_BEAK_HORN)
    }
  }
}

// =========================================================================
// 2. BORBOLETAS 3D IRIDESCENTES (4 asas articuladas recortadas + antenas!)
// =========================================================================
function emitButterfly3D(batch, a, t) {
  const sc = FAUNA_SCALE.inseto
  const sp = BUTTERFLY_SPECIES[Math.abs(a.id ?? 0) % BUTTERFLY_SPECIES.length]
  const yaw = a._yaw ?? 0
  const resting = Boolean(a._resting)
  const seed = (a.id ?? 1) * 2.17
  const flutterZ = resting ? 0 : Math.sin(t * 11.5 + seed) * 0.42
  const zBase = (a._alt ?? 0) / 0.88 + (resting ? 0.32 : 1.45 + flutterZ)
  const pitch = resting ? 0.18 : 0.12 + Math.cos(t * 11.5 + seed) * 0.16
  const P = makePose(a.x, a.y, zBase, yaw, pitch, resting ? 0 : Math.sin(t * 5.2 + seed) * 0.22, sc)

  // Tórax + abdômen fino escuro + 2 antenas delicadas arqueadas
  const dark = rgb(24, 22, 26)
  seg(batch, P, [-1.25, 0, -0.05], [0.85, 0, 0.06], 0.16, 0.24, 5, dark, MAT_BEAK_HORN)
  for (const s of [-1, 1]) {
    seg(batch, P, [0.8, s * 0.12, 0.12], [1.65, s * 0.58, 0.55], 0.05, 0.03, 4, dark, MAT_BEAK_HORN)
  }

  // Ângulo de batimento rápido (voo: -18° a +76°; pousada: leve pulsar quase vertical!)
  const flapAng = resting
    ? 1.18 + Math.sin(t * 2.4 + seed) * 0.16
    : 0.42 + Math.sin(t * 17.5 + seed) * 0.78
  const cf = Math.cos(flapAng),
    sf = Math.sin(flapAng)

  for (const side of [-1, 1]) {
    // Asa anterior (grande, lobada e apontada para frente-fora)
    const fore = [
      [0.35, 0.12],
      [1.75, 2.35],
      [0.95, 3.05],
      [-0.35, 2.45],
      [-0.35, 0.15],
    ].map(([lx, ly]) => P(lx, side * ly * cf, 0.1 + ly * sf))
    emitWingBlade(batch, fore, sp.main, MAT_WING_IRID, 0.86, 0.99)

    // Asa posterior (arredondada e delicada atrás)
    const hind = [
      [-0.15, 0.12],
      [-0.35, 2.05],
      [-1.55, 1.95],
      [-1.95, 0.95],
      [-1.15, 0.1],
    ].map(([lx, ly]) => P(lx, side * ly * cf, 0.06 + ly * sf * 0.94))
    emitWingBlade(batch, hind, sp.accent, MAT_WING_IRID, 0.82, 0.97)
  }
}

// =========================================================================
// 3. ANFÍBIOS RIBEIRINHOS 3D (pele úmida brilhante + pernas de salto real!)
// =========================================================================
function emitAmphibian3D(batch, a, t) {
  const sc = FAUNA_SCALE.anfibio
  const sp = AMPHIBIAN_SPECIES[Math.abs(a.id ?? 0) % AMPHIBIAN_SPECIES.length]
  const yaw = a._yaw ?? 0
  const spd = a._spd ?? 0
  const seed = (a.id ?? 1) * 1.37
  // Ciclo real de salto parabólico quando em movimento
  const hopCycle = spd > 0.35 ? (t * 2.6 + seed) % 1.0 : 0
  const jumping = spd > 0.35 && hopCycle < 0.62
  const jumpT = jumping ? hopCycle / 0.62 : 0
  const hopArc = jumping ? Math.sin(jumpT * Math.PI) : 0
  const hopZ = hopArc * 2.4 * sc
  const pitch = jumping ? 0.42 - jumpT * 0.72 : 0.28
  const throat = !jumping ? Math.sin(t * 7.5 + seed) * 0.12 : 0
  const P = makePose(a.x, a.y, 0.74 * sc + hopZ, yaw, pitch, 0, sc)

  // Corpo úmido agachado + garganta pulsante
  seg(batch, P, [-1.45, 0, -0.25], [0.85, 0, 0.35], 0.95, 1.18, 8, sp.back, MAT_AMPHIBIAN)
  seg(batch, P, [0.55, 0, 0.25], [1.65, 0, 0.32], 1.05, 0.56, 7, sp.back, MAT_AMPHIBIAN)
  // Papo/barriga mais clara pulsando com a respiração!
  scaledDome(batch, P, 0.72, 0, -0.28 - throat, -0.35, 0.72, 0.68, 0.52 + throat, 7, 3, sp.belly, MAT_AMPHIBIAN)

  // Olhos dourados salientes no topo do focinho
  for (const s of [-1, 1]) {
    scaledDome(batch, P, 1.05, s * 0.58, 0.85, -0.18, 0.32, 0.32, 0.38, 6, 3, sp.eye, MAT_AMPHIBIAN)
    scaledDome(batch, P, 1.22, s * 0.66, 0.92, -0.1, 0.15, 0.15, 0.18, 5, 2, rgb(12, 14, 16), MAT_EYE_GLOSS)
  }

  // Patas dianteiras apoiadas
  for (const s of [-1, 1]) {
    const ext = hopArc * 0.6
    seg(batch, P, [0.65, s * 0.82, 0.0], [1.15 + ext, s * 1.15, -0.75 - ext * 0.2], 0.22, 0.14, 5, sp.back, MAT_AMPHIBIAN)
  }

  // Pernas traseiras musculosas: dobradas em Z no repouso, ESTENDIDAS para trás no salto!
  for (const s of [-1, 1]) {
    const hip = [-0.95, s * 0.78, -0.05]
    const knee = [-0.45 - hopArc * 1.45, s * (1.42 - hopArc * 0.45), 0.15 - hopArc * 0.35]
    const foot = [-1.25 - hopArc * 2.55, s * (1.18 - hopArc * 0.25), -0.68 - hopArc * 0.55]
    seg(batch, P, hip, knee, 0.44, 0.28, 6, sp.back, MAT_AMPHIBIAN)
    seg(batch, P, knee, foot, 0.26, 0.14, 5, sp.back, MAT_AMPHIBIAN)
    seg(batch, P, foot, [foot[0] + (jumping ? -0.45 : 0.65), foot[1] + s * 0.2, foot[2] - 0.06], 0.14, 0.08, 4, sp.belly, MAT_AMPHIBIAN)
  }
}

// =========================================================================
// 4. LAGARTOS 3D COM ESCAMAS (marcha tetrápode diagonal + cauda sinuosa 5 elos!)
// =========================================================================
function emitReptile3D(batch, a, t) {
  const sc = FAUNA_SCALE.reptil
  const sp = REPTILE_SPECIES[Math.abs(a.id ?? 0) % REPTILE_SPECIES.length]
  const yaw = a._yaw ?? 0
  const spd = a._spd ?? 0
  const seed = (a.id ?? 1) * 1.91
  const moving = spd > 0.25
  const gaitPhase = moving ? t * 13.5 + seed : seed * 0.5
  const sway = moving ? Math.sin(gaitPhase) * 0.48 : Math.sin(t * 1.6 + seed) * 0.08
  const headBob = !moving ? Math.max(0, Math.sin(t * 3.1 + seed)) * 0.18 : 0
  const P = makePose(a.x, a.y, 0.62 * sc, yaw, 0, 0, sc)

  // Cabeça triangular afilada + olhos atentos + leve alerta tomando sol
  seg(batch, P, [1.65, sway * 0.35, 0.18 + headBob], [3.05, sway * 0.55, 0.22 + headBob * 1.4], 0.56, 0.24, 6, sp.back, MAT_REPTILE)
  for (const s of [-1, 1]) {
    scaledDome(batch, P, 2.25, sway * 0.42 + s * 0.36, 0.42 + headBob * 1.2, -0.1, 0.15, 0.15, 0.16, 5, 2, rgb(16, 16, 14), MAT_EYE_GLOSS)
  }

  // Tronco em 2 segmentos sinuosos + crista dorsal contrastante
  seg(batch, P, [0.15, -sway * 0.25, 0.14], [1.72, sway * 0.35, 0.18 + headBob * 0.4], 0.72, 0.58, 7, sp.back, MAT_REPTILE)
  seg(batch, P, [-1.55, sway * 0.28, 0.12], [0.22, -sway * 0.25, 0.14], 0.62, 0.74, 7, sp.stripe, MAT_REPTILE)

  // 4 patas abertas em marcha diagonal tetrápode (FL + BR avançam juntas!)
  const legs = [
    [1.15, 1, 0],
    [1.15, -1, Math.PI],
    [-1.15, 1, Math.PI],
    [-1.15, -1, 0],
  ]
  for (const [lx, side, phOff] of legs) {
    const step = moving ? Math.sin(gaitPhase + phOff) * 0.72 : 0
    const lift = moving ? Math.max(0, Math.cos(gaitPhase + phOff)) * 0.32 : 0
    const elbow = [lx + step * 0.45, side * 1.25, 0.16 + lift * 0.5]
    const foot = [lx + step + 0.32, side * 1.68, -0.52 + lift]
    seg(batch, P, [lx, side * 0.48, 0.08], elbow, 0.24, 0.18, 5, sp.back, MAT_REPTILE)
    seg(batch, P, elbow, foot, 0.17, 0.11, 4, sp.stripe, MAT_REPTILE)
  }

  // Cauda longa e sinuosa em 5 segmentos com onda viajante real!
  let prev = [-1.48, sway * 0.28, 0.12]
  const segLen = 1.05
  for (let i = 1; i <= 5; i++) {
    const f = i / 5
    const amp = (moving ? 0.82 : 0.28) * f
    const wave = Math.sin(gaitPhase - i * 0.85) * amp
    const next = [-1.48 - i * segLen, wave, 0.10 * (1 - f) - 0.28 * f]
    const r0 = 0.56 * (1 - (i - 1) * 0.18)
    const r1 = Math.max(0.06, 0.56 * (1 - i * 0.18))
    seg(batch, P, prev, next, r0, r1, 5, i % 2 ? sp.back : sp.stripe, MAT_REPTILE)
    prev = next
  }
}

// =========================================================================
// 5. ROEDORES 3D PELUDOS (corpo fofo, orelhas atentas e cauda felpuda em S!)
// =========================================================================
function emitRodent3D(batch, a, t) {
  const sc = FAUNA_SCALE.roedor
  const sp = RODENT_SPECIES[Math.abs(a.id ?? 0) % RODENT_SPECIES.length]
  const yaw = a._yaw ?? 0
  const spd = a._spd ?? 0
  const seed = (a.id ?? 1) * 2.53
  const moving = spd > 0.3
  const bound = moving ? Math.abs(Math.sin(t * 12.5 + seed)) * 0.65 * sc : 0
  const pitch = moving ? Math.cos(t * 12.5 + seed) * 0.16 : 0.12
  const P = makePose(a.x, a.y, 0.85 * sc + bound, yaw, pitch, 0, sc)

  // Corpo rechonchudo peludo + barriga clara
  seg(batch, P, [-1.35, 0, 0.1], [0.75, 0, 0.32], 0.92, 1.12, 8, sp.coat, MAT_FUR)
  // Cabeça e focinho farejando
  const sniff = Math.sin(t * 6.5 + seed) * 0.08
  seg(batch, P, [0.55, 0, 0.35], [1.85, 0, 0.58 + sniff], 0.78, 0.36, 7, sp.coat, MAT_FUR)
  scaledDome(batch, P, 1.98, 0, 0.58 + sniff, -0.1, 0.16, 0.16, 0.16, 5, 2, rgb(24, 20, 20), MAT_EYE_GLOSS)
  // Orelhas arredondadas e olhos brilhantes
  for (const s of [-1, 1]) {
    seg(batch, P, [0.95, s * 0.45, 0.95], [0.85, s * 0.68, 1.48], 0.24, 0.18, 5, sp.coat, MAT_FUR)
    scaledDome(batch, P, 1.38, s * 0.44, 0.72 + sniff, -0.1, 0.15, 0.15, 0.16, 5, 2, rgb(14, 14, 16), MAT_EYE_GLOSS)
  }
  // 4 patinhas ágeis
  for (const [lx, side, ph] of [[0.65, 1, 0], [0.65, -1, 0.4], [-0.95, 1, Math.PI], [-0.95, -1, Math.PI + 0.4]]) {
    const stride = moving ? Math.sin(t * 12.5 + seed + ph) * 0.55 : 0
    seg(batch, P, [lx, side * 0.65, -0.25], [lx + stride, side * 0.72, -0.82], 0.22, 0.14, 5, sp.belly, MAT_FUR)
  }
  // Cauda felpuda em curva S arqueada sobre o dorso com leve balanço!
  const flick = Math.sin(t * 5.2 + seed) * 0.28
  const tailPts = [
    [-1.25, 0, 0.22],
    [-2.05, flick * 0.5, 0.95],
    [-2.25, flick, 2.05],
    [-1.65, flick * 1.2, 2.85],
    [-2.15, flick * 1.4, 3.35],
  ]
  const tailR = [0.46, 0.62, 0.68, 0.52, 0.22]
  for (let i = 0; i < tailPts.length - 1; i++) {
    seg(batch, P, tailPts[i], tailPts[i + 1], tailR[i], tailR[i + 1], 6, sp.tail, MAT_FUR)
  }
}

export function emitFauna3D(batch, a, animTime = 0) {
  if (!a || !a.family) return
  if (a.family === 'ave') emitBird3D(batch, a, animTime)
  else if (a.family === 'inseto') emitButterfly3D(batch, a, animTime)
  else if (a.family === 'anfibio') emitAmphibian3D(batch, a, animTime)
  else if (a.family === 'reptil') emitReptile3D(batch, a, animTime)
  else if (a.family === 'roedor') emitRodent3D(batch, a, animTime)
}
