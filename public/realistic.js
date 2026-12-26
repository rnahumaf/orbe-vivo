import { gravel } from './gravel.js'
import { alcanceVisual, cell, clamp, dist, label, LIMITE_DEPOSITO, radius, relevo, tile, vivo } from './land.js'
import { sky } from './environment.js'
import { moisture, terrain } from './soil.js'
import { appearance, faseVegetal } from './nature.js'
import { loadGroundMaterials } from './materials.js'
import { buildWorldMeshes, emitirObjeto, MeshBatch, rememberedCell, VERTEX_STRIDE, visibleObjects } from './mesh3d.js'
import { altitude, contact, heightAt } from './relief.js'
import { Montagem } from './geometria.js'
import { headTurn, robo3D } from './robo3d.js'
import { medidasConteiner } from './geometria.js'
import { focal, project3D, viewBounds3D } from './view.js'
import { CEU_FS, CEU_VS, MESH3D_FS, MESH3D_VS, SOMBRA_FS, SOMBRA_VS } from './shaders.js'
import { paisagemLocal } from './landscape.js'

function programa(gl, vs, fs) {
  const p = gl.createProgram()
  for (const [tipo, fonte] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const shader = gl.createShader(tipo)
    gl.shaderSource(shader, fonte)
    gl.compileShader(shader)
    gl.attachShader(p, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(p)
  return p
}
function uniformes(gl, p) {
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getAttachedShaders(p).map((shader) => gl.getShaderInfoLog(shader)).join('\n')
    throw new Error(gl.getProgramInfoLog(p) + '\n' + log)
  }
  const u = {}
  const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS)
  for (let i = 0; i < count; i++) {
    const { name } = gl.getActiveUniform(p, i)
    u[name] = gl.getUniformLocation(p, name)
  }
  return { p, u }
}
function malha(gl, dinamica, instanciar = false) {
  const vao = gl.createVertexArray(), vbo = gl.createBuffer()
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
  let inicio = 0, vertices = 0
  for (const [i, n] of [3, 3, 2, 4, 1].entries()) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, n, gl.FLOAT, false, VERTEX_STRIDE * 4, inicio * 4)
    inicio += n
  }
  let instancias, quantidade = 0
  if (instanciar) {
    instancias = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, instancias)
    gl.enableVertexAttribArray(5)
    gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 16, 0)
    gl.vertexAttribDivisor(5, 1)
  }
  return {
    distribuir(pontos) {
      quantidade = pontos.length / 4
      if (!quantidade) return
      gl.bindBuffer(gl.ARRAY_BUFFER, instancias)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pontos), gl.DYNAMIC_DRAW)
    },
    carregar(lote) {
      vertices = lote.count
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
      if (vertices) gl.bufferData(gl.ARRAY_BUFFER, lote.data, dinamica ? gl.STREAM_DRAW : gl.STATIC_DRAW, 0, vertices * VERTEX_STRIDE)
    },
    desenhar(inicio = 0, fim = vertices) {
      if (fim <= inicio || (instanciar && !quantidade)) return
      gl.bindVertexArray(vao)
      if (instanciar) gl.drawArraysInstanced(gl.TRIANGLES, 0, vertices, quantidade)
      else gl.drawArrays(gl.TRIANGLES, inicio, fim - inicio)
    },
  }
}

