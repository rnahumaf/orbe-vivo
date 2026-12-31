// Compromissos públicos têm uma condição física de término. A mensagem,
// a redação da resposta e o raciocínio não fazem parte dessa condição.

export function commitment(id, reply, sensors) {
  const { objetivo, x, z, alvo } = reply
  const goal = { id, objetivo, tentativas: 0, turnos: 0 }
  if (objetivo === 'chegar') goal.destino = [x, z]
  if (objetivo === 'escavar') goal.cortes = (sensors.relevo.cortes ?? 0) + (Number(alvo) || 1)
  if (['fabricar', 'instalar'].includes(objetivo)) goal.alvo = alvo
  return goal
}

// Só um compromisso aceito pelo próprio Orbe orienta a primeira ação.
export function directAction(goal, sensors, proposed) {
  if (goal?.objetivo === 'conectar' && sensors.agua?.passagemAberta && sensors.agua.direcao &&
      ['cavar', 'conectar'].includes(proposed.name))
    return { name: 'esperar', args: { segundos: 3 } }
  if (!goal || goal.tentativas || goal.turnos) return proposed
  if (goal.objetivo === 'conectar' && !sensors.agua?.chegouAoCanion && !(sensors.agua?.passagemAberta && sensors.agua.direcao))
    return { name: 'conectar', args: {} }
  if (goal.objetivo === 'inventario') return { name: 'inventario', args: {} }
  if (goal.objetivo === 'chegar')
    return { name: 'navegar', args: { x: goal.destino[0], z: goal.destino[1] } }
  return proposed
}

export function completed(goal, sensors, call, result) {
  const { posicao, relevo } = sensors
  const success = result?.ok && !result.interrompido
  switch (goal.objetivo) {
    case 'chegar':
      return Math.hypot(posicao[0] - goal.destino[0], posicao[2] - goal.destino[1]) <= 0.06 ||
        (call?.name === 'percorrer' && Array.isArray(result?.etapas) &&
          result.etapas.some((entry, i) => Array.isArray(entry) && entry[2] === 'chegou' &&
            call.args.pontos[i]?.x === entry[0] && call.args.pontos[i]?.z === entry[1] &&
            Math.hypot(entry[0] - goal.destino[0], entry[1] - goal.destino[1]) <= 0.06))
    case 'escavar': return relevo.cortes >= goal.cortes
    case 'conectar': return sensors.agua?.chegouAoCanion === true
    case 'fabricar':
    case 'instalar':
      return success && call?.name === 'pinca' && call.args.modo === goal.objetivo && call.args.objeto === goal.alvo
    case 'inventario': return success && call?.name === 'inventario' && !!result.inventario
    default: return success && call?.name === goal.objetivo
  }
}

export function progress(goals = [], frame, last) {
  const active = [], ended = []
  const result = frame.previous === null ? null : frame.result
  for (const pending of goals) {
    const goal = { ...pending }
    if (['entregar', 'pegar', 'guardar', 'consultar'].includes(goal.objetivo)) {
      ended.push({ id: goal.id, objetivo: goal.objetivo, estado: 'bloqueado' })
      continue
    }
    const done = completed(goal, frame.sensors, last, result)
    // Só o primeiro pedido tem prioridade de execução. Uma pergunta
    // intermediária não esgota as tentativas dos demais.
    if (!done && !active.length && !ended.length && result && !result.interrompido) {
      if (!result.ok) goal.tentativas++
      if (result.cortes > 0 && goal.objetivo === 'escavar') goal.turnos = 0
      else goal.turnos++
    }
    if (done || goal.tentativas >= 2 || goal.turnos >= 6) {
      ended.push({ id: goal.id, objetivo: goal.objetivo, estado: done ? 'concluido' : 'bloqueado' })
    } else active.push(goal)
  }
  return { active, ended }
}
