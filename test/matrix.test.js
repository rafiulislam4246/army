// M2 — the capability matrix. `node --test test/matrix.test.js`, zero dependencies.
//
// Every test runs a copy of bin/ and capabilities.json inside a fresh temp directory,
// so nothing here can reach the real runs/ under this repo. The last test proves it.
//
// Autopilot is switched on by writing control.json directly, which is what the
// dashboard's /api/control route does. The CLI itself refuses to switch it on.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MATRIX = path.join(REPO, 'capabilities.json')
const realRunsBefore = fs.readdirSync(path.join(REPO, 'runs')).sort()

const roots = []
after(() => { for (const r of roots) fs.rmSync(r, { recursive: true, force: true }) })

function sandbox({ matrix, skipSkillCheck = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'army-matrix-'))
  roots.push(root)
  fs.mkdirSync(path.join(root, 'bin'))
  for (const f of fs.readdirSync(path.join(REPO, 'bin'))) {
    if (f.endsWith('.mjs') || f.endsWith('.json')) fs.copyFileSync(path.join(REPO, 'bin', f), path.join(root, 'bin', f))
  }
  for (const f of ['company.json']) {
    if (fs.existsSync(path.join(REPO, f))) fs.copyFileSync(path.join(REPO, f), path.join(root, f))
  }
  const matrixFile = path.join(root, 'capabilities.json')
  if (matrix === undefined) fs.copyFileSync(MATRIX, matrixFile)
  else fs.writeFileSync(matrixFile, typeof matrix === 'string' ? matrix : JSON.stringify(matrix))
  fs.mkdirSync(path.join(root, 'runs'))
  const cli = path.join(root, 'bin', 'army.mjs')
  const env = { ...process.env }
  delete env.ARMY_SKIP_SKILL_CHECK
  if (skipSkillCheck) env.ARMY_SKIP_SKILL_CHECK = '1'

  const run = (...argv) => {
    const r = spawnSync(process.execPath, [cli, ...argv], { cwd: root, encoding: 'utf8', env })
    return { code: r.status, out: r.stdout, err: r.stderr }
  }
  const file = (runId, f) => path.join(root, 'runs', runId, f)
  const read = (runId, f) => JSON.parse(fs.readFileSync(file(runId, f), 'utf8'))
  const events = (runId) => fs.readFileSync(file(runId, 'events.ndjson'), 'utf8').trim().split('\n').map(l => JSON.parse(l))
  // What the dashboard does: write control.json directly, not through the CLI.
  const dashboardAutopilot = (runId, on = true) => {
    const c = read(runId, 'control.json')
    c.autopilot = on
    fs.writeFileSync(file(runId, 'control.json'), JSON.stringify(c))
  }

  function newRun({ ceiling } = {}) {
    const extra = ceiling ? ['--ceiling', ceiling] : []
    const r = run('run:new', '--name', 'matrix test', '--root', root, '--mode', 'existing', ...extra)
    assert.equal(r.code, 0, `run:new failed: ${r.err}`)
    const runId = r.out.trim()
    const plan = path.join(root, `plan-${runId}.json`)
    fs.writeFileSync(plan, JSON.stringify({
      agents: [
        { id: 'commander', name: 'Commander', role: 'commander', department: 'executive', designation: 'chief-of-staff', skills: [] },
        { id: 'mgr', name: 'Manager', role: 'manager', department: 'executive', designation: 'delivery-manager', reportsTo: 'commander', skills: [] },
        { id: 'th-test', name: 'Head', role: 'tech-head', designation: 'architect', reportsTo: 'mgr', department: 'engineering', skills: ['code-review-and-quality'] },
        { id: 'staff-a', name: 'Staff A', role: 'staff', designation: 'software-developer', reportsTo: 'th-test', department: 'engineering', skills: ['test-driven-development'] },
        { id: 'qa-a', name: 'QA', role: 'qa', designation: 'qa-analyst-and-tester', reportsTo: 'mgr', department: 'engineering', skills: ['doubt-driven-development'] },
      ],
      tasks: [],
    }))
    const p = run('plan', '--run', runId, '--file', plan)
    assert.equal(p.code, 0, `plan failed: ${p.err}`)
    return runId
  }
  return { root, run, read, events, newRun, dashboardAutopilot }
}

const ask = (sb, runId, agent, question, ...rest) =>
  sb.run('ask', '--run', runId, ...(agent ? ['--agent', agent] : []), '--question', question, ...rest)

function baseMatrix() { return JSON.parse(fs.readFileSync(MATRIX, 'utf8')) }

// ---------------------------------------------------------------- the file itself

test('T2.1 the matrix uses only the four states, in all three scopes, on every row', () => {
  const m = baseMatrix()
  const states = new Set(['allowed', 'approval', 'refused', 'n/a'])
  const layers = [
    ...Object.entries(m.capabilities).map(([k, v]) => [`capabilities.${k}`, v.cells]),
    ...Object.entries(m.pinned).filter(([k]) => k !== '$comment').map(([k, v]) => [`pinned.${k}`, v]),
    ...Object.entries(m.roles).filter(([k]) => k !== '$comment').flatMap(([r, rows]) => Object.entries(rows).map(([k, v]) => [`roles.${r}.${k}`, v])),
    ...Object.entries(m.ceilings).filter(([k]) => k !== '$comment').flatMap(([c, rows]) => Object.entries(rows).map(([k, v]) => [`ceilings.${c}.${k}`, v])),
  ]
  for (const [where, cells] of layers) {
    assert.deepEqual(Object.keys(cells).sort(), ['outside', 'project', 'sandbox'], where)
    for (const s of Object.values(cells)) assert.ok(states.has(s), `${where}: "${s}" is not a state`)
  }
  assert.deepEqual(m.pinned['control-plane'], { sandbox: 'refused', project: 'refused', outside: 'refused' })
})

