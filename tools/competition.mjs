// Simulação do motor sem clientes, banco nem rádio. Compare os mesmos pilotos
// nas duas vagas de um mundo de ensaio. Os programas já embarcam instalados
// para isolar o efeito das decisões, sem contabilizar uma transmissão.
import { EXAMPLES } from '../public/firmware.js'
import { competitionView } from '../src/competition.js'
import { Life } from '../src/life.js'
import { solar } from '../src/weather.js'
import { create } from '../src/world.js'

const factory = { name: 'Fábrica' }
const alternatives = [
  ...EXAMPLES.slice(0, 2),
  { name: 'Espera', source: 'orbe 1\nelse -> wait' },
  { name: 'Inválido em voo', source: 'orbe 1\nelse -> tool inexistente' },
]
const args = process.argv.slice(2)
const weather = args.includes('--poeira') ? 'Poeira em suspensão' : 'Céu aberto'
const control = args.includes('--controle')
const worlds = args.filter((arg) => arg !== '--poeira' && arg !== '--controle')
const seeds = worlds.length ? worlds.map(Number) : control ? Array.from({ length: 48 }, (_, i) => i + 1) : [7, 52, 201]
if (!seeds.every(Number.isSafeInteger)) throw new Error('Informe números inteiros para as amostras de ensaio.')

function match(seed, pair) {
  const root = create(seed, 0, 0, true)
  root.id = 1
  root.weather = weather
  root.body.solar = solar(root)
  const finish = new Map()
  const app = new Life({
    continuous: true, current: () => root,
    save(_, events) {
      for (const { type, at, data } of events) {
        const player = data.orbe ?? 1
        if (type === 'microssonda' && !finish.has(player)) finish.set(player, at)
      }
    },
  })
  const crew = [root, app.join('ensaio')]
  for (const [index, { source }] of pair.entries())
    if (source) app.action(root.id, 'firmware', { source }, crew[index])
  app.action(root.id, 'resume')
  // O mesmo horizonte permite comparar o total de achados, mesmo contra
  // quem ficou parado. O instante de conclusão registra só a primeira prova.
  while (control ? root.t < 65 && (root.competition?.energy.length ?? 0) < 2 : root.t < 90) app.tick(1)
  app.flush()
  return crew.map((s, i) => {
    const { firsts, confirmed, advanced, efficiency } = competitionView(s)
    return {
      mundo: seed, vaga: s.player, piloto: pair[i].name, confirmações: confirmed, análises: advanced,
      pioneirismos: firsts, conclusãoS: finish.get(s.player) ?? null, energiaJ: efficiency?.mine ?? null,
      erros: s.firmware?.errors ?? 0, restaurado: Boolean(pair[i].source && s.firmware?.version === 0),
    }
  })
}

const wins = [0, 0], totals = [0, 0]
let ties = 0, incomplete = 0
console.log(weather + (control ? ' · fábrica contra fábrica · até 65 s' : ' · 90 s por partida · duas vagas alternadas'))
for (const seed of seeds) {
  const rows = control ? match(seed, [factory, factory]) :
    alternatives.flatMap((other) => [...match(seed, [factory, other]), ...match(seed, [other, factory])])
  for (let i = 0; i < rows.length; i += 2) {
    const a = rows[i].energiaJ, b = rows[i + 1].energiaJ
    if (a == null || b == null) {
      incomplete++
      continue
    }
    totals[0] += a
    totals[1] += b
    if (a === b) ties++
    else wins[a < b ? 0 : 1]++
  }
  if (!control || rows.some((row) => row.energiaJ == null)) console.table(rows)
}
const completed = wins[0] + wins[1] + ties
console.log('Partidas sem duas marcas válidas', incomplete)
if (completed) console.log('Consumo médio por vaga em J nas demais partidas', totals.map((n) => n / completed))
console.log('Partidas com duas marcas de energia · menor consumo por vaga', { vaga1: wins[0], vaga2: wins[1], empates: ties })
