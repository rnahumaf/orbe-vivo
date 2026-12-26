import test from 'node:test'
import assert from 'node:assert/strict'
import { camera } from '../public/camera.js'
import { createSoundscape } from '../public/audio.js'
import { surfaceElevation } from '../public/realistic.js'

function ambiente(t, valores) {
  for (const [nome, value] of Object.entries(valores)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, nome)
    Object.defineProperty(globalThis, nome, { value, configurable: true })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, nome, original)
      else delete globalThis[nome]
    })
  }
}

function amostra(t) {
  return {
    t, sceneId: 1, player: 1, clock: 36000, weather: 'Céu aberto', seed: 23,
    body: { x: 100, y: 100, z: 0, angle: 0, items: [], dust: 0, esforco: 0, left: 24, right: -24 },
    link: { signal: 'Conectado' }, acoustic: { speed: 0, gust: 4, soil: 'areia', wet: 0 },
  }
}

function navegador(t, platform = 'Win32') {
  let worker, next, unit = 0
  const eventos = {}, pedidos = [], apresentados = [], sensores = []
  const texturas = new Map()
  const dados = { copias: [], uploads: 0, sombras: 0, quadros: 0 }
  const vazio = () => {}
  const canvasGL = { addEventListener(tipo, fn) { eventos[tipo] = fn }, dataset: {}, getContext: () => gl }
  const gl = new Proxy({
    canvas: canvasGL, createProgram: () => ({}),
    TEXTURE0: 0, createTexture: () => ({}),
    activeTexture(value) { unit = value },
    bindTexture(_, texture) { texturas.set(unit, texture) },
    getProgramParameter: (_, param) => param === 'LINK_STATUS' || (param === 'ACTIVE_UNIFORMS' ? 1 : 0),
    getActiveUniform: () => ({ name: 'sensor' }), getUniformLocation: (_, key) => key,
    uniform3fv(key, value) { if (key === 'sensor') sensores.push(value) },
    checkFramebufferStatus: () => 'FRAMEBUFFER_COMPLETE',
    bufferData(_, data, kind) { if (kind === 'STREAM_DRAW') dados.uploads++ },
    clear(mask) { if (mask === 'DEPTH_BUFFER_BIT') dados.sombras++ },
    invalidateFramebuffer(_, attachments) {
      assert.deepEqual(attachments, ['DEPTH'])
      dados.quadros++
    },
  }, { get: (alvo, key) => alvo[key] ?? (/^[A-Z_0-9]+$/.test(key) ? key : vazio) })
  const ctx = new Proxy({
    measureText: (text) => ({ width: text.length * 6 }),
    drawImage(origin) {
      assert.equal(origin, canvasGL)
      dados.copias.push([origin.width, origin.height])
    },
  }, { get: (alvo, key) => alvo[key] ?? vazio })
  const canvas = ctx.canvas = {
    clientWidth: 390, clientHeight: 844, parentElement: { querySelector: () => canvasGL }, getContext: () => ctx,
  }
  ambiente(t, {
    window: globalThis, matchMedia: () => ({ matches: true }), devicePixelRatio: 2,
    orbeFrame(canvas, mode, dpi) { apresentados.push([canvas.width, canvas.height, mode, dpi]) },
    navigator: { platform, userAgent: 'iPhone AppleWebKit Mobile Safari' },
    document: { createElement: () => ({}), addEventListener: vazio },
    ResizeObserver: class { observe() {} }, Image: class { decode() { return Promise.resolve() } },
    Worker: class {
      constructor() { worker = this }
      postMessage(msg) { pedidos.push(msg) }
      terminate() {}
    },
    requestAnimationFrame(fn) { assert.equal(next, undefined); next = fn; return 1 },
    cancelAnimationFrame() { next = undefined },
  })
  function desenhar() {
    assert.equal(typeof next, 'function')
    const fn = next
    next = undefined
    fn()
  }
  function responder(pedido) {
    worker.onmessage({ data: { version: pedido.version, count: 0, piso: 0, rotores: [], pebbles: [], data: new Float32Array(0) } })
  }
  const view = camera(canvas)
  const estado = amostra(1)
  estado.team = [{ player: 2, x: 120, y: 100, body: { ...estado.body, x: 120 } }]
  const mapa = { id: 1, items: [], tiles: {} }
  view.update(mapa, estado, 'global', 1)
  return { view, estado, mapa, canvas, canvasGL, dados, pedidos, apresentados, sensores, texturas,
    eventos, responder, desenhar, ocioso: () => assert.equal(next, undefined) }
}

