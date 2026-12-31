// Run: node --test dashboard/test/hire-route.test.ts   (Node 23.6+ strips the types)
//
// d-add-under. "Add someone under this person" makes a real hire in Rafiul's name. These call
// the route code on a sandbox copy of the CLI with its own runs/ and company.json. The copy's
// CLI writes down where and how each time it was started, so the trial is seen, not assumed.
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
// @ts-expect-error plain JS helper
import { REPO, sandbox } from '../../test/helpers.mjs'

const DASH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const real = () => fs.readFileSync(path.join(REPO, 'company.json'), 'utf8')
const realBefore = real()

process.env.ARMY_SUPERVISOR = 'off'
const box = sandbox()
fs.cpSync(path.join(REPO, 'roles'), path.join(box.root, 'roles'), { recursive: true })
const REAL_BIN = fs.realpathSync(path.join(box.root, 'bin'))
const LOG = path.join(box.root, 'started.ndjson')
{
  const file = path.join(box.root, 'bin', 'army.mjs')
  const [first, ...rest] = fs.readFileSync(file, 'utf8').split('\n')
  assert.match(first, /^#!/)
  fs.writeFileSync(file, [first, `if (process.env.HIRE_LOG) (await import('node:fs')).appendFileSync(process.env.HIRE_LOG, JSON.stringify({ at: import.meta.dirname, argv: process.argv.slice(2), supervisor: process.env.ARMY_SUPERVISOR, skip: process.env.ARMY_SKIP_SKILL_CHECK ?? null }) + '\\n')`, ...rest].join('\n'))
}
process.env.ARMY_RUNS = path.join(box.root, 'runs')   // read once, when lib/state.ts loads
const TMP = path.join(box.root, 'tmp')
fs.mkdirSync(TMP)
process.env.TMPDIR = TMP   // the throwaway copies go here, so one left behind is seen
after(() => {
  box.cleanup()
  assert.equal(real(), realBefore, 'the real company.json changed')
})

registerHooks({
  resolve(spec, ctx, next) {
    if (spec === 'next/server') return next('next/server.js', ctx)
    // '?elsewhere' loads the route and all it imports a second time, so that lib/state.ts reads ARMY_RUNS again.
    const [bare, from] = [spec.split('?')[0], ctx.parentURL ?? '']
    if (/\?elsewhere$/.test(spec) || (/\?elsewhere$/.test(from) && /^(@\/|\.\.?\/)/.test(spec))) {
      const at = bare.startsWith('file:') ? fileURLToPath(bare) : bare.startsWith('@/') ? path.join(DASH, bare.slice(2)) : fileURLToPath(new URL(bare, from))
      const file = ['', '.ts', '.tsx'].map((ext) => at + ext).find((f) => fs.existsSync(f) && fs.statSync(f).isFile())!
      return { url: `${pathToFileURL(file).href}?elsewhere`, shortCircuit: true, format: /\.tsx?$/.test(file) ? 'module-typescript' : undefined }
    }
    const base = spec.startsWith('@/') ? path.join(DASH, spec.slice(2))
      : /^\.\.?\//.test(spec) && ctx.parentURL?.startsWith('file:') ? fileURLToPath(new URL(spec, ctx.parentURL)) : null
    if (base && !fs.existsSync(base)) {
      for (const ext of ['.ts', '.tsx']) if (fs.existsSync(base + ext)) return next(pathToFileURL(base + ext).href, ctx)
    }
    return next(spec, ctx)
  },
})
const ROUTE = path.join(DASH, 'app/api/hire/route.ts')
const { GET, POST } = await import(pathToFileURL(ROUTE).href)

type Json = Record<string, any>
type Row = Record<string, unknown> & { id: string }
const NAMES: Record<string, string> = { commander: 'Cora', mgr: 'Mila', 'th-one': 'Hana', 'staff-one': 'Sam', 'qa-one': 'Quinn' }
const person = (id: string, role: string, reportsTo: string | null, more: Json = {}): Row =>
  ({ id, name: NAMES[id] ?? `Name of ${id}`, role, title: `Title of ${id}`, model: 'opus', reportsTo, designation: role === 'commander' ? 'chief-of-staff' : role === 'manager' ? 'delivery-manager' : role === 'qa' ? 'qa-analyst-and-tester' : 'software-developer', department: undefined, skills: role === 'commander' ? [] : ['test-driven-development'], ...more })
const TEAM = [person('commander', 'commander', null), person('mgr', 'manager', 'commander'), person('th-one', 'tech-head', 'mgr', { designation: 'architect' }), person('staff-one', 'staff', 'th-one', { designation: 'web-developer' }), person('qa-one', 'qa', 'mgr')]
const newRun = (more: Row[] = [], base: Row[] = TEAM): string => box.newRun({ agents: [...base, ...more] })
const armyFile = (runId: string) => path.join(box.root, 'runs', runId, 'army.json')
/** What only a long run would have, put straight into the record. */
const patch = (runId: string, f: (army: Json) => void) => { const a = box.readRun(runId, 'army.json'); f(a); fs.writeFileSync(armyFile(runId), JSON.stringify(a, null, 2)) }
const agents = (runId: string): Json[] => box.readRun(runId, 'army.json').agents
const employees = (): Json[] => JSON.parse(fs.readFileSync(path.join(box.root, 'company.json'), 'utf8')).employees

const body = (runId: string, more: Json = {}): Json => ({
  runId, id: 'person-1', name: 'Nia', title: 'The new form', role: 'staff', designation: 'web-developer', model: 'sonnet',
  reportsTo: 'th-one', skills: ['test-driven-development'], ...more,
})
async function send(b: unknown, headers: Record<string, string> = {}, post = POST): Promise<{ status: number; saved: string | null; json: Json }> {
  const r = await post(new Request('http://localhost:7777/api/hire', {
    method: 'POST',
    headers: { 'content-type': 'application/json', host: 'localhost:7777', origin: 'http://localhost:7777', ...headers },
    body: typeof b === 'string' ? b : JSON.stringify(b),
  }))
  return { status: r.status, saved: r.headers.get('x-army-saved'), json: await r.json() }
}
async function propose(runId: string, agent: string): Promise<{ status: number; json: Json }> {
  const r = await GET(new Request(`http://localhost:7777/api/hire?run=${runId}&agent=${agent}`))
  return { status: r.status, json: await r.json() }
}
/** Every file of the company and of every run, with its bytes. */
function everything(): Record<string, string> {
  const out: Record<string, string> = { company: fs.readFileSync(path.join(box.root, 'company.json'), 'utf8') }
  const walk = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out[path.relative(box.root, p)] = fs.readFileSync(p, 'utf8') } }
  walk(path.join(box.root, 'runs'))
  return out
}
/** Starts of the CLI while `f` ran: 'trial' in a throwaway copy, 'real' in the sandbox itself. */
async function started<T>(f: () => Promise<T>): Promise<{ r: T; runs: { where: string; argv: string[]; supervisor?: string; skip: string | null }[] }> {
  fs.rmSync(LOG, { force: true })
  process.env.HIRE_LOG = LOG
  try {
    const r = await f()
    const lines = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []
    return { r, runs: lines.map((l) => ({ where: l.at === REAL_BIN ? 'real' : 'trial', argv: l.argv, supervisor: l.supervisor, skip: l.skip })) }
  } finally { delete process.env.HIRE_LOG }
}
/** A refusal: this status, marked as not saved, these words, and not one byte different. */
async function refused(b: unknown, status: number, words: RegExp, headers: Record<string, string> = {}) {
  const before = everything()
  const { r, runs } = await started(() => send(b, headers))
  const what = `${JSON.stringify(b).slice(0, 200)} -> ${r.status} ${JSON.stringify(r.json).slice(0, 400)}`
  assert.deepEqual([r.status, r.saved], [status, 'no'], what)
  assert.match(String(r.json.error), words, what)
  assert.deepEqual(everything(), before, what)
  assert.deepEqual(fs.readdirSync(TMP), [], 'a throwaway copy was left behind')
  return { json: r.json, runs }
}

