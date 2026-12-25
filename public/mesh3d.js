import { alturaMonte, catalogo, cell, noise, radius, relevo, tile, vivo } from './land.js'
import { moisture, spacing, terrain } from './soil.js'
import { material, medidasConteiner, Montagem, cor, MeshBatch } from './geometria.js'
import { mala3D } from './robo3d.js'
import { emitRock3D } from './rocks3d.js'

export { MeshBatch, VERTEX_STRIDE } from './geometria.js'
export const MESH_TYPES = new Set(Object.keys(catalogo))
const volta = Math.PI * 2
const aco = 0x465458, sombra = 0x2a3234, zinco = 0x98a799, concreto = 0xbba88b
const ferrugem = 0xa84924, tijolo = 0xc86433, amarelo = 0xf4a72f, azul = 0x327488, branco = 0xffeac4
const restos = [0x87402a, zinco, 0x785449, tijolo, 0x706355, aco, ferrugem, 0x988668, 0xc5ae8c, 0x638081]
const terreno = {
  areia: 0xe3b177, crosta: 0xd4a16e, cascalho: 0xbc895d, trilha: 0xa9724a, terra: 0x854932, canteiro: 0x694938,
}
const geradorLocal = (o, seed) => {
  let i = 0
  return () => noise(o.x * 101 + i++, o.y * 37, seed)
}

// A camada de memória usa exclusivamente as células e os objetos vistos.
function chao(lote, s, limites, memoria) {
  const x0 = Math.floor(limites.x / spacing) * spacing, y0 = Math.floor(limites.y / spacing) * spacing
  const x1 = limites.x + limites.width, y1 = limites.y + limites.height
  const p = spacing
  for (let y = y0; y <= y1; y += p) {
    for (let x = x0; x <= x1; x += p) {
      const visto = memoria && s.known[cell(x, y)]
      if (memoria ? !visto : !s.tiles[tile(x, y)]) continue
      const tipo = memoria ? visto.soil : terrain(s, x + 4, y + 4)
      const umidade = memoria ? visto.umidade : moisture(s, x, y)
      const especial = ['canteiro', 'terra', 'trilha'].includes(tipo)
      const tinta = cor(terreno[tipo] ?? terreno.areia)
      const ao = 0.98 - umidade * 0.32
      const a = [x, y, 0], b = [x + p, y, 0], c = [x + p, y + p, 0], d = [x, y + p, 0]
      const normal = [0, 0, 1]
      if (especial || memoria) lote.quad(a, b, c, d, normal, p, p, tinta, especial ? material.terra : material.solo, ao, ao)
      else {
        const amostra = ([u, v]) => cor(terreno[terrain(s, u, v)] ?? terreno.areia)
        const ca = amostra(a), cb = amostra(b), cc = amostra(c), cd = amostra(d)
        lote.ponto(a, normal, 0, 0, ca, material.solo, ao)
        lote.ponto(b, normal, p, 0, cb, material.solo, ao)
        lote.ponto(c, normal, p, p, cc, material.solo, ao)
        lote.ponto(a, normal, 0, 0, ca, material.solo, ao)
        lote.ponto(c, normal, p, p, cc, material.solo, ao)
        lote.ponto(d, normal, 0, p, cd, material.solo, ao)
      }
      const n = noise(x, y, s.seed + 99)
      const m = new Montagem(lote, x + 4, y + 4)
      if (tipo === 'canteiro' || tipo === 'terra') {
        for (let i = -3; i <= 3; i += 2)
          m.caixa(0, i, 0.2, 7.4, 1.2, 0.48, tipo === 'canteiro' ? 0x51362b : 0x9a5730, material.terra)
        if (tipo === 'canteiro') {
          for (const lado of [-3.8, 3.8]) m.caixa(lado, 0, 0.41, 0.34, 7.96, 0.82, zinco)
          m.caixa(3.5, -3.5, 1.51, 0.38, 0.38, 3.02, branco)
          m.caixa(2.71, -3.5, 2.6, 1.74, 0.26, 1.13, 0x70d27e)
        }
      } else if (tipo === 'trilha') {
        for (const lado of [-2.4, 2.4]) m.caixa(lado, 0, 0.04, 1.46, 7.6, 0.08, 0x926145, material.terra)
      } else if (n < (tipo === 'cascalho' ? 0.52 : 0.21)) {
        const rng = geradorLocal({ x, y }, s.seed + 37)
        const quantidade = n < 0.07 ? 6 : 2
        for (let i = 0; i < quantidade; i++) {
          const escala = 0.17 + rng() ** 3 * 0.95
          const pedrisco = m.junta(rng() * 7 - 3.5, rng() * 7 - 3.5, 0, rng() * volta)
          const a = pedrisco.ponto(-escala, -escala, 0), b = pedrisco.ponto(escala, -escala * 0.5, 0)
          const c = pedrisco.ponto(0, escala, 0), d = pedrisco.ponto(escala * 0.4, 0, escala * 0.86)
          const cor = restos[Math.floor(rng() * restos.length)]
          lote.face(a, b, d, null, cor, material.concreto)
          lote.face(b, c, d, null, cor, material.concreto)
          lote.face(c, a, d, null, cor, material.concreto)
        }
      }
    }
  }
}

