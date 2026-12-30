// M1 — the company model in the CLI. plan.md T1.2, T1.4, T1.6, T1.7, T1.8;
// test-plan.md M1.3, M1.4.
//
// Run: node --test test/company.test.js
//
// The CLI derives runs/, roles/ and company.json from its own location, so every
// test copies bin/ (and the generated ROLE.md files) into a fresh temp root and runs
// the copy. Nothing here can reach the real runs/, roles/ or company.json; the last
// test proves it.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const temps = []
after(() => temps.forEach(d => fs.rmSync(d, { recursive: true, force: true })))

function realSnapshot() {
  const out = {}
  const walk = (dir) => {
    let ents = []
    try { ents = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of ents) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else out[path.relative(REPO, p)] = fs.statSync(p).mtimeMs
    }
  }
  walk(path.join(REPO, 'roles'))
  const company = path.join(REPO, 'company.json')
  out['company.json'] = fs.existsSync(company) ? fs.statSync(company).mtimeMs : null
  out.runs = fs.readdirSync(path.join(REPO, 'runs')).filter(r => r.includes('company-test')).join(',')
  return out
}
const realBefore = realSnapshot()

function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'army-company-'))
  temps.push(root)
  fs.mkdirSync(path.join(root, 'bin'))
  for (const f of fs.readdirSync(path.join(REPO, 'bin'))) {
    if (f.endsWith('.mjs') || f.endsWith('.json')) fs.copyFileSync(path.join(REPO, 'bin', f), path.join(root, 'bin', f))
  }
  for (const d of fs.readdirSync(path.join(REPO, 'roles'))) {
    const src = path.join(REPO, 'roles', d, 'ROLE.md')
    if (fs.existsSync(src)) {
      fs.mkdirSync(path.join(root, 'roles', d), { recursive: true })
      fs.copyFileSync(src, path.join(root, 'roles', d, 'ROLE.md'))
    }
  }
  fs.mkdirSync(path.join(root, 'runs'))
  const cli = path.join(root, 'bin', 'army.mjs')
  const run = (...argv) => {
    const r = spawnSync(process.execPath, [cli, ...argv], {
      cwd: root, encoding: 'utf8', env: { ...process.env, ARMY_SKIP_SKILL_CHECK: '1' },
    })
    return { code: r.status, out: r.stdout, err: r.stderr }
  }
  const newRun = (name) => {
    const r = run('run:new', '--name', name, '--root', root)
    assert.equal(r.code, 0, r.err)
    return r.out.trim()
  }
  const army = (runId) => JSON.parse(fs.readFileSync(path.join(root, 'runs', runId, 'army.json'), 'utf8'))
  return { root, run, newRun, army }
}

const DEPARTMENTS = [
  'executive', 'finance-and-accounting', 'sales', 'marketing', 'business-development', 'product',
  'engineering', 'design', 'data-and-analytics', 'customer-success-and-support', 'operations',
  'people-hr', 'legal-and-compliance', 'administration-front-office',
]

test('M1.4 hire --department nonsense is refused, naming all 14 valid departments', () => {
  const sb = sandbox()
  const runId = sb.newRun('company test a')
  const r = sb.run('hire', '--run', runId, '--id', 'x', '--name', 'X', '--role', 'staff', '--department', 'nonsense')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /department "nonsense" is not one of:/)
  for (const d of DEPARTMENTS) assert.ok(r.err.includes(d), `refusal does not name ${d}:\n${r.err}`)
  assert.equal(sb.army(runId).agents.length, 0, 'a refused hire still wrote an agent')
})

test('a refused hire releases the run lock (process.exit skips finally)', () => {
  const sb = sandbox()
  const runId = sb.newRun('company test lock')
  const r = sb.run('hire', '--run', runId, '--id', 'x', '--name', 'X', '--role', 'staff', '--department', 'nonsense')
  assert.notEqual(r.code, 0)
  assert.equal(fs.existsSync(path.join(sb.root, 'runs', runId, '.lock')), false, 'the lock was left behind')
  const add = sb.run('company', '--add', '--id', 'q', '--department', 'nonsense')
  assert.notEqual(add.code, 0)
  assert.equal(fs.existsSync(path.join(sb.root, '.lock')), false, 'the company lock was left behind')
})

