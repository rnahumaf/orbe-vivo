import { boxPoint, clamp, noise, vivo } from './land.js'
import { local } from './planet.js'
import { centro } from './soil.js'
import { Tracking } from './tracking.js'
import { octant } from './orientation.js'

const paths = new Map()
function shape(ctx, color, path) {
  if (!paths.has(path)) paths.set(path, new Path2D(path))
  ctx.fillStyle = color
  ctx.fill(paths.get(path))
}

function ellipse(ctx, color, x, y, w, h) {
  ctx.beginPath()
  ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}

function component(ctx, type) {
  if (type === 'fio') {
    ellipse(ctx, '#e1814d', 0, 0, 11, 11)
    ellipse(ctx, '#592f36', 0, 0, 7, 7)
    ellipse(ctx, '#ffbc62', 0, 0, 6, 6)
    ellipse(ctx, '#162338', 0, 0, 4, 4)
    shape(ctx, '#ffbc62', 'M-10 4h2l4 5H9v2H-6Z')
  } else if (type === 'circuito' || type === 'controlador') {
    shape(ctx, '#49bba6', 'M-11 -10h22v20h-22Z')
    shape(ctx, '#fcce84', 'M-9 -7h8v2h-6v7h-2ZM4 -3h2v9h-8V4h6Z')
    shape(ctx, '#16324a', 'M-4 -4h7v8h-7ZM6 -8h3v3H6Z')
  } else if (type === 'pilha') {
    shape(ctx, '#f5d68c', 'M-3 -12h6v3h4v18H-7V-9h4Z')
    shape(ctx, '#4e8a9a', 'M-7 -4h14v14H-7Z')
    shape(ctx, '#a2ffec', 'M-1 -2h2v3h3v2H1v3h-2V3h-3V1h3Z')
  } else if (type === 'peca') {
    shape(ctx, '#a6b9ca', 'M-4 -11H4V-7L9 -8 12 -2 8 0 11 5 7 9 2 7 2 11H-4V7L-9 8-12 2-8 0-11-5-7-9-4-7Z')
    ellipse(ctx, '#182538', 0, 0, 5, 5)
  } else {
    shape(ctx, '#8297af', 'M-11 -6 6-9 12 3 11 8-8 11-11 5Z')
    shape(ctx, '#ceddd7', 'M-11 -6 6-9 12 3-7 6Z')
    shape(ctx, '#78a0aa', 'M-10 -5 5-8 6-6-9-3Z')
  }
}

function rock(ctx) {
  shape(ctx, '#211f357a', 'm-16 -4 27 1 22 8 -33 0Z')
  shape(ctx, '#5a384e', 'm-15 0 5-9 10-3 12 8-2 5Z')
  shape(ctx, '#dc8a72', 'm-15 0 5-9 10-3 5 4-13 2Z')
  shape(ctx, '#392b43', 'm-2-4 7-4 7 4-2 5h-8Z')
}

function equipment(ctx, item) {
  const { type } = item
  ellipse(ctx, '#35233f8a', 4, 0, 19, 5)
  if (type === 'painel_solar') {
    shape(ctx, '#243448', 'M-5 1v-16H5V1ZM-23 -8l6-22h37l6 22Z')
    shape(ctx, '#6cb5cc', 'M-20 -11l5-16h33l5 16Z')
    shape(ctx, '#36597b', 'M-17 -19l2-7h9l-1 7ZM-5-19l1-7H6v7ZM8-19v-7h9l2 7ZM-19-12l2-6h10v6ZM-5-12v-6H6v6ZM8-12v-6h11l2 6Z')
  } else if (vivo(item)) {
    shape(ctx, '#155155', 'M0 0-16-12-15-18-2-10 6-24 11-20 6-7 17-12 13-4Z')
    shape(ctx, '#7ee3be', 'M-15-18-5-11 0-2ZM0-3 6-24 11-20ZM5-1 17-12 13-4Z')
  } else if (['monte', 'ruina', 'carcaca'].includes(type)) {
    rock(ctx)
  } else {
    ctx.translate(0, -9)
    component(ctx, type)
  }
}

function shelter(ctx) {
  shape(ctx, '#29203c80', 'M-48 0H45L60 12H-29Z')
  shape(ctx, '#182438', 'M-48 -28L-40 -38H41L48 -30V0H-48Z')
  shape(ctx, '#8196aa', 'M-46 -26H27V-2H-46Z')
  shape(ctx, '#efdec9', 'M-46 -28L-39 -36H39L29 -28Z')
  shape(ctx, '#b2c2c3', 'M-42 -26h5v20h-5ZM-33 -26h5v20h-5ZM-24 -26h5v20h-5ZM-15 -26h5v20h-5ZM-6 -26h5v20h-5ZM3 -26h5v20H3ZM12 -26h5v20h-5Z')
  shape(ctx, '#fa995a', 'M17 -2V-26L25 -36H36L25 -26V-2Z')
  shape(ctx, '#40536d', 'M30 -28L40 -35 46 -29V-6H30Z')
  shape(ctx, '#8ff8dd', 'M32 -26h12v2H32Z')
  shape(ctx, '#ffc887', 'M33 -20h10v15H33Z')
}

