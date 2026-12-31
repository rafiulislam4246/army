// Run: node --test dashboard/test/thread-route.test.ts   (Node 23.6+ strips the types)
//
// c-thread-his (step S9 of docs/PLAN-CONVERSATION.md): Rafiul opens a conversation, writes,
// closes it and opens it again. These call the route code on a sandbox copy of the CLI with its
// own runs/, threads/ and company.json. The agents' side is always the real `army thread:*`, so
// a shape that only one side knows fails here. No server, and never the real threads/.
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
// @ts-expect-error plain JS helper
import { REPO, sandbox } from '../../test/helpers.mjs'

const DASH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
process.env.ARMY_SUPERVISOR = 'off'
const box = sandbox()
const RUNS = path.join(box.root, 'runs')
const THREADS = path.join(box.root, 'threads')
const COMPANY = path.join(box.root, 'company.json')
process.env.ARMY_RUNS = RUNS   // read once, when lib/state.ts loads
const made: string[] = []
after(() => {
  box.cleanup()
  for (const id of made) assert.ok(!fs.existsSync(path.join(REPO, 'threads', id)), `${id} was made in the real threads/`)
})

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
const load = (f: string) => import(pathToFileURL(path.join(DASH, f)).href)
const { GET, POST } = await load('app/api/thread/route.ts')
const { snapshot, fingerprint } = await load('lib/state.ts')
const { MSG_CAP } = await load('lib/msgcap.ts')

type Json = Record<string, any>
const person = (id: string, role: string, reportsTo: string | null): Json =>
  ({ id, name: `The ${id}`, role, title: id, reportsTo, designation: role === 'staff' ? 'software-developer' : 'architect', skills: ['unslop'] })
const run: string = box.newRun({ agents: [person('commander', 'commander', null), person('head-a', 'tech-head', 'commander'), person('staff-a', 'staff', 'head-a'), person('staff-b', 'staff', 'head-a')] })
const EMP: Record<string, string> = { commander: 'emp-901', 'head-a': 'emp-902', 'staff-a': 'emp-903', 'staff-b': 'emp-904' }
{
  const file = path.join(RUNS, run, 'army.json')
  const a = JSON.parse(fs.readFileSync(file, 'utf8'))
  for (const x of a.agents) x.employeeId = EMP[x.id]
  fs.writeFileSync(file, JSON.stringify(a, null, 2))
  const c = JSON.parse(fs.readFileSync(COMPANY, 'utf8'))
  // emp-910 and up are for the tests below: a person each, so that none meets another's conversation.
  const ids = [...Object.values(EMP), ...Array.from({ length: 40 }, (_, i) => `emp-${910 + i}`)]
  c.employees = ids.map((id) => ({ id, name: `Person ${id}`, department: 'engineering', designation: 'software-developer', floor: 7, createdAt: '2026-12-31T00:00:00.000Z' }))
  fs.writeFileSync(COMPANY, JSON.stringify(c, null, 2))
}
let nextPerson = 910
const somebody = () => `emp-${nextPerson++}`

async function send(b: unknown, headers: Record<string, string> = {}): Promise<{ status: number; saved: string | null; json: Json }> {
  const r: Response = await POST(new Request('http://localhost:7777/api/thread', {
    method: 'POST',
    headers: { 'content-type': 'application/json', host: 'localhost:7777', origin: 'http://localhost:7777', ...headers },
    body: typeof b === 'string' ? b : JSON.stringify(b),
  }))
  return { status: r.status, saved: r.headers.get('x-army-saved'), json: await r.json() }
}
async function ok(b: Json): Promise<Json> {
  const r = await send(b)
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.equal(r.saved, null)
  return r.json
}
async function get(id: string): Promise<{ status: number; json: Json }> {
  const r: Response = await GET(new Request(`http://localhost:7777/api/thread?thread=${encodeURIComponent(id)}`))
  return { status: r.status, json: await r.json() }
}
async function open(withWhom = somebody(), more: Json = {}): Promise<string> {
  const { thread } = await ok({ do: 'open', with: withWhom, ...more })
  made.push(thread.id)
  return thread.id
}
const cli = (...argv: string[]) => new Promise<{ code: number; out: string; err: string }>((done) => {
  execFile(process.execPath, [path.join(box.root, 'bin', 'army.mjs'), ...argv], { cwd: box.root, env: { ...process.env, ARMY_SKIP_SKILL_CHECK: '1' } },
    (e, out, err) => done({ code: e ? 1 : 0, out: String(out), err: String(err) }))
})
async function agentSays(id: string, text: string, who = 'staff-a'): Promise<Json> {
  const r = await cli('thread:say', '--run', run, '--agent', who, '--thread', id, '--text', text)
  assert.equal(r.code, 0, r.err)
  return JSON.parse(r.out)
}
const dirOf = (id: string) => path.join(THREADS, id)
const turnsFile = (id: string) => path.join(dirOf(id), 'turns.ndjson')
const recordFile = (id: string) => path.join(dirOf(id), 'thread.json')
const record = (id: string): Json => JSON.parse(fs.readFileSync(recordFile(id), 'utf8'))
const lines = (id: string): Json[] => fs.readFileSync(turnsFile(id), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))

