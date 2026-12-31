// Run: node --test dashboard/test/open-reports.test.ts
//
// s-dash-reports, 31 December 2026. One agent can have several reports waiting, one per task.
// Every place that read only the last one is asked here, with the same four records:
// two open reports, an open one with a newer accepted one, a record from before the new
// fields, and a run that has ended, where nothing waits any more.
import test from 'node:test'
import assert from 'node:assert/strict'
import { ceoQueue } from '../lib/office/ceo.ts'
import { officeFrame, standingAtHeads } from '../lib/office/movement.ts'
import { rulingWord } from '../lib/office/bubbles.ts'
import { roomViews } from '../lib/office/rooms.ts'
import { waitingReportCount } from '../components/shell/drawerModel.ts'
import { reportCounts, reportRows } from '../components/sections/reports/shape.ts'
import { lastAndOpen, openReports, reportTasks, reportWith, reportsPerHead, roundsText } from '../lib/reports.ts'

const NOW = Date.parse('2026-12-31T00:00:00Z')
const rep = (min: number, verdict: string | undefined, to: string | null = 'h', more = {}) =>
  ({ id: `rep-${min}`, at: new Date(NOW - min * 60_000).toISOString(), to, summary: `Work ${min}.`, evidence: '', verdict, round: 0, tasks: [`t${min}`], ...more })
/** As they were written before 29 December: no id, no round, no tasks, and at first no verdict. */
const old = (min: number, verdict: string | undefined, to: string | null = 'h') =>
  ({ at: new Date(NOW - min * 60_000).toISOString(), to, summary: `Old work ${min}.`, evidence: '', verdict })
const person = (id: string, reportsTo: string | null, reports: object[] = [], state = 'working') =>
  ({ id, name: id.toUpperCase(), role: 'staff', title: id, reportsTo, state, task: '', skills: [], tools: [], tasks: [], reports, counts: { done: 0, failed: 0 }, lastBeat: new Date(NOW).toISOString() })
const run = (reports: object[], phase = 'running', state = 'working') =>
  ({ runId: 'r', phase, approvals: [], events: [], messages: [], agents: [person('h', null), person('g', null), person('s', 'h', reports, state)], tasks: [{ id: 't9', title: 'The ninth task' }] }) as never as Parameters<typeof officeFrame>[0] & Parameters<typeof ceoQueue>[0][0] & Parameters<typeof reportWith>[2] & Parameters<typeof reportTasks>[1]
const frame = (r: ReturnType<typeof run>) => officeFrame(r, NOW).agents.s
const upper = (id: string) => id.toUpperCase()

/** Reports to one head, and how many of them wait. */
const CASES: [string, object[], number][] = [
  ['two open', [rep(9, 'submitted'), rep(5, 'submitted')], 2],
  ['the older one open, the newer one accepted', [rep(9, 'submitted'), rep(5, 'accepted')], 1],
  ['the older one open, the newer one sent back', [rep(9, 'submitted'), rep(5, 'changes-requested')], 1],
  ['one accepted, one open', [rep(9, 'accepted'), rep(5, 'submitted')], 1],
  ['an old record', [old(9, 'submitted')], 1],
  ['an old record with no verdict', [old(9, undefined)], 1],
  ['an old record, then a new accepted one', [old(9, undefined), rep(5, 'accepted')], 1],
  ['none open', [rep(9, 'superseded'), rep(5, 'accepted')], 0],
]
/** The same reports, sent to nobody on the run, so they are Rafiul's to read. */
const toRafiul = (reports: object[]) => reports.map((r) => ({ ...r, to: null }))

