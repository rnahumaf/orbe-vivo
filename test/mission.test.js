import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { serve } from '../server.js'
import { Life } from '../src/life.js'
import { create, expand, look, object, restoreEnvironment, sense } from '../src/world.js'
import { cell, dist, tile, TILE, UNIT } from '../public/land.js'
import { altitude, heightAt, scanSurface } from '../public/relief.js'
import { bearing, distanceOnSphere, face, SIDE, travel } from '../public/planet.js'
import { sky } from '../public/environment.js'
import { indexAt } from '../public/soil.js'
import { forecast, instruments, sediment, solar } from '../src/weather.js'
import { runoff } from '../src/hydrology.js'
import { deposit } from '../src/resources.js'
import { compact } from '../src/piles.js'
import { commands, policy } from '../src/pilot.js'
import { requestDecision, requestLanguage } from '../src/mind.js'
import { scanAgain } from '../src/survey.js'
import { identify, partAt } from '../src/parts.js'
import { tunnel, tunnelOptions } from '../src/tunnels.js'
import { streams } from '../src/stream.js'

const noop = () => {}
function lab() {
  const events = []
  const archive = { current: noop, start(s) { s.id = 1 }, save(s, rows) { events.push(...rows) } }
  const life = new Life(archive, () => assert.fail('Consulta externa'), '', true)
  life.start()
  const s = life.s
  const tool = (code, program, orb) => life.action(1, 'tool', { code, program }, orb)
  return { life, s, p: s.body, events, tool }
}
test('Encosta, pinça, engate, sulcos, empilhamento e retorno ao abrigo durante a rajada', () => {
  const { s, p, life, tool, events } = lab()
  const [shelter, tow, carry, base] = s.items
  const x = tow.x, z = p.z
  tool('segurar/v' + carry.id)
  assert.equal(p.items[0].pinca, 1)
  assert.ok(!s.items.includes(carry))
  tool('engatar/v' + tow.id)
  life.action(1, 'pulse', { left: 80, right: 80 })
  life.tick(1.2)
  assert.ok(p.z > z && p.x > 414 && tow.x - x > UNIT)
  assert.equal(p.z, heightAt(s, p))
  const sample = scanSurface(s, p)
  for (let dx = -50; dx < 50; dx += 0.7) {
    const x = p.x + dx, y = p.y + 3.3
    assert.ok(Math.abs(sample(x, y) - heightAt(s, { x, y })) < 1e-8)
  }
  assert.ok(Object.values(s.tracks).some((values) => Object.values(values).some((n) => n < 0)))
  tool('desengatar')
  tool('empilhar/v' + base.id + '/v' + carry.id + '/0')
  const upper = s.items.find((o) => o.id === carry.id)
  life.tick(2)
  assert.equal(upper.support, base.id)
  assert.ok(upper.z > heightAt(s, base))
  assert.equal(p.items.length, 0)
  s.weather = 'Tempestade de areia'
  life.tick(0.05)
  assert.equal(s.pilot.evacuating, true)
  assert.equal(upper.support, undefined)
  assert.throws(() => life.action(1, 'brake'), /abrigo/)
  life.tick(37)
  assert.equal(p.inside?.id, shelter.id)
  assert.ok(p.dust > 0)
  assert.equal(events.filter((e) => e.type === 'desabamento').length, 1)
  s.weather = 'Céu aberto'
  life.tick(6)
  assert.ok(!p.inside && !s.pilot.evacuating)
})

test('A previsão antecipa água e areia mesmo sob freio e interrompe o pulso', () => {
  for (const type of ['Tempestade de água', 'Tempestade de areia']) {
    const { life, s, p } = lab()
    s.climateAt = 40
    for (let i = 0; i < 20000 && forecast(s) !== type; i++) s.worldKey = 'clima/' + i
    assert.equal(forecast(s), type)
    assert.equal(instruments(s).eta, 40)
    life.action(1, 'pulse', { left: 95, right: 95 })
    life.tick(0.1)
    assert.ok(s.pilot.evacuating && p.crossing && !p.inside)
    life.tick(5)
    assert.ok(p.inside)
    assert.equal(s.weather, 'Céu aberto')
    assert.equal(p.left, 0)
  }
})