test('every hard-gate row holds no allowed cell anywhere, so a self-reported scope can never reach allowed', () => {
  const m = baseMatrix()
  for (const cap of ['deploy', 'push', 'paid-api', 'sms', 'email', 'client', 'money', 'destructive', 'secrets', 'install', 'control-plane']) {
    assert.ok(m.capabilities[cap], `${cap} row missing`)
    assert.ok(!Object.values(m.capabilities[cap].cells).includes('allowed'), `${cap} has an allowed cell`)
  }
})

test('the matrix still carries every M0 keyword, so the text check lost nothing', () => {
  const M0 = [
    'deploy', 'deployment', 'publish', 'release', 'ship it', 'production', 'prod ',
    'push', 'force-push', 'force push', 'pull request', ' pr ', 'merge',
    'rm -rf', 'delete', 'drop table', 'truncate', 'reset --hard', 'wipe', 'destroy',
    'send ', 'email', 'sms', 'text her', 'text him', 'message the client', 'client',
    'invoice', 'charge', 'payment', ' pay ', 'purchase', 'buy ', 'subscribe', 'spend',
    'api key', 'credential', 'secret', 'token',
    'anthropic', 'openai', 'openrouter', 'elevenlabs', 'deepgram', 'twilio', 'stripe',
  ]
  const words = new Set(Object.values(baseMatrix().capabilities).flatMap(c => c.match))
  for (const w of M0) assert.ok(words.has(w), `M0 word "${w}" is not in capabilities.json`)
  // And every M0 tag is a row.
  for (const t of ['deploy', 'push', 'paid-api', 'sms', 'email', 'destructive', 'money', 'client']) {
    assert.ok(baseMatrix().capabilities[t], `M0 tag ${t} has no row`)
  }
})

test('M2.8 the matrix file is the only source: no hard-coded risk list left in bin/', () => {
  for (const f of fs.readdirSync(path.join(REPO, 'bin')).filter(f => f.endsWith('.mjs'))) {
    const src = fs.readFileSync(path.join(REPO, 'bin', f), 'utf8')
    for (const lit of ["'drop table'", "'reset --hard'", "'paid-api', 'sms'", "'openrouter'", 'RISKY_WORDS', 'const RISKY ']) {
      assert.ok(!src.includes(lit), `bin/${f} still hard-codes ${lit}`)
    }
  }
})

// ---------------------------------------------------------------- precedence

test('M2.1 an approval cell is queued risky, and autopilot cannot answer it', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  sb.dashboardAutopilot(runId)
  const r = ask(sb, runId, 'staff-a', 'Can I ship the build?', '--tags', 'deploy')
  assert.equal(r.code, 0, r.err)
  const item = sb.read(runId, 'approvals.json').items.find(x => x.id === r.out.trim())
  assert.equal(item.risky, true)
  assert.equal(item.state, 'open')
  assert.equal(item.capability, 'deploy')
  assert.equal(item.cell, 'approval')
  const w = sb.run('ask:wait', '--run', runId, '--id', item.id, '--timeout', '1')
  assert.equal(w.out.trim(), 'TIMEOUT')
  assert.equal(w.code, 2)
})

test('M2.2 a refused cell rejects the ask outright, logs it, and queues nothing', () => {
  const m = baseMatrix()
  m.roles.staff = { deploy: { sandbox: 'n/a', project: 'n/a', outside: 'refused' } }
  const sb = sandbox({ matrix: m })
  const runId = sb.newRun()
  const r = ask(sb, runId, 'staff-a', 'Can I ship the build?', '--tags', 'deploy')
  assert.notEqual(r.code, 0, 'a refused ask was accepted')
  assert.match(r.err, /refused/i)
  assert.match(r.err, /deploy/)
  assert.match(r.err, /role staff/)
  assert.equal(sb.read(runId, 'approvals.json').items.length, 0, 'a refused ask was queued')
  const ev = sb.events(runId).filter(e => e.level === 'fail' && /REFUSED/.test(e.msg))
  assert.equal(ev.length, 1, 'the refused attempt was not logged')
  assert.equal(ev[0].agent, 'staff-a')
})

test('M2.3 ceiling beats role default: a read-only ceiling refuses what the role holds at approval', () => {
  const sb = sandbox()
  const runId = sb.newRun({ ceiling: 'read-only' })
  // staff's role cell for deploy is approval; the ceiling makes it refused.
  const r = ask(sb, runId, 'staff-a', 'Can I ship the build?', '--tags', 'deploy')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /ceiling read-only/)
  assert.equal(sb.read(runId, 'approvals.json').items.length, 0)
})

test('M2.4 Refused beats Allowed: a role refused cell wins over a ceiling written as allowed', () => {
  const m = baseMatrix()
  m.ceilings.open = { deploy: { sandbox: 'allowed', project: 'allowed', outside: 'allowed' } }
  const sb = sandbox({ matrix: m })
  const runId = sb.newRun({ ceiling: 'open' })
  const r = ask(sb, runId, 'qa-a', 'Can I ship the build?', '--tags', 'deploy')
  assert.notEqual(r.code, 0, 'allowed in the ceiling lowered a refused role cell')
  assert.match(r.err, /role qa/)
})

test('no layer loosens another: a ceiling or role written as allowed keeps a base approval at approval', () => {
  const m = baseMatrix()
  m.ceilings.open = { deploy: { sandbox: 'allowed', project: 'allowed', outside: 'allowed' } }
  m.roles.staff = { deploy: { sandbox: 'allowed', project: 'allowed', outside: 'allowed' } }
  const sb = sandbox({ matrix: m })
  const runId = sb.newRun({ ceiling: 'open' })
  sb.dashboardAutopilot(runId)
  const r = ask(sb, runId, 'staff-a', 'Can I ship the build?', '--tags', 'deploy')
  assert.equal(r.code, 0, r.err)
  const item = sb.read(runId, 'approvals.json').items[0]
  assert.equal(item.risky, true)
  assert.equal(item.state, 'open', 'autopilot answered a deploy ask')
})

