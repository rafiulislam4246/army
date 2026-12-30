// r2-matrix — the /capabilities section draws capabilities.json, the only file
// isRisky reads. The page must show what the CLI will decide, not a second opinion,
// so these tests hold the page's data-shaping function to `army matrix`'s output for
// every role and every ceiling in the real file.
//
// Run: node --test test/capabilities-matrix.test.js

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import {
  matrixRows, layerNames, cellWord, CELL_MEANING, SCOPES,
} from '../dashboard/lib/permissions.ts'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CLI = path.join(REPO, 'bin', 'army.mjs')
const m = JSON.parse(fs.readFileSync(path.join(REPO, 'capabilities.json'), 'utf8'))

function cli(role, ceiling) {
  const args = [CLI, 'matrix', '--ceiling', ceiling]
  if (role) args.push('--role', role)
  const r = spawnSync(process.execPath, args, { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}

test('layer names come from the file, $comment excluded', () => {
  const { roles, ceilings } = layerNames(m)
  assert.deepEqual(roles, Object.keys(m.roles).filter((k) => k !== '$comment'))
  assert.deepEqual(ceilings, Object.keys(m.ceilings).filter((k) => k !== '$comment'))
  assert.ok(roles.includes('qa'))
  assert.ok(ceilings.includes('read-only'))
})

test('every row matches `army matrix` for every role x ceiling', () => {
  const { roles, ceilings } = layerNames(m)
  let compared = 0
  for (const role of [null, ...roles]) {
    for (const ceiling of ceilings) {
      const want = cli(role, ceiling).capabilities
      const rows = matrixRows(m, { role, ceiling })
      assert.deepEqual(rows.map((r) => r.id), Object.keys(want), `${role}/${ceiling} row order`)
      for (const row of rows) {
        const w = want[row.id]
        for (const sc of SCOPES) assert.equal(row.cells[sc].state, w.cells[sc], `${role}/${ceiling} ${row.id}.${sc}`)
        assert.equal(row.effective, w.effective, `${role}/${ceiling} ${row.id} effective`)
        assert.equal(row.layer, w.layer, `${role}/${ceiling} ${row.id} layer`)
        compared++
      }
    }
  }
  assert.ok(compared >= 14 * 2 * 6, `compared ${compared}`)
})

test('a layer fills an n/a base cell, as the CLI does (edit outside under read-only is refused)', () => {
  const edit = matrixRows(m, { role: 'staff', ceiling: 'read-only' }).find((r) => r.id === 'edit')
  assert.equal(edit.cells.outside.base, 'n/a')
  assert.equal(edit.cells.outside.state, 'refused')
  assert.equal(edit.cells.outside.setBy, 'run ceiling read-only')
})

test('the change line names the cell, the base value and the layer that changed it', () => {
  const rows = matrixRows(m, { role: 'qa', ceiling: 'none' })
  const deploy = rows.find((r) => r.id === 'deploy')
  assert.equal(deploy.cells.outside.state, 'refused')
  assert.equal(deploy.changes.length, 1)
  assert.match(deploy.changes[0], /outside/)
  assert.match(deploy.changes[0], /Needs your yes/)   // r3-plain: cellWord('approval')
  assert.match(deploy.changes[0], /Never/)            // r3-plain: cellWord('refused')
  assert.match(deploy.changes[0], /role qa/)
  // Nothing changes for staff with no ceiling: the base row stands, except pinned rows
  // that agree with the base (control-plane), which are not a change.
  const staff = matrixRows(m, { role: 'staff', ceiling: 'none' })
  assert.deepEqual(staff.flatMap((r) => r.changes), [])
})

test('the change line goes red when the file changes (not a constant)', () => {
  const copy = structuredClone(m)
  copy.roles.staff = { read: { sandbox: 'approval', project: 'allowed', outside: 'approval' } }
  const read = matrixRows(copy, { role: 'staff', ceiling: 'none' }).find((r) => r.id === 'read')
  assert.equal(read.cells.sandbox.state, 'approval')
  assert.equal(read.changes.length, 1)
  assert.match(read.changes[0], /sandbox/)
})

test('every cell says its value in words from the file vocabulary', () => {
  for (const s of m.states) {
    assert.ok(cellWord(s).length > 1, s)
    assert.ok(CELL_MEANING[s] && CELL_MEANING[s].length > 10, s)
  }
  assert.equal(cellWord('allowed'), 'Allowed')
  assert.equal(cellWord('approval'), 'Needs your yes')
  assert.equal(cellWord('refused'), 'Never')
  assert.equal(cellWord('n/a'), 'Does not apply')
  for (const row of matrixRows(m, { role: null, ceiling: 'none' })) {
    for (const sc of SCOPES) assert.ok(m.states.includes(row.cells[sc].state))
  }
})
