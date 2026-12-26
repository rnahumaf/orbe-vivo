import { material } from './geometria.js'
import { part3D } from './parts3d.js'

const iron = 0x455459, rubber = 0x292e31, rust = 0xad542f, brass = 0xe5a144, steel = 0x91a099
export function machine3D(m, o) {
  const g = o.geometry ?? { axis: 'giro', width: 0.47, height: 0.47, offset: 0 }
  const w = g.width * 16, h = g.height * 16, travel = g.offset * 16
  const paint = g.material === 'cobre' ? 0xb56e48 : g.material === 'aluminio' ? 0xbec9cb : 0x7a6254
  const slide = g.axis === 'horizontal'
  const frame = m.junta(slide ? -travel : 0, 0, 0)
  const link = g.link
  if (link) for (const y of [-0.2, 0.2])
    frame.tubo([0, y, 0.35], [link.x, link.y + y, link.z + 0.35], 0.18, y > 0 ? iron : rust, 6)
  frame.caixa(slide ? 2.9 : 0, 0, 0.36, w + (slide ? 7 : 1.6), 4.6, 1, iron)
  for (const sign of [-1, 1]) {
    frame.caixa(sign * w / 2, 0, 0.94, 1.25, 4.28, 0.49, rust)
    for (const y of [-1.53, 1.53]) frame.cilindro(sign * w / 2, y, 1.18, 0.31, 0.21, steel, 6)
  }
  if (g.axis === 'giro') {
    m.cilindro(0, 0, 1, 1.72, 4.4, rust, 16)
    m.cilindro(0, 0, 3, 2, 0.4, rubber, 16)
    const hub = m.junta(0, 0, 5.5, g.offset)
    hub.cilindro(0, 0, -0.38, w / 2, 0.44, paint, 24)
    hub.cilindro(0, 0, 0, 1, 1.6, iron, 12)
    for (let i = 0; i < 10; i++) {
      const spoke = hub.junta(0, 0, 0, i * Math.PI / 5)
      spoke.caixa(0, w * 0.34, 0.2, 0.35, w * 0.33, 0.41, i % 2 ? iron : brass)
      if (g.vane && i % 2) spoke.junta(0, w * 0.37, 0, -0.7).caixa(0, 0, 2, 0.15, w * 0.37, 4, paint)
      spoke.caixa(0, w * 0.5, -0.09, 0.62, 0.7, 0.52, rust)
    }
  } else if (g.axis === 'vertical') {
    for (const sign of [-1, 1]) {
      m.cilindro(sign * w / 2, -1.9, 1, 0.32, 13, steel, 10)
      m.cilindro(sign * w / 2, -1.9, travel + 1.8, 0.58, 1.46, brass, 8)
    }
    m.caixa(0, -1.9, 14, w + 1, 1, 1, iron)
    m.tubo([0, -1.9, 14], [0, -1.9, travel + 2.8], 0.13, rubber)
    m.caixa(0, 0, travel + 2.6, w, h, 0.56, paint)
    if (o.onTop || o.cargo) part3D(m.junta(0, 0, travel + 3.1), o.onTop ?? o.cargo)
  } else {
    for (const sign of [-1, 1]) frame.tubo([-w / 2, sign, 1.5], [6 + w / 2, sign, 1.5], 0.26, steel, 8)
    m.caixa(0, 0, 1.8 + h / 2, w, 1.4, h, paint)
    for (let i = 0; i < 4; i++) m.caixa(0, 0.74, 2 + i * h * 0.28, w * 0.86, 0.38, 0.39, iron)
    m.caixa(0, 0, 1.72 + h, w + 0.2, 1.86, 0.53, brass)
    for (let i = 0; i < 12; i++)
      m.tubo([i * (6 - travel) / 12, -1.5, 1.8], [i * (6 - travel) / 12, -1.5, 2.7], 0.14, rust)
  }
}