test('M1.3 hire of a staff agent with no department is refused, naming the valid set', () => {
  const sb = sandbox()
  const runId = sb.newRun('company test b')
  const r = sb.run('hire', '--run', runId, '--id', 'x', '--name', 'X', '--role', 'staff')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /needs --department/)
  assert.ok(r.err.includes('engineering') && r.err.includes('administration-front-office'), r.err)
})

test('T1.2 a hire records department, designation, assignedBy and floor', () => {
  const sb = sandbox()
  const runId = sb.newRun('company test c')
  assert.equal(sb.run('hire', '--run', runId, '--id', 'mgr', '--name', 'Mgr', '--role', 'manager').code, 0)
  const r = sb.run('hire', '--run', runId, '--id', 'dev', '--name', 'Dev', '--role', 'staff',
    '--department', 'engineering', '--designation', 'software-developer', '--reports-to', 'mgr', '--assigned-by', 'mgr')
  assert.equal(r.code, 0, r.err)
  const dev = sb.army(runId).agents.find(a => a.id === 'dev')
  assert.equal(dev.department, 'engineering')
  assert.equal(dev.designation, 'software-developer')
  assert.equal(dev.assignedBy, 'mgr')
  assert.equal(dev.floor, 7)
  // manager defaults to the executive floor: the catalogue puts Delivery Manager there
  const mgr = sb.army(runId).agents.find(a => a.id === 'mgr')
  assert.equal(mgr.department, 'executive')
  assert.equal(mgr.floor, 1)
})

test('T1.2 an unknown designation, the human Owner, and an unknown --assigned-by are refused', () => {
  const sb = sandbox()
  const runId = sb.newRun('company test d')
  const bad = sb.run('hire', '--run', runId, '--id', 'x', '--name', 'X', '--role', 'staff', '--department', 'engineering', '--designation', 'wizard')
  assert.notEqual(bad.code, 0)
  assert.match(bad.err, /designation "wizard" is not in the catalogue/)
  const ceo = sb.run('hire', '--run', runId, '--id', 'x', '--name', 'X', '--role', 'staff', '--department', 'executive', '--designation', 'owner')
  assert.notEqual(ceo.code, 0)
  assert.match(ceo.err, /human/)
  const ceo2 = sb.run('hire', '--run', runId, '--id', 'x', '--name', 'X', '--role', 'staff', '--department', 'executive', '--designation', 'ceo')
  assert.notEqual(ceo2.code, 0)
  const who = sb.run('hire', '--run', runId, '--id', 'x', '--name', 'X', '--role', 'staff', '--department', 'engineering', '--assigned-by', 'ghost')
  assert.notEqual(who.code, 0)
  assert.match(who.err, /--assigned-by ghost is not an agent in this run/)
})

test('T1.2 plan --file applies the same department rule', () => {
  const sb = sandbox()
  const runId = sb.newRun('company test e')
  const planFile = path.join(sb.root, 'plan.json')
  fs.writeFileSync(planFile, JSON.stringify({ agents: [{ id: 's', name: 'S', role: 'staff' }], tasks: [] }))
  const r = sb.run('plan', '--run', runId, '--file', planFile)
  assert.notEqual(r.code, 0)
  assert.match(r.err, /needs --department/)
})

test('T1.2 an army.json written before these fields existed still loads and takes status', () => {
  const sb = sandbox()
  for (const old of ['2026-12-28-ads-system-audit', '2026-12-28-army-command-center']) {
    const src = path.join(REPO, 'runs', old)
    const dst = path.join(sb.root, 'runs', old)
    fs.mkdirSync(dst)
    for (const f of ['army.json', 'control.json', 'approvals.json']) {
      if (fs.existsSync(path.join(src, f))) fs.copyFileSync(path.join(src, f), path.join(dst, f))
    }
    const first = sb.army(old).agents[0]
    const s = sb.run('status', '--run', old, '--agent', first.id, '--state', 'working', '--task', 'migration probe')
    assert.equal(s.code, 0, s.err)
    const st = sb.run('state', '--run', old)
    assert.equal(st.code, 0, st.err)
    const after = JSON.parse(st.out).army.agents.find(a => a.id === first.id)
    assert.equal(after.task, 'migration probe')
    assert.equal(sb.run('company', '--list').code, 0, 'company --list breaks on old runs')
    assert.equal(after.department ?? null, null, 'an old row is not given a guessed department')
  }
})

