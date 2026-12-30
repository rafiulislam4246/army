// One Pause motion control in the Office view (WCAG 2.2.2, BRIEF "one motion slot").
// The shell passes `paused` to OfficeView; then the shell's button drives the office's
// movement queue and the view hides its own. With no prop, the view keeps its own
// button (the standalone /office proof route, staff-office's freeze proof).
//
// Run: node --test test/office-pause.test.js

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pauseControl } from '../dashboard/lib/office/pause.ts'
import { officeFrame, scheduleTrips } from '../dashboard/lib/office/movement.ts'

const T0 = Date.parse('2026-12-29T10:00:00.000Z')
const iso = (ms) => new Date(ms).toISOString()
const agent = (id, role, reportsTo) => ({ id, name: id, role, title: id, reportsTo, state: 'working', task: '', note: '',
  skills: [], tools: [], tasks: [], etaMinutes: null, etaAt: null, startedAt: iso(T0), lastBeat: iso(T0), reports: [], counts: { done: 0, failed: 0 } })
const run = { agents: [agent('h', 'tech-head', null), agent('s', 'staff', 'h')], approvals: [],
  events: [{ at: iso(T0), kind: 'report', agent: 's', to: 'h', level: 'ok', msg: 's -> h: done' }] }

test('no prop: the view owns the pause, shows its own button, and its own state drives it', () => {
  assert.deepEqual(pauseControl(undefined, false), { paused: false, ownButton: true })
  assert.deepEqual(pauseControl(undefined, true), { paused: true, ownButton: true })
})

test('shell prop: the shell owns it, the view hides its button, and the prop wins over own state', () => {
  assert.deepEqual(pauseControl(true, false), { paused: true, ownButton: false })
  assert.deepEqual(pauseControl(false, true), { paused: false, ownButton: false })
})

test('the resolved pause is what stops the walk in the movement queue', () => {
  const mid = T0 + 1000
  assert.ok(scheduleTrips(run.events, run.agents).length === 1)
  assert.ok(officeFrame(run, mid, { paused: pauseControl(false, true).paused }).active, 'shell says play: the walk plays')
  assert.equal(officeFrame(run, mid, { paused: pauseControl(true, false).paused }).active, null, 'shell says pause: nothing walks')
})

test('OfficeView wires it: the prop exists, the resolver is used, and its own button is conditional', () => {
  const src = readFileSync(new URL('../dashboard/components/office/OfficeView.tsx', import.meta.url), 'utf8')
  assert.match(src, /paused\?: boolean/)
  assert.match(src, /onPausedChange\?: \(paused: boolean\) => void/)
  assert.match(src, /pauseControl\(pausedProp, ownPaused\)/)
  assert.match(src, /\{ownButton \? \(\s*<button type="button" className="ofc-pause"/)
  assert.equal((src.match(/className="ofc-pause"/g) ?? []).length, 1, 'one pause button in the view')
})