function roda(m, x, y, z, r) {
  m.cilindro(x, y, z, r, r * 0.62, sombra, 10, material.borracha)
  m.cilindro(x, y, z + r * 0.59, r * 0.62, r * 0.07, zinco, 10)
  m.cilindro(x, y, z + r * 0.64, r * 0.36, r * 0.08, aco, 8)
}
function destrocos(m, rng, n, r) {
  for (let i = 0; i < n; i++) {
    const a = rng() * volta, d = r * (0.54 + 0.39 * rng())
    const local = m.junta(d * Math.cos(a), d * Math.sin(a), 0, rng() * volta)
    const h = rng() * 1.91 + 0.39
    local.caixa(0, 0, h * 0.4, 1 + rng() * 3.55, 1 + rng() * 2.15, h, restos[Math.floor(rng() * 10)],
      i % 2 ? material.concreto : material.metal, rng() - 0.5)
  }
}
function morro(m, o, rng) {
  const r = radius(o), n = 19
  let anterior
  for (let j = 0; j <= 5; j++) {
    const d = r * (1 - j / 5)
    const anel = []
    for (let i = 0; i < n; i++) {
      const a = (i + j * 0.33) * volta / n
      const raio = d * (0.94 + rng() * 0.08)
      const z = j ? alturaMonte(o, d) : 0
      anel.push(m.ponto(raio * Math.cos(a), raio * Math.sin(a), z))
    }
    if (j) {
      for (let i = 0; i < n; i++) {
        const k = (i + 1) % n
        const cor = restos[Math.floor(rng() * restos.length)]
        m.lote.face(anterior[i], anterior[k], anel[i], null, cor, material.concreto, 0.72)
        if (j < 5) m.lote.face(anel[i], anterior[k], anel[k], null, cor, material.concreto, 0.68)
      }
    }
    anterior = anel
  }
  // Placas, fios comprimidos, eixos e pneus seguem a altura da camada ainda presente.
  for (let i = 0; i < r * 4.6; i++) {
    const a = i * 2.39996, d = r * Math.sqrt(rng()) * 0.95
    const local = m.junta(d * Math.cos(a), d * Math.sin(a), alturaMonte(o, d), a + rng() * 2.1)
    const cor = restos[Math.floor(rng() * restos.length)]
    const inclina = (rng() - 0.45) * 1.6
    if (i % 21 === 0) roda(local, 0, 0, 0.2, 1.9 + rng() * 1.35)
    else if (i % 7 === 0) {
      local.tubo([-3, 0, -0.65], [3, 0, 2.75], 0.7, cor, 6)
      local.tubo([-2, 1.3, -0.65], [4, 1.3, 2.75], 0.51, aco, 6)
    } else {
      local.caixa(0, 0, 0.34, 1.8 + rng() * 4.7, 1.1 + rng() * 3.7, 0.5 + 2 * rng(), cor, material.metal, inclina)
      if (i % 5 === 0) local.caixa(0, 0, 1.26, 4.2, 0.85, 0.6, branco, material.metal, inclina)
    }
  }
  destrocos(m, rng, 24, r + 2)
}
function ruina(m, o, rng, semente) {
  const paredao = (x, y, h, w) => {
    m.caixa(x, y, h / 2, w, 3.75, h, concreto, material.concreto)
    m.caixa(x, y, 1.85, w + 0.68, 4.45, 3.7, 0x81705b, material.concreto)
    m.caixa(x, y, h - 2.8, w + 0.22, 3.92, 1.9, 0xa55b37, material.tinta)
    for (const lado of [-1, 1]) {
      const p = x + lado * w / 4
      m.tubo([p, y, h - 1], [p + rng() * 2, y + rng(), h + 2 + 4 * rng()], 0.22, ferrugem, 5)
    }
  }
  m.caixa(0, 0, 0.5, 23.5, 17.4, 0.98, 0x8e806f, material.concreto)
  switch (o.variante) {
    case 0: {
      // Silo sem cobertura, com a borda arrancada e cintas enferrujadas.
      const lados = 18
      for (let i = 0; i < lados; i++) {
        const a = i * volta / lados
        const costela = m.junta(9.4 * Math.sin(a), -9.4 * Math.cos(a), 0, a)
        const h = 19 + (Math.sin(a + 0.9) > -0.23 ? 14 : 0) + rng() * 5
        costela.caixa(0, 0, h / 2, 3.39, 1.18, h, i % 3 ? 0x9d6850 : 0xab5837)
        costela.caixa(1.57, 0, h / 2, 0.26, 1.61, h + 1.86, aco)
        for (const k of [4, 14, 27]) if (h > k)
          costela.caixa(0, 0, k, 3.74, 1.69, k === 14 ? 1.84 : 0.72, k === 14 ? (i % 4 ? 0xe1c39d : amarelo) : aco)
      }
      m.cilindro(0, 0, 1, 8.88, 0.4, sombra, 18)
      for (const x of [10.6, 13]) m.cilindro(x, 0, 0, 0.31, 33.8, zinco, 6)
      for (let i = 0; i < 17; i++) m.caixa(11.8, 0, 1.2 + i * 1.86, 2.64, 0.4, 0.27, aco)
      break
    }
    case 1: {
      // Treliça de uma linha de carga. Só uma parte da plataforma continua suspensa.
      for (const x of [-10, 10]) {
        paredao(x, -5, 31, 4.65)
        paredao(x, 5.4, x < 0 ? 19 : 11, 4.2)
        m.caixa(x, -5, 25, 5.41, 4.62, 4.4, aco)
        m.tubo([x, -5, 23], [x * 0.47, -5, 30], 0.92, ferrugem, 6)
      }
      m.caixa(0, -5, 31.5, 28, 5, 1.9, aco)
      m.caixa(0, -5, 33.3, 29, 5.4, 1.8, ferrugem)
      for (let i = -11; i < 12; i += 3.1) m.caixa(i, -2.22, 33.3, 1.4, 0.22, 1.86, amarelo)
      for (let x = -1; x <= 1; x += 2) m.cilindro(x, -5, 18, 0.18, 14, sombra, 5)
      m.caixa(0, -5, 17.33, 4.34, 3.28, 2.3, amarelo)
      m.tubo([0, -5, 17], [0, -5, 14], 0.6, aco)
      m.tubo([0, -5, 14], [1.2, -4.8, 15.8], 0.53, aco)
      break
    }
    case 2: {
      paredao(-8, -4, 12.4, 7)
      m.cilindro(1, 0, 0.5, 5.45, 5.2, aco, 12)
      const eixo = m.junta(0, 0, 5, -0.65)
      for (const lado of [-1, 1]) {
        eixo.tubo([0, 2 * lado, 0], [10, lado, 17], 0.75, ferrugem, 6)
        eixo.tubo([4, 2 * lado, 0], [10, lado, 17], 0.58, amarelo, 6)
        for (let i = 0; i < 3; i++) {
          eixo.tubo([i * 3, lado * 1.7, i * 5], [6 + i * 2, lado * 1.5, 5 + i * 5], 0.32, aco, 5)
        }
      }
      eixo.tubo([8, 0, 16], [11.4, 0, 20], 2.36, 0xb4b6a1, 16, material.metal, 10.8, true)
      eixo.tubo([11.4, 0, 20], [11.9, 0, 20.55], 10.9, ferrugem, 16, material.metal, 11, true)
      eixo.tubo([8, 0, 16], [15, 0, 24], 0.84, aco)
      eixo.tubo([10.5, 0, 19], [9.23, 0, 17.8], 8.2, 0x727d76, 16, material.metal, 5.3)
      break
    }
    default: {
      for (let x = -10; x < 12; x += 4) paredao(x, -5.7, 10 + rng() * 16, 4)
      for (const y of [0, 6]) {
        m.tubo([-10, y, 5], [11, y, 5], 3.35, 0x627c78, 12)
        for (const x of [-11, -5, 4, 10])
          m.tubo([x, y, 5], [x + 1.11, y, 5], 3.87, ferrugem, 12)
        m.tubo([11.12, y, 5], [11.24, y, 5], 2.96, sombra, 12)
      }
      m.cilindro(-6, 2.8, 4, 2.98, 14.4, ferrugem, 10)
      m.cilindro(-6, 2.8, 18, 3.37, 1.15, aco, 10)
    }
  }
  destrocos(m, rng, 21, 16)
  const [x, y] = m.ponto(-8, 8, 0)
  emitRock3D(m.lote, { id: o.id, composition: (o.id % 2) ? 1 : 3, x, y, size: 4.1 }, semente)
}

