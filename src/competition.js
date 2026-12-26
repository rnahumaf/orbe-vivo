// Um registro por composição e método, nunca por clique, ponto ou versão de
// firmware. As confirmações independentes contam para a progressão de cada
// expedição, mesmo quando outra já recebeu o crédito pelo pioneirismo.
const titles = {
  mineral: 'Confirmação mineral',
  build: 'Fabricação de microssonda',
  probe: 'Análise térmica e mecânica',
}
const positive = (n) => Number.isFinite(n) && n > 0
const separate = (a, b) => Number.isFinite(b) && Math.round(b * 100) - Math.round(a * 100) >= 100
const byPlayer = (a, b) => a - b

function recognize(s, kind, composition, at, emit) {
  const { records } = s.root.competition ??= { records: [], energy: [] }
  let r = records.find((o) => o.kind === kind && o.composition === composition)
  if (!r) {
    r = { kind, composition, at, players: [], credited: [] }
    records.push(r)
  }
  if (r.credited.includes(s.player)) return false
  r.credited.push(s.player)
  // A ordem dos orbes no passo de física não desempata uma descoberta.
  if (at < r.at) {
    r.at = at
    r.players = []
  }
  if (at === r.at) r.players.push(s.player)
  const subject = composition ? titles[kind] + ' · ' + composition : titles[kind]
  emit('descoberta', { texto: subject + '. Registro aceito para esta expedição.' })
  return true
}

export function progressCompetition(s, emit) {
  const build = s.engineering?.firstBuild
  if (s.root.exoplanet !== 1 || !build?.signal || build.id == null || !Number.isFinite(build.at) ||
      build.at < 0 || build.at > s.t) return
  recognize(s, 'build', null, build.at, emit)
}

export function registerEvidence(s, signal, emit) {
  if (s.root.exoplanet !== 1 || !signal?.id) return
  // O argumento identifica a leitura. A prova vem apenas da memória privada
  // preenchida pelos instrumentos do próprio orbe, no passo em que mediram.
  const reading = s.science?.signals?.find((o) => o.id === signal.id)
  if (reading?.stage !== 'confirmada' || !reading.composition ||
      ![reading.density, reading.hardness, reading.conductivity].every(positive)) return
  const [a, b, c] = reading.evidence ?? []
  if (a?.instrument !== 'densímetro' || b?.instrument !== 'espectrômetro' ||
      !Number.isFinite(a.at) || a.at < 0 || !separate(a.at, b.at) || b.at > s.t) return
  if (!c && b.at === s.t) {
    recognize(s, 'mineral', reading.composition, b.at, emit)
    return
  }
  const { lastProbe, firstBuild } = s.engineering ?? {}
  if (!reading.advanced || !positive(reading.thermal) || !positive(reading.strength) ||
      c?.instrument !== 'microssonda' || c.at !== s.t || !separate(b.at, c.at) ||
      lastProbe?.at !== c.at || lastProbe.id == null) return
  if (!s.root.competition?.records.some((r) => r.kind === 'mineral' &&
      r.composition === reading.composition && r.credited.includes(s.player))) return
  progressCompetition(s, emit)
  if (!recognize(s, 'probe', reading.composition, c.at, emit)) return

  // Energia acumulada desde o pouso. Uma única tentativa por orbe fecha
  // quando a primeira análise termina, já descontado o custo da microssonda.
  const { energy, records } = s.root.competition
  const own = records.filter((r) => r.credited.includes(s.player))
  if (firstBuild?.collector !== s.player || firstBuild.id !== lastProbe.id ||
      own.filter((r) => r.kind === 'probe').length !== 1 || !own.some((r) => r.kind === 'build') ||
      !positive(s.body.energiaUsadaJ)) return
  energy.push({ player: s.player, joules: Math.round(s.body.energiaUsadaJ) })
}

function efficiency(energy, player) {
  if (!energy.length) return null
  const joules = Math.min(...energy.map((o) => o.joules))
  const players = energy.filter((o) => o.joules === joules).map((o) => o.player).sort(byPlayer)
  return { joules, players, mine: energy.find((o) => o.player === player)?.joules ?? null }
}

export function competitionView(s) {
  const board = s.root.competition
  const own = (board?.records ?? []).filter((r) => r.credited.includes(s.player))
  const confirmed = own.filter((r) => r.kind === 'mineral').length
  const advanced = own.filter((r) => r.kind === 'probe').length
  const built = own.some((r) => r.kind === 'build')
  // Nunca propague a composição alheia, mesmo em registros empatados.
  // A lista pública expõe somente pioneiros. As réplicas são individuais.
  const records = (board?.records ?? []).map((r) => {
    const known = r.composition && own.some((o) => o.composition === r.composition)
    const title = known ? titles[r.kind] + ' · ' + r.composition : titles[r.kind]
    return { kind: r.kind, title, at: r.at, players: [...r.players].sort(byPlayer) }
  }).sort((a, b) => a.at - b.at || a.players[0] - b.players[0])
  const firsts = records.filter((r) => r.players.includes(s.player)).length
  const next = !confirmed ? 'Confirme uma composição com o densímetro e o espectrômetro.' :
    !built ? 'Leve uma amostra própria à base e fabrique a microssonda.' :
    !advanced ? 'Meça o afloramento com a microssonda. A primeira análise fecha o consumo da expedição.' :
    advanced < confirmed ? 'Meça as propriedades térmicas e mecânicas de outra composição conhecida.' :
    'Investigue outros afloramentos. Só composições distintas valem um novo registro.'
  return { confirmed, advanced, built, firsts, records, next, efficiency: efficiency(board?.energy ?? [], s.player) }
}
