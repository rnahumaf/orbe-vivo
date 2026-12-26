import { aoAlcance, canCarryMore, cell, clamp, dist, radius, vivo } from '../public/land.js'
import { irradiacao, surfaceHeat } from '../public/environment.js'
import { centro, moisture } from '../public/soil.js'
import {
  especies, hidratada, metaCrescimento, PROTECAO_SEGUNDOS, RAIO_PROPAGACAO, UMIDADE_PLANTIO,
  UMIDADE_PROPAGACAO, VIGOR_MATRIZ,
} from '../public/nature.js'
import { locaisDeTrabalho, workSite } from './field.js'
import { molhar, protegida } from './hydrology.js'
import { object } from './ruinas.js'

export function avaliarExtracao(s, o) {
  const p = s.body
  const separar = o.type !== 'broto'
  if (separar && o.vigor < VIGOR_MATRIZ) return { erro: 'A matriz está frágil demais para ceder outro broto.' }
  const capsula = p.items.find((it) => it.type === 'capsula')
  const broto = {
    id: separar ? s.serial + 1 : o.id,
    type: 'broto',
    especie: o.especie,
    ...(o.ecotype && { ecotype: o.ecotype }),
    born: separar ? s.t : o.born,
    extraido: true,
    protegido: Boolean(capsula),
    extraidoEm: s.t,
    vigor: Math.max(0, o.vigor - (capsula ? 8 : 44)),
  }
  const carga = p.items.filter((it) => it !== capsula)
  const teste = canCarryMore(carga, broto, p.bagWorn)
  if (!teste.ok) return { erro: teste.reason }
  if (!broto.vigor) return { erro: 'A retirada destruiria o broto. Preciso regar ou montar uma cápsula.' }
  return { separar, capsula, broto, carga }
}
export function extrair(s, o, emit) {
  if (!vivo(o) || !aoAlcance(s.body, o)) return 'Não há vida vegetal ao alcance.'
  const { erro, separar, capsula, broto, carga } = avaliarExtracao(s, o)
  if (erro) return erro
  if (separar) {
    s.serial++
    o.vigor -= 38
  } else s.items.splice(s.items.indexOf(o), 1)
  s.body.items = [...carga, broto]
  const texto = capsula
    ? 'Raízes na cápsula. Tenho três minutos de proteção.'
    : 'Raízes expostas! O broto perde vigor a cada segundo. Preciso transplantar já.'
  emit('extracao', { origem: o.id, broto, capsula: capsula?.id, texto })
  return texto
}

export function plantar(s, d, emit) {
  const i = s.body.items.findIndex((o) => o.type === 'broto' && o.vigor > 0 && (!d.peca || 'v' + o.id === d.peca))
  if (i < 0) return 'Não tenho um broto vivo.'
  if (!locaisDeTrabalho(s).plantar.includes(d.direcao))
    return `Preciso de um canteiro livre com umidade de pelo menos ${UMIDADE_PLANTIO * 100}%.`
  const ponto = workSite(s, d.direcao)
  const [broto] = s.body.items.splice(i, 1)
  const { id, type, especie, vigor } = broto
  const muda = { id, type, especie, vigor, ...(broto.ecotype && { ecotype: broto.ecotype }), ...ponto, born: s.t, crescimento: 0, cultivado: true }
  s.items.push(muda)
  s.missao.plantios++
  const texto = `Transplantei um broto de ${especies[especie]}. Vou acompanhar a umidade.`
  emit('plantio', { objeto: muda, texto })
  return texto
}

function propagar(s, o, emit) {
  for (const [chave, tipo] of Object.entries(s.soil)) {
    if (tipo !== 'canteiro' || chave === cell(o.x, o.y)) continue
    const p = centro(chave)
    if (dist(o, p) > RAIO_PROPAGACAO || moisture(s, p.x, p.y) < UMIDADE_PROPAGACAO) continue
    if (s.items.some((vizinho) => dist(vizinho, p) <= radius(vizinho) + 1)) continue
    const muda = object(s, 'broto', p.x, p.y)
    Object.assign(muda, { ...(o.ecotype && { ecotype: o.ecotype }), especie: o.especie, vigor: 75, cultivado: true, matriz: o.id })
    molhar(s, p, -0.09)
    o.crescimento = 0
    o.vigor -= 20
    emit('proliferacao', { matriz: o.id, objeto: muda })
    return
  }
}

function secar(o, emit) {
  const id = o.id, especie = o.especie
  for (const chave of Object.keys(o)) if (!['id', 'x', 'y', 'born'].includes(chave)) delete o[chave]
  o.type = 'residuo'
  emit('perda_vegetal', { id, especie })
}

// O prazo continua correndo na mala deixada no solo e no estoque de cada contêiner.
export function atualizarCultivo(s, ceu, dt, emit) {
  const estufas = s.items.filter((o) => o.type === 'estufa')
  const cargas = [s.body.items, ...(s.team ?? []).map((orb) => orb.body.items)]
  for (const o of [...s.items]) {
    if (o.estoque || o.items) cargas.push(o.estoque ?? o.items)
    if (!vivo(o)) continue
    const segundos = Math.min(dt, s.t - o.born)
    const agua = moisture(s, o.x, o.y)
    const estufa = protegida(estufas, o)
    const luz = irradiacao(ceu, o.x, o.y)
    const calor = surfaceHeat(ceu, o.x, o.y, 'canteiro', agua)
    const estresse = !estufa && (ceu.areia || ceu.vento >= 50 || calor > 45)
    const umida = hidratada(agua)
    // As poucas colônias silvestres entram em dormência nas fendas secas.
    if (o.silvestre && !umida) continue
    const dano = (umida ? 0 : 0.19) + (estresse ? 0.26 : 0)
    o.vigor = clamp(o.vigor + segundos * (dano ? -dano : 0.055), 0, 100)
    if (o.vigor <= 0) {
      secar(o, emit)
      continue
    }
    if (!umida || estresse || luz < 0.15) continue
    const fator = estufa ? 1 : clamp(s.oxigenio / 8, 0.25, 1)
    const meta = metaCrescimento(o)
    o.crescimento = Math.min(meta, o.crescimento + segundos * fator * (o.ecotype?.growth ?? 1) * Math.min(1, luz * 2))
    molhar(s, o, -segundos * 0.00036 * (o.ecotype?.water ?? 1))
    if (o.crescimento < meta) continue
    if (o.type === 'broto') {
      o.type = o.especie
      o.crescimento = 0
      emit('maturacao', { objeto: o })
    } else if (o.vigor >= VIGOR_MATRIZ) propagar(s, o, emit)
  }
  for (const itens of cargas)
    for (const o of itens) {
      if (o.type !== 'broto') continue
      const inicio = o.extraidoEm + (o.protegido ? PROTECAO_SEGUNDOS : 0)
      const exposto = clamp(s.t - inicio, 0, dt)
      const robo = itens === s.body.items ? s : s.team?.find((orb) => itens === orb.body.items)
      const trepidacao = ['deslocamento', 'pulso'].includes(robo?.plan?.kind) ? 0.65 : 0
      o.vigor -= exposto * (1.4 + trepidacao)
      if (o.vigor <= 0) {
        secar(o, emit)
        if (itens === s.body.items) emit('perda_observada', { objeto: o.id, texto: 'O broto em transporte secou.' })
      }
    }
}
