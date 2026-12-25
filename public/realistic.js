import { cell, clamp, dist, label, LIMITE_DEPOSITO, radius, relevo, tile, UNIT, vivo } from './land.js'
import { sky } from './environment.js'
import { moisture, terrain } from './soil.js'
import { appearance, faseVegetal } from './nature.js'
import { loadGroundMaterials } from './materials.js'
import { buildWorldMeshes, emitirObjeto, MeshBatch, VERTEX_STRIDE } from './mesh3d.js'
import { robo3D } from './robo3d.js'
import { medidasConteiner } from './geometria.js'
import { project3D, viewBounds3D } from './view.js'
import { MESH3D_FS, MESH3D_VS, SOMBRA_FS, SOMBRA_VS } from './shaders.js'
import { paisagemLocal } from './landscape.js'

function programa(gl, vs, fs) {
  const p = gl.createProgram()
  for (const [tipo, fonte] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const shader = gl.createShader(tipo)
    gl.shaderSource(shader, fonte)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader))
    gl.attachShader(p, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p))
  const u = {}
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(p, i)
    u[name] = gl.getUniformLocation(p, name)
  }
  return { p, u }
}
function malha(gl, dinamica) {
  const vao = gl.createVertexArray(), vbo = gl.createBuffer()
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
  let inicio = 0, vertices = 0
  for (const [i, n] of [3, 3, 2, 4, 1].entries()) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, n, gl.FLOAT, false, VERTEX_STRIDE * 4, inicio * 4)
    inicio += n
  }
  return {
    carregar(lote) {
      vertices = lote.count
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
      gl.bufferData(gl.ARRAY_BUFFER, lote.data.subarray(0, vertices * VERTEX_STRIDE),
        dinamica ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW)
    },
    desenhar(inicio = 0) {
      gl.bindVertexArray(vao)
      gl.drawArrays(gl.TRIANGLES, inicio, vertices - inicio)
    },
  }
}

function paisagemGL(gl) {
  const cena = programa(gl, MESH3D_VS, MESH3D_FS), sombra = programa(gl, SOMBRA_VS, SOMBRA_FS)
  const fixos = malha(gl, false), moveis = malha(gl, true)
  const texturas = loadGroundMaterials(gl)
  const mapa = gl.createFramebuffer(), profundidade = gl.createTexture(), lado = 1536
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
  return (quadro, estaticos, dinamicos, mudou) => {
    const { centro, largura, altura, camera, atmosfera: a, memoria, piso } = quadro
    if (mudou) fixos.carregar(estaticos)
    moveis.carregar(dinamicos)
    const alcance = Math.hypot(largura, altura / camera[2]) / 2 + 39
    for (const { p, u } of [sombra, cena]) {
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
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
        gl.uniform2f(u.tamanho, largura, altura)
        gl.uniform2f(u.tela, gl.canvas.width, gl.canvas.height)
        gl.uniform4fv(u.camera, camera)
        gl.uniform3fv(u.luz, a.luz)
        gl.uniform3fv(u.atmosfera, a.atmosfera)
        gl.uniform1f(u.dia, a.dia)
        gl.uniform1f(u.neblina, a.neblina)
        gl.uniform1f(u.memoria, memoria ? 1 : 0)
        const mapas = [...texturas, { uniform: 'profundidade', texture: profundidade }]
        for (const [i, { uniform, texture }] of mapas.entries()) {
          gl.activeTexture(gl.TEXTURE0 + i)
          gl.bindTexture(gl.TEXTURE_2D, texture)
          gl.uniform1i(u[uniform], i)
        }
      }
      fixos.desenhar(sombras ? piso : 0)
      if (!sombras) {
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
    }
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
    atmosfera: ceu.chuva ? [0.58, 0.72, 0.8] : dia < 0.1 ? [0.19, 0.27, 0.41] : [0.91, 0.62, 0.37],
    dia,
    neblina: ceu.areia ? 1 : ceu.chuva ? 0.61 : po ? 0.37 : 0,
    chuva: ceu.chuva, areia: ceu.areia, vento: ceu.vento,
    periodo: !ceu.sol ? 'Noite' : hora < 9 ? 'Amanhecer' : hora < 12 ? 'Manhã' : hora < 16 ? 'Tarde' : 'Entardecer',
  }
}
const alturas = { ruina: 26, conteiner: medidasConteiner.altura, carcaca: 7, turbina_eolica: 31, painel_solar: 7, condensador: 9 }
function inspecionar(x, y, cena, s, modo, inclinacao, angulo) {
  const memoria = modo === 'known', p = { x, y }
  const lista = memoria ? Object.values(cena.seen) : cena.items
  const montes = lista.filter((o) => o.type === 'monte')
  const sen = Math.sin(inclinacao), cos = Math.cos(inclinacao)
  let melhor, profundidade = -Infinity
  for (const o of lista) {
    const r = radius(o)
    const v = project3D(o.x, o.y, 0, p, angulo, inclinacao)
    if (Math.abs(v.x) > r + 1.2 || v.y < -(r + 1.2) * sen) continue
    const h = o.type === 'monte' ? o.camadas * 2.7 : alturas[o.type] ?? 5
    const z = o.type === 'monte' ? 0 : relevo(montes, o)
    const dy = v.y - z * cos
    const distancia = Math.hypot(v.x, (dy - clamp(dy, 0, h * cos)) / sen)
    if (distancia > r + 1.2 || v.depth + z * sen <= profundidade) continue
    melhor = o
    profundidade = v.depth + z * sen
  }
  const o = melhor
  if (o) {
    const descricao = [appearance(o)]
    if (o.carga != null) descricao.push(`Carga: ${Math.round(o.carga)}%`)
    if (o.agua != null) descricao.push(`Água: ${Math.floor(o.agua)} de 3`)
    if (vivo(o)) {
      const agua = memoria ? cena.known[cell(o.x, o.y)]?.umidade : moisture(cena, o.x, o.y)
      descricao.push(`Vigor: ${Math.round(o.vigor)}%`)
      if (agua != null) descricao.push(`Umidade: ${percentual(agua)}%`, faseVegetal(o, agua))
    }
    if (o.type === 'conteiner' && !memoria) descricao.push(`${o.estoque.length} de ${LIMITE_DEPOSITO} itens`)
    if (o.type === 'monte') descricao.push(`${(o.camadas * 2.7 / UNIT).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m`)
    if (o.perfil) descricao.push(o.perfil.material)
    return {
      id: o.id, title: label[o.type] + ' · v' + o.id,
      detail: descricao.join(' · '), enterable: o.type === 'conteiner',
    }
  }
  if (dist(p, s.body) < 8) return { title: 'Orbe', detail: `Robô explorador · Bateria: ${Math.round(s.body.bateria)}%` }
  const registro = memoria && cena.known[cell(x, y)]
  if (memoria ? !registro : !cena.tiles[tile(x, y)]) return null
  const solo = memoria ? registro.soil : terrain({ ...cena, seed: s.seed }, x, y)
  const agua = memoria ? registro.umidade : moisture(cena, x, y)
  return { title: solo.charAt(0).toUpperCase() + solo.slice(1), detail: `Umidade: ${percentual(agua)}%` }
}
const percentual = (valor) => (valor * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })

