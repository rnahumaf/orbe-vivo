import { aoAlcance, bagLoad, blocked, canCarryMore, label, LIMITE_DEPOSITO, PESO_DEPOSITO, position } from '../public/land.js'
import { aprender } from './crafting.js'

export function entrar(s, o, emit) {
  const p = s.body
  if (p.inside || o?.type !== 'conteiner' || !aoAlcance(p, o)) return 'Não há contêiner ao alcance.'
  p.inside = { id: o.id, saida: position(p) }
  Object.assign(p, position(o), { z: 0 })
  emit('entrada', { conteiner: o.id, texto: 'Fechei a porta do contêiner. Estou protegido.' })
  return 'Contêiner vedado. Sensores externos isolados.'
}
export function sair(s, emit) {
  const p = s.body
  if (!p.inside) return 'Já estou no exterior.'
  const alternativas = [p.inside.saida]
  for (let i = 0; i < 16; i++) {
    const angulo = Math.PI * i / 8
    alternativas.push({ x: p.x + Math.cos(angulo) * 21, y: p.y + Math.sin(angulo) * 21 })
  }
  const livre = alternativas.find((destino) => !blocked(s, destino))
  if (!livre) return 'A saída está bloqueada.'
  emit('saida', { conteiner: p.inside.id, texto: 'Saí do contêiner.' })
  Object.assign(p, livre, { inside: null })
  return 'De volta ao exterior.'
}
export function transferir(s, o, d, emit) {
  const p = s.body
  if (o?.type !== 'conteiner' || !aoAlcance(p, o)) return 'Contêiner fora de alcance.'
  const deposito = d.ato === 'depositar'
  const origem = deposito ? p.items : o.estoque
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
  destino.push(...origem.splice(indice, 1))
  if (!deposito) aprender(s, emit)
  const texto = `${deposito ? 'Depositei' : 'Retirei'} ${label[it.type].toLowerCase()} ${deposito ? 'no' : 'do'} contêiner.`
  emit('estoque', { conteiner: o.id, acao: d.ato, objeto: it.id, texto })
  return texto
}