test('a hire lands in the run it names, with an employee id, and no other row changes', async () => {
  const [runId, other] = [newRun(), newRun()]
  const [rows, otherFiles, people] = [agents(runId), fs.readFileSync(armyFile(other), 'utf8'), employees()]
  const { r, runs } = await started(() => send(body(runId)))
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.equal(r.saved, null)
  const after = agents(runId)
  assert.deepEqual(after.slice(0, -1), rows, 'somebody else on the run was changed')
  const nia = after.at(-1)!
  assert.deepEqual([nia.id, nia.name, nia.title, nia.role, nia.designation, nia.model, nia.reportsTo, nia.skills, nia.state, nia.assignedBy],
    ['person-1', 'Nia', 'The new form', 'staff', 'web-developer', 'sonnet', 'th-one', ['test-driven-development'], 'idle', null])
  assert.match(nia.employeeId, /^emp-\d{3,}$/)
  assert.deepEqual([r.json.id, r.json.name, r.json.employeeId], ['person-1', 'Nia', nia.employeeId])
  assert.deepEqual(employees().slice(0, -1), people)
  assert.equal(employees().at(-1)!.id, nia.employeeId)
  assert.equal(fs.readFileSync(armyFile(other), 'utf8'), otherFiles, 'another run was written')
  // First on a throwaway copy, then for real, the same command both times.
  assert.deepEqual(runs.map((x) => x.where), ['trial', 'real'])
  assert.deepEqual(runs[0].argv, runs[1].argv)
  assert.equal(runs[1].argv.some((a) => /over-ceiling|assigned-by/.test(a)), false)
  assert.deepEqual(fs.readdirSync(TMP), [], 'the throwaway copy was left behind')
})

