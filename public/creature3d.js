import { bagLoad, clamp } from './land.js'

// Corpo 3D orgânico articulado do Orbe Vivo (cabeça giratória, tronco com massa e respiração,
// braços e pernas bípedes em 2 segmentos, olhos/pálpebras expressivos, postura de sono encolhida
// real sem virar bola achatada, e mochila/mala física 3D que cresce com o conteúdo!).

export const MAT_CREATURE_SKIN = 22
export const MAT_CREATURE_BELLY = 23
export const MAT_BACKPACK_CANVAS = 24

const MAT_WOOD = 3
const MAT_GLASS = 5
const MAT_METAL = 6
const MAT_FABRIC = 8
const MAT_EMISSIVE = 9

const rgb = (r, g, b, a = 1) => [
  Math.pow(r / 255, 2.2),
  Math.pow(g / 255, 2.2),
  Math.pow(b / 255, 2.2),
  a,
]

// Transformação rígida 3D local (+X = frente, +Y = esquerda, +Z = cima) com yaw, pitch e roll
function makeFrame(ox, oy, oz, yaw, pitch = 0, roll = 0) {
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw)
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch)
  const cr = Math.cos(roll),
    sr = Math.sin(roll)
  const pt = (lx, ly, lz) => {
    // 1. Roll em torno de X
    const y1 = ly * cr - lz * sr
    const z1 = ly * sr + lz * cr
    // 2. Pitch em torno de Y (+pitch inclina para frente/+X -> -Z)
    const x2 = lx * cp + z1 * sp
    const z2 = -lx * sp + z1 * cp
    // 3. Yaw em torno de Z
    return [ox + x2 * cy - y1 * sy, oy + x2 * sy + y1 * cy, oz + z2]
  }
  const vec = (lx, ly, lz) => {
    const y1 = ly * cr - lz * sr
    const z1 = ly * sr + lz * cr
    const x2 = lx * cp + z1 * sp
    const z2 = -lx * sp + z1 * cp
    return [x2 * cy - y1 * sy, x2 * sy + y1 * cy, z2]
  }
  return { pt, vec }
}

// Emite um elipsoide orgânico 3D completo (esfera superior + inferior) em qualquer orientação (yaw, pitch, roll)!
function emitEllipsoid(batch, frame, cx, cy, cz, rx, ry, rz, segs, rings, col, mat, aoBot = 0.72, aoTop = 0.98) {
  const ringPts = []
  const ringNrm = []
  for (let ri = 0; ri <= rings; ri++) {
    const phi = -Math.PI * 0.5 + (ri / rings) * Math.PI
    const cPhi = Math.cos(phi),
      sPhi = Math.sin(phi)
    const pts = []
    const nrms = []
    for (let si = 0; si <= segs; si++) {
      const th = (si / segs) * Math.PI * 2
      const cT = Math.cos(th),
        sT = Math.sin(th)
      const lx = cx + cPhi * cT * rx
      const ly = cy + cPhi * sT * ry
      const lz = cz + sPhi * rz
      pts.push(frame.pt(lx, ly, lz))
      const nRaw = frame.vec(cPhi * cT / Math.max(0.05, rx), cPhi * sT / Math.max(0.05, ry), sPhi / Math.max(0.05, rz))
      const nl = Math.hypot(nRaw[0], nRaw[1], nRaw[2]) || 1
      nrms.push([nRaw[0] / nl, nRaw[1] / nl, nRaw[2] / nl])
    }
    ringPts.push(pts)
    ringNrm.push(nrms)
  }
  const [r, g, b, a = 1] = col
  for (let ri = 0; ri < rings; ri++) {
    const f0 = ri / rings,
      f1 = (ri + 1) / rings
    const ao0 = aoBot + (aoTop - aoBot) * f0
    const ao1 = aoBot + (aoTop - aoBot) * f1
    for (let si = 0; si < segs; si++) {
      if (batch.count + 6 > batch.maxVerts) return
      const p00 = ringPts[ri][si],
        p10 = ringPts[ri][si + 1]
      const p01 = ringPts[ri + 1][si],
        p11 = ringPts[ri + 1][si + 1]
      const n00 = ringNrm[ri][si],
        n10 = ringNrm[ri][si + 1]
      const n01 = ringNrm[ri + 1][si],
        n11 = ringNrm[ri + 1][si + 1]
      const u0 = (si / segs) * rx * 4,
        u1 = ((si + 1) / segs) * rx * 4
      const v0 = f0 * rz * 4,
        v1 = f1 * rz * 4
      batch.vert(p00[0], p00[1], p00[2], n00[0], n00[1], n00[2], u0, v0, r, g, b, a, mat, ao0)
      batch.vert(p10[0], p10[1], p10[2], n10[0], n10[1], n10[2], u1, v0, r, g, b, a, mat, ao0)
      batch.vert(p11[0], p11[1], p11[2], n11[0], n11[1], n11[2], u1, v1, r, g, b, a, mat, ao1)
      batch.vert(p00[0], p00[1], p00[2], n00[0], n00[1], n00[2], u0, v0, r, g, b, a, mat, ao0)
      batch.vert(p11[0], p11[1], p11[2], n11[0], n11[1], n11[2], u1, v1, r, g, b, a, mat, ao1)
      batch.vert(p01[0], p01[1], p01[2], n01[0], n01[1], n01[2], u0, v1, r, g, b, a, mat, ao1)
    }
  }
}

