import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { act, advance } from '../src/body.js'
import { create, ecology, object, sense } from '../src/world.js'
import { requestDecision, requestLanguage, selectDecision } from '../src/mind.js'
import { updateGround } from '../src/hydrology.js'
import { canalFlow, moisture, terrain } from '../public/soil.js'
import { exposure, sky, surfaceHeat } from '../public/environment.js'
import { cell, dist, stream } from '../public/land.js'
import { render } from '../public/pixels.js'
import { OrbeMotion } from '../public/pose.js'
import { buildAtlas } from '../public/atlas.js'
import { BUILDING_ARCH, HOUSE_ARCH, SHOP_ARCH } from '../public/city.js'
import { ORBE_FS } from '../public/shaders.js'
import { Archive } from '../src/archive.js'
import { Life } from '../src/life.js'

const noop = () => {}

function empty(seed = 88) {
  const s = create(seed)
  s.items = []
  s.fauna = []
  s.climateAt = 1e6
  s.organicAt = 1e6
  return s
}

function decide(s, overrides = {}, compact = true) {
  const req = requestDecision(s, compact)
  const answers = {}
  for (const [key, q] of Object.entries(req.body.questions)) {
    if (q.type === 'choice') {
      const keys = Object.keys(q.criteria)
      assert.ok(keys.length >= 2, key)
      answers[key] = { choice: overrides[key] ?? keys[0] }
    } else answers[key] = { noul: 0.1 }
  }
  return selectDecision(req, answers)
}

test('A consciência recebe objetivo criativo para alegrar a pessoa e novas ações válidas no Jev', () => {
  const s = empty()
  const req = requestDecision(s)
  const text = JSON.parse(req.body.state[0])
  assert.match(text.origem, /deixar a pessoa que acompanha você feliz/)
  assert.match(text.origem, /labirintos/)
  assert.match(text.origem, /desviar a água do rio/)
  assert.match(text.origem, /carinho e cócegas/)
  assert.ok(req.body.questions.ato.criteria.canal)
  assert.ok(req.body.questions.ato.criteria.brincar)
  assert.ok(req.body.questions.gesto.criteria.pirueta)
  assert.ok(req.body.questions.tema.criteria.surpresa)
  assert.ok(req.body.questions.tema.criteria.jogo)
  assert.ok(req.body.questions.intencao.criteria.brincar)

  const playDecision = decide(s, { ato: 'brincar', gesto: 'desafio' })
  assert.equal(playDecision.ato, 'brincar')
  assert.equal(playDecision.gesto, 'desafio')

  s.pending = { decision: { ato: 'planejar', tema: 'surpresa' }, context: text.agora }
  const lang = requestLanguage(s, 'openai/gpt-6-luna')
  assert.match(lang.body.instructions, /surpreender e alegrar a pessoa/)
})

test('O organismo pode posicionar objetos específicos em direções precisas para formar arranjos', () => {
  const s = empty()
  const f1 = object(s, 'fruto', 165, 171)
  const f2 = object(s, 'erva', 155, 171)
  act(s, { ato: 'guardar', alvo: 'v' + f1.id }, noop)
  act(s, { ato: 'guardar', alvo: 'v' + f2.id }, noop)
  assert.equal(s.body.items.length, 2)

  const d1 = decide(s, { ato: 'soltar', item_soltar: 'v' + f2.id, direcao: 'N' })
  assert.equal(d1.peca, 'v' + f2.id)
  assert.equal(d1.direcao, 'N')
  act(s, d1, noop)
  const placedNorth = s.items.find((o) => o.id === f2.id)
  assert.ok(placedNorth && placedNorth.y < s.body.y - 10)
  assert.equal(placedNorth.placed, true)

  const d2 = decide(s, { ato: 'soltar', direcao: 'S' })
  assert.equal(d2.peca, 'v' + f1.id)
  act(s, d2, noop)
  const placedSouth = s.items.find((o) => o.id === f1.id)
  assert.ok(placedSouth && placedSouth.y > s.body.y + 10)
})