function paisagemGL(gl) {
  // Enfileire todos os programas antes da primeira consulta que espera
  // pela compilação. O céu do visor fica pronto junto com a superfície.
  const programas = [programa(gl, CEU_VS, CEU_FS), programa(gl, MESH3D_VS, MESH3D_FS), programa(gl, SOMBRA_VS, SOMBRA_FS)]
  const fixos = malha(gl, false), moveis = malha(gl, true)
  const grupo = malha(gl, true)
  const pedras = malha(gl, false, true)
  pedras.carregar(gravel())
  const [sky, cena, sombra] = programas.map((p) => uniformes(gl, p))
  const texturas = loadGroundMaterials(gl)
  const mapa = gl.createFramebuffer(), profundidade = gl.createTexture()
  texturas.push({ uniform: 'profundidade', texture: profundidade })
  const lado = globalThis.matchMedia?.('(pointer: coarse)').matches ? 768 : 1536
  gl.bindTexture(gl.TEXTURE_2D, profundidade)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, lado, lado)
  for (const parametro of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, parametro, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL)
  gl.bindFramebuffer(gl.FRAMEBUFFER, mapa)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, profundidade, 0)
  gl.drawBuffers([gl.NONE])
  gl.readBuffer(gl.NONE)
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
    throw new Error('Mapa de sombras indisponível.')
  gl.enable(gl.DEPTH_TEST)
  gl.depthFunc(gl.LEQUAL)
  gl.clearColor(0.07, 0.12, 0.14, 1)
  gl.useProgram(cena.p)
  for (const [i, { uniform, texture }] of texturas.entries()) {
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.uniform1i(cena.u[uniform], i)
  }
  // A decodificação assíncrona envia os pixels pela unidade livre.
  // As unidades usadas no desenho continuam ligadas às mesmas texturas.
  gl.activeTexture(gl.TEXTURE0 + texturas.length)
  let ultimaSombra
  return (quadro, estaticos, dinamicos, mudou) => {
    const { centro, largura, altura, camera, atmosfera: a, memoria, piso } = quadro
    if (mudou) {
      fixos.carregar(estaticos)
      pedras.distribuir(estaticos.pebbles)
    }
    if (quadro.peers.changed) grupo.carregar(quadro.peers.batch)
    if (quadro.moveisMudaram) moveis.carregar(dinamicos)
    const alcance = quadro.lente[2] ? Math.hypot(largura, altura / camera[2]) / 2 + 39 : 195
    // O giro em torno do mesmo ponto não altera a projeção do sol.
    // Refaça a sombra também no quadro que conclui uma interpolação.
    const projecao = [centro.x, centro.y, alcance, ...a.sol, dinamicos.count, quadro.peers.batch.count]
    const refazer = mudou || (quadro.moveisMudaram && dinamicos.count > 0) ||
      (quadro.peers.changed && quadro.peers.batch.count > 0) || quadro.peers.active ||
      !ultimaSombra || projecao.some((v, i) => v !== ultimaSombra[i])
    ultimaSombra = quadro.peers.active ? null : projecao
    for (const { p, u } of refazer ? [sombra, cena] : [cena]) {
      gl.useProgram(p)
      gl.uniform2f(u.centro, centro.x, centro.y)
      gl.uniform2fv(u.sol, a.sol)
      gl.uniform1f(u.alcance, alcance)
      const sombras = p === sombra.p
      if (sombras) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, mapa)
        gl.viewport(0, 0, lado, lado)
        gl.clear(gl.DEPTH_BUFFER_BIT)
      } else {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.viewport(0, 0, gl.canvas.width, gl.canvas.height)
        gl.clearColor(...a.atmosfera, 1)
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
        gl.uniform2f(u.tamanho, largura, altura)
        gl.uniform2f(u.tela, gl.canvas.width, gl.canvas.height)
        gl.uniform4fv(u.camera, camera)
        gl.uniform3fv(u.lente, quadro.lente)
        gl.uniform3fv(u.sensor, quadro.sensor)
        gl.uniform3fv(u.luz, a.luz)
        gl.uniform3fv(u.atmosfera, a.atmosfera)
        gl.uniform1f(u.dia, a.dia)
        gl.uniform1f(u.neblina, a.neblina)
        gl.uniform1f(u.memoria, memoria ? 1 : 0)
      }
      fixos.desenhar(sombras ? piso : 0)
      pedras.desenhar()
      for (const peer of quadro.peers.members) {
        const { x, y, z, angle } = peer.pose
        const target = peer.target
        gl.uniform3f(u.eixo, target.x - quadro.origin.x, target.y - quadro.origin.y, angle - target.angle)
        gl.uniform3f(u.deslocamento, x - target.x, y - target.y, z - target.z)
        grupo.desenhar(peer.start, peer.end)
      }
      if (quadro.peers.members.length) {
        gl.uniform3f(u.eixo, 0, 0, 0)
        gl.uniform3f(u.deslocamento, 0, 0, 0)
      }
      if (!sombras && quadro.inicioRobo < dinamicos.count) {
        // Só os fragmentos do robô atrás do cenário recebem a hachura.
        gl.depthFunc(gl.GREATER)
        gl.depthMask(false)
        gl.uniform1i(u.silhueta, 1)
        moveis.desenhar(quadro.inicioRobo)
        gl.uniform1i(u.silhueta, 0)
        gl.depthMask(true)
        gl.depthFunc(gl.LEQUAL)
      }
      moveis.desenhar()
      if (!sombras && quadro.lente[2] === 0) {
        gl.useProgram(sky.p)
        gl.bindVertexArray(null)
        gl.uniform4fv(sky.u.camera, camera)
        gl.uniform2fv(sky.u.sol, a.sol)
        gl.uniform3fv(sky.u.atmosfera, a.atmosfera)
        gl.uniform1f(sky.u.dia, a.dia)
        gl.uniform1f(sky.u.neblina, a.neblina)
        gl.uniform1f(sky.u.aspecto, altura / largura)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }
    }
    // A composição no WebKit lê só a cor. A profundidade da tela é
    // descartável, ao contrário da textura do mapa de sombras.
    gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH])
  }
}