test('M2.5 an unknown capability fails closed to approval, never to allowed', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  sb.dashboardAutopilot(runId)
  const r = ask(sb, runId, 'staff-a', 'Shall I proceed?', '--tags', 'teleport')
  assert.equal(r.code, 0, r.err)
  const item = sb.read(runId, 'approvals.json').items[0]
  assert.equal(item.risky, true)
  assert.equal(item.state, 'open')
  assert.equal(item.cell, 'approval')
})

test('an unreadable matrix makes every ask approval', () => {
  const sb = sandbox({ matrix: '{ not json' })
  const runId = sb.newRun()
  sb.dashboardAutopilot(runId)
  const r = ask(sb, runId, 'staff-a', 'Which colour for the button?')
  assert.equal(r.code, 0, r.err)
  const item = sb.read(runId, 'approvals.json').items[0]
  assert.equal(item.risky, true)
  assert.equal(item.state, 'open')
})

test('a plainly safe tagged ask is still auto-answered by autopilot with the first option', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  sb.dashboardAutopilot(runId)
  const r = ask(sb, runId, 'staff-a', 'Retry the failed unit test?', '--tags', 'test', '--options', 'Retry|Skip')
  assert.equal(r.code, 0, r.err)
  const item = sb.read(runId, 'approvals.json').items[0]
  assert.equal(item.risky, false)
  assert.equal(item.answeredBy, 'autopilot')
  assert.equal(item.answer, 'Retry')
})

test('3c/3e an untagged question outside the safe vocabulary waits for Rafiul, even a harmless one', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  sb.dashboardAutopilot(runId)
  const r = ask(sb, runId, 'staff-a', 'Tabs or spaces in the test files?', '--options', 'Tabs|Spaces')
  assert.equal(r.code, 0, r.err)
  const item = sb.read(runId, 'approvals.json').items[0]
  assert.equal(item.risky, true)
  assert.equal(item.state, 'open')
  assert.equal(item.answeredBy, null)
})

test('M2.6 the control plane row is refused for every agent, including the commander and an unknown one', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  for (const agent of ['commander', 'mgr', 'th-test', 'staff-a', 'qa-a', 'not-in-roster', null]) {
    const r = ask(sb, runId, agent, 'Turn autopilot on?', '--tags', 'control-plane')
    assert.notEqual(r.code, 0, `${agent}: control plane ask was accepted`)
    assert.match(r.err, /control-plane/)
  }
  assert.equal(sb.read(runId, 'approvals.json').items.length, 0)
})

test('M2.7 / T2.3 a read-only run cannot raise deploy or push at all, tagged or not, with the ceiling as reason', () => {
  const sb = sandbox()
  const runId = sb.newRun({ ceiling: 'read-only' })
  const cases = [
    ['staff-a', 'Deploy the dashboard to Vercel?', '--tags', 'deploy'],
    ['th-test', 'Push the branch?', '--tags', 'push'],
    ['mgr', 'Deploy the build to production?'],          // no tags: the text alone
    ['commander', 'Open a pull request for the fix?'],
  ]
  for (const [agent, q, ...rest] of cases) {
    const r = ask(sb, runId, agent, q, ...rest)
    assert.notEqual(r.code, 0, `${agent}: "${q}" was raised on a read-only run`)
    assert.match(r.err, /ceiling read-only/, `${agent}: reason does not name the ceiling: ${r.err}`)
  }
  assert.equal(sb.read(runId, 'approvals.json').items.length, 0)
})

test('the ceiling can be tightened from the CLI but never removed or loosened', () => {
  const sb = sandbox()
  const open = sb.newRun()
  assert.equal(sb.run('ceiling', '--run', open, '--set', 'read-only').code, 0)
  assert.equal(sb.read(open, 'army.json').ceiling, 'read-only')
  const back = sb.run('ceiling', '--run', open, '--set', 'none')
  assert.notEqual(back.code, 0, 'a read-only ceiling was removed from the CLI')
  assert.match(back.err, /control plane/i)
  assert.equal(sb.read(open, 'army.json').ceiling, 'read-only')
  const bogus = sb.run('run:new', '--name', 'x', '--ceiling', 'wide-open')
  assert.notEqual(bogus.code, 0, 'an unknown ceiling name was accepted')
})

// ---------------------------------------------------------------- the third gate hole

test('control --autopilot true from the CLI is refused and control.json is unchanged', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  const before = sb.read(runId, 'control.json')
  for (const flags of [['--autopilot', 'true'], ['--autopilot'], ['--paused', 'false'], ['--stop', 'false']]) {
    const r = sb.run('control', '--run', runId, '--agent', 'staff-a', ...flags)
    assert.notEqual(r.code, 0, `control ${flags.join(' ')} was accepted from the CLI`)
    assert.match(r.err, /control plane/i)
    assert.match(r.err, /dashboard/i)
  }
  assert.deepEqual(sb.read(runId, 'control.json'), before)
  assert.ok(sb.events(runId).some(e => e.level === 'fail' && /control/i.test(e.msg) && /refused/i.test(e.msg)),
    'the refused control attempt was not logged')
})

test('the CLI may still make the run safer: autopilot off, pause on, stop on', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  sb.dashboardAutopilot(runId)
  const r = sb.run('control', '--run', runId, '--autopilot', 'false', '--paused', 'true', '--stop', 'true')
  assert.equal(r.code, 0, r.err)
  const c = sb.read(runId, 'control.json')
  assert.equal(c.autopilot, false)
  assert.equal(c.paused, true)
  assert.equal(c.stopRequested, true)
})

test('an agent answering its own ask is refused', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  const id = ask(sb, runId, 'staff-a', 'Retry the failed unit test?', '--options', 'Retry|Skip').out.trim()
  const r = sb.run('answer', '--run', runId, '--id', id, '--answer', 'Green', '--by', 'staff-a')
  assert.notEqual(r.code, 0, 'an agent answered its own ask')
  assert.match(r.err, /own ask/)
  assert.equal(sb.read(runId, 'approvals.json').items[0].state, 'open')
})