test('two presses at the same moment, and one later, hire one person', async () => {
  const runId = newRun()
  const people = employees().length
  const both = await Promise.all([send(body(runId)), send(body(runId))])
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409], JSON.stringify(both.map((r) => r.json)))
  assert.equal(both.find((r) => r.status === 409)!.saved, 'no')
  await refused(body(runId), 409, /already on this run/)
  assert.equal(agents(runId).length, TEAM.length + 1)
  assert.equal(employees().length, people + 1)
})

test('an id that is on the run, and a run that has ended, are refused by the route in the words of the CLI', async () => {
  const runId = newRun()
  const cliSays = (...argv: string[]) => box.run('hire', '--run', runId, ...argv).err.split('\n')[0].replace(/^army: /, '')
  const flags = ['--name', 'Nia', '--role', 'staff', '--designation', 'web-developer', '--reports-to', 'th-one']
  const exists = await refused(body(runId, { id: 'staff-one' }), 409, /staff-one is already on this run/)
  assert.deepEqual(exists.runs, [], 'the route asked the CLI before it refused')
  assert.equal(exists.json.error, cliSays('--id', 'staff-one', ...flags))
  for (const phase of ['done', 'stopped']) {
    patch(runId, (a) => { a.phase = phase })
    const ended = await refused(body(runId), 409, new RegExp(`this run is ${phase}`))
    assert.deepEqual(ended.runs, [])
    assert.equal(ended.json.error, cliSays('--id', 'person-1', ...flags))
  }
})

test('the trial refuses what the CLI refuses, in its own words, and the real command never starts', async () => {
  const runId = newRun()
  process.env.ARMY_SKIP_SKILL_CHECK = '1'   // set by mistake on the server: the check still runs
  try {
    for (const [more, words] of [
      [{ designation: 'no-such-job' }, /designation "no-such-job" is not in the catalogue/],
      [{ designation: 'owner' }, /is the human Owner, Rafiul/],
      [{ skills: ['no-such-skill-here'] }, /no skill on this laptop named "no-such-skill-here"/],
      [{ role: 'tech-head', reportsTo: 'mgr', skills: [] }, /A verifier must carry at least one/],
      [{ name: 'Rafiul' }, /reads as Rafiul/],
      [{ id: 'supervisor' }, /only the supervisor hires itself/],
      [{ reportsTo: 'nobody-here' }, /nobody on this run has that id/],
    ] as [Json, RegExp][]) {
      const { runs } = await refused(body(runId, more), 422, words)
      assert.deepEqual(runs.map((x) => x.where), ['trial'], JSON.stringify(more))
      assert.equal(runs[0].skip, null)
    }
  } finally { delete process.env.ARMY_SKIP_SKILL_CHECK }
})

