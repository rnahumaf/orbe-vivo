import {
  aoAlcance, bagLoad, blocked, canCarryMore, cell, clamp, dist, label, portable, position, radius, tile,
} from '../public/land.js'
import { aprender, desmontavel, receitas, rendimento, selecionarInsumos } from './crafting.js'
import { entrar, sair, transferir } from './interior.js'
import { extrair, plantar } from './cultivo.js'
import { preparar, regar } from './field.js'
import { direction, offset } from './navigation.js'
import { recarregar, reparar } from './robo.js'
import { cabeNoSolo, locaisParaSoltar, object } from './ruinas.js'
import { nearObjects } from './world.js'

export const alvoVisivel = (s, d) => nearObjects(s).find((o) => 'v' + o.id === d.alvo)
const daCarga = (s, sinal) => s.body.items.find((o) => 'v' + o.id === sinal)
const gastar = (p, custo) => { p.bateria = Math.max(0, p.bateria - custo) }
const semPosicao = ({ x, y, ...o }) => o
function receber(s, objeto, emit) {
  const p = s.body
  const teste = canCarryMore(p.items, objeto, p.bagWorn)
  if (!teste.ok) return teste.reason
  p.items.push(semPosicao(objeto))
  s.items.splice(s.items.indexOf(objeto), 1)
  aprender(s, emit)
  emit('coleta', { objeto: objeto.id, tipo: objeto.type })
  return null
}

export function desmontar(s, d, emit) {
  const p = s.body
  const it = daCarga(s, d.alvo) ?? alvoVisivel(s, d)
  const naCarga = p.items.includes(it)
  if (!it || !desmontavel(it) || (!naCarga && (p.inside || !aoAlcance(p, it))))
    return 'Não há objeto desmontável ao alcance.'
  const produtos = rendimento(it)
  const restantes = p.items.filter((o) => o !== it)
  const carga = [...restantes]
  const pecas = produtos.map((type, i) => ({ id: s.serial + i + 1, type, born: s.t }))
  const excedentes = []
  for (const o of pecas) {
    if (canCarryMore(carga, o, p.bagWorn).ok) carga.push(o)
    else excedentes.push(o)
  }
  if (excedentes.length) {
    const locais = !p.inside && locaisParaSoltar(s, it, excedentes.map((o) => o.type))
    if (!locais) return 'Preciso liberar espaço antes de desmontar aqui.'
    for (const [i, o] of excedentes.entries()) Object.assign(o, locais[i])
  }
  if (!naCarga) s.items.splice(s.items.indexOf(it), 1)
  s.serial += pecas.length
  p.items = carga
  s.items.push(...excedentes)
  aprender(s, emit)
  const texto = `Desmontei ${label[it.type].toLowerCase()}: ${produtos.map((tipo) => label[tipo].toLowerCase()).join(', ')}.` +
    (excedentes.length ? ' Deixei o excesso no chão.' : '')
  emit('desconstrucao', { alvo: it.id, elementos: pecas, texto })
  return texto
}
function construir(s, d, emit) {
  const p = s.body, tipo = d.obra
  const indices = selecionarInsumos(p.items, tipo)
  if (!indices) return 'Faltam componentes para a montagem.'
  const insumos = indices.map((i) => p.items[i].id)
  const restantes = p.items.filter((_, i) => !indices.includes(i))
  let obra
  if (receitas[tipo].portatil) {
    obra = { id: s.serial + 1, type: tipo, born: s.t }
    const teste = canCarryMore(restantes, obra, p.bagWorn)
    if (!teste.ok) return teste.reason
    s.serial++
    restantes.push(obra)
  } else {
    if (p.inside) return 'Preciso sair para instalar equipamento.'
    const r = radius({ type: tipo })
    const ponto = offset(p, direction(d.direcao), r + 10)
    const local = { x: Math.round(ponto.x), y: Math.round(ponto.y), type: tipo }
    if (!cabeNoSolo(s, local)) return 'Sem espaço livre para a montagem nessa direção.'
    obra = object(s, tipo, local.x, local.y)
  }
  p.items = restantes
  gastar(p, 1.2)
  aprender(s, emit)
  const texto = `Montei ${label[tipo].toLowerCase()}. ${receitas[tipo].uso}.`
  emit('construcao', { insumos, objeto: obra, texto })
  return texto
}