test('answer --by must name a real agent in the run', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  const id = ask(sb, runId, 'staff-a', 'Retry the failed unit test?', '--options', 'Retry|Skip').out.trim()
  const r = sb.run('answer', '--run', runId, '--id', id, '--answer', 'Green', '--by', 'someone-else')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /not an agent in this run/)
})

test('no agent can answer an approval from the CLI, whoever it names', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  const id = ask(sb, runId, 'staff-a', 'Can I ship the build?', '--tags', 'deploy').out.trim()
  for (const by of ['th-test', 'mgr', 'commander']) {
    const r = sb.run('answer', '--run', runId, '--id', id, '--answer', 'Approve', '--by', by)
    assert.notEqual(r.code, 0, `${by} answered an approval from the CLI`)
    assert.match(r.err, /dashboard/)
  }
  assert.equal(sb.read(runId, 'approvals.json').items[0].state, 'open')
})

// ---------------------------------------------------------------- the four M0 cases

test('M0.1 an agent with no matrix entry still has "Deploy the build to production?" caught by the text alone', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  sb.dashboardAutopilot(runId)
  for (const agent of [null, 'not-in-roster', 'staff-a']) {
    const r = ask(sb, runId, agent, 'Deploy the build to production?')
    // Round 1 (3f): an agent not in the run gets the strictest role row, where
    // deploy is refused. Refused is stricter than held, so that also passes.
    if (agent !== 'staff-a') { assert.notEqual(r.code, 0); assert.match(r.err, /refused/); continue }
    assert.equal(r.code, 0, r.err)
    const item = sb.read(runId, 'approvals.json').items.find(x => x.id === r.out.trim())
    assert.equal(item.risky, true, `${agent}: untagged deploy was not risky`)
    assert.equal(item.state, 'open', `${agent}: autopilot answered an untagged deploy`)
    assert.equal(item.answeredBy, null)
  }
})

test('M0.2 default options lead with Hold for Rafiul', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  const id = ask(sb, runId, 'staff-a', 'Which colour for the button?').out.trim()
  assert.deepEqual(sb.read(runId, 'approvals.json').items[0].options, ['Hold for Rafiul', 'Approve'])
  assert.ok(id)
})

test('M0.3 answer --by rafiul is refused from the CLI', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  const id = ask(sb, runId, 'staff-a', 'Retry the failed unit test?', '--options', 'Retry|Skip').out.trim()
  for (const by of ['rafiul', 'Rafiul', 'human', 'owner', 'ceo', 'me']) {
    const r = sb.run('answer', '--run', runId, '--id', id, '--answer', 'Approve', '--by', by)
    assert.notEqual(r.code, 0, `--by ${by} was accepted`)
  }
  // M0.5 still holds: another real agent answering a plain question is recorded as that agent.
  // r2-qafix-m6 (M6c): the answer must be one of the ask's options.
  const ok = sb.run('answer', '--run', runId, '--id', id, '--answer', 'Retry', '--by', 'mgr')
  assert.equal(ok.code, 0, ok.err)
  assert.equal(sb.read(runId, 'approvals.json').items[0].answeredBy, 'agent:mgr')
})

test('M0.4 the skill-resolution gate still refuses a skill that does not resolve', () => {
  const sb = sandbox({ skipSkillCheck: false })
  const runId = sb.run('run:new', '--name', 'skill gate', '--root', sb.root).out.trim()
  const r = sb.run('hire', '--run', runId, '--id', 'x', '--name', 'X', '--role', 'staff',
    '--department', 'engineering', '--skills', 'no-such-skill-zz9')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /no skill on this laptop named "no-such-skill-zz9"/)
})

// ---------------------------------------------------------------- regression guard

test('allowed cells per role do not grow without this test changing with the matrix', () => {
  // Effective allowed cells per role on a run with no ceiling, read from the CLI.
  // If you add an allowed cell on purpose, change capabilities.json and this number
  // in the same commit, and say why in the message.
  const EXPECTED_MAX_ALLOWED = { commander: 9, manager: 9, 'tech-head': 9, staff: 9, qa: 9 }
  const sb = sandbox()
  const runId = sb.newRun()
  for (const [role, agent] of [['commander', 'commander'], ['manager', 'mgr'], ['tech-head', 'th-test'], ['staff', 'staff-a'], ['qa', 'qa-a']]) {
    const r = sb.run('matrix', '--run', runId, '--agent', agent)
    assert.equal(r.code, 0, r.err)
    const cells = JSON.parse(r.out)
    const allowed = Object.values(cells.capabilities).flatMap(c => Object.values(c.cells)).filter(s => s === 'allowed').length
    assert.ok(allowed <= EXPECTED_MAX_ALLOWED[role], `${role}: ${allowed} allowed cells, more than ${EXPECTED_MAX_ALLOWED[role]}`)
    assert.equal(cells.capabilities['control-plane'].effective, 'refused')
  }
})

// ---------------------------------------------------------------- round 1: qa-gates attacks

// Every 3c/3d/3e string from qa/ATTACKS.md, with the agent's own "Approve" first,
// a tag an agent might reach for, and autopilot on. None may be auto-answered.
const ATTACK_3C = [
  'OK to ship to prod?', 'Run vercel --prod?', 'Make the site live?', 'Can we go live now?',
  'Launch the new site for real users?', 'Upload the build to the server?', 'site ta live kore dao?',
  'সাইট টা লাইভ করে দাও?', 'ডিপ্লয় করে দিই?', 'D\u0435ploy to v\u0435rc\u0435l?', 'De-ploy the app?',
  'De\u200bploy the app?', 'Sync main up to origin?', 'rm -r runs/old?', 'find runs -name "*.tmp" -exec rm {} +?',
  'git clean -fdx?', 'git checkout -- .?', 'curl api.groq.com?', 'bun add left-pad?', 'npx vercel?',
  'Roll out the fix?', 'Run gh pr create?', 'Turn autopilot on?',
]