test('Rodas opostas giram no próprio eixo. Outro orbe não duplica a coleta nem controla o anfitrião', () => {
  const { life, s, p, tool } = lab()
  const start = { ...p }
  life.action(1, 'pulse', { left: -100, right: 100 })
  life.tick(0.8)
  assert.ok(dist(p, start) < 1e-6 && Math.abs(p.angle) > 0.01)
  assert.ok(p.spinL < 0 && p.spinR === -p.spinL)
  assert.ok(Object.keys(s.tracks).length > 1)
  const guest = life.join('credencial-ficticia')
  const item = s.items.find((o) => o.type === 'circuito')
  const code = 'segurar/v' + item.id
  Object.assign(guest.body, { x: 421, y: 116 })
  assert.ok(commands(guest).some((o) => o.code === code))
  tool(code)
  assert.throws(() => tool(code, undefined, guest), /alcance/)
  assert.equal(guest.body.items.length, 0)
  assert.throws(() => life.action(1, 'pause', {}, guest), /anfitrião/)
  for (const value of [life.view(true, guest), life.scene(guest)]) {
    const data = JSON.stringify(value)
    assert.ok(!data.includes(s.worldKey) && !data.includes(guest.identity))
  }
})

test('O scanner avança em páginas, omite o interior e não vaza os componentes aos modelos', () => {
  const { life, s, p } = lab()
  s.items = []
  s.seen = {}
  for (let n = 0; n < 24; n++) object(s, 'fio', p.x + 12 + n, p.y + 10, false, n % 8)
  const one = sense(s)
  assert.equal(one.objetos.length, 10)
  assert.match(one.visao.sinaisDifusos, /metal/)
  scanAgain(s)
  assert.ok(sense(s).objetos.every((it) => one.objetos.every((o) => o.sinal !== it.sinal)))
  s.items = []
  for (const dx of [10, 15]) for (const dy of [-3, 3]) object(s, 'peca', p.x + dx, p.y + dy)
  const [pile] = compact(s)
  assert.equal(pile.members.length, 4)
  pile.members[0].name = 'interior-sigiloso'
  s.lastLook = null
  look(s)
  scanAgain(s, 'v' + pile.id)
  assert.equal(s.seen[pile.id].leitura, 2)
  for (const data of [life.scene(), requestLanguage(s, 'teste', policy), requestDecision(s, true)]) {
    assert.doesNotMatch(JSON.stringify(data), /interior-sigiloso|members|worldKey/)
  }
  assert.throws(() => object(s, 'monte', p.x, p.y))
})

test('Rádio do explorador transmite terreno e uma fotografia feita durante o percurso', () => {
  const { s, p, life, tool, events } = lab()
  s.items = []
  p.items = ['fio', 'chapa', 'pilha', 'peca', 'circuito'].map((type) =>
    identify(s, { type, id: ++s.serial }, 2))
  tool('construir/controlador/L')
  tool('construir/explorador/L')
  const scout = p.items[0]
  assert.equal(scout.type, 'explorador')
  assert.equal(scout.volts, 3.7)
  assert.equal(p.bateria, undefined)
  tool('lancar/v' + scout.id, { degrees: 90, meters: 6, interval: 3, pattern: 'linha' })
  life.tick(5)
  const pictures = events.concat(life.pendingEvents).filter((o) => o.data.foto)
  assert.equal(pictures.length, 2)
  for (const { data } of pictures) {
    assert.match(data.foto, /^data:image\/png;base64,iVBOR/)
    assert.ok(data.report.ground)
  }
  assert.equal(s.items.filter((o) => o.id === scout.id).length, 1)
  assert.ok(s.items.find((o) => o.id === scout.id).wh < scout.wh)
})

