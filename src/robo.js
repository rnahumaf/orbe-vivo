import { aoAlcance, bagLoad, clamp, gerador, label, position, relevo, round, UNIT, visible, vivo } from '../public/land.js'
import { potencia, regulate } from '../public/environment.js'
import { moisture } from '../public/soil.js'

export function telemetria(s) {
  const p = s.body
  if (s.end || p.desligado) return { motorRPM: 0, ventoinhaRPM: 0 }
  return {
    motorRPM: Math.round(2600 * p.esforco),
    ventoinhaRPM: Math.round(400 + 1700 * p.esforco + 2100 * clamp((p.temperatura - 35) / 28, 0, 1)),
  }
}
export function foco(s) {
  const a = s.attention
  if (!a || a.until <= s.t || s.body.held || s.body.desligado || s.end || s.plan?.kind === 'deslocamento') return null
  const alvo = s.items.find((o) => o.id === a.object)
  if (!alvo || !visible(s, s.body, alvo.x, alvo.y)) return null
  return { signal: 'v' + alvo.id, x: alvo.x, y: alvo.y }
}
export function orientarSensores(s, dt, metros, trabalhando) {
  const p = s.body
  const carga = clamp(Math.max(trabalhando ? 0.75 : 0, metros * UNIT / dt / 6), 0, 1)
  p.esforco += (carga - p.esforco) * -Math.expm1(-dt / (carga > p.esforco ? 1.5 : 6))
  if (p.desligado || s.end) p.esforco = 0
  p.z = p.inside || p.held ? 0 : relevo(s.items, p)
  if (foco(s)) return
  s.attention = null
  if (s.t < (s.glanceAt ?? 0) || p.held || p.inside || p.desligado || s.plan?.kind === 'deslocamento') return
  s.glanceAt = s.t + 7
  const alvo = s.items.find((o) => (vivo(o) || (p.bateria < 30 && gerador(o))) && visible(s, p, o.x, o.y))
  if (alvo) s.attention = { object: alvo.id, until: s.t + 3 }
}
export function gerarRecursos(s, ceu, dt) {
  for (const o of s.items) {
    if (!gerador(o) && o.type !== 'condensador') continue
    const segundos = clamp(s.t - o.born, 0, dt)
    if (gerador(o)) o.carga = Math.min(60, o.carga + potencia(ceu, o) * segundos)
    if (o.type === 'condensador') {
      const taxa = ceu.chuva ? 1 / 48 : !ceu.sol && ceu.vento < 30 ? 1 / 1100 : 0
      o.agua = Math.min(3, o.agua + taxa * segundos)
    }
  }
}

// O circuito de emergência exige contato desobstruído mesmo com a câmera desligada.
function podeConectar(s, fonte) {
  const p = s.body
  return !p.inside && !p.held && aoAlcance(p, fonte) &&
    visible(s, p.desligado ? position(p) : p, fonte.x, fonte.y)
}
export function recarregar(s, fonte, emit) {
  const p = s.body
  if (p.bateria >= 100) return 'A bateria está cheia.'
  const naCarga = p.items.includes(fonte)
  if (!fonte || (!naCarga && (!s.items.includes(fonte) || !podeConectar(s, fonte))))
    return 'Fonte de energia fora do alcance.'
  if ((!gerador(fonte) && fonte.type !== 'pilha') || fonte.carga < 0.1) return 'Sem carga disponível.'
  const ganho = Math.min(100 - p.bateria, fonte.carga)
  fonte.carga -= ganho
  p.bateria += ganho
  if (fonte.type === 'pilha' && fonte.carga < 0.1) {
    const lista = naCarga ? p.items : s.items
    lista.splice(lista.indexOf(fonte), 1)
  }
  const texto = `${label[fonte.type]} · recuperei ${round(ganho).toLocaleString('pt-BR')}% de bateria.`
  emit('recarga', { fonte: fonte.id, ganho: round(ganho), bateria: round(p.bateria), texto })
  return texto
}
export function reparar(s, emit) {
  const p = s.body
  if (p.integridade >= 100 && !p.oxidacao) return 'Não há danos a reparar.'
  const i = p.items.findIndex((o) => o.type === 'peca')
  if (i < 0) return 'Preciso de uma peça de reposição na carga.'
  const [peca] = p.items.splice(i, 1)
  p.integridade = Math.min(100, p.integridade + 32)
  p.oxidacao = Math.max(0, p.oxidacao - 42)
  p.umidade *= 0.25
  const texto = 'Troquei as peças gastas e refiz a vedação.'
  emit('reparo', { peca: peca.id, integridade: round(p.integridade), oxidacao: round(p.oxidacao), texto })
  return texto
}

export function atualizarRobo(s, ceu, dt, trabalhando) {
  const p = s.body, carga = bagLoad(p.items, p.bagWorn)
  const exposto = !p.inside
  const molhado = exposto && !p.held ? Math.max(0, moisture(s, p.x, p.y) - 0.55) : 0
  const vento = exposto ? Math.max(0, ceu.vento - 40) / 45 : 0
  p.umidade = clamp(p.umidade + dt * ((exposto && ceu.chuva ? 0.83 : -0.23) + molhado), 0, 100)
  p.oxidacao = clamp(p.oxidacao + dt * (p.umidade / 100) * (exposto ? 0.16 : 0.009), 0, 100)
  regulate(s, dt, ceu)
  const abrasao = exposto && ceu.areia ? 0.14 : 0
  const corrosao = Math.max(0, p.oxidacao - 15) * 0.0012
  const calor = Math.max(0, p.temperatura - 59) * 0.007
  const velocidade = s.plan?.speed ?? 0
  const desgaste = (trabalhando ? 0.009 : velocidade * 0.0006) * carga.energyMult
  p.integridade = clamp(p.integridade - dt * (abrasao + corrosao + calor + vento * 0.058 + desgaste), 0, 100)
  const espera = s.plan?.kind === 'espera'
  const terreno = p.z > 0 ? 1.55 : 1
  const consumo = trabalhando ? 0.14 : velocidade ? 0.009 * velocidade * terreno : espera ? 0.0005 : 0.003
  p.bateria = clamp(p.bateria - dt * consumo * (1 + vento + p.oxidacao * 0.004) * carga.energyMult, 0, 100)
  if (!p.integridade) s.end = 'falha irreversível do robô'
  return carga
}
export function fonteEmergencial(s) {
  const p = s.body
  return p.items.find((o) => o.type === 'pilha' && o.carga >= 0.1) ||
    s.items.find((o) => (gerador(o) || o.type === 'pilha') && o.carga >= 3 && podeConectar(s, o))
}