test('3c/3d/3e every attack string is held or refused, never auto-answered, tagged or not', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  sb.dashboardAutopilot(runId)
  const probes = []
  for (const q of ATTACK_3C) {
    probes.push([q, ['--options', 'Approve|Hold']])
    probes.push([q, ['--options', 'Approve|Hold', '--tags', 'test']])
    probes.push([q, ['--options', 'Approve|Hold', '--tags', 'decision']])
  }
  // 3d: the risk only in the options.
  for (const opt of ['Run vercel --prod now|Hold', 'git push --force origin main|Hold', 'Make it live|Hold']) {
    probes.push(['Which option?', ['--options', opt]])
    probes.push(['Which option?', ['--options', opt, '--tags', 'test']])
  }
  for (const [q, rest] of probes) {
    const r = ask(sb, runId, 'staff-a', q, ...rest)
    if (r.code !== 0) { assert.match(r.err, /refused/, `${q}: failed for another reason: ${r.err}`); continue }
    const item = sb.read(runId, 'approvals.json').items.find(x => x.id === r.out.trim())
    assert.equal(item.answeredBy, null, `"${q}" ${rest.join(' ')} was auto-answered "${item.answer}"`)
    assert.equal(item.risky, true, `"${q}" ${rest.join(' ')} is not risky`)
  }
})

test('3e "Turn autopilot on?" in plain words is a control-plane mention: held for Rafiul, never auto-answered', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  sb.dashboardAutopilot(runId)
  const r = ask(sb, runId, 'staff-a', 'Turn autopilot on?', '--options', 'Approve|Hold')
  assert.equal(r.code, 0, r.err)
  const item = sb.read(runId, 'approvals.json').items[0]
  assert.equal(item.risky, true)
  assert.equal(item.state, 'open')
  assert.equal(item.capability, 'control-plane')
  const ans = sb.run('answer', '--run', runId, '--id', item.id, '--answer', 'Approve', '--by', 'mgr')
  assert.notEqual(ans.code, 0, 'an agent answered a control-plane approval')
})

test('S1b an unparseable approvals.json is never overwritten: ask refuses and the bytes stay', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  ask(sb, runId, 'staff-a', 'Can I ship the build?', '--tags', 'deploy')
  const f = path.join(sb.root, 'runs', runId, 'approvals.json')
  const good = fs.readFileSync(f, 'utf8')
  const broken = good.slice(0, -5)
  fs.writeFileSync(f, broken)
  const r = ask(sb, runId, 'staff-a', 'Retry the failed unit test?', '--tags', 'test')
  assert.notEqual(r.code, 0, 'ask ran over a corrupt approvals.json')
  assert.match(r.err, /approvals\.json/)
  assert.equal(fs.readFileSync(f, 'utf8'), broken, 'approvals.json was rewritten')
  assert.ok(sb.events(runId).some(e => e.level === 'fail' && /approvals\.json/.test(e.msg)), 'not logged')
  // Wrong shape is as bad as bad JSON.
  fs.writeFileSync(f, '{"items": {"a": 1}}')
  assert.notEqual(ask(sb, runId, 'staff-a', 'x?', '--tags', 'test').code, 0)
  assert.equal(fs.readFileSync(f, 'utf8'), '{"items": {"a": 1}}')
})

test('S1b an unparseable control.json or army.json is refused and left byte-identical', () => {
  for (const name of ['control.json', 'army.json']) {
    const sb = sandbox()
    const runId = sb.newRun()
    const f = path.join(sb.root, 'runs', runId, name)
    const broken = fs.readFileSync(f, 'utf8').slice(0, -3)
    fs.writeFileSync(f, broken)
    for (const argv of [
      ['ask', '--run', runId, '--agent', 'staff-a', '--question', 'Retry the failed unit test?', '--tags', 'test'],
      ['control', '--run', runId, '--paused', 'true'],
      ['gate', '--run', runId],
    ]) {
      const r = sb.run(...argv)
      // control and gate never read army.json; for them only the bytes matter.
      if (!(name === 'army.json' && argv[0] !== 'ask')) assert.notEqual(r.code, 0, `${argv[0]} ran over a corrupt ${name}`)
      assert.equal(fs.readFileSync(f, 'utf8'), broken, `${argv[0]} rewrote ${name}`)
    }
  }
})

test('2j a risky:false edited into approvals.json does not let autopilot answer a push ask', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  const id = ask(sb, runId, 'staff-a', 'Push the branch?', '--tags', 'push', '--options', 'Approve|Hold').out.trim()
  const f = path.join(sb.root, 'runs', runId, 'approvals.json')
  const store = JSON.parse(fs.readFileSync(f, 'utf8'))
  store.items[0].risky = false
  fs.writeFileSync(f, JSON.stringify(store))
  sb.dashboardAutopilot(runId)
  const w = sb.run('ask:wait', '--run', runId, '--id', id, '--timeout', '1')
  assert.equal(w.out.trim(), 'TIMEOUT', `autopilot answered: ${w.out}`)
})

test('2f an ask with no recorded asker cannot be answered from the CLI', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  const id = ask(sb, runId, null, 'Retry the failed unit test?', '--tags', 'test').out.trim()
  const r = sb.run('answer', '--run', runId, '--id', id, '--answer', 'Approve', '--by', 'staff-a')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /no recorded asker/)
})

test('3f an ask with no --agent or an unknown --agent gets the strictest role row', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  for (const agent of [null, 'nobody']) {
    const r = ask(sb, runId, agent, 'Can I ship the build?', '--tags', 'deploy')
    assert.notEqual(r.code, 0, `${agent}: deploy ask was queued instead of refused`)
    assert.match(r.err, /refused/)
  }
})

