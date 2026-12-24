import { noise } from './land.js'

// Pincéis do mapa do observador. Não são usados para produzir imagens sensoriais.
export function paint(ctx) {
  function oval(x, y, rx, ry, color, angle = 0) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2)
    ctx.fill()
  }
  function stroke(x, y, a, b, color, w) {
    ctx.lineWidth = w
    ctx.lineCap = 'round'
    ctx.strokeStyle = color
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(a, b)
    ctx.stroke()
  }
  function ramp(x, y, r, ...colors) {
    const grad = ctx.createRadialGradient(x - r * 0.34, y - r * 0.47, 0, x, y, r * 1.12)
    colors.forEach((c, i) => grad.addColorStop(i / (colors.length - 1), c))
    return grad
  }
  function shadow(o) {
    const r =
      o.type === 'arvore'
        ? 10 + o.stage * 3
        : ['loja', 'farmacia', 'abrigo'].includes(o.type)
          ? 17
          : o.size || 3.5
    oval(o.x + r * 0.27, o.y + 1, r * 1.2, r * 0.47, '#152e283d', -0.12)
    oval(o.x, o.y, r * 0.66, r * 0.22, '#102c256b')
  }
  function plant(o) {
    const { x, y, species: k, id } = o
    const r = (i, j) => noise(i, j, id)
    if (o.type === 'arvore') {
      const size = 0.64 + o.stage * 0.16
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(size, size)
      for (const a of [-1, 1]) {
        stroke(a * 4, 0, 0, -4, '#493320', 2.35)
        stroke(0, -7, a * 9, -17, '#66432a', 2.9)
      }
      stroke(0, 0, 0, -17, '#47321d', 5.8)
      stroke(-1, 0, -1, -14, '#a7743d', 2.35)
      const tones = [108, 142, 86, 115, 80, 158, -24]
      const hue = tones[k],
        pine = k === 5
      const sat = k === 6 ? 60 : 45
      const tone = (light, q = 0) => 'hsl(' + (hue + q) + ',' + sat + '%,' + light + '%)'
      const lobes = []
      for (let j = 0; j < 4; j++) {
        const n = 9 - j * 2
        for (let i = 0; i < n; i++) {
          const angle = Math.PI * 2 * (i / n + 0.12 * j)
          const R = (pine ? 11 : 13) - j * 3.7
          const a = Math.cos(angle) * R + r(i, j) * 1.7 - 1
          const b = Math.sin(angle) * R * 0.56 - 15 - j * (pine ? 6.1 : 3.8)
          const rad = (pine ? 4.5 : 6.55) + 2 * r(i, j + 5) - j * 0.56
          const shade = 22 + j * 6 - a * 0.45 + r(i + 42, j) * 8 - (pine ? 7 : 0)
          lobes.push({ a, b, rad, shade })
        }
      }
      for (const { a, b, rad, shade: v } of lobes) {
        const col = ramp(a, b, rad, tone(v + 18, -9), tone(v + 2), tone(v - 12, 10), tone(11, 21))
        oval(a, b, rad, rad * (pine ? 1.3 : 0.9), col, pine ? a * 0.055 : 0)
        for (let i = 0; i < 44; i++) {
          const q = r(i, Math.round(b * 7)) * 6.28,
            d = Math.sqrt(r(i, Math.round(a * 8))) * rad
          const u = Math.cos(q) * d,
            f = Math.sin(q) * d
          oval(
            a + u,
            b + f,
            0.55 + r(i, 3) * 0.82,
            0.32 + r(i, 4) * 0.47,
            tone(Math.max(14, v - (f + 0.55 * u) * 2 + r(i, 5) * 16 - 4), -r(i, 8) * 13),
            q,
          )
        }
      }
      ctx.restore()
    } else if (o.type === 'pedra') {
      const size = o.size ?? 6
      const h = [216, 30, 197, 175][o.composition],
        v = [27, 51, 74, 50][o.composition],
        sat = o.composition === 1 ? 32 : 10
      const tone = (f) => 'hsl(' + h + ',' + sat + '%,' + (v + f) + '%)'
      const dots = [
        [-1, -0.2],
        [-0.72, -0.98],
        [-0.22, -1.43],
        [0.46, -1.27],
        [1, -0.54],
        [0.92, -0.04],
        [0.21, 0.28],
        [-0.66, 0.2],
      ]
      for (let j = 0; j < 8; j++) {
        ctx.fillStyle = tone([2, 21, 26, 4, -16, -25, -13, -5][j])
        ctx.beginPath()
        ctx.moveTo(x + size * 0.17, y - size * 0.69)
        for (const [a, b] of [dots[j], dots[(j + 1) % 8]]) ctx.lineTo(x + a * size, y + b * size)
        ctx.fill()
        ctx.lineWidth = 0.26
        ctx.strokeStyle = ctx.fillStyle
        ctx.stroke()
      }
      for (let j = 0; j < 25; j++)
        oval(x + size * (r(j, 1) - 0.5) * 1.35, y + size * (r(j, 4) - 1), 0.26, 0.2, tone(r(j, 6) * 44 - 22))
    } else if (o.type === 'fruto') {
      const c = o.rot ? '#795035' : ['#e33928', '#68347b', '#f89228', '#f7b932', '#c8d845'][k]
      oval(x, y - 2, 3.9, 3.85, ramp(x, y - 2, 4, '#fff6c5', c, c, '#5c281d'))
      oval(x + 1.5, y - 6, 2, 0.85, '#254724', -0.46)
    } else if (o.type === 'tronco') {
      stroke(x - 6, y - 6, x + 6, y - 1, '#593a26', 7)
      stroke(x - 6, y - 7, x + 5, y - 2, '#a77646', 3)
      oval(x + 6, y - 1, 2.3, 3.15, '#f9cb85', -0.32)
    } else if (o.type === 'loja' || o.type === 'farmacia' || o.type === 'abrigo') {
      const medicine = o.type === 'farmacia',
        shelter = o.type === 'abrigo'
      const timber = '#63442d',
        edge = medicine ? '#9f4031' : shelter ? '#725031' : '#235373'
      if (!shelter) {
        ctx.fillStyle = '#f1dbb2'
        ctx.fillRect(x - 14, y - 18, 28, 18)
        ctx.fillStyle = '#274440'
        ctx.fillRect(x - 11, y - 14, 22, 10)
        for (let i = 0; i < 5; i++)
          oval(
            x - 8 + i * 4,
            y - 5.5,
            1.6,
            medicine ? 2.7 : 1.6,
            medicine ? '#d5eeee' : ['#d45732', '#ffbb56', '#cfcc75'][i % 3],
          )
        stroke(x - 14, y - 3, x + 14, y - 3, timber, 3)
        stroke(x - 14, y - 4, x + 14, y - 4, '#c48043', 1)
      }
      for (const dir of [-1, 1]) {
        stroke(x + 14 * dir, y, x + 14 * dir, y - 22, timber, 2)
        stroke(x + 14 * dir - 0.5, y, x + 14 * dir - 0.5, y - 20, '#b28a5b', 0.6)
      }
      for (let i = -4; i <= 4; i++) {
        const x0 = x + i * 4
        stroke(x + i * 3.25, y - 26, x0, y - 16, edge, 4.6)
        stroke(
          x + i * 3.25,
          y - 26,
          x0,
          y - 17,
          i % 2 ? (shelter ? '#cba86c' : '#f9eed5') : medicine ? '#d66144' : shelter ? '#9f773c' : '#3686a0',
          4,
        )
      }
      stroke(x - 13, y - 27, x + 13, y - 27, edge, 1.8)
      if (medicine) {
        oval(x, y - 22, 6.8, 6.8, '#fff9e9')
        stroke(x - 3.5, y - 22, x + 3.5, y - 22, '#bf3726', 2.8)
        stroke(x, y - 25.5, x, y - 18.5, '#bf3726', 2.8)
      }
    } else if (o.type === 'mureta') {
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) {
          const xx = x - 8 + j * 5 + (i % 2),
            yy = y - 3 * i
          ctx.fillStyle = '#53595a'
          ctx.fillRect(xx, yy - 3, 5, 3)
          ctx.fillStyle = j % 2 ? '#c6b899' : '#b6ada1'
          ctx.fillRect(xx + 0.2, yy - 3, 4.65, 2.5)
        }
    } else if (o.type === 'material' || o.type === 'remedio') {
      ctx.fillStyle = o.type === 'remedio' ? '#f6f4da' : '#ad6b39'
      ctx.fillRect(x - 3.7, y - 6, 7.4, 6)
      stroke(x - 3.5, y - 6, x + 3.5, y - 6, o.type === 'remedio' ? '#cc472c' : '#ecc481', 1.5)
      stroke(x, y - 5.5, x, y - 0.6, '#ffdf9c', 1.3)
    } else if (o.type === 'placa') {
      stroke(x, y, x, y - 11, '#57361f', 2)
      stroke(x - 6, y - 9, x + 6, y - 9, '#d69855', 5.4)
      stroke(x - 3, y - 9, x + 4, y - 9, '#4f3925', 1)
      for (const a of [-1, 1]) stroke(x + 2, y - 9 + a * 1.5, x + 4, y - 9, '#4f3925', 1)
    } else {
      for (let i = -2; i <= 2; i++) {
        const dy = y - 3.7 + r(i, 1) * 2
        oval(x + i * 1.35, dy, 1.2, 3.24, i < 0 ? '#35613d' : '#124b39', i * 0.56)
        stroke(x, y, x + i * 2.7, dy - 1.3, '#b8dc59', 0.42)
        if (o.type === 'erva') oval(x + i * 2.7, dy - 1.95, 0.73, 1.03, '#f5bbf8')
      }
    }
  }
  function body(p, phase) {
    const { x, y } = p
    const sleep = p.sleepUntil || p.end
    ctx.save()
    ctx.translate(x, y)
    oval(2, 5, 10, 3.2, '#173d2881')
    ctx.translate(0, p.held ? -8 : sleep ? 2 : -(p.height || 0))
    const wave = 0.055 * Math.sin(phase)
    ctx.scale(p.held ? 0.76 : sleep ? 1.13 : 1 - wave, p.held ? 1.45 : sleep ? 0.72 : 1 + wave)
    ctx.translate(-x, -y)

    oval(x, y, 9.2, 7.95, '#183f35')
    oval(
      x,
      y - 0.6,
      8.6,
      7.86,
      ramp(x, y - 1, 8.7, '#fffff6', p.ill ? '#fedb84' : '#f4ffd2', '#b4e6a4', '#508c7a'),
    )
    for (const a of [-1, 1]) {
      if (sleep) stroke(x + a * 3.68 - 1.35, y - 0.66, x + a * 3.68 + 1.35, y - 0.66, '#163c35', 0.72)
      else {
        oval(x + a * 3.68, y - 0.66, 1.03, 1.57, '#153c35')
        oval(x + a * 3.68 - 0.22, y - 0.96, 0.35, 0.42, 'white')
      }
      oval(x + a * 5, y + 1.49, 1.24, 0.64, '#f6ad83')
    }
    oval(x - 3.5, y - 5.65, 1.85, 0.71, '#ffffffdc', -0.42)
    stroke(x - 0.82, y + 1.69, x + 0.82, y + 1.69, '#20382a', 0.68)
    ctx.restore()
  }
  function animal(a, time) {
    ctx.save()
    ctx.translate(a.x, a.y)
    ctx.scale(a.vx < 0 ? -1 : 1, 1)
    const wing = Math.sin(time * 8 + a.id)
    oval(0, 1.5, 3, 0.94, '#1e372c55')
    if (a.family === 'inseto') {
      for (const k of [-1, 1]) oval(k * 1.1, -1, 0.86, 1.43, '#fffad3dc', k * (0.63 + 0.37 * wing))
      oval(0, -0.4, 0.67, 1.34, '#69491f')
    } else if (a.family === 'reptil') {
      stroke(-5, 0, -2, -0.8, '#49622d', 0.74)
      for (const i of [-1, 1]) stroke(i, -2, i + 1.2, 0.77, '#414f22', 0.63)
      oval(0, -0.76, 3.16, 1.14, '#667f39')
      oval(2.54, -1.26, 1.25, 1.1, '#b3c747')
      oval(3, -1.59, 0.29, 0.36, '#1d3827')
    } else if (a.family === 'anfibio') {
      oval(0, -0.69, 2.88, 1.65, '#446526')
      oval(0.91, -1.62, 1.92, 1.62, '#9ad548')
      oval(1.52, -2.47, 0.59, 0.65, '#2b4321')
    } else if (a.family === 'roedor') {
      stroke(-2, -0.2, -4, -1.6, '#9d6e48', 0.55)
      oval(-0.61, -1.14, 2.6, 1.69, '#825334')
      oval(1.65, -1.4, 1.64, 1.4, '#d49c62')
      oval(0.85, -2.89, 1, 1, '#ae8058')
      oval(2.25, -1.65, 0.41, 0.41, '#20251a')
    } else {
      stroke(-3, -3, -5, -4, '#124452', 1.2)
      oval(0, -3, 3.52, 2.1, '#19597a')
      oval(0.57, -2.42, 2.41, 1.5, '#ffdb9e')
      oval(-0.95, -3.7, 2.42, 1.1, '#347fa1', wing * 0.46)
      oval(2.38, -4.26, 1.92, 1.78, '#1d4761')
      oval(2.93, -4.7, 0.42, 0.42, 'white')
      oval(4.36, -3.92, 1.1, 0.52, '#ffa644')
    }
    ctx.restore()
  }
  return { oval, stroke, shadow, plant, body, animal }
}
