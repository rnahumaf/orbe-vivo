import { clamp, dist, noise } from './land.js'
import { render, sensory } from './pixels.js'
import { createRealisticRenderer, surfaceElevation } from './realistic.js'
import { medidasConteiner } from './geometria.js'
import { DEFAULT_PITCH, projectSurface, surfacePoint, unprojectGround, viewBounds } from './view.js'

export function visibleSize(width, height, zoom) {
  const unit = Math.max(0.1, Math.min(4.2, width / 182, height / 168) * zoom, width / 760, height / 580)
  return { width: Math.max(1, width) / unit, height: Math.max(1, height) / unit }
}

const point = (p) => ({ x: p.x, y: p.y, z: p.z || 0, angle: p.angle ?? 0, spinL: p.spinL ?? 0, spinR: p.spinR ?? 0, pitch: p.pitch ?? 0, roll: p.roll ?? 0 })
const margin = 11
const cover = 18

// Interpole somente o intervalo já observado. Nunca avance o corpo para
// uma posição prevista, que poderia estar atrás de uma barreira.
export class Tracking {
  sample(now) {
    const { from, to, start, duration } = this
    const fraction = duration ? clamp((now - start) / duration, 0, 1) : 1
    const mix = (key) => from[key] + (to[key] - from[key]) * fraction
    const delta = to.angle - from.angle
    return { x: mix('x'), y: mix('y'), z: mix('z'), spinL: mix('spinL'), spinR: mix('spinR'),
      pitch: mix('pitch'), roll: mix('roll'),
      angle: from.angle + Math.atan2(Math.sin(delta), Math.cos(delta)) * fraction }
  }
  receive(s, now) {
    // A idade e os recibos do rádio podem mudar várias vezes durante a
    // mesma exposição. Só a chegada de outra pose reinicia a interpolação.
    if (s.t === this.time && s.sceneId === this.run && !s.paused && !s.ended && !s.body.desligado) return
    const p = point(s.body)
    const next = now - this.receivedAt
    const discontinuity =
      this.run !== s.sceneId ||
      !this.to ||
      next > 900 ||
      Math.abs(p.x - this.to.x) > 14 || dist(p, this.to) > 14 ||
      s.t < this.time
    this.run = s.sceneId
    this.time = s.t
    this.receivedAt = now
    if (discontinuity || s.paused || s.ended || s.body.desligado) {
      this.from = this.to = p
      this.start = now
      this.duration = 0
      this.previous = p
      if (discontinuity) this.center = p
      this.phase = 0
    } else if (p.x !== this.to.x || p.y !== this.to.y || p.z !== this.to.z || p.angle !== this.to.angle) {
      this.avgGap = this.avgGap ? this.avgGap * 0.65 + clamp(next, 50, 380) * 0.35 : clamp(next, 80, 340)
      this.from = this.sample(now)
      this.to = p
      this.start = now
      this.duration = clamp(Math.max(next, this.avgGap) + 18, 85, 400)
    }
  }
  frame(now, s, allowance = margin) {
    const body = this.sample(now)
    const elapsed = clamp(now - (this.last ?? now), 0, 64)
    this.last = now
    const movendo = ['deslocamento', 'pulso', 'passagem'].includes(s.plan?.kind) && !s.paused
    const interpolating = now < this.start + this.duration
    this.phase += dist(this.previous, body) * 0.75
    this.previous = body
    const delta = dist(body, this.center)
    const still = s.paused
    const gap = movendo || interpolating ? allowance : 0
    const shifting = !still && delta > gap + 0.005
    if (shifting) {
      const amount = (1 - gap / delta) * (1 - Math.exp(-elapsed / (gap ? 95 : 140)))
      this.center = {
        x: this.center.x + (body.x - this.center.x) * amount,
        y: this.center.y + (body.y - this.center.y) * amount,
      }
    } else if (!still && !gap) this.center = body
    if (!movendo && !interpolating) this.phase = 0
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

function particulas(ctx, ceu, tempo) {
  const w = ctx.canvas.width, h = ctx.canvas.height
  const { vento, chuva, areia } = ceu
  const quantidade = Math.round(w * h / 10000 * (chuva ? 9 : areia ? 11 : 1.4))
  ctx.save()
  ctx.lineWidth = chuva ? 1.2 : 1.7
  ctx.strokeStyle = chuva ? '#c6e1f778' : areia ? '#ffdb8794' : '#fff7ca75'
  ctx.beginPath()
  for (let i = 0; i < quantidade; i++) {
    const n = noise(i, 45), passo = tempo * (0.75 + 0.65 * n)
    const x = (noise(i, 29) * w + passo * vento * 2.1) % (w + 20) - 10
    const y = (noise(i, 22) * h + (chuva ? passo * 519 : 8 * Math.sin(n * 7 + passo))) % (h + 10)
    ctx.moveTo(x, y)
    ctx.lineTo(x + (chuva ? 3 : areia ? 13 * n : 2.6 * n), y + (chuva ? 17 : areia ? 1.2 : 0.55))
  }
  ctx.stroke()
  ctx.restore()
}

// Só conte quadros pedidos em sequência. O rádio pode passar segundos sem
// atualizar uma cena imóvel, e esse intervalo não mede o custo do desenho.
function touchResolution() {
  let factor = 1.15, hold = 0, previous
  const intervals = []
  return (now, wait) => {
    const elapsed = now - previous
    previous = now
    if (elapsed > 250) intervals.length = 0
    if (now >= hold && elapsed >= 5 && elapsed <= 250 && wait >= 0 && wait <= 18) {
      intervals.push(elapsed)
      if (intervals.length === 18) {
        intervals.sort((a, b) => a - b)
        const median = (intervals[8] + intervals[9]) / 2
        const before = factor
        if (median > 36 || (factor === 0.95 && median > 26)) factor = 0.75
        else if (median > 22 && factor > 0.95) factor = 0.95
        else if (intervals[16] < 19 && factor < 1.15) factor = factor === 0.75 ? 0.95 : 1.15
        // Mantenha a resolução por uma janela completa de medição e
        // evite realocar o buffer a cada oscilação de carga.
        if (before !== factor) hold = now + 12000
        intervals.length = 0
      }
    }
    return factor
  }
}

export function camera(canvas) {
  const ctx = canvas.getContext('2d', { alpha: true })
  const track = new Tracking(), terrain = layer()
  const touch = window.matchMedia('(pointer: coarse)').matches
  const ios = /iPhone|iPad|iPod/.test(navigator.platform) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const webkit = touch && !ios && /AppleWebKit/.test(navigator.userAgent) && !/Chrome\//.test(navigator.userAgent)
  const resolutions = new Map()
  let landscape, resized = false

  // A superfície e o robô ficam atrás da camada interativa.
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
      realistic = createRealisticRenderer(glCanvas, false, requestScene)
    } catch (err) {
      console.warn('Orbe Vivo: usando rasterização local.', err)
      const reserva = glCanvas.cloneNode(false)
      glCanvas.replaceWith(reserva)
      glCanvas = reserva
      realistic = createRealisticRenderer(reserva, true)
    }
    if (!realistic) glCanvas.hidden = true
  }

