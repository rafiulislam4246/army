// staff-drill — r2-office-drawer: the drawer over the full-screen office.
// Run: node --test test/office-drawer.test.js

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runsInFilter, asksForDrawer, waitingReportCount, parseDrawerTab, DRAWER_TABS } from '../dashboard/components/shell/drawerModel.ts'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')

const A = { runId: 'a', project: 'A', agents: [{ id: 'cmd', reportsTo: null }, { id: 's1', reportsTo: 'cmd' }] }
const B = { runId: 'b', project: 'B', agents: [] }
const asks = [
  { id: 'q1', runId: 'a', at: '1', risky: false },
  { id: 'q2', runId: 'b', at: '2', risky: true },
  { id: 'q3', runId: 'a', at: '3', risky: false },
]

test('filter: undefined = the picked run, a runId = that run, null = every run', () => {
  assert.deepEqual(runsInFilter([A, B], 'a', undefined).map((r) => r.runId), ['a'])
  assert.deepEqual(runsInFilter([A, B], 'a', 'b').map((r) => r.runId), ['b'])
  assert.deepEqual(runsInFilter([A, B], 'a', null).map((r) => r.runId), ['a', 'b'])
})

test('asks: only the runs in the filter, the oldest first, the asked-for item on top', () => {
  assert.deepEqual(asksForDrawer(asks, [A], null).map((a) => a.id), ['q1', 'q3'])
  assert.deepEqual(asksForDrawer(asks, [A, B], 'q3').map((a) => a.id), ['q3', 'q1', 'q2'])
  assert.deepEqual(asksForDrawer(asks, [A, B], 'nope').map((a) => a.id), ['q1', 'q2', 'q3'])
})

test('waiting for Rafiul: latest report submitted, to null or off-roster, or author reportsTo null (staff-office rule)', () => {
  const run = {
    runId: 'r', agents: [
      { id: 'cmd', reportsTo: null, reports: [{ verdict: 'submitted', to: 'x' }] },
      { id: 'h', reportsTo: 'cmd', reports: [{ verdict: 'submitted', to: null }] },
      { id: 's', reportsTo: 'h', reports: [{ verdict: 'submitted', to: 'h' }] },
      { id: 't', reportsTo: 'h', reports: [{ verdict: 'submitted', to: 'h' }, { verdict: 'accepted', to: 'h' }] },
      { id: 'u', reportsTo: 'h', reports: [{ verdict: 'submitted', to: 'ghost' }] },
    ],
  }
  assert.equal(waitingReportCount([run]), 3)
})

test('tab param: only the four tabs', () => {
  assert.equal(parseDrawerTab('orders'), 'orders')
  assert.equal(parseDrawerTab('reports'), 'reports')
  assert.equal(parseDrawerTab('conversation'), 'conversation')
  assert.deepEqual(DRAWER_TABS, ['approvals', 'orders', 'reports', 'conversation'])
  assert.equal(parseDrawerTab('x'), 'approvals')
  assert.equal(parseDrawerTab(null), 'approvals')
})

test('the drawer reuses the section components, never a copy', () => {
  const d = read('dashboard/components/shell/OfficeDrawer.tsx')
  assert.match(d, /from '@\/components\/board\/Chamber'/)
  assert.match(d, /from '\.\/OrderBox'/)
  assert.match(d, /from '@\/components\/sections\/reports\/ReportsSection'/)
  assert.doesNotMatch(d, /fetch\('\/api\/answer'/, 'answering must stay in Chamber')
  assert.doesNotMatch(d, /fetch\('\/api\/msg'/, 'ordering must stay in OrderBox')
})

test('the drawer is a real dialog: aria-modal, heading, labelled close, Escape preventDefault, focus return', () => {
  const d = read('dashboard/components/shell/OfficeDrawer.tsx')
  assert.match(d, /aria-modal="true"/)
  assert.match(d, /aria-labelledby=/)
  assert.match(d, /aria-label="Close the drawer"/)
  assert.match(d, /preventDefault\(\)/)
  assert.match(d, /opener/)
})

test('OfficeSlot opens it with a button and the a key', () => {
  const s = read('dashboard/components/shell/OfficeSlot.tsx')
  assert.match(s, /OfficeDrawer/)
  assert.match(s, /key [!=]== 'a'/)
  assert.match(s, /data-testid="drawer-open"/)
})
