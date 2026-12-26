import { label, UNIT } from './land.js'
import { distanceOnSphere } from './planet.js'

const $ = (id) => document.getElementById(id)
const num = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
const orb = (id) => 'Orbe ' + String(id).padStart(2, '0')

export function controls(command, api, lock, modal) {
  let current, previous, tool
  for (const id of ['left', 'right']) {
    const el = $(id)
    el.oninput = () => { el.nextElementSibling.value = el.value + '%' }
  }
  for (const op of ['auto', 'brake', 'pulse']) $(op).onclick = () => lock(() =>
    command(op, op === 'pulse' ? { left: $('left').valueAsNumber, right: $('right').valueAsNumber } : {}))
  $('tool').onchange = () => {
    tool = $('tool').value
    $('tool').value = ''
    if (!tool) return
    if (tool.startsWith('lancar/')) {
      $('program').elements.degrees.value = current.telemetria.rumo
      modal('scout')
    } else lock(() => command('tool', { code: tool }))
  }
  $('program').onsubmit = (e) => {
    e.preventDefault()
    const program = Object.fromEntries(new FormData(e.target))
    for (const key of ['degrees', 'meters', 'interval']) program[key] = Number(program[key])
    lock(async () => {
      await command('tool', { code: tool, program })
      $('scout').close()
    })
  }
  $('crew').onclick = () => {
    $('ticket').hidden = true
    modal('team')
    team()
  }
  $('invite').onclick = () => lock(async () => {
    const result = await api('command', { op: 'invite', run: current.id })
    $('ticket').hidden = false
    $('invitation').value = result.link
    $('invitation').select()
  })
  function team() {
    const { latitude, longitude, radiusM } = current.planet
    $('coordinates').textContent = 'Raio ' + num(radiusM / 1000) + ' km · Lat. ' + latitude.toFixed(6) +
      '° · Long. ' + longitude.toFixed(6) + '°'
    $('members').textContent = current.team.map((o) =>
      orb(o.player) + (o.player === current.player ? ' · Você' : ' · ' + num(o.distance) + ' m') +
      (o.ended ? ' · Inoperante' : o.body.inside ? ' · Abrigado' : '')).join('\n')
    $('findings').textContent = current.beacons.map((b) => {
      const angle = Math.round((450 + Math.atan2(b.y - current.body.y, b.x - current.body.x) * 180 / Math.PI) % 360)
      return label[b.type] + ' · ' + orb(b.player) + ' · ' +
        num(distanceOnSphere(current.body, b) / UNIT) + ' m · ' + angle + '°'
    }).join('\n') || 'Nenhum sinal raro registrado.'
  }
  return (s) => {
    current = s
    const guest = s.player !== 1
    $('cmd').hidden = $('crew').hidden = !s.id
    $('invite').hidden = $('prefs').hidden = $('pause').hidden = $('runs').hidden = guest
    $('guest-note').hidden = !guest
    $('unit').textContent = s.id ? orb(s.player) + ' · ' + num(s.telemetria.velocidade) + ' m/s · ' + s.telemetria.rumo + '°' : ''
    $('crew').textContent = 'Equipe · ' + s.team.length
    $('auto').setAttribute('aria-pressed', String(s.pilot.auto))
    $('auto').title = 'Velocidade ' + s.pilot.profile.velocidade + '% · Margem de alerta ' +
      s.pilot.profile.margem + ' s · Dispersão ' + s.pilot.profile.dispersao + '° · Desvio ' + s.pilot.profile.rumo + '°'
    $('brake').disabled = $('auto').disabled = s.pilot.evacuating || !!s.body.crossing || !!s.ended
    $('tool').disabled = s.paused || s.body.desligado || s.pilot.evacuating || !!s.body.crossing || !!s.ended
    $('pulse').disabled = $('tool').disabled || !!s.inside || !!s.probe
    const key = JSON.stringify(s.options)
    if (previous !== key) {
      previous = key
      $('tool').replaceChildren(new Option('Pinças e carga', ''), ...s.options.map((o) => new Option(o.title, o.code)))
    }
    $('estado-radio').textContent = s.meteo.alert ? 'Alerta' : 'Conectado'
    $('sinal').textContent = s.meteo.alert || (s.team.length === 1 ? 'Sem outros orbes na missão.' :
      s.team.filter((o) => o.player !== s.player).map((o) => orb(o.player) + ' a ' + num(o.distance) + ' m').join(' · '))
    if ($('team').open) team()
  }
}
