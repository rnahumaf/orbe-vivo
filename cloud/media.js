import { spawnSync } from 'node:child_process'
import { statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, dirname } from 'node:path'
import { groundMaterials } from '../public/materials.js'

const location = process.argv[2]
if (!['--local', '--remote'].includes(location)) throw new Error('Escolha --local ou --remote.')
const target = process.argv[3] === '--persist-to' && location === '--local' ? ['--persist-to', process.argv[4]] : []
const cli = join(dirname(createRequire(import.meta.url).resolve('wrangler/package.json')), 'bin', 'wrangler.js')
let bytes = 0
for (const file of [...groundMaterials.map((m) => m.file), 'expedicao.mp3']) {
  const source = 'public/' + file
  const type = file.endsWith('.jpg') ? 'image/jpeg' : 'audio/mpeg'
  bytes += statSync(source).size
  const job = spawnSync(process.execPath, [cli, 'r2', 'object', 'put', 'orbe-midia/' + file, location,
    '--file', source, '--content-type', type, ...target], { stdio: 'inherit' })
  if (job.status !== 0) throw new Error('Falha ao gravar ' + file)
}
console.log('R2', location, bytes, 'bytes')
