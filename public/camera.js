import { clamp, dist } from './land.js'
import { render, renderBody, foreground, sensory } from './pixels.js'
import { landscape } from './landscape.js'
import { createRealisticRenderer } from './realistic.js'

export function visibleSize(width, height, zoom) {
  const unit = Math.max(2.25 * zoom, width / 980, height / 660)
  return { width: Math.max(1, width) / unit, height: Math.max(1, height) / unit }
}

const point = (p) => ({ x: p.x, y: p.y, height: p.height || 0 })
const margin = 11
const cover = 18

// Interpole somente o intervalo já observado. Nunca avance o corpo para
// uma posição prevista, que poderia estar atrás de uma barreira.
export class Tracking {
  sample(now) {
    const { from, to, start, duration } = this
    const fraction = duration ? clamp((now - start) / duration, 0, 1) : 1
    const mix = (key) => from[key] + (to[key] - from[key]) * fraction
    return { x: mix('x'), y: mix('y'), height: mix('height') }
  }
  receive(s, now) {
    const p = point(s.body)
    const next = now - this.receivedAt
    const discontinuity =
      this.run !== s.sceneId ||
      !this.to ||
      next > 900 ||
      this.held !== s.body.held ||
      s.body.held ||
      dist(p, this.to) > 14 ||
      s.t < this.time
    this.run = s.sceneId
    this.held = s.body.held
    this.time = s.t
    this.receivedAt = now
    if (discontinuity || s.paused || s.ended || s.body.sleepUntil) {
      this.from = this.to = p
      this.start = now
      this.duration = 0
      this.previous = p
      if (discontinuity) this.center = p
      this.phase = 0
    } else if (p.x !== this.to.x || p.y !== this.to.y || p.height !== this.to.height) {
      this.from = this.sample(now)
      this.to = p
      this.start = now
      this.duration = clamp(next + 18, 110, 400)
    }
  }
  frame(now, s, allowance = margin) {
    const body = this.sample(now)
    const elapsed = clamp(now - (this.last ?? now), 0, 64)
    this.last = now
    const rolling = s.plan?.kind === 'rolar' && !s.paused && !s.body.held
    const interpolating = now < this.start + this.duration
    this.phase += dist(this.previous, body) * 0.75
    this.previous = body
    const delta = dist(body, this.center)
    const still = s.paused || s.body.held
    const gap = rolling || interpolating ? allowance : 0
    const shifting = !still && delta > gap + 0.005
    if (shifting) {
      const amount = (1 - gap / delta) * (1 - Math.exp(-elapsed / (gap ? 80 : 155)))
      this.center = {
        x: this.center.x + (body.x - this.center.x) * amount,
        y: this.center.y + (body.y - this.center.y) * amount,
      }
    } else if (!still && !gap) this.center = body
    if (!rolling && !interpolating) this.phase = 0
    return { body, center: this.center, phase: this.phase, active: interpolating || shifting }
  }
}

// Amplie a arte com bordas nítidas uma vez. A composição final em pixels
// da tela conserva frações de pixel durante o deslocamento da câmera.
function layer() {
  const base = document.createElement('canvas'),
    scaled = document.createElement('canvas')
  return (pixels, factor) => {
    const { width, height, data } = pixels
    if (base.width !== width || base.height !== height) {
      base.width = width
      base.height = height
    }
    base.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0)
    if (scaled.width !== width * factor || scaled.height !== height * factor) {
      scaled.width = width * factor
      scaled.height = height * factor
    }
    const ctx = scaled.getContext('2d')
    ctx.imageSmoothingEnabled = false
    ctx.globalCompositeOperation = 'copy'
    ctx.drawImage(base, 0, 0, scaled.width, scaled.height)
    return scaled
  }
}

function drawWhisper(ctx, x, y, text, alpha, maxW) {
  if (!text || alpha <= 0.01) return
  ctx.save()
  ctx.globalAlpha = clamp(alpha, 0, 1)
  ctx.font = '500 12px "Segoe UI", system-ui, sans-serif'
  const words = text.trim().split(/\s+/)
  const lines = []
  let line = ''
  for (const word of words) {
    const test = line ? line + ' ' + word : word
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line)
      line = word
      if (lines.length === 2) break
    } else {
      line = test
    }
  }
  if (line && lines.length < 3) lines.push(line)
  if (lines.length === 3 && words.join(' ').length > lines.join(' ').length) {
    lines[2] = lines[2].replace(/\s*\S*$/, '') + '…'
  }
  const lh = 16
  const padX = 12,
    padY = 8
  const textW = Math.max(...lines.map((l) => ctx.measureText(l).width))
  const bw = textW + padX * 2
  const bh = lines.length * lh + padY * 2 - 2
  const bx = clamp(x - bw / 2, 12, ctx.canvas.width - bw - 12)
  const by = clamp(y - bh - 12, 12, ctx.canvas.height - bh - 12)

  ctx.shadowColor = 'rgba(4, 14, 12, 0.45)'
  ctx.shadowBlur = 16
  ctx.shadowOffsetY = 5
  ctx.fillStyle = 'rgba(12, 26, 24, 0.84)'
  ctx.strokeStyle = 'rgba(164, 232, 200, 0.34)'
  ctx.lineWidth = 1.1
  ctx.beginPath()
  ctx.roundRect(bx, by, bw, bh, 11)
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.stroke()

  ctx.fillStyle = '#effaf3'
  ctx.textBaseline = 'top'
  lines.forEach((l, i) => ctx.fillText(l, bx + padX, by + padY + i * lh))
  ctx.restore()
}

