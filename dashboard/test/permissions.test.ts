// Run: node --test dashboard/test/permissions.test.ts
// Uses the real capabilities.json. th-ui send-back on m4: 'widest held' showed
// 'decision at outside' for every agent.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { permissionsFor, summarise, type CapabilityMatrix } from '../lib/permissions.ts'

const matrix = JSON.parse(
  fs.readFileSync(new URL('../../capabilities.json', import.meta.url), 'utf8'),
) as CapabilityMatrix
const sum = (role: string, ceiling: string | null) => summarise(permissionsFor(matrix, role, ceiling))

for (const role of ['tech-head', 'staff']) {
  test(`${role}: shows a side-effect capability, not decision/read`, () => {
    const s = sum(role, null)
    console.log(role, JSON.stringify(s.widest), 'also', JSON.stringify(s.alsoAllowed))
    assert.ok(s.widest)
    assert.ok(!['decision', 'read'].includes(s.widest.id), `got ${s.widest.id}`)
  })
}

// capabilities.json's own read-only ceiling (owned by staff-matrix) still allows
// test at project and edit at sandbox; it refuses edit at project. The summary must
// show exactly that, not a softer "read".
test('read-only ceiling: the summary follows the matrix, edit narrows to sandbox', () => {
  const free = sum('staff', null)
  const ro = sum('staff', 'read-only')
  console.log('staff+read-only', JSON.stringify(ro.widest), 'also', JSON.stringify(ro.alsoAllowed))
  const edit = (s: ReturnType<typeof sum>) => [s.widest, ...s.alsoAllowed].find((x) => x?.id === 'edit')?.scope
  assert.equal(edit(free), 'project')
  assert.equal(edit(ro), 'sandbox')
  assert.ok(!ro.alsoAllowed.some((x) => ['install', 'deploy', 'push', 'destructive'].includes(x.id)))
})

test('when only no-side-effect rows are allowed, it shows one of them', () => {
  const rows = permissionsFor(matrix, 'staff', null).map((r) =>
    ['decision', 'read'].includes(r.id) ? r : { ...r, cells: { sandbox: 'refused', project: 'refused', outside: 'refused' } as typeof r.cells },
  )
  const s = summarise(rows)
  assert.ok(s.widest && ['decision', 'read'].includes(s.widest.id))
  assert.equal(s.alsoAllowed.length, 0)
})
