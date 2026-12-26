import { stack } from './balance.js'
import { connected, fit } from './rigging.js'
import { identify } from './parts.js'
import { release } from './motion.js'
import {
  aoAlcance, bagLoad, blocked, clearance, canCarryMore, cell, dist, hands, itemWeightKg, label, portable, UNIT, position, radius, tile,
} from '../public/land.js'
import { aprender, desmontavel, receitas, rendimento, selecionarInsumos } from './crafting.js'
import { transferir } from './interior.js'
import { extrair, plantar } from './cultivo.js'
import { preparar, regar } from './field.js'
import { direction, offset } from './navigation.js'
import { reparar } from './robo.js'
import { cabeNoSolo, locaisParaSoltar, object } from './ruinas.js'
import { nearObjects } from './world.js'

export const alvoVisivel = (s, d) => nearObjects(s).find((o) => 'v' + o.id === d.alvo)
const daCarga = (s, sinal) => s.body.items.find((o) => 'v' + o.id === sinal)
const semPosicao = ({ x, y, z, vx, vy, vz, sand, support, supports, ...o }) => o
function receber(s, objeto, emit, segurar) {
  const p = s.body
  const teste = canCarryMore(p.items, objeto, p.bagWorn)
  if (!teste.ok) return teste.reason
  const ocupadas = hands(p)
  const pega = canCarryMore(ocupadas, objeto, false)
  if (!pega.ok) return pega.reason
  const torque = 9.81 * itemWeightKg(objeto) * dist(p, objeto) / UNIT
  if (torque > 16) return 'O braço não sustenta esse torque. Aproxime o chassi.'
  const item = semPosicao(objeto)
  item.pinca = ocupadas.some((o) => o.pinca === 1) ? 2 : 1
  if (!segurar && p.bagWorn) item.guardarEm = s.t + 0.85
  p.items.push(item)
  s.items.splice(s.items.indexOf(objeto), 1)
  aprender(s, emit)
  emit('coleta', { objeto: objeto.id, tipo: objeto.type })
  return null
}

export function desmontar(s, d, emit) {
  const p = s.body
  const it = daCarga(s, d.alvo) ?? alvoVisivel(s, d)
  const naCarga = p.items.includes(it)
  if (connected(it)) return 'Desconecte a peça primeiro.'
  if (!it || !desmontavel(it) || (!naCarga && (p.inside || !aoAlcance(p, it))))
    return 'Não há objeto desmontável ao alcance.'
  if (it.type === 'conteiner' && s.others.some((o) => o.inside?.id === it.id || o.crossing === it.id)) return 'Abrigo ocupado.'
  if (s.root.exoplanet && it.type === 'conteiner' && it.x === 100 && it.y === 180) return 'A bancada de pouso é compartilhada.'
  const produtos = rendimento(it)
  const restantes = p.items.filter((o) => o !== it)
  const carga = [...restantes]
  const pecas = produtos.map((type, i) => identify(s, { id: s.serial + i + 1, type, born: s.t }))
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
    if (tipo === 'explorador') {
      const celula = p.items[indices[3]]
      const volts = celula.volts ?? 1.5
      if (volts < 1.2 || volts > 12 || celula.carga <= 0) return 'Bateria incompatível ou esgotada.'
      obra.volts = volts
      obra.wh = (celula.wh ?? 2) * (celula.carga ?? 30) / 100
      obra.kg = 0.83 + (celula.kg ?? 0.38)
    }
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
  if (hands(p).length) return 'Libere as pinças antes de desacoplar.'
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
  for (const it of carga) delete it.pinca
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
  const angle = d.direcao == null ? p.angle : Math.atan2(direction(d.direcao).y, direction(d.direcao).x)
  const side = it.pinca === 2 ? -3 : 3
  const local = !soltar ? position(it) : it.pinca && !d.direcao
    ? offset(offset(p, direction(angle), 8.2), direction(angle - Math.PI / 2), side)
    : offset(p, direction(angle), 10)
  if (!s.tiles[tile(local.x, local.y)] || blocked(s, local) ||
    s.soil[cell(local.x, local.y)] === 'canteiro' ||
    s.items.some((o) => o !== it && o.type !== 'monte' && clearance(local, o) < radius(it)))
    return 'Deslocamento bloqueado.'
  if (soltar) {
    p.items.splice(p.items.indexOf(it), 1)
    s.items.push(it)
  }
  release(s, it, local, soltar ? null : angle)
  emit('deslocamento_objeto', { objeto: it.id, acao: d.ato, posicao: local })
  return `${label[it.type]}: ${soltar ? 'soltei' : 'movi'} em frente ao chassi.`
}

export function interagir(s, d, emit) {
  const p = s.body, alvo = alvoVisivel(s, d)
  const perto = alvo && aoAlcance(p, alvo)
  const it = daCarga(s, d.peca ?? d.alvo)
  if (['engatar', 'desengatar', 'unir', 'desunir', 'fixar', 'desafixar'].includes(d.ato))
    return fit(s, d, nearObjects(s).filter((o) => aoAlcance(p, o)))
  if (d.ato === 'empilhar' && perto) return stack(s, it, alvo, d.ajuste, emit)
  if (connected(alvo)) return 'Desconecte a peça primeiro.'
  if (p.tow && d.ato === 'entrar') return 'Solte o engate antes de entrar.'
  switch (d.ato) {
    case 'sair': return 'A saída está bloqueada.'
    case 'depositar':
    case 'retirar': return transferir(s, alvo, d, emit)
    case 'construir': return construir(s, d, emit)
    case 'reparar': return reparar(s, emit)
    case 'guardar':
      if (it?.pinca && p.bagWorn) {
        delete it.pinca
        delete it.guardarEm
        return 'Peça guardada na mala.'
      }
      break
  }
  if (p.inside) return 'Preciso sair do contêiner primeiro.'
  switch (d.ato) {
    case 'entrar': return 'A porta está fora do alcance ou ocupada.'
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
    case 'segurar':
    case 'guardar': {
      const erro = receber(s, alvo, emit, d.ato === 'segurar')
      if (erro) return erro
      if (d.ato === 'segurar') return 'Segurando ' + label[alvo.type].toLowerCase() + '.'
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