for (const [name, reports, n] of CASES) {
  test(`${name}: the CEO room and the drawer count ${n}, each with its own words`, () => {
    const r = run(toRafiul(reports))
    const q = ceoQueue([r], undefined, 'r')
    assert.equal(q.count, n)
    assert.equal(new Set(q.reports.map((x) => x.id)).size, n)
    assert.equal(new Set(q.reports.map((x) => x.summary)).size, n)
    assert.equal(waitingReportCount([r]), n)
  })
  test(`${name}: the head's tray holds ${n}, and the person ${n ? 'stands there' : 'is at their own desk'}`, () => {
    const r = run(reports)
    assert.equal(reportsPerHead(r).h ?? 0, n)
    assert.equal(openReports(r.agents[2], r).length, n)
    assert.deepEqual(standingAtHeads(r, [], NOW), n ? [{ agent: 's', head: 'h' }] : [])
    assert.equal(frame(r).at, n ? 'head' : 'desk')
    assert.equal(frame(r).reportsWith.length, n)
  })
  test(`${name}: nothing waits in a run that is done or stopped`, () => {
    for (const phase of ['done', 'stopped']) {
      assert.equal(ceoQueue([run(toRafiul(reports), phase)], undefined, 'r').count, 0, phase)
      assert.equal(waitingReportCount([run(toRafiul(reports), phase)]), 0, phase)
      const r = run(reports, phase)
      assert.deepEqual([reportsPerHead(r), openReports(r.agents[2], r), frame(r).at], [{}, [], 'desk'], phase)
      const counts = reportCounts(reportRows(r as never))
      assert.deepEqual([counts.waiting, counts.unchecked ?? 0, counts.total], [0, n, reports.length], phase)
    }
    assert.equal(reportCounts(reportRows(run(reports) as never)).waiting, n)
  })
}

test('an open ask in a run that ended is still shown: only reports stop waiting there', () => {
  const r = { ...run([], 'stopped') as object, approvals: [{ id: 'a', state: 'open', agent: 's', at: '1', question: 'ok?' }] } as never
  assert.equal(ceoQueue([r], undefined, 'r').count, 1)
})

test('someone whose own state is done still stands with the older report', () => {
  assert.equal(frame(run([rep(9, 'submitted'), rep(5, 'accepted')], 'running', 'done')).at, 'head')
})

test('the office says how many, and with whom: they stand where the oldest one waits', () => {
  const word = (reports: object[]) => rulingWord(frame(run(reports)), upper)
  assert.equal(word([rep(9, 'submitted')]), 'report with H, waiting for a ruling')
  assert.equal(word([rep(9, 'submitted'), rep(5, 'submitted')]), '2 reports with H, waiting for a ruling')
  const two = run([rep(9, 'submitted', 'g'), rep(5, 'submitted')])
  assert.equal(frame(two).head, 'g')
  assert.equal(rulingWord(frame(two), upper), '2 reports with G and H, waiting for a ruling')
  const room = (reports: object[]) => {
    const r = run(reports)
    const floor = { zones: [{ id: 'dev', label: 'Dev', occupants: ['s'], rect: null }] }
    return roomViews(floor as never, r as never, null, {}, officeFrame(r, NOW).agents).find((v) => v.id === 'dev')!.occupants[0].word
  }
  assert.equal(room([rep(9, 'submitted')]), "at H's desk with a report")
  assert.equal(room([rep(9, 'submitted'), rep(5, 'submitted')]), "at H's desk with one of 2 reports that wait")
})

test('what each is about, and who it is with', () => {
  const r = run([])
  assert.equal(reportWith({ to: 'g' }, { reportsTo: 'h' }, r), 'G')
  assert.equal(reportWith({ to: null }, { reportsTo: null }, r), 'you')
  assert.equal(reportTasks({ tasks: ['t9', 'gone'] }, r), 'The ninth task')
  assert.equal(reportTasks({}, r), '')
})

test('the round shown is that of the work that waits, not of the newest report', () => {
  const r = run([])
  const s = (reports: object[]) => person('s', 'h', reports) as never
  assert.equal(roundsText(s([rep(9, 'submitted', 'h', { round: 2 }), rep(5, 'accepted')]), r), '2 of 3')
  assert.equal(roundsText(s([rep(9, 'submitted', 'h', { round: 2 }), rep(5, 'submitted')]), r), '2 of 3, 0 of 3, one for each report that waits')
  assert.equal(roundsText(s([rep(9, 'accepted', 'h', { round: 2 }), rep(5, 'accepted', 'h', { round: 1 })]), r), '1 of 3')
  assert.equal(roundsText(s([old(9, 'submitted')]), r), null)
})

test('a short list of last reports keeps an older one that still waits', () => {
  const many = [rep(20, 'submitted'), ...[9, 8, 7, 6, 5].map((m) => rep(m, 'accepted'))]
  assert.deepEqual(lastAndOpen(person('s', 'h', many) as never, 5).map((r) => r.id), ['rep-20', 'rep-9', 'rep-8', 'rep-7', 'rep-6', 'rep-5'])
  assert.equal(lastAndOpen(person('s', 'h', [rep(20, 'accepted'), ...many.slice(1)]) as never, 5).length, 5)
})