test('O organismo constrói muretas para labirintos e uma casa artesanal com dois materiais', () => {
  const s = empty()
  const p1 = object(s, 'pedra', 166, 171)
  p1.size = 5
  const p2 = object(s, 'tabua_madeira', 154, 171)
  const p3 = object(s, 'pedra', 160, 180)
  p3.size = 5
  for (const o of [p1, p2, p3]) act(s, { ato: 'guardar', alvo: 'v' + o.id }, noop)
  assert.equal(s.body.items.length, 3)

  const req = requestDecision(s)
  assert.ok(req.body.questions.obra.criteria.casa)
  assert.ok(req.body.questions.obra.criteria.mureta)
  assert.ok(req.body.questions.obra.criteria.abrigo)

  const dWall = decide(s, { ato: 'construir', obra: 'mureta', direcao: 'O', peca: 'v' + p1.id })
  act(s, dWall, noop)
  assert.equal(s.items.filter((o) => o.type === 'mureta').length, 1)
  assert.equal(s.body.items.length, 2)

  const dHouse = decide(s, { ato: 'construir', obra: 'casa', direcao: 'L', peca: 'v' + p2.id })
  assert.equal(dHouse.obra, 'casa')
  act(s, dHouse, noop)
  const house = s.items.find((o) => o.type === 'casa')
  assert.ok(house && house.crafted)
  assert.equal(s.body.items.length, 0)
  assert.equal(s.roofs.length, 1)
  assert.ok(dist(house, s.body) >= 22)
  assert.equal(exposure(sky(s), house), 'sombra')
})

test('Escavar canais desvia água do rio, irriga plantações próximas e aparece nas camadas sensoriais', () => {
  const s = empty()
  const rx = 140
  const riverY = Math.round(stream(rx, s.seed))
  // Comece na margem sul do rio e cave um canal estendendo para o sul
  s.body.x = rx
  s.body.y = riverY + s.level + 6

  act(s, { ato: 'canal', direcao: 'N' }, noop)
  advance(s, 5, noop)
  const firstKey = Object.keys(s.soil).find((k) => s.soil[k] === 'canal')
  assert.ok(firstKey)
  assert.ok(canalFlow(s).has(firstKey))
  const [fcx, fcy] = firstKey.split(',').map(Number)
  const canalX = fcx * 8 + 4,
    canalY = fcy * 8 + 4
  assert.equal(terrain(s, canalX, canalY), 'canal')
  assert.equal(surfaceHeat(sky(s), canalX, canalY, 'canal', 1), surfaceHeat(sky(s), rx, riverY, 'rio', 1))

  // Prolongue o canal mais para o sul
  s.soil[cell(rx, riverY + s.level + 12)] = 'canal'
  s.soil[cell(rx, riverY + s.level + 20)] = 'canal'
  const extendedKey = cell(rx, riverY + s.level + 20)
  assert.ok(canalFlow(s).has(extendedKey))

  // Compare umidade de solo irrigado pelo canal com solo seco distante sob sol
  const farmX = rx + 8,
    farmY = riverY + s.level + 20
  const dryX = rx + 80,
    dryY = riverY + s.level + 20
  s.clock = 43200
  for (let i = 0; i < 60; i++) {
    s.t += 4
    s.clock += 4
    updateGround(s)
  }
  assert.ok(moisture(s, farmX, farmY) > moisture(s, dryX, dryY))
  assert.equal(moisture(s, rx, riverY + s.level + 20), 1)

  // Broto em solo irrigado por canal brota mais cedo (após 120s em vez de 300s)
  const sprout = object(s, 'broto', farmX, farmY)
  sprout.born = s.t
  s.organicAt = s.t
  let grew = false
  for (let i = 1; i <= 50 && !grew; i++) {
    s.t += 60
    ecology(s, noop)
    if (sprout.type === 'arvore') grew = true
  }
  assert.ok(grew)

  // Camada sensorial de terreno renderiza sem erro
  const img = render(s, 'terreno', 160, 144)
  assert.equal(img.data.length, 160 * 144 * 4)
})

test('Carinho, cócegas, alimentação e brincadeiras elevam alegria, afeto e entram no diário', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'orbe-care-'))
  const archive = new Archive(dir)
  t.after(() => {
    archive.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const life = new Life(archive, async () => ({}), 'test-key')
  await life.connect()
  const id = life.start()
  life.s.items = []
  const joy0 = life.s.joy

  // Carinho
  life.action(id, 'care', { kind: 'carinho' })
  assert.ok(life.s.joy > joy0)
  assert.equal(life.view().care.kind, 'carinho')
  assert.equal(sense(life.s).corpo.afetoRecente, 'carinho')
  assert.ok(sense(life.s).tato.some((line) => /Carinho/.test(line)))

  // Cócegas
  const joy1 = life.s.joy
  const effort1 = life.s.body.effort
  life.action(id, 'care', { kind: 'cocegas' })
  assert.ok(life.s.joy > joy1)
  assert.ok(life.s.body.effort > effort1)
  assert.equal(life.view().care.kind, 'cocegas')

  // Alimentar e comer fruto presenteado
  life.s.body.reserve = 50
  life.action(id, 'care', { kind: 'alimentar' })
  const gifted = life.s.items.find((o) => o.type === 'fruto' && o.gifted)
  assert.ok(gifted)
  assert.ok(sense(life.s).objetos.some((o) => o.detalhe?.includes('presente da pessoa')))
  act(life.s, { ato: 'comer', alvo: 'v' + gifted.id }, life.emit)
  assert.ok(life.s.body.reserve > 50)
  assert.match(life.s.lastTouch, /presente da pessoa/)

  // Brincar
  act(life.s, { ato: 'brincar', gesto: 'pirueta' }, life.emit)
  assert.equal(life.view().status, 'Brincando')
  assert.equal(life.view().care.kind, 'brincar')
  life.flush()

  // Eventos aparecem na aba Conversa do diário
  const chat = life.journal(id, undefined, 'conversa')
  const types = new Set(chat.rows.map((r) => r.tipo))
  assert.ok(types.has('carinho'))
  assert.ok(types.has('cocegas'))
  assert.ok(types.has('alimento'))
  assert.ok(types.has('brincadeira'))
})

