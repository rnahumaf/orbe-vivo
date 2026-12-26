import { aboveHorizon } from './relief.js'
import { aoAlcance, boxPoint, buried, medidasConteiner, cell, clamp, dist, noise, radius, SIGHT, solid, tile, visible, vivo } from './land.js'
import { sky, surfaceHeat, terrain } from './environment.js'
import { moisture } from './soil.js'

// Paleta independente da iluminação do mapa da pessoa. Cada valor é um pixel RGBA.
const cor = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255, 255]
const oculto = cor(0x203e36), escuro = cor(0x192729), aco = cor(0x45545c), claro = cor(0xfffbde)
const alcance = cor(0xffdb62), longe = cor(0x59c5c4), folha = cor(0x92df65), ferrugem = cor(0xa65832)
const piso = {
  areia: cor(0xe8b868), crosta: cor(0xd4bb94), cascalho: cor(0x948781), trilha: cor(0xba8350),
  terra: cor(0x79452a), canteiro: cor(0x42673b),
}
const calor = [0x275ea6, 0x54a6d6, 0x75d6be, 0xffdc73, 0xf58643, 0xbd3029].map(cor)
const trajetos = [0x047493, 0xb4411d, 0x743d93].map(cor)
const termica = (t) => calor[clamp(Math.floor((t - 16) / 4), 0, 5)]
const digitos = ['75557', '26227', '71747', '71717', '55711', '74717', '74757', '71111', '75757', '75717']
export const sensory = (modo) => ['sensor', 'terreno', 'objetos', 'termica'].includes(modo)
export function groups(notas) {
  const lugares = new Map()
  for (const nota of notas) {
    const chave = cell(nota.x, nota.y)
    if (!lugares.has(chave)) lugares.set(chave, { x: nota.x, y: nota.y, events: [] })
    lugares.get(chave).events.push(nota)
  }
  return [...lugares.values()]
}
export function render(s, modo, width, height, centro = s.body, fase = 0, comRobo = true) {
  const data = new Uint8ClampedArray(width * height * 4)
  const p = s.body, ceu = sky(s)
  const x0 = Math.round(centro.x) - Math.floor(width / 2)
  const y0 = Math.round(centro.y) - Math.floor(height / 2)
  const sensor = sensory(modo), memoria = modo === 'path' || modo === 'known'
  const shelter = p.inside && s.items.find((o) => o.id === p.inside.id)
  const abrigado = sensor && p.inside && !p.desligado && !p.end
  const camada = ['sensor', 'path'].includes(modo) ? s.vision ?? 'terreno' : modo
  const itens = memoria ? Object.values(s.seen) : s.items
  const ridges = new Map()
  function exposed(x, y) {
    const key = cell(x, y)
    if (!ridges.has(key)) ridges.set(key, aboveHorizon(s.surface ?? s, p, {
      x: Math.floor(x / 8) * 8 + 4, y: Math.floor(y / 8) * 8 + 4,
    }))
    return ridges.get(key)
  }
  const local = { tiles: s.tiles, weather: s.weather, occluders: (s.surface?.items ?? itens).filter((o) => solid(o) && dist(o, p) < SIGHT + radius(o)) }
  const mascara = new Uint8Array(width * height)
  function ponto(x, y, tinta) {
    x = Math.round(x) - x0
    y = Math.round(y) - y0
    const i = y * width + x
    if (x >= 0 && y >= 0 && x < width && y < height && mascara[i]) data.set(tinta, i * 4)
  }
  function disco(x, y, r, tinta) {
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++)
        if (i * i + j * j <= r * r) ponto(x + i, y + j, tinta)
  }
  function linha(a, b, tinta) {
    const n = Math.max(1, Math.ceil(dist(a, b)))
    for (let i = 0; i <= n; i++) ponto(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n, tinta)
  }
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const x = i + x0, y = j + y0, k = j * width + i
      if (abrigado) {
        // A vedação isola o interior inclusive da temperatura do piso externo.
        const local = boxPoint({ x, y }, shelter || p)
        const dx = medidasConteiner.frente - Math.abs(local.x), dy = medidasConteiner.lateral - Math.abs(local.y)
        const dentro = dx >= 0 && dy >= 0
        mascara[k] = dentro ? 1 : 0
        const fundo = camada === 'termica' ? termica(21) : dx < 1 || dy < 1 ? escuro : aco
        data.set(dentro ? fundo : oculto, k * 4)
        continue
      }
      const registro = memoria && s.known[cell(x, y)]
      const visto = sensor ? visible(local, p, x, y) && exposed(x, y) : memoria ? Boolean(registro) : s.tiles[tile(x, y)]
      mascara[k] = visto ? 1 : 0
      let tinta = oculto
      if (visto) {
        const tipo = memoria ? registro.soil : terrain(s, x, y)
        if (camada === 'termica')
          tinta = termica(memoria ? registro.heat ?? 16 : surfaceHeat(ceu, x, y, tipo, moisture(s, x, y)))
        else if (camada === 'objetos') tinta = (x - p.x) ** 2 + (y - p.y) ** 2 <= 17 ** 2 ? aco : escuro
        else tinta = piso[tipo] ?? piso.crosta
        if (!sensor && !memoria && noise(x, y, s.seed) < 0.06) tinta = piso.trilha
      }
      data.set(tinta, k * 4)
    }
  }
  if (!sensor || !p.inside) {
    for (const o of itens) {
      if (buried(o) || (sensor && s.targets && !s.targets.includes(o.id))) continue
      if (sensor && !visible(local, p, o.x, o.y)) continue
      if (camada === 'termica') continue
      if (camada === 'objetos') {
        const r = solid(o) ? 5 : 3
        disco(o.x, o.y, r + 1, escuro)
        disco(o.x, o.y, r, aoAlcance(p, o) ? alcance : longe)
        if (solid(o) || vivo(o)) disco(o.x, o.y, 2, vivo(o) ? folha : escuro)
      } else if (solid(o) || o.type === 'monte' || vivo(o))
        disco(o.x, o.y, Math.round(radius(o)), vivo(o) ? folha : solid(o) ? aco : ferrugem)
      else if (!sensor) disco(o.x, o.y, 2, alcance)
    }
  }
  if (modo === 'path') {
    // Apenas anotações e trilha podem atravessar a margem de uma célula reconhecida.
    mascara.fill(1)
    for (let i = 1; i < s.route.length; i++) {
      const a = s.route[i - 1], b = s.route[i]
      if (b.cut) continue
      linha({ ...a, y: a.y - 1 }, { ...b, y: b.y - 1 }, claro)
      linha(a, b, trajetos[b.leg % 3])
    }
    for (const [i, o] of groups(s.notes).entries()) {
      const n = String(i + 1), y = o.y - (dist(o, p) < 17 ? 18 : 9)
      linha(o, { x: o.x, y }, escuro)
      for (let j = -4; j <= 4; j++)
        linha({ x: o.x - 2 * n.length - 1, y: y + j }, { x: o.x + n.length * 2, y: y + j }, escuro)
      Array.from(n).forEach((d, a) => {
        for (let j = 0; j < 5; j++)
          for (let b = 0; b < 3; b++)
            if (Number(digitos[d][j]) & (4 >> b)) ponto(o.x - 2 * n.length + a * 4 + b, y - 2 + j, claro)
      })
    }
  }
  if (comRobo) {
    disco(p.x, p.y, 4, escuro)
    disco(p.x, p.y, 3, camada === 'termica' ? termica(p.temperatura) : claro)
    ponto(p.x, p.y, escuro)
  }
  return { width, height, data }
}
