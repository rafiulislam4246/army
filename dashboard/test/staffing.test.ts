// Run: node --test dashboard/test/staffing.test.ts   (Node 23.6+ strips the types)
//
// staff-staffing, r3-staffing (BRIEF.md Job 4). The model the /staffing screen and
// /api/staffing share, the real CLI run against what the screen would save, and the
// write path. Every role and figure is read from army/ on disk, never typed in here.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_MODEL, MODELS, TIERS, cliIdOfCard, costLines, costTotal, expand, markRow, parsePatterns,
  parseSaveBody, preparePlan, recommend, rowsFromRoster, validatePlan, verifierIssues,
  type RoleCardLite, type Row,
} from '../components/staffing/model.ts'
import { cliDryRun, planFileFor, readRoleTexts, catalogueDepartments, modelFigures } from '../components/staffing/save.ts'
import { parseRoleCard } from '../components/sections/roles/parse.ts'

const DASH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ROOT = path.dirname(DASH)
const RUNS = path.join(ROOT, 'runs')

const cards: RoleCardLite[] = readRoleTexts(ROOT).map(({ slug, text }) => {
  const c = parseRoleCard(text, slug)
  return { slug, name: c.name, department: c.department, question: c.question, accountableFor: c.accountableFor, deliverable: c.deliverable, reportsTo: c.reportsTo, verifiedBy: c.verifiedBy, cliId: cliIdOfCard(text) }
})
const roleDirs = fs.readdirSync(path.join(ROOT, 'roles')).filter((d) => fs.existsSync(path.join(ROOT, 'roles', d, 'ROLE.md')))
const departments = catalogueDepartments(ROOT)
const ctx = (current: { id: string; role: string }[] = []) => ({ roleSlugs: cards.map((c) => c.slug), departments, current })

