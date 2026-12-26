import { clamp } from './land.js'
import { material, VERTEX_STRIDE } from './geometria.js'

// Rasterização local para navegadores sem WebGL2. As malhas, a inclinação e
// a ordem de profundidade são as mesmas. Reutilize o cenário entre quadros.
export function paisagemLocal(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false })
  const base = canvas.ownerDocument.createElement('canvas')
  const alvo = base.getContext('2d')
  let imagem, fundo, profundidade, profundidadeFixa, chave

  function pintar(lote, quadro, sombra = false, silhueta = false) {
    const { centro, largura, altura, atmosfera, camera } = quadro
    const { dia, sol } = atmosfera
    const [lens, base, distance] = quadro.lente ?? [Infinity, 0, Infinity]
    const [c, s, sen, cos] = camera
    const [lx, ly] = sol, inv = 1 / Math.hypot(lx, ly, 1)
    const dados = lote.data, pixels = imagem.data
    const w = imagem.width, h = imagem.height
    const sx = w / largura, sy = h / altura, v = VERTEX_STRIDE
    const projetado = new Float64Array(9)
    const inicio = silhueta ? quadro.inicioRobo * v : 0
    for (let i = inicio; i < lote.count * v; i += 3 * v) {
      const tipo = Math.floor(dados[i + 12])
      if (sombra && tipo === material.solo) continue
      let clipped = false, far = 0
      for (let j = 0; j < 3; j++) {
        const k = i + j * v, z = dados[k + 2] - base
        const x = dados[k] - centro.x - (sombra ? lx * z : 0)
        const y = dados[k + 1] - centro.y - (sombra ? ly * z : 0)
        const dy = -s * x + c * y
        const depth = dy * cos + (sombra ? 0.01 : z * sen)
        const ratio = quadro.lente ? lens / (distance - depth) : 1
        if (ratio < 0 || ratio > lens / 0.4) clipped = true
        far += Math.hypot(x, y) / 3
        projetado[j * 3] = w / 2 + (c * x + s * y) * sx * ratio
        projetado[j * 3 + 1] = h / 2 + (dy * sen - (sombra ? 0 : z * cos)) * sy * ratio
        projetado[j * 3 + 2] = quadro.lente ? ratio : depth
      }
      if (clipped) continue
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = projetado
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx)))
      const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy)))
      if (x1 < x0 || y1 < y0) continue
      const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
      if (Math.abs(area) < 0.001) continue
      const dxA = (by - cy) / area, dyA = (cx - bx) / area
      const dxB = (cy - ay) / area, dyB = (ax - cx) / area
      const luz = clamp((lx * dados[i + 3] + ly * dados[i + 4] + dados[i + 5]) * inv, 0, 1)
      const ao = dados[i + 12] - tipo
      const ganho = tipo === material.luz ? 1.13 : (0.53 + luz * 0.74) * ao * (0.53 + 0.48 * dia)
      const haze = atmosfera.atmosfera ? 1 - Math.exp(-2.3 * (far / ((distance ? 320 : 190) * (1 - 0.71 * atmosfera.neblina))) ** 2) : 0
      const channel = (j) => 255 * ((1 - haze) * ganho * dados[i + 8 + j] + haze * (atmosfera.atmosfera?.[j] ?? 0))
      const r = channel(0), g = channel(1), b = channel(2)
      for (let y = y0; y <= y1; y++) {
        let a = (x0 - cx) * dxA + (y - cy) * dyA
        let b1 = (x0 - cx) * dxB + (y - cy) * dyB
        for (let x = x0; x <= x1; x++, a += dxA, b1 += dxB) {
          if (a < -1e-6 || b1 < -1e-6 || a + b1 > 1.000001) continue
          const k = y * w + x, j = k * 4
          const z = cz + (az - cz) * a + (bz - cz) * b1
          if (silhueta) {
            if (z < profundidade[k] && (x + y) % 5 < 2) {
              pixels[j] = 255
              pixels[j + 1] = 201
              pixels[j + 2] = 79
            }
            continue
          }
          if (z <= profundidade[k] + 0.0001) continue
          if (sombra && !pixels[j + 3]) continue
          profundidade[k] = z
          if (sombra) {
            pixels[j] *= 0.7
            pixels[j + 1] *= 0.74
            pixels[j + 2] *= 0.83
          } else {
            const variacao = tipo === material.solo ? ((Math.imul(k, 1013904223) >>> 24) - 128) * 0.108 : 0
            pixels[j] = r + variacao
            pixels[j + 1] = g + variacao
            pixels[j + 2] = b + variacao
            pixels[j + 3] = 255
          }
        }
      }
    }
  }
  return (quadro, fixos, animados, mudou) => {
    const escala = Math.min(1, 1100 / canvas.width, 760 / canvas.height)
    const w = Math.max(1, Math.floor(canvas.width * escala)), h = Math.max(1, Math.floor(canvas.height * escala))
    if (!imagem || w !== imagem.width || h !== imagem.height) {
      base.width = w
      base.height = h
      imagem = alvo.createImageData(w, h)
      profundidade = new Float32Array(w * h)
      chave = null
    }
    const { centro, largura, altura, camera, atmosfera } = quadro
    const luz = [atmosfera.dia, ...atmosfera.sol].map((v) => v.toFixed(2))
    const atual = [centro.x, centro.y, largura, altura, ...camera, ...luz].join(':')
    if (mudou || chave !== atual) {
      chave = atual
      profundidade.fill(-Infinity)
      imagem.data.fill(0)
      pintar(fixos, quadro)
      pintar(fixos, quadro, true)
      fundo = imagem.data.slice()
      profundidadeFixa = profundidade.slice()
    } else {
      imagem.data.set(fundo)
      profundidade.set(profundidadeFixa)
    }
    pintar(animados, quadro, true)
    pintar(animados, quadro, false, true)
    pintar(animados, quadro)
    alvo.putImageData(imagem, 0, 0)
    ctx.fillStyle = atmosfera.atmosfera ? 'rgb(' + atmosfera.atmosfera.map((k) => 255 * k).join(',') + ')' : '#172326'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(base, 0, 0, canvas.width, canvas.height)
  }
}