function conteiner(m, o, corte) {
  const azulMarinho = 0x245866, verniz = 0x367a82
  const { lateral, altura, piso } = medidasConteiner
  m.caixa(0, 0, piso / 2, 23.6, 2 * lateral + 0.74, piso, aco)
  for (const y of [-lateral, lateral]) {
    const h = corte && y > 0 ? 1.65 : altura
    m.caixa(0, y, h / 2, 23.4, 0.72, h, azulMarinho)
    for (let i = -10; i < 11; i += 1.6)
      m.caixa(i, y, h / 2, 0.95, 1.18, h - 0.8, verniz)
    for (const x of [-11.6, 11.6]) {
      m.caixa(x, y, h / 2, 1, 1.35, h, aco)
      m.caixa(x, y, h - 0.73, 1.15, 1.45, 1.46, amarelo)
    }
    if (!corte) {
      m.caixa(4.35, y * 1.101, 7.1, 6.5, 0.18, 3.3, branco)
      for (let i = 0; i < 4; i++) m.caixa(2.02 + i * 1.35, y * 1.12, 7.12, 0.56, 0.19, 2.44, aco)
    }
  }
  m.caixa(-11.6, 0, altura / 2, 0.71, 2 * lateral, altura, verniz)
  if (!corte) {
    for (const y of [-lateral / 2, lateral / 2]) {
      m.caixa(11.63, y, altura / 2, 0.86, lateral - 0.18, altura, verniz)
      for (const k of [-1.87, 1.87]) m.cilindro(12.24, y + k, 1, 0.22, altura - 1.8, zinco, 6)
      m.caixa(12.45, y, 5.1, 0.37, 4.1, 0.54, branco)
    }
    m.caixa(0, 0, altura, 23.9, 2 * lateral + 0.7, 0.54, azulMarinho)
    for (let x = -10; x <= 10; x += 1.63) m.caixa(x, 0, altura + 0.34, 0.88, 2 * lateral - 0.3, 0.33, verniz)
    for (const x of [-9.1, 9.1]) m.caixa(x, 0, altura + 0.45, 1.54, 2 * lateral + 0.3, 0.22, amarelo)
    m.caixa(0, 0, altura + 0.61, 5.7, 1.65, 0.16, branco)
    m.caixa(0, 0, altura + 0.62, 1.65, 5.7, 0.16, branco)
  } else {
    for (let i = 0; i < (o.estoque?.length ?? o.quantidade ?? 0); i++)
      m.caixa(-9.95 + Math.floor(i / 12) * 2.1, 2.23 * (i % 4) - 3.4, 2 + 2.28 * (Math.floor(i / 4) % 3),
        2.08, 2.08, 2.12, i % 2 ? tijolo : amarelo)
  }
}

