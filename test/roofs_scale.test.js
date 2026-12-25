import test from 'node:test'
import assert from 'node:assert/strict'
import { FLOOR_H, MeshBatch, VERTEX_STRIDE, emitBuilding3D, emitFurniture3D } from '../public/mesh3d.js'
import { buildAtlas } from '../public/atlas.js'
import { buildingFootprint } from '../public/city.js'
import { SHRUB_SPECIES, emitShrub3D } from '../public/trees3d.js'

function triArea3D(a, b, c) {
  const ux = b[0] - a[0],
    uy = b[1] - a[1],
    uz = b[2] - a[2]
  const vx = c[0] - a[0],
    vy = c[1] - a[1],
    vz = c[2] - a[2]
  return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
}

// Extrai o gradiente tangencial 3D (dU/dP, dV/dP) de um triângulo plano.
// Se um telhado trapezoidal tiver cisalhamento em "Z", |gradU| != 1 ou gradU·gradV != 0 ou varia entre os 2 triângulos!
function triangleUVGradients(p0, p1, p2, uv0, uv1, uv2) {
  const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]
  const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]]
  const g11 = e1[0] * e1[0] + e1[1] * e1[1] + e1[2] * e1[2]
  const g12 = e1[0] * e2[0] + e1[1] * e2[1] + e1[2] * e2[2]
  const g22 = e2[0] * e2[0] + e2[1] * e2[1] + e2[2] * e2[2]
  const det = g11 * g22 - g12 * g12
  assert.ok(det > 1e-6, 'triângulo degenerado detectado em água de telhado!')
  const inv11 = g22 / det,
    inv12 = -g12 / det,
    inv22 = g11 / det
  const solve = (d1, d2) => {
    const a = inv11 * d1 + inv12 * d2
    const b = inv12 * d1 + inv22 * d2
    return [a * e1[0] + b * e2[0], a * e1[1] + b * e2[1], a * e1[2] + b * e2[2]]
  }
  const gradU = solve(uv1[0] - uv0[0], uv2[0] - uv0[0])
  const gradV = solve(uv1[1] - uv0[1], uv2[1] - uv0[1])
  return { gradU, gradV }
}

