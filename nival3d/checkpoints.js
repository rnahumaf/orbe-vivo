export const nameLimit = 48

// Ao abrir o menu, o motor pausa a animação. Só precisamos aguardar
// a gravação ou a consulta já enviada, nunca o fim de um deslocamento.
export function worldBook({ world, checkpoints }, apply) {
  let pending
  return {
    world,
    checkpoints,
    async track(operation) {
      const task = operation()
      pending = task
      try {
        return await task
      } finally {
        if (pending === task) pending = undefined
      }
    },
    async apply(command) {
      if (command.op === 'save') {
        if (!checkpointName(command.name) || !validLocation(command.landing))
          throw new Error('Checkpoint inválido.')
      } else if (command.confirm !== true || !['new', 'load', 'delete'].includes(command.op)) {
        throw new Error('Troca ou exclusão sem confirmação.')
      }
      await pending
      if (command.op === 'save') await this.beforeSave?.()
      const result = await apply(command)
      await this.afterChange?.(command, result)
      if (command.op === 'save' && result?.checkpoint) checkpoints.unshift(result.checkpoint)
      else if (command.op === 'delete' && result?.deleted === command.id) {
        const index = checkpoints.findIndex(c => c.id === command.id)
        if (index >= 0) checkpoints.splice(index, 1)
      } else if (['new', 'load'].includes(command.op) && result?.generation) return true
      else throw new Error('A alteração não foi confirmada.')
      return false
    },
  }
}

export function checkpointName(value) {
  if (typeof value !== 'string' || value.length > nameLimit || /[\p{Cc}\p{Cs}]/u.test(value)) return ''
  return value.trim()
}

export function locationOf({ center, heading, gaze, tilt }) {
  return [center.x, center.y, center.z, Math.atan2(Math.sin(heading), Math.cos(heading)), gaze, tilt]
}

export function validLocation(point) {
  return (
    Array.isArray(point) &&
    point.length === 6 &&
    point.every(Number.isFinite) &&
    point.slice(0, 3).every(n => Math.abs(n) <= 32) &&
    point.slice(3).every(n => Math.abs(n) <= Math.PI)
  )
}