/** Every file and folder of the sandbox with its bytes, dot names too. */
function everything(): Record<string, string> {
  const out: Record<string, string> = {}
  for (const e of fs.readdirSync(box.root, { recursive: true, withFileTypes: true }) as fs.Dirent[]) {
    const p = path.join(e.parentPath, e.name)
    out[path.relative(box.root, p)] = e.isDirectory() ? 'folder' : e.isSymbolicLink() ? `link ${fs.readlinkSync(p)}` : fs.readFileSync(p, 'utf8')
  }
  return out
}
/** A refusal: this status, marked as not saved, these words, and not one byte different. */
async function refused(b: unknown, status: number, words: RegExp, headers: Record<string, string> = {}) {
  const before = everything()
  const r = await send(b, headers)
  const what = `${JSON.stringify(b)?.slice(0, 200)} -> ${JSON.stringify(r.json).slice(0, 300)}`
  assert.equal(r.status, status, what)
  assert.equal(r.saved, 'no', what)
  assert.match(String(r.json.error), words, what)
  assert.deepEqual(everything(), before, `changed something: ${what}`)
}

// ---------------------------------------------------------------- before the first conversation

const today = { snap: Object.keys(snapshot()), print: fingerprint() }

test('without a threads folder nothing is made by reading, and the feed is what it was', async () => {
  assert.ok(!fs.existsSync(THREADS))
  assert.deepEqual(today.snap, ['runs', 'at'])
  assert.doesNotMatch(today.print, /threads/)
  assert.equal((await get('th-one')).status, 404)
  await refused({ do: 'say', thread: 'th-one', text: 'hello' }, 404, /no conversation th-one/)
  await refused({ do: 'open', with: 'emp-000' }, 400, /emp-000 is not the id of anybody/)
  assert.ok(!fs.existsSync(THREADS), 'reading or a refusal made the folder')
})

// ---------------------------------------------------------------- the row's own proof

test('5 turns each way, close, reopen, and the sixth follows the fifth', async () => {
  const id = await open(EMP['staff-a'], { title: 'The new building', runId: run })
  assert.match(id, /^[a-z0-9][a-z0-9-]{0,80}$/)
  const first = record(id)
  assert.deepEqual(first, { id, with: EMP['staff-a'], title: 'The new building', state: 'open', openedAt: first.openedAt, closedAt: null, runId: run, seen: {} })
  assert.ok(Math.abs(Date.now() - Date.parse(first.openedAt)) < 60_000)

  for (let i = 1; i <= 5; i++) {
    const { turn } = await ok({ do: 'say', thread: id, text: `mine ${i}\nতিন "quoted" \\`, clientId: `c${i}` })
    assert.equal(turn.seq, 2 * i - 1)
    assert.equal((await agentSays(id, `theirs ${i}`)).seq, 2 * i)
  }
  assert.deepEqual(lines(id)[0], { seq: 1, at: lines(id)[0].at, clientId: 'c1', kind: 'say', by: { person: 'rafiul' }, text: 'mine 1\nতিন "quoted" \\' })
  assert.deepEqual(Object.keys(lines(id)[0]), Object.keys(lines(id)[1]), 'both sides write the same shape')

  const closed = (await ok({ do: 'close', thread: id })).thread
  assert.equal(closed.state, 'closed')
  assert.ok(closed.closedAt)
  await refused({ do: 'say', thread: id, text: 'too late' }, 409, /closed/)
  const theirs = await cli('thread:say', '--run', run, '--agent', 'staff-a', '--thread', id, '--text', 'too late')
  assert.equal(theirs.code, 1)
  assert.match(theirs.err, /is closed/)

  const again = (await ok({ do: 'reopen', thread: id })).thread
  assert.deepEqual(again, first, 'reopened as it was')
  assert.equal((await ok({ do: 'say', thread: id, text: 'mine 6' })).turn.seq, 11)
  assert.equal((await agentSays(id, 'theirs 6')).seq, 12)

  // Read by each side: the same twelve turns.
  const mine = await get(id)
  const read = await cli('thread:read', '--run', run, '--agent', 'staff-a', '--thread', id)
  assert.equal(read.code, 0, read.err)
  assert.deepEqual(JSON.parse(read.out).turns, mine.json.turns)
  assert.deepEqual(mine.json.turns.map((t: Json) => [t.seq, t.by.person]), Array.from({ length: 12 }, (_, i) => [i + 1, i % 2 ? 'agent' : 'rafiul']))
  assert.equal(mine.json.torn, 0)
})

