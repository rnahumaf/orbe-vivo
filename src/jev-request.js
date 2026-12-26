import { cell, dist, round, UNIT } from '../public/land.js'
import { bearing, local } from '../public/planet.js'
import { render } from '../public/pixels.js'
import { engineeringView, landing } from './engineering.js'
import { openings } from './navigation.js'
import { pictureURL } from './png.js'

export const MODEL = 'typesafe/jev-1.16'
const question = (instructions, criteria) => ({ type: 'choice', instructions, criteria })
const degrees = (a, b) => Math.round((bearing(a, b) * 180 / Math.PI + 360) % 360)
const directions = { N: 'norte', NE: 'nordeste', L: 'leste', SE: 'sudeste', S: 'sul', SO: 'sudoeste', O: 'oeste', NO: 'noroeste' }

// Só rasterize a memória do observador. Nenhuma captura do navegador,
// texto de terceiros ou parâmetro de geração faz parte do pedido.
function instrumentImage(s, signals) {
  const frame = render(s, 'known', 160, 144)
  const mark = (x, y, color) => {
    if (x >= 0 && x < frame.width && y >= 0 && y < frame.height)
      frame.data.set(color, 4 * (y * frame.width + x))
  }
  for (const signal of signals) {
    const q = local(s.body, signal)
    const x = 80 + Math.round(q.x) - Math.round(s.body.x)
    const y = 72 + Math.round(q.y) - Math.round(s.body.y)
    if (Math.hypot(x - 80, y - 72) < 5 || !s.known[cell(signal.x, signal.y)]) continue
    const color = signal.stage === 'confirmada' ? [23, 236, 225, 255] : [252, 91, 72, 255]
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++)
      if (Math.abs(i) + Math.abs(j) <= 3) mark(x + i, y + j, color)
  }
  return pictureURL(frame)
}

export function decisionRequest(s) {
  const p = s.body, gear = engineeringView(s)
  const readings = (s.science?.transect ?? []).filter((o) => !o.depth && o.at <= s.t)
    .sort((a, b) => b.at - a.at).slice(0, 5)
  const signals = (s.science?.signals ?? []).filter((o) => o.observedAt <= s.t)
    .sort((a, b) => dist(a, p) - dist(b, p)).slice(0, 5)
  const context = {
    objetivo: s.brief?.goal || 'Explorar, confirmar minerais diferentes, fabricar a microssonda e completar três análises.',
    quadro: 'Memória local de 10 × 9 m, norte acima. Orbe no centro, escuro desconhecido, vermelho suspeita, turquesa confirmado. Ângulos a partir do leste no sentido horário.',
    base: { metros: round(dist(p, landing) / UNIT), graus: degrees(p, landing) },
    equipamento: { integridade: round(p.integridade), solarW: p.solar, cargaJ: gear.chargeJ,
      amostras: gear.samples, microssonda: Boolean(gear.tool) },
    tempo: s.weather, temperaturaC: s.science?.climate?.temperature,
    passagemLivreMetros: openings(s), desvios: s.pilot.failures,
    ultimoPercursoMetros: s.feedback?.deslocamentoM,
    leituras: readings.map((r) => ({ haSegundos: round(s.t - r.at), fratura: r.fracture, hidratacao: r.hydration,
      potencial: r.grade, gradiente: r.gradient, rumoGradiente: r.gradientBearing })),
    sinais: signals.map((o) => ({ metros: round(dist(p, o) / UNIT), graus: degrees(p, o),
      etapa: o.stage, composicao: o.composition, analisado: Boolean(o.advanced) })),
    recentes: s.brief?.recent?.slice(-3).map((o) => ({ decisao: o.label, haSegundos: round(s.t - o.at) })),
  }
  const options = { manter: 'Manter a rota de prospecção do piloto' }
  for (const [key, name] of Object.entries(directions))
    if (context.passagemLivreMetros[key] >= 0.5) options[key] = 'Explorar a ' + name
  if (readings[0]?.gradient > 0) options.gradiente = 'Seguir o aumento local do potencial mineral'
  const questions = {
    rota: question('Se houver terreno livre e nenhum sinal pendente, que estratégia atende ao objetivo do operador?', options),
    bloqueio: question('Caso o caminho fique bloqueado, qual alternativa seria mais útil e segura?', options),
    achado: question('Se encontrar um afloramento ainda não analisado, qual deve ser a prioridade?', {
      investigar: 'Aproximar e medir o sinal com os instrumentos disponíveis',
      continuar: 'Prosseguir por um trecho antes de investigar outro sinal',
    }),
  }
  if (s.brief?.goal) questions.retorno = question('O objetivo e a situação atual já exigem encerrar a saída?', {
    seguir: 'Continuar com a exploração científica', voltar: 'Encerrar a missão e voltar à base agora',
  })
  return { model: MODEL, state: [JSON.stringify(context),
    { type: 'image_url', image_url: { url: instrumentImage(s, signals) } }], questions,
    provider: { max_price: { prompt: 0.05, completion: 0, request: 0 } } }
}

// A escolha vem exclusivamente do conjunto oferecido na consulta.
// Recusas parciais, respostas de outro modelo e campos extras não viram comandos.
export function decodeChoices(body, response) {
  if (response?.model !== MODEL && !/^typesafe\/jev-1\.16-\d{8}$/.test(response?.model)) return
  const plan = {}
  for (const [key, q] of Object.entries(body.questions)) {
    const answer = response.answers?.[key]
    if (answer?.type !== 'choice' || typeof answer.choice !== 'string' || !Object.hasOwn(q.criteria, answer.choice)) return
    plan[key] = answer.choice
  }
  return plan
}

export async function consult(body, key, fetcher = fetch) {
  const reply = await fetcher('https://openrouter.ai/api/v1/decisions', {
    method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(7000),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify(body),
  })
  if (!reply.ok) return { status: reply.status }
  const data = await reply.json()
  const cost = data?.usage?.cost
  return { status: 200, plan: decodeChoices(body, data), cost }
}
