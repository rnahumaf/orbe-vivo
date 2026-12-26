import { TILE, tile } from './land.js'
import { fold } from './planet.js'

// Esta janela só contém o que o rádio devolveu ao operador. A anterior
// permanece na tela enquanto chegam as primeiras células do novo recorte.
export function memoryWindow(request, repaint) {
  let version = 0, received, target, timer, loading, next = 0, attempts = 0
  let source, overlay, joined
  function reset() {
    clearTimeout(timer)
    version++
    attempts = 0
    target = received = source = joined = overlay = null
  }
  function schedule() {
    clearTimeout(timer)
    if (loading !== version && target && attempts < 8)
      timer = setTimeout(query, Math.max(0, next - Date.now()))
  }
  async function query() {
    if (!target || loading === version) return
    const current = version, { x, y, radius } = target
    loading = current
    attempts++
    next = Date.now() + 630
    try {
      const page = await request('atlas?x=' + x + '&y=' + y + '&radius=' + radius)
      if (version !== current || !page?.known || !page.seen) return
      // Cada resposta é cumulativa. Um objeto que sumiu da leitura pode
      // ter sido deslocado ou desmontado na visita mais recente.
      if (!page.more || !received || Object.keys(page.known).length) {
        received = { known: page.known, seen: page.seen }
        repaint()
      }
      if (!page.more) target.done = true
    } catch {
      if (current === version) next = Date.now() + 1400
    } finally {
      if (current === version) {
        loading = undefined
        if (target && !target.done) schedule()
      }
    }
  }
  function view(scene, state, mode, focus, width) {
    if (!state.id || !['global', 'known'].includes(mode)) {
      if (target) {
        version++
        target = null
        clearTimeout(timer)
      }
      return scene
    }
    const { x, y } = fold(Math.floor(focus.x), Math.floor(focus.y))
    const radius = width > 360 ? 3 : width > 155 || mode === 'known' ? 2 : 1
    const key = tile(x, y) + '/' + radius
    const moved = target && Math.hypot(state.body.x - target.px, state.body.y - target.py) > 22
    const age = state.t - (target?.at ?? 0)
    if (key !== target?.key || ((target.done || attempts >= 8) && (age > 15 || (age > 1 && moved)))) {
      version++
      attempts = 0
      target = { key, x, y, radius, px: state.body.x, py: state.body.y, at: state.t }
      schedule()
    }
    if (!received) return scene
    if (source !== scene || overlay !== received) {
      source = scene
      overlay = received
      joined = { ...scene, ...received }
    }
    return joined
  }
  return { view, reset }
}
