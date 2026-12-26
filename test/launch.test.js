import test from 'node:test'
import assert from 'node:assert/strict'
import { Life } from '../src/life.js'
import { commands } from '../src/pilot.js'
import { create } from '../src/world.js'

function open(saved) {
  const app = new Life({ current: () => saved, start(s) { s.id = 1 }, save() {} })
  app.create = () => create(52, 0, 0, true, true)
  if (!saved) app.start()
  return app
}

test('o firmware lança o minirrobô da carga uma única vez, no rumo do SDK', () => {
  const app = open(), s = app.s
  app.action(1, 'firmware', { source: 'orbe 1\nwhen available lancar -> launch 0 24 6 linha\nelse -> factory' })
  app.tick(16)
  assert.equal(s.scouts.length, 1)
  const [scout] = s.scouts
  assert.ok(Math.abs(scout.angle) < 1e-8)
  assert.ok(scout.distance > 0)
  assert.equal(scout.meters, 24)
  assert.equal(scout.interval, 6)
  assert.equal(scout.pattern, 'linha')
  assert.ok(!s.body.items.some((o) => o.type === 'explorador'))
  assert.equal(s.firmware.errors, 0)
  assert.equal(s.pilot.auto, true)
  app.tick(3)
  assert.equal(s.scouts.length, 1)
})

test('O piloto consome o estoque de pouso, sai pela porta e usa o mineral de Nival', () => {
  const app = open(), s = app.s
  const view = app.view()
  assert.equal(view.expedition.phase, 'prepare')
  assert.equal(view.inside.id, s.items.find((o) => o.type === 'conteiner').id)
  assert.deepEqual(view.recipes, ['controlador', 'explorador', 'peca', 'painel_solar'])
  assert.deepEqual(view.expedition.locker.map((o) => o.type).sort(),
    ['chapa', 'chapa', 'circuito', 'circuito', 'fio', 'fio', 'peca', 'pilha'])
  app.tick(15)
  assert.equal(s.launch.stock.length, 0)
  assert.equal(s.body.inside, null)
  assert.equal(s.launch.preparing, false)
  assert.deepEqual(s.body.items.map((o) => o.type).sort(), ['chapa', 'circuito', 'explorador', 'fio'])
  assert.deepEqual(app.view().options, [])
  assert.ok(commands(s).some((o) => o.code.startsWith('lancar/')))
  app.tick(25)
  assert.ok(app.view().expedition.engineering.tool)
  assert.ok(app.view().expedition.competition.confirmed >= 1)
})

test('As sobras permitem montar um painel real na superfície', () => {
  const app = open(), s = app.s
  app.tick(15)
  const count = () => s.items.filter((o) => o.type === 'painel_solar').length
  const initial = count()
  const { code } = commands(app.s).find((o) => o.code.startsWith('construir/painel_solar/'))
  app.action(1, 'tool', { code })
  app.tick(6)
  assert.equal(count(), initial + 1)
  assert.deepEqual(s.body.items.map((o) => o.type), ['explorador'])
  assert.throws(() => app.action(1, 'tool', { code }), /inválido/)
})

test('Um programa pode esperar no abrigo e devolver a preparação ao piloto após o alerta', () => {
  const app = open(), s = app.s
  app.action(1, 'firmware', { source: 'orbe 1\nelse -> wait' })
  app.tick(4)
  assert.equal(s.launch.stock.length, 8)
  s.pilot.evacuating = true
  app.action(1, 'firmware', { source: 'orbe 1\nelse -> factory' })
  app.tick(16)
  assert.equal(s.launch.stock.length, 0)
  assert.equal(s.body.inside, null)
  assert.ok(s.body.items.some((o) => o.type === 'explorador'))
})

test('Mesmo contêiner, armários individuais e retirada única após recarregar', () => {
  const app = open()
  const b = app.join('segundo', Infinity)
  const { code } = commands(app.s).find((o) => o.title.startsWith('Armário'))
  assert.equal(b.body.inside.id, app.s.body.inside.id)
  assert.throws(() => app.action(1, 'tool', { code }, b), /inválido/)
  app.action(1, 'tool', { code })
  app.action(1, 'brake', {}, b)
  app.tick(2)
  const loaded = open(JSON.parse(JSON.stringify(app.s)))
  loaded.action(1, 'resume')
  assert.equal(loaded.s.body.items.length, 1)
  assert.equal(loaded.view().expedition.locker.length, 7)
  assert.equal(loaded.view(false, loaded.s.team[0]).expedition.locker.length, 8)
  assert.throws(() => loaded.action(1, 'tool', { code }), /inválido/)
})

test('Admitir uma nova conta em Nival não reposiciona uma missão anterior', () => {
  const saved = create(52, 0, 0, true)
  saved.id = 1
  saved.body.items.push({ id: ++saved.serial, type: 'fio' })
  const body = structuredClone(saved.body)
  const app = open(JSON.parse(JSON.stringify(saved)))
  const newcomer = app.join('nova', Infinity)
  assert.equal(app.s.launch, undefined)
  assert.deepEqual(app.s.body.items, body.items)
  assert.equal(app.s.body.x, body.x)
  assert.equal(app.s.body.y, body.y)
  assert.equal(app.s.body.inside, null)
  assert.ok(newcomer.body.inside)
  assert.equal(newcomer.launch.stock.length, 8)
  assert.equal(newcomer.launch.module, app.s.items.find((o) => o.type === 'conteiner').id)
  app.action(1, 'brake')
  app.action(1, 'resume')
  app.tick(16)
  assert.equal(newcomer.body.inside, null)
  assert.equal(app.s.body.x, body.x)
  assert.equal(app.s.body.y, body.y)
})

test('Treze desembarques simultâneos respeitam as vagas e a fila das portas', () => {
  const app = open()
  const group = [app.s, ...Array.from({ length: 12 }, (_, n) => app.join('piloto-' + n, Infinity))]
  assert.equal(new Set(group.map((o) => o.body.inside.id)).size, 2)
  assert.equal(new Set(group.map((o) => o.body.x + ',' + o.body.y)).size, group.length)
  assert.equal(new Set(group.flatMap((o) => o.launch.stock.map((v) => v.id))).size, group.length * 8)
  app.tick(40)
  assert.ok(group.every((o) => !o.launch.preparing && !o.launch.stock.length))
})
