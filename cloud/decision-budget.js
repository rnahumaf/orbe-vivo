// Valores inteiros em milionésimos de dólar. O Nival público tem uma
// única instância de Planet. A linha 0 soma todas as vagas, inclusive as
// suspensas. Não há dados de identificação nem conteúdo de pedidos aqui.
const DAY = 86400000
// Margem fixa de US$ 0,0001 para o ensaio sintético da publicação.
const LIMIT = 999900, INDIVIDUAL = 100000
// Até 262.144 tokens × US$ 0,05 / milhão, com margem. O pedido bloqueia
// custos de saída e por chamada. Se faltar recibo, conserve a reserva.
const RESERVE = 14000

export class DecisionBudget {
  constructor(storage) {
    this.storage = storage
    storage.sql.exec('CREATE TABLE IF NOT EXISTS decision_cost(player INTEGER PRIMARY KEY, day INTEGER, spent INTEGER)')
  }
  reserve(player, now) {
    if (!Number.isSafeInteger(player) || player <= 0) return
    const day = Math.floor(now / DAY)
    return this.storage.transactionSync(() => {
      const sql = this.storage.sql
      const counts = sql.exec('SELECT player, spent, day FROM decision_cost WHERE player IN (0, ?)', player)
      for (const row of counts) {
        if (row.day > day) return
        if (row.day === day && row.spent + RESERVE > (row.player ? INDIVIDUAL : LIMIT)) return
      }
      sql.exec('INSERT INTO decision_cost VALUES(0,?,?),(?,?,?) ON CONFLICT(player) DO UPDATE SET ' +
        'spent=CASE WHEN day=excluded.day THEN spent+excluded.spent ELSE excluded.spent END,day=excluded.day',
      day, RESERVE, player, day, RESERVE)
      return { player, day }
    })
  }
  settle(ticket, cost) {
    if (ticket.done) return false
    ticket.done = true
    if (!Number.isFinite(cost) || cost < 0) return false
    const amount = Math.max(1, Math.ceil(cost * 1000000))
    this.storage.sql.exec('UPDATE decision_cost SET spent=spent+? WHERE day=? AND player IN (0,?)',
      amount - RESERVE, ticket.day, ticket.player)
    return amount <= RESERVE
  }
}