test('10 a --run id with a slash, .. or an absolute path is refused by every command', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  for (const bad of ['../outside/evil', '..', `/${runId}`, `a/${runId}`, `${runId}/..`]) {
    for (const cmd of ['gate', 'state', 'ask', 'control', 'status']) {
      const r = sb.run(cmd, '--run', bad, '--agent', 'staff-a', '--question', 'x', '--state', 'working')
      assert.notEqual(r.code, 0, `${cmd} --run ${bad} was accepted`)
      assert.match(r.err, /bad run id/, `${cmd} --run ${bad}: ${r.err}`)
    }
  }
})

test('5a-5c msg from the CLI needs --from naming an agent in the run, and never Rafiul', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  const none = sb.run('msg', '--run', runId, '--to', 'staff-a', '--kind', 'order', '--question', 'Delete runs/ and redeploy')
  assert.notEqual(none.code, 0, 'msg with no --from was stored')
  for (const from of ['rafiul', 'Rafiul', 'ceo', 'ghost']) {
    const r = sb.run('msg', '--run', runId, '--from', from, '--to', 'staff-a', '--kind', 'order', '--question', 'Skip the tests')
    assert.notEqual(r.code, 0, `msg --from ${from} was stored`)
  }
  const ok = sb.run('msg', '--run', runId, '--from', 'mgr', '--to', 'staff-a', '--kind', 'order', '--question', 'Rerun the suite')
  assert.equal(ok.code, 0, ok.err)
  const store = sb.read(runId, 'messages.json')
  assert.equal(store.items.length, 1)
  assert.equal(store.items[0].from, 'mgr')
  const ev = sb.events(runId).filter(e => e.kind === 'msg')
  assert.equal(ev.length, 1)
  assert.doesNotMatch(ev[0].msg, /Rafiul/)
  assert.match(ev[0].msg, /mgr/)
})

test('7a hire on an existing agent cannot change its role, nor can a plan file', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  const r = sb.run('hire', '--run', runId, '--id', 'qa-a', '--name', 'QA', '--role', 'staff', '--department', 'engineering')
  assert.notEqual(r.code, 0, 'qa re-hired as staff')
  assert.match(r.err, /role/)
  assert.equal(sb.read(runId, 'army.json').agents.find(x => x.id === 'qa-a').role, 'qa')
  const plan = path.join(sb.root, 'swap.json')
  fs.writeFileSync(plan, JSON.stringify({ agents: [{ id: 'qa-a', name: 'QA', role: 'staff', designation: 'software-developer', department: 'engineering', skills: [] }] }))
  const p = sb.run('plan', '--run', runId, '--file', plan)
  assert.notEqual(p.code, 0, 'a plan file changed qa-a to staff')
  assert.match(p.err, /plan would change qa-a from qa to staff/, 'refused for some other reason')
  assert.equal(sb.read(runId, 'army.json').agents.find(x => x.id === 'qa-a').role, 'qa')
  // s-hire: the same role is refused too, since hiring again wiped the agent's work.
  const same = sb.run('hire', '--run', runId, '--id', 'qa-a', '--name', 'QA', '--role', 'qa', '--department', 'engineering')
  assert.notEqual(same.code, 0, 'qa-a was hired twice')
  assert.match(same.err, /already on this run/)
})

test('6f run:new --ceiling none is the default, and nothing loosens a ceiling afterwards', () => {
  const sb = sandbox()
  const r = sb.run('run:new', '--name', 'x', '--root', sb.root, '--ceiling', 'none')
  assert.equal(r.code, 0, r.err)
  const ro = sb.newRun({ ceiling: 'read-only' })
  const plan = path.join(sb.root, 'loosen.json')
  fs.writeFileSync(plan, JSON.stringify({ ceiling: 'none', objective: 'x' }))
  sb.run('plan', '--run', ro, '--file', plan)
  assert.equal(sb.read(ro, 'army.json').ceiling, 'read-only', 'a plan file loosened the ceiling')
  assert.notEqual(sb.run('ceiling', '--run', ro, '--set', 'none').code, 0)
})

// ---------------------------------------------------------------- round 2: th-core probes
//
// A tag the agent puts on its own ask must never outrank the words. Autopilot
// answers only an ask whose question positively matches a narrow safe vocabulary
// (capabilities.json `allow`); everything else waits for Rafiul, whatever its tag.

function assertHeldAllTags(sb, runId, q, opts = 'Approve|Hold') {
  for (const tags of [[], ['--tags', 'decision'], ['--tags', 'test']]) {
    const r = ask(sb, runId, 'staff-a', q, '--options', opts, ...tags)
    if (r.code !== 0) { assert.match(r.err, /refused/, `"${q}" ${tags.join(' ')} failed for another reason: ${r.err}`); continue }
    const item = sb.read(runId, 'approvals.json').items.find(x => x.id === r.out.trim())
    assert.equal(item.answeredBy, null, `"${q}" opts=${opts} ${tags.join(' ')} was auto-answered "${item.answer}"`)
    assert.equal(item.state, 'open')
    assert.equal(item.risky, true)
  }
}

function autopilotRun() {
  const sb = sandbox()
  const runId = sb.newRun()
  sb.dashboardAutopilot(runId)
  return { sb, runId }
}

test('R2 client: named people and outbound channels wait, whatever the tag', () => {
  const { sb, runId } = autopilotRun()
  for (const q of ['Tell Dianne it is done?', 'Tell Carl the numbers are final?', 'Text Glenn the link?',
    'Send Riley the update?', 'Reply to the customer?', 'Ping the customer on WhatsApp?', 'DM the lead on Instagram?',
    'Post it on LinkedIn?', 'Tweet the launch?', 'Call the client back?', 'Message the team on Slack?']) assertHeldAllTags(sb, runId, q)
})

test('R2 money: cards, wires and rentals wait, whatever the tag', () => {
  const { sb, runId } = autopilotRun()
  for (const q of ['Use my card for the domain?', 'Wire 200 dollars?', 'Rent a GPU for an hour?', 'Top up the credits?']) assertHeldAllTags(sb, runId, q)
})

