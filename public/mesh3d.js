import { machine3D } from './machine3d.js'
import { altitude, ground, heightAt, imprint } from './relief.js'
import { part3D } from './parts3d.js'
import { alcanceVisual, alturaMonte, buried, catalogo, cell, dist, noise, portable, radius, relevo, tile, vivo } from './land.js'
import { moisture, soloBase, spacing, terrain } from './soil.js'
import { material, medidasConteiner, Montagem, cor, MeshBatch, VERTEX_STRIDE } from './geometria.js'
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

const rangeOf = (s) => s.visionRadius ?? alcanceVisual(s)
// Uma montagem sem câmera continua representando a geometria inteira.
const mapView = (s) => !s.visor && (s.visor === false || s.visionRadius != null)
export function rememberedCell(s, x, y) {
  if (!mapView(s) || !s.known) return false
  if (s.body.desligado) return true
  const dx = Math.floor(x / spacing) * spacing + spacing / 2 - s.body.x
  const dy = Math.floor(y / spacing) * spacing + spacing / 2 - s.body.y
  return dx * dx + dy * dy > rangeOf(s) ** 2
}

function rememberedSurface(s) {
  // O relevo de um mapa antigo, sem amostras de altitude, vem da
  // semente e das fundações observadas, sem sulcos ou dunas atuais.
  const snapshot = { seed: s.seed, items: Object.values(s.seen ?? {}) }
  const { base } = ground(snapshot)
  const elevation = (x, y) => s.known?.[cell(x, y)]?.elevation ?? base(x, y)
  return { snapshot, elevation }
}

// O visor usa a cena ambiente. No mapa, a posição atual de um objeto
// distante nem apaga nem desloca sua última observação individual.
export function visibleObjects(s, memoria = false) {
  if (memoria) return Object.values(s.seen ?? {})
  if (!mapView(s) || !s.seen) return s.items
  if (s.body.desligado) return Object.values(s.seen)
  const limit = rangeOf(s)
  const near = s.items.filter((o) => dist(s.body, o) <= limit ||
    o.id === s.body.inside?.id || o.id === s.body.crossing)
  const current = new Set(near.map((o) => o.id))
  for (const o of Object.values(s.seen))
    if (!current.has(o.id) && dist(s.body, o) > limit) near.push(o)
  return near
}

// Subdivida apenas os quadrados que contêm marcas. As bordas compartilham
// vértices e as depressões têm profundidade física, inclusive sob as rodas.
function grooves(lote, s, base, x, y, tinta, ao, piles, special) {
  const surface = special ? material.terra : material.solo
  const t = (x, y) => cor(terreno[terrain(s, x, y)] ?? terreno.areia)
  const a = t(x, y), b = t(x + 8, y), c = t(x + 8, y + 8), d = t(x, y + 8)
  const blend = (u, v) => special ? tinta : a.map((n, i) =>
    n * (1 - Math.max(u, v)) + c[i] * Math.min(u, v) + (u > v ? b[i] * (u - v) : d[i] * (v - u)))
  const point = (i, j) => {
    const drop = imprint(s, i, j)
    const rise = piles ? relevo(piles, { x: i, y: j }) : 0
    const color = rise > 0 ? cor(0xb99376) : drop > 0 ? cor(0x945c3c) :
      drop < 0 ? cor(0xefa960) : blend((i - x) / 8, (j - y) / 8)
    return { pos: [i, j, base(i, j) - drop / 100 + rise], color }
  }
  let row = Array.from({ length: 9 }, (_, i) => point(x + i, y))
  for (let j = 1; j <= 8; j++) {
    const next = Array.from({ length: 9 }, (_, i) => point(x + i, y + j))
    for (let i = 0; i < 8; i++) {
      const a = row[i], b = row[i + 1], c = next[i + 1], d = next[i]
      const n = [a.pos[2] - b.pos[2], a.pos[2] - d.pos[2], 1]
      for (const q of [a, b, c, a, c, d]) lote.ponto(q.pos, n, i, j, q.color, surface, ao)
    }
    row = next
  }
}

