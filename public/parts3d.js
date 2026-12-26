import { material } from './geometria.js'

const alloys = [0x476269, 0xc27d4e, 0x98715d, 0x667356, 0xc5d5bd, 0xd5ad57, 0x55778e, 0xe4dbb5, 0x489487, 0x733b29]
const rubber = 0x253239, silver = 0xb1beb4, copper = 0xf09344

// Uma única geometria por peça, no chão e na pinça. O raio do encaixe
// também regula a abertura dos dedos do manipulador.
export function gripSize(o) {
  if (o.type === 'amostra') return 0.9
  if (o.type === 'microssonda') return 0.52
  if (o.type === 'explorador') return 1.9
  if (o.type === 'pilha') return [0.48, 0.88, 0.65, 1.1, 0.6, 1.3, 1.6, 0.8][o.variant ?? 0]
  return (o.type === 'platina' ? 0.54 : 1.56) * (o.scale ?? 1)
}

// Faces planas de um veio aflorado. A cor da fratura só muda depois da
// leitura do espectrômetro. A rocha matriz permanece após a extração.
export function afloramento(m, available, composition) {
  const mineral = composition?.startsWith('Magnetita') ? 0x9badbf :
    composition?.startsWith('Calcopirita') ? 0xd79056 : composition ? 0xe5be70 : 0xb79e81
  for (let i = 0; i < 7; i++) {
    const a = 2.4 * i
    const x = Math.cos(a) * (1.1 + i * 0.55), y = Math.sin(a) * (1.1 + i * 0.27)
    const r = 1.96 - i * 0.15, h = 0.86 + 0.4 * Math.sin(a)
    m.tubo([x, y, -0.54], [x + 0.47, y - 0.35, h], r, i % 2 ? 0x51414b : 0x65505b, 5, material.concreto, r * 0.7)
    m.tubo([x + 0.47, y - 0.35, h], [x + 0.6, y - 0.43, h + 0.21], r * 0.7, mineral, 5, material.vidro, r * 0.47)
  }
  if (available) for (const k of [-1, 0, 1]) {
    const end = [k * 1.42, 0.25, k ? 2.05 : 3.2]
    m.tubo([k * 0.76, 0.56, 0.12], end, 0.67, mineral, 5, material.vidro, 0.58)
    m.tubo(end, [k * 1.64, 0.1, end[2] + 0.43], 0.58, 0xffdf96, 5, material.vidro, 0.06)
  }
}

