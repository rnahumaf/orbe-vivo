// Girar a tela muda apenas a projeção. Os ângulos do sensor ficam nesta aba.
const rad = Math.PI / 180
const wrap = (degrees) => ((degrees + 180) % 360 + 360) % 360 - 180

// Uma pequena margem de volta impede a oscilação entre duas vistas.
export function octant(degrees, previous) {
  if (previous != null && Math.abs(wrap(degrees - previous * 45)) < 26) return previous
  return (Math.round(wrap(degrees) / 45) + 8) % 8
}

export function viewpoint() {
  let origin, yaw = 0, pitch = 0
  return ({ alpha, beta, gamma }, screenAngle = 0) => {
    if (![alpha, beta, gamma].some(Number.isFinite)) return
    const b = (beta ?? 0) * rad, g = (gamma ?? 0) * rad
    // Azimute da normal à tela. Perto da horizontal a normal não indica
    // um rumo estável. Use o giro do aparelho e a inclinação lateral.
    const east = Math.sin(g), north = Math.sin(b) * Math.cos(g)
    const vertical = Math.hypot(east, north) > 0.38
    const heading = Number.isFinite(alpha)
    if (!origin || origin.screenAngle !== screenAngle || origin.heading !== heading) {
      origin = { screenAngle, heading, normal: heading && vertical }
      yaw = pitch = 0
    }
    if (origin.normal && !vertical) return
    const right = (gamma ?? 0) * Math.cos(screenAngle * rad) + (beta ?? 0) * Math.sin(screenAngle * rad)
    const angle = -(alpha ?? 0) + (origin.normal ? -Math.atan2(east, north) / rad : 1.5 * right)
    const elevation = -Math.asin(Math.cos(b) * Math.cos(g)) / rad
    origin.angle ??= angle
    origin.elevation ??= elevation
    yaw = octant(angle - origin.angle, yaw)
    const tilt = elevation - origin.elevation
    if (Math.abs(tilt) < 9) pitch = 0
    else if (Math.abs(tilt) > 15) pitch = Math.sign(tilt)
    return { yaw, pitch }
  }
}

export function motionCamera(change) {
  const button = document.getElementById('motion-toggle'), note = document.getElementById('motion-note')
  const sensor = window.DeviceOrientationEvent
  if (!sensor || !(navigator.maxTouchPoints || matchMedia('(pointer: coarse)').matches)) return () => {}
  let requested = 0, active = false, listening = false, inside = false, player, reading, timer, timeout
  function notify(message) {
    clearTimeout(timer)
    note.textContent = message
    note.hidden = !message
    if (message) timer = setTimeout(() => { note.hidden = true }, 3300)
  }
  function move(event) {
    const pose = reading(event, screen.orientation?.angle ?? window.orientation ?? 0)
    if (!pose) return
    if (timeout) {
      clearTimeout(timeout)
      timeout = null
      notify('Câmera dinâmica ativa')
    }
    change(pose.yaw, pose.pitch, true)
  }
  function sync() {
    const enabled = active && !document.hidden && !inside
    if (enabled === listening) return
    listening = enabled
    if (enabled) {
      notify('Lendo movimento…')
      reading = viewpoint()
      timeout = setTimeout(() => stop('Sem leitura de movimento. Câmera fixa.'), 3500)
      window.addEventListener('deviceorientation', move)
    } else {
      clearTimeout(timeout)
      window.removeEventListener('deviceorientation', move)
      reading = null
      change(0, 0, false)
    }
  }
  function stop(message) {
    requested++
    active = false
    button.disabled = false
    button.setAttribute('aria-pressed', 'false')
    sync()
    notify(message)
  }
  button.onclick = async () => {
    if (active) return stop('Câmera fixa')
    const ticket = ++requested
    button.disabled = true
    try {
      // O Safari exige que a solicitação parta diretamente do toque.
      const result = sensor.requestPermission ? await sensor.requestPermission() : 'granted'
      if (ticket !== requested) return
      if (result !== 'granted') return stop('Permita o acesso ao movimento para ativar a câmera.')
      active = true
      button.disabled = false
      button.setAttribute('aria-pressed', 'true')
      if (inside) notify('Câmera dinâmica ao sair do contêiner')
      sync()
    } catch {
      if (ticket === requested) stop('Movimento indisponível. Verifique a permissão do navegador.')
    }
  }
  document.addEventListener('visibilitychange', sync)
  window.addEventListener('pagehide', () => stop(''))
  return (s) => {
    const id = s?.id ? s.sceneId + '/' + s.player : null
    if (id !== player) stop('')
    player = id
    button.hidden = !player || s.waiting
    inside = !!s.inside || button.hidden
    sync()
  }
}
