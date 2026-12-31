// Run: node --test dashboard/test/lock.test.ts   (Node 23.6+ strips the types)
//
// s-lock. A message Rafiul sent could vanish when the dashboard and the CLI saved the
// same run at the same moment: the CLI holds <run>/.lock while it writes, the dashboard
// routes held nothing. Every route that writes a run's files now takes the same lock.
//
// These call the route code directly against a sandbox copy of the CLI and its own
// runs/ folder. No server is started and the real runs/ is never touched. Three tests
// wait out the real 10 and 12 second limits; they run side by side, about 13 s in all.
import test, { after, describe } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { registerHooks } from 'node:module'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
// @ts-expect-error plain JS helper
import { sandbox } from '../../test/helpers.mjs'

const DASH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

process.env.ARMY_SUPERVISOR = 'off'   // the sandbox CLI must not leave a watcher behind
const box = sandbox()
process.env.ARMY_RUNS = path.join(box.root, 'runs')   // read once, when lib/state.ts loads
after(() => box.cleanup())

// What Next resolves for the routes and plain node does not: "@/", "next/server", and
// relative imports with no extension.
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === 'next/server') return next('next/server.js', ctx)
    const base = spec.startsWith('@/') ? path.join(DASH, spec.slice(2))
      : /^\.\.?\//.test(spec) && ctx.parentURL?.startsWith('file:') ? fileURLToPath(new URL(spec, ctx.parentURL)) : null
    if (base && !fs.existsSync(base)) {
      for (const ext of ['.ts', '.tsx']) if (fs.existsSync(base + ext)) return next(pathToFileURL(base + ext).href, ctx)
    }
    return next(spec, ctx)
  },
})

type Post = (r: Request) => Promise<Response>
const route = async (name: string): Promise<Post> => (await import(pathToFileURL(path.join(DASH, 'app/api', name, 'route.ts')).href)).POST
const POST: Record<string, Post> = { msg: await route('msg'), control: await route('control'), answer: await route('answer'), staffing: await route('staffing') }

