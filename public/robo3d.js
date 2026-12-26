import { chassis } from './relief.js'
import { bagLoad, clamp, hands, medidasConteiner } from './land.js'
import { Montagem, material, VERTEX_STRIDE } from './geometria.js'
import { gripSize, part3D } from './parts3d.js'

const grafite = 0x243237, claro = 0xfff3cf, cobre = 0xf89a42

export function mala3D(m, itens, noChao = false) {
  const altura = 3.4 + 2.2 * bagLoad(itens).fillRatio
  const k = noChao ? 0 : 0.3
  m.caixa(0, 0, altura / 2, 5.4, 2.65, altura, 0x965a32)
  m.caixa(0, 0, altura - 0.25, 5.65, 2.85, 0.65, cobre)
  for (const x of [-1.65, 1.65]) m.caixa(x, 0, altura / 2, 0.45, 2.98, altura + k, grafite)
  m.caixa(0, -1.48, altura / 2, 1.6, 0.1, 0.7, claro)
  const tool = itens?.find((o) => o.type === 'microssonda' && o.durability)
  const sample = itens?.find((o) => o.type === 'amostra')
  if (tool) part3D(m.junta(-2.7, 0, altura - 1.35), tool)
  if (sample) part3D(m.junta(2.5, 0, altura - 0.4), sample)
}

export function headTurn(s, giro) {
  if (!s.attention || s.body.desligado || s.ended) return 0
  const p = s.body
  const look = Math.atan2(p.x - s.attention.x, s.attention.y - p.y) - giro
  return clamp(Math.atan2(Math.sin(look), Math.cos(look)), -1.2, 1.2)
}

