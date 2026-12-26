import { clamp, noise } from './land.js'
import { material, VERTEX_STRIDE } from './geometria.js'

// Faixa angular das escarpas distantes. A crista fecha em 360° e fica
// fixa no azimute durante um giro. Não contém jazidas nem dados do mapa.
export function escarpas(doc) {
  const atlas = doc.createElement('canvas')
  const w = atlas.width = 4096, h = 144
  atlas.height = 224
  const g = atlas.getContext('2d')
  const layers = ['#bc7864', '#966265', '#684d59', '#413b4a']
  const count = 512, step = w / count
  for (let layer = 0; layer < layers.length; layer++) {
    const peaks = Array.from({ length: count }, (_, i) => {
      const a = i * Math.PI * 2 / count
      const basin = (1 - Math.cos(7 * a + layer * 0.19)) * 0.5
      const shoulder = Math.abs(Math.sin(15 * a + layer * 0.88)) * Math.abs(Math.cos(24 * a - layer))
      return h * (0.66 + 0.098 * layer - 0.23 * basin - 0.13 * shoulder - 0.062 * noise(i, layer))
    })
    g.beginPath()
    g.moveTo(0, h + 17)
    for (let i = 0; i <= count; i++) g.lineTo(i * step, peaks[i % count])
    g.lineTo(w, h + 17)
    g.fillStyle = layers[layer]
    g.fill()
    for (let i = 0; i < count + 4; i++) {
      const left = peaks[i % count], right = peaks[(i + 1) % count]
      const x = step * i
      g.beginPath()
      g.moveTo(x, left)
      g.lineTo(x + step, right)
      g.lineTo(x - 16 - noise(i % count, layer, 3) * 10, h + 17)
      g.fillStyle = (right > left) === (Math.sin(i * 2 * Math.PI / count - 0.19) < 0) ? '#ffc28430' : '#20233b38'
      g.fill()
    }
  }
  // A névoa se acumula no sopé. Os patamares mais próximos escondem a
  // junção da cordilheira com a superfície física no alcance da câmera.
  const veil = g.createLinearGradient(0, 93, 0, 161)
  veil.addColorStop(0, '#d8956900')
  veil.addColorStop(1, '#c48c70')
  g.globalCompositeOperation = 'source-atop'
  g.fillStyle = veil
  g.fillRect(0, 93, w, 70)
  g.globalCompositeOperation = 'source-over'
  for (let j = 0; j < 3; j++) {
    const ledge = g.createLinearGradient(0, 130 + j * 12, 0, 192 + j * 12)
    ledge.addColorStop(0, ['#805e60', '#8e6560', '#a46e5c'][j])
    ledge.addColorStop(0.55, '#c18a6a')
    ledge.addColorStop(1, '#ba8367')
    g.fillStyle = ledge
    g.beginPath()
    g.moveTo(0, atlas.height)
    for (let i = 0; i <= count; i++) {
      const a = 2 * Math.PI * i / count
      g.lineTo(i * step, 144 + j * 15 + 8 * Math.sin(16 * a + 2 * j) +
        5 * Math.cos(a * 30 + j) + 4 * noise(i % count, j, 82))
    }
    g.lineTo(w, atlas.height)
    g.fill()
  }
  for (let i = 0; i < 2900; i++) {
    const x = w * noise(i, 20), y = 162 + 56 * noise(i, 21), r = 0.5 + 4 * noise(i, 22) ** 5
    g.fillStyle = i % 3 ? '#754c4b44' : '#efbd925a'
    g.fillRect(x, y, r, r * 0.25)
  }
  const fade = g.createLinearGradient(0, 171, 0, atlas.height)
  fade.addColorStop(0, '#fff')
  fade.addColorStop(1, '#fff0')
  g.globalCompositeOperation = 'destination-in'
  g.fillStyle = fade
  g.fillRect(0, 0, w, atlas.height)
  return atlas
}

function horizonte(ctx, quadro, atlas) {
  const { width, height } = ctx.canvas
  const [c, s, sen, cos] = quadro.camera
  const { dia, neblina, estrela, atmosfera } = quadro.atmosfera
  const f = quadro.lente[0] * width / quadro.largura
  const line = height / 2 - f * sen / cos
  if (line <= 0) return
  const scale = Math.max(1, height / width)
  const angle = Math.atan2(s, c)
  const sky = ctx.createLinearGradient(0, line - f * 0.23 * scale, 0, line)
  sky.addColorStop(0, '#132136')
  sky.addColorStop(0.42, '#785b67')
  sky.addColorStop(0.78, '#ec9a6e')
  sky.addColorStop(1, '#ffcc93')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, line)
  const dx = c * estrela[0] + s * estrela[1], front = s * estrela[0] - c * estrela[1]
  if (front > 0.2) {
    const x = width / 2 + f * dx / front, y = line - f * estrela[2] * scale / front
    const r = f * 0.023 * scale
    const glow = ctx.createRadialGradient(x, y, r, x, y, r * 5)
    glow.addColorStop(0, '#fff1c9')
    glow.addColorStop(0.13, '#ffd7919e')
    glow.addColorStop(1, '#ffb26900')
    ctx.fillStyle = glow
    ctx.fillRect(x - 5 * r, y - 5 * r, r * 10, r * 10)
  }
  const circumference = 2 * Math.PI * f, rise = 0.18 * f * scale
  const left = width / 2 - f * angle
  for (let i = -1; i <= 0; i++) ctx.drawImage(atlas, left + i * circumference, line - rise, circumference, rise * 224 / 144)
  ctx.fillStyle = 'rgba(' + atmosfera.map((k) => 255 * k).join(',') + ',' + (1 - dia * (1 - neblina)) + ')'
  ctx.fillRect(0, 0, width, line + rise * 80 / 144)
}