export function atmosfera(s) {
  const ceu = sky(s)
  const hora = (s.clock / 3600) % 24
  const dia = clamp(ceu.sol * 3, 0, 1) * (0.4 + 0.6 * ceu.luz)
  const po = s.weather === 'Poeira em suspensão'
  return {
    sol: [1.22 * Math.cos(hora * Math.PI / 12), -0.67 + 0.24 * ceu.sol],
    luz: [1.12, 0.91 + 0.1 * ceu.sol, 0.77 + 0.18 * ceu.sol],
    atmosfera: ceu.chuva ? [0.58, 0.72, 0.8] : dia < 0.1 ? [0.19, 0.27, 0.41] : ceu.areia ? [0.85, 0.58, 0.35] : [0.92, 0.76, 0.58],
    dia,
    neblina: ceu.areia ? 1 : ceu.chuva ? 0.61 : po ? 0.37 : 0,
    chuva: ceu.chuva, areia: ceu.areia, vento: ceu.vento,
    periodo: !ceu.sol ? 'Noite' : hora < 9 ? 'Amanhecer' : hora < 12 ? 'Manhã' : hora < 16 ? 'Tarde' : 'Entardecer',
  }
}
const alturas = { ruina: 26, conteiner: medidasConteiner.altura, carcaca: 7, turbina_eolica: 31, painel_solar: 7, condensador: 9 }
const vision = (cena, s) => s.visionRadius ?? cena.visionRadius ?? alcanceVisual(s)
const physicalLayers = ['items', 'tiles', 'tracks', 'drift', 'soil', 'wear', 'moisture']
const sensorView = (cena, s, modo) => ({
  body: s.body, visionRadius: vision(cena, s), visor: modo === 'visor', items: cena.items, known: cena.known, seen: cena.seen,
})
const rememberedGround = new WeakMap()
function elevation(cena, s, p) {
  const z = cena.known?.[cell(p.x, p.y)]?.elevation
  if (z != null) return z
  // Os registros antigos não têm elevação. Reconstrua apenas as
  // fundações vistas, sem consultar as marcas atuais fora do sensor.
  let snapshot = rememberedGround.get(cena)
  if (!snapshot || snapshot.seen !== cena.seen || snapshot.seed !== s.seed) {
    snapshot = { seed: s.seed, seen: cena.seen, items: Object.values(cena.seen ?? {}) }
    rememberedGround.set(cena, snapshot)
  }
  return altitude(snapshot, p.x, p.y)
}
export function surfaceElevation(cena, s, modo, p) {
  return modo === 'known' || rememberedCell(sensorView(cena, s, modo), p.x, p.y)
    ? elevation(cena, s, p) : heightAt(cena, p)
}
function inspecionar(x, y, cena, s, modo, inclinacao, angulo) {
  const memoria = modo === 'known', p = { x, y }
  const view = sensorView(cena, s, modo)
  const lista = visibleObjects(view, memoria)
  const past = (o) => memoria || (!view.visor && cena.seen?.[o.id] === o)
  const soloAntigo = memoria || rememberedCell(view, x, y)
  const base = soloAntigo ? elevation(cena, s, p) : altitude(cena, x, y)
  const montes = lista.filter((o) => o.type === 'monte')
  const sen = Math.sin(inclinacao), cos = Math.cos(inclinacao)
  let melhor, profundidade = -Infinity
  for (const o of lista) {
    const r = radius(o)
    const v = project3D(o.x, o.y, 0, p, angulo, inclinacao)
    if (Math.abs(v.x) > r + 1.2 || v.y < -(r + 1.2) * sen) continue
    const h = o.type === 'monte' ? o.height ?? Math.sqrt(o.camadas) : alturas[o.type] ?? 5
    const z = (o.z ?? (past(o) ? o.observedZ ?? elevation(cena, s, o)
      : altitude(cena, o.x, o.y) + (o.type === 'monte' ? 0 : relevo(montes, o)))) - base
    const dy = v.y - z * cos
    const distancia = Math.hypot(v.x, (dy - clamp(dy, 0, h * cos)) / sen)
    if (distancia > r + 1.2 || v.depth + z * sen <= profundidade) continue
    melhor = o
    profundidade = v.depth + z * sen
  }
  const o = melhor
  if (o) {
    if (o.type === 'monte') {
      const reading = o.leitura ? 'Leitura ' + o.leitura : 'Sem leitura'
      const hint = o.leitura ? (o.leitura < 3 ? 'Examinar de novo / Vasculhar' : 'Vasculhar') : 'Aproxime o orbe.'
      return { id: o.id, title: 'Pilha de detritos · ' + reading,
        detail: o.estimativa ? o.estimativa + ' Pinças e carga · ' + hint : hint }
    }
    const descricao = [appearance(o)]
    if (o.carga != null) descricao.push(`Carga: ${Math.round(o.carga)}%`)
    if (o.agua != null) descricao.push(`Água: ${Math.floor(o.agua)} de 3`)
    if (vivo(o)) {
      const agua = past(o) ? cena.known?.[cell(o.x, o.y)]?.umidade : moisture(cena, o.x, o.y)
      descricao.push(`Vigor: ${Math.round(o.vigor)}%`)
      if (agua != null) descricao.push(`Umidade: ${percentual(agua)}%`, faseVegetal(o, agua))
    }
    if (o.type === 'conteiner' && o.estoque && !past(o)) descricao.push(`${o.estoque.length} de ${LIMITE_DEPOSITO} itens`)
    if (o.perfil) descricao.push(o.perfil.material)
    return {
      id: o.id, title: label[o.type] + ' · v' + o.id,
      detail: descricao.join(' · '), enterable: o.type === 'conteiner' && !past(o),
    }
  }
  if (dist(p, s.body) < 8) return { title: 'Orbe', detail: `Robô explorador · Solar ${s.body.solar} W` }
  const registro = soloAntigo && cena.known?.[cell(x, y)]
  if (soloAntigo ? !registro : !cena.tiles[tile(x, y)]) return null
  const solo = soloAntigo ? registro.soil : terrain({ ...cena, seed: s.seed }, x, y)
  const agua = soloAntigo ? registro.umidade : moisture(cena, x, y)
  return { title: solo.charAt(0).toUpperCase() + solo.slice(1), detail: `Umidade: ${percentual(agua)}%` }
}
const percentual = (valor) => (valor * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })

