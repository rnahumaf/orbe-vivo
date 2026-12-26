import { boxPoint, clamp, vivo } from './land.js'
import { detail, projection, scree } from './perspective.js'
import { centro } from './soil.js'
import { touchResolution } from './resolution.js'
import { Tracking } from './tracking.js'
import { octant } from './orientation.js'

const paths = new Map()
function outline(path) {
  if (!paths.has(path)) paths.set(path, new Path2D(path))
  return paths.get(path)
}

function shape(ctx, color, path) {
  ctx.fillStyle = color
  ctx.fill(outline(path))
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

// As silhuetas distantes usam o tom dominante do material. Um único
// contorno substitui detalhes que ocupariam menos de um pixel.
function silhouette(ctx, type, level) {
  if (type === 'mineral') {
    shape(ctx, '#519793', 'M-50 0-36-39-5-83 16-38 44-47 50 0Z')
    if (level) {
      shape(ctx, '#89dac5', 'M-36-39-5-83 2-33Z')
      shape(ctx, '#44384e', 'M-50 0-20-18 15-13 42-21 50 0Z')
    }
    if (level > 1) shape(ctx, '#266276', 'M2-33 16-38 44-47 14-14Z')
  } else if (type === 'conteiner') {
    shape(ctx, '#88909d', 'M-48 0V-29L-37-38H39L48-29V0Z')
    if (level) shape(ctx, '#d4c2b2', 'M-48-28-37-38H39L29-28Z')
    if (level > 1) {
      shape(ctx, '#443d58', 'M29 0V-28L39-38 48-29V0ZM-40 -25h4v22h-4ZM-28 -25h4v22h-4ZM-16 -25h4v22h-4ZM-4 -25h4v22h-4Z')
      shape(ctx, '#ec9c67', 'M16 0V-28L26-38H35L24-28V0Z')
      shape(ctx, '#8ff8dd', 'M32-24h12v3H32Z')
    }
  } else {
    const color = type === 'painel_solar' ? '#517997' : type === 'fio' ? '#b4784b' :
      type === 'pilha' ? '#a5a579' : ['monte', 'ruina', 'carcaca'].includes(type) ? '#79505b' : '#76959a'
    shape(ctx, color, 'M-50-6-44-52 18-70 49-53 44-5Z')
    if (level) shape(ctx, '#b8c4bd', 'M-44-52 18-70 49-53-14-39Z')
    if (level > 1) {
      shape(ctx, '#324458', 'M-13-37 44-50 37-12-13-8Z')
      if (type === 'pilha') shape(ctx, '#a2ffec', 'M7-22v-5h7v-7h5v7h7v5h-7v7h-5v-7Z')
      if (type === 'circuito') shape(ctx, '#fcce84', 'M-9-22h13v-10h20v4H8v10H-9Z')
    }
  }
}

function simpleOrb(ctx, level, face) {
  if (!level) {
    shape(ctx, '#929999', 'M-45-46-18-88 28-79 43-35 11 0H-30Z')
    return
  }
  shape(ctx, '#253246', 'M-33-42H34L26-1H-24Z')
  shape(ctx, '#93a5aa', 'M-39-50-28-83 6-95 37-76 40-43 18-20-19-25Z')
  shape(ctx, '#e5d8b5', 'M-39-50-28-83 6-95 37-76 2-54Z')
  const mask = ['M-30-72H30V-39H-30Z', 'M-10-73H36V-46L-9-37Z', 'M22-76H35L43-48 23-41Z',
    'M-33-64H-10V-43L-33-47Z', 'M-22-72H22V-40H-22Z']
  shape(ctx, '#20384c', mask[face])
  if (face < 3) shape(ctx, '#8ce6d5', ['M-14-64h6v14h-6Z', 'M14-65h6v14h-6Z', 'M31-68h5l2 16h-5Z'][face])
}

function closeOrb(ctx, face, phase) {
  // Origem comum ao desenho de 140 × 134 unidades em rumos.svg.
  ctx.translate(-70, -119 + 1.6 * Math.sin(phase))
  ctx.strokeStyle = '#61778c'
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  const axle = [24, 16, 11, 16, 24][face]
  for (const side of [-1, 1]) {
    const x = 70 + side * axle
    const y = 113 + 2 * Math.sin(phase * 2)
    ctx.beginPath()
    ctx.moveTo(x - 5, y)
    ctx.lineTo(x + 5, y)
    ctx.stroke()
  }
  ctx.translate(10 + [0, 7, 13, 9, 0][face], [0, -1, -3, -6, -7][face])
  shape(ctx, '#bb8d5e', 'M30 29 39 24 41 28 33 32Z')
  ellipse(ctx, '#ffebaf', 31, 14, 2.6, 2.6)
  shape(ctx, '#fff9dd', 'M29 46Q42 19 72 28Q45 24 29 46')
  shape(ctx, '#607382', 'M38 34 48 37 48 39 36 36ZM42 31 52 34 53 36 40 33Z')
  for (const x of [32, 85]) ellipse(ctx, '#4a6170', x, 38, 1.45, 1.45)
  if (face === 2) {
    ctx.strokeStyle = '#5c6e74'
    ctx.lineWidth = 1.3
    ctx.stroke(outline('M26 47Q37 30 57 28L64 37 81 37M27 81 42 82 49 94 70 94 78 87M56 38l-7 13'))
    shape(ctx, '#345361', 'M52 64l7-2v2l-7 2ZM52 69l7-2v2l-7 2ZM52 74l7-2v2l-7 2Z')
    shape(ctx, '#233848', 'M53 80h15v5H53Z')
    shape(ctx, '#ffb347', 'M54 81h7v2h-7Z')
    ctx.strokeStyle = '#678e98'
    ctx.stroke(outline('M72 50q8-8 21-3M73 56l9-6'))
    ellipse(ctx, '#ddfffa', 89, 58, 2, 3)
  } else if (face < 2) {
    const x = face ? 44 : 30
    ctx.translate(x, 46)
    shape(ctx, '#6695a2', 'M0 14Q1 0 16 0H42L30 2H16Q3 2 0 14')
    shape(ctx, '#72999f', 'M5 15 15 5H23L11 15Z')
    ellipse(ctx, '#e9fffb', face ? 20 : 16, 12, 2, 3)
  } else {
    for (const x of [42, 78]) ellipse(ctx, '#bad2d9', x, 50, 1.5, 1.5)
    shape(ctx, '#355161', 'M44 87H74L67 92H52Z')
    shape(ctx, '#86ffe7', 'M53 88h12v2H53Z')
  }
}

export function camera(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false })
  const sky = document.createElement('canvas')
  const art = {}
  const tracking = new Tracking()
  const stones = scree()
  const resolution = touchResolution(3, 1.5, 1)
  let animated = false
  let visor = false, sector = 0, look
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

  function resize(now) {
    w = canvas.clientWidth
    h = canvas.clientHeight
    // O HUD continua na resolução da tela. Só o Canvas ajusta a escala
    // quando vários quadros consecutivos passam do tempo de desenho.
    const limit = resolution(now, animated ? 0 : undefined)
    dpr = Math.min(devicePixelRatio || 1, limit, Math.sqrt(4100000 / (w * h)))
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
    const offset = (sector > 4 ? sector - 8 : sector) / 8
    layer.fillStyle = '#222438'
    layer.fillRect(0, 0, width, height)
    if (art.horizonte.naturalWidth) layer.drawImage(art.horizonte, (width - sw) * (0.5 + offset), 0, sw, split)
    if (art.planicie.naturalWidth) layer.drawImage(art.planicie, (width - gw) * (0.5 + offset), split, gw, height - split)
  }

  function hit(screen, id, x, y, width, height) {
    hits.push({ screen, id, x, y, rx: Math.max(22, width / 2), ry: Math.max(22, height / 2) })
  }
  function robot(x, y, size, angle, phase, screen, range) {
    const own = screen === 'explore'
    const level = own ? (zoom > 1 ? 3 : zoom < 1 ? 1 : 2) : detail(size, range)
    const direction = octant(90 - angle * 180 / Math.PI + sector * 45, own ? facing : null)
    if (own) facing = direction
    const sprite = art.rumos, slot = sprite.naturalWidth / 5
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(size / 120, size / 120)
    ellipse(ctx, '#2b1a3388', 4, 1, 58, 10)
    if (direction > 4) ctx.scale(-1, 1)
    const face = Math.min(direction, 8 - direction)
    if (level < 2 || !slot) simpleOrb(ctx, level, face)
    else {
      ctx.drawImage(sprite, face * slot, 0, slot, sprite.naturalHeight,
        -70, -119 + 1.6 * Math.sin(phase), 140, 134)
      if (level === 3) closeOrb(ctx, face, phase)
    }
    ctx.restore()
    hit(screen, null, x, y - size * 0.46, size * 0.84, size)
  }
  function cabin({ body, heading, phase }) {
    const room = scene.items.find((o) => o.id === state.inside.id)
    const exit = room && state.body.crossing ? clamp((boxPoint(body, room).x - 38) / 22, 0, 1) : 0
    const size = Math.min(w * 0.96, h * 0.86, 730) * zoom * (visor ? 1.65 : 1)
    const k = size / 440, x = w / 2 - (visor ? 264 + exit * 103 : 220) * k
    const y = h * 0.495 - (visor ? 127 : 155) * k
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
    hit('base', state.inside.id, x + 220 * k, y + 145 * k, size, 280 * k)
    hit('build', null, x + 279 * k, y + 117 * k, 180 * k, 94 * k)
    if (visor) return
    robot(x + (154 + exit * 252) * k, y + (232 - exit * 42) * k, 100 * k, heading, phase, 'explore')
  }

  function stone(x, y, size, detail) {
    ctx.save()
    ctx.translate(x, y)
    if (!detail) {
      ctx.scale(size, size)
      shape(ctx, '#734350', 'M-.5 0-.18-.41.2-.47.5 0Z')
    } else {
      ctx.scale(size / 30, size / 30)
      rock(ctx)
      if (detail > 1) shape(ctx, '#b76a5c', 'M-10-1-7-7 3-7-4 0Z')
      if (detail === 3) shape(ctx, '#fbb181', 'M-8-10-2-12 3-11-9-8Z')
    }
    ctx.restore()
  }

  function landscape({ body, center, heading, phase }) {
    const scale = Math.min(w / 55, h / 90, 10) * zoom
    if (dynamic || visor) center = body
    const anchor = dynamic ? h / 2 + scale * 7.2 : h * 0.625
    const horizon = h * (0.38 + pitch * 0.05)
    const lens = visor ? Math.min(Math.max(w * 0.68, h * 0.42), h * 1.3) * zoom : 0
    const project = projection(center, w, scale, horizon, anchor, sector, lens)
    stones(center, project, w, h, stone)
    if (!visor && state.probe) {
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
      if (!p) return
      const pad = Math.max(3, (type === 'conteiner' ? 55 : 20) * p.size)
      if (p.y > h + pad || p.x < -pad || p.x > w + pad) return
      objects.push({ ...p, item, type })
    }
    for (const item of scene.items) add(item, item.type)
    for (const item of scene.landmarks ?? []) add(item, item.type)
    for (const signal of state.expedition?.science?.signals ?? []) add(signal, 'mineral')
    for (const orb of state.team) if (orb.player !== state.player && !orb.body.inside) add(orb, 'other')
    for (const scout of state.scouts) add(scout, 'scout')
    for (const { item, type, x, y, size, range } of objects.sort((a, b) => a.y - b.y)) {
      if (type === 'other' || type === 'scout') {
        robot(x, y, Math.max(3, size * (type === 'other' ? 11 : 6)), item.body?.angle ?? item.angle, 0, 'crew', range)
        continue
      }
      const base = type === 'conteiner', crystal = type === 'mineral'
      const width = Math.max(3, size * (base ? 96 : crystal ? item.available ? 9 : 6 : type === 'painel_solar' ? 17 : 7))
      const level = detail(width, range)
      if (level < 3) {
        ctx.save()
        ctx.translate(x, y)
        if (level > 0) ellipse(ctx, '#35233f66', width * 0.08, 0, width * 0.53, width * 0.075)
        ctx.scale(width / 100, width / 100)
        silhouette(ctx, type, level)
        ctx.restore()
      } else if (base) {
        ctx.save()
        ctx.translate(x, y + size * 7)
        ctx.scale(size, size)
        shelter(ctx)
        ctx.restore()
      } else if (crystal) {
        if (art.mineral.naturalWidth) ctx.drawImage(art.mineral, x - width / 2, y - width * 0.89, width, width)
      } else {
        ctx.save()
        ctx.translate(x, y)
        const k = size * (type === 'painel_solar' ? 0.34 : 0.23)
        ctx.scale(k, k)
        equipment(ctx, item)
        ctx.restore()
      }
      hit(base ? 'base' : crystal ? 'research' : 'inspect', item.id, x, y - width * (base ? 0.15 : 0.37),
        width, width * (base ? 0.4 : 0.86))
    }
    if (!visor) {
      const p = project(body)
      robot(p.x, p.y, p.size * 15.6, heading, phase, 'explore')
    }
  }

  function sight() {
    ctx.save()
    ctx.translate(w / 2, h / 2)
    ctx.strokeStyle = '#fff8dfe6'
    ctx.fillStyle = '#fffbe9'
    ctx.lineWidth = 1.3
    ctx.shadowColor = '#192035b0'
    ctx.shadowBlur = 3
    ctx.stroke(outline('M0 -16V-6M0 6V16M-16 0H-6M6 0H16'))
    const x = Math.min(438, w / 2 - 26), y = Math.min(270, h * 0.29, h / 2 - 132)
    if (y > 64) {
      ctx.beginPath()
      for (const i of [-1, 1]) for (const j of [-1, 1]) {
        ctx.moveTo(i * x, j * (y - 18))
        ctx.lineTo(i * x, j * y)
        ctx.lineTo(i * (x - 18), j * y)
      }
      ctx.stroke()
    }
    if (h >= 545) {
      ctx.translate(0, -y - (h > 695 ? 28 : 4))
      ctx.beginPath()
      ctx.moveTo(-72, 0)
      ctx.lineTo(72, 0)
      for (let i = -4; i <= 4; i++) {
        ctx.moveTo(i * 17, 0)
        ctx.lineTo(i * 17, i ? 5 : 8)
      }
      ctx.stroke()
      ctx.font = 'bold 13px system-ui'
      ctx.textAlign = 'center'
      ctx.fillText(sector * 45 + '°', 0, 23)
    }
    ctx.restore()
  }

  function draw() {
    frame = null
    const now = performance.now()
    if (!canvas.clientWidth || !canvas.clientHeight) return
    const pose = tracking.frame(now, state, 1.8)
    hits = []
    if (visor) look = octant(90 + pose.body.angle * 180 / Math.PI, look)
    const next = visor ? (look + yaw) % 8 : yaw
    if (sector !== next) sky.width = 0
    sector = next
    resize(now)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(sky, 0, 0)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    if (state.meteo?.critical || state.weather === 'Poeira em suspensão') {
      ctx.fillStyle = state.weather.endsWith('água') ? '#23446480' : state.meteo.critical ? '#c37647aa' : '#db875435'
      ctx.fillRect(0, 0, w, h)
    }
    if (state.inside) cabin(pose)
    else landscape(pose)
    if (visor) sight()
    window.orbeFrame?.(canvas, visor ? 'visor' : 'global', dpr, pose.body, state.t, performance.now() - now)
    animated = pose.active
    if (animated) schedule()
  }
  new ResizeObserver(schedule).observe(canvas)
  return {
    cover(open) {
      covered = open
      if (covered) {
        animated = false
        cancelAnimationFrame(frame)
        frame = null
      } else schedule()
    },
    first(enabled) {
      visor = enabled
      look = undefined
      schedule()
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
