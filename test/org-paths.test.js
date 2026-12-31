// Step O2 of docs/PLAN-ORGANIZATIONS.md: one place in the program decides which folder is meant.
// Without orgs.json every run is in runs/, as before (the rest of the suite holds that). With it,
// a run is found in its own office's folder or in the old runs/, and a damaged list is an error.
//
// Run: node --test test/org-paths.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { sandbox } from './helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const boxes = []
after(() => { for (const sb of boxes) sb.cleanup() })

const OFFICES = { orgs: [{ id: 'x', name: 'Office X', apart: false }, { id: 'y', name: 'Office Y', apart: true }] }
// A sandbox with one run in office X, one in office Y and one in the old folder.
function offices() {
  const sb = sandbox(); boxes.push(sb)
  const put = (org) => {
    const id = sb.newRun({ objective: `the goal of ${org || 'the old folder'}` })
    if (!org) return id
    const own = `${id}-${org}`
    const dir = path.join(sb.root, 'orgs', org, 'runs', own)
    fs.mkdirSync(path.dirname(dir), { recursive: true })
    fs.renameSync(path.join(sb.root, 'runs', id), dir)
    const f = path.join(dir, 'army.json')
    fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), runId: own }))
    return own
  }
  const x = put('x'), y = put('y'), old = put(null)
  write(sb, JSON.stringify(OFFICES))
  const dirs = { [x]: path.join(sb.root, 'orgs', 'x', 'runs', x), [y]: path.join(sb.root, 'orgs', 'y', 'runs', y), [old]: path.join(sb.root, 'runs', old) }
  return { ...sb, x, y, old, dirs, bin: (f) => import(pathToFileURL(path.join(sb.root, 'bin', f)).href) }
}
const write = (sb, text) => fs.writeFileSync(path.join(sb.root, 'orgs.json'), text)
// Every file under a folder with its checksum.
function sums(dir) {
  const out = {}
  for (const e of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const f = path.join(e.parentPath, e.name)
    if (e.isFile()) out[path.relative(dir, f)] = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
  }
  return out
}
const must = (sb, ...v) => { const r = sb.run(...v); assert.equal(r.code, 0, `${v.join(' ')}\n${r.err}`); return r.out }

test('without orgs.json a run is in runs/, and nothing makes an orgs folder', async () => {
  const sb = sandbox(); boxes.push(sb)
  const { runPath, runDirs, offices: list } = await import(pathToFileURL(path.join(sb.root, 'bin', 'org-lib.mjs')).href)
  const id = sb.newRun()
  assert.equal(runPath(sb.root, id), path.join(sb.root, 'runs', id))
  assert.equal(runPath(sb.root, 'not-there'), path.join(sb.root, 'runs', 'not-there'))
  assert.deepEqual(runDirs(sb.root), [{ runId: id, dir: path.join(sb.root, 'runs', id) }])
  assert.deepEqual(list(sb.root), [])
  assert.equal(fs.existsSync(path.join(sb.root, 'orgs')), false)
  fs.rmSync(path.join(sb.root, 'runs'), { recursive: true })
  assert.equal(must(sb, 'run:list'), '[]\n')
})