function vegetal(m, o, rng) {
  const broto = o.type === 'broto', grama = o.type === 'grama'
  if (broto) m.cilindro(0, 0, 0, 0.32, 3.2, 0x588a38, 6, material.folha, 0.23)
  const n = broto ? 3 : grama ? 17 : 11
  for (let i = 0; i < n; i++) {
    const folha = m.junta(0, 0, broto ? 2.7 : 0.1, i * 2.4)
    const largura = grama ? 0.34 : broto ? 1.1 : 1.5
    const d = (1 - i / (n * 1.3)) * (broto ? 3.75 : grama ? 3.3 : 5.41)
    const h = 2.2 + rng() * (broto ? 1.33 : grama ? 4.2 : 3) + 2 * i / n
    const t = o.vigor < 32 ? 0xbcb249 : i % 2 ? 0x56b534 : 0x96db36
    const origem = folha.ponto(0, 0, 0), ponta = folha.ponto(d, 0, h)
    const a = folha.ponto(d * 0.53, -largura, h * 0.63), b = folha.ponto(d * 0.53, largura, h * 0.66)
    const nervura = folha.ponto(d * 0.54, 0, h * 0.79)
    for (const [u, v] of [[origem, a], [a, ponta], [ponta, b], [b, origem]])
      folha.lote.face(u, v, nervura, null, t, material.folha, 0.99)
  }
}

