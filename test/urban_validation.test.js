import test from 'node:test'
import assert from 'node:assert/strict'
import { stream } from '../public/land.js'
import {
  MAX_RIVER_LEVEL,
  boxesOverlap,
  buildingFootprint,
  cityZone,
  isBuildingType,
  objectFootprint,
} from '../public/city.js'
import { create, expand } from '../src/world.js'

test('Traçado urbano: nenhuma rua jamais termina ou cai dentro do rio em toda a extensão da cidade', () => {
  for (const seed of [7, 42, 99, 256]) {
    for (const level of [8, 14, 20]) {
      for (let x = -400; x <= 900; x += 4) {
        const ry = stream(x, seed)
        // Testa toda a faixa ribeirinha ao redor do rio (da água até as duas margens)
        for (let dy = -(level + 16); dy <= level + 16; dy += 2) {
          const y = Math.round(ry + dy)
          const z = cityZone(x, y, seed, level)
          if (z !== 'rua') continue
          // Se uma célula é pista 'rua', nenhuma célula adjacente (±2 px) pode ser água 'rio'!
          for (const [nx, ny] of [
            [x + 2, y],
            [x - 2, y],
            [x, y + 2],
            [x, y - 2],
          ]) {
            const nz = cityZone(nx, ny, seed, level)
            assert.notEqual(
              nz,
              'rio',
              `rua em (${x},${y}) encostou direto em rio em (${nx},${ny}) (seed=${seed}, level=${level})`,
            )
          }
        }
      }
    }
  }
})

test('Geração de cidade: zero casas/prédios em rios/ruas/calçadas e zero sobreposições AABB entre objetos', () => {
  for (const seed of [13, 42, 77]) {
    const s = create(seed)
    // Expande em várias direções para testar dezenas de quarteirões e centenas de objetos!
    for (const [bx, by] of [
      [160, -80],
      [420, -80],
      [160, 320],
      [420, 320],
      [-60, 320],
      [-60, -80],
    ]) {
      s.body.x = bx
      s.body.y = by
      expand(s, false)
    }

    const buildings = s.items.filter((o) => isBuildingType(o.type))
    assert.ok(buildings.length >= 25, `esperava cidade densa com >= 25 edificações, obteve ${buildings.length}`)

    // 1. TODA edificação deve ter 100% de sua pegada 3D dentro de 'quarteirao' e bem acima do nível de cheia!
    for (const b of buildings) {
      const fp = buildingFootprint(b)
      for (let py = fp.y0; py <= fp.y1; py += 4) {
        for (let px = fp.x0; px <= fp.x1; px += 4) {
          const z = cityZone(px, py, seed, MAX_RIVER_LEVEL)
          assert.equal(
            z,
            'quarteirao',
            `edificação ${b.type}#${b.id} em (${b.x},${b.y}) invadiu zona '${z}' no ponto (${px},${py})`,
          )
          assert.ok(
            Math.abs(py - stream(px, seed)) >= MAX_RIVER_LEVEL + 10,
            `edificação ${b.type}#${b.id} ficou próxima demais do rio em (${px},${py})`,
          )
        }
      }
    }

    // 2. NENHUM objeto (árvore, banco, poste, pedra, fonte, fruto, erva, prédio) pode nascer no rio ou no asfalto!
    for (const o of s.items) {
      const fp = objectFootprint(o)
      for (const [px, py] of [
        [o.x, o.y],
        [fp.x0, fp.y0],
        [fp.x1, fp.y0],
        [fp.x0, fp.y1],
        [fp.x1, fp.y1],
      ]) {
        const z = cityZone(px, py, seed, MAX_RIVER_LEVEL)
        assert.notEqual(z, 'rio', `objeto ${o.type}#${o.id} invadiu rio em (${px},${py})`)
        assert.notEqual(z, 'rua', `objeto ${o.type}#${o.id} invadiu pista asfaltada em (${px},${py})`)
        assert.notEqual(z, 'ponte', `objeto ${o.type}#${o.id} invadiu ponte em (${px},${py})`)
      }
    }

    // 3. ZERO sobreposição AABB entre quaisquer dois objetos no mundo!
    for (let i = 0; i < s.items.length; i++) {
      const a = s.items[i]
      const fa = objectFootprint(a)
      for (let j = i + 1; j < s.items.length; j++) {
        const b = s.items[j]
        const fb = objectFootprint(b)
        assert.ok(
          !boxesOverlap(fa, fb, 0),
          `sobreposição AABB detectada entre ${a.type}#${a.id} (${a.x},${a.y}) e ${b.type}#${b.id} (${b.x},${b.y})`,
        )
      }
    }
  }
})

test('Esquinas arredondadas: quarteirões e parques usam concordância curva (ZERO cantos pontiagudos de 90°)', () => {
  // Quarteirão (bx=0, by=1): borda de meio-fio em x=237 (226+11) e y=245 (234+11)
  // A quina viva de 90° (238, 246) agora é pista arredondada ('rua'), enquanto o ponto logo após o arco é 'calcada'!
  assert.equal(cityZone(238, 246, 42, 14), 'rua', 'quina de 90° deve ser arredondada para asfalto')
  assert.equal(cityZone(243, 251, 42, 14), 'calcada', 'calçada deve contornar suavemente a esquina arredondada')
  // Esquina do Parque Beira-Rio (215, 223 -> x=226-11, y=234-11): quina viva arredondada!
  assert.equal(cityZone(214, 222, 42, 14), 'rua', 'esquina do parque na Av. da Ponte deve ser arredondada')
  assert.equal(cityZone(209, 217, 42, 14), 'calcada', 'calçada do parque deve acompanhar a curva da esquina')
})
