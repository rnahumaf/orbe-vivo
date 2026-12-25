import test from 'node:test'
import assert from 'node:assert/strict'
import { BUILDING_ARCH, HOUSE_ARCH, SHOP_ARCH, boxesOverlap, buildingFloors } from '../public/city.js'
import {
  SURFACE_HEIGHTS,
  TABLETOP_TYPES,
  TALL_WALL_BLOCKERS,
  WALL_THICKNESS,
  WINDOW_WALL_BLOCKERS,
  frontAccessBox,
  generateFloorPlan,
  interiorItemBox,
  isFloorWalkable,
  itemDims,
} from '../public/floorplan.js'

test('Plantas baixas 3D: móveis voltados para o ambiente (nunca contra parede), escadas sem duplicação, ZERO sobreposições e BFS válido em TODOS os arquétipos', () => {
  const cases = []
  for (let v = 0; v < HOUSE_ARCH.length; v++) {
    for (const scale of [0.92, 1.0, 1.1]) cases.push({ id: 100 + v, type: 'casa', x: 100, y: 100, variant: v, scale })
  }
  for (let v = 0; v < BUILDING_ARCH.length; v++) {
    for (const scale of [0.92, 1.0, 1.1]) cases.push({ id: 200 + v, type: 'predio', x: 200, y: 100, variant: v, scale })
  }
  for (const kind of ['loja', 'farmacia']) {
    for (let v = 0; v < SHOP_ARCH[kind].length; v++) {
      cases.push({ id: 300 + v, type: kind, x: 300, y: 100, variant: v, scale: 1.0 })
    }
  }
  cases.push({ id: 401, type: 'cabana', x: 100, y: 200, scale: 1.0 })
  cases.push({ id: 402, type: 'comodo', x: 200, y: 200, scale: 1.0 })

  let floorsTested = 0
  let wardrobesChecked = 0
  for (const b of cases) {
    const totalFloors = buildingFloors(b)
    for (let f = 0; f < totalFloors; f++) {
      floorsTested++
      const plan = generateFloorPlan(b, f, totalFloors, 42)
      const { x0, x1, y0, y1 } = plan.bounds
      const ix0 = x0 + WALL_THICKNESS,
        ix1 = x1 - WALL_THICKNESS
      const iy0 = y0 + WALL_THICKNESS,
        iy1 = y1 - WALL_THICKNESS

      // 1. Porta no térreo e escada arquitetônica correta por pavimento (nunca sobe acima do último andar!)
      if (f === 0) assert.ok(plan.items.some((o) => o.type === 'porta_saida'), `${b.type}#${b.variant} precisa de porta_saida`)
      if (totalFloors > 1) {
        const st = plan.items.find((o) => o.type === 'escada_interior')
        assert.ok(st, `${b.type}#${b.variant} andar ${f} precisa de escada_interior`)
        assert.equal(Boolean(st.up), f < totalFloors - 1, 'escada só sobe quando existe pavimento acima')
        assert.equal(Boolean(st.down), f > 0, 'escada só desce quando existe pavimento abaixo')
        assert.equal(st.climbDir, 'W', 'escada empilhada deve subir sempre no mesmo sentido para evitar colisão em X')
        if (f > 0) assert.ok(plan.stairs?.hole, 'pavimento superior deve recortar abertura real na laje para o poço da escada')
      }
      if ((b.type === 'casa' || b.type === 'predio') && f > 0) {
        assert.ok(
          plan.items.some((o) => o.type === 'armario'),
          `pavimento superior ${b.type} v=${b.variant} scale=${b.scale} andar ${f} deve conter armário orientado para o ambiente`,
        )
        wardrobesChecked++
      }

      // 1B. COERÊNCIA TIPOLÓGICA E SINCRONIA 1-PARA-1 CHAMINÉ <-> LAREIRA/FOGÃO
      if (plan.usage === 'escritorio') {
        assert.ok(!plan.items.some((o) => o.type === 'cama'), `escritório ${b.type} v=${b.variant} andar ${f} não deve ter cama`)
        assert.ok(!plan.items.some((o) => o.type === 'fogao'), `escritório ${b.type} v=${b.variant} andar ${f} não deve ter fogão a lenha`)
        assert.equal(plan.chimney, null, `escritório ${b.type} v=${b.variant} não deve ter chaminé`)
        if (f > 0) {
          assert.ok(
            plan.items.some((o) => o.type === 'escrivaninha' || o.type === 'mesa'),
            `escritório ${b.type} v=${b.variant} andar ${f} deve conter escrivaninha ou mesa`,
          )
        }
      }
      if (f === 0) {
        const hearth = plan.items.find((o) => o.type === 'lareira' || o.type === 'fogao')
        if (plan.chimney) {
          assert.ok(hearth, `edificação com chaminé (${b.type} v=${b.variant}) precisa ter lareira ou fogão no térreo`)
          assert.equal(plan.chimney.kind, hearth.type)
          assert.ok(
            Math.hypot(plan.chimney.x - hearth.x, plan.chimney.y - hearth.y) < 0.2,
            `chaminé externa deve coincidir exatamente sobre ${hearth.type}`,
          )
        } else {
          assert.ok(!hearth, `edificação sem chaminé (${b.type} v=${b.variant}) não deve ter lareira/fogão a lenha`)
        }
      }

      // 2. Todo móvel e item deve estar 100% contido dentro das paredes internas
      //    e itens pequenos (fruto, livro, vela, mel, vidro, farinha, erva) NUNCA no chão solto!
      for (const item of plan.items) {
        const box = interiorItemBox(item)
        assert.ok(
          box.x0 >= ix0 - 0.1 && box.x1 <= ix1 + 0.1 && box.y0 >= iy0 - 0.1 && box.y1 <= iy1 + 0.1,
          `${item.type} atravessou parede em ${b.type} v=${b.variant} scale=${b.scale} andar ${f}`,
        )

        if (TABLETOP_TYPES.has(item.type)) {
          assert.equal(
            item.onSurface,
            true,
            `${item.type} não pode aparecer solto no chão em ${b.type} v=${b.variant} andar ${f}!`,
          )
          assert.ok(
            item.surfaceType && SURFACE_HEIGHTS[item.surfaceType] === item.surfaceZ,
            `${item.type} precisa de surfaceZ exata do móvel de apoio (${item.surfaceType})`,
          )
          const parent = plan.items.find(
            (p) => !p.onSurface && p.type === item.surfaceType && boxesOverlap(box, interiorItemBox(p), 0),
          )
          assert.ok(parent, `${item.type} deve estar apoiado sobre ${item.surfaceType} real`)
          const pb = interiorItemBox(parent)
          assert.ok(
            box.x0 >= pb.x0 && box.x1 <= pb.x1 && box.y0 >= pb.y0 && box.y1 <= pb.y1,
            `${item.type} extrapolou a borda de ${parent.type} em ${b.type} v=${b.variant} andar ${f}`,
          )
        }

        // 3. INVARIANTE DE ORIENTAÇÃO: nenhum armário, estante, fogão, baú ou cama pode estar virado para a parede!
        const dims = itemDims(item.type, item.facing)
        if (dims.directional && !item.onSurface) {
          const access = frontAccessBox(item, item.type === 'cadeira' ? 1.6 : 2.8)
          assert.ok(
            access.x0 >= ix0 && access.x1 <= ix1 && access.y0 >= iy0 && access.y1 <= iy1,
            `${item.type} (facing=${item.facing}) ficou virado para a parede em ${b.type} v=${b.variant} andar ${f}!`,
          )
          if (item.type !== 'cadeira') {
            for (const other of plan.items) {
              if (other === item || other.onSurface || !itemDims(other.type, other.facing).solid) continue
              if (item.type === 'escrivaninha' && other.type === 'cadeira') continue
              assert.ok(
                !boxesOverlap(access, interiorItemBox(other), 0.1),
                `frente de ${item.type} bloqueada por ${other.type} em ${b.type} v=${b.variant} andar ${f}`,
              )
            }
          }
        }
      }

      // 4. ZERO sobreposições AABB entre móveis de piso nem entre itens sobre o mesmo tampo!
      for (let i = 0; i < plan.items.length; i++) {
        const a = plan.items[i]
        const ba = interiorItemBox(a)
        for (let j = i + 1; j < plan.items.length; j++) {
          const c = plan.items[j]
          if (Boolean(a.onSurface) !== Boolean(c.onSurface)) continue
          const bc = interiorItemBox(c)
          assert.ok(
            !boxesOverlap(ba, bc, 0.2),
            `SOBREPOSIÇÃO INTERNA entre ${a.type} (${a.x},${a.y}) e ${c.type} (${c.x},${c.y}) em ${b.type} v=${b.variant} andar ${f}`,
          )
        }
      }

      // 4B. INVARIANTE DE PAREDES: ZERO quadros sobre janelas e ZERO conflito com móveis altos ou escada!
      const wallCoord = (wall, obj) => (wall === 'N' ? obj.x : obj.y)
      const wallNear = (wall, box) =>
        (wall === 'N' && box.y0 <= iy0 + 3.4) ||
        (wall === 'W' && box.x0 <= ix0 + 3.4) ||
        (wall === 'E' && box.x1 >= ix1 - 3.4)
      const boxSpanOnWall = (wall, box) => (wall === 'N' ? [box.x0, box.x1] : [box.y0, box.y1])
      const overlap1D = (a0, a1, b0, b1, pad = 0) => a0 - pad < b1 && a1 + pad > b0

      for (const pt of plan.paintings || []) {
        const pc = wallCoord(pt.wall, pt)
        const p0 = pc - pt.w * 0.5,
          p1 = pc + pt.w * 0.5
        // Nunca sobre nenhuma janela da mesma parede!
        for (const win of plan.windows || []) {
          if (win.wall !== pt.wall) continue
          const wc = wallCoord(win.wall, win)
          assert.ok(
            !overlap1D(p0, p1, wc - win.w * 0.5, wc + win.w * 0.5, 1.4),
            `QUADRO SOBRE JANELA na parede ${pt.wall} em ${b.type} v=${b.variant} andar ${f}!`,
          )
        }
        // Nunca atrás de armário, estante, lareira, fogão ou luminária!
        for (const item of plan.items) {
          if (item.onSurface || !TALL_WALL_BLOCKERS.has(item.type)) continue
          const ib = interiorItemBox(item)
          if (!wallNear(pt.wall, ib)) continue
          const [b0, b1] = boxSpanOnWall(pt.wall, ib)
          assert.ok(
            !overlap1D(p0, p1, b0, b1, 0.5),
            `QUADRO ATRÁS DE ${item.type} na parede ${pt.wall} em ${b.type} v=${b.variant} andar ${f}!`,
          )
        }
        // Nunca sobre o poço da escada!
        if (plan.stairwell) {
          if (pt.wall === 'N') assert.ok(p1 < plan.stairwell.x0, `quadro sobre escada N em ${b.type} v=${b.variant}`)
          if (pt.wall === 'E') assert.ok(p0 > plan.stairwell.y1, `quadro sobre escada E em ${b.type} v=${b.variant}`)
        }
      }

      for (const win of plan.windows || []) {
        const wc = wallCoord(win.wall, win)
        const w0 = wc - win.w * 0.5,
          w1 = wc + win.w * 0.5
        for (const item of plan.items) {
          if (item.onSurface || !WINDOW_WALL_BLOCKERS.has(item.type)) continue
          const ib = interiorItemBox(item)
          if (!wallNear(win.wall, ib)) continue
          const [b0, b1] = boxSpanOnWall(win.wall, ib)
          assert.ok(
            !overlap1D(w0, w1, b0, b1, 0.5),
            `JANELA BLOQUEADA POR ${item.type} na parede ${win.wall} em ${b.type} v=${b.variant} andar ${f}!`,
          )
        }
      }

      // 5. Caminhabilidade garantida por BFS entre porta/escada e centro da sala
      const pts = [plan.spawn]
      if (plan.stairs) {
        pts.push(
          f === 0
            ? { x: Math.round(plan.stairwell.x1 - 2.6), y: Math.min(Math.round(iy1 - 3), Math.round(plan.stairwell.y1 + 2.4)) }
            : { x: Math.max(Math.round(ix0 + 3), Math.round(plan.stairwell.x0 - 2.6)), y: Math.round(plan.stairwell.cy) },
        )
      }
      assert.ok(
        isFloorWalkable(plan.bounds, plan.items, pts, f > 0 ? plan.stairwell : null),
        `planta sem passagem livre em ${b.type} v=${b.variant} andar ${f}`,
      )
    }
  }
  assert.ok(floorsTested >= 90, `deve validar >= 90 pavimentos (validou ${floorsTested})`)
})