async function send(name: string, body: unknown, headers: Record<string, string> = {}) {
  const r = await POST[name](new Request(`http://localhost:7777/api/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', host: 'localhost:7777', origin: 'http://localhost:7777', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }))
  return { status: r.status, saved: r.headers.get('x-army-saved'), json: await r.json() as Record<string, unknown> }
}

const dirOf = (runId: string) => path.join(box.root, 'runs', runId)
const lockOf = (runId: string) => path.join(dirOf(runId), '.lock')
const items = (runId: string, file: string) => box.readRun(runId, file).items as Record<string, unknown>[]
const put = (runId: string, file: string, data: unknown) => fs.writeFileSync(path.join(dirOf(runId), file), JSON.stringify(data, null, 2))
const ask = (id: string) => ({
  id, at: new Date().toISOString(), agent: 'staff-a', question: `Question ${id}?`, detail: '',
  options: ['Keep it', 'Change it'], risky: false, tags: [], state: 'open', answer: null,
})
const seedAsks = (runId: string, ids: string[]) => put(runId, 'approvals.json', { items: ids.map(ask) })

/** One request per write route, each valid on a run seeded with the open ask "ask-1". */
const WRITES = (runId: string): [string, Record<string, unknown>][] => [
  ['msg', { runId, to: 'staff-a', kind: 'question', question: 'Are you there?' }],
  ['control', { runId, paused: true }],
  ['answer', { runId, id: 'ask-1', answer: 'Keep it' }],
]

/** The smallest roster line /api/staffing reads. */
const ROW = { key: 'commander', designation: 'chief-of-staff', tier: 'commander', count: 1, model: 'opus', reportsTo: null, skills: [], department: null }

/** Every file in the run folder with its bytes, so "nothing was saved" means nothing. */
const bytes = (runId: string) => Object.fromEntries(fs.readdirSync(dirOf(runId)).sort()
  .filter((f) => f !== '.lock').map((f) => [f, fs.readFileSync(path.join(dirOf(runId), f), 'utf8')]))

const cli = (...argv: string[]) => new Promise<{ code: number; err: string }>((resolve) => {
  execFile(process.execPath, [path.join(box.root, 'bin', 'army.mjs'), ...argv], {
    cwd: box.root, env: { ...process.env, ARMY_SKIP_SKILL_CHECK: '1' },
  }, (e, _out, err) => resolve({ code: e ? 1 : 0, err: String(err) }))
})

test('each write route saves on a free run and leaves no lock behind', async () => {
  const runId = box.newRun()
  seedAsks(runId, ['ask-1'])
  for (const [name, body] of WRITES(runId)) {
    const r = await send(name, body)
    assert.equal(r.status, 200, `${name}: ${JSON.stringify(r.json)}`)
    assert.equal(fs.existsSync(lockOf(runId)), false, `${name} left the lock behind`)
  }
  assert.equal(items(runId, 'messages.json').at(-1)?.question, 'Are you there?')
  assert.equal(box.readRun(runId, 'control.json').paused, true)
  assert.equal(items(runId, 'approvals.json')[0].answer, 'Keep it')
})

test('what another process saved while a route waited is still there afterwards', async () => {
  const runId = box.newRun()
  seedAsks(runId, ['ask-1'])
  put(runId, 'messages.json', { items: [] })
  fs.mkdirSync(lockOf(runId))
  const waiting = Promise.all(WRITES(runId).map(([name, body]) => send(name, body)))
  await sleep(300)
  put(runId, 'messages.json', { items: [{ id: 'theirs' }] })
  put(runId, 'control.json', { ...box.readRun(runId, 'control.json'), stopRequested: true })
  seedAsks(runId, ['ask-1', 'ask-2'])
  fs.rmdirSync(lockOf(runId))

  assert.deepEqual((await waiting).map((r) => r.status), [200, 200, 200])
  const messages = items(runId, 'messages.json')
  assert.equal(messages.length, 2)
  assert.equal(messages[0].id, 'theirs')
  const control = box.readRun(runId, 'control.json')
  assert.deepEqual([control.paused, control.stopRequested], [true, true])
  assert.deepEqual(items(runId, 'approvals.json').map((a) => [a.id, a.state]), [['ask-1', 'answered'], ['ask-2', 'open']])
})

test('an ask answered elsewhere while the route waited is not answered again', async () => {
  const runId = box.newRun()
  seedAsks(runId, ['ask-1'])
  fs.mkdirSync(lockOf(runId))
  const waiting = send('answer', { runId, id: 'ask-1', answer: 'Keep it' })
  await sleep(200)
  put(runId, 'approvals.json', { items: [{ ...ask('ask-1'), state: 'answered', answer: 'Change it' }] })
  fs.rmdirSync(lockOf(runId))
  const r = await waiting
  assert.deepEqual([r.status, r.saved], [409, 'no'])
  assert.equal(items(runId, 'approvals.json')[0].answer, 'Change it')
})

test('a refusal inside the lock releases it', async () => {
  const runId = box.newRun()
  fs.writeFileSync(path.join(dirOf(runId), 'messages.json'), '{ broken')
  fs.writeFileSync(path.join(dirOf(runId), 'control.json'), '{ broken')
  fs.writeFileSync(path.join(dirOf(runId), 'approvals.json'), '{ broken')
  for (const [name, body] of WRITES(runId)) {
    const r = await send(name, body)
    assert.deepEqual([r.status, r.saved], [500, 'no'], name)
    assert.equal(fs.existsSync(lockOf(runId)), false, `${name} left the lock behind`)
  }
})

test('60 CLI writes beside 1,000 dashboard writes to one run: none is lost', async () => {
  const CLI_WRITES = 60
  const DASH_WRITES = 1000
  const runId = box.newRun()
  const askIds = Array.from({ length: DASH_WRITES / 5 }, (_, i) => `seed-${i}`)
  seedAsks(runId, askIds)

  let cliDone = 0
  let nextCli = 0
  const cliWorker = async () => {
    for (let i = nextCli++; i < CLI_WRITES; i = nextCli++) {
      const r = i % 3 === 0
        ? await cli('ask', '--run', runId, '--agent', 'staff-a', '--question', `Which colour is number ${i}?`, '--detail', 'Either works.', '--options', 'Blue|Green')
        : await cli('msg', '--run', runId, '--from', 'staff-a', '--to', 'th-test', '--task', 't1', '--question', `cli ${i}`)
      assert.equal(r.code, 0, r.err)
      cliDone++
    }
  }

  let nextDash = 0
  const dashWorker = async () => {
    for (let i = nextDash++; i < DASH_WRITES; i = nextDash++) {
      // Keep pace with the CLI, so both are writing from start to finish.
      while (i / DASH_WRITES > (cliDone + 4) / CLI_WRITES) await sleep(2)
      const r = i % 5 === 0
        ? await send('answer', { runId, id: askIds[i / 5], answer: 'Keep it' })
        : await send('msg', { runId, to: 'staff-a', kind: 'question', question: `dash ${i}` })
      assert.equal(r.status, 200, JSON.stringify(r.json))
      await sleep(Math.random() * 8)
    }
  }
  await Promise.all([...Array.from({ length: 4 }, cliWorker), ...Array.from({ length: 8 }, dashWorker)])

  const lost: string[] = []
  const asked = new Set(items(runId, 'messages.json').map((m) => m.question))
  const approvals = items(runId, 'approvals.json')
  const byId = new Map(approvals.map((a) => [a.id, a]))
  const questions = new Set(approvals.map((a) => a.question))
  for (let i = 0; i < DASH_WRITES; i++) {
    if (i % 5 === 0 ? byId.get(askIds[i / 5])?.state !== 'answered' : !asked.has(`dash ${i}`)) lost.push(`dash ${i}`)
  }
  for (let i = 0; i < CLI_WRITES; i++) {
    if (i % 3 === 0 ? !questions.has(`Which colour is number ${i}?`) : !asked.has(`cli ${i}`)) lost.push(`cli ${i}`)
  }
  assert.deepEqual(lost, [], `${lost.length} of ${CLI_WRITES + DASH_WRITES} writes lost`)
  assert.equal(items(runId, 'messages.json').length, 800 + 40)
  assert.equal(fs.existsSync(lockOf(runId)), false)
})

describe('a lock that is not released', { concurrency: true }, () => {
  // Made before any of them starts its clock: newRun() runs the CLI and stops this whole
  // process while it does, so one test making its run counted as another one's wait.
  const [old, left, held] = [box.newRun(), box.newRun(), box.newRun()]

  test('one older than 10 seconds is taken over at once', async () => {
    const runId = old
    seedAsks(runId, ['ask-1'])
    // Each route once on a free lock first, so nothing it loads on its first call is counted.
    for (const [name, body] of WRITES(runId)) assert.equal((await send(name, body)).status, 200, name)
    seedAsks(runId, ['ask-1'])
    for (const [name, body] of WRITES(runId)) {
      fs.mkdirSync(lockOf(runId))
      const before = new Date(Date.now() - 10_500)
      fs.utimesSync(lockOf(runId), before, before)
      const started = Date.now()
      assert.equal((await send(name, body)).status, 200, name)
      // One that is not taken over is waited on for 12 seconds and then refused.
      const took = Date.now() - started
      assert.ok(took < 8000, `${name} waited ${took} ms on a dead lock`)
      assert.equal(fs.existsSync(lockOf(runId)), false)
    }
  })

  test('one left this moment by a process that died is waited out, then taken over', async () => {
    const runId = left
    fs.mkdirSync(lockOf(runId))
    const started = Date.now()
    const r = await send('msg', { runId, to: 'staff-a', question: 'Still here?' })
    const waited = Date.now() - started
    assert.equal(r.status, 200, JSON.stringify(r.json))
    assert.ok(waited > 9500, `waited ${waited} ms`)   // no upper limit: the 200 says it was before the 12 second refusal
    assert.equal(items(runId, 'messages.json').at(-1)?.question, 'Still here?')
  })

  test('one still held gives a plain error after 12 seconds, saves nothing, and never blocks the server', async () => {
    const runId = held
    seedAsks(runId, ['ask-1'])
    fs.mkdirSync(lockOf(runId))
    const alive = new Date(Date.now() + 3_600_000)   // a holder that never goes stale
    fs.utimesSync(lockOf(runId), alive, alive)
    const before = bytes(runId)

    let ticks = 0
    const timer = setInterval(() => { ticks++ }, 20)
    const started = Date.now()
    const results = await Promise.all(WRITES(runId).map(async ([name, body]) => ({ name, ...await send(name, body), waited: Date.now() - started })))
    clearInterval(timer)

    for (const r of results) {
      assert.equal(r.status, 503, `${r.name}: ${JSON.stringify(r.json)}`)
      assert.match(String(r.json.error), /nothing was saved/i, r.name)
      assert.equal(r.saved, 'no', r.name)
      assert.ok(r.waited > 11_900 && r.waited < 14_000, `${r.name} gave up after ${r.waited} ms`)
    }
    assert.ok(ticks > 200, `a 20 ms timer fired only ${ticks} times in 12 s: the wait blocked the server`)
    assert.deepEqual(bytes(runId), before)
    assert.equal(fs.existsSync(lockOf(runId)), true, 'the holder\'s lock was removed')
  })
})

// s-stale, 30 December 2026: the rule in bin/run-lock.mjs, seen from the routes.
test('a lock held by a process that still runs is not taken, however old it is', async () => {
  const runId = box.newRun()
  fs.mkdirSync(lockOf(runId), 0o700)
  const token = path.join(lockOf(runId), `${process.pid}-${Math.round(performance.timeOrigin)}-aa`)
  fs.writeFileSync(token, '')
  const old = new Date(Date.now() - 800_000)   // the laptop slept for 13 minutes
  fs.utimesSync(lockOf(runId), old, old)
  const waiting = send('msg', { runId, to: 'staff-a', question: 'After the sleep?' })
  await sleep(500)
  assert.equal(fs.existsSync(token), true, 'a living holder lost its lock')
  fs.unlinkSync(token)
  fs.rmdirSync(lockOf(runId))
  assert.equal((await waiting).status, 200)
})

test('a save whose lock was taken meanwhile is not reported as saved, and the new lock stays', async () => {
  const { withRunLock } = await import(pathToFileURL(path.join(DASH, 'lib', 'lock.ts')).href)
  const runId = box.newRun()
  const theirs = path.join(lockOf(runId), '1-1-theirs')
  const r = await withRunLock(dirOf(runId), () => {
    fs.rmSync(lockOf(runId), { recursive: true })
    fs.mkdirSync(lockOf(runId), 0o700)
    fs.writeFileSync(theirs, '')
    return Response.json({ ok: true })
  })
  assert.equal(r.status, 503)
  assert.match((await r.json()).error, /may not have been saved/)
  assert.equal(r.headers.get('x-army-saved'), 'maybe')
  assert.equal(fs.existsSync(theirs), true, 'it removed the new lock')
})

// s-dash-write, 31 December 2026. The error alone was not enough: the old data still landed.
// The lock is taken at the last moment there is, when the new file is written beside the old
// one and only the rename is left.
test('a write that loses its lock just before it lands leaves the newer data alone', async (t) => {
  const NEWER: Record<string, [string, object]> = {
    msg: ['messages.json', { items: [{ id: 'theirs' }] }],
    control: ['control.json', { autopilot: false, paused: false, stopRequested: true }],
    answer: ['approvals.json', { items: [{ ...ask('ask-1'), state: 'answered', answer: 'Change it' }] }],
  }
  const real = fs.writeFileSync
  t.after(() => { fs.writeFileSync = real })
  for (const [name, body] of WRITES(box.newRun())) {
    const runId = String(body.runId)
    seedAsks(runId, ['ask-1'])
    const [file, newer] = NEWER[name]
    const theirs = path.join(lockOf(runId), '1-1-theirs')
    let saved: Record<string, string> | null = null
    fs.writeFileSync = ((f: string, ...rest: [string]) => {
      real(f, ...rest)
      if (saved || !String(f).startsWith(path.join(dirOf(runId), `${file}.`))) return
      fs.rmSync(lockOf(runId), { recursive: true })
      fs.mkdirSync(lockOf(runId), 0o700)
      real(theirs, '')
      real(path.join(dirOf(runId), file), JSON.stringify(newer))
      saved = Object.fromEntries(Object.entries(bytes(runId)).filter(([n]) => !n.endsWith('.tmp')))
    }) as typeof fs.writeFileSync
    const r = await send(name, body)
    fs.writeFileSync = real

    assert.ok(saved, `${name}: the lock was never taken, so this proves nothing`)
    assert.deepEqual(bytes(runId), saved, `${name}: it saved over the newer data, or left a file behind`)
    assert.equal(r.status, 503, name)
    assert.match(String(r.json.error), /may not have been saved/, name)
    assert.equal(r.saved, 'maybe', name)
    assert.equal(fs.existsSync(theirs), true, `${name}: it removed the new lock`)
    // The turn it lost does not follow it: the next write is an ordinary one, and lands.
    fs.rmSync(lockOf(runId), { recursive: true })
    seedAsks(runId, ['ask-1'])
    assert.equal((await send(name, body)).status, 200, name)
    assert.notEqual(fs.readFileSync(path.join(dirOf(runId), file), 'utf8'), JSON.stringify(newer), name)
  }
})

test('a write outside any lock still lands', async () => {
  const { writeJson } = await import(pathToFileURL(path.join(DASH, 'lib', 'state.ts')).href)
  const runId = box.newRun()
  writeJson(path.join(dirOf(runId), 'plain.json'), { ok: true })
  assert.deepEqual(box.readRun(runId, 'plain.json'), { ok: true })
})

// s-dash-503, 31 December 2026. The page tells "nothing was saved" from "it may have been"
// by the x-army-saved header, so each refusal has to carry it, and only when it is true.
test('every refusal made before a write is marked as not saved, and saves nothing', async () => {
  const runId = box.newRun()
  seedAsks(runId, ['ask-1'])
  const before = bytes(runId)
  const cases: [string, unknown, number, Record<string, string>?][] = [
    ...['msg', 'control', 'answer', 'staffing'].flatMap((name): [string, unknown, number, Record<string, string>?][] => [
      [name, { runId }, 415, { 'content-type': 'text/plain' }],
      [name, { runId }, 403, { origin: 'http://evil.example' }],
      [name, '{ not json', 400],
      [name, 'x'.repeat(1024 * 1024 + 1), 413],
    ]),
    ['msg', { runId: '../x' }, 400], ['msg', { runId, to: 'nobody', question: 'Hello?' }, 400],
    ['control', { runId: '../x', paused: true }, 400], ['control', { runId, paused: 'yes' }, 400],
    ['answer', { runId: '../x' }, 400], ['answer', { runId, id: 'gone', answer: 'Keep it' }, 404], ['answer', { runId, id: 'ask-1', answer: 'Neither' }, 400],
    ['staffing', { runId }, 400], ['staffing', { runId: 'no-such-run', basis: { kind: 'pattern', pattern: 2 }, rows: [ROW] }, 404],
    ['staffing', { runId, basis: { kind: 'roster' }, rows: [{ ...ROW, designation: 'no-such-card' }] }, 422],
  ]
  for (const [name, body, status, headers] of cases) {
    const r = await send(name, body, headers)
    const what = `${name} ${JSON.stringify(body).slice(0, 80)}: ${JSON.stringify(r.json).slice(0, 200)}`
    assert.deepEqual([r.status, r.saved], [status, 'no'], what)
  }
  assert.deepEqual(bytes(runId), before)
})

test('a save that went through carries no mark, and one that broke while saving claims nothing', async (t) => {
  const runId = box.newRun()
  seedAsks(runId, ['ask-1'])
  for (const [name, body] of WRITES(runId)) assert.equal((await send(name, body)).saved, null, name)
  // The event line is written after the message, so this one is saved and then breaks.
  const real = fs.appendFileSync
  t.after(() => { fs.appendFileSync = real })
  fs.appendFileSync = (() => { throw new Error('disk full') }) as typeof fs.appendFileSync
  await assert.rejects(send('msg', { runId, to: 'staff-a', question: 'Saved, then broken?' }), /disk full/)
  assert.equal(items(runId, 'messages.json').at(-1)?.question, 'Saved, then broken?')
})

test('no write route has a refusal without the mark', () => {
  for (const name of Object.keys(POST)) {
    const text = fs.readFileSync(path.join(DASH, 'app/api', name, 'route.ts'), 'utf8')
    const post = text.slice(text.indexOf('export async function POST'))
    const refusals = post.match(/\{\s*error:/g)!.length + 1   // and the guard's own
    assert.equal(post.match(/return nothingSaved\(/g)?.length, refusals, name)
  }
})
