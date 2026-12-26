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
function normal(ax, ay, az, bx, by, bz) {
  const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx
  const n = Math.hypot(x, y, z) || 1
  return [x / n, y / n, z / n]
}

// Só os ângulos das divisões regulares são comuns a todas as poses.
// O último ponto usa 2π como antes, inclusive o arredondamento do seno.
const circulos = new Map()
function circulo(lados) {
  let tabela = circulos.get(lados)
  if (tabela) return tabela
  tabela = new Float64Array(2 * (lados + 1))
  for (let i = 0; i <= lados; i++) {
    const a = i * 2 * Math.PI / lados
    tabela[2 * i] = Math.cos(a)
    tabela[2 * i + 1] = Math.sin(a)
  }
  if (Number.isInteger(lados) && lados > 0 && lados <= 32) circulos.set(lados, tabela)
  return tabela
}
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
    const n = normal(b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2])
    if (d) this.quad(a, b, c, d, n, 1, 1, tinta, m, base)
    else {
      const rgb = cor(tinta)
      this.ponto(a, n, 0, 0, rgb, m, base)
      this.ponto(b, n, 1, 0, rgb, m, base)
      this.ponto(c, n, 0.5, 1, rgb, m, base)
    }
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
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2]
    const u = Math.abs(x) > Math.abs(z) ? normal(x, y, z, 0, 0, 1) : normal(x, y, z, 1, 0, 0)
    const v = normal(x, y, z, u[0], u[1], u[2])
    const tabela = circulo(lados)
    let anterior, proximo
    for (let i = 0; i <= lados; i++) {
      const cos = tabela[2 * i], sen = tabela[2 * i + 1]
      const dx = cos * u[0] + sen * v[0], dy = cos * u[1] + sen * v[1], dz = cos * u[2] + sen * v[2]
      const p = [a[0] + raio * dx, a[1] + raio * dy, a[2] + raio * dz]
      const q = [b[0] + ponta * dx, b[1] + ponta * dy, b[2] + ponta * dz]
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
    const tabela = circulo(lados)
    // Cada faixa reaproveita o anel anterior. Os polos continuam triangulares.
    const anel = []
    for (let j = 0; j <= faixas; j++) {
      const angulo = Math.PI * (j / faixas - 0.5)
      const cos = Math.cos(angulo), altura = z + rz * Math.sin(angulo)
      let a, d
      for (let i = 0; i <= lados; i++) {
        const b = anel[i]
        const c = this.ponto(x + rx * tabela[2 * i] * cos, y + ry * tabela[2 * i + 1] * cos, altura)
        if (j && i) {
          if (j === 1) this.lote.face(a, c, d, null, tinta, m)
          else this.lote.face(a, b, c, j === faixas ? null : d, tinta, m, 0.95)
        }
        anel[i] = c
        a = b
        d = c
      }
    }
  }
}
