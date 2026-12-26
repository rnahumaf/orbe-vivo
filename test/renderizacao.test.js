import test from 'node:test'
import assert from 'node:assert/strict'
import { create, look, object } from '../src/world.js'
import { act, advance } from '../src/body.js'
import { MeshBatch, material, medidasConteiner, VERTEX_STRIDE } from '../public/geometria.js'
import { buildWorldMeshes, emitirObjeto } from '../public/mesh3d.js'
import { robo3D } from '../public/robo3d.js'
import { paisagemLocal } from '../public/landscape.js'
import { createRealisticRenderer } from '../public/realistic.js'
import { DEFAULT_PITCH, rotateToView } from '../public/view.js'

function robo(s, fase = 0) {
  const lote = new MeshBatch()
  robo3D(lote, s, s.body, fase)
  return lote
}
function vertices(lote, filtro = () => true) {
  const resultado = []
  for (let i = 0; i < lote.count * VERTEX_STRIDE; i += VERTEX_STRIDE) {
    const v = lote.data.subarray(i, i + VERTEX_STRIDE)
    if (filtro(v)) resultado.push(v)
  }
  return resultado
}
const emissivo = (v) => Math.floor(v[12]) === material.luz

test('O robô se apoia no relevo. Os eixos giram independentemente e a mala acompanha o volume', () => {
  const s = create(20)
  Object.assign(s.body, { x: 0, y: 0, z: 7, angle: Math.PI / 2 })
  s.plan = { kind: 'deslocamento', points: [{ x: 0, y: 16 }], cursor: 0 }
  const parado = robo(s)
  assert.ok(parado.count > 0)
  assert.equal(parado.count % 3, 0)
  for (const v of vertices(parado)) {
    assert.ok(v.every(Number.isFinite))
    assert.ok(Math.abs(Math.hypot(v[3], v[4], v[5]) - 1) < 1e-5)
  }
  const rodas = (lote) => vertices(lote, (v) => Math.floor(v[12]) === material.borracha)
  const apoio = (lote) => Math.min(...rodas(lote).map((v) => v[2]))
  assert.ok(Math.abs(apoio(parado) - 7) < 0.05)
  s.body.spinL = 0.4
  assert.notDeepEqual(rodas(robo(s)), rodas(parado))
  assert.deepEqual(rodas(robo(s)).filter((v) => v[0] < 0), rodas(parado).filter((v) => v[0] < 0))
  const topoMala = (lote) => Math.max(...vertices(lote, (v) => v[1] < -4.97 && Math.abs(v[0]) < 3).map((v) => v[2]))
  s.body.items = Array.from({ length: 7 }, () => ({ type: 'sucata' }))
  assert.ok(topoMala(robo(s)) > topoMala(parado) + 1)
  s.body.bagWorn = false
  assert.equal(topoMala(robo(s)), -Infinity)
  const mesh = vertices(parado)
  const altura = Math.max(...mesh.map((v) => v[2])) - apoio(parado)
  const largura = 2 * Math.max(...rodas(parado).map((v) => v[0]))
  assert.ok(Math.abs(altura / 16 - 0.8) < 0.02)
  assert.ok(Math.abs(largura / 16 - 0.5) < 0.02)
})

test('As pinças trabalham viradas para o alvo. Os sensores se apagam no desligamento', () => {
  const s = create(23)
  Object.assign(s.body, { x: 0, y: 0 })
  const acesas = vertices(robo(s), emissivo)
  assert.ok(acesas.length > 0)
  s.body.items.push({ type: 'fio', pinca: 1 })
  assert.ok(vertices(robo(s)).length > vertices(robo(create(23))).length)
  s.body.items = []
  for (const kind of ['escavação', 'desmontagem']) {
    s.plan = { kind, ponto: { x: 16, y: 0 } }
    const alturaPincas = (t) => {
      s.t = t
      const pontas = vertices(robo(s), (v) => v[0] > 6.7)
      assert.ok(pontas.some((v) => v[1] < -3) && pontas.some((v) => v[1] > 3))
      return Math.min(...pontas.map((v) => v[2]))
    }
    assert.ok(alturaPincas(Math.PI / 12) < alturaPincas(Math.PI / 4) - 1)
  }
  s.plan = null
  s.body.desligado = true
  assert.equal(vertices(robo(s), emissivo).length, 0)
})