// A camada de memória usa exclusivamente as células e os objetos vistos.
function chao(lote, s, limites, memoria, history) {
  const x0 = Math.floor(limites.x / spacing) * spacing, y0 = Math.floor(limites.y / spacing) * spacing
  const x1 = limites.x + limites.width, y1 = limites.y + limites.height
  const { base: live, piles } = ground(s)
  const base = !history ? live : (x, y) =>
    memoria || rememberedCell(s, x, y) ? history.elevation(x, y) : live(x, y)
  if (lote.pebbles) lote.pebbles.length = 0
  const p = spacing
  for (let y = y0; y <= y1; y += p) {
    for (let x = x0; x <= x1; x += p) {
      const past = memoria || rememberedCell(s, x, y)
      const visto = past && s.known?.[cell(x, y)]
      if (!visto && (memoria || !s.tiles[tile(x, y)])) continue
      const tipo = past ? visto?.soil ?? soloBase(s.seed, x + 4, y + 4) : terrain(s, x + 4, y + 4)
      const umidade = past ? visto?.umidade ?? 0 : moisture(s, x, y)
      const especial = ['canteiro', 'terra'].includes(tipo)
      const tinta = cor(terreno[tipo] ?? terreno.areia)
      const ao = 0.98 - umidade * 0.32
      const a = [x, y, 0], b = [x + p, y, 0], c = [x + p, y + p, 0], d = [x, y + p, 0]
      for (const q of [a, b, c, d]) q[2] = base(q[0], q[1])
      const nx = (a[2] - b[2]) / p, ny = (a[2] - d[2]) / p
      const f = 1 / Math.hypot(nx, ny, 1)
      const normal = [nx * f, ny * f, f]
      const deposits = !past && piles.get(cell(x, y))
      if (deposits || (s.tracks && !past && [a, b, c, d].some((q) => s.tracks[cell(q[0], q[1])])))
        grooves(lote, s, base, x, y, tinta, ao, deposits, especial)
      else if (especial || past) lote.quad(a, b, c, d, normal, p, p, tinta, especial ? material.terra : material.solo, ao, ao)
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
      if (deposits) continue
      if (s.exoplanet && !memoria && !especial && (past || !s.tracks?.[cell(x, y)])) {
        // Lajes rasas, da mesma textura pública do chão. As amostras
        // coletáveis só entram na malha após o sinal do instrumento.
        const n = noise(x, y, s.seed + 718)
        if (n < (tipo === 'cascalho' ? 0.14 : 0.046)) {
          const m = new Montagem(lote, x + 4, y + 4, base(x + 4, y + 4), n * 91)
          const r = 1.25 + 2.8 * noise(y, x, s.seed + 574)
          const a = m.ponto(-r, -r * 0.6, -0.57), b = m.ponto(r, -r * 0.48, -0.57)
          const c = m.ponto(r * 0.76, r * 0.58, -0.57), d = m.ponto(-r * 0.72, r * 0.5, -0.57)
          const e = m.ponto(-r * 0.59, 0, r * 0.36), f = m.ponto(r * 0.26, 0, r * 0.51)
          lote.face(a, b, f, e, 0x755454, material.concreto)
          lote.face(b, c, f, null, 0x997164, material.concreto)
          lote.face(c, d, e, f, 0x594657, material.concreto)
          lote.face(d, a, e, null, 0x493947, material.concreto)
        }
      }
      if (especial) {
        const m = new Montagem(lote, x + 4, y + 4, base(x + 4, y + 4))
        for (let i = -3; i <= 3; i += 2)
          m.caixa(0, i, 0.2, 7.4, 1.2, 0.48, tipo === 'canteiro' ? 0x51362b : 0x9a5730, material.terra)
        if (tipo === 'canteiro') {
          for (const lado of [-3.8, 3.8]) m.caixa(lado, 0, 0.41, 0.34, 7.96, 0.82, zinco)
          m.caixa(3.5, -3.5, 1.51, 0.38, 0.38, 3.02, branco)
          m.caixa(2.71, -3.5, 2.6, 1.74, 0.26, 1.13, 0x70d27e)
        }
      } else if (!past) {
        const n = noise(x, y, s.seed + 99)
        if (n >= (tipo === 'cascalho' ? 0.52 : 0.21)) continue
        const range = (x - s.body.x) ** 2 + (y - s.body.y) ** 2
        if (range > 145 ** 2) continue
        const rng = geradorLocal({ x, y }, s.seed + 37)
        const m = new Montagem(lote, x + 4, y + 4, base(x + 4, y + 4))
        const quantidade = n < 0.07 && range < 80 ** 2 ? 6 : 2
        for (let i = 0; i < quantidade; i++) {
          const escala = 0.17 + rng() ** 3 * 0.95
          const pedrisco = m.junta(rng() * 7 - 3.5, rng() * 7 - 3.5, 0, rng() * volta)
          if (lote.pebbles && range < 68 ** 2 && escala >= 0.48) {
            const [u, v] = pedrisco.ponto(0, 0, 0)
            lote.pebbles.push(u - lote.origin.x, v - lote.origin.y, altitude(s, u, v), escala)
            rng()
            continue
          }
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

// A terraplenagem também afeta os vértices sem uma altura observada.
const pads = (history) => history?.snapshot.items.filter((o) => o.type === 'conteiner').map((o) => [o.x, o.y]) ?? []

// Blocos de 3 m. Compare o efeito do clima em cada bloco e na borda
// compartilhada. A passagem do relógio por si só não altera os triângulos.
function terrainBlocks(lote, s, limites, history) {
  const span = 48, previous = lote.blocks
  const current = new Map()
  if (lote.pebbles) lote.pebbles.length = 0
  const tag = JSON.stringify([lote.origin.x, lote.origin.y, s.seed, s.id, s.visor, s.exoplanet, pads(history),
    s.items.filter((o) => o.type === 'conteiner' || o.type === 'monte')
      .map((o) => [o.type, o.x, o.y, o.camadas, o.height, o.radius]), Object.keys(s.tiles)])
  for (let y = Math.floor(limites.y / span) * span; y < limites.y + limites.height; y += span) {
    for (let x = Math.floor(limites.x / span) * span; x < limites.x + limites.width; x += span) {
      const active = s.tiles[tile(x, y)]
      if (!active && !history) continue
      const key = x + ',' + y
      const old = previous.get(key)
      const markers = []
      let mapped = false
      for (let i = x; i <= x + span; i += 8) {
        for (let j = y; j <= y + span; j += 8) {
          const k = cell(i, j)
          const past = history && rememberedCell(s, i, j)
          const sample = past && s.known[k]
          if (sample) mapped = true
          const track = s.tracks?.[k]
          markers.push(s.drift?.[k], track && JSON.stringify(track), s.soil?.[k], s.wear?.[k] >= 500)
          if (past) markers.push('m', sample?.soil, sample?.umidade, sample?.elevation)
          else {
            const d = (i - s.body.x) ** 2 + (j - s.body.y) ** 2
            const lod = d < 68 ** 2 ? 3 : d < 80 ** 2 ? 2 : d <= 145 ** 2 ? 1 : 0
            markers.push(lod, moisture(s, i, j), null, null)
          }
        }
      }
      if (!active && !mapped) continue
      const same = old && old.tag === tag && markers.every((value, i) => old.markers[i] === value)
      const batch = old?.batch ?? new MeshBatch(256)
      if (!same) {
        batch.reset()
        batch.origin = lote.origin
        if (lote.pebbles) batch.pebbles = []
        chao(batch, s, { x, y, width: span - 1, height: span - 1 }, false, history)
      }
      current.set(key, { tag, batch, markers })
      lote.append(batch)
    }
  }
  lote.blocks = current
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
function morro(m, o, rng, surface) {
  // A superfície não revela o sorteio de cada camada.
  const areia = [0xb18a64, 0xbb906b, 0xb99376, 0x9e7352]
  const r = radius(o), n = 15
  let anterior
  for (let j = 0; !surface && j <= 5; j++) {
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
        const cor = areia[Math.floor(rng() * areia.length)]
        m.lote.face(anterior[i], anterior[k], anel[i], null, cor, material.concreto, 0.72)
        if (j < 5) m.lote.face(anel[i], anterior[k], anel[k], null, cor, material.concreto, 0.68)
      }
    }
    anterior = anel
  }
  // Somente fragmentos anônimos atravessam a areia da superfície.
  for (let i = 0; i < r * 0.5; i++) {
    const a = i * 2.39996, d = r * Math.sqrt(rng()) * 0.95
    const dx = d * Math.cos(a), dy = d * Math.sin(a)
    const [x, y] = m.ponto(dx, dy, 0)
    const z = surface ? heightAt(surface, { x, y }) - m.z : alturaMonte(o, d)
    const local = m.junta(dx, dy, z, a + rng() * 2.1)
    const cor = areia[Math.floor(rng() * areia.length)]
    const inclina = (rng() - 0.45) * 1.6
    local.caixa(0, 0, 0.34, 1.8 + rng() * 4.7, 1.1 + rng() * 3.7, 0.5 + 2 * rng(), cor, material.metal, inclina)
  }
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
  emitRock3D(m.lote, { id: o.id, composition: (o.id % 2) ? 1 : 3, x, y, z: m.z, size: 4.1 }, semente)
}

// O módulo de pouso ocupa o mesmo envelope físico e usa a mesma porta do
// contêiner. A vista em corte continua mostrando os objetos armazenados.
function moduloDePouso(m) {
  const { lateral: w, frente: l, altura: h } = medidasConteiner
  const shell = 0xe5d6b8, blue = 0x37616c, edge = 0x273943, paint = material.tinta
  const plate = (x, y, z, a, b, c, color) => m.caixa(x, y, z, a, b, c, color, paint)
  plate(0, 0, 2.2, 2 * l, 2 * w, 4.4, edge)
  plate(0, 0, 20, 2 * l - 1, 2 * w - 1, 32, blue)
  plate(0, 0, h - 3, 2 * l - 2, 2 * w - 9, 6, shell)
  for (const k of [-1, 1]) {
    const y = k * (w - 0.45)
    m.caixa(0, k * (w - 2.55), h - 3.2, 2 * l - 2, 1, 7.1, shell, paint, k * 0.61)
    plate(0, y, 8, 2 * l - 2, 0.84, 6.4, edge)
    plate(0, y, 12.4, 2 * l - 2, 0.89, 1.36, 0xf0a44d)
    for (const x of [-32, 0, 32]) {
      plate(x, y, 24.65, 30.4, 0.93, 21.9, shell)
      plate(x, k * w, 26.9, 22, 0.41, 9.8, edge)
      m.caixa(x, k * (w + 0.24), 27, 20.6, 0.27, 8.1, 0x163542, material.vidro)
      for (const dx of [-6.7, 0, 6.7]) plate(x + dx, k * (w + 0.47), 27, 0.39, 0.43, 8.1, blue)
      plate(x, k * w, 18.5, 13.7, 0.63, 0.41, blue)
      m.caixa(x + 9.75, k * w, 18.5, 2.5, 0.53, 0.64, 0x81e3c4, material.luz)
    }
    for (const x of [-46.8, -16, 16, 46.8]) {
      plate(x, y, 20.4, 1.46, 1.55, 33.1, blue)
      plate(x, y, 6.4, 3.7, 1.77, 6.5, aco)
    }
    plate(k * (l - 0.4), 0, 20, 0.9, w * 2 - 2, 33, shell)
    plate(k * l, 0, 17, 0.47, 28, 31.8, edge)
    for (const side of [-1, 1]) {
      plate(k * (l + 0.27), side * 6.5, 17, 0.4, 12.6, 28.5, blue)
      plate(k * (l + 0.54), side * 7, 15.2, 0.22, 10.22, 0.86, amarelo)
    }
    m.caixa(k * (l + 0.37), 0, 34, 0.64, 10.9, 0.72, 0x9df1cb, material.luz)
    m.caixa(k * 30, 0, h + 0.34, 23, 22, 0.66, 0x294c6e, material.vidro)
  }
}

function conteiner(m, o, corte) {
  const { lateral: w, frente: l, altura: h, piso } = medidasConteiner
  const tinta = 0x2e6a78
  m.caixa(0, 0, piso / 2, l * 2, w * 2, piso, aco)
  for (const k of [-1, 1]) {
    const z = corte && k > 0 ? 2.1 : h
    m.caixa(0, k * (w - 0.5), z / 2, 2 * l, 0.68, z, tinta)
    for (let i = -l + 2; i < l; i += 3.7)
      m.caixa(i, k * (w - 0.5), z / 2, 1.63, 1.03, z - 0.7, 0x3e7987)
    for (const x of [-l + 1, l - 1])
      m.caixa(x, k * (w - 1), z / 2, 2, 2, z, amarelo)
    if (!corte && !o.open) {
      m.caixa(l - 0.65, k * w / 2, h / 2, 1, w - 0.35, h, tinta)
      for (const j of [-4, 4]) m.cilindro(l, k * w / 2 + j, 1, 0.39, h - 2, zinco)
      m.caixa(l + 0.4, k * 7, 11, 0.55, 7, 1.2, branco)
    }
  }
  m.caixa(-l + 0.6, 0, h / 2, 1, w * 2, h, tinta)
  if (!corte) {
    m.caixa(0, 0, h - 0.6, l * 2, w * 2, 1.2, tinta)
    for (let x = -l + 2; x < l; x += 3.7) m.caixa(x, 0, h, 1.6, w * 2, 0.35, 0x418695)
    for (const [x, y] of [[15, 4], [4, 15]]) m.caixa(0, 0, h + 0.22, x, y, 0.19, branco)
    for (const x of [-33, 33]) m.caixa(x, 0, h + 0.4, 13, 20, 0.6, 0x234586, material.vidro)
  } else {
    for (let i = 0; i < (o.estoque?.length ?? o.quantidade ?? 0); i++)
      m.caixa(-l + 4 + 5 * Math.floor(i / 6), (i % 6 - 2.5) * 5.5, piso + 2, 4.4, 5, 4, i % 2 ? tijolo : amarelo)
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
    case 'mala': mala3D(m, o.items, true)
  }
}
export function emitirObjeto(lote, o, { seed = 0, z = 0, corte = false, tempo = 0, vento = 0, surface, exoplanet } = {}) {
  const rng = geradorLocal(o, seed)
  const giro = o.type === 'conteiner' ? medidasConteiner.giro : (rng() - 0.5) * (o.type === 'ruina' ? 1.86 : 0.85)
  const m = new Montagem(lote, o.x, o.y, z, giro)
  if (o.type === 'maquina') machine3D(new Montagem(lote, o.x, o.y, z), o)
  else if (portable(o) && !vivo(o)) part3D(m, o)
  else if (o.type === 'monte') morro(m, o, rng, surface)
  else if (o.type === 'ruina') ruina(m, o, rng, seed)
  else if (o.type === 'conteiner' && exoplanet && !corte && surface?.body.crossing !== o.id) moduloDePouso(m)
  else if (o.type === 'conteiner') conteiner(m, surface?.body.crossing === o.id ? { ...o, open: true } : o, corte)
  else if (vivo(o)) vegetal(m, o, rng)
  else if (['condensador', 'turbina_eolica', 'painel_solar', 'estufa'].includes(o.type)) equipamento(m, o, tempo, vento)
  else avulso(m, o, rng)
}

// O worker recebe de volta os vértices da remessa anterior. Basta guardar
// os intervalos e as entradas que produziram cada peça, sem outro VBO.
function appendRange(lote, start, count) {
  if (start === lote.count) {
    // O sufixo copiado na mesma posição já é igual por construção.
    // Depois de uma resposta idêntica os dois buffers ainda o contêm.
    if (lote.equalEnd !== start) lote.equalStart = start
    lote.equalEnd = start + count
    if (lote.mirrored) {
      lote.count += count
      return
    }
  }
  lote.append({ count, data: lote.previous.subarray(start * VERTEX_STRIDE) })
}

function memoryFloor(lote, s, limits, history) {
  const { x, y, width, height } = limits
  const old = lote.floor
  const markers = [lote.origin.x, lote.origin.y, s.seed, JSON.stringify(pads(history))]
  for (let j = Math.floor(y / spacing) * spacing; j <= y + height + spacing; j += spacing) {
    for (let i = Math.floor(x / spacing) * spacing; i <= x + width + spacing; i += spacing) {
      const sample = s.known?.[cell(i, j)]
      if (sample) markers.push(i, j, sample.soil, sample.umidade, sample.elevation)
    }
  }
  // A mesma célula na última coluna pode ser um vértice de borda ou o
  // início de uma face, conforme o recorte da panorâmica.
  markers.push(Math.floor((x + width) / spacing), Math.floor((y + height) / spacing))
  if (lote.previous && old && markers.length === old.markers.length &&
      markers.every((v, i) => old.markers[i] === v)) {
    lote.pebbles.length = 0
    appendRange(lote, 0, old.count)
    return
  }
  chao(lote, s, limits, true, history)
  lote.floor = { markers, count: lote.count }
}

function emitPart(lote, o, options, ranges) {
  if (!ranges || (o.type === 'monte' && options.surface)) return emitirObjeto(lote, o, options)
  const { seed, z, corte, surface } = options
  const start = lote.count
  const old = lote.previous && lote.ranges.get(o.id)
  // O relógio da observação só move o rotor de uma turbina lembrada.
  const { observedAt, observedWind, ...shape } = o
  const key = JSON.stringify([lote.origin.x, lote.origin.y, seed, z, corte, options.exoplanet, surface?.body.crossing === o.id,
    shape, o.type === 'turbina_eolica' && [observedAt, observedWind]])
  if (old?.key === key) appendRange(lote, old.start, old.count)
  else emitirObjeto(lote, o, options)
  ranges.set(o.id, { key, start, count: lote.count - start })
}

export function buildWorldMeshes(s, limites, memoria = false, aberto, lote = new MeshBatch()) {
  lote.reset()
  const history = memoria || (mapView(s) && (s.known || s.seen)) ? rememberedSurface(s) : null
  const ranges = lote.ranges && new Map()
  if (ranges) lote.equalEnd = -1
  if (memoria && ranges) {
    lote.blocks.clear()
    memoryFloor(lote, s, limites, history)
  } else {
    lote.floor = null
    if (lote.blocks && !memoria) terrainBlocks(lote, s, limites, history)
    else chao(lote, s, limites, memoria, history)
  }
  const piso = lote.count
  const itens = visibleObjects(s, memoria).filter((o) => !buried(o) &&
    o.x + radius(o) >= limites.x && o.x - radius(o) < limites.x + limites.width &&
    o.y + radius(o) >= limites.y && o.y - radius(o) < limites.y + limites.height)
  const rotores = []
  const remembered = (o) => memoria || (history && s.seen?.[o.id] === o)
  const level = (o) => remembered(o) ? o.observedZ ?? altitude(history.snapshot, o.x, o.y) : altitude(s, o.x, o.y)
  for (const o of itens) {
    const past = remembered(o)
    if (o.type === 'turbina_eolica' && !past) rotores.push(o)
    else emitPart(lote, o, {
      seed: s.seed, exoplanet: s.exoplanet, surface: past ? null : s, corte: !s.visor && (aberto === o.id || s.body.inside?.id === o.id),
      tempo: o.observedAt, vento: o.observedWind,
      z: o.z ?? ((past || o.type === 'monte' ? level(o) : heightAt(s, o)) - (o.sand ?? 0) * 2),
    }, ranges)
  }
  if (ranges) lote.ranges = ranges
  let byId
  for (const o of itens) {
    if (!o.links?.length && !o.anchored) continue
    const z = level(o)
    const m = new Montagem(lote, o.x, o.y, z)
    if (o.anchored) m.cilindro(0, 0, 0, 0.38, 2, amarelo, 8)
    for (const id of o.links ?? []) {
      if (id <= o.id) continue
      byId ??= new Map(itens.map((it) => [it.id, it]))
      const other = byId.get(id)
      if (other) m.tubo([0, 0, 0.8], [other.x - o.x, other.y - o.y, level(other) - z + 0.8], 0.26, aco)
    }
  }
  return { lote, piso, rotores, itens }
}
