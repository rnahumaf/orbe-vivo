import { clamp } from './land.js'

// Posição no mundo (3), normal (3), coordenadas da face (2), cor (4) e material + oclusão (1).
export const VERTEX_STRIDE = 13
export const material = {
  solo: 0, metal: 1, concreto: 2, borracha: 3, vidro: 4, folha: 5, luz: 6, terra: 7, tinta: 8,
}
export { medidasConteiner } from './land.js'
const cores = new Map()
export function cor(hex) {
  if (Array.isArray(hex)) return hex
  if (!cores.has(hex)) cores.set(hex, [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255, 1])
  return cores.get(hex)
}
const subtrair = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
function normal(a, b) {
  const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0]
  const n = Math.hypot(x, y, z) || 1
  return [x / n, y / n, z / n]
}
const normalFace = (a, b, c) => normal(subtrair(b, a), subtrair(c, a))
export class MeshBatch {
  constructor(capacidade = 12000) {
    this.data = new Float32Array(capacidade * VERTEX_STRIDE)
    this.reset()
  }
  reset() {
    this.count = 0
  }
  append(batch) {
    const offset = this.count * VERTEX_STRIDE
    this.count += batch.count
    const size = this.count * VERTEX_STRIDE
    if (size > this.data.length) {
      const next = new Float32Array(Math.max(size, this.data.length * 2))
      next.set(this.data)
      this.data = next
    }
    this.data.set(batch.data.subarray(0, batch.count * VERTEX_STRIDE), offset)
    if (batch.pebbles) this.pebbles.push(...batch.pebbles)
  }
  vert(x, y, z, nx, ny, nz, u, v, r, g, b, a, mat, ao) {
    const i = this.count++ * VERTEX_STRIDE
    if (i >= this.data.length) {
      const nova = new Float32Array(Math.max(VERTEX_STRIDE * 1000, this.data.length * 2))
      nova.set(this.data)
      this.data = nova
    }
    const d = this.data
    d[i] = x - (this.origin?.x ?? 0)
    d[i + 1] = y - (this.origin?.y ?? 0)
    d[i + 2] = z
    d[i + 3] = nx
    d[i + 4] = ny
    d[i + 5] = nz
    d[i + 6] = u
    d[i + 7] = v
    d[i + 8] = r
    d[i + 9] = g
    d[i + 10] = b
    d[i + 11] = a
    d[i + 12] = mat + clamp(ao, 0.05, 0.99)
  }
  ponto(p, n, u, v, c, m, ao) {
    this.vert(p[0], p[1], p[2], n[0], n[1], n[2], u, v, c[0], c[1], c[2], c[3], m, ao)
  }
  tri(a, b, c, n, uv0, uv1, uv2, tinta, m, ao = 0.94) {
    const rgb = cor(tinta)
    this.ponto(a, n, uv0[0], uv0[1], rgb, m, ao)
    this.ponto(b, n, uv1[0], uv1[1], rgb, m, ao)
    this.ponto(c, n, uv2[0], uv2[1], rgb, m, ao)
  }
  quad(a, b, c, d, n, u, v, tinta, m, base = 0.85, topo = 0.98) {
    const rgb = cor(tinta)
    this.ponto(a, n, 0, 0, rgb, m, base)
    this.ponto(b, n, u, 0, rgb, m, base)
    this.ponto(c, n, u, v, rgb, m, topo)
    this.ponto(a, n, 0, 0, rgb, m, base)
    this.ponto(c, n, u, v, rgb, m, topo)
    this.ponto(d, n, 0, v, rgb, m, topo)
  }
  face(a, b, c, d, tinta, m = material.metal, base = 0.85) {
    const n = normalFace(a, b, c)
    if (d) this.quad(a, b, c, d, n, 1, 1, tinta, m, base)
    else this.tri(a, b, c, n, [0, 0], [1, 0], [0.5, 1], tinta, m, base)
  }
}

