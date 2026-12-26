import { aoAlcance, bagLoad, blocked, boxPoint, dist, medidasConteiner, canCarryMore, door, label, LIMITE_DEPOSITO, PESO_DEPOSITO, position } from '../public/land.js'
import { aprender } from './crafting.js'

function lane(o, depth, offset) {
  const q = door(o, depth)
  const { giro } = medidasConteiner
  return { x: q.x - offset * Math.sin(giro), y: q.y + offset * Math.cos(giro) }
}

export function berth(s, o) {
  const occupied = s.others.filter((q) => q.inside?.id === o.id || q.crossing === o.id)
  for (const depth of [-10, -24, -38]) for (const offset of [0, 11, -11]) {
    const point = lane(o, depth, offset)
    if (!occupied.some((b) => dist(b, point) < 10)) return point
  }
}

// Uma missão anterior pode ter estacionado no eixo da porta. A saída
// lateral mantém o chassi dentro do vão e não cruza outro orbe parado.
export function departure(s, o, start, exit = door(o, 12)) {
  const outside = s.others.filter((p) => !p.inside)
  return [exit, door(o, 10), door(o, 15), lane(o, 12, -12), lane(o, 12, 12)].find((goal) => {
    if (blocked(s, goal)) return false
    const dx = goal.x - start.x, dy = goal.y - start.y
    return outside.every((p) => {
      const dot = (p.x - start.x) * dx + (p.y - start.y) * dy
      const f = Math.max(0, Math.min(1, dot / (dx * dx + dy * dy || 1)))
      return Math.hypot(start.x + f * dx - p.x, start.y + f * dy - p.y) >= 10
    })
  })
}

// Só a faixa da porta deixa de ser obstáculo.
export function passagePlan(s, d, o) {
  const p = s.body
  const entering = d.ato === 'entrar'
  if (entering) {
    if (p.inside || p.tow || o?.type !== 'conteiner' || !aoAlcance(p, o)) return
  } else {
    if (!p.inside) return
    o = s.items.find((it) => it.id === p.inside.id)
    if (!o) return
  }
  const start = position(p)
  const occupied = s.others.filter((q) => q.inside?.id === o.id || q.crossing === o.id)
  const exit = entering ? start : p.inside.saida
  const goal = entering ? berth(s, o) : departure(s, o, start, exit)
  if (!goal || occupied.some((b) => b.crossing)) return
  p.crossing = o.id
  return { kind: 'passagem', door: o.id, entering, exit, goal, start: s.t,
    speed: 44, terreno: 'crosta', weather: s.weather }
}
export function throughGate(s, q) {
  const { door: id } = s.plan
  const o = s.items.find((item) => item.id === id)
  if (!o) return 'Abrigo ausente.'
  const v = boxPoint(q, o)
  if (v.x < medidasConteiner.frente + 5 && Math.abs(v.y) > medidasConteiner.lateral - 5)
    return 'Contato com o batente.'
  if (s.others.some((b) => !b.inside && dist(b, q) < 10)) return 'Passagem ocupada.'
  return blocked({ tiles: s.tiles, items: s.items.filter((it) => it !== o) }, q)
}
export function closeGate(s, emit) {
  const p = s.body
  const { entering, exit, door: id } = s.plan
  delete p.crossing
  p.inside = entering ? { id, saida: exit } : null
  if (!entering && s.launch?.module === id) s.launch.preparing = false
  const texto = entering ? 'Fechei a porta do contêiner. Estou protegido.' : 'Saí do contêiner.'
  emit(entering ? 'entrada' : 'saida', { conteiner: id, texto })
  return texto
}

export function transferir(s, o, d, emit) {
  const p = s.body
  if (o?.type !== 'conteiner' || !aoAlcance(p, o)) return 'Contêiner fora de alcance.'
  const deposito = d.ato === 'depositar'
  const own = p.inside?.id === o.id && s.launch?.module === o.id &&
    s.launch.stock.some((it) => 'v' + it.id === d.peca)
  const origem = deposito ? p.items : own ? s.launch.stock : o.estoque
  const destino = deposito ? o.estoque : p.items
  const indice = origem.findIndex((it) => 'v' + it.id === d.peca)
  if (indice < 0) return 'Não encontrei o objeto indicado.'
  const it = origem[indice]
  if (deposito) {
    if (destino.length >= LIMITE_DEPOSITO || bagLoad([...destino, it]).weightKg > PESO_DEPOSITO)
      return 'Não cabe mais carga neste contêiner.'
  } else {
    const teste = canCarryMore(destino, it, p.bagWorn)
    if (!teste.ok) return teste.reason
  }
  delete it.pinca
  destino.push(...origem.splice(indice, 1))
  if (!deposito) aprender(s, emit)
  const texto = `${deposito ? 'Depositei' : 'Retirei'} ${label[it.type].toLowerCase()} ${deposito ? 'no' : 'do'} contêiner.`
  emit('estoque', { conteiner: o.id, acao: d.ato, objeto: it.id, texto })
  return texto
}
