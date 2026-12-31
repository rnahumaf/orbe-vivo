import { start } from './main.js'
import { localWorlds } from './local-worlds.js'
import { connection } from './autonomy.js'

start(async () => {
  const status = await fetch('/api/nival3d/agent', { cache: 'no-store' })
  if (!status.ok) throw new Error('Servidor local indisponível.')
  const { active, memory } = await status.json()
  const game = await localWorlds(memory)
  const request = connection(() => ({ generation: game.generation }))
  return { ...game, decide: active ? frame => game.worlds.track(() => request(frame)) : null }
})