test('the ceiling is refused by the real command, shown in its words, and never lifted', async () => {
  const [runId, busy] = [newRun(), newRun(Array.from({ length: 8 }, (_, i) => person(`busy-${i}`, 'staff', 'th-one')))]
  patch(busy, (a) => { for (const x of a.agents) if (/^busy/.test(x.id)) Object.assign(x, { state: 'working', lastBeat: new Date().toISOString() }) })
  try {
    const { runs } = await refused(body(runId), 422, /8 agents are active now across 1 run; the machine ceiling is 8/)
    assert.deepEqual(runs.map((x) => x.where), ['trial', 'real'])
  } finally { patch(busy, (a) => { a.phase = 'stopped' }) }
  assert.equal((await send(body(runId))).status, 200, 'it is only the ceiling that refused')
})

test('a value that begins with -- is refused in every field, and so is a field it does not know', async () => {
  const runId = newRun()
  for (const field of Object.keys(body(runId))) {
    for (const value of ['--over-ceiling', '  --over-ceiling', '--']) {
      const b = body(runId, { [field]: field === 'skills' ? ['test-driven-development', value] : value })
      assert.deepEqual((await refused(b, 400, new RegExp(`${field} .*begins with --`))).runs, [], field)
    }
  }
  assert.deepEqual((await refused(body(runId, { skills: ['a,--over-ceiling'] }), 400, /skill/)).runs, [])
  for (const extra of ['over-ceiling', 'overCeiling', 'assignedBy', 'assigned-by', 'employee', 'department', 'constructor']) {
    await refused(body(runId, { [extra]: 'x' }), 400, new RegExp(`unknown field ${extra}`))
  }
  await refused(`{"__proto__":{"a":1},${JSON.stringify(body(runId)).slice(1)}`, 400, /unknown field __proto__/)
})

test('what is not a hire at all is refused before anything runs', async () => {
  const runId = newRun()
  const cases: [unknown, number, RegExp, Record<string, string>?][] = [
    [body(runId), 403, /same-origin/, { origin: 'http://evil.example' }],
    [body(runId), 403, /same-origin/, { origin: 'http://evil.example', 'sec-fetch-site': 'cross-site' }],
    [body(runId), 403, /Host/, { host: 'evil.example' }],
    [body(runId), 415, /application\/json/, { 'content-type': 'text/plain' }],
    ['{ not json', 400, /not valid JSON/], ['x'.repeat(1024 * 1024 + 1), 413, /too large/],
    [[], 400, /JSON object/], [null, 400, /JSON object/],
    [body('no-such-run'), 404, /no run/], [body('../runs'), 404, /no run/], [body(runId, { runId: 7 }), 400, /runId/],
    ...Object.keys(body(runId)).filter((k) => k !== 'runId' && k !== 'skills').flatMap((k): [unknown, number, RegExp][] => [
      [body(runId, { [k]: undefined }), 400, new RegExp(k)], [body(runId, { [k]: '  ' }), 400, new RegExp(k)],
      [body(runId, { [k]: ['x'] }), 400, new RegExp(k)], [body(runId, { [k]: 'two\nlines' }), 400, new RegExp(k)], [body(runId, { [k]: 'a\0b' }), 400, new RegExp(k)],
      [body(runId, { [k]: 'x'.repeat(5000) }), 400, new RegExp(k)],
    ]),
    [body(runId, { skills: 'test-driven-development' }), 400, /skills/], [body(runId, { skills: [7] }), 400, /skills/], [body(runId, { skills: ['Not A Skill'] }), 400, /skill/],
    [body(runId, { role: 'commander' }), 400, /role/], [body(runId, { role: 'boss' }), 400, /role/], [body(runId, { model: 'gpt' }), 400, /model/],
  ]
  for (const [b, status, words, headers] of cases) assert.deepEqual((await refused(b, status, words, headers)).runs, [])
})

test('nobody is hired under somebody who cannot check work', async () => {
  const runId = newRun()
  for (const boss of ['staff-one', 'qa-one']) assert.deepEqual((await refused(body(runId, { reportsTo: boss }), 422, /only a head can check/)).runs, [])
})

