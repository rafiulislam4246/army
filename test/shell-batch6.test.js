// staff-drill — qa-r2 batch 6 rows SB3, OF4, CE1 (shell side).
//
// Run: node --test test/shell-batch6.test.js

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runsState, pickerLabel } from '../dashboard/components/shell/runsState.ts'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')

test('SB3: the CEO "waiting" link opens /approvals, not a #chamber anchor that only exists there', () => {
  const ceo = read('dashboard/components/board/CeoRoot.tsx')
  assert.doesNotMatch(ceo, /href="#chamber"/)
  assert.match(ceo, /href="\/approvals(#chamber)?"/)
})

test('OF4: before the first snapshot the picker says it is reading, not "No runs on this machine"', () => {
  const s = runsState({ lastUpdate: 0, connected: false, failedAt: null, count: 0 })
  assert.equal(s, 'loading')
  assert.doesNotMatch(pickerLabel(s), /No runs/)
  assert.match(pickerLabel(s), /Reading/)
})

test('OF4: a feed that failed before any snapshot says it could not read the runs', () => {
  const s = runsState({ lastUpdate: 0, connected: false, failedAt: 123, count: 0 })
  assert.equal(s, 'failed')
  assert.match(pickerLabel(s), /Could not read/)
})

test('OF4: only a snapshot with zero runs says "No runs on this machine"', () => {
  assert.equal(runsState({ lastUpdate: 5, connected: true, failedAt: null, count: 0 }), 'none')
  assert.match(pickerLabel('none'), /No runs on this machine/)
  assert.equal(runsState({ lastUpdate: 5, connected: true, failedAt: null, count: 3 }), 'ok')
})

test('OF4: the shell picker uses runsState', () => {
  const sh = read('dashboard/components/shell/Shell.tsx')
  assert.match(sh, /runsState\(/)
  assert.doesNotMatch(sh, /\{!runs\.length \? <option value="">No runs on this machine<\/option> : null\}/)
})

test('CE1: "/" redirects outside the shell group, so no shell is server-rendered for a redirect', () => {
  assert.ok(!fs.existsSync(path.join(root, 'dashboard/app/(shell)/page.tsx')), 'app/(shell)/page.tsx still exists')
  assert.match(read('dashboard/app/page.tsx'), /redirect\(/)
})