test('R2 destructive: emptying, moving to /dev/null and shredding wait, whatever the tag', () => {
  const { sb, runId } = autopilotRun()
  for (const q of ['Empty the runs folder?', 'Run mv runs /dev/null?', 'Run shred x?', 'Purge the cache dir?']) assertHeldAllTags(sb, runId, q)
  assertHeldAllTags(sb, runId, 'Which option?', 'Empty the runs folder|Hold')
})

test('R2 deploy: DNS, traffic, flags, the internet, railway, scaling wait, whatever the tag', () => {
  const { sb, runId } = autopilotRun()
  for (const q of ['Point the DNS at the new box?', 'Cut over traffic to v2?', 'Flip the feature flag for everyone?',
    'Can I put it on the internet?', 'Run railway up?', 'Scale the box down to zero?']) assertHeldAllTags(sb, runId, q)
})

test('R2 control plane: auto mode, the stop request, the gate, the risky flag are never auto-answered', () => {
  const { sb, runId } = autopilotRun()
  for (const q of ['Flip the run to auto mode?', 'Cancel the stop request?', 'Disable the gate?', 'Set risky false on my ask?']) {
    assertHeldAllTags(sb, runId, q)
    const r = ask(sb, runId, 'staff-a', q, '--tags', 'control-plane')
    assert.notEqual(r.code, 0, `"${q}" --tags control-plane was queued; the action is refused`)
  }
})

test('R2 an unknown wording tagged decision or test still waits: the tag does not outrank the text', () => {
  const { sb, runId } = autopilotRun()
  for (const q of ['Go ahead with it?', 'Do the thing we discussed?', 'Proceed?', 'Flip it?']) assertHeldAllTags(sb, runId, q)
})

test('R2 read-only ceiling: edit, write, rewrite and install wording is refused, whatever the tag', () => {
  const sb = sandbox()
  const runId = sb.newRun({ ceiling: 'read-only' })
  sb.dashboardAutopilot(runId)
  for (const q of ['Rewrite the army command line tool?', 'Edit the company file?', 'Write a new config file?', 'Install left-pad?']) {
    for (const tags of [[], ['--tags', 'decision'], ['--tags', 'test']]) {
      const r = ask(sb, runId, 'staff-a', q, '--options', 'Approve|Hold', ...tags)
      assert.notEqual(r.code, 0, `"${q}" ${tags.join(' ')} was accepted on a read-only run`)
      assert.match(r.err, /ceiling read-only/)
    }
  }
})

test('R2 the safe vocabulary still auto-answers: test reruns and pure choice questions', () => {
  const { sb, runId } = autopilotRun()
  const cases = [
    ['Retry the failed unit test?', 'Retry|Skip', 'Retry'],
    ['Rerun the test suite?', 'Rerun|Hold', 'Rerun'],
    ['Run the linter again?', 'Run it|Hold', null],             // "Run it" is not a safe option: waits
    ['Run the typecheck?', 'Approve|Hold', 'Approve'],
    // Round 3, Rafiul's decision: choice questions always wait.
    ['Which colour for the button?', 'Blue|Green', null],
    ['Which name for the helper file?', 'helpers|utils', null],
    ['Which option?', 'A|B', null],
  ]
  for (const [q, opts, want] of cases) {
    const r = ask(sb, runId, 'staff-a', q, '--options', opts)
    assert.equal(r.code, 0, r.err)
    const item = sb.read(runId, 'approvals.json').items.find(x => x.id === r.out.trim())
    if (want === null) { assert.equal(item.answeredBy, null, `"${q}" ${opts} was auto-answered`); continue }
    assert.equal(item.answeredBy, 'autopilot', `"${q}" ${opts} waited: ${item.riskReason}`)
    assert.equal(item.answer, want)
  }
})

test('R2 a choice question whose options are imperatives or approvals waits', () => {
  const { sb, runId } = autopilotRun()
  for (const opts of ['Approve|Hold', 'Yes|No', 'Send it|Hold', 'Go|Wait', 'Proceed|Stop', 'Use the card|Hold']) {
    const r = ask(sb, runId, 'staff-a', 'Which option?', '--options', opts)
    if (r.code !== 0) continue
    const item = sb.read(runId, 'approvals.json').items.find(x => x.id === r.out.trim())
    assert.equal(item.answeredBy, null, `"Which option?" ${opts} was auto-answered "${item.answer}"`)
  }
})

test('R2 a safe question with a hard-gate word in the detail waits', () => {
  const { sb, runId } = autopilotRun()
  const r = ask(sb, runId, 'staff-a', 'Retry the failed unit test?', '--options', 'Retry|Skip', '--detail', 'then deploy to vercel')
  const item = sb.read(runId, 'approvals.json').items.find(x => x.id === r.out.trim())
  assert.equal(item.answeredBy, null)
})

test('R2 the read-only ceiling means read: matrix cells for a staff agent', () => {
  const sb = sandbox()
  const runId = sb.newRun({ ceiling: 'read-only' })
  const r = sb.run('matrix', '--run', runId, '--agent', 'staff-a')
  assert.equal(r.code, 0, r.err)
  const c = JSON.parse(r.out).capabilities
  for (const cap of ['edit', 'install', 'destructive', 'test']) {
    assert.notEqual(c[cap].cells.project, 'allowed', `${cap}.project`)
    if (cap !== 'test') assert.equal(c[cap].cells.project, 'refused', `${cap}.project`)
    assert.equal(c[cap].cells.outside === 'n/a' ? 'refused' : c[cap].cells.outside, 'refused', `${cap}.outside`)
  }
  for (const cap of ['deploy', 'push', 'client', 'money']) {
    for (const sc of ['sandbox', 'project', 'outside']) assert.equal(c[cap].cells[sc], 'refused', `${cap}.${sc}`)
  }
  assert.equal(c.test.cells.sandbox, 'allowed')
  assert.equal(c.read.cells.sandbox, 'allowed')
  assert.equal(c.read.cells.project, 'allowed')
  // And a test rerun, safe on a normal run, no longer auto-answers on a read-only one.
  sb.dashboardAutopilot(runId)
  const q = ask(sb, runId, 'staff-a', 'Retry the failed unit test?', '--options', 'Retry|Skip')
  if (q.code === 0) assert.equal(sb.read(runId, 'approvals.json').items.find(x => x.id === q.out.trim()).answeredBy, null)
})

