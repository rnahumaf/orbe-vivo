import test from 'node:test'
import assert from 'node:assert/strict'
import { MeshBatch, VERTEX_STRIDE } from '../public/mesh3d.js'
import { SPECIES_BOTANY, emitTree3D, generateTreeData } from '../public/trees3d.js'

function dist3(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

test('Árvores 3D estocásticas: invariantes estruturais e botânicos em todas as 7 espécies e 3 estágios', () => {
  for (let species = 0; species < SPECIES_BOTANY.length; species++) {
    for (let stage = 0; stage <= 2; stage++) {
      const tree = { id: 100 + species * 10 + stage, type: 'arvore', species, stage, x: 50, y: 80 }
      const data = generateTreeData(tree, 42)

      // 1. Deve gerar tronco + raízes + múltiplos níveis de ramificação + folhagem
      assert.ok(data.segments.length >= 12, `espécie ${species} estágio ${stage} precisa de ramificação rica`)
      assert.ok(data.foliage.length >= 8, `espécie ${species} estágio ${stage} precisa de folhagem acoplada`)

      // 2. Aterramento de raízes e tronco no solo (z = 0)
      const grounded = data.segments.filter((s) => s.p0[2] <= 0.05 || s.p1[2] <= 0.05)
      assert.ok(grounded.length >= 4, `espécie ${species} precisa de tronco e raízes ancoradas em z=0`)

      // 3. Afinamento físico (r1 <= r0) e coordenadas finitas em todo segmento
      for (const seg of data.segments) {
        assert.ok(seg.r0 > 0 && seg.r1 > 0 && seg.r1 <= seg.r0 + 1e-6, 'cada segmento deve afinar da base à ponta')
        for (const v of [...seg.p0, ...seg.p1]) {
          assert.ok(Number.isFinite(v), 'coordenada de galho deve ser finita')
        }
      }

      // 4. Continuidade estrutural: nenhum galho flutuante (todo ramo começa no chão ou conectado a outro segmento)
      for (const seg of data.segments) {
        if (seg.p0[2] <= 0.05 || seg.isRoot) continue
        const connected = data.segments.some(
          (other) => other !== seg && !other.isRoot && dist3(other.p1, seg.p0) < 0.05,
        )
        assert.ok(connected, `galho desconectado detectado na espécie ${species} estágio ${stage}`)
      }

      // 5. Toda folhagem nasce acoplada aos galhos (nenhum tufo flutuando longe da estrutura lenhosa)
      for (const lf of data.foliage) {
        assert.ok(Number.isFinite(lf.x) && Number.isFinite(lf.y) && Number.isFinite(lf.z))
        const nearestBranch = Math.min(
          ...data.segments.map((s) => dist3([lf.x, lf.y, lf.z], s.p1)),
        )
        assert.ok(
          nearestBranch <= lf.size * 1.35 + 1.5,
          `tufo de folhagem flutuando longe dos galhos (${nearestBranch.toFixed(1)} vs size ${lf.size.toFixed(1)})`,
        )
      }

      // 6. Emissão de malha 3D válida (múltiplo de 3 vértices, sem NaN)
      const batch = new MeshBatch(25000)
      const fol = []
      emitTree3D(batch, fol, tree, 42)
      assert.ok(batch.count > 120)
      assert.equal(batch.count % 3, 0)
      for (let i = 0; i < batch.count * VERTEX_STRIDE; i++) {
        assert.ok(Number.isFinite(batch.data[i]), 'vértice 3D da árvore deve ser finito')
      }
    }
  }
})

test('Árvores estocásticas geram indivíduos únicos para IDs diferentes e escalam com o estágio de crescimento', () => {
  const pitA = generateTreeData({ id: 1, species: 0, stage: 2, x: 0, y: 0 }, 7)
  const pitB = generateTreeData({ id: 2, species: 0, stage: 2, x: 0, y: 0 }, 7)
  // Mesma espécie, sementes diferentes -> galhos distintos
  const diffs = pitA.segments.filter((s, i) => pitB.segments[i] && dist3(s.p1, pitB.segments[i].p1) > 0.25)
  assert.ok(diffs.length >= 6, 'duas pitangueiras devem ter esqueletos estocásticos distintos')

  // Crescimento real entre jovem (0), crescimento (1) e adulta (2)
  const young = generateTreeData({ id: 10, species: 3, stage: 0, x: 0, y: 0 }, 9)
  const adult = generateTreeData({ id: 10, species: 3, stage: 2, x: 0, y: 0 }, 9)
  assert.ok(adult.height > young.height * 1.4, 'árvore adulta deve ser significativamente mais alta que jovem')
  assert.ok(adult.baseR > young.baseR * 1.5, 'tronco adulto deve ser mais espesso que jovem')
  assert.ok(adult.foliage.length > young.foliage.length, 'copa adulta deve ter mais tufos de folhas')

  // Araucária adulta deve ter fuste limpo na base e copa concentrada no topo
  const arauc = generateTreeData({ id: 22, species: 5, stage: 2, x: 0, y: 0 }, 11)
  const minLeafZ = Math.min(...arauc.foliage.map((f) => f.z))
  assert.ok(minLeafZ > arauc.height * 0.45, 'araucária deve concentrar a copa em candelabro na parte superior')
})