function equipamento(m, o, tempo, vento) {
  switch (o.type) {
    case 'painel_solar': {
      const inclina = -0.51
      for (const x of [-4.37, 4.37]) {
        m.cilindro(x, -3.1, 0, 0.34, 6.76, aco)
        m.cilindro(x, 3.1, 0, 0.34, 3.3, aco)
      }
      m.caixa(0, 0, 5.34, 13.22, 9.5, 0.59, branco, material.metal, inclina)
      for (let i = 0; i < 6; i++)
        for (let j = 0; j < 4; j++) {
          const d = (j - 1.5) * 2.21
          m.caixa((i - 2.5) * 2.08, d * Math.cos(inclina) + 0.22, 5.73 + d * Math.sin(inclina),
            1.92, 2.05, 0.35, (i + j) % 3 === 1 ? 0x29558a : 0x214578, material.vidro, inclina)
        }
      break
    }
    case 'turbina_eolica': {
      m.cilindro(0, 0, 0, 3, 2.87, aco, 10)
      m.cilindro(0, 0, 2.39, 1.55, 25.2, branco, 10, material.metal, 0.7)
      m.tubo([0, -2, 27], [0, 2, 27], 1.82, tijolo, 12)
      const giro = vento < 75 ? tempo * vento / 17 : 0
      for (let i = 0; i < 3; i++) {
        const a = giro + i * volta / 3
        const p = (d) => [d * Math.sin(a), 2.6, 27 + d * Math.cos(a)]
        m.tubo(p(0), p(10.6), 1.06, branco, 5, material.metal, 0.48)
        m.tubo(p(10.6), p(12), 0.5, tijolo, 5, material.metal, 0.3)
      }
      m.tubo([0, 1.75, 27], [0, 3.64, 27], 1.4, aco, 10)
      break
    }
    case 'condensador':
      m.cilindro(0, 0, 0, 3.86, 5.72, azul, 12)
      m.cilindro(0, 0, 5.7, 1.8, 3.48, zinco, 12, material.metal, 4.92, true)
      for (let i = 0; i < 3; i++) m.cilindro(0, 0, 1 + i * 1.85, 4.08, 0.43, branco, 12)
      break
    case 'estufa':
      m.cilindro(0, 0, 0, 4.8, 2.36, aco, 12)
      m.esfera(0, 0, 2, 4.61, 4.61, 5.32, 0x80cac2, material.vidro, 12)
      m.cilindro(0, 0, 2.82, 4.75, 0.42, branco, 12)
      m.cilindro(0, 0, 6.89, 1.91, 0.86, 0x86af39, 8)
      break
  }
}