export function camera(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false })
  const sky = document.createElement('canvas')
  const art = {}
  const tracking = new Tracking()
  let frame, state, scene, zoom, w, h, dpr, hits = []
  let yaw = 0, pitch = 0, dynamic = false, facing, covered = false
  function schedule() {
    if (!covered && !frame && state) frame = requestAnimationFrame(draw)
  }
  for (const name of ['horizonte', 'planicie', 'rumos', 'mineral', 'modulo']) {
    const image = art[name] = new Image()
    image.onload = () => {
      if (name === 'horizonte' || name === 'planicie') sky.width = 0
      schedule()
    }
    image.src = './' + name + '.svg'
  }

  function resize() {
    w = canvas.clientWidth
    h = canvas.clientHeight
    // A resolução nativa evita reamostragem em telas Retina. O teto vale
    // também para o fundo, que muda apenas com a tela ou a vista discreta.
    dpr = Math.min(devicePixelRatio || 1, 3, Math.sqrt(4100000 / (w * h)))
    const width = Math.round(w * dpr), height = Math.round(h * dpr)
    if (width !== canvas.width || height !== canvas.height) {
      canvas.width = width
      canvas.height = height
    }
    if (sky.width === width && sky.height === height) return
    sky.width = width
    sky.height = height
    const layer = sky.getContext('2d')
    const split = Math.ceil(height * (0.38 + pitch * 0.05))
    const sw = Math.max(width * 1.5, split * 2400 / 360)
    const gw = Math.max(width * 1.15, (height - split) * 1000 / 660)
    const offset = (yaw > 4 ? yaw - 8 : yaw) / 8
    layer.fillStyle = '#222438'
    layer.fillRect(0, 0, width, height)
    if (art.horizonte.naturalWidth) layer.drawImage(art.horizonte, (width - sw) * (0.5 + offset), 0, sw, split)
    if (art.planicie.naturalWidth) layer.drawImage(art.planicie, (width - gw) * (0.5 + offset), split, gw, height - split)
  }

  function hit(screen, id, x, y, width, height) {
    hits.push({ screen, id, x, y, rx: Math.max(22, width / 2), ry: Math.max(22, height / 2) })
  }
  function robot(x, y, size, angle, phase, screen) {
    const direction = octant(90 - angle * 180 / Math.PI + yaw * 45, screen === 'explore' ? facing : null)
    if (screen === 'explore') facing = direction
    const sprite = art.rumos, slot = sprite.naturalWidth / 5
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(size / 120, size / 120)
    ellipse(ctx, '#2b1a3388', 4, 1, 58, 10)
    if (direction > 4) ctx.scale(-1, 1)
    if (slot) ctx.drawImage(sprite, Math.min(direction, 8 - direction) * slot, 0, slot, sprite.naturalHeight,
      -70, -119 + 1.6 * Math.sin(phase), 140, 134)
    ctx.restore()
    hit(screen, null, x, y - size * 0.46, size * 0.84, size)
  }
  function cabin({ body, heading, phase }) {
    const size = Math.min(w * 0.96, h * 0.86, 730) * zoom
    const k = size / 440, x = (w - size) / 2, y = h * 0.495 - 155 * k
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(k, k)
    if (art.modulo.naturalWidth) ctx.drawImage(art.modulo, 0, 0)
    const parts = state.expedition?.locker ?? []
    for (const [i, part] of parts.entries()) {
      ctx.save()
      ctx.translate(219 + (i % 4) * 40, i < 4 ? 98 : 135)
      component(ctx, part.type)
      ctx.restore()
    }
    ctx.restore()
    hit('base', state.inside.id, w / 2, y + 145 * k, size, 280 * k)
    hit('build', null, x + 279 * k, y + 117 * k, 180 * k, 94 * k)
    const room = scene.items.find((o) => o.id === state.inside.id)
    const exit = room && state.body.crossing ? clamp((boxPoint(body, room).x - 38) / 22, 0, 1) : 0
    robot(x + (154 + exit * 252) * k, y + (232 - exit * 42) * k, 100 * k, heading, phase, 'explore')
  }

  function landscape({ body, center, heading, phase }) {
    const scale = Math.min(w / 55, h / 90, 10) * zoom
    if (dynamic) center = body
    const anchor = dynamic ? h / 2 + scale * 7.2 : h * 0.625
    const depth = anchor - h * (0.38 + pitch * 0.05)
    const cos = Math.cos(yaw * Math.PI / 4), sin = Math.sin(yaw * Math.PI / 4)
    function project(p) {
      const q = local(center, p)
      const dx = q.x - center.x, dy = q.y - center.y
      const distance = (dy * cos - dx * sin) * scale * 0.74
      const ratio = distance < 0 ? depth / (depth - distance) : 1 + distance / (depth * 2)
      return { x: w * 0.5 + (dx * cos + dy * sin) * scale * ratio,
        y: anchor + distance * Math.min(1, ratio), size: scale * ratio }
    }
    // As pedras acompanham o solo. Só os sinais já transmitidos pelos
    // instrumentos aparecem como cristais que o jogador pode investigar.
    const col = Math.floor(center.x / 13), row = Math.floor(center.y / 13)
    const count = Math.ceil(w / scale / 13), far = Math.max(11, Math.ceil(h / scale / 13))
    const cols = Math.ceil(Math.abs(cos) * count + Math.abs(sin) * far)
    const rows = Math.ceil(Math.abs(sin) * count + Math.abs(cos) * far)
    for (let j = row - rows; j <= row + rows; j++) for (let i = col - cols; i <= col + cols; i++) {
      if (noise(i, j, 12) < 0.45) continue
      const q = project({ x: (i + noise(i, j, 4)) * 13, y: (j + noise(i, j, 7)) * 13 })
      if (q.x < -32 || q.x > w + 32 || q.y > h + 32) continue
      const k = q.size * (0.016 + 0.105 * noise(i, j, 39) ** 3)
      ctx.save()
      ctx.translate(q.x, q.y)
      ctx.scale(k, k)
      rock(ctx)
      ctx.restore()
    }
    if (state.probe) {
      const tip = project(body)
      ctx.beginPath()
      ctx.moveTo(tip.x, tip.y)
      for (const part of state.probe) {
        const p = project(centro(part))
        ctx.lineTo(p.x, p.y)
      }
      ctx.lineWidth = 5
      ctx.strokeStyle = '#fde4a1'
      ctx.stroke()
      ctx.lineWidth = 2
      ctx.strokeStyle = '#68354c'
      ctx.stroke()
    }
    const objects = []
    function add(item, type) {
      const p = project(item)
      const pad = (type === 'conteiner' ? 55 : 20) * p.size
      if (p.y < anchor - depth + h * 0.015 || p.y > h + pad || p.x < -pad || p.x > w + pad) return
      objects.push({ ...p, item, type })
    }
    for (const item of scene.items) add(item, item.type)
    for (const signal of state.expedition?.science?.signals ?? []) add(signal, 'mineral')
    for (const orb of state.team) if (orb.player !== state.player && !orb.body.inside) add(orb, 'other')
    for (const scout of state.scouts) add(scout, 'scout')
    for (const { item, type, x, y, size } of objects.sort((a, b) => a.y - b.y)) {
      if (type === 'other' || type === 'scout') {
        robot(x, y, size * (type === 'other' ? 11 : 6), item.body?.angle ?? item.angle, 0, 'crew')
      } else if (type === 'conteiner') {
        ctx.save()
        ctx.translate(x, y + size * 7)
        ctx.scale(size, size)
        shelter(ctx)
        ctx.restore()
        hit('base', item.id, x, y - size * 12, 96 * size, 38 * size)
      } else if (type === 'mineral') {
        const width = size * (item.available ? 9 : 6)
        if (art.mineral.naturalWidth) ctx.drawImage(art.mineral, x - width / 2, y - width * 0.89, width, width)
        hit('research', item.id, x, y - width * 0.37, width, width)
      } else {
        ctx.save()
        ctx.translate(x, y)
        const k = size * (type === 'painel_solar' ? 0.34 : 0.23)
        ctx.scale(k, k)
        equipment(ctx, item)
        ctx.restore()
        hit('inspect', item.id, x, y - k * 10, k * 34, k * 24)
      }
    }
    const p = project(body)
    robot(p.x, p.y, p.size * 15.6, heading, phase, 'explore')
  }

  function draw() {
    frame = null
    const now = performance.now()
    if (!canvas.clientWidth || !canvas.clientHeight) return
    const pose = tracking.frame(now, state, 1.8)
    hits = []
    resize()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(sky, 0, 0)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    if (state.meteo?.critical || state.weather === 'Poeira em suspensão') {
      ctx.fillStyle = state.weather.endsWith('água') ? '#23446480' : state.meteo.critical ? '#c37647aa' : '#db875435'
      ctx.fillRect(0, 0, w, h)
    }
    if (state.inside) cabin(pose)
    else landscape(pose)
    window.orbeFrame?.(canvas, 'global', dpr, pose.body, state.t, performance.now() - now)
    if (pose.active) schedule()
  }
  new ResizeObserver(schedule).observe(canvas)
  return {
    cover(open) {
      covered = open
      if (covered) {
        cancelAnimationFrame(frame)
        frame = null
      } else schedule()
    },
    orient(direction, tilt, enabled) {
      if (direction === yaw && tilt === pitch && dynamic === enabled) return
      if (direction !== yaw || tilt !== pitch) sky.width = 0
      yaw = direction
      pitch = tilt
      dynamic = enabled
      schedule()
    },
    update(map, view, level) {
      if (view.sceneId !== state?.sceneId || view.player !== state?.player) facing = undefined
      if (view !== state) tracking.receive(view, performance.now())
      scene = map
      state = view
      zoom = level
      schedule()
    },
    pick(x, y) {
      return hits.findLast((o) => Math.abs(x - o.x) <= o.rx && Math.abs(y - o.y) <= o.ry)
    },
  }
}