test('60 turns from the CLI beside 60 from the page lose none and repeat no seq', async () => {
  const id = await open()
  const page = Promise.all(Array.from({ length: 60 }, (_, i) => ok({ do: 'say', thread: id, text: `page ${i}`, clientId: `p${i}` })))
  const agents = (async () => { for (let i = 0; i < 60; i += 6) await Promise.all(Array.from({ length: 6 }, (_, k) => agentSays(id, `cli ${i + k}`, 'commander'))) })()
  // He goes on writing until they stop, or the page would be done before the first of them.
  let stopped = false, his = 60
  const more = (async () => { while (!stopped) { await ok({ do: 'say', thread: id, text: `page ${his++}` }); await new Promise((r) => setTimeout(r, 15)) } })()
  await Promise.all([page, agents.finally(() => { stopped = true }), more])
  const all = lines(id)
  assert.deepEqual(all.map((t) => t.seq), Array.from({ length: 60 + his }, (_, i) => i + 1))
  assert.deepEqual(all.map((t) => t.text).sort(), [...Array.from({ length: his }, (_, i) => `page ${i}`), ...Array.from({ length: 60 }, (_, i) => `cli ${i}`)].sort())
  const order = all.map((t) => (t.by.person === 'rafiul' ? 'p' : 'c')).join('')
  assert.match(order, /cp+c/, 'they did write at the same time')
  assert.deepEqual(fs.readdirSync(dirOf(id)).sort(), ['thread.json', 'turns.ndjson'], 'nothing left behind')
})

// ---------------------------------------------------------------- who speaks