test('with two offices each run is found in its own folder, and every command works there and nowhere else', () => {
  const s = offices()
  for (const id of [s.x, s.y, s.old]) {
    const others = Object.keys(s.dirs).filter(o => o !== id)
    const before = others.map(o => sums(s.dirs[o]))
    const start = sums(s.dirs[id])
    must(s, 'phase', 'running', '--run', id)
    must(s, 'status', '--run', id, '--agent', 'staff-a', '--state', 'working', '--task', 'The first piece')
    must(s, 'log', '--run', id, '--agent', 'staff-a', '--msg', 'Half way')
    must(s, 'ask', '--run', id, '--agent', 'staff-a', '--question', 'Which build comes first?')
    const m = must(s, 'msg', '--run', id, '--from', 'th-test', '--to', 'staff-a', '--question', 'Is it ready?').trim()
    must(s, 'reply', '--run', id, '--agent', 'staff-a', '--id', m, '--answer', 'Soon')
    must(s, 'checkpoint', '--run', id, '--agent', 'staff-a', '--next', 'The second piece')
    must(s, 'task', '--run', id, '--id', 't1', '--state', 'review', '--evidence', '3 pass')
    must(s, 'control', '--run', id, '--paused', 'true')
    assert.equal(must(s, 'gate', '--run', id).trim(), 'PAUSED')
    for (const c of ['state', 'obligations', 'cycle']) must(s, c, '--run', id)
    must(s, 'inbox', '--run', id, '--agent', 'staff-a')
    assert.match(must(s, 'resume', '--run', id, '--agent', 'staff-a'), /The second piece/)
    const now = sums(s.dirs[id])
    for (const f of ['army.json', 'approvals.json', 'messages.json', 'control.json', 'events.ndjson', 'heartbeat.json', 'checkpoints/staff-a.json']) {
      assert.ok(now[f] && now[f] !== start[f], `${f} of ${id} was not written in its own folder`)
    }
    assert.deepEqual(others.map(o => sums(s.dirs[o])), before, `a command on ${id} wrote in another run`)
  }
  assert.deepEqual(fs.readdirSync(path.join(s.root, 'runs')), [s.old], 'a second folder was made in runs/')
  for (const o of ['x', 'y']) assert.equal(fs.readdirSync(path.join(s.root, 'orgs', o, 'runs')).length, 1)
})

test('what reads every run reads each office and the old folder, once each', () => {
  const s = offices()
  const all = [s.x, s.y, s.old].sort()
  assert.deepEqual(JSON.parse(must(s, 'run:list')).map(r => r.runId).sort(), all)
  for (const [id, dir] of Object.entries(s.dirs)) {
    const at = '2026-01-01T00:00:00.000Z'
    fs.writeFileSync(path.join(dir, 'heartbeat.json'), JSON.stringify({ at }))
    const f = path.join(dir, 'army.json')
    fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), createdAt: at, updatedAt: at }))
    assert.ok(must(s, 'stale').includes(id), `${id} is missing from the list of old runs`)
  }
})

test('a new run is still made in runs/, and never takes the id of a run in an office', () => {
  const s = offices()
  const made = () => must(s, 'run:new', '--name', 'fresh', '--root', s.root).trim()
  const first = made()
  assert.ok(fs.existsSync(path.join(s.root, 'runs', first, 'army.json')))
  fs.renameSync(path.join(s.root, 'runs', first), path.join(s.root, 'orgs', 'y', 'runs', first))
  assert.equal(made(), `${first}-2`)
  assert.ok(fs.existsSync(path.join(s.root, 'runs', `${first}-2`, 'army.json')))
  assert.equal(made(), `${first}-3`)
})

test('a damaged file of a run in an office: the refusal is on that run\'s own feed', () => {
  const s = offices()
  fs.writeFileSync(path.join(s.dirs[s.x], 'messages.json'), '{broken')
  const r = s.run('msg', '--run', s.x, '--from', 'th-test', '--to', 'staff-a', '--question', 'Is it ready?')
  assert.equal(r.code, 1)
  assert.match(r.err, /messages\.json is unreadable/)
  assert.match(fs.readFileSync(path.join(s.dirs[s.x], 'events.ndjson'), 'utf8'), /REFUSED: messages\.json is unreadable/)
})

