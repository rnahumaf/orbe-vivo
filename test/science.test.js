import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { PlanetStore } from '../cloud/storage.js'
import { Archive } from '../src/archive.js'
import { attach, newOrb } from '../src/crew.js'
import { escavar, locaisDeTrabalho } from '../src/field.js'
import { connectRegions } from '../src/regions.js'
import { measureSignal, observeScience, scienceView, takeSample } from '../src/science.js'
import { tunnel, tunnelOptions } from '../src/tunnels.js'
import { create, expand, restoreEnvironment } from '../src/world.js'
import { moisture } from '../public/soil.js'

const noop = () => {}
const planet = (seed = 585) => create(seed, 0, 0, true)
const visit = (s, x = 258, y = 171) => {
  Object.assign(s.body, { x, y })
  observeScience(s)
  return scienceView(s).signals[0]
}

test('o pouso não identifica jazidas, seres vivos ou ruínas. O mundo anterior conserva o pátio', () => {
  const s = planet()
  observeScience(s)
  assert.deepEqual(scienceView(s).signals, [])
  assert.ok(scienceView(s).climate.solar > 0)
  assert.ok(s.items.some((o) => o.type === 'conteiner' && o.estoque.length))
  assert.ok(s.items.every((o) => !o.especie && !['ruina', 'carcaca', 'monte'].includes(o.type)))
  assert.throws(() => measureSignal(s, 'm259.171', false), /indisponível/)
  const old = create(585)
  assert.ok(old.items.some((o) => o.type === 'ruina'))
  assert.equal(visit(old), undefined)
})

test('o mesmo segredo reproduz a posição e as leituras. A textura não determina o depósito', () => {
  const a = planet(), b = planet(), c = planet()
  c.worldKey = 'outro sorteio local'
  assert.equal(a.seed, c.seed)
  const first = visit(a)
  assert.deepEqual(first, visit(b))
  assert.notEqual(first.id, visit(c).id)
  assert.equal(first.stage, 'suspeita')
  assert.deepEqual(Object.keys(first).sort(), ['available', 'evidence', 'id', 'observedAt', 'stage', 'x', 'y'])
  assert.equal(JSON.stringify(scienceView(a)).includes(a.worldKey), false)
  for (const s of [a, b]) {
    measureSignal(s, first.id, false)
    s.t = 1
    measureSignal(s, first.id, false)
  }
  assert.deepEqual(scienceView(a), scienceView(b))
})

test('o sinal requer visada local, potência e ensaios independentes. A leitura de rádio não altera a memória', () => {
  const s = planet()
  s.body.desligado = true
  assert.equal(visit(s), undefined)
  s.body.desligado = false
  const { id } = visit(s, 225)
  assert.throws(() => measureSignal(s, id, false), /aproxime/i)
  visit(s)
  s.body.solar = 1.7
  assert.throws(() => measureSignal(s, id, false), /solar/)
  s.body.solar = 10
  const hypothesis = measureSignal(s, id, false)
  assert.equal(hypothesis.stage, 'hipótese')
  assert.ok(hypothesis.density > 0 && !hypothesis.composition)
  hypothesis.evidence[0].at = -1
  assert.throws(() => takeSample(s, id), /Confirme/)
  assert.throws(() => measureSignal(s, id, true), /Confirme/)
  s.t = 0.95
  assert.throws(() => measureSignal(s, id, false), /estabilizar/)
  s.t = 1
  const confirmed = measureSignal(s, id, false)
  assert.equal(confirmed.stage, 'confirmada')
  assert.ok(confirmed.composition && confirmed.hardness > 0 && confirmed.conductivity > 0)
  assert.ok(!confirmed.thermal && !confirmed.strength)
  assert.deepEqual(confirmed.evidence, [{ instrument: 'densímetro', at: 0 }, { instrument: 'espectrômetro', at: 1 }])
  assert.throws(() => measureSignal(s, id, false), /já registrada/)
  s.t = 2
  assert.throws(() => measureSignal(s, id, true), /microssonda/)
  s.body.items.push({ type: 'microssonda', durability: 1 })
  const extra = measureSignal(s, id, true)
  assert.ok(extra.advanced && extra.thermal > 0 && extra.strength > 0)
  assert.throws(() => measureSignal(s, id, true), /já registrada/)
  scienceView(s).signals[0].evidence.splice(0)
  assert.equal(scienceView(s).signals[0].evidence.length, 3)
})

test('dois orbes podem reproduzir a medição, mas só um recolhe os 480 g, mesmo após retomar', () => {
  const s = planet()
  const guest = attach(s, newOrb(2, 246, 171))
  guest.body.solar = 12
  s.team.push(guest)
  const { id } = visit(s)
  measureSignal(s, id, false)
  assert.deepEqual(scienceView(guest).signals, [])
  observeScience(guest)
  measureSignal(guest, id, false)
  s.t = 1
  assert.deepEqual(measureSignal(s, id, false), measureSignal(guest, id, false))
  visit(guest, 171)
  const item = takeSample(s, id)
  assert.equal(item.kg, 0.48)
  assert.equal(item.id, id)
  assert.ok(!item.thermal && !item.strength)
  assert.equal(scienceView(guest).signals[0].available, true)
  assert.equal(scienceView(s).signals[0].available, false)
  const restored = JSON.parse(JSON.stringify(s))
  restoreEnvironment(restored)
  assert.throws(() => takeSample(restored, id), /já foi coletada/)
  const other = restored.team[0]
  Object.assign(other.body, { x: 246, y: 171 })
  assert.throws(() => takeSample(other, id), /já foi coletada/)
  observeScience(other)
  assert.equal(scienceView(other).signals[0].available, false)
  assert.ok(visit(other, 250, 205).available)
})

