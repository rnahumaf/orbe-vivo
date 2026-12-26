import test from 'node:test'
import assert from 'node:assert/strict'
import { serve } from '../server.js'

test('Oito clientes autenticados comandam rodas independentes e só o anfitrião administra o mundo', async (t) => {
  const service = await serve({ port: 0, demonstration: true, key: '', distanceKm: 29979 })
  t.after(() => service.close())
  const { origin, app } = service
  const html = await (await fetch(origin)).text()
  const token = html.match(/name="orbe" content="([^"]+)"/)[1]
  const headers = (id) => ({ 'X-Orbe': token, origin, 'Content-Type': 'application/json',
    ...(id ? { 'X-Player': id } : {}) })
  const post = (op, args = {}, id) => fetch(origin + '/command', {
    method: 'POST', headers: headers(id), body: JSON.stringify({ op, run: 1, args, serial: 1 }),
  })
  const get = (path, id) => fetch(origin + '/' + path, { headers: headers(id) })
  assert.ok((await post('start')).ok)
  const players = [null]
  const invite = async () => {
    const { link } = await (await post('invite')).json()
    const ticket = new URLSearchParams(new URL(link).hash.slice(1)).get('convite')
    return { ticket }
  }
  for (let i = 1; i < 8; i++) {
    const args = await invite()
    const response = await post('join', args)
    assert.equal(response.status, 200)
    players.push((await response.json()).secret)
    assert.equal((await post('join', args)).status, 403)
  }
  assert.equal((await post('join', await invite())).status, 400)
  for (const op of ['reset', 'pause', 'invite', 'settings'])
    assert.equal((await post(op, {}, players[1])).status, 403)
  for (const path of ['runs', 'export?id=1', 'diary?id=2'])
    assert.equal((await get(path, players[2])).status, 403)
  assert.equal((await get('state', 'desconhecido')).status, 403)
  assert.equal((await post('gift', { type: 'pilha' }, players[2])).status, 403)
  await Promise.all(players.map(async (key, i) => {
    const left = (i + 1) * 10, right = -left
    const result = await post('pulse', { left, right }, key)
    assert.equal(result.status, 200)
    assert.equal((await result.json()).link.receipts.at(-1).status, 'em trânsito')
  }))
  app.tick(0.55)
  await Promise.all(players.map(async (key, i) => {
    const left = (i + 1) * 10, right = -left
    const state = await (await get('state', key)).json()
    assert.equal(state.link.receipts.at(-1).status, 'recebido')
    assert.equal(state.player, i + 1)
    assert.equal(state.plan.left, left)
    assert.equal(state.plan.right, right)
    assert.equal(state.team.length, 8)
    const scene = await (await get('scene?since=0', key)).json()
    assert.ok(scene.snapshot)
    const value = JSON.stringify([state, scene])
    assert.ok(!value.includes(app.s.worldKey))
    assert.ok(app.s.team.every((o) => !value.includes(o.identity)))
  }))
  assert.equal((await post('pause')).status, 200)
  assert.equal(app.s.pause, true)
  // O custo de criar o próximo planeta pode exceder os 100 ms deste rádio.
  // Controle o relógio de liberação do relatório independentemente da CPU.
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  assert.equal((await post('reset')).status, 200)
  assert.equal((await get('state', players[1])).status, 403)
  assert.equal((await get('export?id=1')).status, 409)
  t.mock.timers.tick(99)
  assert.equal((await get('export?id=1')).status, 409)
  t.mock.timers.tick(1)
  assert.equal((await get('export?id=1')).status, 200)
  const report = await (await get('export?id=1')).json()
  const decisions = report.eventos.filter((e) => e.tipo === 'decisao')
  assert.equal(report.resumo.decisoes, decisions.length)
  assert.equal(new Set(decisions.map((e) => e.dados.orbe ?? 1)).size, 8)
})