test('the copies of the CLI constants match bin/army.mjs', () => {
  const src = fs.readFileSync(path.join(ROOT, 'bin', 'army.mjs'), 'utf8')
  assert.deepEqual([...TIERS], JSON.parse(/const ROLES = (\[[^\]]+\])/.exec(src)![1].replace(/'/g, '"')))
  assert.deepEqual([...MODELS], JSON.parse(/const MODELS = (\[[^\]]+\])/.exec(src)![1].replace(/'/g, '"')))
  const block = /const DEFAULT_MODEL = \{([\s\S]*?)\}/.exec(src)![1]
  const parsed = Object.fromEntries([...block.matchAll(/'?([a-z-]+)'?:\s*'([a-z]+)'/g)].map((m) => [m[1], m[2]]))
  assert.deepEqual(DEFAULT_MODEL, parsed)
})

test('ORG-PATTERNS.md reads as five patterns, and pattern 2 is the one it calls the default', () => {
  const p = parsePatterns(fs.readFileSync(path.join(ROOT, 'docs', 'ORG-PATTERNS.md'), 'utf8'))
  assert.deepEqual(p.map((x) => x.n), [1, 2, 3, 4, 5])
  assert.deepEqual(p.filter((x) => x.isDefault).map((x) => x.n), [2])
  assert.equal(p[1].headcount, '3')
  assert.equal(p[1].shape, '1 tech-head + 2 staff')
  assert.match(p[3].fits, /real surface/)
  assert.ok(!p[4].fits.includes('coordination ceiling'), 'pattern 5 ran into the next section')
})

test('Job 4 check 2: every role of every recommendation exists in army/roles/ (asserted against the directory listing)', () => {
  for (const n of [1, 2, 3, 4, 5]) {
    const rows = recommend(n, cards)
    for (const r of rows) assert.ok(roleDirs.includes(r.designation!), `pattern ${n}: ${r.designation} is not a directory in army/roles/`)
    const agents = expand(rows, cards)
    assert.deepEqual(validatePlan(agents, ctx()), [], `pattern ${n} recommendation fails its own check`)
    assert.deepEqual(verifierIssues(agents), [], `pattern ${n} recommendation breaks the verifier rule`)
  }
  const two = recommend(2, cards)
  assert.deepEqual(two.map((r) => [r.designation, r.tier, r.count, r.model]), [
    ['chief-of-staff', 'commander', 1, 'opus'],
    ['function-head', 'tech-head', 1, 'opus'],
    ['software-developer', 'staff', 2, 'sonnet'],
  ])
  for (const r of two) assert.ok(r.why.length > 10, `${r.key} has no reasoning clause`)
})

test('a count of n becomes n agents, dealt round the heads above them', () => {
  const rows = recommend(3, cards).map((r) => (r.key === 'staff' ? { ...r, count: 4 } : r))
  const a = expand(rows, cards)
  assert.deepEqual(a.filter((x) => x.role === 'staff').map((x) => [x.id, x.reportsTo]), [
    ['staff', 'th'], ['staff-2', 'th-2'], ['staff-3', 'th'], ['staff-4', 'th-2'],
  ])
  assert.deepEqual(validatePlan(a, ctx()), [])
})

test('Job 4 check 4 (model): a staff agent on opus under a sonnet head is caught, and the save is refused until acknowledged', () => {
  const rows = recommend(2, cards).map((r) => (r.key === 'staff' ? { ...r, model: 'opus' as const } : r.key === 'th-build' ? { ...r, model: 'sonnet' as const } : r))
  const issues = verifierIssues(expand(rows, cards))
  assert.equal(issues.length, 2)
  assert.ok(issues.every((i) => i.kind === 'weaker' && i.verifier === 'th-build'))
  const pctx = { cards, departments, roster: [], project: 'p', savedAt: 'now' }
  const body = { runId: 'r', basis: { kind: 'pattern' as const, pattern: 2 }, rows, acceptWeakerVerifier: false }
  const refused = preparePlan(body, pctx)
  assert.equal(refused.ok, false)
  if (!refused.ok) assert.match(refused.errors.join(' '), /weaker model/)
  const kept = preparePlan({ ...body, acceptWeakerVerifier: true }, pctx)
  assert.equal(kept.ok, true)
  if (kept.ok) assert.equal(kept.plan.staffing.weakerVerifier.acknowledged, true)
  // The other way round is fine, and QA under staff is checked too.
  assert.deepEqual(verifierIssues(expand(recommend(2, cards).map((r) => (r.key === 'th-build' ? { ...r, model: 'opus' as const } : r)), cards)), [])
  const qa = verifierIssues(expand(recommend(4, cards).map((r) => (r.key === 'qa' ? { ...r, model: 'haiku' as const } : r)), cards))
  assert.equal(qa.filter((i) => i.verifier === 'qa').length, 2)
  // fable is not ranked by the skill: reported as unranked, never as a pass or a breach.
  const fab = verifierIssues(expand(recommend(2, cards).map((r) => (r.key === 'staff' ? { ...r, model: 'fable' as const } : r)), cards))
  assert.ok(fab.length > 0 && fab.every((i) => i.kind === 'unranked'))
})

test('the plan --file refusals are mirrored: unknown role card, unknown tier, unknown model, reportsTo not in roster, verifier with no skills, a role change on an id', () => {
  const base = expand(recommend(2, cards), cards)
  const bad = (patch: (a: ReturnType<typeof expand>) => void, re: RegExp, current: { id: string; role: string }[] = []) => {
    const a = structuredClone(base); patch(a)
    const errs = validatePlan(a, ctx(current))
    assert.ok(errs.some((e) => re.test(e)), `expected ${re}, got ${JSON.stringify(errs)}`)
  }
  bad((a) => { a[2].designation = 'wizard' }, /role "wizard" has no card/)
  bad((a) => { (a[2] as { role: string }).role = 'tech_head' }, /role "tech_head" is not one of/)
  bad((a) => { (a[2] as { model: string }).model = 'gpt-4' }, /model "gpt-4" is not one of/)
  bad((a) => { a[2].reportsTo = 'nobody' }, /not in the roster/)
  bad((a) => { a[1].skills = [] }, /tech-head with no skills/)
  bad(() => {}, /would change th-build from staff to tech-head/, [{ id: 'th-build', role: 'staff' }])
  bad((a) => { a[0].reportsTo = 'staff' }, /reports to|cycle/)
})

// A sandbox copy of army/ the CLI can write to. Removed in each test's finally.
function sandboxRun(agents: unknown[] = []): { root: string; runs: string; runId: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'staffing-test-'))
  fs.cpSync(path.join(ROOT, 'bin'), path.join(root, 'bin'), { recursive: true })
  for (const f of ['company.json', 'capabilities.json']) fs.copyFileSync(path.join(ROOT, f), path.join(root, f))
  const runId = '2026-12-29-staffing-test-run'
  fs.mkdirSync(path.join(root, 'runs', runId), { recursive: true })
  fs.writeFileSync(path.join(root, 'runs', runId, 'army.json'), JSON.stringify({ runId, project: 'staffing test', phase: 'intake', agents, tasks: [], stats: { done: 0, total: 0 } }))
  return { root, runs: path.join(root, 'runs'), runId }
}

test('the real CLI takes every plan the screen accepts, and refuses the ones the screen refuses', async () => {
  const sb = sandboxRun()
  try {
    for (const n of [1, 2, 3, 4, 5]) {
      const agents = expand(recommend(n, cards), cards)
      const r = await cliDryRun(sb.root, sb.runs, sb.runId, { agents })
      assert.equal(r.ok, true, `pattern ${n}: CLI refused: ${r.message}`)
      assert.equal(r.agents, agents.length)
    }
    const cases: [string, (a: ReturnType<typeof expand>) => void][] = [
      ['model', (a) => { (a[2] as { model: string }).model = 'gpt-4' }],
      ['tier', (a) => { (a[2] as { role: string }).role = 'tech_head' }],
      ['designation', (a) => { a[2].designation = 'wizard' }],
      ['verifier skills', (a) => { a[1].skills = [] }],
      ['skill that does not resolve', (a) => { a[2].skills = ['no-such-skill-anywhere-zz'] }],
    ]
    for (const [name, patch] of cases) {
      const a = expand(recommend(2, cards), cards); patch(a)
      const r = await cliDryRun(sb.root, sb.runs, sb.runId, { agents: a })
      assert.equal(r.ok, false, `CLI took a plan with a bad ${name}`)
      if (name !== 'skill that does not resolve') assert.ok(validatePlan(a, ctx()).length > 0, `the screen took a plan the CLI refuses (${name}): ${r.message}`)
    }
    // The one place the screen is stricter than the CLI: plan --file takes a reportsTo that is not in the roster.
    const loose = expand(recommend(2, cards), cards); loose[2].reportsTo = 'nobody'
    assert.ok(validatePlan(loose, ctx()).length > 0)
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true })
  }
})