// Emite membro cilíndrico orgânico com cápsula nas extremidades
function emitLimb(batch, frame, a, b, r0, r1, segs, col, mat, ao0 = 0.80, ao1 = 0.92) {
  batch.cylinder(frame.pt(...a), frame.pt(...b), r0, r1, segs, col, mat, { capEnds: true, ao0, ao1 })
}

// =========================================================================
// MALA / MOCHILA FÍSICA 3D DE LONA E COURO (CRESCE CONFORME O CONTEÚDO!)
// Usada tanto nas costas do bichinho quanto deixada no chão (`type: 'mala'`)!
// =========================================================================
export function emitBackpack3D(batch, ox, oy, oz, yaw, pitch = 0, roll = 0, fillRatio = 0, items = [], onBack = false) {
  const f = clamp(fillRatio, 0, 1)
  // A mala cresce fisicamente em largura, bojo e altura conforme o peso/volume guardado!
  const wScale = 0.78 + 0.56 * Math.pow(f, 0.72) // ~0.78 vazia -> ~1.34 cheia
  const dScale = 0.56 + 0.88 * Math.pow(f, 0.68) // ~0.56 murcha -> ~1.44 bojuda
  const hScale = 0.80 + 0.46 * Math.pow(f, 0.75) // ~0.80 compacta -> ~1.26 alta

  const canvas = rgb(148, 122, 82)
  const canvasDark = rgb(116, 94, 62)
  const leather = rgb(98, 58, 34)
  const brass = rgb(224, 182, 86)
  const bedroll = rgb(78, 118, 92)

  const F = makeFrame(ox, oy, oz, yaw, pitch, roll)
  const rx = 0.82 * dScale // profundidade (frente-trás da mala)
  const ry = 1.24 * wScale // largura lateral
  const rz = 1.28 * hScale // altura vertical
  const cz = onBack ? 0 : rz * 0.92

  // 1) Corpo bojudo principal da mala de lona tramada (elipsoide arredondado — zero caixa dura!)
  emitEllipsoid(batch, F, 0, 0, cz, rx, ry, rz, 10, 6, canvas, MAT_BACKPACK_CANVAS, 0.68, 0.96)

  // 2) Tampa superior curva de couro + fecho frontal com fivela de latão
  emitEllipsoid(batch, F, -rx * 0.14, 0, cz + rz * 0.56, rx * 0.92, ry * 0.96, rz * 0.46, 9, 4, leather, MAT_WOOD, 0.74, 0.96)
  // Duas correias verticais de couro + fivelas de latão na face externa (-X da mala)
  for (const s of [-1, 1]) {
    const sy = s * ry * 0.44
    emitLimb(batch, F, [-rx * 0.88, sy, cz + rz * 0.62], [-rx * 0.96, sy, cz - rz * 0.42], 0.12, 0.12, 5, leather, MAT_WOOD)
    emitEllipsoid(batch, F, -rx * 1.02, sy, cz + rz * 0.08, 0.10, 0.18, 0.18, 6, 3, brass, MAT_METAL, 0.85, 0.99)
  }

  // 3) Bolsos laterais que inflam à medida que a mala recebe objetos!
  if (f > 0.12) {
    const pScale = 0.55 + 0.55 * f
    for (const s of [-1, 1]) {
      emitEllipsoid(
        batch,
        F,
        -rx * 0.12,
        s * (ry * 0.92),
        cz - rz * 0.18,
        rx * 0.58 * pScale,
        0.38 * pScale,
        rz * 0.50 * pScale,
        7,
        4,
        canvasDark,
        MAT_BACKPACK_CANVAS,
        0.7,
        0.92,
      )
    }
  }

  // 4) Rolo de lona amarrado no topo quando a mala está mais de 40% carregada
  if (f > 0.40) {
    const rr = 0.28 + 0.16 * f
    emitLimb(batch, F, [-rx * 0.1, -ry * 0.86, cz + rz * 1.02], [-rx * 0.1, ry * 0.86, cz + rz * 1.02], rr, rr, 7, bedroll, MAT_FABRIC)
    for (const s of [-1, 1]) {
      emitLimb(batch, F, [-rx * 0.1, s * ry * 0.55, cz + rz * 0.72], [-rx * 0.1, s * ry * 0.55, cz + rz * 1.08 + rr], 0.08, 0.08, 5, leather, MAT_WOOD)
    }
  }

  // 5) Detalhe orgânico de itens espreitando da mochila quando cheia (graveto ou fruto!)
  const hasWood = items.some((it) => it.type === 'tabua_madeira' || it.type === 'graveto')
  const hasFruit = items.some((it) => it.type === 'fruto')
  if (hasWood && f > 0.25) {
    emitLimb(batch, F, [-rx * 0.2, ry * 0.68, cz + rz * 0.1], [-rx * 0.45, ry * 1.02, cz + rz * 1.48], 0.14, 0.10, 5, rgb(124, 86, 48), MAT_WOOD)
  }
  if (hasFruit && f > 0.18) {
    emitEllipsoid(batch, F, -rx * 0.22, -ry * 0.96, cz + rz * 0.24, 0.28, 0.28, 0.28, 6, 3, rgb(208, 54, 42), MAT_CREATURE_BELLY, 0.8, 0.98)
  }

  // 6) Alça de mão no topo (quando no chão) ou alças de ombro (quando vestida nas costas)
  if (!onBack) {
    emitLimb(batch, F, [0, -0.45, cz + rz * 0.95], [0, 0.45, cz + rz * 1.15], 0.10, 0.10, 5, leather, MAT_WOOD)
  }
}