export function createRealisticRenderer(canvas, local = false) {
  const gl = !local && canvas.getContext('webgl2', { antialias: true, alpha: false })
  let pintar = gl ? paisagemGL(gl) : paisagemLocal(canvas)
  const estaticos = new MeshBatch(180000), dinamicos = new MeshBatch(14000)
  let anterior, ultimoModo, limites, cenario, corte, chave
  canvas.dataset.motor = gl ? 'WebGL2' : 'local'
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault())
  canvas.addEventListener('webglcontextrestored', () => {
    pintar = paisagemGL(gl)
    anterior = null
  })
  return {
    pick: inspecionar,
    draw(cena, s, modo, centro, largura, altura, corpo, fase, giro, aberto, inclinacao) {
      const inicio = performance.now()
      const memoria = modo === 'known'
      const area = viewBounds3D(centro, largura, altura, giro, inclinacao)
      const fora = !limites || area.x < limites.x + 38 || area.y < limites.y + 38 ||
        area.x + area.width > limites.x + limites.width - 38 || area.y + area.height > limites.y + limites.height - 38
      const atual = [s.seed, s.inside?.id, s.changed, s.turn, s.ambienteEm].join(':')
      const mudou = fora || corte !== aberto || anterior !== cena || modo !== ultimoModo || chave !== atual
      if (mudou) {
        limites = { x: area.x - 58, y: area.y - 58, width: area.width + 116, height: area.height + 116 }
        cenario = buildWorldMeshes({ ...cena, seed: s.seed, body: s.body }, limites, memoria, aberto, estaticos)
        anterior = cena
        ultimoModo = modo
        corte = aberto
        chave = atual
      }
      const atmo = atmosfera(s)
      dinamicos.reset()
      for (const o of cenario.rotores) emitirObjeto(dinamicos, o, { seed: s.seed, tempo: s.t, vento: atmo.vento })
      const inicioRobo = dinamicos.count
      robo3D(dinamicos, s, corpo, fase)
      const camera = [Math.cos(giro), Math.sin(giro), Math.sin(inclinacao), Math.cos(inclinacao)]
      const quadro = { camera, centro, largura, altura, atmosfera: atmo, memoria, piso: cenario.piso, inicioRobo }
      pintar(quadro, estaticos, dinamicos, mudou)
      return {
        atmo, frameMs: performance.now() - inicio, meshRebuilt: mudou, meshVerts: estaticos.count + dinamicos.count,
      }
    },
  }
}
