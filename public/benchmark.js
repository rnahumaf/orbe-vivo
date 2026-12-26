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

function summarize(data, name, stream) {
  const sorted = stream.intervals.sort((a, b) => a - b)
  data[name + '_count'] = stream.count
  data[name + '_fps'] = Math.round(stream.count * 100000 / data.active_ms) / 100
  data[name + '_p95_ms'] = sorted.length ? round(sorted[Math.ceil(sorted.length * 0.95) - 1]) : null
  data[name + '_pauses'] = stream.pauses
}

// O relógio RAF conta as oportunidades do navegador. Só a câmera registra
// uma apresentação 3D. O ensaio nunca pede à câmera que desenhe.
export function measureFrames() {
  if (started || new URLSearchParams(window.location.search).get('medir') !== '1') return
  started = true
  const doc = window.document
  const entry = doc.getElementById('entry'), selector = doc.getElementById('mode'), waiting = doc.getElementById('waiting')
  const browser = family(window.navigator.userAgent)
  let sample, raf, draw, start, frame, sent = 0, after = 0, direction = orientation()

  function reset() {
    if (frame != null) window.cancelAnimationFrame(frame)
    frame = sample = null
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
    return !doc.hidden && !entry?.open && waiting?.hidden !== false && (!selector || selector.value === mode)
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
    }
    frame = window.requestAnimationFrame(tick)
  }
  window.orbeFrame = (canvas, mode, factor) => {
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
    record(draw, now)
  }
  doc.addEventListener('visibilitychange', reset)
  window.addEventListener('orientationchange', rotate)
  window.addEventListener('resize', resize)
  window.addEventListener('pagehide', reset)
}