export function camera(canvas) {
  const ctx = canvas.getContext('2d', { alpha: true })
  const track = new Tracking(),
    terrain = layer(),
    globalView = landscape(ctx),
    coverLayer = layer(),
    character = layer()

  // Camada WebGL2 dedicada atrás do canvas interativo (fallback automático para 2D)
  let glCanvas = canvas.parentElement?.querySelector('#view-gl') ?? null
  if (!glCanvas && canvas.parentElement) {
    glCanvas = document.createElement('canvas')
    glCanvas.id = 'view-gl'
    glCanvas.setAttribute('aria-hidden', 'true')
    canvas.parentElement.insertBefore(glCanvas, canvas)
  }
  let realistic = null
  if (glCanvas) {
    try {
      realistic = createRealisticRenderer(glCanvas)
    } catch (err) {
      console.warn('Orbe Vivo: usando renderização 2D alternativa.', err)
      realistic = null
    }
    if (!realistic) glCanvas.hidden = true
  }

  let overlay = {
    pointerWorld: null,
    place: '',
    move: false,
    whisper: null,
    carePulse: null,
    onFrame: null,
  }

  const view = {
    width: 0,
    height: 0,
    center: null,
    realistic: Boolean(realistic),
    update,
    locate,
    setOverlay(patch) {
      Object.assign(overlay, patch)
    },
    pick(wx, wy) {
      return realistic && scene && state ? realistic.pick(wx, wy, scene, state, mode) : null
    },
  }

  let scene, state, mode, manual, cache, scale, frameId
  function locate() {
    track.center = track.sample(performance.now())
  }
  function update(map, s, tab, zoom, pan) {
    if (s !== state) track.receive(s, performance.now())
    if (sensory(tab) && mode !== tab) locate()
    scene = map
    state = s
    mode = tab
    scale = zoom
    manual = pan
    if (frameId) cancelAnimationFrame(frameId)
    draw()
  }
  function sizeTarget(el, w, h) {
    if (el.width !== w) el.width = w
    if (el.height !== h) el.height = h
  }
  function drawOverlays(w, h, focus, body, dpi) {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const sx = canvas.width / w,
      sy = canvas.height / h
    const toScreen = (wx, wy) => ({
      x: canvas.width / 2 + (wx - focus.x) * sx,
      y: canvas.height / 2 + (wy - focus.y) * sy,
    })

    // Anel tátil ao colocar objeto ou mover o bichinho
    if (overlay.pointerWorld && mode === 'global') {
      const p = toScreen(overlay.pointerWorld.x, overlay.pointerWorld.y)
      if (overlay.place) {
        ctx.save()
        ctx.strokeStyle = 'rgba(218, 252, 232, 0.82)'
        ctx.fillStyle = 'rgba(134, 228, 184, 0.16)'
        ctx.lineWidth = 1.5 * dpi
        ctx.beginPath()
        ctx.ellipse(p.x, p.y, 9 * sx, 5.2 * sy, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
        ctx.restore()
      } else if (overlay.move || state.body.held) {
        const bp = toScreen(body.x, body.y - (state.body.held ? 9 : 0))
        ctx.save()
        if (overlay.move && !state.body.held) {
          ctx.setLineDash([4 * dpi, 4 * dpi])
          ctx.strokeStyle = 'rgba(148, 240, 212, 0.55)'
          ctx.lineWidth = 1.3 * dpi
          ctx.beginPath()
          ctx.moveTo(bp.x, bp.y)
          ctx.lineTo(p.x, p.y)
          ctx.stroke()
          ctx.setLineDash([])
        }
        ctx.strokeStyle = 'rgba(164, 246, 224, 0.72)'
        ctx.lineWidth = 1.5 * dpi
        ctx.beginPath()
        ctx.ellipse(p.x, p.y, 8 * sx, 4.5 * sy, 0, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }
    }

    // Fala flutuante translúcida sobre o Orbe no mundo
    if (overlay.whisper && (mode === 'global' || mode === 'known')) {
      const age = (performance.now() - overlay.whisper.at) / 1000
      if (age < 8.5) {
        const fade = age < 0.35 ? age / 0.35 : age > 7.0 ? (8.5 - age) / 1.5 : 1
        const bp = toScreen(body.x, body.y - (state.body.held ? 14 : 9))
        ctx.save()
        ctx.scale(dpi, dpi)
        drawWhisper(ctx, bp.x / dpi, bp.y / dpi, overlay.whisper.text, fade, Math.min(250, canvas.clientWidth * 0.42))
        ctx.restore()
      } else {
        overlay.whisper = null
      }
    }
  }

  function draw() {
    frameId = 0
    if (!scene || !state) return
    const sensor = sensory(mode)
    const { body, center, phase, active } = track.frame(performance.now(), state, sensor ? 3 : margin)
    const focus = sensor ? { x: Math.round(state.body.x), y: Math.round(state.body.y) } : manual || center
    view.center = focus
    const { width: w, height: h } = sensor
      ? { width: 160, height: 144 }
      : visibleSize(canvas.clientWidth, canvas.clientHeight, scale)
    view.width = w
    view.height = h
    const dpi = Math.min(2, window.devicePixelRatio || 1)
    const pxW = Math.max(1, Math.round(canvas.clientWidth * dpi))
    const pxH = Math.max(1, Math.round(canvas.clientHeight * dpi))

    if (sensor) {
      const density = clamp(Math.ceil(Math.min(canvas.clientWidth / w, canvas.clientHeight / h) * dpi), 1, 12)
      sizeTarget(canvas, w * density, h * density)
    } else {
      sizeTarget(canvas, pxW, pxH)
    }

    const useRealistic = Boolean(realistic) && (mode === 'global' || mode === 'known')
    if (glCanvas) glCanvas.hidden = !useRealistic

    if (useRealistic) {
      sizeTarget(glCanvas, pxW, pxH)
      const info = realistic.draw(
        scene,
        state,
        mode,
        focus,
        w,
        h,
        body,
        phase,
        overlay.pointerWorld,
        overlay.carePulse,
      )
      drawOverlays(w, h, focus, body, dpi)
      if (overlay.onFrame) overlay.onFrame(info, focus)
      if (!document.hidden) frameId = requestAnimationFrame(draw)
      return
    }

    if (mode === 'global') {
      globalView(scene, state, focus, w, h, body, phase)
      if (active) frameId = requestAnimationFrame(draw)
      return
    }

    const sx = canvas.width / w,
      sy = canvas.height / h
    const factor = clamp(Math.ceil(Math.max(sx, sy)) + (sensor ? 1 : 0), 2, 13)
    // Oclusão e alcance dependem da última posição confirmada. A interpolação
    // mexe na câmera, sem conceder ao sensor acesso ao terreno oculto.
    const id = [
      state.sceneId,
      mode,
      w,
      h,
      factor,
      state.level,
      sensor && state.t,
      sensor && state.body.x,
      sensor && state.body.y,
    ].join('-')
    if (!cache || cache.id !== id || cache.revision !== scene || dist(focus, cache.origin) > cover - 2) {
      const anchor = sensor ? state.body : focus
      const origin = { x: Math.round(anchor.x), y: Math.round(anchor.y) }
      const border = sensor ? 0 : cover
      const pixels = render(
        { ...scene, ...state },
        mode,
        Math.ceil(w) + border * 2,
        Math.ceil(h) + border * 2,
        origin,
        0,
        sensor,
      )
      cache = {
        id,
        origin,
        width: pixels.width,
        height: pixels.height,
        revision: scene,
        bitmap: terrain(pixels, factor),
        left: origin.x - Math.floor(pixels.width / 2),
        top: origin.y - Math.floor(pixels.height / 2),
      }
    }
    ctx.imageSmoothingEnabled = true
    if (sensor) {
      ctx.fillStyle = '#132420'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
    ctx.drawImage(
      cache.bitmap,
      (focus.x - cache.left - w / 2) * factor,
      (focus.y - cache.top - h / 2) * factor,
      w * factor,
      h * factor,
      0,
      0,
      canvas.width,
      canvas.height,
    )
    if (sensor) return
    const shape = Math.sin(phase) * 0.055
    const x = canvas.width / 2 + (body.x - focus.x) * sx,
      y = canvas.height / 2 + (body.y - focus.y) * sy
    const glyph = character(
      renderBody(
        { ...state.body, ...body, sleepUntil: state.body.sleepUntil || state.plan?.kind === 'descanso' },
        phase,
      ),
      factor,
    )
    const dx = sx * (1 - shape),
      dy = sy * (1 + shape)
    ctx.drawImage(glyph, x - 16 * dx, y + 7 * sy - 33 * dy, 32 * dx, 40 * dy)
    if (!state.body.held && mode !== 'path') {
      const front = foreground(mode === 'known' ? Object.values(scene.seen) : scene.items, body)
      if (front)
        ctx.drawImage(
          coverLayer(front, factor),
          canvas.width / 2 + (Math.round(body.x) - focus.x - 16) * sx,
          canvas.height / 2 + (Math.round(body.y) - focus.y - 26) * sy,
          32 * sx,
          40 * sy,
        )
    }
    if (active) frameId = requestAnimationFrame(draw)
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && scene && state && !frameId) draw()
  })

  return view
}