test('a prospecção continua fora do pouso em regiões procedurais, sem gerar sucata industrial', () => {
  const s = planet()
  s.body.x = 692
  expand(s)
  observeScience(s)
  assert.deepEqual(scienceView(s).signals, [])
  const { x, y } = visit(s, 692, 219)
  assert.deepEqual([x, y], [703, 215])
  assert.ok(!s.items.some((o) => o.x > 500))
})

test('um novo sinal interrompe a busca mesmo com a memória operacional cheia', () => {
  const s = planet()
  s.science = { signals: Array.from({ length: 32 }, (_, i) =>
    ({ id: 'anterior' + i, observedAt: i, x: 20 * i, y: -90, stage: 'suspeita', evidence: [] })) }
  s.t = 55
  s.body.x = 258
  assert.equal(observeScience(s), true)
  assert.equal(observeScience(s), false)
  assert.equal(scienceView(s).signals.length, 32)
  assert.ok(!s.science.signals.some((o) => o.id === 'anterior0'))
  assert.equal(scienceView(s).signals[0].x, 259)
})

test('o eco de galeria, a água do poço e a umidade da entrada concordam sem repetir o rendimento', () => {
  const s = planet()
  visit(s, 296)
  assert.ok(locaisDeTrabalho(s).oco.includes('L'))
  assert.equal(scienceView(s).subsurface, undefined)
  escavar(s, { direcao: 'L' }, noop)
  const before = moisture(s, 308, 172)
  const enter = () => tunnel(s, tunnelOptions(s).find((d) => d.direcao === 'baixo'), noop)
  assert.match(enter(), /Cavidade inundada/)
  const { climate, pore, subsurface } = scienceView(s)
  assert.equal(subsurface, 'Cavidade inundada')
  assert.ok(pore.pressure > climate.pressure)
  assert.ok(pore.temperature > 0 && pore.habitat)
  assert.equal(climate.oxygenKPa, 4.23)
  const splash = s.body.umidade
  assert.ok(splash > 0)
  const wet = moisture(s, 308, 172)
  assert.ok(wet > before)
  const water = s.items.filter((o) => o.type === 'agua')
  assert.equal(water.length, 1)
  tunnel(s, { direcao: 'cima' }, noop)
  assert.equal(scienceView(s).subsurface, undefined)
  assert.equal(scienceView(s).pore, undefined)
  s.items.splice(s.items.indexOf(water[0]), 1)
  s.body.items.push(water[0])
  assert.match(enter(), /Cavidade inundada/)
  assert.equal(moisture(s, 308, 172), wet)
  assert.equal(s.body.umidade, splash)
  assert.equal(s.items.filter((o) => o.type === 'agua').length, 0)
  assert.equal(s.body.items.filter((o) => o.type === 'agua').length, 1)
})

function database(t, remote) {
  if (!remote) {
    const archive = new Archive(':memory:')
    t.after(() => archive.close())
    return { open: () => archive, save: (s) => archive.save(s) }
  }
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const storage = {
    sql: { exec(query, ...args) {
      const statement = db.prepare(query)
      if (!statement.columns().length) return { rowsWritten: statement.run(...args).changes }
      return statement.iterate(...args)
    } },
    transactionSync(write) {
      db.exec('BEGIN')
      try { write(); db.exec('COMMIT') }
      catch (error) { db.exec('ROLLBACK'); throw error }
    },
  }
  return { open: () => new PlanetStore(storage), save: (s, store) => store.checkpoint({ s, flush: noop }, 12000) }
}

for (const remote of [false, true])
  test('a jazida se esgota mesmo após sair da região e voltar · ' + (remote ? 'Durable Object' : 'SQLite local'), (t) => {
    const { open, save } = database(t, remote)
    const first = open(), s = planet()
    first.start(s)
    connectRegions(s, first)
    const { id } = visit(s)
    measureSignal(s, id, false)
    s.t = 1
    measureSignal(s, id, false)
    takeSample(s, id)
    assert.equal(Object.keys(s.extractions).length, 1)
    s.body.x = 1800
    expand(s)
    save(s, first)
    assert.ok(s.inactiveTiles.has('2,1'))
    assert.deepEqual(s.extractions, {})
    const next = open(), recovered = next.current()
    restoreEnvironment(recovered)
    connectRegions(recovered, next)
    recovered.body.x = 258
    expand(recovered)
    observeScience(recovered)
    assert.equal(Object.keys(recovered.extractions).length, 1)
    assert.equal(scienceView(recovered).signals[0].available, false)
    assert.throws(() => takeSample(recovered, id), /já foi coletada/)
    assert.equal(visit(recovered, 255, 204).available, true)
  })