test('No contêiner o teto sai de cena e o robô cabe entre a carga, o piso e as paredes', () => {
  const s = create(37)
  s.items = []
  const abrigo = object(s, 'conteiner', 100, 180)
  const { piso, lateral, giro, altura } = medidasConteiner
  const limites = { x: 100, y: 140, width: 65, height: 65 }
  const teto = (aberto) => {
    const { lote } = buildWorldMeshes(s, limites, false, aberto)
    return Math.max(...vertices(lote).map((v) => v[2]))
  }
  assert.ok(teto() > altura)
  assert.equal(teto(abrigo.id), Math.fround(altura))
  const caixas = new MeshBatch()
  emitirObjeto(caixas, abrigo, { corte: true })
  const vazio = caixas.count
  abrigo.estoque = Array.from({ length: 24 }, () => ({ type: 'fio', id: ++s.serial }))
  caixas.reset()
  emitirObjeto(caixas, abrigo, { corte: true })
  const local = (v) => rotateToView(v[0] - abrigo.x, v[1] - abrigo.y, giro)
  const bordaCarga = Math.max(...vertices(caixas).slice(vazio).map((v) => local(v).x))
  assert.ok(Number.isFinite(bordaCarga))
  act(s, { ato: 'entrar', alvo: 'v' + abrigo.id }, () => {})
  assert.equal(s.plan.kind, 'passagem')
  advance(s, 6, () => {})
  assert.equal(s.body.inside.id, abrigo.id)
  assert.equal(teto(), Math.fround(altura))
  for (const t of [0, 0.4, 1.2]) {
    s.t = t
    for (const v of vertices(robo(s))) {
      const { x, y } = local(v)
      assert.ok(x > bordaCarga && x < medidasConteiner.frente - 0.6)
      assert.ok(Math.abs(y) < lateral - 0.6)
      assert.ok(v[2] >= piso && v[2] < altura - 0.27)
    }
  }
})

// Só a entrega dos pixels ao navegador é simulada. A rasterização e o teste de profundidade são os do app.
function tela(width, height) {
  const alvo = {
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData(imagem) { canvas.pixels = imagem.data.slice() },
  }
  const canvas = {
    width, height, dataset: {},
    getContext: (tipo) => tipo === '2d' ? { fillRect() {}, drawImage() {} } : null,
    ownerDocument: { createElement: () => ({ getContext: () => alvo }) },
    addEventListener() {},
  }
  return canvas
}

test('Sem WebGL2, só o robô oculto recebe hachuras. Uma peça mais próxima cobre a silhueta', () => {
  const canvas = tela(32, 32)
  const pintar = paisagemLocal(canvas)
  const fixos = new MeshBatch(), moveis = new MeshBatch()
  const placa = (lote, x, z, tinta) => lote.face([x, -6, z], [x + 10, -6, z], [x + 10, 6, z], [x, 6, z], tinta)
  placa(fixos, -10, 3, 0x101010)
  placa(fixos, 0, 3, 0x101010)
  placa(moveis, -10, 1, 0x00ff00)
  const quadro = {
    centro: { x: 0, y: 0 }, largura: 32, altura: 32, camera: [1, 0, 1, 0],
    atmosfera: { dia: 1, sol: [0, 0] }, inicioRobo: moveis.count,
  }
  placa(moveis, 0, 1, 0xff0000)
  pintar(quadro, fixos, moveis, true)
  const pixel = (x) => Array.from(canvas.pixels.slice((16 * 32 + x) * 4, (16 * 32 + x) * 4 + 4))
  const ambar = [255, 201, 79, 255]
  assert.notDeepEqual(pixel(9), ambar)
  assert.deepEqual(pixel(19), ambar)
  assert.notDeepEqual(pixel(22), ambar)
  placa(moveis, 0, 6, 0x00ff00)
  pintar(quadro, fixos, moveis, false)
  assert.ok(pixel(19)[1] > 200 && pixel(19)[0] === 0)
})

test('A rasterização local reutiliza o cenário, limpa rastros do robô e preserva as últimas observações na memória', () => {
  const s = create(49)
  s.items = []
  s.seen = {}
  s.lastLook = null
  const p = object(s, 'pilha', 182, 171)
  look(s)
  const canvas = tela(180, 142)
  const mapa = createRealisticRenderer(canvas)
  assert.equal(canvas.dataset.motor, 'local')
  const desenhar = (modo, dx = 0) =>
    mapa.draw(s, s, modo, s.body, 82, 65, { ...s.body, x: s.body.x + dx }, 0, 0, null, DEFAULT_PITCH)
  assert.equal(desenhar('global').meshRebuilt, true)
  const imagem = canvas.pixels
  assert.ok(new Set(new Uint32Array(imagem.buffer)).size > 20)
  assert.equal(desenhar('global', -16).meshRebuilt, false)
  assert.notDeepEqual(canvas.pixels, imagem)
  assert.equal(desenhar('global').meshRebuilt, false)
  assert.deepEqual(canvas.pixels, imagem)
  assert.equal(desenhar('known').meshRebuilt, true)
  const memoria = canvas.pixels
  s.items.length = 0
  s.changed = ++s.serial
  assert.equal(desenhar('known').meshRebuilt, true)
  assert.deepEqual(canvas.pixels, memoria)
  const inspecionar = (modo) => mapa.pick(p.x, p.y, s, s, modo, DEFAULT_PITCH, 0)
  assert.equal(inspecionar('known').id, p.id)
  assert.equal(inspecionar('global').id, undefined)
  desenhar('global')
  assert.notDeepEqual(canvas.pixels, imagem)
  canvas.width = 120
  desenhar('global')
  assert.equal(canvas.pixels.length, 120 * 142 * 4)
})