test('OrbeMotion reage a carinho, cócegas e piruetas preservando pausa determinística', () => {
  const pose = new OrbeMotion()
  const base = { seed: 52, t: 10, joy: 0.8, rhythm: { pulse: 74, breaths: 22 }, care: { kind: 'carinho', until: 15 } }
  const body = { x: 160, y: 171, effort: 0 }
  for (let i = 0; i < 10; i++) pose.frame(base, body, 0.05, 0)
  assert.ok(pose.pet > 0.5 && pose.happy > 0.5 && pose.sx > pose.sy)

  const frozen = structuredClone(pose)
  pose.frame(base, body, 0, 0)
  assert.deepEqual(structuredClone(pose), frozen)

  const tickle = { ...base, care: { kind: 'cocegas', until: 15 } }
  for (let i = 0; i < 10; i++) pose.frame(tickle, body, 0.05, 0)
  assert.ok(pose.tickle > 0.5)

  const play = { ...base, care: { kind: 'brincar', gesture: 'pirueta', until: 15 } }
  const rotBefore = new Float32Array(pose.rotation)
  for (let i = 0; i < 10; i++) pose.frame(play, body, 0.05, 0)
  assert.ok(pose.play > 0.5)
  assert.notDeepEqual(pose.rotation, rotBefore)
})

test('O Orbe tem largura menor que uma porta humana e casas/prédios têm variedade orgânica', () => {
  // Verifica que o diâmetro do Orbe no shader é compatível com portas humanas (>= 8,8 px)
  const radMatch = ORBE_FS.match(/vec2 rad = vec2\(([0-9.]+),\s*([0-9.]+)\)/)
  assert.ok(radMatch)
  const orbeDiameter = Number(radMatch[1]) * 2
  const minHumanDoorWorldPx = 38 / 4.2
  assert.ok(orbeDiameter < minHumanDoorWorldPx, `Orbe (${orbeDiameter}) deve ser menor que porta (${minHumanDoorWorldPx})`)

  // Verifica empacotamento completo e dimensões variadas de casas, prédios e comércios no atlas
  const atlas = buildAtlas()
  const houseSizes = new Set()
  for (let v = 0; v < HOUSE_ARCH.length; v++) {
    const sp = atlas.sprites.get(`casa:${v}`)
    assert.ok(sp, `casa:${v} deve estar no atlas`)
    houseSizes.add(`${Math.round(sp.worldW)}x${Math.round(sp.worldH)}`)
  }
  assert.ok(houseSizes.size >= 8)

  const buildingSizes = new Set()
  for (let v = 0; v < BUILDING_ARCH.length; v++) {
    const sp = atlas.sprites.get(`predio:${v}`)
    assert.ok(sp, `predio:${v} deve estar no atlas`)
    buildingSizes.add(`${Math.round(sp.worldW)}x${Math.round(sp.worldH)}`)
  }
  assert.ok(buildingSizes.size >= 6)

  for (const kind of ['loja', 'farmacia']) {
    for (let v = 0; v < SHOP_ARCH[kind].length; v++) {
      assert.ok(atlas.sprites.get(`${kind}:${v}`), `${kind}:${v} deve estar no atlas`)
    }
  }

  // Verifica variedade orgânica de variantes, escalas e raios gerados no mundo real
  const s = create(52)
  const homes = s.items.filter((o) => o.type === 'casa')
  const towers = s.items.filter((o) => o.type === 'predio')
  assert.ok(new Set(homes.map((o) => o.variant)).size >= 3)
  assert.ok(new Set(towers.map((o) => o.variant)).size >= 3)
  assert.ok(new Set([...homes, ...towers].map((o) => o.radius)).size >= 4)
})
