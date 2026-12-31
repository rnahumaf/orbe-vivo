import { build } from 'esbuild'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'

const output = 'public/nival3d'
await mkdir(output + '/assets', { recursive: true })
const page = await readFile('nival3d/index.html', 'utf8')
// O site só autoriza scripts locais externos. O pacote inclui o Three.js
// e os complementos usados no navegador, sem o importmap do servidor local.
const html = page.replace(/  <script type="importmap">.*<\/script>\r?\n/, '')
  .replace('src="local.js"', 'src="game.js"')
const license = await readFile(new URL('../LICENSE', import.meta.resolve('three')), 'utf8')
await build({
  entryPoints: ['nival3d/online.js'],
  bundle: true, format: 'esm', target: 'es2022', minify: true,
  banner: { js: '/*! Three.js\n' + license + '*/' },
  outfile: output + '/game.js',
})
await copyFile('nival3d/style.css', output + '/style.css')
for (const name of ['lroc_color_2k', 'rock_face_03_diff_1k', 'rock_face_03_nor_gl_1k', 'rock_face_03_arm_1k']) {
  const file = '/assets/' + name + '.jpg'
  await copyFile('nival3d' + file, output + file)
}
await writeFile(output + '/index.html', html)
