// Run: node --test dashboard/test/permissions-cli.test.ts
// The agent detail Permissions tab must show what the CLI enforces, not a second
// reading of capabilities.json. Holds permissionsFor() to `army matrix` for every
// role (plus an agent with no matrix entry) and every ceiling in the real file.
// Written by staff-matrix after the drift: edit/outside under read-only showed n/a
// here while the CLI refuses it.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { permissionsFor, SCOPES, type CapabilityMatrix } from '../lib/permissions.ts'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const CLI = path.join(REPO, 'bin', 'army.mjs')
const matrix = JSON.parse(fs.readFileSync(path.join(REPO, 'capabilities.json'), 'utf8')) as CapabilityMatrix

const names = (o: Record<string, unknown> | undefined) => Object.keys(o ?? {}).filter((k) => k !== '$comment')

function cli(role: string, ceiling: string) {
  const r = spawnSync(process.execPath, [CLI, 'matrix', '--role', role, '--ceiling', ceiling], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout).capabilities as Record<string, { cells: Record<string, string> }>
}

test('permissionsFor equals `army matrix` for every role x ceiling', () => {
  const roles = [...names(matrix.roles as Record<string, unknown>), 'no-such-role']
  const ceilings = names(matrix.ceilings as Record<string, unknown>)
  let cells = 0
  const diffs: string[] = []
  for (const role of roles) {
    for (const ceiling of ceilings) {
      const want = cli(role, ceiling)
      const rows = permissionsFor(matrix, role, ceiling === 'none' ? null : ceiling)
      assert.deepEqual(rows.map((r) => r.id), Object.keys(want))
      for (const row of rows) {
        for (const sc of SCOPES) {
          cells++
          if (row.cells[sc] !== want[row.id].cells[sc]) diffs.push(`${role}/${ceiling} ${row.id}.${sc}: tab ${row.cells[sc]}, CLI ${want[row.id].cells[sc]}`)
        }
      }
    }
  }
  assert.deepEqual(diffs, [], `${diffs.length} of ${cells} cells disagree`)
})

test('the drift case: edit outside under read-only is refused, as the CLI says', () => {
  const edit = permissionsFor(matrix, 'staff', 'read-only').find((r) => r.id === 'edit')
  assert.equal(edit?.cells.outside, 'refused')
})
