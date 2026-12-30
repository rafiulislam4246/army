// staff-drill — the Flags tile on /overview and the sidebar Flags badge keep
// "loading", "could not read" and "never scanned" apart (components/shell/flagsState.ts).
//
// Run: node --test test/shell-flags-state.test.js
//
// Before this, a null count meant all three, and the tile said "the supervisor has
// not scanned this run" while the request was in flight or had failed, even when
// /flags showed 8 caught over 48 scans. Only a response that positively says no
// scan exists may produce that sentence.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { flagsFrom, flagsTile, flagsBadge } from '../dashboard/components/shell/flagsState.ts'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const NEVER = /has not scanned/

test('loading: the tile says it is reading, never "has not scanned"; the badge says reading', () => {
  const s = { state: 'loading' }
  assert.doesNotMatch(flagsTile(s).value + flagsTile(s).note, NEVER)
  assert.match(flagsTile(s).note, /reading/i)
  assert.equal(flagsBadge(s)?.label.match(/reading/i) !== null, true)
})

test('a failed or blocked request: "could not read" with the reason, never "has not scanned"', () => {
  const s = flagsFrom({ ok: false, status: 0, error: 'network error', body: null })
  assert.equal(s.state, 'failed')
  const t = flagsTile(s)
  assert.doesNotMatch(t.value + t.note, NEVER)
  assert.match(t.note, /could not read the supervisor's record/)
  assert.match(t.note, /network error/)
  assert.match(flagsBadge(s)?.label ?? '', /could not read/)
})

test('an HTTP error is a failure too, with its status', () => {
  const s = flagsFrom({ ok: false, status: 500, error: null, body: null })
  assert.equal(s.state, 'failed')
  assert.match(flagsTile(s).note, /500/)
})

test('only a response that says no scan exists gives "has not scanned", and no badge', () => {
  const s = flagsFrom({ ok: true, status: 200, error: null, body: { present: false, scan: null } })
  assert.equal(s.state, 'none')
  assert.match(flagsTile(s).note, NEVER)
  assert.equal(flagsBadge(s), null)
})

test('a scan with issues: the count, in the tile and the badge', () => {
  const s = flagsFrom({ ok: true, status: 200, error: null, body: { present: true, scan: { issues: 8, ticks: 48 } } })
  assert.equal(s.state, 'ok')
  assert.equal(flagsTile(s).value, '8')
  assert.equal(flagsBadge(s)?.value, '8')
})

test('a scan with zero issues: tile says 0, no badge', () => {
  const s = flagsFrom({ ok: true, status: 200, error: null, body: { present: true, scan: { issues: 0, ticks: 3 } } })
  assert.equal(flagsTile(s).value, '0')
  assert.equal(flagsBadge(s), null)
})

test('the shell and the overview use this module, not a nullable count', () => {
  const ctx = fs.readFileSync(path.join(root, 'dashboard/components/shell/ShellContext.tsx'), 'utf8')
  const ov = fs.readFileSync(path.join(root, 'dashboard/components/shell/views/OverviewView.tsx'), 'utf8')
  const sh = fs.readFileSync(path.join(root, 'dashboard/components/shell/Shell.tsx'), 'utf8')
  assert.match(ctx, /flagsFrom\(/)
  assert.match(ov, /flagsTile\(/)
  assert.match(sh, /flagsBadge\(/)
  assert.doesNotMatch(ov, /flagCount === null/)
})