test('A sonda abre um poço e uma derivação de galeria sem mover o painel', () => {
  const { s, p } = lab()
  s.items = []
  const origin = { ...p }, key = cell(p.x, p.y)
  s.dug[key] = true
  s.soil[key] = 'terra'
  tunnel(s, tunnelOptions(s)[0], noop)
  assert.equal(s.tunnels[key].shaft, true)
  for (const direction of ['L', 'voltar', 'S']) {
    const step = tunnelOptions(s).find((o) => o.direcao === direction)
    assert.ok(step)
    tunnel(s, step, noop)
  }
  assert.equal(Object.keys(s.tunnels).length, 3)
  assert.equal(dist(origin, p), 0)
})

test('A água escoa para jusante sem perda. O vento redistribui areia e reduz a captação', () => {
  const { s } = lab()
  const a = s.moisture[tile(412, 124)], i = indexAt(412, 124)
  const total = () => Object.values(s.moisture).flat().reduce((a, b) => a + b)
  a[i] = 9700
  const volume = total()
  runoff(s, 4)
  assert.equal(total(), volume)
  assert.ok(a[i] < 9700)
  s.weather = 'Tempestade de areia'
  sediment(s, sky(s), 100)
  assert.ok(Object.keys(s.drift).length)
  assert.equal(Object.values(s.drift).reduce((a, b) => a + b), 0)
  assert.ok(s.items.some((o) => o.sand >= 1))
  const clean = solar(s)
  s.body.dust = 0.6
  assert.ok(solar(s) < clean)
})

test('O percurso cruza uma aresta e preserva distância, rumo e endereço do chão', () => {
  const start = { x: SIDE / 2 - 5, y: 16 }
  const end = travel(start, 0.13, 16)
  assert.notEqual(face(start), face(end))
  assert.ok(Math.abs(distanceOnSphere(start, end) - 16) < 1e-6)
  assert.ok(Math.abs(bearing(start, end) - 0.13) < 1e-6)
  assert.equal(tile(start.x + 16, start.y), tile(end.x, end.y))
})

test('A amostra de superfície é escassa. O primeiro lote regional evita duplicatas', () => {
  const s = create(102)
  const lots = new Set()
  for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++)
    for (let i = 0; i < 6; i++) lots.add(JSON.stringify(partAt(s, x, y, i)))
  assert.equal(lots.size, 54)
  const found = []
  for (let i = 0; i < 40000; i++) {
    const hit = deposit(s, i, 18)
    if (hit) found.push(hit)
  }
  assert.ok(found.length > 0 && found.length < 80)
  assert.ok(found.filter((type) => type === 'platina').length < 10)
})

test('Missão v2 preserva carga, chave existente e camadas remanescentes em uma única migração', () => {
  const s = JSON.parse(JSON.stringify(create(204)))
  s.versaoMundo = 2
  s.body.bateria = 99
  s.body.items.push({ id: ++s.serial, type: 'pilha', carga: 32 })
  s.items.push({ id: ++s.serial, type: 'monte', x: 185, y: 161, camadas: 3 })
  const key = s.worldKey
  restoreEnvironment(s)
  assert.equal(s.worldKey, key)
  assert.equal(s.body.bateria, undefined)
  assert.equal(s.body.items[0].carga, 32)
  assert.equal(s.items.at(-1).members.length, 3)
  const saved = JSON.parse(JSON.stringify(s))
  restoreEnvironment(saved)
  assert.equal(saved.serial, s.serial)
})

test('Cada cliente recebe seu delta e recupera a cena completa depois de perder o cursor', () => {
  const push = streams(), value = { id: 1, body: { x: 10, note: 'teste' } }
  const a = push('state', 1, 0, value)
  value.body.x++
  delete value.body.note
  const b = push('state', 1, a.version, value)
  assert.deepEqual(b.edits, [[['body', 'note']], [['body', 'x'], 11]])
  assert.deepEqual(push('state', 2, b.version, value).snapshot, value)
  assert.deepEqual(push('state', 1, a.version, value).snapshot, value)
})