test('the plan file path comes from the run id only, and only for a run on disk', () => {
  const sb = sandboxRun()
  try {
    assert.equal(planFileFor(sb.root, sb.runs, sb.runId), path.join(sb.root, 'staffing', `${sb.runId}.plan.json`))
    for (const bad of ['../etc', '..', `${sb.runId}/../x`, '/etc/passwd', 'no-such-run', '', 'a b', '%2e%2e']) {
      assert.equal(planFileFor(sb.root, sb.runs, bad), null, `${bad} got a path`)
    }
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true })
  }
})

test('the save body: unknown fields are refused by name, like parseControlPatch', () => {
  const rows = recommend(2, cards).map(({ why: _w, ...r }) => r)
  const ok = parseSaveBody({ runId: 'r1', basis: { kind: 'pattern', pattern: 2 }, rows })
  assert.equal(ok.ok, true)
  for (const [body, re] of [
    [{ runId: 'r1', basis: { kind: 'roster' }, rows, path: '/tmp/x' }, /unknown field path/],
    [{ runId: 'r1', basis: { kind: 'roster' }, rows, file: 'x' }, /unknown field file/],
    [{ runId: '../../etc', basis: { kind: 'roster' }, rows }, /runId must be a run id/],
    [{ runId: 'r1', basis: { kind: 'pattern', pattern: 9 }, rows }, /basis must be/],
    [{ runId: 'r1', basis: { kind: 'roster', x: 1 }, rows }, /unknown field basis.x/],
    [{ runId: 'r1', basis: { kind: 'roster' }, rows: [{ ...rows[0], why: 'x' }] }, /unknown field rows\[0\].why/],
    [{ runId: 'r1', basis: { kind: 'roster' }, rows: [{ ...rows[0], count: 0 }] }, /count must be/],
    [{ runId: 'r1', basis: { kind: 'roster' }, rows: [{ ...rows[0], model: 'gpt' }] }, /model must be/],
    [{ runId: 'r1', basis: { kind: 'roster' }, rows, acceptWeakerVerifier: 'true' }, /JSON boolean/],
    [JSON.parse('{"runId":"r1","basis":{"kind":"roster"},"rows":[],"__proto__":{"x":1}}'), /unknown field __proto__|non-empty/],
  ] as [unknown, RegExp][]) {
    const r = parseSaveBody(body)
    assert.equal(r.ok, false, `${JSON.stringify(body).slice(0, 80)} was accepted`)
    if (!r.ok) assert.match(r.error, re)
  }
})

