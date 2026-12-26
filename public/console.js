import { pointCompass, row, text } from './panels.js'
import { label, UNIT } from './land.js'
import { distanceOnSphere } from './planet.js'

const $ = (id) => document.getElementById(id)
const num = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
const orb = (id) => 'Orbe ' + String(id).padStart(2, '0')

function activity(s) {
  if (s.paused || s.ended || s.body.desligado || s.pilot.evacuating) return s.status
  const { plan, expedition } = s
  if (plan?.kind === 'pesquisa') {
    if (plan.op === 'measure') {
      const signal = expedition.science?.signals.find((o) => o.id === plan.signal)
      if (signal?.stage === 'suspeita') return 'Medindo densidade'
      if (signal) return 'Lendo espectro'
    }
    return plan.label
  }
  if (plan?.kind === 'deslocamento') return plan.survey ? 'Explorando' : 'Em movimento'
  if (plan?.kind === 'passagem') return s.status
  if (s.inside && s.pilot.recovery) return 'Abrigado'
  if (expedition.phase === 'prepare' && expedition.firmware.factory) return 'Preparando a saída'
  return s.status
}

export function onboard(api, lock, modal) {
  let current
  function instruments() {
    const s = current
    if (!s?.id) return
    const { firmware } = s.expedition
    text('unit', orb(s.player))
    text('velocity', num(s.telemetria.velocidade))
    pointCompass('heading', s.telemetria.rumo)
    text('onboard-version', firmware.factory ? 'Fábrica' : 'v' + firmware.version)
    text('activity', activity(s))
  }
  $('status').onclick = () => {
    instruments()
    modal('onboard')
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
  let memberKey, beaconKey
  function team() {
    const { latitude, longitude, radiusM } = current.planet
    text('coordinates', 'Latitude ' + latitude.toFixed(6) + '°\nLongitude ' + longitude.toFixed(6) +
      '°\nRaio ' + num(radiusM / 1000) + ' km')
    text('roster', current.team.length + (current.team.length === 1 ? ' orbe' : ' orbes'))
    const members = current.team.map((o) => [
      'orbe', orb(o.player) + (o.ended ? ' · Inoperante' : o.body.inside ? ' · Abrigado' : ''),
      o.player === current.player ? 'Você' : num(o.distance) + ' m',
    ])
    const beacons = current.beacons.map((b) => {
      const angle = Math.round((450 + Math.atan2(b.y - current.body.y, b.x - current.body.x) * 180 / Math.PI) % 360)
      return ['flag', label[b.type] + ' · ' + orb(b.player), num(distanceOnSphere(current.body, b) / UNIT) + ' m · ' + angle + '°']
    })
    text('beacon-count', String(beacons.length))
    const ids = JSON.stringify(members)
    if (memberKey !== ids) {
      memberKey = ids
      $('members').replaceChildren(...members.map((m) => row(...m)))
    }
    const key = JSON.stringify(beacons)
    if (beaconKey !== key) {
      beaconKey = key
      $('findings').replaceChildren(...beacons.map((m) => row(...m)))
      if (!beacons.length) text('findings', 'Nenhum sinal raro registrado.')
    }
  }
  function update(s) {
    current = s
    const guest = s.player !== 1
    if ($('onboard').open) instruments()
    $('crew').hidden = !s.id
    $('invite').hidden = $('pause').hidden = $('runs').hidden = guest
    text('team-size', 'Equipe · ' + s.team.length)
    text('weather-alert', s.meteo.alert || '')
    text('sinal', s.team.length === 1 ? 'Sem outros orbes na missão.' :
      s.team.filter((o) => o.player !== s.player).map((o) => orb(o.player) + ' a ' + num(o.distance) + ' m').join(' · '))
    if ($('team').open) team()
  }
  return { update }
}
