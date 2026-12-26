import { survey } from './survey.js'
import { rechargeTools } from './engineering.js'
import { solar } from './weather.js'
import { suspension, WHEEL } from './motion.js'
import { bagLoad, clamp, gerador, round, UNIT, visible, vivo } from '../public/land.js'
import { intensity, potencia, regulate } from '../public/environment.js'
import { moisture } from '../public/soil.js'

export function telemetria(s) {
  const p = s.body, off = s.end || p.desligado
  const rpm = (v) => off ? 0 : round(v * 30 / (Math.PI * WHEEL))
  return {
    motorRPM: off ? 0 : Math.round(2600 * p.esforco),
    ventoinhaRPM: off ? 0 : Math.round(400 + 1700 * p.esforco + 2100 * clamp((p.temperatura - 35) / 28, 0, 1)),
    esquerdaRPM: rpm(p.left), direitaRPM: rpm(p.right),
    velocidade: off ? 0 : round((p.left + p.right) / (2 * UNIT)),
    rumo: Math.round((450 + p.angle * 180 / Math.PI) % 360) % 360,
  }
}
export function foco(s) {
  const a = s.attention
  if (!a || a.until <= s.t || s.body.desligado || s.end || s.plan?.kind === 'deslocamento') return null
  const alvo = survey(s).detail.find((o) => o.id === a.object)
  if (!alvo || !visible(s, s.body, alvo.x, alvo.y)) return null
  return { signal: 'v' + alvo.id, x: alvo.x, y: alvo.y }
}
export function orientarSensores(s, dt, metros, trabalhando) {
  const p = s.body
  const carga = clamp(Math.max(trabalhando ? 0.75 : 0, metros * UNIT / dt / 24, Math.abs(p.left - p.right) / 48), 0, 1)
  p.esforco += (carga - p.esforco) * -Math.expm1(-dt / (carga > p.esforco ? 1.5 : 6))
  if (p.desligado || s.end) p.esforco = 0
  suspension(s)
  if (foco(s)) return
  s.attention = null
  if (s.t < (s.glanceAt ?? 0) || p.inside || p.desligado || s.plan?.kind === 'deslocamento') return
  s.glanceAt = s.t + 7
  const alvo = survey(s).detail.find((o) => (vivo(o) || o.type === 'platina') && visible(s, p, o.x, o.y))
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
  carga.energyMult += (p.tow?.kg ?? 0) * 0.18
  const exposto = !p.inside
  const molhado = exposto ? Math.max(0, moisture(s, p.x, p.y) - 0.55) : 0
  const vento = exposto ? Math.max(0, ceu.vento - 40) / 45 : 0
  p.umidade = clamp(p.umidade + dt * ((exposto && ceu.chuva ? 0.83 : -0.23) + molhado), 0, 100)
  p.oxidacao = clamp(p.oxidacao + dt * (p.umidade / 100) * (exposto ? 0.16 : 0.009), 0, 100)
  regulate(s, dt, ceu)
  const abrasao = exposto && ceu.areia ? 0.14 : 0
  const corrosao = Math.max(0, p.oxidacao - 15) * 0.0012
  const calor = Math.max(0, p.temperatura - 59) * 0.007
  const velocidade = Math.max(Math.abs(p.left), Math.abs(p.right)) || (s.plan?.speed ?? 0) * 0.1
  const desgaste = (trabalhando ? 0.009 : velocidade * 0.0006) * carga.energyMult
  p.integridade = clamp(p.integridade - dt * (abrasao + corrosao + calor + vento * 0.058 + desgaste), 0, 100)
  if (exposto) p.dust = clamp(p.dust + dt * (ceu.areia ? 0.014 * intensity(ceu, p.x, p.y) : ceu.chuva ? -0.05 : 0), 0, 1)
  p.solar = solar(s, ceu)
  p.demanda = round((trabalhando ? 8 : s.plan?.kind === 'espera' ? 0.03 : 0.12 + velocidade * 0.27) * carga.energyMult)
  p.energiaUsadaJ = (p.energiaUsadaJ ?? 0) + (p.solar < 0.25 ? 0 : Math.min(p.solar, p.demanda) * dt)
  if (s.root?.exoplanet === 1) rechargeTools(s, dt)
  if (!p.integridade) s.end = 'falha irreversível do robô'
  return carga
}
