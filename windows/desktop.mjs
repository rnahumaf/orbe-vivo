import { serve } from '../server.js'

// A janela mantém a entrada padrão aberta durante a vida do processo.
// Se o Windows fechar o host, o fim do canal também pausa e salva a missão.
try {
  const service = await serve()
  let closing = false
  async function close() {
    if (closing) return
    closing = true
    await service.close()
    process.exit()
  }
  process.stdin.once('end', close)
  process.stdin.once('data', close)
  process.stdin.resume()
  process.once('SIGTERM', close)
  process.stdout.on('error', close)
  process.stdout.write(service.origin + '\n')
} catch (error) {
  process.stdout.write(error.code === 'EADDRINUSE' ? 'occupied\n' : 'failed\n')
  process.exitCode = 1
}