  let overlay = {
    ponteiro: null,
    whisper: null,
    peek: null,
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
      if ('whisper' in patch) clearTimeout(fadeTimer)
      if ('ponteiro' in patch && Object.keys(patch).length === 1 && lastInfo) {
        if (!frameId && !document.hidden && (mode === 'global' || mode === 'known'))
          frameId = requestAnimationFrame(inspect)
      } else requestScene()
    },
    pontoNoMapa({ clientX, clientY }) {
      const r = canvas.getBoundingClientRect()
      const x = ((clientX - r.left) / r.width - 0.5) * view.width
      const y = ((clientY - r.top) / r.height - 0.5) * view.height
      let p = mode === 'path' ? unprojectGround(x, y, view.center, orientation, Math.PI / 2)
        : surfacePoint(x, y, view.center, orientation, tilt, view.width)
      if (mode === 'global' || mode === 'known') {
        for (let i = 0; i < 5; i++) {
          const q = surfacePoint(x, y, view.center, orientation, tilt, view.width, surfaceElevation(scene, state, mode, p))
          if (dist(q, p) < 0.1) break
          p = q
        }
      }
      return { x: Math.round(p.x), y: Math.round(p.y) }
    },
    pick(wx, wy) {
      return realistic && scene && state
        ? realistic.pick(wx, wy, scene, state, mode, tilt, orientation)
        : null
    },
  }

  let scene,
    state,
    mode,
    manual,
    cache,
    scale,
    frameId,
    idleMs,
    lastPresented = -Infinity,
    fadeTimer,
    lastInfo,
    redraw = false,
    orientation = 0,
    tilt = DEFAULT_PITCH,
    perfFrames = 0,
    perfRebuilds = 0,
    perfSumMs = 0,
    perfComposeMs = 0,
    perfStamp = performance.now()
  function inspect() {
    frameId = 0
    if (redraw) return draw()
    if (!document.hidden) overlay.onFrame?.(lastInfo, overlay.ponteiro && view.pontoNoMapa(overlay.ponteiro))
  }
  function requestScene() {
    if (document.hidden || !state || !(mode === 'global' || mode === 'known' || mode === 'visor')) return
    if (touch && !redraw) idleMs = performance.now() - lastPresented
    redraw = true
    if (!frameId) frameId = requestAnimationFrame(draw)
  }
  function animateWhisper() {
    const elapsed = performance.now() - overlay.whisper.at
    if (elapsed < 350 || elapsed >= 7000) return requestScene()
    // Na parte opaca da fala a imagem já está pronta. Acorde a câmera
    // no início do desaparecimento mesmo se nenhum pacote chegar.
    clearTimeout(fadeTimer)
    fadeTimer = setTimeout(requestScene, 7000 - elapsed)
  }
  function locate() {
    track.center = track.sample(performance.now())
  }
  function update(map, s, tab, zoom, pan, rotation = 0, pitch = DEFAULT_PITCH) {
    if (s !== state) track.receive(s, performance.now())
    if (sensory(tab) && mode !== tab) locate()
    const modeChanged = tab !== mode
    if (modeChanged) clearTimeout(fadeTimer)
    scene = map
    state = s
    mode = tab
    scale = zoom
    manual = pan
    orientation = sensory(tab) ? 0 : rotation
    tilt = pitch
    const useReal = Boolean(realistic) && (mode === 'global' || mode === 'known' || mode === 'visor')
    // Vários eventos da pinça, do giro e do rádio podem chegar no mesmo
    // intervalo de tela. Desenhe só a última posição confirmada.
    if (useReal && !modeChanged) return requestScene()
    if (frameId) cancelAnimationFrame(frameId)
    draw()
  }
  function sizeTarget(el, w, h) {
    if (el.width !== w) el.width = w
    if (el.height !== h) el.height = h
  }
  function drawOverlays(w, h, focus, body, dpi, rotation, pitch, ceu, compose) {
    if (mode === 'visor' && (state.body.desligado || state.ended)) {
      ctx.fillStyle = '#111c20'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      return
    }
    if (compose) ctx.drawImage(glCanvas, 0, 0, canvas.width, canvas.height)
    else ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (mode === 'visor') {
      if (!state.inside) particulas(ctx, ceu, state.t)
      return
    }
    if (mode === 'global') particulas(ctx, ceu, state.t)
    const sx = canvas.width / w,
      sy = canvas.height / h
    const toScreen3D = (wx, wy, wz = 0) => {
      const p3 = projectSurface(wx, wy, wz, focus, rotation, pitch, w)
      return { x: canvas.width / 2 + p3.x * sx, y: canvas.height / 2 + p3.y * sy }
    }
    const sinP = Math.sin(pitch)
    const bodyZ = state.inside ? body.z + medidasConteiner.piso : body.z
    const centro = toScreen3D(body.x, body.y, bodyZ + 0.23)
    ctx.save()
    ctx.lineWidth = 1.75 * dpi
    ctx.strokeStyle = state.body.desligado ? '#ff594c' : '#bcfff2'
    ctx.shadowColor = '#004b41'
    ctx.shadowBlur = 4 * dpi
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * (i / 2 + 0.17)
      ctx.beginPath()
      ctx.ellipse(centro.x, centro.y, sx * 7.8, 7.8 * sy * sinP, 0, a, a + 0.54)
      ctx.stroke()
    }
    ctx.restore()

    // Fala flutuante translúcida sobre o Orbe no mundo
    if (overlay.whisper && (mode === 'global' || mode === 'known' || mode === 'visor')) {
      const age = (performance.now() - overlay.whisper.at) / 1000
      if (age < 8.5) {
        const fade = age < 0.35 ? age / 0.35 : age > 7.0 ? (8.5 - age) / 1.5 : 1
        const bp = toScreen3D(body.x, body.y, bodyZ + 15)
        bp.y -= 6 * sy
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
    const wait = idleMs
    idleMs = undefined
    frameId = 0
    redraw = false
    if (document.hidden || !scene || !state) return
    const { clientWidth, clientHeight } = canvas
    if (!clientWidth || !clientHeight) return
    const sensor = sensory(mode)
    const start = performance.now()
    const { body, center, phase, active } = track.frame(start, state, sensor ? 3 : margin)
    const focus = sensor ? { x: Math.round(state.body.x), y: Math.round(state.body.y) } : { ...(manual || center), z: body.z }
    view.center = focus
    const { width: w, height: h } = sensor
      ? { width: 160, height: 144 }
      : visibleSize(clientWidth, clientHeight, scale)
    view.width = w
    view.height = h
    const dpi = Math.min(touch ? 1.15 : 1.5, window.devicePixelRatio || 1)
    const pxW = Math.max(1, Math.round(clientWidth * dpi))
    const pxH = Math.max(1, Math.round(clientHeight * dpi))

    // O WebKit no Windows pode perder a camada 3D ao sair da tela
    // de espera pelo rádio ou após uma rotação.
    // No iPhone mantenha a apresentação direta, sem ler a GPU.
    const wide = (window.innerWidth || clientWidth) > (window.innerHeight || clientHeight)
    if (landscape !== undefined && landscape !== wide) resized = true
    landscape = wide
    const compose = webkit && (resized || document.body?.classList.contains('cloud') === true)
    const useRealistic = Boolean(realistic) && (mode === 'global' || mode === 'known' || mode === 'visor')
    if (sensor) {
      const density = clamp(Math.ceil(Math.min(clientWidth / w, clientHeight / h) * dpi), 1, 12)
      sizeTarget(canvas, w * density, h * density)
    } else if (!useRealistic) {
      sizeTarget(canvas, pxW, pxH)
    }

    if (useRealistic) {
      let factor = dpi
      if (touch) {
        const key = mode + (compose ? '-copy' : wide ? '-landscape' : '-portrait')
        if (!resolutions.has(key)) resolutions.set(key, touchResolution())
        factor = Math.min(dpi, resolutions.get(key)(start, wait))
      }
      const renderW = Math.max(1, Math.round(clientWidth * factor))
      const renderH = Math.max(1, Math.round(clientHeight * factor))
      const info = realistic.draw(
        scene,
        state,
        mode,
        focus,
        w,
        h,
        body,
        phase,
        orientation,
        overlay.peek?.id,
        tilt,
        renderW,
        renderH,
      )
      if (!info) return
      lastInfo = info
      if (glCanvas.hidden !== compose) glCanvas.hidden = compose
      sizeTarget(canvas, pxW, pxH)
      // A câmera pode avançar ou girar mesmo com o ponteiro parado.
      const ponto = mode !== 'visor' && overlay.ponteiro && view.pontoNoMapa(overlay.ponteiro)
      const composeStart = performance.now()
      drawOverlays(w, h, focus, body, dpi, orientation, tilt, info.atmo, compose)
      perfComposeMs += performance.now() - composeStart
      window.orbeFrame?.(glCanvas, mode, factor)
      perfFrames++
      perfSumMs += info.frameMs || 0
      if (info.meshRebuilt) perfRebuilds++
      const perfNow = performance.now()
      if (perfNow - perfStamp >= 500) {
        const dtSec = (perfNow - perfStamp) / 1000
        glCanvas.dataset.fps = String(Math.round(perfFrames / Math.max(0.01, dtSec)))
        glCanvas.dataset.frameMs = (perfSumMs / Math.max(1, perfFrames)).toFixed(2)
        glCanvas.dataset.composeMs = (perfComposeMs / perfFrames).toFixed(2)
        glCanvas.dataset.presentation = compose ? 'copy' : 'direct'
        glCanvas.dataset.meshRebuilds = String(perfRebuilds)
        glCanvas.dataset.meshVerts = String(info.meshVerts || 0)
        perfFrames = 0
        perfRebuilds = 0
        perfSumMs = 0
        perfComposeMs = 0
        perfStamp = perfNow
      }
      if (overlay.onFrame) overlay.onFrame(info, ponto)
      if (touch) lastPresented = performance.now()
      if (active || info.peersMoving) requestScene()
      else if (mode !== 'visor' && overlay.whisper) animateWhisper()
      return
    }

    lastInfo = null
    if (glCanvas && !glCanvas.hidden) glCanvas.hidden = true
    const bounds = viewBounds(focus, w, h, orientation)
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
      Math.ceil(bounds.width),
      Math.ceil(bounds.height),
      factor,
      state.weather,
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
        Math.ceil(bounds.width) + border * 2,
        Math.ceil(bounds.height) + border * 2,
        origin,
        0,
        true,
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
    const c = Math.cos(orientation),
      sn = Math.sin(orientation)
    const a = sx * c,
      b = -sy * sn,
      cc = sx * sn,
      d = sy * c
    ctx.save()
    ctx.setTransform(
      a,
      b,
      cc,
      d,
      canvas.width / 2 - (a * focus.x + cc * focus.y),
      canvas.height / 2 - (b * focus.x + d * focus.y),
    )
    ctx.drawImage(cache.bitmap, cache.left, cache.top, cache.width, cache.height)
    ctx.restore()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    if (!sensor && active) frameId = requestAnimationFrame(draw)
  }

  new ResizeObserver(() => {
    redraw = true
    if (!document.hidden && scene && state && !frameId) frameId = requestAnimationFrame(draw)
  }).observe(canvas)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && scene && state && !frameId) draw()
  })

  return view
}