test('Telhados 3D (hippedRoof e gableRoof): ZERO cisalhamento diagonal em "Z", ZERO triângulos degenerados e UVs ortonormais', () => {
  const configs = [
    ['hipped horizontal (w > d)', (b) => b.hippedRoof(0, 0, 44, 28, 18, 9.5, [0.5, 0.3, 0.25, 1])],
    ['hipped vertical (d > w)', (b) => b.hippedRoof(0, 0, 26, 42, 18, 9.5, [0.4, 0.45, 0.5, 1])],
    ['hipped quadrado (pirâmide)', (b) => b.hippedRoof(0, 0, 30, 30, 18, 9.5, [0.55, 0.3, 0.2, 1])],
    ['gable 2 águas', (b) => b.gableRoof(0, 0, 36, 26, 18, 10.5, [0.8, 0.78, 0.72, 1], [0.5, 0.3, 0.2, 1])],
  ]

  for (const [label, emit] of configs) {
    const batch = new MeshBatch(4000)
    emit(batch)
    assert.ok(batch.count > 0, `${label} deve gerar vértices`)

    // Agrupa os triângulos grandes das águas de telhado (área > 10) pela normal da água
    const planes = new Map()
    let slopeTris = 0
    for (let i = 0; i < batch.count; i += 3) {
      const o0 = i * VERTEX_STRIDE,
        o1 = (i + 1) * VERTEX_STRIDE,
        o2 = (i + 2) * VERTEX_STRIDE
      const d = batch.data
      const p0 = [d[o0], d[o0 + 1], d[o0 + 2]]
      const p1 = [d[o1], d[o1 + 1], d[o1 + 2]]
      const p2 = [d[o2], d[o2 + 1], d[o2 + 2]]
      const mat = Math.floor(d[o0 + 12])
      const area = triArea3D(p0, p1, p2)
      assert.ok(area > 1e-4, `${label} não pode emitir triângulo degenerado (área=${area})`)
      if (mat !== 2 || area < 12) continue // ignora cilindros estreitos de cumeeira/espigão

      slopeTris++
      const uv0 = [d[o0 + 6], d[o0 + 7]]
      const uv1 = [d[o1 + 6], d[o1 + 7]]
      const uv2 = [d[o2 + 6], d[o2 + 7]]
      const { gradU, gradV } = triangleUVGradients(p0, p1, p2, uv0, uv1, uv2)
      const lenU = Math.hypot(...gradU)
      const lenV = Math.hypot(...gradV)
      const dotUV = gradU[0] * gradV[0] + gradU[1] * gradV[1] + gradU[2] * gradV[2]

      assert.ok(Math.abs(lenU - 1) < 1e-3, `${label}: |gradU| deve ser 1.0 (foi ${lenU}) — distorção em "Z"!`)
      assert.ok(Math.abs(lenV - 1) < 1e-3, `${label}: |gradV| deve ser 1.0 (foi ${lenV}) — distorção em "Z"!`)
      assert.ok(Math.abs(dotUV) < 1e-3, `${label}: gradU e gradV devem ser ortogonais (dot=${dotUV})!`)
      assert.ok(gradV[2] > 0.1, `${label}: eixo V da telha deve subir em direção à cumeeira (gradV.z=${gradV[2]})`)

      const nKey = `${Math.round(d[o0 + 3] * 100)},${Math.round(d[o0 + 4] * 100)},${Math.round(d[o0 + 5] * 100)}`
      if (planes.has(nKey)) {
        const prev = planes.get(nKey)
        const diffU = Math.hypot(gradU[0] - prev.gradU[0], gradU[1] - prev.gradU[1], gradU[2] - prev.gradU[2])
        const diffV = Math.hypot(gradV[0] - prev.gradV[0], gradV[1] - prev.gradV[1], gradV[2] - prev.gradV[2])
        assert.ok(diffU < 1e-3 && diffV < 1e-3, `${label}: cisalhamento UV entre triângulos da mesma água (diffU=${diffU}, diffV=${diffV})!`)
      } else {
        planes.set(nKey, { gradU, gradV })
      }
    }
    assert.ok(slopeTris >= 2, `${label} deve emitir águas principais de telha`)
  }
})

function measureBounds(item) {
  const batch = new MeshBatch(4000)
  emitFurniture3D(batch, item, 0, null)
  assert.ok(batch.count >= 6, `${item.type} deve gerar malha 3D`)
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity
  for (let i = 0; i < batch.count; i++) {
    const o = i * VERTEX_STRIDE
    const x = batch.data[o],
      y = batch.data[o + 1],
      z = batch.data[o + 2]
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
    if (z < minZ) minZ = z
    if (z > maxZ) maxZ = z
  }
  return { w: maxX - minX, d: maxY - minY, h: maxZ - minZ }
}

test('Dimensionamento físico: frutas 3D e atlas em escala real (~6 a 13 cm, NUNCA bolas de futebol) e itens de mesa proporcionais', () => {
  for (let sp = 0; sp < 5; sp++) {
    const b = measureBounds({ id: 10 + sp, type: 'fruto', x: 0, y: 0, species: sp })
    const maxXY = Math.max(b.w, b.d)
    assert.ok(maxXY >= 0.85 && maxXY <= 2.1, `fruto espécie ${sp} fora de escala real (diâmetro=${maxXY.toFixed(2)})`)
    assert.ok(b.h >= 0.5 && b.h <= 1.35, `fruto espécie ${sp} alto demais (h=${b.h.toFixed(2)})`)
  }
  const rotB = measureBounds({ id: 99, type: 'fruto', x: 0, y: 0, species: 2, rot: true })
  assert.ok(Math.max(rotB.w, rotB.d) <= 1.6, 'fruto estragado deve manter escala pequena')

  // Itens de tampo devem caber confortavelmente sobre uma mesa (8.8 × 6.0)
  for (const type of ['livro', 'vela', 'vidro', 'mel', 'especiaria', 'farinha', 'refeicao']) {
    const b = measureBounds({ id: 50, type, x: 0, y: 0 })
    assert.ok(Math.max(b.w, b.d) <= 3.5, `${type} grande demais para tampo de mesa (maxXY=${Math.max(b.w, b.d).toFixed(2)})`)
  }

  // Confere também a escala de fallback 2D no atlas de frutos
  const atlas = buildAtlas()
  for (let sp = 0; sp < 5; sp++) {
    const spInfo = atlas.sprites.get(`fruto:${sp}:0`)
    assert.ok(spInfo, `sprite fruto:${sp}:0 ausente`)
    assert.ok(spInfo.worldW <= 3.2 && spInfo.worldH <= 3.2, `sprite fruto:${sp}:0 grande demais (${spInfo.worldW})`)
  }
})