test('A decodificação dos materiais preserva as texturas de desenho e o mapa de sombras', async (t) => {
  const { texturas, view, mapa, estado, desenhar } = navegador(t)
  const antes = new Map(texturas)
  await Promise.resolve()
  assert.equal(texturas.size, antes.size + 1)
  for (const [index, texture] of antes) assert.equal(texturas.get(index), texture)
  texturas.clear()
  view.update(mapa, estado, 'global', 1)
  desenhar()
  assert.equal(texturas.size, 0)
})

test('WebKit agrupa o giro, reaproveita a sombra e compõe no canvas 2D após a rotação do aparelho', (t) => {
  const { view, estado, mapa, canvas, canvasGL, dados, desenhar, ocioso, pedidos, responder, apresentados } = navegador(t)
  ocioso()
  assert.equal(dados.uploads, 2)
  assert.equal(canvasGL.hidden, false)
  view.update(mapa, estado, 'global', 1, null, 0.005)
  view.update(mapa, estado, 'global', 1, null, 0.01)
  assert.equal(dados.quadros, 1)
  desenhar()
  assert.deepEqual(dados, { copias: [], uploads: 2, sombras: 1, quadros: 2 })
  view.setOverlay({ ponteiro: null })
  desenhar()
  assert.equal(dados.quadros, 2)
  view.setOverlay({ ponteiro: null })
  Object.assign(canvas, { clientWidth: 844, clientHeight: 390 })
  view.update(mapa, estado, 'global', 1, null, 0.01)
  desenhar()
  assert.equal(canvasGL.hidden, true)
  assert.deepEqual(dados, { copias: [[971, 448]], uploads: 2, sombras: 2, quadros: 3 })
  assert.equal(pedidos.length, 1)
  responder(pedidos[0])
  desenhar()
  assert.deepEqual(dados, { copias: [[971, 448], [971, 448]], uploads: 2, sombras: 3, quadros: 4 })
  assert.equal(apresentados.length, 4)
  assert.deepEqual(apresentados.at(-1), [971, 448, 'global', 1.15])
  const girado = { ...estado, paused: true, body: { ...estado.body, angle: 0.2 } }
  view.update(mapa, girado, 'global', 1, null, 0.01)
  desenhar()
  assert.equal(dados.uploads, 3)
  assert.equal(dados.sombras, 4)
  ocioso()
})

test('WebKit do Windows retoma a tela do rádio em retrato com a imagem composta', (t) => {
  const { view, estado, mapa, canvasGL, dados, desenhar } = navegador(t)
  document.body = { classList: { contains: (name) => name === 'cloud' } }
  view.update(mapa, estado, 'global', 1)
  desenhar()
  assert.equal(canvasGL.hidden, true)
  assert.deepEqual(dados.copias, [[448, 971]])
})

test('No iPhone a apresentação continua direta após girar e o HUD preserva a resolução sob carga', (t) => {
  let now = 0
  ambiente(t, { performance: { now: () => now } })
  const { view, estado, mapa, canvas, canvasGL, dados, desenhar, ocioso, apresentados } = navegador(t, 'iPhone')
  document.body = { classList: { contains: (name) => name === 'cloud' } }
  Object.assign(canvas, { clientWidth: 844, clientHeight: 390 })
  function quadro(ms) {
    view.update(mapa, estado, 'global', 1)
    now += ms
    desenhar()
  }
  quadro(16)
  assert.equal(canvasGL.hidden, false)
  assert.deepEqual(apresentados.at(-1), [971, 448, 'global', 1.15])
  for (let i = 0; i < 18; i++) quadro(50)
  assert.deepEqual(apresentados.at(-1), [633, 293, 'global', 0.75])
  assert.equal(canvas.width, 971)
  assert.equal(canvas.height, 448)
  for (let i = 0; i < 60; i++) quadro(16)
  assert.equal(apresentados.at(-1)[3], 0.75)
  now += 12000
  for (let i = 0; i < 19; i++) quadro(16)
  assert.equal(apresentados.at(-1)[3], 0.95)
  assert.equal(dados.copias.length, 0)
  ocioso()
})

test('Intervalos entre leituras de rádio e atrasos isolados não reduzem a resolução', (t) => {
  let now = 0
  ambiente(t, { performance: { now: () => now } })
  const { view, estado, mapa, apresentados, desenhar, ocioso } = navegador(t)
  for (let i = 0; i < 90; i++) {
    if (i < 40) now += 180
    view.update(mapa, estado, 'global', 1)
    now += i % 9 === 0 ? 160 : 16
    desenhar()
  }
  assert.ok(apresentados.every((frame) => frame[3] === 1.15))
  ocioso()
})