export function part3D(m, o) {
  const i = o.variant ?? 0, r = gripSize(o), paint = alloys[o.finish ?? 0]
  const detail = alloys[((o.finish ?? 2) + 4) % alloys.length]
  const box = (x, y, z, a, b, c, color, pitch) => m.caixa(x*r, y*r, z*r, a*r, b*r, c*r, color, material.metal, pitch)
  const disk = (z, w, h, color) => m.cilindro(0, 0, z*r, w*r, h*r, color, 14)
  switch (o.type) {
    case 'amostra':
      m.cilindro(0, 0, 0, r, 0.25, silver, 8, material.tinta)
      m.cilindro(0, 0, 0.25, r * 0.84, 1.38, 0xdd9e50, 6, material.vidro)
      m.cilindro(0, 0, 1.63, r, 0.35, rubber, 8, material.tinta)
      m.cilindro(0, 0, 1.98, 0.69, 0.065, 0xffc469, 8, material.luz)
      break
    case 'microssonda':
      m.cilindro(0, 0, 0, r, 1.95, silver, 8, material.tinta)
      m.cilindro(0, 0, 0.52, r + 0.03, 0.8, rubber, 8, material.borracha)
      m.cilindro(0, 0, 1.26, r + 0.05, 0.2, o.durability ? 0x64eac2 : copper, 8, material.luz)
      m.cilindro(0, 0, 1.95, r, 0.58, copper, 7, material.tinta, 0.18)
      if (o.durability) m.cilindro(0, 0, 2.53, 0.18, 1.44, silver, 6, material.vidro, 0.045)
      break
    case 'explorador':
      m.caixa(0, 0, 1, 2.82, 3.6, 1.44, 0xef9a43)
      m.caixa(0, 0.44, 2.25, 1.81, 1.82, 1.1, silver)
      m.tubo([0, 1.34, 2.25], [0, 1.63, 2.25], 0.48, rubber)
      m.tubo([0, 1.64, 2.25], [0, 1.68, 2.25], 0.22, 0x55f4ed, 8, material.luz)
      m.cilindro(-0.95, -1.1, 1.5, 0.085, 2.14, silver, 6)
      for (const side of [-1, 1]) for (const y of [-1.1, 1.1])
        m.tubo([side*1.3, y, 0.75], [side*1.93, y, 0.75], 0.75, rubber, 10, material.borracha)
      break
    case 'platina':
      for (let j = 0; j < 4; j++)
        m.esfera(Math.cos(2*j) * 0.46, Math.sin(2*j) * 0.48, 0.4, 0.53, 0.45, 0.43, 0xe6effa, material.metal, 6, 4)
      break
    case 'pilha': {
      const h = [3.3, 2.9, 4.2, 2.3, 0.32, 1.31, 2.4, 2.8][i]
      if ([0, 2, 4, 7].includes(i)) {
        disk(0, 1, h, i === 4 ? silver : paint)
        disk(0.78*h, 1.02, 0.2*h, copper)
        disk(h, 0.47, 0.14, silver)
      } else {
        box(0, 0, h/2, 2, 1.6, h, paint)
        box(0, 0, h, 2.02, 1.63, 0.23, rubber)
        for (const side of [-1, 1]) m.cilindro(side*0.53*r, 0, h*r, 0.21*r, 0.34*r, side < 0 ? silver : 0xc14c38)
        box(0, 0.82, h/2, 1.54, 0.08, h/2, detail)
      }
      break
    }
    case 'circuito':
    case 'controlador': {
      const h = 0.54 + i*0.063
      box(0, 0, 0.12, 2, 2*h, 0.23, i % 2 ? 0x286e54 : 0x285377)
      for (let j = 0; j < 3+i; j++) box(-0.84 + 1.68*j/(i+2), h, 0.19, 0.09, 0.34, 0.1, copper)
      box(-0.25, -0.1, 0.42, 0.85, h, 0.41, rubber)
      if (i === 1) disk(0.5, 0.49, 0.67, rubber)
      else for (let j = 0; j <= i%4; j++)
        m.cilindro(0.62*r, (j*0.36-h/2)*r, 0.23*r, 0.17*r, (0.45 + i/12)*r, silver)
      if (o.type === 'controlador') m.tubo([-r,0,0], [-r,0,1.8*r], 0.09*r, silver)
      break
    }
    case 'fio':
      if (i === 3 || i === 7) {
        disk(0, 0.83, 1.5, rubber)
        for (let j = 0; j < 6; j++) disk(j*0.24, 1, 0.18, copper)
      } else {
        for (let j = 0; j < i%4+2; j++) {
          const a = (j-1.5)*0.23*r
          m.tubo([-r, a, 0.22], [0, a + r*0.6, 0.63], 0.09*r, j%2 ? paint : copper)
          m.tubo([0, a + r*0.6, 0.63], [r, a, 0.22], 0.09*r, j%2 ? paint : rubber)
        }
        for (const side of [-1,1]) box(side, 0, 0.2, 0.48, 0.94, 0.4, silver)
      }
      break
    case 'chapa':
      if (i === 5) disk(0, 1, 0.24, silver)
      else box(0, 0, 0.09, 2, 1.17+i/8, 0.18, paint)
      for (let j = 0; j < 2+i; j++)
        box(-0.9+j*1.8/(1+i), 0, 0.14 + (i%4)/9, 0.13, 1.1+i/8, 0.25 + (i%4)/5, detail)
      break
    case 'sucata':
    case 'peca':
      disk(0, 0.82, 0.34 + i*0.08, paint)
      disk(0.32, 0.47, 0.64 + (i%3)*0.4, silver)
      disk(0.94 + (i%3)*0.4, 0.24, 0.08, rubber)
      for (let j = 0; j < i+3; j++) m.junta(0, 0, 0, j*Math.PI*2/(i+3))
        .caixa(0, 0.87*r, 0.43*r, 0.32*r, 0.42*r, 0.8*r, detail)
      if (o.type === 'sucata') {
        box(0, 0, 0.21, 2.35, 1.3, 0.36, 0x925132)
        box(-0.8, 0, 0.87, 0.29, 1.4, 1.4, paint, 0.35)
      }
      break
    case 'substrato':
    case 'residuo':
      m.esfera(0, 0, r*0.55, r, r*0.81, r*0.59, 0x85533a, material.terra, 7, 5)
      if (o.type === 'substrato') box(0, 0, 0.66, 0.57, 1.7, 1.34, detail)
      break
    default:
      disk(0, 1, 2.2, o.type === 'agua' ? 0x46bdff : 0x74bd67)
      disk(2.2, 0.74, 0.3, silver)
      disk(0.2, 1.06, 0.24, silver)
  }
}