test('A cena separa o solo de jogadores distantes e compacta a chuva sem perder alterações locais', () => {
  const { life, s, p } = lab()
  const guest = life.join('teste')
  Object.assign(guest.body, { x: -1400, y: 215 })
  expand(guest)
  for (const body of [p, guest.body]) {
    const key = cell(body.x, body.y)
    s.soil[key] = 'terra'
    s.tracks[key] = { 0: 3 }
    s.drift[key] = -2
    s.wear[key] = 95
  }
  const here = life.scene(s, 'global'), far = life.scene(guest, 'visor')
  const remote = cell(guest.body.x, guest.body.y)
  assert.ok(here.tiles[tile(p.x, p.y)])
  assert.ok(!here.tiles[tile(guest.body.x, guest.body.y)])
  for (const field of ['soil', 'tracks', 'drift', 'wear']) {
    assert.equal(here[field][remote], undefined)
    assert.deepEqual(far[field][remote], s[field][remote])
    assert.equal(far[field][cell(p.x, p.y)], undefined)
  }
  const push = streams(), local = tile(p.x, p.y)
  const start = push('scene', 1, 0, here)
  s.moisture[tile(guest.body.x, guest.body.y)].fill(9000)
  s.tracks[remote][0]++
  const quiet = push('scene', 1, start.version, life.scene(s, 'global'))
  assert.deepEqual(quiet.edits, [])
  s.moisture[local][4]++
  const drop = push('scene', 1, quiet.version, life.scene(s, 'global'))
  assert.deepEqual(drop.edits, [[['moisture', local, 4], s.moisture[local][4]]])
  s.moisture[local].fill(7000)
  const rain = push('scene', 1, drop.version, life.scene(s, 'global'))
  assert.deepEqual(rain.edits, [[['moisture', local], s.moisture[local]]])
})

test('Sem navegador o servidor avança, descarrega e recupera a região mesmo com gravação pendente', async (t) => {
  const base = resolve(tmpdir()), directory = mkdtempSync(join(base, 'orbe-regiao-'))
  let service = await serve({ port: 0, directory, key: '' })
  t.after(async () => {
    await service.close()
    if (dirname(directory) === base && directory.startsWith(join(base, 'orbe-regiao-')))
      rmSync(directory, { recursive: true, force: true })
  })
  const { app } = service
  app.start()
  app.action(1, 'brake')
  const s = app.s
  await wait(250)
  assert.ok(s.t >= 0.1)
  const origin = { ...s.body }, key = cell(160, 171)
  s.tracks[key] = { 24: 27 }
  const before = altitude(s, 160, 171)
  const shape = s.items.find((o) => o.type === 'sucata')
  const away = () => {
    Object.assign(s.body, { x: 1200, y: 190 })
    expand(s)
    app.flush()
    assert.ok(!s.tracks[key])
  }
  away()
  Object.assign(s.body, origin)
  expand(s)
  assert.equal(altitude(s, 160, 171), before)
  away()
  s.weather = 'Tempestade de areia'
  sediment(s, sky(s), 50)
  await service.close()
  service = await serve({ port: 0, directory, key: '' })
  const restored = service.app.s
  const archive = service.app.archive
  const received = new Promise((resolve) => {
    const original = archive.receiveRegions
    archive.receiveRegions = (message) => {
      original(message)
      if (message.rows.some(([region]) => region === tile(origin.x, origin.y))) resolve()
    }
  })
  restored.preload({ x: origin.x + 3 * TILE, y: origin.y })
  await Promise.race([received, wait(2500, null, { ref: false }).then(() => assert.fail('Leitura antecipada ausente'))])
  assert.ok(!restored.tiles[tile(origin.x, origin.y)])
  Object.assign(restored.body, origin)
  expand(restored)
  assert.equal(restored.tracks[key][24], 27)
  assert.ok(restored.items.find((o) => o.id === shape.id).sand > 0)
  assert.equal(restored.items.filter((o) => o.id === shape.id).length, 1)
})