test('T1.6 company --list, with no --run, prints every department with its employees', () => {
  const sb = sandbox()
  assert.equal(sb.run('company', '--add', '--id', 'ana', '--name', 'Ana', '--designation', 'project-accountant').code, 0)
  assert.equal(sb.run('company', '--add', '--id', 'ed', '--name', 'Ed', '--department', 'marketing', '--designation', 'editor').code, 0)
  const r = sb.run('company', '--list')
  assert.equal(r.code, 0, r.err)
  for (const d of DEPARTMENTS) assert.ok(r.out.includes(d), `--list is missing ${d}`)
  assert.match(r.out, /finance-and-accounting[^\n]*\n\s+ana\s+Ana\s+project-accountant/)
  assert.match(r.out, /marketing[^\n]*\n\s+ed\s+Ed\s+editor/)
  const company = JSON.parse(fs.readFileSync(path.join(sb.root, 'company.json'), 'utf8'))
  assert.equal(company.employees.find(e => e.id === 'ana').department, 'finance-and-accounting')
  assert.equal(company.employees.find(e => e.id === 'ana').floor, 2)
})

test('T1.6 company --add refuses a bad department, a duplicate id and a designation/department clash', () => {
  const sb = sandbox()
  assert.notEqual(sb.run('company', '--add', '--id', 'z', '--name', 'Z', '--department', 'nonsense').code, 0)
  assert.equal(sb.run('company', '--add', '--id', 'z', '--name', 'Z', '--department', 'design').code, 0)
  const dup = sb.run('company', '--add', '--id', 'z', '--name', 'Z2', '--department', 'design')
  assert.notEqual(dup.code, 0)
  assert.match(dup.err, /already an employee/)
  const clash = sb.run('company', '--add', '--id', 'y', '--name', 'Y', '--department', 'sales', '--designation', 'editor')
  assert.notEqual(clash.code, 0)
  assert.match(clash.err, /editor.*marketing/)
})

test('T1.7 one employee assigned to two runs: company --who prints two project lines', () => {
  const sb = sandbox()
  assert.equal(sb.run('company', '--add', '--id', 'ana', '--name', 'Ana', '--designation', 'project-accountant').code, 0)
  const r1 = sb.newRun('company test alpha')
  const r2 = sb.newRun('company test beta')
  const h1 = sb.run('hire', '--run', r1, '--employee', 'ana', '--role', 'staff', '--model', 'sonnet')
  assert.equal(h1.code, 0, h1.err)
  const h2 = sb.run('hire', '--run', r2, '--employee', 'ana', '--role', 'staff', '--model', 'opus')
  assert.equal(h2.code, 0, h2.err)
  sb.run('status', '--run', r2, '--agent', 'ana', '--state', 'working', '--task', 'cost the beta run')

  const a1 = sb.army(r1).agents.find(a => a.id === 'ana')
  assert.equal(a1.employeeId, 'ana')
  assert.equal(a1.department, 'finance-and-accounting')
  assert.equal(a1.designation, 'project-accountant')

  const who = sb.run('company', '--who', 'ana')
  assert.equal(who.code, 0, who.err)
  const lines = who.out.split('\n').filter(l => /^\s+project\s/.test(l))
  assert.equal(lines.length, 2, who.out)
  assert.ok(lines.some(l => l.includes(r1) && l.includes('sonnet') && l.includes('idle')), who.out)
  assert.ok(lines.some(l => l.includes(r2) && l.includes('opus') && l.includes('working')), who.out)
})