// Os outros robôs recebem uma malha por amostra de rede. A placa gráfica
// interpola a pose de cada um nos quadros intermediários, também nas sombras.
function updatePeers(peers, s, origin, center, memory, now, rangeLimit) {
  const { batch } = peers
  peers.changed = peers.team !== s.team || origin.x !== batch.origin?.x || origin.y !== batch.origin?.y ||
    peers.memory !== memory || peers.rangeLimit !== rangeLimit || peers.px !== s.body.x || peers.py !== s.body.y ||
    Math.hypot(center.x - peers.x, center.y - peers.y) > 60
  if (peers.changed) {
    const previous = peers.members
    peers.members = []
    batch.reset()
    batch.origin = origin
    if (!memory) for (const member of s.team ?? []) {
      const target = member.body
      const range = dist(member, center)
      if (member.player === s.player || target.inside || range > 275 || dist(s.body, target) > rangeLimit) continue
      const start = batch.count
      robo3D(batch, { body: target, t: s.t, other: true, distant: range > 52, ended: member.ended }, target)
      const last = previous.find((p) => p.player === member.player)?.pose
      const from = last && !s.paused && Math.hypot(last.x - target.x, last.y - target.y) < 14 ? last : target
      const delta = target.angle - from.angle
      peers.members.push({ player: member.player, target, start, end: batch.count, from,
        rotation: Math.atan2(Math.sin(delta), Math.cos(delta)) })
    }
    Object.assign(peers, { team: s.team, memory, at: now, x: center.x, y: center.y, rangeLimit, px: s.body.x, py: s.body.y })
  }
  const t = Math.min(1, (now - peers.at) / 88)
  peers.active = false
  for (const peer of peers.members) {
    const { from, target, rotation } = peer
    if (t < 1 && !s.paused && (from.x !== target.x || from.y !== target.y || from.z !== target.z || rotation !== 0))
      peers.active = true
    const mix = (k) => from[k] + t * (target[k] - from[k])
    peer.pose = { x: mix('x'), y: mix('y'), z: mix('z'), angle: from.angle + t * rotation }
  }
  return peers
}