test('Uma troca rápida entre superfície e visor descarta respostas antigas e mantém a última cena até a nova chegar', (t) => {
  const { view, estado, mapa, dados, pedidos, desenhar, responder, ocioso } = navegador(t)
  const revisao = { ...mapa, known: { exemplo: true } }
  view.update(revisao, estado, 'global', 1)
  desenhar()
  ocioso()
  assert.equal(pedidos.length, 1)
  assert.ok(pedidos[0].version > 0)
  assert.deepEqual(pedidos[0].view.known, revisao.known)
  view.update(revisao, estado, 'visor', 1)
  assert.equal(dados.quadros, 2)
  responder(pedidos[0])
  ocioso()
  assert.equal(pedidos[1].view.visor, true)
  assert.equal(pedidos[1].view.known, undefined)
  view.update(revisao, estado, 'global', 1)
  responder(pedidos[1])
  ocioso()
  assert.equal(pedidos[2].view.visor, false)
  assert.deepEqual(pedidos[2].view.known, revisao.known)
  responder(pedidos[2])
  desenhar()
  assert.equal(dados.quadros, 3)
  view.update(revisao, estado, 'visor', 1)
  responder(pedidos[3])
  desenhar()
  assert.equal(dados.quadros, 4)
  ocioso()
})

test('A Memória usa o worker e só envia a janela do atlas quando ela muda', async (t) => {
  const { view, estado, mapa, pedidos, sensores, desenhar, responder, ocioso } = navegador(t)
  const known = { '12,12': { soil: 'areia', elevation: 0, umidade: 0.1, at: 1 } }
  const cena = { ...mapa, known, seen: {}, route: [1, 2], targets: [3] }
  const s = { ...estado, visionRadius: 41 }
  view.update(cena, s, 'known', 1)
  assert.equal(pedidos.length, 1)
  const pedido = pedidos[0]
  assert.equal(pedido.memory, true)
  assert.equal(pedido.view.visionRadius, 41)
  assert.equal(pedido.view.t, s.t)
  assert.equal(pedido.view.route, undefined)
  assert.equal(pedido.view.targets, undefined)
  assert.equal(pedido.view.body.items, undefined)
  assert.deepEqual(pedido.view.known, known)
  let lote
  ambiente(t, { self: { postMessage(dados) { lote = dados } } })
  await import('../public/mesh-worker.js')
  self.onmessage({ data: pedido })
  assert.ok(lote.count >= 6)
  const vertices = lote.count
  responder(pedido)
  desenhar()
  assert.deepEqual(sensores.at(-1), [100, 100, 41])
  view.update({ ...cena }, s, 'known', 1)
  desenhar()
  assert.equal(pedidos.length, 1)
  view.update(cena, s, 'known', 1, { x: 146, y: 100 })
  desenhar()
  assert.equal(pedidos.length, 2)
  assert.equal(Object.hasOwn(pedidos[1].view, 'known'), false)
  self.onmessage({ data: pedidos[1] })
  assert.equal(lote.count, vertices)
  responder(pedidos[1])
  desenhar()
  view.update({ ...cena, known: {} }, s, 'known', 1, { x: 146, y: 100 })
  desenhar()
  assert.equal(pedidos.length, 3)
  self.onmessage({ data: pedidos[2] })
  assert.equal(lote.count, 0)
  responder(pedidos[2])
  desenhar()
  ocioso()
})

test('O ponteiro fora do sensor consulta somente o relevo e os objetos já observados', (t) => {
  const { view, estado, mapa, desenhar } = navegador(t)
  const lembranca = { id: 5, type: 'conteiner', x: 180, y: 100, observedZ: 6 }
  const cena = {
    ...mapa, known: { '22,12': { soil: 'areia', umidade: 0.1, elevation: 6 } }, seen: { 5: lembranca },
    tiles: { '3,1': true }, items: [{ ...lembranca, x: 310, estoque: [{}] }],
  }
  view.update(cena, estado, 'global', 1)
  desenhar()
  assert.equal(surfaceElevation(cena, estado, 'global', lembranca), 6)
  assert.equal(view.pick(180, 100).id, 5)
  assert.equal(view.pick(180, 100).enterable, false)
  assert.equal(view.pick(310, 100), null)
})