const DAMAGED = {
  'not JSON': '{"orgs": [', empty: '', 'a list': '[]', 'no offices in it': '{}', null: 'null', 'orgs is a word': '{"orgs":"x"}',
  'an id with a way out': '{"orgs":[{"id":"../../elsewhere"}]}', 'an empty id': '{"orgs":[{"id":""}]}', 'a dot': '{"orgs":[{"id":"."}]}',
  'an absolute path': '{"orgs":[{"id":"/tmp"}]}', 'no id': '{"orgs":[{"name":"X"}]}', 'nothing where an office belongs': '{"orgs":[null]}',
  'capital letters': '{"orgs":[{"id":"X"}]}', 'one office twice': '{"orgs":[{"id":"x"},{"id":"x"}]}',
}
test('a damaged orgs.json stops every program with an error that names the file, and nothing falls back to runs/', async () => {
  const s = offices()
  const { listRuns } = await s.bin('supervisor-lib.mjs')
  const file = path.join(s.root, 'orgs.json')
  const check = (what) => {
    const before = sums(s.root)
    assert.throws(() => listRuns(s.root), (e) => e.message.includes(file), `${what}: the supervisor sees no runs and says nothing`)
    const bin = (f, ...v) => { const r = spawnSync(process.execPath, [path.join(s.root, 'bin', f), ...v], { cwd: s.root, encoding: 'utf8' }); return { code: r.status, out: r.stdout, err: r.stderr } }
    for (const [name, r] of [
      ...[['state', '--run', s.old], ['log', '--run', s.old, '--msg', 'hello'], ['status', '--run', s.x, '--agent', 'staff-a', '--state', 'working', '--task', 'It'],
        ['run:list'], ['stale'], ['gate', '--run', s.old], ['run:new', '--name', 'fresh', '--root', s.root]].map(v => [v.join(' '), s.run(...v)]),
      ['supervise', bin('supervise.mjs', s.old)], ['supervisor status', bin('supervisor.mjs', 'status', '--run', s.old)],
      ['supervisor tick', bin('supervisor.mjs', 'tick', '--run', s.old)], ['supervisor repeats', bin('supervisor.mjs', 'repeats')],
    ]) {
      assert.notEqual(r.code, 0, `${what}: ${name} is taken`)
      assert.ok(r.err.includes(file), `${what}: ${name} does not name the file: ${r.err}`)
      assert.equal(r.out, '', `${what}: ${name} printed something`)
      assert.doesNotMatch(r.err, /\n\s+at /, `${what}: ${name} is a crash`)
    }
    assert.deepEqual(sums(s.root), before, `${what}: something was written`)
  }
  for (const [what, text] of Object.entries(DAMAGED)) { write(s, text); check(what) }
  fs.rmSync(file); fs.symlinkSync(path.join(s.root, 'nowhere.json'), file); check('a link to nothing')
  fs.rmSync(file); fs.mkdirSync(file); check('a folder')
  fs.rmdirSync(file); write(s, JSON.stringify(OFFICES))
  must(s, 'state', '--run', s.x)
})

test('a run in two folders is refused and names both; the other runs go on', () => {
  const s = offices()
  fs.cpSync(s.dirs[s.x], path.join(s.root, 'runs', s.x), { recursive: true })
  const r = s.run('state', '--run', s.x)
  assert.equal(r.code, 1)
  for (const d of [s.dirs[s.x], path.join(s.root, 'runs', s.x)]) assert.ok(r.err.includes(d), r.err)
  must(s, 'state', '--run', s.y)
  must(s, 'run:list'); must(s, 'stale')
})

// ------------------------------------------------------------- the supervisor

test('the supervisor may write in its own folder of that run, append to its feed, write proposals, and nothing else', async () => {
  const s = offices()
  const { guardWrite } = await s.bin('supervisor-lib.mjs')
  const real = (p) => path.join(fs.realpathSync(s.root), p)
  for (const id of [s.x, s.y, s.old]) {
    const mine = path.relative(s.root, s.dirs[id])
    const ok = (p, o) => assert.equal(guardWrite(s.root, id, path.join(s.root, p), o), real(p))
    ok(`${mine}/supervisor/log.ndjson`); ok(`${mine}/supervisor/log.ndjson`, { append: true })
    ok(`${mine}/events.ndjson`, { append: true })
    ok('docs/proposals/2026-12-31-1.md')
    const no = [
      ...['army.json', 'approvals.json', 'control.json', 'messages.json', 'heartbeat.json', 'supervisor', '.', 'checkpoints/staff-a.json'].map(f => `${mine}/${f}`),
      ...Object.keys(s.dirs).filter(o => o !== id).flatMap(o => ['supervisor/log.ndjson', 'events.ndjson'].map(f => `${path.relative(s.root, s.dirs[o])}/${f}`)),
      ...(id === s.old ? [] : [`runs/${id}/supervisor/log.ndjson`, `runs/${id}/events.ndjson`]),   // where it would be without its office
      `orgs/${id === s.x ? 'y' : 'x'}/runs/${id}/supervisor/log.ndjson`,
      'orgs.json', 'orgs/x/company.json', 'orgs/x/supervisor/log.ndjson', 'orgs/x/runs/supervisor/log.ndjson', 'orgs/x/proposals/1.md',
      'runs/supervisor/log.ndjson', 'docs/PROTOCOL.md', 'docs/proposals', 'capabilities.json', 'bin/army.mjs', `${mine}/supervisor/../army.json`,
    ]
    for (const p of no) for (const append of [false, true]) {
      assert.throws(() => guardWrite(s.root, id, `${s.root}/${p}`, { append }), { code: 'SUPERVISOR_WRITE_REFUSED' }, `${id} may write ${p}${append ? ' (append)' : ''}`)
    }
    assert.throws(() => guardWrite(s.root, id, path.join(s.root, mine, 'events.ndjson')), { code: 'SUPERVISOR_WRITE_REFUSED' }, 'the feed may be rewritten')
  }
})