test('Batente das portas 3D vedado: soleira contínua sob o vão (ZERO buraco no chão) e verga acima da porta (ZERO buraco na parede)', () => {
  // Testa edificação de 2 andares em corte do 2º andar (onde térreo tem parede sul inteira hS = FLOOR_H!)
  const bldg = { id: 77, type: 'casa', x: 100, y: 100, variant: 6, scale: 1.0 }
  const fp = buildingFootprint(bldg)
  const doorX = Math.round((fp.x0 + fp.x1) * 0.5)
  const batch = new MeshBatch(24000)
  emitBuilding3D(batch, bldg, { cutaway: true, activeFloor: 1, camAngle: -0.6, worldSeed: 42 })

  let hasFloorThreshold = false
  let hasWallLintelAboveDoor = false
  for (let i = 0; i < batch.count; i += 3) {
    const d = batch.data
    const o0 = i * VERTEX_STRIDE,
      o1 = (i + 1) * VERTEX_STRIDE,
      o2 = (i + 2) * VERTEX_STRIDE
    const cx = (d[o0] + d[o1] + d[o2]) / 3
    const cy = (d[o0 + 1] + d[o1 + 1] + d[o2 + 1]) / 3
    const cz = (d[o0 + 2] + d[o1 + 2] + d[o2 + 2]) / 3
    // Soleira fechando o piso dentro da espessura da parede sul [y1 - 1.6 .. y1] no centro da porta!
    if (Math.abs(cx - doorX) < 3.5 && cy >= fp.y1 - 1.7 && cy <= fp.y1 + 0.2 && cz >= 0.85 && cz <= 1.0) {
      hasFloorThreshold = true
    }
    // Verga/bandeira de parede fechando o espaço acima da porta (z = 14.8 .. 18.0)!
    if (Math.abs(cx - doorX) < 3.5 && cy >= fp.y1 - 1.7 && cy <= fp.y1 + 0.1 && cz >= 15.2 && cz <= FLOOR_H) {
      hasWallLintelAboveDoor = true
    }
  }
  assert.ok(hasFloorThreshold, 'soleira deve vedar o piso dentro da abertura da porta (sem buraco no chão)')
  assert.ok(hasWallLintelAboveDoor, 'verga deve fechar a parede acima do batente até o teto (sem buraco na parede)')
})

test('Arbustos floridos 3D e ervas geram caules 3D, folhas analíticas (shape 5) e flores 5 pétalas (shape 6)', () => {
  for (let sp = 0; sp < SHRUB_SPECIES.length; sp++) {
    const batch = new MeshBatch(4000)
    const fol = []
    emitShrub3D(batch, fol, { id: 500 + sp, type: 'arbusto', species: sp, x: 50, y: 60 }, 42)
    assert.ok(batch.count > 0, `arbusto espécie ${sp} deve emitir ramos 3D`)
    assert.ok(fol.some((f) => f.shape === 5), `arbusto espécie ${sp} deve emitir folhas nítidas (shape=5)`)
    assert.ok(fol.some((f) => f.shape === 6), `arbusto espécie ${sp} deve emitir flores 5 pétalas (shape=6)`)
  }
  const batchE = new MeshBatch(4000)
  const folE = []
  emitShrub3D(batchE, folE, { id: 601, type: 'erva', x: 50, y: 60 }, 42)
  assert.ok(folE.some((f) => f.shape === 5) && folE.some((f) => f.shape === 6), 'erva 3D deve ter folhas e flores silvestres')
})
