// docs/MISTAKES.md row 16. The "widest capability held" line took the first row of
// capabilities.json allowed at the broadest scope. Row 1 is `decision`, allowed
// everywhere, so every agent showed the same line, whatever it could really do.
//
// Run: node --test test/mistake-16.test.js

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { REPO } from './helpers.mjs'
import { permissionsFor, summarise } from '../dashboard/lib/permissions.ts'

const real = () => JSON.parse(fs.readFileSync(path.join(REPO, 'capabilities.json'), 'utf8'))
const ROLES = ['commander', 'manager', 'tech-head', 'staff', 'qa']
const NOWHERE = { sandbox: 'refused', project: 'refused', outside: 'refused' }

test('row 16: two agents with different powers show different lines', () => {
  const m = real()
  m.roles.staff = { ...m.roles.staff, test: NOWHERE, edit: NOWHERE }
  const head = summarise(permissionsFor(m, 'tech-head', null))
  const staff = summarise(permissionsFor(m, 'staff', null))
  assert.notDeepEqual(head.widest, staff.widest, `both show ${JSON.stringify(head.widest)}`)
})

test('row 16: for every role, the line names something the agent can do, and the table agrees it is allowed there', () => {
  for (const role of ROLES) {
    const rows = permissionsFor(real(), role, null)
    const { widest } = summarise(rows)
    assert.ok(widest, `${role}: no line at all`)
    assert.ok(!['decision', 'read'].includes(widest.id), `${role}: the line says "${widest.id}", which every agent holds`)
    assert.equal(rows.find(r => r.id === widest.id).cells[widest.scope], 'allowed', `${role}: the table does not allow ${widest.id} at ${widest.scope}`)
  }
})