test('T1.7 an assignment may not contradict the employee record', () => {
  const sb = sandbox()
  sb.run('company', '--add', '--id', 'ana', '--name', 'Ana', '--designation', 'project-accountant')
  const r = sb.newRun('company test gamma')
  const bad = sb.run('hire', '--run', r, '--employee', 'ana', '--role', 'staff', '--department', 'sales')
  assert.notEqual(bad.code, 0)
  assert.match(bad.err, /ana is in finance-and-accounting/)
  const ghost = sb.run('hire', '--run', r, '--employee', 'nobody', '--role', 'staff')
  assert.notEqual(ghost.code, 0)
  assert.match(ghost.err, /no employee "nobody" in company\.json/)
})

test('T1.8 assigning past the 8-agent machine ceiling is refused, naming the concurrent count', () => {
  const sb = sandbox()
  const r1 = sb.newRun('company test busy one')
  const r2 = sb.newRun('company test busy two')
  for (let i = 0; i < 8; i++) {
    const runId = i < 5 ? r1 : r2
    assert.equal(sb.run('hire', '--run', runId, '--id', `w${i}`, '--name', `W${i}`, '--role', 'staff', '--department', 'engineering').code, 0)
    sb.run('status', '--run', runId, '--agent', `w${i}`, '--state', 'working')
  }
  const r3 = sb.newRun('company test third')
  const over = sb.run('hire', '--run', r3, '--id', 'w9', '--name', 'W9', '--role', 'staff', '--department', 'engineering')
  assert.notEqual(over.code, 0)
  assert.match(over.err, /8 agents are active now across 2 runs/)
  assert.match(over.err, /ceiling is 8/)
  assert.equal(sb.army(r3).agents.length, 0)

  const forced = sb.run('hire', '--run', r3, '--id', 'w9', '--name', 'W9', '--role', 'staff', '--department', 'engineering', '--over-ceiling')
  assert.equal(forced.code, 0, forced.err)
  assert.match(forced.err, /over the ceiling: 9 of 8/)

  // a done agent frees its slot
  sb.run('status', '--run', r1, '--agent', 'w0', '--state', 'done')
  sb.run('status', '--run', r3, '--agent', 'w9', '--state', 'done')
  const ok = sb.run('hire', '--run', r3, '--id', 'w10', '--name', 'W10', '--role', 'staff', '--department', 'engineering')
  assert.equal(ok.code, 0, ok.err)
})

test('T1.4 hiring by designation records ROLE.md + TRAINING.md, and resume shows both', () => {
  const sb = sandbox()
  const note = 'Quote the month every figure was measured in. LESSON-X-7731'
  assert.equal(sb.run('train', 'project-accountant', '--note', note).code, 0)
  const runId = sb.newRun('company test resume')
  const h = sb.run('hire', '--run', runId, '--id', 'acct', '--name', 'Acct', '--role', 'staff',
    '--department', 'finance-and-accounting', '--designation', 'cost-controller')
  assert.equal(h.code, 0, h.err)
  assert.match(h.out, /roles\/project-accountant\/ROLE\.md/)
  assert.match(h.out, /roles\/project-accountant\/TRAINING\.md/)
  const ag = sb.army(runId).agents.find(a => a.id === 'acct')
  assert.equal(ag.designation, 'project-accountant', 'an alias is stored as the canonical designation')
  assert.deepEqual(ag.roleDocs, ['roles/project-accountant/ROLE.md', 'roles/project-accountant/TRAINING.md'])

  const r = sb.run('resume', '--run', runId, '--agent', 'acct')
  assert.equal(r.code, 0, r.err)
  assert.ok(r.out.includes('LESSON-X-7731'), 'resume does not show the training')
  assert.ok(r.out.includes('Burn rate, cost variance, forecast at completion'), 'resume does not show ROLE.md')
  assert.match(r.out, /department finance-and-accounting/)
})

test('this file wrote nothing under the real roles/, company.json or runs/', () => {
  assert.deepEqual(realSnapshot(), realBefore)
})