test('Rafiul\'s edits are marked row by row against the recommendation', () => {
  const base = recommend(2, cards)
  const rows: Row[] = base.map(({ why: _w, ...r }) => (r.key === 'staff' ? { ...r, count: 3, model: 'opus' } : r))
  rows.push({ key: 'qa-qa-analyst-and-tester', designation: 'qa-analyst-and-tester', tier: 'qa', count: 1, model: 'opus', reportsTo: 'commander', skills: ['doubt-driven-development'], department: null })
  assert.deepEqual(markRow(rows[0], base), { kind: 'same' })
  const m = markRow(rows[2], base)
  assert.equal(m.kind, 'changed')
  if (m.kind === 'changed') assert.deepEqual(m.fields.map((f) => `${f.field}:${f.from}->${f.to}`), ['count:2->3', 'model:sonnet->opus'])
  assert.deepEqual(markRow(rows[3], base), { kind: 'added' })
  const roster = rowsFromRoster([{ id: 'commander', role: 'commander', model: 'opus', reportsTo: null }, { id: 'staff-a', role: 'staff', model: 'sonnet', reportsTo: 'commander', department: 'engineering' }])
  assert.equal(roster[1].why, 'sonnet: on record in army.json for staff-a')
})

test('Job 4 check 5 (model): the cost line is the measured figure times headcount, or not measured; never a partial total', () => {
  const figs = [{ model: 'opus' as const, agents: 2, tokensMean: 100, usdMean: null, source: 's' }]
  const lines = costLines([{ model: 'opus' }, { model: 'opus' }, { model: 'sonnet' }], figs)
  assert.deepEqual(lines.map((l) => [l.model, l.headcount, l.tokens, l.usd]), [['opus', 2, 200, null], ['sonnet', 1, null, null]])
  assert.equal(costTotal(lines, 'tokens'), null)
  assert.equal(costTotal(lines.slice(0, 1), 'tokens'), 200)
  assert.equal(costTotal(lines, 'usd'), null)
})

test('per-model figures come from the real cost ledger through army state, each with its source', async () => {
  const figs = await modelFigures(ROOT, RUNS)
  for (const f of figs) {
    assert.ok(f.agents > 0 && typeof f.tokensMean === 'number')
    assert.match(f.source, /army state, costs\.json of /)
  }
  // No entry in any ledger today cites a price, so dollars stay not measured.
  const priced = fs.readdirSync(RUNS).flatMap((d) => {
    try { return (JSON.parse(fs.readFileSync(path.join(RUNS, d, 'costs.json'), 'utf8')).items as { usd: unknown; voided?: unknown }[]).filter((e) => typeof e.usd === 'number' && !e.voided) } catch { return [] }
  })
  if (!priced.length) assert.ok(figs.every((f) => f.usdMean === null))
})

test('the screen\'s save never starts a run: preparePlan + the CLI dry run leave run:list as it was', async () => {
  const before = execFileSync(process.execPath, [path.join(ROOT, 'bin', 'army.mjs'), 'run:list'], { encoding: 'utf8' })
  const sb = sandboxRun()
  try {
    const rows = recommend(2, cards).map(({ why: _w, ...r }) => r)
    const p = preparePlan({ runId: sb.runId, basis: { kind: 'pattern', pattern: 2 }, rows, acceptWeakerVerifier: false }, { cards, departments, roster: [], project: 'p', savedAt: 'now' })
    assert.equal(p.ok, true)
    if (p.ok) assert.equal((await cliDryRun(sb.root, sb.runs, sb.runId, p.plan)).ok, true)
    const armyAfter = JSON.parse(fs.readFileSync(path.join(sb.runs, sb.runId, 'army.json'), 'utf8'))
    assert.deepEqual(armyAfter.agents, [], 'the dry run touched the real army.json')
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true })
  }
  const after = execFileSync(process.execPath, [path.join(ROOT, 'bin', 'army.mjs'), 'run:list'], { encoding: 'utf8' })
  // Other agents may open throwaway runs meanwhile, so the check is: nothing this test did is a run.
  const ids = (t: string) => (JSON.parse(t) as { runId: string }[]).map((r) => r.runId)
  assert.ok(!ids(after).includes('2026-12-29-staffing-test-run'))
  assert.deepEqual(ids(before).filter((x) => !ids(after).includes(x)), [], 'a run disappeared')
})