test('a verifier weaker than the new person is refused, only in pairs the new person is in', async () => {
  // An old weak pair elsewhere: a head on haiku over a staff agent on opus.
  const OLD = [person('th-weak', 'tech-head', 'mgr', { model: 'haiku' }), person('staff-old', 'staff', 'th-weak')]
  const runId = newRun(OLD)
  const { json, runs } = await refused(body(runId, { reportsTo: 'th-weak', model: 'sonnet' }), 422, /Name of th-weak .*haiku.*Nia.*sonnet/)
  assert.deepEqual(runs, [])
  assert.doesNotMatch(json.error, /staff-old/)
  // The new person as the weaker one: a tester on sonnet beside staff on opus.
  assert.deepEqual((await refused(body(runId, { role: 'qa', reportsTo: 'mgr', designation: 'qa-analyst-and-tester' }), 422, /Nia .*sonnet.*Sam.*opus/)).runs, [])
  // A tester on haiku checks every staff agent, so it stops a stronger one under a strong head too.
  const tester = newRun([person('qa-weak', 'qa', 'mgr', { model: 'haiku' })])
  await refused(body(tester), 422, /Name of qa-weak/)
  // The old weak pair does not block him where the new person is in none.
  assert.equal((await send(body(runId))).status, 200)
  // Fable is not ranked: a note, not a refusal.
  const fable = await send(body(runId, { id: 'person-2', model: 'fable' }))
  assert.equal(fable.status, 200, JSON.stringify(fable.json))
  assert.match(fable.json.notes.join(' '), /fable/)
  assert.doesNotMatch(fable.json.notes.join(' '), /staff-old|supervisor/i)
})

test('on a run that is under way neither command starts a watcher', async () => {
  const runId = newRun()
  patch(runId, (a) => { a.phase = 'running'; a.runningAt = new Date().toISOString() })
  box.run('phase', '--run', runId, 'running', '--adopt')
  process.env.ARMY_SUPERVISOR = 'on'
  try {
    const { r, runs } = await started(() => send(body(runId)))
    assert.equal(r.status, 200, JSON.stringify(r.json))
    assert.deepEqual(runs.map((x) => x.supervisor), ['off', 'off'])
    assert.equal(spawnSync('pgrep', ['-f', path.join(box.root, '.*supervisor-loop.mjs')], { encoding: 'utf8' }).stdout, '')
  } finally { process.env.ARMY_SUPERVISOR = 'off' }
  // The CLI and the pages agree: hired, and waiting for the commander to start them.
  assert.match(box.run('obligations', '--run', runId).out, /person-1/)
})

test('a hire that broke half way is not reported as "nothing was saved"', async () => {
  const runId = newRun()
  const file = path.join(box.root, 'bin', 'army.mjs'), whole = fs.readFileSync(file, 'utf8')
  // In the sandbox only, and only for the real command: the person is in company.json, and then it dies.
  fs.writeFileSync(file, whole.replace("  army.agents.push(agent)\n  saveArmy(a.run, army)", `  if (import.meta.dirname === ${JSON.stringify(REAL_BIN)}) die('the disk is full')\n  army.agents.push(agent)\n  saveArmy(a.run, army)`))
  try {
    const r = await send(body(runId))
    assert.deepEqual([r.status, r.saved], [500, null], JSON.stringify(r.json))
    assert.match(r.json.error, /may have been saved/)
    assert.match(r.json.error, /the disk is full/)
  } finally { fs.writeFileSync(file, whole) }
})

test('without the army command beside the runs, nothing is tried', async () => {
  const runId = newRun(), bin = path.join(box.root, 'bin')
  fs.renameSync(bin, `${bin}-away`)
  try { await refused(body(runId), 500, /army command/) } finally { fs.renameSync(`${bin}-away`, bin) }
})

test('a dashboard that is shown other runs than the ones beside the command hires nobody', async () => {
  const runId = newRun(), other = path.join(box.root, 'other-runs')
  fs.cpSync(path.join(box.root, 'runs', runId), path.join(other, runId), { recursive: true })
  process.env.ARMY_RUNS = other
  // @ts-expect-error the second loading of the route, made by registerHooks above
  const elsewhere = await import('../app/api/hire/route.ts?elsewhere').finally(() => { process.env.ARMY_RUNS = path.join(box.root, 'runs') })
  const bytes = () => [everything(), fs.readFileSync(path.join(other, runId, 'army.json'), 'utf8')]
  const before = bytes()
  const { r, runs } = await started(() => send(body(runId), {}, elsewhere.POST))
  assert.deepEqual([r.status, r.saved, runs], [500, 'no', []], JSON.stringify(r.json))
  assert.match(r.json.error, /no army command beside these runs/)
  assert.deepEqual(bytes(), before)
})