// Cada peça é modelada em coordenadas locais. Subconjuntos podem girar em torno dos próprios eixos.
export class Montagem {
  constructor(lote, x, y, z = 0, giro = 0) {
    this.lote = lote
    this.x = x
    this.y = y
    this.z = z
    this.giro = giro
    this.c = Math.cos(giro)
    this.s = Math.sin(giro)
  }
  ponto(x, y, z) {
    return [this.x + this.c * x - this.s * y, this.y + this.s * x + this.c * y, this.z + z]
  }
  junta(x, y, z, giro = 0) {
    return new Montagem(this.lote, ...this.ponto(x, y, z), this.giro + giro)
  }
  // A caixa é centrada em x,y,z. A inclinação gira o conjunto em torno do eixo X local.
  caixa(x, y, z, largura, fundo, altura, tinta, m = material.metal, inclinacao = 0) {
    const l = largura / 2, f = fundo / 2, h = altura / 2
    const cos = Math.cos(inclinacao), sen = Math.sin(inclinacao)
    const v = (i, j, k) => this.ponto(x + i, y + j * cos - k * sen, z + j * sen + k * cos)
    const a = v(-l, -f, -h), b = v(l, -f, -h), c = v(l, f, -h), d = v(-l, f, -h)
    const e = v(-l, -f, h), g = v(l, -f, h), u = v(l, f, h), w = v(-l, f, h)
    const lote = this.lote
    lote.face(a, b, g, e, tinta, m)
    lote.face(b, c, u, g, tinta, m)
    lote.face(c, d, w, u, tinta, m)
    lote.face(d, a, e, w, tinta, m)
    lote.face(e, g, u, w, tinta, m, 0.97)
    lote.face(d, c, b, a, tinta, m, 0.68)
  }
  tubo(inicio, fim, raio, tinta, lados = 8, m = material.metal, ponta = raio, aberto = false) {
    const a = this.ponto(...inicio), b = this.ponto(...fim)
    const eixo = subtrair(b, a)
    const u = normal(eixo, Math.abs(eixo[0]) > Math.abs(eixo[2]) ? [0, 0, 1] : [1, 0, 0])
    const v = normal(eixo, u)
    let anterior, proximo
    for (let i = 0; i <= lados; i++) {
      const angulo = (i * 2 * Math.PI) / lados
      const cos = Math.cos(angulo), sen = Math.sin(angulo)
      const ponto = (p, r) => p.map((x, k) => x + r * (cos * u[k] + sen * v[k]))
      const p = ponto(a, raio), q = ponto(b, ponta)
      if (i) {
        this.lote.face(anterior, p, q, proximo, tinta, m)
        if (!aberto) {
          this.lote.face(a, p, anterior, null, tinta, m)
          this.lote.face(b, proximo, q, null, tinta, m, 0.98)
        }
      }
      anterior = p
      proximo = q
    }
  }
  cilindro(x, y, base, raio, altura, tinta, lados, m, ponta, aberto) {
    this.tubo([x, y, base], [x, y, base + altura], raio, tinta, lados, m, ponta, aberto)
  }
  esfera(x, y, z, rx, ry, rz, tinta, m = material.metal, lados = 12, faixas = 8) {
    const ponto = (i, j) => {
      const a = 2 * Math.PI * i / lados, b = Math.PI * (j / faixas - 0.5)
      return this.ponto(x + rx * Math.cos(a) * Math.cos(b), y + ry * Math.sin(a) * Math.cos(b), z + rz * Math.sin(b))
    }
    for (let j = 0; j < faixas; j++) {
      for (let i = 0; i < lados; i++) {
        const a = ponto(i, j), b = ponto(i + 1, j), c = ponto(i + 1, j + 1), d = ponto(i, j + 1)
        if (j === 0) this.lote.face(a, c, d, null, tinta, m)
        else this.lote.face(a, b, c, j === faixas - 1 ? null : d, tinta, m, 0.95)
      }
    }
  }
}