// Corte no mesmo plano próximo da projeção WebGL. O triângulo que
// cruza a objetiva pode produzir três ou quatro vértices visíveis.
const near = 0.4
function cut(points, polygon) {
  let n = 0
  for (let i = 0, j = 6; i < 9; j = i, i += 3) {
    const a = points[j + 2], b = points[i + 2]
    if ((a >= near) !== (b >= near)) {
      const k = (near - a) / (b - a)
      polygon[n++] = points[j] + k * (points[i] - points[j])
      polygon[n++] = points[j + 1] + k * (points[i + 1] - points[j + 1])
      polygon[n++] = near
    }
    if (b >= near) {
      polygon[n++] = points[i]
      polygon[n++] = points[i + 1]
      polygon[n++] = b
    }
  }
  return n
}

function shade(sensor, x, y) {
  const u = clamp((Math.hypot(x - sensor[0], y - sensor[1]) - sensor[2]) / 16, 0, 1)
  return 1 - 0.5 * u * u * (3 - 2 * u)
}

// Rasterização local para navegadores sem WebGL2. As malhas, a inclinação e
// a ordem de profundidade são as mesmas. Reutilize o cenário entre quadros.
export function paisagemLocal(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false })
  const base = canvas.ownerDocument.createElement('canvas')
  const alvo = base.getContext('2d')
  let imagem, fundo, profundidade, profundidadeFixa, chave, atlas

  function pintar(lote, quadro, sombra = false, silhueta = false) {
    const { centro, largura, altura, atmosfera, camera } = quadro
    const { dia, sol } = atmosfera
    const [lens, base, distance] = quadro.lente ?? [Infinity, 0, Infinity]
    const [c, s, sen, cos] = camera
    const [lx, ly] = sol, inv = 1 / Math.hypot(lx, ly, 1)
    const dados = lote.data, pixels = imagem.data
    const w = imagem.width, h = imagem.height
    const sx = w / largura, sy = h / altura, v = VERTEX_STRIDE
    const vertices = new Float64Array(9), clipped = new Float64Array(12)
    const sensor = distance && quadro.sensor
    const inicio = silhueta ? quadro.inicioRobo * v : 0
    for (let i = inicio; i < lote.count * v; i += 3 * v) {
      const tipo = Math.floor(dados[i + 12])
      if (sombra && tipo === material.solo) continue
      let outside = 0, far = 0, mx = 0, my = 0
      for (let j = 0; j < 3; j++) {
        const k = i + j * v, solo = quadro.solo ?? base
        const z = (sombra ? solo + 0.01 : dados[k + 2]) - base
        const projection = sombra ? dados[k + 2] - solo : 0
        const x = dados[k] - centro.x - lx * projection
        const y = dados[k + 1] - centro.y - ly * projection
        const dy = -s * x + c * y
        const depth = dy * cos + z * sen
        const w = quadro.lente ? distance - depth : depth
        if (quadro.lente && w < near) outside++
        far += Math.hypot(x, y) / 3
        vertices[j * 3] = c * x + s * y
        vertices[j * 3 + 1] = dy * sen - z * cos
        vertices[j * 3 + 2] = w
        mx += dados[k]
        my += dados[k + 1]
      }
      if (outside === 3) continue
      const n = outside ? cut(vertices, clipped) : 9
      const points = outside ? clipped : vertices
      const visao = sensor ? shade(sensor, mx / 3, my / 3) : 1
      for (let j = 0; j < n; j += 3) {
        const ratio = quadro.lente ? lens / points[j + 2] : 1
        points[j] = w / 2 + points[j] * sx * ratio
        points[j + 1] = h / 2 + points[j + 1] * sy * ratio
        if (quadro.lente) points[j + 2] = ratio
      }
      const ax = points[0], ay = points[1], az = points[2]
      for (let j = 3; j < n - 3; j += 3) {
        const bx = points[j], by = points[j + 1], bz = points[j + 2]
        const cx = points[j + 3], cy = points[j + 4], cz = points[j + 5]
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
              pixels[j] = visao * (r + variacao)
              pixels[j + 1] = visao * (g + variacao)
              pixels[j + 2] = visao * (b + variacao)
              pixels[j + 3] = 255
            }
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
    const atual = [centro.x, centro.y, largura, altura, ...camera, ...(quadro.lente ?? []), ...(quadro.sensor ?? []), ...luz].join(':')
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
    if (quadro.panorama) horizonte(ctx, quadro, atlas ??= escarpas(canvas.ownerDocument))
    ctx.drawImage(base, 0, 0, canvas.width, canvas.height)
  }
}
