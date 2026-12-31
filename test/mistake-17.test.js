// docs/MISTAKES.md row 17: the dashboard was down for an unknown time and nothing said so, so an
// approval had nowhere to be answered. The supervisor loop asks it once a tick now.
//
// Every server here is this file's own. No test may contact port 7777, which is Rafiul's.
//
// Run: node --test test/mistake-17.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { REPO, sandbox } from './helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const sb = sandbox()
after(() => sb.cleanup())
const lib = await import(path.join(sb.root, 'bin', 'supervisor-lib.mjs'))
const T0 = Date.parse('2026-12-31T00:00:00Z')

function server(code = 307) {
  const seen = []
  const s = http.createServer((q, r) => { seen.push(`${q.method} ${q.url}`); if (code) { r.writeHead(code, { location: '/x' }); r.end() } })
  s.unref()   // a failed assertion must not keep this file running
  return new Promise(ok => s.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${s.address().port}/`, seen, close: () => { s.closeAllConnections(); return new Promise(d => s.close(d)) } })))
}
const pass = async (id, url, minute) => lib.tick({ root: sb.root, runId: id, now: T0 + minute * 60000, fileAsk: () => null, sweep: () => null, dashboard: { url, ok: await lib.askDashboard(url, 300) } })
const flags = (id, word = /dashboard down/) => sb.events(id).filter(e => word.test(e.msg))

test('row 17: a dashboard that answers raises nothing, and it is only read', async () => {
  const s = await server()
  const id = sb.newRun()
  for (const m of [0, 3, 6]) await pass(id, s.url, m)
  assert.equal(flags(id, /dashboard/).length, 0)
  assert.deepEqual(s.seen, ['GET /', 'GET /', 'GET /'])
  await s.close()
})

test('row 17: one miss says nothing, two in a row raise one high flag, its return is said once, and the next outage is flagged again', async () => {
  const s = await server()
  const { url } = s
  await s.close()
  const id = sb.newRun()
  await pass(id, url, 0)
  assert.equal(flags(id).length, 0, 'one miss is not an outage')
  for (const m of [3, 6, 9]) await pass(id, url, m)
  assert.equal(flags(id).length, 1)
  assert.equal(flags(id)[0].level, 'fail')
  assert.match(flags(id)[0].msg, /npm run dev/)
  const ok = { url, ok: true }
  for (const m of [12, 15]) lib.tick({ root: sb.root, runId: id, now: T0 + m * 60000, fileAsk: () => null, dashboard: ok })
  assert.equal(flags(id, /answers again/).length, 1)
  for (const m of [18, 21, 24]) await pass(id, url, m)
  assert.equal(flags(id).length, 2)
})

test('row 17: a server that answers with an error, or never, is not up', async () => {
  for (const code of [500, 503, 0]) {
    const s = await server(code)
    assert.equal(await lib.askDashboard(s.url, 200), false, `answer ${code}`)
    await s.close()
  }
  for (const code of [200, 307, 404]) {
    const s = await server(code)
    assert.equal(await lib.askDashboard(s.url, 2000), true, `answer ${code}`)
    await s.close()
  }
  assert.equal(await lib.askDashboard('not an address', 200), false)
})

test('row 17: gate and ask say it while it is down; an old record, or an up one, says nothing', () => {
  const id = sb.newRun()
  const put = (o) => { fs.mkdirSync(path.join(sb.root, 'runs', id, 'supervisor'), { recursive: true }); fs.writeFileSync(path.join(sb.root, 'runs', id, 'supervisor', 'dashboard.json'), JSON.stringify(o)) }
  const ago = (m) => new Date(Date.now() - m * 60000).toISOString()
  put({ url: 'http://127.0.0.1:1/', misses: 4, since: ago(12), at: ago(1) })
  const gate = sb.run('gate', '--run', id)
  assert.equal(gate.out, 'MANUAL\n')
  assert.match(gate.err, /has not answered since/)
  assert.match(sb.run('ask', '--run', id, '--agent', 'staff-a', '--question', 'May I deploy it?', '--tags', 'deploy').err, /has not answered since/)
  assert.equal(sb.run('log', '--run', id, '--msg', 'Working on it').err, '')
  put({ url: 'http://127.0.0.1:1/', misses: 4, since: ago(60), at: ago(40) })
  assert.equal(sb.run('gate', '--run', id).err, '')
  put({ url: 'http://127.0.0.1:1/', misses: 1, since: ago(1), at: ago(1) })
  assert.equal(sb.run('gate', '--run', id).err, '')
})

test('row 17: two live runs that see the same outage are not a repeat, so no proposal goes to Rafiul', async () => {
  const s = await server()
  const { url } = s
  await s.close()
  const ids = [sb.newRun(), sb.newRun()]
  const now = Date.now()
  for (const id of ids) for (const m of [6, 3, 0]) lib.tick({ root: sb.root, runId: id, now: now - m * 60000, fileAsk: () => null, dashboard: { url, ok: false } })
  assert.ok(flags(ids[0]).length && flags(ids[1]).length)
  assert.equal(lib.findRepeats({ root: sb.root, now }).some(r => r.kind === 'dashboard-down'), false)
})

test('row 17: only the real project folder is watched: not a sandbox, not a copy in the temp folder, not a project with no dashboard', () => {
  const at = (root, env = {}) => lib.dashboardUrl(root, env)
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'army-copy-'))
  try {
    fs.mkdirSync(path.join(copy, 'dashboard'))
    fs.writeFileSync(path.join(copy, 'dashboard', 'package.json'), '{}')
    assert.equal(at(copy), null)
  } finally { fs.rmSync(copy, { recursive: true, force: true }) }
  assert.equal(at(sb.root), null)
  assert.equal(at(os.homedir()), null)
  assert.equal(at(REPO, { ARMY_DASHBOARD_URL: 'off' }), null)
  assert.equal(at(REPO, { ARMY_DASHBOARD_URL: 'http://127.0.0.1:9/' }), 'http://127.0.0.1:9/')
  assert.equal(process.env.ARMY_DASHBOARD_URL, 'off', 'test/helpers.mjs keeps every sandbox away from it')
})

test('row 17: a test never starts or replaces the loop that watches a real project', () => {
  assert.equal(lib.mayStartLoops(os.homedir(), { ARMY_SUPERVISOR_OWNER: '123' }), false)
  assert.equal(lib.mayStartLoops(sb.root, { ARMY_SUPERVISOR_OWNER: '123' }), true)
  assert.equal(lib.mayStartLoops(os.homedir(), {}), true)
})

// The real loop process, with every connection it opens written down by a hook loaded before it.
test('row 17: the loop asks the address it is given, and in a sandbox it opens no connection at all', async () => {
  const hook = path.join(sb.root, 'net-hook.mjs')
  fs.writeFileSync(hook, `import net from 'node:net'; import fs from 'node:fs'
const was = net.Socket.prototype.connect
net.Socket.prototype.connect = function (...v) { const o = [v].flat(2).find(x => x && typeof x === 'object') || {}; fs.appendFileSync(process.env.NET_LOG, (o.port ?? v[0]) + '\\n'); return was.apply(this, v) }\n`)
  const s = await server()
  const watch = async (name, extra) => {
    const id = sb.newRun()
    const log = path.join(sb.root, `${name}.net`)
    fs.writeFileSync(log, '')
    assert.equal(sb.run('phase', 'running', '--run', id).code, 0)
    const p = spawn(process.execPath, ['--import', hook, path.join(sb.root, 'bin', 'supervisor-loop.mjs'), id], { env: { ...process.env, ARMY_SUPERVISOR_INTERVAL_MS: '200', NET_LOG: log, ...extra }, stdio: 'ignore' })
    const file = path.join(sb.root, 'runs', id, 'supervisor', 'log.ndjson')
    const ticks = () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '').split('"msg":"tick"').length - 1
    const until = Date.now() + 20000
    while (ticks() < 2 && Date.now() < until) await new Promise(r => setTimeout(r, 50))
    p.kill()
    assert.ok(ticks() >= 2, 'the loop did not run')
    return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean)
  }
  const asked = await watch('given', { ARMY_DASHBOARD_URL: s.url })
  assert.ok(asked.length >= 2 && asked.every(p => p === String(new URL(s.url).port)), `it asked ${asked}`)
  assert.deepEqual(await watch('off', {}), [])
  assert.deepEqual(await watch('unset', { ARMY_DASHBOARD_URL: '' }), [])
  await s.close()
})
