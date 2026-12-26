let started = false
const round = (n) => Math.round(n * 100) / 100
const orientation = () => window.innerWidth > window.innerHeight ? 'landscape' : 'portrait'

function family(agent) {
  if (/iPhone/.test(agent) && /Version\/\S+.*Safari\//.test(agent) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(agent))
    return 'safari-iphone'
  return /AppleWebKit/.test(agent) && !/(Chrome|Chromium|Edg|OPR)\//.test(agent) ? 'webkit' : 'outro'
}

function counter(last) {
  return { last, count: 0, pauses: 0, intervals: [] }
}

function record(stream, now) {
  if (stream.last != null) {
    const interval = now - stream.last
    stream.intervals.push(interval)
    if (interval >= 100) stream.pauses++
  }
  stream.last = now
  stream.count++
}

function percentiles(data, name, values) {
  values.sort((a, b) => a - b)
  for (const p of [95, 99])
    data[name + '_p' + p + '_ms'] = values.length ? round(values[Math.ceil(values.length * p / 100) - 1]) : null
}

function summarize(data, name, stream) {
  data[name + '_count'] = stream.count
  data[name + '_fps'] = Math.round(stream.count * 100000 / data.active_ms) / 100
  percentiles(data, name, stream.intervals)
  data[name + '_pauses'] = stream.pauses
}

function motionCounter() {
  return { last: {}, poses: counter(), captures: 0, renders: [] }
}

// O primeiro desenho de cada janela estabelece a referência. Só os
// agregados entram na amostra, nunca o corpo ou o relógio recebido pelo rádio.
function motionFrame(motion, now, body, capture, renderMs) {
  const { last, poses, renders } = motion
  const first = !renders.length
  let changed = false
  for (const key of ['x', 'y', 'z', 'angle', 'spinL', 'spinR', 'pitch', 'roll']) {
    if (last[key] !== body[key]) changed = true
    last[key] = body[key]
  }
  if (!first && changed) record(poses, now)
  if (!first && last.capture !== capture) motion.captures++
  last.capture = capture
  renders.push(renderMs)
}

// O relógio RAF conta as oportunidades do navegador. Só a câmera registra
// a apresentação de um quadro. O ensaio nunca pede à câmera que desenhe.
export function measureFrames() {
  if (started || new URLSearchParams(window.location.search).get('medir') !== '1') return
  started = true
  const doc = window.document
  const entry = doc.getElementById('entry'), selector = doc.getElementById('mode'), waiting = doc.getElementById('waiting')
  const chart = doc.getElementById('chart')
  const browser = family(window.navigator.userAgent)
  let sample, raf, draw, motion, start, frame, sent = 0, after = 0, direction = orientation()

  function reset() {
    if (frame != null) window.cancelAnimationFrame(frame)
    frame = sample = motion = null
  }
  function rotate() {
    reset()
    direction = orientation()
    after = window.performance.now() + 500
  }
  function resize() {
    if (orientation() !== direction) rotate()
    else reset()
  }
  function stop() {
    reset()
    doc.removeEventListener('visibilitychange', reset)
    window.removeEventListener('orientationchange', rotate)
    window.removeEventListener('resize', resize)
    window.removeEventListener('pagehide', reset)
    delete window.orbeFrame
  }
  function active(mode) {
    return !doc.hidden && !entry?.open && !chart?.open &&
      waiting?.hidden !== false && (!selector || selector.value === mode)
  }
  function tick() {
    frame = null
    if (!sample || !active(sample.mode)) return reset()
    const now = window.performance.now()
    record(raf, now)
    if (now - start >= 8000) {
      const data = { ...sample, active_ms: Math.round(now - start) }
      summarize(data, 'raf', raf)
      summarize(data, 'draw', draw)
      if (motion) {
        const { poses, captures, renders } = motion
        data.pose_count = poses.count
        percentiles(data, 'pose', poses.intervals)
        data.pose_pauses = poses.pauses
        data.captures = captures
        percentiles(data, 'render', renders)
      }
      window.fetch('/api/measure', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
        // Sem referência o WebKit envia Origin: null e o Worker rejeita
        // o POST. Envie só a origem, sem caminho, consulta ou fragmento.
        cache: 'no-store', referrerPolicy: 'origin', mode: 'same-origin',
      }).catch(() => {})
      if (++sent === 6) return stop()
      start = now
      raf = counter(raf.last)
      draw = counter(draw.last)
      if (motion) motion = motionCounter()
    }
    frame = window.requestAnimationFrame(tick)
  }
  window.orbeFrame = (canvas, mode, factor, body, capture, renderMs) => {
    if (!active(mode) || !['global', 'known', 'visor'].includes(mode)) return reset()
    if (orientation() !== direction) return rotate()
    const now = window.performance.now()
    if (now < after) return
    if (!sample || sample.mode !== mode || sample.canvas_w !== canvas.width || sample.canvas_h !== canvas.height ||
        sample.factor !== round(factor)) {
      reset()
      start = now
      sample = { browser, mode, orientation: direction, viewport_w: window.innerWidth, viewport_h: window.innerHeight,
        canvas_w: canvas.width, canvas_h: canvas.height, factor: round(factor) }
      raf = counter()
      draw = counter()
      frame = window.requestAnimationFrame(tick)
    }
    if (!body || !Number.isFinite(capture) || !Number.isFinite(renderMs) || renderMs < 0) motion = null
    else {
      if (!draw.count && !motion) motion = motionCounter()
      if (motion) motionFrame(motion, now, body, capture, renderMs)
    }
    record(draw, now)
  }
  doc.addEventListener('visibilitychange', reset)
  window.addEventListener('orientationchange', rotate)
  window.addEventListener('resize', resize)
  window.addEventListener('pagehide', reset)
}