test('Ao mudar de região a origem do sensor acompanha a malha e os pares fora de alcance não voltam à GPU', (t) => {
  const { view, estado, mapa, sensores, pedidos, desenhar, responder, dados, ocioso } = navegador(t)
  const s = { ...estado, t: 2, body: { ...estado.body, x: 1132, y: 1550 } }
  s.team = [{ player: 2, x: 1208, y: 1550, body: { ...s.body, x: 1208 } }]
  view.update(mapa, s, 'global', 1)
  desenhar()
  assert.deepEqual(pedidos[0].origin, { x: 1024, y: 1536 })
  assert.equal(dados.quadros, 1)
  responder(pedidos[0])
  desenhar()
  assert.deepEqual(sensores.at(-1), [108, 14, 66])
  assert.equal(dados.uploads, 3)
  ocioso()
})

test('A câmera espera a restauração do WebGL e preserva a última dimensão durante um redimensionamento vazio', (t) => {
  const { view, estado, mapa, dados, canvas, eventos, desenhar, ocioso } = navegador(t)
  canvas.clientHeight = 0
  view.update(mapa, estado, 'global', 1)
  desenhar()
  assert.equal(canvas.height, 971)
  canvas.clientHeight = 844
  eventos.webglcontextlost({ preventDefault() {} })
  view.update(mapa, estado, 'global', 1)
  desenhar()
  assert.equal(dados.quadros, 1)
  ocioso()
  eventos.webglcontextrestored()
  desenhar()
  assert.equal(dados.quadros, 2)
  assert.equal(dados.sombras, 2)
  ocioso()
})

test('A fala já opaca aguarda o início do desaparecimento sem redesenhar a cena imóvel', (t) => {
  let now = 1000
  ambiente(t, { performance: { now: () => now } })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { view, dados, desenhar, ocioso } = navegador(t)
  view.setOverlay({ whisper: { at: 0, text: 'Olá.' } })
  desenhar()
  ocioso()
  now = 7000
  t.mock.timers.tick(6000)
  desenhar()
  now = 8500
  desenhar()
  ocioso()
  assert.equal(dados.quadros, 4)
  assert.equal(dados.sombras, 1)
})

test('Web Audio distingue giro, impacto, pausa e retomada sem repetir um efeito antigo', async (t) => {
  const nodes = []
  const parametro = () => ({ changes: [], setTargetAtTime(value) { this.changes.push(value) } })
  class Context {
    createDynamicsCompressor() { return { connect() {} } }
    createGain() { return { gain: parametro(), connect() {} } }
    createBufferSource() {
      const node = {
        playbackRate: parametro(),
        connect(dest) { this.gain = dest.gain; return dest },
        start(_, at) { this.at = at },
        stop() { this.stopped = true },
      }
      nodes.push(node)
      return node
    }
    decodeAudioData() { return {} }
    resume() {}
    suspend() {}
  }
  ambiente(t, { AudioContext: Context, fetch: async () => ({ arrayBuffer: () => new ArrayBuffer(0) }) })
  const sound = createSoundscape()
  sound.toggle()
  await new Promise((resolve) => setImmediate(resolve))
  const update = (s) => sound.update(s, s.body)
  update(amostra(1))
  const motor = nodes.find((n) => n.loopStart === 0)
  assert.deepEqual(motor.gain.changes, [0.16])
  const batida = amostra(2)
  batida.body.impactAt = 1.8
  update(batida)
  update(batida)
  assert.deepEqual(motor.gain.changes, [0.16])
  assert.equal(nodes.filter((n) => n.at === 37.9).length, 1)
  update({ ...batida, paused: true })
  assert.ok(nodes.every((n) => n.stopped))
  update(batida)
  assert.ok(nodes.some((n) => !n.stopped && n.loopStart === 0))
  assert.equal(nodes.filter((n) => n.at === 37.9).length, 1)
  sound.toggle()
  assert.ok(nodes.every((n) => n.stopped))
})

test('O canal único volta a tocar o motor na mesma amostra e ignora impactos anteriores à reconexão', (t) => {
  const inicios = []
  let audio
  ambiente(t, {
    AudioContext: undefined, webkitAudioContext: undefined,
    Audio: class {
      constructor() { audio = this }
      play() { inicios.push(this.currentTime); return Promise.resolve() }
      pause() {}
    },
  })
  const sound = createSoundscape()
  sound.toggle()
  audio.currentTime = 33.6
  audio.ontimeupdate()
  sound.update(amostra(1))
  sound.update({ ...amostra(1), paused: true })
  sound.update(amostra(1))
  sound.update({ ...amostra(2), link: { signal: 'Sinal interrompido' } })
  const volta = amostra(3)
  volta.body.impactAt = 2.5
  sound.update(volta)
  sound.silence()
  assert.deepEqual(inicios, [30.85, 0, 0, 0])
})