function avulso(m, o, rng) {
  switch (o.type) {
    case 'carcaca':
      m.caixa(0, 0, 1.68, 9, 9.65, 2.53, aco)
      m.caixa(0, -2.7, 3.2, 8.5, 4.8, 3.4, ferrugem)
      m.caixa(0, -2, 4.8, 7.25, 4.8, 1.8, sombra, material.borracha)
      m.caixa(-0.6, -3, 6.2, 8.55, 5.11, 0.75, tijolo, material.metal, -0.42)
      for (const x of [-4.84, 4.84]) {
        for (const y of [-3.55, 3.55]) m.tubo([x - 0.88, y, 2.12], [x + 0.88, y, 2.12], 2.15, sombra, 10, material.borracha)
      }
      for (let j = 0; j < 4; j++) m.caixa(-2.65 + j * 1.74, 2.3, 3.43, 1.03, 4, 1.66, zinco)
      destrocos(m, rng, 6, 7.7)
      break
    case 'sucata':
      m.caixa(-0.42, 0.1, 0.91, 5.39, 3.34, 1.75, ferrugem, material.metal, -0.23)
      m.caixa(0.4, -0.84, 2.18, 5.1, 2.1, 1.2, zinco, material.metal, 0.67)
      roda(m, 1.48, 0.62, 1.7, 1.94)
      m.tubo([-2, 0.4, 0.4], [-3.44, 1, 4.27], 0.42, aco)
      break
    case 'circuito':
      m.caixa(0, 0, 0.4, 4.7, 3.96, 0.65, 0x247168)
      m.caixa(-0.43, 0, 0.96, 2.1, 2.22, 0.64, sombra)
      for (let i = 0; i < 5; i++) m.caixa(1.57, -1.15 + 0.57 * i, 0.79, 1.5, 0.25, 0.14, amarelo)
      break
    case 'peca':
      roda(m, 0, 0, 0, 1.98)
      for (let i = 0; i < 8; i++) m.junta(0, 0, 0, i * volta / 8).caixa(0, 2.05, 0.75, 0.69, 0.85, 1.39, amarelo)
      break
    case 'chapa':
      for (let i = 0; i < 3; i++) m.junta(0, 0, 0, i * 0.23).caixa(0, 0, 0.26 + i * 0.44, 5, 3.3, 0.49, i === 1 ? aco : zinco)
      break
    case 'fio':
      m.cilindro(0, 0, 0, 2.19, 2.58, aco)
      for (let i = 0; i < 4; i++) m.cilindro(0, 0, 0.41 + i * 0.46, 2.36, 0.4, 0xef753c, 12)
      m.cilindro(0, 0, 2.59, 1.03, 0.32, sombra)
      break
    case 'pilha':
      m.cilindro(0, 0, 0, 1.86, 4.6, sombra, 12)
      m.cilindro(0, 0, 1.25, 1.91, 3, amarelo, 12)
      m.cilindro(0, 0, 4.6, 1.12, 0.56, branco, 10)
      for (const giro of [0, Math.PI / 2]) m.junta(0, 0, 0, giro).caixa(0, 0, 5.21, 1.38, 0.43, 0.09, sombra)
      m.caixa(0, 1.86, 2.87, 0.56, 0.14, 2.06, sombra)
      m.caixa(0, 1.9, 2.87, 1.75, 0.14, 0.56, sombra)
      break
    case 'agua':
    case 'capsula':
      m.cilindro(0, 0, 0, 1.93, 4.61, o.type === 'agua' ? 0x42c1fd : 0x72db8a, 10, material.vidro)
      for (const z of [0, 3.96]) m.cilindro(0, 0, z, 2.05, 0.66, branco, 10)
      m.cilindro(0, 0, 4.6, 1.25, 0.87, aco, 10)
      break
    case 'substrato':
    case 'residuo':
      m.esfera(0, 0, 1.25, 2.65, 2.1, 1.64, 0x844a2e, material.terra, 7, 5)
      if (o.type === 'substrato') m.caixa(0, 0, 1.51, 0.86, 4.36, 3.13, branco)
      break
    case 'mala': mala3D(m, o.items, true)
  }
}
export function emitirObjeto(lote, o, { seed = 0, z = 0, corte = false, tempo = 0, vento = 0 } = {}) {
  const rng = geradorLocal(o, seed)
  const giro = o.type === 'conteiner' ? medidasConteiner.giro : (rng() - 0.5) * (o.type === 'ruina' ? 1.86 : 0.85)
  const m = new Montagem(lote, o.x, o.y, z, giro)
  if (o.type === 'monte') morro(m, o, rng)
  else if (o.type === 'ruina') ruina(m, o, rng, seed)
  else if (o.type === 'conteiner') conteiner(m, o, corte)
  else if (vivo(o)) vegetal(m, o, rng)
  else if (['condensador', 'turbina_eolica', 'painel_solar', 'estufa'].includes(o.type)) equipamento(m, o, tempo, vento)
  else avulso(m, o, rng)
}

export function buildWorldMeshes(s, limites, memoria = false, aberto, lote = new MeshBatch()) {
  lote.reset()
  chao(lote, s, limites, memoria)
  const piso = lote.count
  const itens = (memoria ? Object.values(s.seen) : s.items).filter((o) =>
    o.x + radius(o) >= limites.x && o.x - radius(o) < limites.x + limites.width &&
    o.y + radius(o) >= limites.y && o.y - radius(o) < limites.y + limites.height)
  const montes = itens.filter((o) => o.type === 'monte')
  const rotores = []
  for (const o of itens) {
    if (o.type === 'turbina_eolica') rotores.push(o)
    else emitirObjeto(lote, o, {
      seed: s.seed, corte: aberto === o.id || s.body.inside?.id === o.id,
      z: o.type === 'monte' ? 0 : relevo(montes, o),
    })
  }
  return { lote, piso, rotores, itens }
}