function montarMoveis(lote, cena, s, corpo, fase, vista) {
  const { rotores, vento, memoria, visor, local, centro, alcance, rangeLimit } = vista
  lote.reset()
  for (const o of rotores)
    emitirObjeto(lote, o, { seed: s.seed, tempo: s.t, vento, z: altitude(cena, o.x, o.y) })
  if (!memoria) {
    if (local) for (const member of s.team ?? []) {
      if (member.player === s.player || member.body.inside || dist(member, centro) > alcance || dist(s.body, member.body) > rangeLimit) continue
      robo3D(lote, { body: member.body, t: s.t, other: true, distant: dist(member, centro) > 52, ended: member.ended }, member.body)
    }
    for (const scout of s.scouts ?? []) {
      if (dist(s.body, scout) <= rangeLimit) emitirObjeto(lote, scout, { z: scout.z })
    }
    for (const member of s.team ?? []) {
      const p = member.player === s.player ? corpo : member.body
      const item = member.body.tow && cena.items.find((o) => o.id === member.body.tow.id)
      if (!item || dist(s.body, member.body) > rangeLimit || dist(s.body, item) > rangeLimit) continue
      const q = contact(p, -4, 0)
      const m = new Montagem(lote, q.x, q.y, 0)
      m.tubo([0, 0, p.z + 3], [item.x - q.x, item.y - q.y, altitude(cena, item.x, item.y) + 0.9], 0.18, 0x4c4c47)
    }
  }
  const inicioRobo = lote.count
  if (!visor) robo3D(lote, s, corpo, fase)
  return inicioRobo
}

