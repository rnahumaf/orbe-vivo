import test from 'node:test'
import assert from 'node:assert/strict'
import { camera } from '../public/camera.js'
import { createSoundscape } from '../public/audio.js'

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

test('WebKit mantém a cópia após girar, reutiliza a pose e espera o worker sem redesenhar', (t) => {
  let worker, next, uploads = 0
  const copias = []
  const vazio = () => {}
  const canvasGL = { addEventListener: vazio, dataset: {}, getContext: () => gl }
  const gl = new Proxy({
    canvas: canvasGL, getShaderParameter: () => true,
    getProgramParameter: (_, param) => param === 'LINK_STATUS',
    checkFramebufferStatus: () => 'FRAMEBUFFER_COMPLETE',
    bufferData(_, data, kind) { if (kind === 'STREAM_DRAW') uploads++ },
    invalidateFramebuffer(_, attachments) { assert.deepEqual(attachments, ['DEPTH']) },
  }, { get: (alvo, key) => alvo[key] ?? (/^[A-Z_0-9]+$/.test(key) ? key : vazio) })
  const ctx = new Proxy({
    drawImage(origin) {
      assert.equal(origin, canvasGL)
      copias.push([origin.width, origin.height])
    },
  }, { get: (alvo, key) => alvo[key] ?? vazio })
  const canvas = ctx.canvas = {
    clientWidth: 390, clientHeight: 844, parentElement: { querySelector: () => canvasGL }, getContext: () => ctx,
  }
  ambiente(t, {
    window: globalThis, matchMedia: () => ({ matches: true }), devicePixelRatio: 2,
    navigator: { userAgent: 'AppleWebKit Mobile Safari' },
    document: { createElement: () => ({}), addEventListener: vazio },
    ResizeObserver: class { observe() {} }, Image: class { decode() { return Promise.resolve() } },
    Worker: class {
      constructor() { worker = this }
      postMessage(msg) { this.version = msg.version }
    },
    requestAnimationFrame(fn) { next = fn; return 1 },
  })
  const view = camera(canvas)
  const estado = amostra(1)
  estado.team = [{ player: 2, x: 120, y: 100, body: { ...estado.body, x: 120 } }]
  const mapa = { id: 1, items: [], tiles: {} }
  view.update(mapa, estado, 'global', 1)
  assert.equal(next, undefined)
  assert.equal(uploads, 2)
  view.update(mapa, estado, 'global', 1, null, 0.01)
  assert.equal(uploads, 2)
  Object.assign(canvas, { clientWidth: 844, clientHeight: 390 })
  view.update(mapa, estado, 'global', 1, null, 0.01)
  assert.equal(canvasGL.hidden, true)
  assert.deepEqual(copias, [[448, 971], [448, 971], [971, 448]])
  assert.equal(uploads, 3)
  const revisao = { ...mapa }
  view.update(revisao, estado, 'global', 1, null, 0.01)
  assert.equal(next, undefined)
  assert.ok(worker.version > 0)
  worker.onmessage({ data: { version: worker.version, count: 0, piso: 0, rotores: [], pebbles: [] } })
  assert.equal(typeof next, 'function')
  next()
  assert.equal(copias.length, 5)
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