test('the same id on two projects at the same moment is two people', async () => {
  const ids = [newRun(), newRun()]
  const both = await Promise.all(ids.map((id) => send(body(id))))
  assert.deepEqual(both.map((r) => r.status), [200, 200], JSON.stringify(both.map((r) => r.json)))
  for (const id of ids) assert.equal(agents(id).filter((a) => a.id === 'person-1').length, 1)
})

test('what is suggested follows the person', async () => {
  const runId = newRun()
  const s = async (agent: string) => (await propose(runId, agent)).json
  const [boss, mgr, head, staff, qa] = [await s('commander'), await s('mgr'), await s('th-one'), await s('staff-one'), await s('qa-one')]
  assert.deepEqual([boss.role, boss.reportsTo], ['tech-head', 'commander'])      // there is a manager already
  assert.deepEqual([mgr.role, mgr.reportsTo], ['tech-head', 'mgr'])
  assert.deepEqual([head.role, head.reportsTo], ['staff', 'th-one'])
  assert.deepEqual([staff.role, staff.reportsTo], ['staff', 'th-one'])          // beside them, under the same head
  assert.match(staff.why.reportsTo, /only a head can check work/)
  assert.deepEqual([qa.role, qa.reportsTo], ['qa', 'mgr'])
  assert.match(qa.why.reportsTo, /only a head can check work/)
  assert.equal(head.suggested.staff.designation, 'web-developer')               // what already works under them
  assert.equal(staff.suggested.staff.designation, 'web-developer')
  assert.equal(mgr.suggested['tech-head'].designation, 'function-head')
  for (const x of [boss, mgr, head, staff, qa]) {
    assert.equal(x.id, 'person-1')
    for (const k of ['role', 'reportsTo']) assert.ok(x.why[k], k)
    const one = x.suggested[x.role]
    for (const k of ['designation', 'model', 'skills']) { assert.ok(one[k].length, k); assert.ok(one.why[k], k) }
    assert.doesNotMatch(JSON.stringify([x.why, one.why]), /\bth-one\b|staff-one|\bmgr\b|—/, 'an id, not a name')
  }
  const alone = newRun([], [person('commander', 'commander', null), person('staff-a', 'staff', 'commander')])
  assert.equal((await propose(alone, 'commander')).json.role, 'manager')
  for (const [r, a] of [['no-such-run', 'mgr'], [runId, 'nobody'], ['../runs', 'mgr']]) assert.equal((await propose(r, a)).status, 404)
})

test('every suggestion, exactly as it opens, is taken by the CLI', async () => {
  // A head on haiku and one from every department, so the model and the job are tried across the range.
  const departments = [...new Set(fs.readdirSync(path.join(box.root, 'roles')))].filter((d) => /-manager$|^architect$|^controller$|^art-director$|^general-counsel$/.test(d))
  const heads = departments.map((d, i) => person(`th-${i}`, 'tech-head', 'mgr', { designation: d, model: (['opus', 'sonnet', 'haiku', 'fable'] as const)[i % 4] }))
  const runId = newRun(heads)
  for (const who of ['commander', 'mgr', 'staff-one', 'qa-one', ...heads.map((h) => h.id)]) {
    const p = (await propose(runId, who)).json
    const s = p.suggested[p.role]
    const card = p.cards.find((c: Json) => c.slug === s.designation)
    assert.ok(card, `${who}: ${s.designation} is not in the list he can pick from`)
    const r = await send({ runId, id: p.id, name: card.name, title: card.title, role: p.role, designation: s.designation, model: s.model, reportsTo: p.reportsTo, skills: s.skills })
    // A tester on record checks all staff, so fable and haiku heads still give a model both may check.
    assert.equal(r.status, 200, `${who}: ${JSON.stringify(r.json)}`)
  }
  assert.equal(new Set(agents(runId).map((a) => a.id)).size, agents(runId).length)
})

test('no refusal of this route is without the mark', () => {
  const text = fs.readFileSync(ROUTE, 'utf8')
  const post = text.slice(text.indexOf('export async function POST'))
  const all = post.match(/return (?:refuse|nothingSaved|unsure)\(|NextResponse\.json\(\{ error/g) ?? []
  assert.ok(all.length > 8, String(all.length))
  assert.equal(post.match(/(?<!nothingSaved\()NextResponse\.json\(\{ error/g), null, 'an error answered without saying whether it was saved')
})