export function createRealisticRenderer(canvas, local = false, requestScene) {
  const touch = globalThis.matchMedia?.('(pointer: coarse)').matches
  const gl = !local && canvas.getContext('webgl2', { antialias: !touch, alpha: false })
  let pintar = gl ? paisagemGL(gl) : paisagemLocal(canvas)
  const estaticos = new MeshBatch(180000), dinamicos = new MeshBatch(14000)
  const peers = { batch: new MeshBatch(1000), members: [] }
  estaticos.blocks = new Map()
  if (gl) estaticos.pebbles = []
  let anterior, ultimoModo, limites, cenario, corte, chave, ultimaPose, inicioRobo
  let worker, busy = false, queued, result, reuse, version = 0, lost = false, enviado
  const send = (request) => {
    const { view } = request
    const reset = !enviado || view.id !== enviado.id || view.seed !== enviado.seed
    // Calcule as diferenças no envio, pois uma requisição mais recente
    // pode substituir uma que ainda aguarda a vez na fila.
    const changes = {}
    for (const key in view) if (reset || view[key] !== enviado[key]) changes[key] = view[key]
    busy = true
    worker.postMessage({ ...request, reset, view: changes, reuse }, reuse ? [reuse.buffer] : [])
    enviado = view
    reuse = undefined
  }
  if (gl && typeof Worker !== 'undefined') {
    worker = new Worker(new URL('./mesh-worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => {
      busy = false
      if (data.version === version) {
        result = data
        requestScene?.()
      } else if (!reuse) reuse = data.data
      if (queued) send(queued)
      queued = undefined
    }
    worker.onerror = () => {
      worker.terminate()
      worker = queued = result = anterior = enviado = null
      busy = false
      requestScene?.()
    }
  }
  canvas.dataset.motor = gl ? 'WebGL2' : 'local'
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    lost = true
  })
  canvas.addEventListener('webglcontextrestored', () => {
    pintar = paisagemGL(gl)
    lost = false
    anterior = null
    peers.team = null
    requestScene?.()
  })
  return {
    pick: inspecionar,
    draw(cena, s, modo, centro, largura, altura, corpo, fase, giro, aberto, inclinacao, pxW = canvas.width, pxH = canvas.height) {
      if (lost) return null
      const inicio = performance.now()
      aberto ??= s.body.crossing
      const memoria = modo === 'known', visor = modo === 'visor'
      const visionRadius = vision(cena, s)
      const rangeLimit = visor ? Infinity : s.body.desligado ? -1 : visionRadius
      if (visor) {
        const axis = s.inside ? medidasConteiner.giro + Math.PI / 2 : corpo.angle
        const angle = axis + headTurn(s, axis - Math.PI / 2)
        centro = { ...contact({ ...corpo, angle }, 3, 0), z: corpo.z + 9 + (s.inside ? medidasConteiner.piso : 0) }
        giro = angle + Math.PI / 2
        inclinacao = 0.108 - (corpo.pitch ?? 0)
      }
      const area = visor ? { x: centro.x - 220, y: centro.y - 220, width: 440, height: 440 } :
        viewBounds3D(centro, largura, altura, giro, inclinacao)
      const fora = !limites || area.x < limites.x + 38 || area.y < limites.y + 38 ||
        area.x + area.width > limites.x + limites.width - 38 || area.y + area.height > limites.y + limites.height - 38
      // Use a pose confirmada para recortar a memória. As poses intermediárias
      // só deslocam o sensor no shader, sem refazer a malha a cada quadro.
      const atual = [s.seed, s.inside?.id, s.ambienteEm, !visor && s.body.x, !visor && s.body.y,
        !visor && rangeLimit, !worker || cena === s ? s.changed + '/' + s.turn : ''].join(':')
      const novoMundo = !anterior || anterior.id !== cena.id || anterior.seed !== cena.seed
      const mudouMapa = novoMundo || (anterior !== cena && (!worker || physicalLayers.some((key) => anterior[key] !== cena[key]) ||
        (!visor && (anterior.known !== cena.known || anterior.seen !== cena.seen))))
      // Em uma travessia longa, atualize a origem local junto com toda a
      // malha para manter a precisão dos vértices e do sensor na GPU.
      const distante = !novoMundo && (Math.abs(centro.x - estaticos.origin.x) > 1024 ||
        Math.abs(centro.y - estaticos.origin.y) > 1024)
      const troca = modo !== ultimoModo || corte !== aberto || distante
      let mudou = false
      if (fora || troca || mudouMapa || chave !== atual) {
        limites = { x: area.x - 58, y: area.y - 58, width: area.width + 116, height: area.height + 116 }
        const local = !worker || novoMundo || (!requestScene && (fora || troca))
        if (local || troca) {
          version++
          result = queued = null
          estaticos.origin = dinamicos.origin = { x: Math.floor(centro.x / 512) * 512, y: Math.floor(centro.y / 512) * 512 }
        }
        if (local) {
          const view = { ...cena, seed: s.seed, body: s.body, ambienteEm: s.ambienteEm, t: s.t, visionRadius, visor }
          cenario = buildWorldMeshes(view, limites, memoria, aberto, estaticos)
          mudou = true
        } else {
          // A panorâmica reaproveita a margem da malha atual. Na troca
          // de modo, preserve o último quadro até a nova malha chegar.
          if (troca) cenario = null
          const { x, y, inside, crossing, desligado, dust } = s.body
          const { id, items, tiles, tracks, drift, soil, wear, moisture, known, seen } = cena
          const view = {
            id, items, tiles, tracks, drift, soil, wear, moisture, seed: s.seed, ambienteEm: s.ambienteEm,
            t: s.t, visionRadius, visor, body: { x, y, inside, crossing, desligado, dust },
            known: visor ? undefined : known, seen: visor ? undefined : seen,
          }
          const request = { view, limits: limites, open: aberto, memory: memoria, origin: estaticos.origin, version }
          if (busy) queued = request
          else send(request)
        }
        anterior = cena
        ultimoModo = modo
        corte = aberto
        chave = atual
      }
      if (result) {
        cenario = result
        result = null
        mudou = true
      }
      if (!cenario) return null
      const fixos = cenario.lote ?? cenario
      const atmo = atmosfera(s)
      if (visor) atmo.neblina = Math.min(1, atmo.neblina + s.body.dust * 0.75)
      if (gl) updatePeers(peers, s, estaticos.origin, centro, memoria, inicio, rangeLimit)
      // Girar a câmera ou atualizar a fala não altera a geometria. Só
      // reutilize a malha de uma mesma amostra imutável recebida pelo rádio.
      const pose = [s, cena.items, s.t, rangeLimit, corpo.x, corpo.y, corpo.z, corpo.angle, corpo.pitch, corpo.roll, corpo.spinL, corpo.spinR, fase]
      const moveisMudaram = !gl || cena === s || mudou || !ultimaPose || pose.some((v, i) => v !== ultimaPose[i])
      if (moveisMudaram) {
        inicioRobo = montarMoveis(dinamicos, cena, s, corpo, fase, {
          rotores: cenario.rotores, vento: atmo.vento, memoria, visor, local: !gl, centro, alcance: largura + altura, rangeLimit,
        })
        ultimaPose = pose
      }
      const camera = [Math.cos(giro), Math.sin(giro), Math.sin(inclinacao), Math.cos(inclinacao)]
      const lens = focal(largura, visor)
      const origin = estaticos.origin
      const quadro = {
        camera, peers, origin, lente: [lens, centro.z ?? 0, visor ? 0 : lens],
        centro: { x: centro.x - origin.x, y: centro.y - origin.y },
        sensor: [corpo.x - origin.x, corpo.y - origin.y, visionRadius], tempo: s.t,
        largura, altura, atmosfera: atmo, memoria, piso: cenario.piso, inicioRobo, moveisMudaram,
      }
      if (canvas.width !== pxW) canvas.width = pxW
      if (canvas.height !== pxH) canvas.height = pxH
      pintar(quadro, fixos, dinamicos, mudou)
      if (mudou && fixos !== estaticos) reuse = fixos.data
      return {
        atmo, peersMoving: peers.active || (busy && !requestScene), frameMs: performance.now() - inicio, meshRebuilt: mudou, meshVerts: fixos.count + dinamicos.count + peers.batch.count,
      }
    },
  }
}