// O eixo +Y do modelo aponta para a frente. Cada lado mantém sua própria fase.
export function robo3D(lote, s, corpo, fase = 0) {
  const p = s.body, off = p.desligado || s.ended
  const giro = p.inside ? medidasConteiner.giro : (corpo.angle ?? p.angle ?? 0) - Math.PI / 2
  const base = p.inside ? p.z + medidasConteiner.piso : corpo.z ?? p.z
  const begin = lote.count
  const m = new Montagem(lote, corpo.x, corpo.y, base, giro)
  const rust = Math.max(p.oxidacao ?? 0, 100 - (p.integridade ?? 100)) / 100
  const dark = rust > 0.35 ? 0x684033 : 0x25343b, teal = s.other ? 0xd07735 : 0x24b9a6, white = 0xfff2d2, gold = 0xf99336
  const carga = hands(p)
  const livres = [1, 2].filter((index) => !carga.some((o) => o.pinca === index))
  const low = s.distant
  const coat = s.expedition?.science ? material.tinta : material.metal
  const work = ['escavação', 'desmontagem'].includes(s.plan?.kind)
  const reach = work ? 1.5 + Math.sin(s.t * 6) : 0
  m.caixa(0, 0, 2.9, 5.45, 6, 2.65, dark)
  m.caixa(0, 0, 4.45, 6, 6, 1.2, teal, coat)
  m.caixa(0, 0, 5.18, 5.96, 5.92, 0.34, white, coat)
  if (p.bagWorn) mala3D(m.junta(0, -3.6, 3), p.items.filter((o) => !o.pinca))
  for (const k of [-1, 1]) {
    const phase = k > 0 ? (corpo.spinL ?? p.spinL) : (corpo.spinR ?? p.spinR)
    for (const y of [-chassis.wheelbase / 2, chassis.wheelbase / 2]) {
      m.tubo([k * 2.56, y, 1.75], [k * 3.91, y, 1.75], 1.75, 0x1c292e, low ? 8 : 16, material.borracha)
      m.tubo([k * 3.92, y, 1.75], [k * 4, y, 1.75], 1.18, 0x7d9292, low ? 7 : 14)
      if (low) continue
      m.tubo([k * 4, y, 1.75], [k * 4.06, y, 1.75], 0.6, teal, 10)
      for (let j = 0; j < 12; j++) {
        const a = j * Math.PI / 6 + (phase ?? fase)
        m.caixa(k * chassis.track / 2, y + 1.66 * Math.sin(a), 1.75 + 1.66 * Math.cos(a), chassis.tire, 0.27, 0.16, 0x435356, material.borracha, -a)
      }
    }
    const item = carga.find((o) => o.pinca === (k > 0 ? 1 : 2)) ??
      (!p.bagWorn ? carga.filter((o) => !o.pinca)[livres.indexOf(k > 0 ? 1 : 2)] : null)
    const gap = item ? gripSize(item) : 0.6
    let x = k * 3, y = item ? 8.2 : 6.23 + reach, z = (item ? 4.2 : 3.36) - reach
    if (p.grasp && !item && livres[0] === (k > 0 ? 1 : 2)) {
      const dx = p.grasp.x - corpo.x, dy = p.grasp.y - corpo.y
      const a = clamp((s.t - p.grasp.start) / 0.22, 0, 1)
      x += (dx * m.c + dy * m.s - x) * a
      y += (dy * m.c - dx * m.s - y) * a
      z += (p.grasp.z - base - z) * a
    }
    m.tubo([k * 2.5, 0.84, 5.1], [k * 3.44, 2.9, 6.2], 0.45, dark)
    m.tubo([k * 3.44, 2.9, 6.2], [x, y - 1, z + 0.4], 0.39, gold)
    if (!low) m.esfera(k * 3.44, 2.9, 6.2, 0.56, 0.58, 0.58, white)
    m.caixa(x, y - gap, z + 0.15, 2 * gap + 0.5, 0.71, 0.65, white)
    for (const h of [-1, 1]) m.caixa(x + h * (gap + 0.14), y, z, 0.33, 1.4 + gap, 0.81, dark)
    if (item) part3D(m.junta(x, y, z - 0.36), item)
  }
  for (const sign of [-1, 1]) {
    for (let j = 0; j < 9; j++) {
      const wear = ((j * 5 + sign + 9) % 9) / 9
      if (wear < rust || wear < p.dust)
        m.caixa(sign * 3.01, j * 0.6 - 2.4, 4.38, 0.05, 0.52, 0.35 + 0.44 * wear,
          wear < rust ? 0x903f24 : 0xb58e61, material.terra)
    }
  }
  m.cilindro(0, 0, 5, 0.95, 3.45, dark, 14)
  m.cilindro(0, 0, 6.25, 1.3, 0.71, gold, 14)
  const head = m.junta(0, 0, 0, headTurn(s, giro))
  head.caixa(0, 0, 9, 5.8, 4.1, 3.28, white, coat)
  head.caixa(0, 2.03, 9, 5.3, 1.36, 2.42, dark, coat)
  if (coat === material.tinta && !low) {
    for (const side of [-1, 1]) {
      head.caixa(side * 2.91, 0, 9, 0.12, 3.26, 2.58, dark, coat)
      head.caixa(side * 2.99, 0.37, 9, 0.12, 1.19, 0.42, off ? dark : 0x6fe4c9, off ? coat : material.luz)
    }
    m.cilindro(2.44, -4.27, 5.85, 0.095, 6.15, dark, 6, coat)
    m.cilindro(2.44, -4.27, 12, 0.25, 0.45, gold, 8, off ? coat : material.luz)
  }
  const dust = p.dust > 0.38
  for (const k of [-1, 1]) {
    const x = k * 1.25
    head.tubo([x, 2.6, 9], [x, 2.84, 9], 0.83, dust ? 0xbe9264 : teal, 14)
    head.tubo([x, 2.85, 9], [x, 2.95, 9], 0.56, 0x08212a, 14)
    head.tubo([x, 2.97, 9], [x, 3, 9], 0.28, off ? dark : 0x82ffff, 10, off ? material.vidro : material.luz)
  }
  m.cilindro(0, -0.45, 10.35, 0.49, 2, dark)
  m.caixa(0, -0.45, 12.36, 7.8, 5.5, 0.4, white, coat)
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 4; j++) {
      const coberta = (i * 7 + j * 5) % 24 < p.dust * 24
      m.caixa((i - 2.5) * 1.25, -0.45 + (j - 1.5) * 1.31, 12.59, 1.16, 1.21, 0.11,
        coberta ? 0xbe9363 : 0x25497c, coberta ? material.terra : material.vidro)
    }
  if (!p.inside && (p.roll || p.pitch)) incline(lote, begin, m, corpo.pitch == null ? p : corpo)
}

function incline(lote, begin, m, p) {
  const d = lote.data, x = m.x - (lote.origin?.x ?? 0), y = m.y - (lote.origin?.y ?? 0)
  const c = Math.cos(p.pitch), s = Math.sin(p.pitch), a = Math.cos(p.roll), b = Math.sin(p.roll)
  const end = lote.count * VERTEX_STRIDE
  function rotate(j, ox, oy, oz) {
    const dx = d[j] - ox, dy = d[j + 1] - oy, z = d[j + 2] - oz
    const u = m.c * dx + m.s * dy, v = -m.s * dx + m.c * dy
    const rx = a * u - b * z, h = b * u + a * z, ry = c * v - s * h
    d[j] = ox + m.c * rx - m.s * ry
    d[j + 1] = oy + m.s * rx + m.c * ry
    d[j + 2] = oz + s * v + c * h
  }
  for (let i = begin * VERTEX_STRIDE; i < end; i += VERTEX_STRIDE) {
    rotate(i, x, y, m.z)
    rotate(i + 3, 0, 0, 0)
  }
}