// bin/plan-validate.mjs is the CLI's roster check (the plan command calls it, and the
// save runs that command on a sandbox copy). The screen's live check must refuse at
// least everything it refuses, so the Save button is never live on a plan the CLI refuses.
import { planRefusals } from '../../bin/plan-validate.mjs'
test('the screen refuses every roster bin/plan-validate.mjs refuses', () => {
  const base = expand(recommend(2, cards), cards)
  const muts: ((a: ReturnType<typeof expand>) => void)[] = [
    (a) => { a[2].reportsTo = 'nobody' },
    (a) => { a[1].reportsTo = 'staff'; },
    (a) => { a[3].reportsTo = a[3].id },
    (a) => { a[3].id = a[2].id },
    (a) => { (a[2] as { role: string }).role = 'boss' },
    (a) => { (a[2] as { model: string }).model = 'gpt' },
  ]
  for (const m of muts) {
    const a = structuredClone(base); m(a)
    assert.ok(planRefusals(a).length > 0, `the CLI check missed ${JSON.stringify(a.map((x) => [x.id, x.reportsTo]))}`)
    assert.ok(validatePlan(a, ctx()).length > 0, 'the screen took a roster the CLI refuses')
  }
  assert.deepEqual(planRefusals(base), [])
})

import { PLAN_PHASES as CLI_PHASES, phaseRefusal } from '../../bin/plan-validate.mjs'
import { PLAN_PHASES } from '../components/staffing/model.ts'
test('a run outside the allowed phases: the screen refuses the save exactly where plan --file does', () => {
  assert.deepEqual(PLAN_PHASES, CLI_PHASES)
  const a = expand(recommend(2, cards), cards)
  for (const phase of ['running', 'verify', 'report', 'done', 'stopped', 'wave-2', 'Running', 'intake ', 'unknown']) {
    assert.ok(phaseRefusal(phase), `CLI let ${phase} through`)
    assert.ok(validatePlan(a, { ...ctx(), phase }).some((e) => /army hire.*army task/.test(e)), `screen let ${phase} through`)
  }
  for (const phase of [...CLI_PHASES, undefined]) {
    assert.equal(phaseRefusal(phase), null)
    assert.deepEqual(validatePlan(a, { ...ctx(), phase }), [], `screen refused ${phase}`)
  }
})

import { liveWork as cliLiveWork, LIVE_AGENT_STATES as CLI_LA, LIVE_TASK_STATES as CLI_LT } from '../../bin/plan-validate.mjs'
import { liveWork, LIVE_AGENT_STATES, LIVE_TASK_STATES } from '../components/staffing/model.ts'
test('live work: the screen reads it as the CLI does, and refuses the save on an awaiting-go run with work in flight', () => {
  assert.deepEqual(LIVE_AGENT_STATES, CLI_LA)
  assert.deepEqual(LIVE_TASK_STATES, CLI_LT)
  const runs = [
    { agents: [{ id: 'staff-a', role: 'staff', state: 'working' }], tasks: [] },
    { agents: [{ id: 'commander', role: 'commander', state: 'working' }, { id: 'supervisor', role: 'staff', state: 'blocked' }], tasks: [{ id: 't', state: 'review' }] },
    { agents: [{ id: 'x', role: 'staff', state: 'done' }, { id: 'y', role: 'qa', state: 'idle' }], tasks: [{ id: 't', state: 'todo' }] },
  ]
  for (const r of runs) assert.deepEqual(liveWork(r), cliLiveWork(r))
  const a = expand(recommend(2, cards), cards)
  assert.ok(validatePlan(a, { ...ctx(), phase: 'awaiting-go', live: runs[0] }).some((e) => /live work.*staff-a \(working\).*army hire.*army task/.test(e)))
  assert.ok(validatePlan(a, { ...ctx(), phase: 'awaiting-go', live: runs[1] }).some((e) => /(open tasks|tasks worked on): t \(review\)/.test(e)))
  assert.deepEqual(validatePlan(a, { ...ctx(), phase: 'awaiting-go', live: runs[2] }), [])
  const p = preparePlan({ runId: 'r', basis: { kind: 'pattern', pattern: 2 }, rows: recommend(2, cards).map(({ why: _w, ...r }) => r), acceptWeakerVerifier: false },
    { cards, departments, roster: [{ id: 'staff-z', role: 'staff', reportsTo: null, state: 'working' } as never], tasks: [], phase: 'awaiting-go', project: 'p', savedAt: 'now' })
  assert.equal(p.ok, false)
})