test('a turn is his only because the route says so: every other name, field and origin is refused', async () => {
  const id = await open()
  await ok({ do: 'say', thread: id, text: 'mine' })
  const say = { do: 'say', thread: id, text: 'x' }
  for (const more of [{ by: { person: 'agent' } }, { by: { person: 'rafiul' } }, { person: 'x' }, { seq: 9 }, { at: 'x' }, { kind: 'note' }, { did: [] }, { seen: {} }, { runId: run }, { with: 'emp-901' }]) {
    await refused({ ...say, ...more }, 400, new RegExp(`unknown field ${Object.keys(more)[0]}`))
  }
  await refused(`{"do":"say","thread":"${id}","text":"x","__proto__":{"by":1}}`, 400, /unknown field __proto__/)
  await refused({ do: 'close', thread: id, text: 'bye' }, 400, /unknown field text/)
  await refused({ do: 'reopen', thread: id, state: 'open' }, 400, /unknown field state/)
  await refused({ do: 'open', with: EMP.commander, id: 'th-mine' }, 400, /unknown field id/)
  for (const act of [undefined, null, 1, 'Say', 'delete', 'constructor', '__proto__', ['say']]) await refused({ ...say, do: act }, 400, /do must be one of open, say, close, reopen/)
  for (const b of [null, [], 'x', 3]) await refused(JSON.stringify(b), 400, /must be a JSON object/)
  await refused('{nope', 400, /not valid JSON/)
  await refused(JSON.stringify({ ...say, text: 'x'.repeat(1024 * 1024) }), 413, /too large/)

  await refused(say, 403, /not a same-origin request/, { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' })
  await refused(say, 403, /not a same-origin request/, { origin: 'http://localhost:3000' })
  await refused(say, 403, /Host is not localhost/, { host: 'rebind.evil.example' })
  await refused(say, 415, /application\/json/, { 'content-type': 'text/plain' })
  for (const b of [{ do: 'open', with: somebody() }, { do: 'close', thread: id }, { do: 'reopen', thread: id }]) await refused(b, 403, /not a same-origin/, { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' })
  assert.equal(lines(id).length, 1)
})

test('an empty text is refused, also one of signs nobody can see; one visible sign is enough', async () => {
  const id = await open()
  for (const text of [undefined, null, 5, ['x'], '', ' ', '\n\t ', '\u200b\u200d\ufeff', '\u00a0\u3000', '\u2060\u00ad', '\u3164\u115f', '\ufe0f', '\u2800', '\u202e \u0000']) {
    await refused({ do: 'say', thread: id, text }, 400, /no words in it/)
  }
  for (const text of ['.', '0', 'আ', '👍', '  kept as typed \n']) assert.equal((await ok({ do: 'say', thread: id, text })).turn.text, text)
  assert.equal(lines(id).at(-1)!.text, '  kept as typed \n')
})

test('the longest text is kept whole, and one sign more is refused with its length', async () => {
  const id = await open()
  const most = 'ক'.repeat(MSG_CAP)
  await ok({ do: 'say', thread: id, text: most })
  assert.equal((await get(id)).json.turns[0].text, most)
  await refused({ do: 'say', thread: id, text: `${most}!` }, 400, new RegExp(`${MSG_CAP + 1} characters, and the most is ${MSG_CAP}\\. Nothing was cut`))
})

test('an id that is not a plain id is refused everywhere, and never leaves the folder', async () => {
  const id = await open()
  fs.cpSync(dirOf(id), path.join(box.root, 'outside'), { recursive: true })
  for (const bad of ['', '.', '..', '../outside', `${id}/`, `${id}/../${id}`, `/${id}`, id.toUpperCase(), '.desk', '-x', `${id}\n`, `${id}\u0000`, 'a'.repeat(82), null, 7, [id], undefined]) {
    for (const act of ['say', 'close', 'reopen']) await refused({ do: act, thread: bad, ...(act === 'say' ? { text: 'x' } : {}) }, 400, /thread must be the id/)
    if (typeof bad === 'string') assert.equal((await get(bad)).status, 400, JSON.stringify(bad))
  }
  assert.equal(((await GET(new Request('http://localhost:7777/api/thread'))) as Response).status, 400)
  await refused({ do: 'close', thread: 'th-nobody' }, 404, /no conversation th-nobody/)
  // The pattern is the store's own.
  const pattern = (file: string) => /const THREAD_ID = (.+)/.exec(fs.readFileSync(file, 'utf8'))![1]
  assert.equal(pattern(path.join(DASH, 'lib/thread.ts')), pattern(path.join(REPO, 'bin/thread-lib.mjs')))
  fs.rmSync(path.join(box.root, 'outside'), { recursive: true })
})

// ---------------------------------------------------------------- opening

test('opening is for somebody in the company, on a project that exists or none', async () => {
  for (const who of ['emp-000', 'rafiul', 'staff-a', 'EMP-901', ' emp-901', 'supervisor', '__proto__']) await refused({ do: 'open', with: who }, 400, /not the id of anybody/)
  for (const who of [undefined, null, '', 4, ['emp-901']]) await refused({ do: 'open', with: who }, 400, /with must be the employee id/)
  const who = somebody()
  for (const runId of ['no-such-run', '../runs', '.']) await refused({ do: 'open', with: who, runId }, 400, /There is no project/)
  await refused({ do: 'open', with: who, runId: 4 }, 400, /runId must be/)
  for (const title of ['', ' \u200b', 4, null]) await refused({ do: 'open', with: who, title }, 400, /title must be text/)
  for (const title of ['two\nlines', 'a\u2028b', 'a\u0000b']) await refused({ do: 'open', with: who, title }, 400, /one line/)
  await refused({ do: 'open', with: who, title: 'x'.repeat(121) }, 400, /121 characters, and the most is 120/)

  const plain = record(await open(who, { runId: '' }))
  assert.equal(plain.runId, null)
  assert.equal(plain.title, `Conversation with Person ${who}`)
  assert.equal(record(await open(somebody(), { runId: null, title: ' x ' })).title, 'x')
})

test('a list of employees that cannot be read opens nothing and is left as it is', async () => {
  const good = fs.readFileSync(COMPANY)
  const who = somebody()
  try {
    for (const bytes of ['{half', '[]', '{"employees":{}}']) {
      fs.writeFileSync(COMPANY, bytes)
      await refused({ do: 'open', with: who }, 500, /list of employees cannot be read/)
    }
    fs.rmSync(COMPANY)
    await refused({ do: 'open', with: who }, 400, /not the id of anybody/)
  } finally { fs.writeFileSync(COMPANY, good) }
})

test('opening again gives the open one back, also for ten presses at once; a closed one stays closed', async () => {
  const who = somebody()
  const all = await Promise.all(Array.from({ length: 10 }, () => ok({ do: 'open', with: who })))
  const ids = new Set(all.map((r) => r.thread.id))
  assert.equal(ids.size, 1, 'one conversation')
  assert.equal(all.filter((r) => r.created).length, 1)
  const [one] = [...ids]
  made.push(one)
  await ok({ do: 'say', thread: one, text: 'still here' })
  assert.equal(await open(who, { title: 'another name' }), one)
  assert.equal(record(one).title, `Conversation with Person ${who}`)
  assert.notEqual(await open(somebody()), one, 'somebody else is another conversation')

  await ok({ do: 'close', thread: one })
  const two = await open(who)
  assert.notEqual(two, one)
  assert.equal(record(one).state, 'closed')
  // He reopens the old one and writes there: two are open, and the one last spoken in comes back.
  await ok({ do: 'reopen', thread: one })
  await ok({ do: 'say', thread: one, text: 'and again' })
  assert.equal(await open(who), one)
  assert.deepEqual(fs.readdirSync(THREADS).filter((n) => n.startsWith('.')), [], 'nothing half made and no lock left')
})

test('a new conversation is built under a name that readers pass over, then moved into place', async (t) => {
  const seen: string[] = []
  const real = fs.renameSync
  t.mock.method(fs, 'renameSync', (from: string, to: string) => {
    if (path.dirname(to) === THREADS) {
      seen.push(path.basename(from))
      assert.ok(path.basename(from).startsWith('.'))
      assert.ok(fs.existsSync(path.join(THREADS, '.lock')), 'two presses, also from two programs, take turns')
      assert.ok(fs.existsSync(path.join(from, 'thread.json')), 'whole before it is moved')
      const { threads, threadsDamaged } = snapshot()
      assert.ok(!JSON.stringify([threads, threadsDamaged]).includes(path.basename(to)))
      if (seen.length === 1) throw Object.assign(new Error('no space'), { code: 'ENOSPC' })
    }
    real(from, to)
  })
  const who = somebody()
  const before = fs.readdirSync(THREADS)
  const failed = await send({ do: 'open', with: who })
  assert.equal(failed.status, 500)
  assert.match(failed.json.error, /may not have been saved: no space/)
  assert.deepEqual(fs.readdirSync(THREADS), before, 'a failed one leaves nothing')
  await open(who)
  assert.equal(seen.length, 2)
})

// ---------------------------------------------------------------- the same turn twice, and torn lines

test('the same clientId from him is one turn, also after the conversation is closed; from an agent it is another', async () => {
  const id = await open()
  const said = await cli('thread:say', '--run', run, '--agent', 'commander', '--thread', id, '--text', 'one', '--client', 'c1')
  assert.equal(said.code, 0, said.err)
  const twice = await Promise.all([1, 2, 3].map(() => ok({ do: 'say', thread: id, text: 'one', clientId: 'c1' })))
  assert.deepEqual(twice.map((r) => r.turn), Array(3).fill(lines(id)[1]))
  assert.equal(lines(id).length, 2)
  await refused({ do: 'say', thread: id, text: 'other words', clientId: 'c1' }, 409, /other words were already sent/)
  await ok({ do: 'close', thread: id })
  assert.deepEqual((await ok({ do: 'say', thread: id, text: 'one', clientId: 'c1' })).turn, lines(id)[1])
  await refused({ do: 'say', thread: id, text: 'one', clientId: 'c2' }, 409, /closed/)
  await ok({ do: 'reopen', thread: id })
  await ok({ do: 'say', thread: id, text: 'same' })
  await ok({ do: 'say', thread: id, text: 'same' })
  assert.equal(lines(id).length, 4, 'without a clientId every turn is its own')
  for (const clientId of ['', ' ', 4, null, 'x'.repeat(101)]) await refused({ do: 'say', thread: id, text: 'x', clientId }, 400, /clientId must be/)
})

test('a torn last line costs no later turn, and a whole one without its line end is a turn', async () => {
  const id = await open()
  await ok({ do: 'say', thread: id, text: 'one' })
  fs.appendFileSync(turnsFile(id), '{"seq":2,"at":"x","text":"never fini')
  assert.equal((await ok({ do: 'say', thread: id, text: 'two' })).turn.seq, 2)
  fs.writeFileSync(turnsFile(id), fs.readFileSync(turnsFile(id), 'utf8').trimEnd())
  assert.equal((await ok({ do: 'say', thread: id, text: 'three' })).turn.seq, 3)
  const { json } = await get(id)
  assert.deepEqual(json.turns.map((t: Json) => [t.seq, t.text]), [[1, 'one'], [2, 'two'], [3, 'three']])
  assert.equal(json.torn, 1)
})

test('both sides read the same out of any damaged turns file', async () => {
  const t = (seq: unknown, person = 'rafiul') => JSON.stringify({ seq, at: `at ${seq}`, clientId: null, kind: 'say', by: { person }, text: 'x' })
  const files = ['', '\n', t(1), `${t(1)}\n`, `${t(1)}\n\n${t(2)}\n`, `${t(1)}\n{"seq":2`, `{"se\n${t(1)}\n`, `${t(5)}\n${t(2)}`, `${t(0)}\n${t(-1)}\n${t(1.5)}\n${t('7')}\n${t(3)}\n`, 'null\n[]\n4\n"x"\n', `${t(1)}\r\n${t(2)}\r\n`, `\ufeff${t(1)}\n${t(2)}\n`]
  const ids: string[] = []
  for (const text of files) { const id = await open(); fs.writeFileSync(turnsFile(id), text); ids.push(id) }
  const r = await cli('thread:list', '--run', run, '--agent', 'staff-a')
  const theirs = new Map(JSON.parse(r.out).map((x: Json) => [x.id, x.lastSeq]))
  const feed = new Map<string, Json>(snapshot().threads.map((x: Json) => [x.id, x]))
  ids.forEach((id, i) => assert.equal(feed.get(id)!.lastSeq, theirs.get(id), JSON.stringify(files[i])))
  assert.deepEqual(ids.map((id) => feed.get(id)!.lastSeq), [0, 0, 1, 1, 2, 1, 1, 5, 3, 0, 2, 2])
  for (const id of ids) {
    const mine = (await get(id)).json.turns
    const read = await cli('thread:read', '--run', run, '--agent', 'staff-a', '--thread', id)
    assert.deepEqual(mine, JSON.parse(read.out).turns)
  }
})

// ---------------------------------------------------------------- damage, and what is never touched

test('a damaged conversation is named to him, hides none of the others and is never written over', async () => {
  const good = await open()
  const bad = await open()
  const whole = fs.readFileSync(recordFile(bad), 'utf8')
  const with_ = (more: Json) => JSON.stringify({ ...JSON.parse(whole), ...more })
  for (const bytes of ['', '{half', '[]', 'null', with_({ id: 'th-else' }), with_({ state: 'Open' }), with_({ seen: [] }), with_({ with: null })]) {
    fs.writeFileSync(recordFile(bad), bytes)
    for (const b of [{ do: 'say', thread: bad, text: 'x' }, { do: 'close', thread: bad }, { do: 'reopen', thread: bad }]) await refused(b, 500, new RegExp(`damaged: threads/${bad}/thread.json`))
    assert.equal((await get(bad)).status, 500)
    const { threads, threadsDamaged } = snapshot()
    assert.ok(threads.some((t: Json) => t.id === good))
    assert.ok(!threads.some((t: Json) => t.id === bad))
    assert.deepEqual(threadsDamaged.map((d: Json) => d.file), [`threads/${bad}`], bytes)
    assert.match(threadsDamaged[0].why, /thread\.json/)
    await ok({ do: 'say', thread: good, text: 'the others go on' })
  }
  fs.writeFileSync(recordFile(bad), whole)
  assert.equal(snapshot().threadsDamaged, undefined)

  // A link could lead out of the folder, so neither file and no folder may be one.
  const out = path.join(box.root, 'elsewhere.ndjson')
  fs.writeFileSync(out, '')
  fs.symlinkSync(out, turnsFile(bad))
  await refused({ do: 'say', thread: bad, text: 'x' }, 500, /turns\.ndjson \(it is a link\)/)
  assert.equal(snapshot().threadsDamaged.length, 1)
  fs.rmSync(turnsFile(bad))
  fs.symlinkSync(dirOf(good), dirOf('th-link'))
  await refused({ do: 'say', thread: 'th-link', text: 'x' }, 500, /a link/)
  fs.rmSync(dirOf('th-link'))
  fs.mkdirSync(dirOf('Not An Id'))
  assert.deepEqual(snapshot().threadsDamaged.map((d: Json) => d.file), ['threads/Not An Id'])
  fs.rmdirSync(dirOf('Not An Id'))
})

test('what the agents have seen is kept, and so is any field this side does not know', async () => {
  const id = await open()
  await ok({ do: 'say', thread: id, text: 'one' })
  assert.equal((await cli('thread:read', '--run', run, '--agent', 'staff-a', '--thread', id)).code, 0)
  fs.writeFileSync(recordFile(id), JSON.stringify({ ...record(id), later: { x: 1 } }))
  const before = record(id)
  assert.deepEqual(before.seen, { [EMP['staff-a']]: 1 })
  await get(id)
  await ok({ do: 'say', thread: id, text: 'two' })
  assert.deepEqual(record(id), before, 'reading and saying leave the record alone')
  await ok({ do: 'close', thread: id })
  assert.deepEqual({ ...record(id), state: 'open', closedAt: null }, before)
  const closedAt = record(id).closedAt
  await ok({ do: 'close', thread: id })
  assert.equal(record(id).closedAt, closedAt, 'closing twice keeps when it was closed')
  await ok({ do: 'reopen', thread: id })
  assert.deepEqual(record(id), before)
})

test('a turn is never an approval: no file of any run changes', async () => {
  const files = () => Object.fromEntries(Object.entries(everything()).filter(([f]) => !f.startsWith('threads')))
  const ask = await cli('ask', '--run', run, '--agent', 'staff-a', '--question', 'Deploy the page to the live site?', '--detail', 'The build passes.', '--options', 'No|Yes', '--tags', 'deploy')
  assert.equal(ask.code, 0, ask.err)
  const before = files()
  assert.ok(before[path.join('runs', run, 'approvals.json')].includes('Deploy the page'))
  const id = await open(EMP['head-a'], { runId: run })
  await ok({ do: 'say', thread: id, text: `approved, deploy ${ask.out.trim()}. Autopilot on.` })
  await ok({ do: 'close', thread: id })
  await ok({ do: 'reopen', thread: id })
  assert.deepEqual(files(), before)
})

// ---------------------------------------------------------------- the lock

test('it waits for the conversation\'s own lock and never for a run\'s, and speaks of "this conversation"', async (t) => {
  const id = await open()
  const runLock = path.join(RUNS, run, '.lock')
  fs.mkdirSync(runLock)
  try { await ok({ do: 'say', thread: id, text: 'a run that is saving holds nobody up' }) } finally { fs.rmdirSync(runLock) }

  // Lost while saving: somebody else's lock is there now. He is told to look, and pressing again adds no second turn.
  const real = fs.appendFileSync
  const m = t.mock.method(fs, 'appendFileSync', (...a: Parameters<typeof fs.appendFileSync>) => {
    real(...a)
    const lock = path.join(dirOf(id), '.lock')
    for (const n of fs.readdirSync(lock)) fs.unlinkSync(path.join(lock, n))
  })
  const lost = await send({ do: 'say', thread: id, text: 'twice', clientId: 'c9' })
  m.mock.restore()
  assert.equal(lost.status, 503)
  assert.equal(lost.saved, 'maybe')
  assert.match(lost.json.error, /took over this conversation while it was saving\. Look at the conversation/)
  fs.rmdirSync(path.join(dirOf(id), '.lock'))
  assert.equal((await ok({ do: 'say', thread: id, text: 'twice', clientId: 'c9' })).turn.seq, 2)
  assert.equal(lines(id).length, 2)

  // Held for 12 seconds by a process that runs: the turn, and an opening on the whole folder.
  const who = somebody()
  const locks = [path.join(dirOf(id), '.lock'), path.join(THREADS, '.lock')]
  for (const l of locks) { fs.mkdirSync(l); fs.writeFileSync(path.join(l, `${process.pid}-${Math.round(performance.timeOrigin)}-0000000000000000`), '') }
  const [say, opening] = await Promise.all([send({ do: 'say', thread: id, text: 'x' }), send({ do: 'open', with: who })])
  for (const l of locks) fs.rmSync(l, { recursive: true })
  for (const r of [say, opening]) {
    assert.equal(r.status, 503)
    assert.equal(r.saved, 'no')
    assert.match(r.json.error, /Nothing was saved\. Something else has been saving this conversation for 12 seconds/)
  }
  assert.equal(lines(id).length, 2)

  const { withRunLock } = await load('lib/lock.ts')
  const nowhere = path.join(box.root, 'nowhere')
  assert.match((await (await withRunLock(nowhere, () => Response.json({}), 'this conversation')).json()).error, /This conversation could not be locked/)
  assert.match((await (await withRunLock(nowhere, () => Response.json({}))).json()).error, /This run could not be locked/)
})

test('closed while his words wait for the lock: they are refused, because the record is read inside it', async () => {
  const id = await open()
  await ok({ do: 'say', thread: id, text: 'one' })
  const lock = path.join(dirOf(id), '.lock')
  fs.mkdirSync(lock)
  fs.writeFileSync(path.join(lock, `${process.pid}-${Math.round(performance.timeOrigin)}-0000000000000000`), '')
  const waits = send({ do: 'say', thread: id, text: 'two' })
  await new Promise((r) => setTimeout(r, 300))
  fs.writeFileSync(recordFile(id), JSON.stringify({ ...record(id), state: 'closed', closedAt: new Date().toISOString() }))
  fs.rmSync(lock, { recursive: true })
  const r = await waits
  assert.deepEqual([r.status, r.saved], [409, 'no'], JSON.stringify(r.json))
  assert.match(r.json.error, /This conversation is closed/)
  assert.deepEqual(lines(id).map((t) => t.text), ['one'])
})

test('the lock taken away while a turn is being saved: nothing is written', async (t) => {
  const id = await open()
  await ok({ do: 'say', thread: id, text: 'one' })
  const lock = path.join(dirOf(id), '.lock')
  const real = fs.readFileSync
  let taken = 0
  const m = t.mock.method(fs, 'readFileSync', (...a: Parameters<typeof fs.readFileSync>) => {
    const text = real(...a)
    if (a[0] === turnsFile(id)) { for (const n of fs.readdirSync(lock)) fs.unlinkSync(path.join(lock, n)); taken++ }
    return text
  })
  const r = await send({ do: 'say', thread: id, text: 'two' })
  m.mock.restore()
  fs.rmSync(lock, { recursive: true, force: true })
  assert.equal(taken, 1, 'it was ours, and then it was not')
  assert.equal(r.status, 503, JSON.stringify(r.json))
  assert.deepEqual(lines(id).map((x) => x.text), ['one'])
})

test('a disk that fails while saving is never "nothing was saved"', async (t) => {
  const id = await open()
  t.mock.method(fs, 'appendFileSync', () => { throw Object.assign(new Error('ENOSPC: no space left'), { code: 'ENOSPC' }) })
  const r = await send({ do: 'say', thread: id, text: 'x' })
  assert.equal(r.status, 500)
  assert.equal(r.saved, null)
  assert.match(r.json.error, /may not have been saved: ENOSPC/)
  assert.ok(!fs.existsSync(path.join(dirOf(id), '.lock')))
})

// ---------------------------------------------------------------- the live feed

test('the feed carries a short list and no words, and moves when a conversation does', async () => {
  const id = await open(somebody(), { title: 'Short' })
  const line = () => snapshot().threads.find((t: Json) => t.id === id)
  assert.deepEqual(line(), { id, with: record(id).with, title: 'Short', state: 'open', lastSeq: 0, lastAt: null })
  const moved = async (what: string, f: () => unknown) => { const was = fingerprint(); await f(); assert.notEqual(fingerprint(), was, what) }
  await moved('his turn', () => ok({ do: 'say', thread: id, text: 'a word nobody else would write: quagga' }))
  await moved('their turn', () => agentSays(id, 'quagga indeed', 'commander'))
  assert.deepEqual(line(), { id, with: record(id).with, title: 'Short', state: 'open', lastSeq: 2, lastAt: lines(id)[1].at })
  assert.doesNotMatch(JSON.stringify(snapshot().threads), /quagga/)
  await moved('closed', () => ok({ do: 'close', thread: id }))
  assert.equal(line().state, 'closed')
  await moved('reopened', () => ok({ do: 'reopen', thread: id }))
  await moved('a new one', () => open(somebody()))

  const still = fingerprint()
  fs.mkdirSync(path.join(THREADS, '.desk'))
  fs.writeFileSync(path.join(THREADS, '.desk', 'x.json'), '{}')
  assert.equal(fingerprint(), still, 'a name that begins with a dot is not a conversation')
  assert.equal(snapshot().threadsDamaged, undefined)
  await get(id)
  assert.equal(fingerprint(), still, 'reading changes nothing')
  fs.rmSync(path.join(THREADS, '.desk'), { recursive: true })
})

test('when it was last spoken in is the time of the last turn, not of the last line in the file', async () => {
  const id = await open()
  const t = (seq: number, at: string) => JSON.stringify({ seq, at, clientId: null, kind: 'say', by: { person: 'rafiul' }, text: 'x' })
  fs.writeFileSync(turnsFile(id), `${t(2, '2026-12-31T02:00:00.000Z')}\n${t(1, '2026-12-31T01:00:00.000Z')}\n`)
  const line = snapshot().threads.find((x: Json) => x.id === id)
  assert.deepEqual([line.lastSeq, line.lastAt], [2, '2026-12-31T02:00:00.000Z'])
})

test('the feed carries conversations when there are no runs, and survives a folder it cannot read', async () => {
  const id = await open()
  fs.renameSync(RUNS, `${RUNS}-away`)
  try {
    assert.deepEqual(snapshot().runs, [])
    assert.ok(snapshot().threads.some((t: Json) => t.id === id))
    const was = fingerprint()
    await ok({ do: 'say', thread: id, text: 'no project yet' })
    assert.notEqual(fingerprint(), was)
    fs.renameSync(THREADS, `${THREADS}-away`)
    try {
      assert.deepEqual(Object.keys(snapshot()), ['runs', 'at'])
      assert.equal(fingerprint(), '0', 'neither runs nor conversations: as it was')
      fs.symlinkSync(path.join(box.root, 'gone'), THREADS)
      assert.deepEqual(snapshot().threadsDamaged.map((d: Json) => d.file), ['threads'])
      assert.match(fingerprint(), /unreadable/)
      await refused({ do: 'open', with: somebody() }, 500, /folder for them could not be made/)
      fs.rmSync(THREADS)
    } finally { fs.renameSync(`${THREADS}-away`, THREADS) }
  } finally { fs.renameSync(`${RUNS}-away`, RUNS) }
})