// =========================================================================
// ORGANISMO BÍPEDE ORGÂNICO 3D (BRAÇOS, PERNAS, ROSTO, SONO REAL & MALA!)
// =========================================================================
export function emitCreature3D(batch, body, motion, animTime = 0, bodyZ = 0) {
  const sleep = clamp(motion.sleep ?? 0, 0, 1)
  const awake = 1 - sleep
  const ill = body.ill ? 1 : 0
  const held = body.held ? 1 : 0
  const wet = clamp((body.wet || 0) / 100, 0, 1)
  const pet = motion.pet ?? 0
  const tickle = motion.tickle ?? 0
  const play = motion.play ?? 0
  const happy = motion.happy ?? 0
  const working = motion.working ?? 0
  const blink = clamp(motion.blink ?? 0, 0, 1)
  const breathSin = Math.sin(motion.breath ?? animTime * 2.1)
  const hopZ = motion.height ?? 0

  const wearingBag = body.bagWorn !== false
  const items = body.items || []
  const load = bagLoad(items, wearingBag)
  const loadRatio = wearingBag ? clamp(load.weightRatio, 0, 1) : 0

  const speed = motion.speed ?? 0
  const walkAmt = clamp(speed / 3.2, 0, 1) * awake * (1 - held) * (hopZ < 0.4 ? 1 : 0)
  const stride = motion.stridePhase ?? 0
  const yaw = motion.heading ?? Math.PI * 0.5

  // Cores orgânicas vivas e naturais (verde-musgo profundo aveludado, barriga clara quente, zero aspecto neon!)
  const skinCol = ill
    ? rgb(124, 126, 78)
    : rgb(
        Math.round(64 - wet * 12 + pet * 10),
        Math.round(114 - wet * 16 + happy * 10),
        Math.round(48 - wet * 8 + pet * 6),
      )
  const bellyCol = ill ? rgb(156, 156, 114) : rgb(166, 184, 120)
  const leafCol = ill ? rgb(104, 108, 62) : rgb(44, 96, 38)
  const pawCol = rgb(106, 134, 68)
  const blushCol = rgb(212, 106, 98)
  const irisCol = rgb(186, 128, 38)
  const eyeCol = rgb(12, 16, 16)
  const sparkCol = rgb(252, 254, 248)
  const leather = rgb(98, 58, 34)

  // Postura orgânica global:
  // - Acordado: bípede ereto com leve inclinação proporcional ao peso da mala nas costas e passo!
  // - Dormindo: deita e se ENCOLHE DE LADO organicamente (expondo rosto sereno, braços aconchegados e joelhos dobrados!)
  const standZ = bodyZ + hopZ + Math.abs(Math.sin(stride)) * 0.26 * walkAmt
  const sleepZ = bodyZ + 1.48
  const rootZ = standZ * awake + sleepZ * sleep

  // Inclinação frontal por peso da mala + passo; ao dormir deita lateralmente em arco aconchegado!
  const loadLean = 0.06 + loadRatio * 0.30 + walkAmt * 0.14 + working * 0.22 - pet * 0.10
  const bodyPitch = loadLean * awake + 1.46 * sleep
  const walkSway = Math.sin(stride) * 0.09 * walkAmt + Math.sin((motion.carePhase ?? 0) * 1.8) * 0.16 * tickle
  const bodyRoll = walkSway * awake + 1.18 * sleep

  const ox = body.x,
    oy = body.y
  const B = makeFrame(ox, oy, rootZ, yaw, bodyPitch, bodyRoll)

  // =========================================================================
  // 1. TRONCO ORGÂNICO COM MASSA REAL E RESPIRAÇÃO VISÍVEL (NUNCA ACHATADO!)
  // =========================================================================
  const breathExp = 1 + breathSin * (0.045 + 0.025 * sleep + 0.03 * loadRatio)
  const torsoZ = 2.95 * awake + 0.12 * sleep
  // Tronco principal em pera macia + barriga clara arredondada + quadril sólido
  emitEllipsoid(batch, B, 0, 0, torsoZ, 1.42 * breathExp, 1.56 * breathExp, 1.62, 12, 7, skinCol, MAT_CREATURE_SKIN, 0.66, 0.96)
  emitEllipsoid(batch, B, 0.58, 0, torsoZ - 0.18, 1.08 * breathExp, 1.12 * breathExp, 1.18, 10, 5, bellyCol, MAT_CREATURE_BELLY, 0.72, 0.98)

  // =========================================================================
  // 2. PERNAS ARTICULADAS EM 2 SEGMENTOS (COXA + CANELA + PÉ ORGÂNICO!)
  // =========================================================================
  for (const side of [-1, 1]) {
    const ph = stride + (side > 0 ? 0 : Math.PI)
    const swing = Math.cos(ph) * (1.02 - 0.24 * loadRatio) * walkAmt
    const lift = Math.max(0, Math.sin(ph)) * 0.78 * walkAmt
    const dangle = held ? Math.sin(animTime * 8.5 + side * 1.5) * 0.55 : 0
    const jumpTuck = hopZ > 0.35 && !held ? clamp(hopZ * 0.12, 0, 0.55) : 0

    // Posição acordada (em pé / caminhando)
    const hipAw = [0.04, side * 0.84, 1.72]
    const kneeAw = [0.22 + swing * 0.55 + lift * 0.55 + jumpTuck * 0.65 + dangle * 0.4, side * 0.90, 0.96 + lift * 0.42 + jumpTuck * 0.35]
    const footAw = [0.18 + swing + dangle * 0.7, side * 0.88, 0.28 + lift * 0.72 + jumpTuck * 0.55]

    // Posição dormindo encolhido de lado (joelhos visivelmente dobrados à frente da barriga!)
    const hipSl = [0.08, side * 0.72, torsoZ - 1.12]
    const kneeSl = [1.42, side * (0.64 + (side > 0 ? 0.18 : -0.10)), torsoZ - 1.05]
    const footSl = [0.78, side * 0.56, torsoZ - 2.08]

    const mix3 = (u, v) => [u[0] * awake + v[0] * sleep, u[1] * awake + v[1] * sleep, u[2] * awake + v[2] * sleep]
    const hip = mix3(hipAw, hipSl)
    const knee = mix3(kneeAw, kneeSl)
    const foot = mix3(footAw, footSl)

    emitLimb(batch, B, hip, knee, 0.46, 0.36, 7, skinCol, MAT_CREATURE_SKIN, 0.72, 0.88)
    emitLimb(batch, B, knee, foot, 0.34, 0.28, 7, skinCol, MAT_CREATURE_SKIN, 0.72, 0.90)
    emitEllipsoid(batch, B, foot[0] + 0.24 * awake, foot[1], foot[2] - 0.06, 0.56, 0.38, 0.28, 7, 4, pawCol, MAT_CREATURE_BELLY, 0.66, 0.92)
  }

  // =========================================================================
  // 3. BRAÇOS ARTICULADOS EM 2 SEGMENTOS (OMBRO + COTOVELO + MÃOZINHA!)
  // =========================================================================
  for (const side of [-1, 1]) {
    const ph = stride + (side > 0 ? Math.PI : 0) // contrafase natural das pernas!
    const armSwing = Math.cos(ph) * 0.85 * walkAmt * (1 - loadRatio * 0.45)
    const wave = (tickle + play * 0.85) * Math.sin(animTime * 14 + side * 1.4)
    const workReach = working * (0.85 + 0.35 * Math.sin(animTime * 9.5 + side * 0.8))
    const strapGrip = wearingBag && loadRatio > 0.45 ? (loadRatio - 0.45) * 1.2 * (1 - working) * (1 - tickle) : 0
    const cuddle = pet * 0.75

    const shAw = [0.16, side * 1.44, torsoZ + 0.88]
    const elAw = [
      0.24 + armSwing * 0.55 + workReach * 0.95 + strapGrip * 0.6 + cuddle * 0.5,
      side * (1.76 - cuddle * 0.25 + (tickle + play) * 0.22),
      torsoZ + 0.16 + (tickle + play) * 0.65 + wave * 0.35 + held * 0.45 + workReach * 0.25,
    ]
    const haAw = [
      0.42 + armSwing + workReach * 1.75 + strapGrip * 0.95 + cuddle * 0.95,
      side * (1.68 - cuddle * 0.55 - strapGrip * 0.45 + (tickle + play) * 0.32),
      torsoZ - 0.46 + (tickle + play) * 1.35 + wave * 0.65 + held * 0.95 + workReach * 0.35 + strapGrip * 0.75,
    ]

    // Dormindo encolhido de lado: braço de baixo serve de travesseiro sob a bochecha; braço de cima abraça a frente!
    const shSl = [0.18, side * 1.28, torsoZ + 0.86]
    const elSl = side > 0 ? [1.18, 0.96, torsoZ + 1.34] : [1.34, -0.52, torsoZ + 0.46]
    const haSl = side > 0 ? [1.36, 0.28, torsoZ + 1.92] : [1.56, 0.24, torsoZ + 0.12]

    const mix3 = (u, v) => [u[0] * awake + v[0] * sleep, u[1] * awake + v[1] * sleep, u[2] * awake + v[2] * sleep]
    const sh = mix3(shAw, shSl)
    const el = mix3(elAw, elSl)
    const ha = mix3(haAw, haSl)

    emitLimb(batch, B, sh, el, 0.34, 0.28, 6, skinCol, MAT_CREATURE_SKIN, 0.76, 0.92)
    emitLimb(batch, B, el, ha, 0.27, 0.23, 6, skinCol, MAT_CREATURE_SKIN, 0.78, 0.94)
    emitEllipsoid(batch, B, ha[0], ha[1], ha[2], 0.33, 0.31, 0.29, 7, 4, pawCol, MAT_CREATURE_BELLY, 0.76, 0.96)
  }

  // =========================================================================
  // 4. CABEÇA GIRATÓRIA EXPRESSIVA, ORELHAS ORGÂNICAS EM FOLHA E ROSTO 3D!
  // =========================================================================
  const neckWorld = B.pt(0.18 * awake + 0.56 * sleep, 0.15 * sleep, torsoZ + 1.52)
  // Olhar suave em relação ao rumo do corpo (converte gaze mundial para rotação local da cabeça!)
  const gX = motion.gaze?.x ?? 0,
    gY = motion.gaze?.y ?? 0
  const gMag = Math.hypot(gX, gY)
  let headRelYaw = 0
  if (gMag > 0.08 && awake > 0.2) {
    const gYaw = Math.atan2(gY, gX)
    const diff = ((gYaw - yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI
    headRelYaw = clamp(diff, -0.72, 0.72) * awake
  }
  const headPitch = (loadLean * 0.35 - pet * 0.18 + Math.sin(animTime * 2.2) * 0.04) * awake + 0.62 * sleep
  const headRoll = (Math.sin(animTime * 5.2) * 0.12 * happy + Math.sin((motion.carePhase ?? 0) * 2) * 0.16 * tickle) * awake + 0.76 * sleep
  const H = makeFrame(neckWorld[0], neckWorld[1], neckWorld[2], yaw + headRelYaw + 0.42 * sleep, headPitch, headRoll)

  // Cabeça orgânica fofa + bochechas suaves
  emitEllipsoid(batch, H, 0, 0, 0.95, 1.38, 1.48, 1.28, 12, 7, skinCol, MAT_CREATURE_SKIN, 0.74, 0.98)
  emitEllipsoid(batch, H, 0.42, 0, 0.68, 1.02, 1.18, 0.72, 9, 4, bellyCol, MAT_CREATURE_BELLY, 0.78, 0.96)

  // 2 Orelhas orgânicas macias (estilo folha-raposinha integradas à cabeça — zero aspecto de antena!)
  const earPerk = (0.18 + happy * 0.24 + tickle * 0.22 - ill * 0.22) * awake - 0.38 * sleep
  const earBob = Math.sin(stride * 2) * 0.09 * walkAmt + Math.sin(animTime * 9) * 0.12 * tickle
  for (const side of [-1, 1]) {
    const earBase = [-0.08, side * 1.04, 1.62]
    const earMid = [-0.26 - sleep * 0.28, side * (1.42 + earPerk * 0.18), 2.12 + earPerk * 0.38 + earBob * side]
    const earTip = [-0.46 - sleep * 0.48, side * (1.68 + earPerk * 0.22), 2.38 + earPerk * 0.48 + earBob * side * 1.1]
    // Base carnosa integrada + ponta macia afunilada + detalhe interno claro!
    emitLimb(batch, H, earBase, earMid, 0.42, 0.30, 7, skinCol, MAT_CREATURE_SKIN, 0.78, 0.94)
    emitLimb(batch, H, earMid, earTip, 0.29, 0.10, 7, leafCol, MAT_CREATURE_SKIN, 0.80, 0.96)
    emitEllipsoid(batch, H, earMid[0] + 0.12, earMid[1] * 0.96, earMid[2] - 0.06, 0.16, 0.18, 0.26, 6, 3, bellyCol, MAT_CREATURE_BELLY, 0.82, 0.96)
  }

  // Olhos 3D expressivos com íris âmbar, brilho especular e pálpebras animadas!
  const closedAmt = clamp(Math.max(blink, sleep), 0, 1)
  const happySquint = clamp(pet * 0.9 + tickle * 0.65, 0, 1) * awake * (1 - ill)
  for (const side of [-1, 1]) {
    const ey = side * 0.58
    const ez = 1.04
    const ex = 1.18
    // Globo ocular escuro brilhante + anel de íris dourada + ponto de brilho branco (esconde ao fechar!)
    if (closedAmt < 0.88) {
      emitEllipsoid(batch, H, ex, ey, ez, 0.26, 0.30, 0.32, 8, 4, eyeCol, MAT_GLASS, 0.92, 0.99)
      emitEllipsoid(batch, H, ex + 0.10, ey * 0.98, ez - 0.02, 0.18, 0.23, 0.24, 7, 3, irisCol, MAT_GLASS, 0.9, 0.98)
      emitEllipsoid(batch, H, ex + 0.16, ey * 0.98, ez, 0.13, 0.15, 0.17, 6, 3, eyeCol, MAT_GLASS, 0.95, 0.99)
      // Reflexo vivo da córnea
      emitEllipsoid(batch, H, ex + 0.22, ey - side * 0.08, ez + 0.11, 0.07, 0.07, 0.07, 5, 2, sparkCol, MAT_EMISSIVE, 0.98, 0.99)
    }
    // Pálpebra superior orgânica (cobre o olho suavemente ao piscar ou dormir!)
    const lidCover = clamp(closedAmt * 1.05, 0.06, 1.0)
    emitEllipsoid(
      batch,
      H,
      ex + 0.04,
      ey,
      ez + 0.26 - lidCover * 0.24,
      0.27,
      0.32,
      0.14 + lidCover * 0.20,
      7,
      3,
      skinCol,
      MAT_CREATURE_SKIN,
      0.78,
      0.95,
    )
    // Pálpebra inferior feliz (sorriso com os olhos em carinho/cócegas!)
    if (happySquint > 0.15) {
      emitEllipsoid(batch, H, ex + 0.06, ey, ez - 0.22 + happySquint * 0.14, 0.25, 0.31, 0.16, 6, 2, skinCol, MAT_CREATURE_SKIN, 0.78, 0.94)
    }
    // Bochechas rosadas quando alegre ou recebendo carinho
    if ((happy > 0.2 || pet > 0.1) && awake > 0.3 && !ill) {
      emitEllipsoid(batch, H, ex - 0.04, side * 0.88, ez - 0.34, 0.14, 0.24, 0.14, 6, 2, blushCol, MAT_CREATURE_BELLY, 0.82, 0.96)
    }
  }
  // Boquinha delicada expressiva
  const mouthSmile = (0.04 + happy * 0.10 + tickle * 0.08 - ill * 0.08) * awake
  emitLimb(batch, H, [1.26, -0.22, 0.56 + mouthSmile], [1.31, 0, 0.52 - mouthSmile * 0.4], 0.055, 0.06, 5, rgb(32, 48, 34), MAT_WOOD)
  emitLimb(batch, H, [1.31, 0, 0.52 - mouthSmile * 0.4], [1.26, 0.22, 0.56 + mouthSmile], 0.06, 0.055, 5, rgb(32, 48, 34), MAT_WOOD)

  // =========================================================================
  // 5. MALA / MOCHILA FÍSICA 3D NAS COSTAS (OU POUSADA AO LADO NO SONO!)
  // =========================================================================
  if (wearingBag) {
    if (sleep > 0.65) {
      // Ao dormir profundamente, a mochila repousa organicamente no chão ao lado sem ser esmagada!
      const sideX = ox - Math.cos(yaw) * 2.5 - Math.sin(yaw) * 1.4
      const sideY = oy - Math.sin(yaw) * 2.5 + Math.cos(yaw) * 1.4
      emitBackpack3D(batch, sideX, sideY, bodyZ, yaw + 0.4, 0.15, 0, load.fillRatio, items, false)
    } else {
      // Alças de couro passando sobre os ombros e prendendo a mochila firme nas costas!
      for (const side of [-1, 1]) {
        const yS = side * 1.05
        emitLimb(batch, B, [0.45, yS, torsoZ + 1.08], [-1.15, yS, torsoZ + 0.95], 0.14, 0.14, 5, leather, MAT_WOOD)
        emitLimb(batch, B, [0.65, yS, torsoZ + 0.15], [0.45, yS, torsoZ + 1.08], 0.13, 0.13, 5, leather, MAT_WOOD)
        emitLimb(batch, B, [0.65, yS, torsoZ + 0.15], [-1.15, yS, torsoZ - 0.55], 0.13, 0.13, 5, leather, MAT_WOOD)
      }
      const packAnchor = B.pt(-1.42 - load.fillRatio * 0.42, 0, torsoZ + 0.18)
      emitBackpack3D(batch, packAnchor[0], packAnchor[1], packAnchor[2], yaw, bodyPitch, bodyRoll, load.fillRatio, items, true)
    }
  }
}
