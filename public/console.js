import { pointCompass, row, text } from './panels.js'
import { steering } from './steering.js'
import { label, UNIT } from './land.js'
import { distanceOnSphere } from './planet.js'

const $ = (id) => document.getElementById(id)
const num = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
const orb = (id) => 'Orbe ' + String(id).padStart(2, '0')

export function controls(command, api, lock, modal) {
  let current, tool
  const drive = steering((op, args) => lock(() => command(op, args)), useTool)
  function useTool(code) {
    tool = code
    if (!tool) return
    if (tool.startsWith('lancar/')) {
      $('program').elements.degrees.value = current.telemetria.rumo
      preview()
      modal('scout')
    } else lock(() => command('tool', { code: tool }))
  }
  function preview() {
    const { degrees, meters } = $('program').elements
    text('scout-distance', meters.validity.valid ? meters.value + ' m' : '—')
    $('scout-heading-dial').hidden = !degrees.validity.valid
    if (degrees.validity.valid) pointCompass('scout-heading-dial', degrees.valueAsNumber)
  }
  $('program').oninput = preview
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
    drive.update(s)
    $('crew').hidden = !s.id
    $('invite').hidden = $('pause').hidden = $('runs').hidden = guest
    text('team-size', 'Equipe · ' + s.team.length)
    text('weather-alert', s.meteo.alert || '')
    text('sinal', s.team.length === 1 ? 'Sem outros orbes na missão.' :
      s.team.filter((o) => o.player !== s.player).map((o) => orb(o.player) + ' a ' + num(o.distance) + ' m').join(' · '))
    if ($('team').open) team()
  }
  return { update, useTool, open: drive.open }
}