test('an office folder that is a link to somewhere else gives the supervisor no way to write there', async () => {
  const s = offices()
  const { guardWrite } = await s.bin('supervisor-lib.mjs')
  fs.renameSync(path.join(s.root, 'orgs', 'x'), path.join(s.root, 'elsewhere'))
  fs.symlinkSync(path.join(s.root, 'elsewhere'), path.join(s.root, 'orgs', 'x'))
  assert.throws(() => guardWrite(s.root, s.x, path.join(s.dirs[s.x], 'supervisor', 'log.ndjson')), { code: 'SUPERVISOR_WRITE_REFUSED' })
})

test('the supervisor looks at a run in its office, and its loop keeps its files there', async () => {
  const s = offices()
  const sup = (id, f) => path.join(s.dirs[id], 'supervisor', f)
  const { tick, listRuns } = await s.bin('supervisor-lib.mjs')
  assert.deepEqual(listRuns(s.root), [s.x, s.y, s.old].sort())
  const others = [s.y, s.old].map(o => sums(s.dirs[o]))
  assert.equal(tick({ root: s.root, runId: s.x, fileAsk: () => null }).error, undefined)
  assert.ok(fs.existsSync(sup(s.x, 'log.ndjson')))
  assert.deepEqual([s.y, s.old].map(o => sums(s.dirs[o])), others)
  assert.equal(spawnSync(process.execPath, [path.join(s.root, 'bin', 'supervise.mjs'), s.x, '--json'], { encoding: 'utf8' }).stdout.includes(`"runId": "${s.x}"`), true)

  delete process.env.ARMY_SUPERVISOR
  try {
    must(s, 'phase', 'running', '--run', s.y)
    const end = Date.now() + 15000
    while (!(fs.existsSync(sup(s.y, 'log.ndjson')) && /"msg":"tick"/.test(fs.readFileSync(sup(s.y, 'log.ndjson'), 'utf8'))) && Date.now() < end) await new Promise(r => setTimeout(r, 50))
    const st = spawnSync(process.execPath, [path.join(s.root, 'bin', 'supervisor.mjs'), 'status', '--run', s.y], { encoding: 'utf8' }).stdout
    assert.match(st, new RegExp(`loop pid ${fs.readFileSync(sup(s.y, 'loop.pid'), 'utf8')} alive\\n.*tick`, 's'))
    assert.ok(fs.existsSync(sup(s.y, 'home.json')))
    assert.equal(fs.existsSync(path.join(s.root, 'runs', s.y)), false)

    // A command replaces a loop on older code in every folder, past a run that is in two of them.
    fs.cpSync(s.dirs[s.x], path.join(s.root, 'runs', s.x), { recursive: true })
    const pid = () => fs.readFileSync(sup(s.y, 'loop.pid'), 'utf8')
    const was = pid(), old = new Date(Date.now() - 3600000)
    fs.utimesSync(sup(s.y, 'loop.pid'), old, old)
    must(s, 'log', '--run', s.old, '--msg', 'hello')
    const until = Date.now() + 15000
    while ((pid() === was || !pid()) && Date.now() < until) await new Promise(r => setTimeout(r, 50))
    assert.notEqual(pid(), was, 'the loop of a run in an office was left on older code')
  } finally { process.env.ARMY_SUPERVISOR = 'off' }
})

test('no other file of the program names the folder', () => {
  const bin = path.join(import.meta.dirname, '..', 'bin')
  const names = fs.readdirSync(bin).filter(f => f.endsWith('.mjs') && fs.readFileSync(path.join(bin, f), 'utf8').split('\n')
    .some(l => !/^\s*\/\//.test(l) && /['"`/]runs['"`/]/.test(l)))
  assert.deepEqual(names, ['org-lib.mjs'])
})
