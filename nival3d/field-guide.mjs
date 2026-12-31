// A memória espacial é derivada de posições observadas e etapas realizadas.
// Um deslocamento longo não prova que houve descoberta.
const point = position => [position[0], position[2]]
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const motion = tool => ['percorrer', 'navegar', 'movimento'].includes(tool)

export function fieldGuide(history, sensors) {
  const { relevo, marcosXZ } = sensors
  if (!relevo?.rotasM) return
  const visited = [], blocked = []
  let dry = 0, failures = 0
  const add = p => {
    if (visited.every(old => distance(p, old) > 1.25)) visited.push(p)
  }
  for (const row of history.slice(-80)) {
    if (!row.posicao) continue
    const action = row.acao
    const old = visited.length
    if (action?.cortes > 0) {
      blocked.length = 0
      dry = failures = 0
    }
    for (const [x, z, state] of action?.etapas ?? []) {
      if (state === 'chegou') add([x, z])
      else blocked.push([x, z])
    }
    if (action?.ferramenta === 'navegar' && !action.ok) blocked.push([action.x, action.z])
    add(point(row.posicao))
    if (action && motion(action.ferramenta) && !action.interrompido &&
        (action.metros > 0 || !action.ok)) {
      failures = !action.ok && !action.destinos && !action.metros ? failures + 1 : 0
      dry = visited.length === old ? dry + 1 : 0
    }
  }
  const choices = {}
  const origin = point(sensors.posicao)
  const usable = target => distance(target, origin) >= 0.3 &&
    blocked.every(p => distance(p, target) > 0.25)
  for (const [name, coords] of Object.entries(marcosXZ)) {
    if (Number.isFinite(relevo.rotasM[name]) &&
        (name === 'capsula' ? distance(coords, origin) > 0.55 : usable(coords))) choices[name] = coords
  }
  for (const [i, coords] of relevo.saidasXZ.entries())
    if (usable(coords)) choices['via' + (i + 1)] = coords
  const fresh = Object.keys(choices).filter(key => visited.every(p => distance(p, choices[key]) > 1.25))
  const loop = dry >= 2 || failures >= 2
  return {
    destinos: choices, novos: fresh, visitadosXZ: visited.slice(-18), bloqueiosXZ: blocked.slice(-10),
    naFrente: relevo.rotasM.frenteDeCorte != null && relevo.rotasM.frenteDeCorte < 0.05,
    semProgresso: dry, falhasSeguidas: failures, repetindo: loop,
  }
}