import { workOnRecord as cliWork } from '../../bin/plan-validate.mjs'
import { workOnRecord } from '../components/staffing/model.ts'
test('work on record: the screen reads it as the CLI does, and refuses the save on a run with a finished report or a done task', () => {
  const runs = [
    { agents: [{ id: 'staff-a', role: 'staff', state: 'done', reports: [{ verdict: 'submitted' }] }], tasks: [{ id: 't1', state: 'todo' }] },
    { agents: [{ id: 'staff-a', role: 'staff', state: 'idle', reports: [] }], tasks: [{ id: 't1', state: 'done', evidence: 'node --test -> 5 pass' }] },
    { agents: [{ id: 'staff-a', role: 'staff', state: 'idle', reports: [] }], tasks: [{ id: 't1', state: 'todo' }] },
  ]
  for (const r of runs) assert.deepEqual(workOnRecord(r), cliWork(r))
  const a = expand(recommend(2, cards), cards)
  assert.ok(validatePlan(a, { ...ctx(), phase: 'awaiting-go', live: runs[0] }).some((e) => /work on record \(reports by staff-a.*army hire.*army task/.test(e)))
  assert.ok(validatePlan(a, { ...ctx(), phase: 'awaiting-go', live: runs[1] }).some((e) => /tasks worked on: t1 \(done, evidence\)/.test(e)))
  assert.deepEqual(validatePlan(a, { ...ctx(), phase: 'awaiting-go', live: runs[2] }), [])
})

// s-form. The CLI refuses a plan with a row that has no role card, because a role's
// expertise is found from its card (designationRefusal in bin/army.mjs). The form took
// such a row, so the refusal arrived only after Save.
test('a row with no role card is refused by the form and by the CLI, in every tier; the supervisor is the one exemption', async () => {
  const complete = () => expand(recommend(4, cards), cards)   // the pattern that has all five tiers
  const without = (tier: string, department?: string) => {
    const agents = complete()
    const a = agents.find((x) => x.role === tier)!
    delete a.designation
    if (department) a.department = department
    return { agents, id: a.id }
  }
  const supervisor = (id: string) => [...complete(), { id, name: 'Supervisor', role: 'qa' as const, model: 'opus' as const, title: 'Watches the run', reportsTo: 'commander', department: 'operations', skills: ['doubt-driven-development'], tasks: [] }]
  const sb = sandboxRun()
  const cli = (agents: unknown) => cliDryRun(sb.root, sb.runs, sb.runId, { agents })
  try {
    for (const [name, agents] of [['a complete plan', complete()], ['a supervisor with no card', supervisor('supervisor')]] as const) {
      assert.deepEqual(validatePlan(agents, ctx()), [], `the form refused ${name}`)
      const r = await cli(agents)
      assert.equal(r.ok, true, `the CLI refused ${name}: ${r.message}`)
    }

    const refused = TIERS.flatMap((tier) => [
      { name: `${tier}, department only`, ...without(tier, 'engineering') },
      { name: `${tier}, nothing`, ...without(tier) },
    ])
    // Only the id "supervisor" is exempt, so a second one is refused like anybody else.
    refused.push({ name: 'supervisor-2', agents: supervisor('supervisor-2'), id: 'supervisor-2' })
    assert.equal(refused.length, 11)
    for (const { name, agents, id } of refused) {
      const said = validatePlan(agents, ctx()).filter((e) => e.includes('no role card'))
      assert.equal(said.length, 1, `the form took ${name}`)
      assert.match(said[0], new RegExp(`^"${id}" has no role card`))
      const r = await cli(agents)
      assert.equal(r.ok, false, `the CLI took ${name}`)
      assert.match(r.message, /no designation|department/, name)
    }
  } finally {
    fs.rmSync(sb.root, { recursive: true, force: true })
  }
})