function deixarMala(s, d, emit) {
  const p = s.body
  if (!p.bagWorn || p.inside) return 'Não posso deixar a mala aqui.'
  const destino = offset(p, direction(d.direcao), 12)
  const local = { type: 'mala', x: Math.round(destino.x), y: Math.round(destino.y) }
  if (!cabeNoSolo(s, local)) return 'Sem espaço livre para a mala nessa direção.'
  const mala = object(s, 'mala', local.x, local.y)
  mala.items = p.items
  p.items = []
  p.bagWorn = false
  p.droppedBag = { id: mala.id, ...position(mala) }
  emit('mala', { acao: 'deixar', id: mala.id, itens: mala.items.length, pesoKg: bagLoad(mala.items).weightKg })
  return 'Desacoplei a mala de carga. Posso levar dois objetos nas pinças.'
}
function pegarMala(s, o, emit) {
  const p = s.body
  if (p.bagWorn || o.type !== 'mala' || p.droppedBag?.id !== o.id) return 'Não encontrei minha mala.'
  const carga = [...o.items]
  for (const it of p.items) {
    const teste = canCarryMore(carga, it)
    if (!teste.ok) return teste.reason + ' Solte um objeto antes de reacoplar a mala.'
    carga.push(it)
  }
  s.items.splice(s.items.indexOf(o), 1)
  p.items = carga
  p.bagWorn = true
  p.droppedBag = null
  aprender(s, emit)
  emit('mala', { acao: 'pegar', id: o.id, itens: carga.length, pesoKg: bagLoad(carga).weightKg })
  return 'Reacoplei a mala de carga.'
}
function deslocar(s, d, it, emit) {
  const soltar = d.ato === 'soltar', p = s.body
  if (!portable(it) || it.extraido) return 'Para mover um broto, preciso transplantá-lo.'
  const local = position(offset(soltar ? p : it, direction(d.direcao), 14))
  if (!s.tiles[tile(local.x, local.y)] || blocked(s, local) || dist(local, p) < 6 ||
    s.soil[cell(local.x, local.y)] === 'canteiro' ||
    s.items.some((o) => o !== it && o.type !== 'monte' && dist(local, o) < radius(o) + radius(it)))
    return 'Deslocamento bloqueado.'
  if (soltar) {
    p.items.splice(p.items.indexOf(it), 1)
    s.items.push(it)
  }
  Object.assign(it, local)
  gastar(p, 0.18)
  emit('deslocamento_objeto', { objeto: it.id, acao: d.ato, posicao: local })
  return `${label[it.type]}: ${soltar ? 'soltei' : 'movi'} na direção ${d.direcao}.`
}

export function interagir(s, d, emit) {
  const p = s.body, alvo = alvoVisivel(s, d)
  const perto = alvo && aoAlcance(p, alvo)
  const it = daCarga(s, d.peca ?? d.alvo)
  switch (d.ato) {
    case 'sair': return sair(s, emit)
    case 'depositar':
    case 'retirar': return transferir(s, alvo, d, emit)
    case 'construir': return construir(s, d, emit)
    case 'reparar': return reparar(s, emit)
    case 'recarregar': return recarregar(s, it ?? alvo, emit)
  }
  if (p.inside) return 'Preciso sair do contêiner primeiro.'
  switch (d.ato) {
    case 'entrar': return entrar(s, alvo, emit)
    case 'deixar_mala': return deixarMala(s, d, emit)
    case 'soltar': return deslocar(s, d, it, emit)
    case 'preparar': return preparar(s, d.direcao, emit)
    case 'plantar': return plantar(s, d, emit)
    case 'regar': return regar(s, alvo, d.direcao, emit)
    case 'extrair': return extrair(s, alvo, emit)
  }
  if (!perto) return 'Alvo ausente ou fora do alcance.'
  switch (d.ato) {
    case 'pegar_mala': return pegarMala(s, alvo, emit)
    case 'mover': return deslocar(s, d, alvo, emit)
    case 'guardar': {
      const erro = receber(s, alvo, emit)
      if (erro) return erro
      s.joy = clamp(s.joy + 0.04, 0, 1)
      return `Guardei ${label[alvo.type].toLowerCase()} ${p.bagWorn ? 'na mala' : 'nas pinças'}.`
    }
    case 'coletar': {
      if (alvo.type !== 'condensador' || alvo.agua < 1) return 'O reservatório ainda não tem uma dose de água.'
      const teste = canCarryMore(p.items, { type: 'agua' }, p.bagWorn)
      if (!teste.ok) return teste.reason
      alvo.agua--
      p.items.push({ id: ++s.serial, type: 'agua', born: s.t })
      aprender(s, emit)
      emit('coleta', { condensador: alvo.id, objeto: s.serial, tipo: 'agua' })
      return 'Recolhi uma ampola de água.'
    }
    default: return 'Comando indisponível.'
  }
}
