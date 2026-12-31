// T1 / audit B1 — `plan --file` must attach role docs the way `hire` does.
//
// Measured on 30 Dec 2026 (docs/AUDIT-2026-12-30.md, B1): of 218 agents ever hired,
// 7 carried any roleDocs. Every real run starts with `plan --file`, and
// normalizeAgent() copied `roleDocs: x.roleDocs || []` — a plan never names them, so
// every planned agent got an empty list. Run 5 is the proof: eight agents with correct
// designations, `roleDocs: []` on all eight, including the only two roles in the
// repository with a researched expert document (delivery-manager and architect).
//
// Every test here runs the real CLI in a sandbox (test/helpers.mjs), and writes its
// roles/ tree inside that sandbox, never the repository's.
//
// Run: node --test test/role-docs.test.js

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox, realTreeSnapshot } from './helpers.mjs'

let sb
let realBefore
before(() => { realBefore = realTreeSnapshot(); sb = sandbox() })
after(() => {
  sb.cleanup()
  assert.deepEqual(realTreeSnapshot(), realBefore, 'tests touched the real roles/ or created a real test run')
})

// A role doc inside the sandbox. The CLI resolves roles/ from its own file location,
// which the harness has already pointed at the sandbox.
function writeRoleDoc(slug, file, body) {
  const dir = path.join(sb.root, 'roles', slug)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, file), body)
}

const agentIn = (runId, id) => sb.readRun(runId, 'army.json').agents.find(a => a.id === id)

const ROSTER = [
  { id: 'mgr', name: 'Mgr', role: 'manager', model: 'sonnet', reportsTo: null, department: 'executive', designation: 'delivery-manager', skills: [] },
  { id: 'th-core', name: 'Core head', role: 'tech-head', model: 'opus', reportsTo: 'mgr', department: 'engineering', designation: 'architect', skills: ['code-review-and-quality'] },
  { id: 'staff-a', name: 'Staff A', role: 'staff', model: 'sonnet', reportsTo: 'th-core', department: 'engineering', designation: 'software-developer', skills: [] },
]

test('B1: a plan with designation "architect" gives that agent roles/architect/ROLE.md', () => {
  writeRoleDoc('architect', 'ROLE.md', '# Architect / Technical Head\n\nThe researched one.\n')
  const runId = sb.newRun({ agents: ROSTER })
  const th = agentIn(runId, 'th-core')
  assert.ok(th, 'th-core is not in the roster')
  assert.ok(th.roleDocs.includes('roles/architect/ROLE.md'),
    `plan left th-core with roleDocs ${JSON.stringify(th.roleDocs)}`)
})

test('B1: the plan path resolves ROLE.md and TRAINING.md, exactly as hire does', () => {
  writeRoleDoc('delivery-manager', 'ROLE.md', '# Delivery Manager\n')
  writeRoleDoc('delivery-manager', 'TRAINING.md', '# Training — delivery-manager\n')
  const runId = sb.newRun({ agents: ROSTER })
  assert.deepEqual(agentIn(runId, 'mgr').roleDocs,
    ['roles/delivery-manager/ROLE.md', 'roles/delivery-manager/TRAINING.md'])

  // The same id, hired instead of planned, resolves the same list.
  const hireRun = sb.newRun({ agents: [ROSTER[0]] })
  const h = sb.run('hire', '--run', hireRun, '--id', 'mgr2', '--name', 'Mgr2', '--role', 'manager',
    '--department', 'executive', '--designation', 'delivery-manager', '--reports-to', 'mgr')
  assert.equal(h.code, 0, h.err)
  assert.deepEqual(agentIn(hireRun, 'mgr2').roleDocs, agentIn(runId, 'mgr').roleDocs,
    'plan and hire disagree about the same designation')
})

test('B1: a designation with no doc on disk still gets an empty list, not a crash', () => {
  const runId = sb.newRun({
    agents: [{ ...ROSTER[2], reportsTo: null, designation: 'cost-estimator', department: 'finance-and-accounting' }],
  })
  assert.deepEqual(agentIn(runId, 'staff-a').roleDocs, [], 'a missing doc was invented')
})

test('B1: a TRAINING.md taught to the role name or the agent id is attached too', () => {
  writeRoleDoc('staff', 'TRAINING.md', '# Training — staff\n')
  writeRoleDoc('staff-a', 'TRAINING.md', '# Training — staff-a\n')
  writeRoleDoc('software-developer', 'ROLE.md', '# Software Developer\n')
  const runId = sb.newRun({ agents: ROSTER })
  assert.deepEqual(agentIn(runId, 'staff-a').roleDocs, [
    'roles/software-developer/ROLE.md',
    'roles/staff/TRAINING.md',
    'roles/staff-a/TRAINING.md',
  ])
})
