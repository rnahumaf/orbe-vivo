import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
export function verifyEvent({ sha256, ...value }, id, n, previous) {
  if (value.run !== id || value.anterior !== previous || value.n !== n || digest(value) !== sha256)
    throw new Error('Divergência no diário. Confira o registro ' + n + '.')
  return sha256
}

// Formato orbe-vivo/1. Lê um registro por vez, inclusive para vidas longas.
export async function audit(path) {
  const stream = createReadStream(path, { encoding: 'utf8' })
  const lines = createInterface({ input: stream, crlfDelay: Infinity })
  let header,
    previous = null,
    n = 0,
    ended = false,
    decisions = 0,
    lastType
  const prefix = '{"resumo":',
    suffix = ',"eventos":['
  try {
    for await (const line of lines) {
      if (!header) {
        if (!line.startsWith(prefix) || !line.endsWith(suffix))
          throw new Error('Formato de arquivo desconhecido.')
        const { sha256, ...summary } = JSON.parse(line.slice(prefix.length, -suffix.length))
        if (summary.formato !== 'orbe-vivo/1' || digest(summary) !== sha256)
          throw new Error('Resumo alterado.')
        header = summary
        continue
      }
      if (ended) throw new Error('Dados após o encerramento.')
      if (line === ']}') {
        ended = true
        continue
      }
      const comma = line.endsWith(',')
      if (comma !== n + 1 < header.quantidadeEventos) throw new Error('Sequência inválida.')
      const event = JSON.parse(comma ? line.slice(0, -1) : line)
      previous = verifyEvent(event, header.run, ++n, previous)
      lastType = event.tipo
      if (event.tipo === 'decisao') decisions++
    }
    if (
      !ended ||
      n !== header.quantidadeEventos ||
      previous !== header.hashFinal ||
      decisions !== header.decisoes ||
      (header.fimUTC && lastType !== 'fim')
    )
      throw new Error('Diário incompleto.')
    return header
  } finally {
    lines.close()
    stream.destroy()
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (!process.argv[2]) throw new Error('Forneça o caminho do arquivo JSON.')
    const info = await audit(process.argv[2])
    console.log(
      'Missão ' +
        info.run +
        ' íntegra. ' +
        info.quantidadeEventos +
        ' registros, ' +
        info.decisoes +
        ' decisões.',
    )
    console.log('SHA-256 final ' + info.hashFinal)
  } catch (err) {
    console.error(
      err.code
        ? 'Não foi possível ler o arquivo.'
        : err instanceof SyntaxError
          ? 'JSON inválido.'
          : err.message,
    )
    process.exitCode = 1
  }
}
