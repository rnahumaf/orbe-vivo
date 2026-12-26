import { canCarryMore, door, medidasConteiner } from '../public/land.js'
import { selecionarInsumos } from './crafting.js'
import { identify } from './parts.js'
import { cabeNoSolo, object } from './ruinas.js'
import { berth, departure } from './interior.js'

const manifest = ['fio', 'circuito', 'chapa', 'peca', 'pilha', 'fio', 'circuito', 'chapa']
const plans = ['controlador', 'explorador', 'peca', 'painel_solar']

// O armário faz parte da expedição. A chave é o contêiner físico e a
// transferência passa pelo mesmo limite da mala usado no depósito comum.
export function embark(s) {
  if (s.launch || !s.root.exoplanet) return
  const modules = s.items.filter((o) => o.type === 'conteiner' && (o.landing || o.x === 100 && o.y === 180))
  let module = modules.find((o) => {
    const point = berth(s, o)
    return point && departure(s, o, point)
  })
  if (!module) {
    // Quando o primeiro módulo está lotado, reserve piso e uma porta reais.
    for (const y of [44, 307, -54, 180]) {
      for (const x of [100, -32, 286]) {
        if (!cabeNoSolo(s, { type: 'conteiner', x, y }, 12)) continue
        module = object(s, 'conteiner', x, y)
        module.landing = true
        break
      }
      if (module) break
    }
  }
  if (!module) throw new Error('Não há módulo com espaço para o desembarque.')
  const point = berth(s, module)
  Object.assign(s.body, point, { angle: medidasConteiner.giro,
    inside: { id: module.id, saida: door(module, 12) } })
  s.recipes = [...plans]
  s.launch = { module: module.id, stock: manifest.map((type) =>
    identify(s, { id: ++s.serial, type, born: s.t }, type === 'pilha' ? 2 : undefined)), preparing: true }
  s.wake = 'No contêiner de pouso. Armário de partida disponível.'
}

export function locker(s) {
  const bay = s.launch
  return bay && s.body.inside?.id === bay.module ? bay.stock : []
}

export function prepareLaunch(s) {
  const bay = s.launch
  if (!bay?.preparing || s.body.inside?.id !== bay.module) return
  const cargo = s.body.items
  const part = locker(s).find((it) => canCarryMore(cargo, it, s.body.bagWorn).ok)
  if (part) return { ato: 'retirar', alvo: 'v' + bay.module, peca: 'v' + part.id }
  if (!cargo.some((o) => o.type === 'explorador')) {
    const obra = cargo.some((o) => o.type === 'controlador') ? 'explorador' : 'controlador'
    if (selecionarInsumos(cargo, obra)) return { ato: 'construir', obra }
  }
  return { ato: 'sair' }
}
