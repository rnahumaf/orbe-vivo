// O intervalo mede desenhos submetidos à GPU, não o tempo até o pixel físico.
const step = 1000 / 60
const params = new URLSearchParams(location.search)

function gpuTimer(gl) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  if (!ext) return
  let active,
    index = 0
  return {
    begin(samples) {
      if (active && gl.getQueryParameter(active, gl.QUERY_RESULT_AVAILABLE)) {
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) {
          samples.push(gl.getQueryParameter(active, gl.QUERY_RESULT) / 1e6)
          if (samples.length > 48) samples.shift()
        }
        gl.deleteQuery(active)
        active = null
      }
      if (active || index++ % 13) return false
      active = gl.createQuery()
      if (!active) return false
      gl.beginQuery(ext.TIME_ELAPSED_EXT, active)
      return true
    },
    end: () => gl.endQuery(ext.TIME_ELAPSED_EXT),
  }
}

async function prepare(gl, draw) {
  draw(0)
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  gl.flush()
  do {
    await new Promise(resolve => requestAnimationFrame(resolve))
  } while (fence && !gl.isContextLost() && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED)
  if (fence) gl.deleteSync(fence)
  // A cerca indica que o desenho terminou. Em algumas GPUs a primeira
  // apresentação da imagem ainda bloqueia a fila dos quadros seguintes.
  // Preparar essa fila com a cena parada antes de ligar o motor.
  for (let i = 0; i < 4 && !gl.isContextLost(); i++) {
    draw(0)
    await new Promise(resolve => requestAnimationFrame(resolve))
  }
}

function p95(values) {
  const ordered = [...values].sort((a, b) => a - b)
  return ordered[Math.ceil(ordered.length * 0.95) - 1]
}

export async function frames(renderer, camera, active, draw) {
  const canvas = renderer.domElement,
    panel = document.getElementById('stats')
  const gl = renderer.getContext()
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const device = gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL || gl.RENDERER)
  const gpu = device.replace(/^ANGLE \([^,]+, /, '').split(/ \(0x| Direct3D|, /)[0]
  const timer = gpuTimer(gl)
  panel.hidden = !params.has('medir')
  const samples = [],
    cpu = [],
    timings = []
  let factor = 1,
    due = 0,
    last,
    published = 0,
    check = 0,
    hold = 0,
    loop,
    drops = 0
  const budget = /NVIDIA|Radeon RX/.test(device) ? 4096000 : 1440000
  let idle = false,
    resizePending = false,
    lastInput = 0,
    stable = 0
  function wake() {
    lastInput = performance.now()
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    resizePending = false
    camera.aspect = w / h
    camera.fov = 51 + 14 * Math.max(0, 1 - camera.aspect)
    camera.updateProjectionMatrix()
    const ratio = Math.min(devicePixelRatio, Math.sqrt(budget / (w * h))) * factor
    renderer.setSize(Math.round(w * ratio), Math.round(h * ratio), false)
    reset()
  }
  function reset() {
    samples.length = cpu.length = timings.length = 0
    due = check = drops = stable = 0
    last = undefined
    hold = performance.now() + 2300
  }
  function report() {
    const size = samples.length
    if (!size) return
    const fps = (size * 1000) / samples.reduce((s, v) => s + v, 0)
    const gpuCost = timings.length ? '   ·   GPU ' + p95(timings).toFixed(1) + ' ms' : ''
    const stats = renderer.info.render
    panel.textContent = [
      fps.toFixed(1) + ' FPS   ·   ' + canvas.width + ' × ' + canvas.height + (idle ? '   ·   repouso' : ''),
      'p95 ' + p95(samples).toFixed(1) + ' ms   ·   pico ' + Math.max(...samples).toFixed(1) + ' ms',
      'p95 JS ' + p95(cpu).toFixed(1) + ' ms' + gpuCost,
      stats.calls + ' chamadas   ·   ' + Math.round(stats.triangles / 1000) + ' mil triângulos',
      'WebGL 2   ·   ' + gpu,
    ].join('\n')
  }
  const menu = document.getElementById('world-menu')
  function tick(now) {
    loop = requestAnimationFrame(tick)
    if (menu.open && last !== undefined) {
      if (due) reset()
      due = 0
      last = now
      return
    }
    if (active()) lastInput = now
    const resting = now - lastInput > 20000
    if (idle !== resting) {
      idle = resting
      reset()
    }
    if (now < due - 1 && !resizePending) return
    // setSize limpa o framebuffer. Redimensionar e desenhar na mesma
    // apresentação evita um quadro vazio ao ajustar a resolução da água.
    if (resizePending) resize()
    const interval = idle ? step * 2 : step
    due = !due || now - due > interval ? now + interval : due + interval
    const elapsed = last === undefined ? 0 : now - last
    last = now
    const timing = timer?.begin(timings)
    const start = performance.now()
    draw(Math.min(0.09, elapsed / 1000))
    const end = performance.now()
    if (timing) timer.end()
    if (!elapsed) return
    samples.push(elapsed)
    cpu.push(end - start)
    if (samples.length > 600) {
      samples.shift()
      cpu.shift()
    }
    if (!panel.hidden && now - published >= 500) {
      report()
      published = now
    }
    // Ajuste apenas depois de uma janela sustentada. Aumentar a resolução
    // exige mais folga do que reduzi-la para evitar oscilações.
    if (idle || now < hold) return
    check++
    if (elapsed > 21) drops++
    if (check >= 120) {
      const before = factor
      const cost = timings.length > 10 ? p95(timings) : 0
      stable = drops <= 1 && cost < 8 ? stable + 1 : 0
      if (drops >= 13 || cost > 12.5) factor = Math.max(0.55, factor - 0.12)
      else if (stable >= 5) factor = Math.min(1, factor + 0.05)
      check = drops = 0
      if (factor !== before) resizePending = true
    }
  }
  function visibility() {
    cancelAnimationFrame(loop)
    wake()
    reset()
    if (!document.hidden && !gl.isContextLost()) loop = requestAnimationFrame(tick)
  }
  resize()
  await prepare(gl, draw)
  for (const event of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'resize']) {
    window.addEventListener(event, wake, { passive: true })
  }
  window.addEventListener('resize', () => { resizePending = true })
  document.addEventListener('visibilitychange', visibility)
  canvas.addEventListener('webglcontextlost', visibility)
  if (canvas.clientWidth / canvas.clientHeight !== camera.aspect) resizePending = true
  visibility()
  return () => {
    panel.hidden = !panel.hidden
    if (!panel.hidden) report()
  }
}