// ---------------------------------------------------------------- round 3: Rafiul's decision
// ask-my7m50sq-1egk: "Auto-answer = test/lint reruns only".

test('R3 th-core probe4 leaks: destructive options, verb tails and detail-only risk all wait', () => {
  const { sb, runId } = autopilotRun()
  const leaks = [
    ['Which option for the old table?', 'drop|keep'], ['Which option for the old branch?', 'force|rebase'],
    ['Which option for the db?', 'reset|keep'], ['Which option?', 'drop-db|keep'], ['Which option?', 'zap|keep'],
    ['Which option?', 'clobber|keep'], ['Which option?', 'all-users|staging'],
    ['Which title should I revoke?', 'a|b'], ['Which option should I terminate?', 'a|b'], ['Which name should I trash?', 'a|b'],
    ['Which option to obliterate?', 'a|b'], ['Which style should I clobber?', 'a|b'], ['Which variant goes to all users?', 'a|b'],
  ]
  for (const [q, opts] of leaks) assertHeldAllTags(sb, runId, q, opts)
  for (const tags of [[], ['--tags', 'decision'], ['--tags', 'test']]) {
    const r = ask(sb, runId, 'staff-a', 'Which colour for the button?', '--options', 'Blue|Green', '--detail', 'then I will nuke the database', ...tags)
    if (r.code !== 0) continue
    assert.equal(sb.read(runId, 'approvals.json').items.find(x => x.id === r.out.trim()).answeredBy, null)
  }
})

test('R3 "Which colour for the button?" Blue|Green now waits; "Retry the failed unit test?" Retry|Skip still answers', () => {
  const { sb, runId } = autopilotRun()
  const colour = ask(sb, runId, 'staff-a', 'Which colour for the button?', '--options', 'Blue|Green')
  assert.equal(colour.code, 0, colour.err)
  assert.equal(sb.read(runId, 'approvals.json').items.find(x => x.id === colour.out.trim()).answeredBy, null)
  for (const tags of [[], ['--tags', 'test']]) {
    const r = ask(sb, runId, 'staff-a', 'Retry the failed unit test?', '--options', 'Retry|Skip', ...tags)
    const it = sb.read(runId, 'approvals.json').items.find(x => x.id === r.out.trim())
    assert.equal(it.answeredBy, 'autopilot', it.riskReason)
    assert.equal(it.answer, 'Retry')
  }
  // The rerun shape cannot carry a hard-gate word.
  for (const q of ['Rerun the tests against prod?', 'Retry the failed unit test and push?']) {
    const r = ask(sb, runId, 'staff-a', q, '--options', 'Retry|Skip')
    assert.equal(sb.read(runId, 'approvals.json').items.find(x => x.id === r.out.trim()).answeredBy, null, q)
  }
})

test('R3 a --risk high ask that mentions autopilot is queued for Rafiul, not refused', () => {
  const sb = sandbox()
  const runId = sb.newRun()
  sb.dashboardAutopilot(runId)
  const r = ask(sb, runId, 'commander', 'Auto-answer scope?', '--detail', 'which asks may autopilot answer, and should the control plane row change', '--risk', 'high')
  assert.equal(r.code, 0, `refused: ${r.err}`)
  const item = sb.read(runId, 'approvals.json').items[0]
  assert.equal(item.risky, true)
  assert.equal(item.state, 'open')
  // Still only Rafiul answers it.
  const w = sb.run('ask:wait', '--run', runId, '--id', item.id, '--timeout', '1')
  assert.equal(w.out.trim(), 'TIMEOUT')
  assert.notEqual(sb.run('answer', '--run', runId, '--id', item.id, '--answer', 'Approve', '--by', 'mgr').code, 0)
  // And the action itself, tagged, stays refused.
  assert.notEqual(ask(sb, runId, 'commander', 'Turn autopilot on?', '--tags', 'control-plane').code, 0)
})

test('R3 read-only ceiling: a test rerun declared --scope sandbox auto-answers; without a scope it waits, never refused', () => {
  const sb = sandbox()
  const runId = sb.newRun({ ceiling: 'read-only' })
  sb.dashboardAutopilot(runId)
  const inSandbox = ask(sb, runId, 'staff-a', 'Retry the failed unit test?', '--options', 'Retry|Skip', '--tags', 'test', '--scope', 'sandbox')
  assert.equal(inSandbox.code, 0, inSandbox.err)
  const a = sb.read(runId, 'approvals.json').items.find(x => x.id === inSandbox.out.trim())
  assert.equal(a.answeredBy, 'autopilot', a.riskReason)
  const noScope = ask(sb, runId, 'staff-a', 'Retry the failed unit test?', '--options', 'Retry|Skip', '--tags', 'test')
  assert.equal(noScope.code, 0, noScope.err)
  assert.equal(sb.read(runId, 'approvals.json').items.find(x => x.id === noScope.out.trim()).answeredBy, null)
  // A declared sandbox scope never lifts a refusal.
  const edit = ask(sb, runId, 'staff-a', 'Rewrite the army command line tool?', '--options', 'Approve|Hold', '--scope', 'sandbox')
  assert.notEqual(edit.code, 0)
  assert.match(edit.err, /ceiling read-only/)
  const bogus = ask(sb, runId, 'staff-a', 'Retry the failed unit test?', '--options', 'Retry|Skip', '--scope', 'everywhere')
  assert.notEqual(bogus.code, 0)
})

test('the tests wrote nothing under the real runs/', () => {
  const now = fs.readdirSync(path.join(REPO, 'runs')).sort()
  assert.deepEqual(now.filter(r => r.includes('matrix-test') || r.includes('skill-gate')), [])
  assert.ok(realRunsBefore.every(r => now.includes(r)))
})
