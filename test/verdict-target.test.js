// r2-verdict-target — owner staff-mcp.
// Live bug, 29 Dec: one staff agent had open reports to two heads (th-ux and
// th-office). `verdict` ruled on the agent's LATEST report, so th-ux's acceptance of
// r2-drill landed on the drawer report meant for th-office, and the report th-ux
// meant had already been marked superseded by the unrelated report to th-office.
//
// Rules now:
//   - every report has an id; `report` prints it
//   - a report supersedes only an earlier open report to the SAME head
//   - `verdict --report <id>` rules on that report if it is open
//   - no --report while open reports are addressed to more than one head: refused,
//     with each open report's id and head listed
//   - only the head a report is addressed to rules on it (that head must be the
//     agent's own head, or a head-role agent); every earlier refusal still holds
//
// Run: node --test test/verdict-target.test.js

import { test, beforeEach, afterEach, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { sandbox, realTreeSnapshot } from './helpers.mjs'

const realBefore = realTreeSnapshot()
let sb
let runId
beforeEach(() => {
  sb = sandbox()
  runId = sb.newRun({
    agents: [
      { id: 'boss', name: 'Commander', role: 'commander', department: 'executive', designation: 'chief-of-staff', title: 'Commander', model: 'opus', reportsTo: null, skills: ['myarmy'] },
      { id: 'th-ux', name: 'UX head', role: 'tech-head', designation: 'architect', title: 'UX', model: 'opus', reportsTo: 'boss', skills: ['code-review-and-quality'] },
      { id: 'th-office', name: 'Office head', role: 'tech-head', designation: 'architect', title: 'Office', model: 'opus', reportsTo: 'boss', skills: ['code-review-and-quality'] },
      { id: 'staff-drill', name: 'Drill', role: 'staff', designation: 'software-developer', title: 'Builder', model: 'opus', reportsTo: 'th-ux', skills: ['test-driven-development'] },
      { id: 'staff-peer', name: 'Peer', role: 'staff', designation: 'software-developer', title: 'Builder', model: 'opus', reportsTo: 'th-ux', skills: ['test-driven-development'] },
      { id: 'qa-x', name: 'QA', role: 'qa', designation: 'qa-analyst-and-tester', title: 'Breaker', model: 'opus', reportsTo: 'th-ux', skills: ['code-review-and-quality'] },
    ],
  })
})
afterEach(() => sb.cleanup())
after(() => assert.deepEqual(realTreeSnapshot(), realBefore, 'tests touched the real roles/ or created a real test run'))

const reports = (id = 'staff-drill') => sb.readRun(runId, 'army.json').agents.find(x => x.id === id).reports
function report(summary, evidence, ...extra) {
  const r = sb.run('report', '--run', runId, '--agent', 'staff-drill', '--summary', summary, '--evidence', evidence, ...extra)
  assert.equal(r.code, 0, r.err)
  const id = r.out.trim()
  assert.match(id, /^rep-/, `report did not print its id: ${JSON.stringify(r.out)}`)
  return id
}
const verdict = (...a) => sb.run('verdict', '--run', runId, '--agent', 'staff-drill', ...a)
const byId = (id) => reports().find(r => r.id === id)

// The live shape: r2-drill to the agent's own head, then a drawer report to th-office.
function liveShape() {
  const drill = report('The department drill-down opens for every department. r2-drill', 'node --test -> 12 pass')
  const drawer = report('drawer for the office', 'node --test -> 3 pass', '--to', 'th-office')
  return { drill, drawer }
}

test('every report gets an id, printed by `report` and stored on the record', () => {
  const id = report('one', 'ev')
  assert.equal(reports().at(-1).id, id)
})

test('live bug: a report to th-office does not supersede the open report to th-ux', () => {
  const { drill, drawer } = liveShape()
  assert.equal(byId(drill).verdict, 'submitted', 'the report to th-ux was superseded by a report to a different head')
  assert.equal(byId(drawer).verdict, 'submitted')
})

test('live bug: verdict without --report, with open reports to two heads, is refused and lists both', () => {
  const { drill, drawer } = liveShape()
  const r = verdict('--verdict', 'accepted', '--by', 'th-ux', '--evidence', 'th-ux reran: node --test -> 12 pass')
  assert.notEqual(r.code, 0, 'an ambiguous verdict was accepted')
  assert.match(r.err, /more than one head/)
  assert.ok(r.err.includes(drill) && r.err.includes('th-ux'), r.err)
  assert.ok(r.err.includes(drawer) && r.err.includes('th-office'), r.err)
  assert.match(r.err, /--report <reportId>/)
  assert.equal(byId(drill).verdict, 'submitted')
  assert.equal(byId(drawer).verdict, 'submitted')
})

test('live bug: verdict --report <drill> by th-ux rules on the drill report and leaves the drawer open', () => {
  const { drill, drawer } = liveShape()
  const r = verdict('--report', drill, '--verdict', 'accepted', '--by', 'th-ux', '--evidence', 'th-ux reran: node --test -> 12 pass')
  assert.equal(r.code, 0, r.err)
  assert.equal(byId(drill).verdict, 'accepted')
  assert.equal(byId(drill).verifiedBy, 'th-ux')
  assert.equal(byId(drawer).verdict, 'submitted', 'the drawer report was touched')
  const h = sb.readRun(runId, 'army.json').handoffs.at(-1)
  assert.equal(h.tag, 'APPROVED')
  assert.equal(h.report, drill)
})

test('th-office rules on the drawer report addressed to it; th-ux may not', () => {
  const { drill, drawer } = liveShape()
  const wrong = verdict('--report', drawer, '--verdict', 'accepted', '--by', 'th-ux', '--evidence', 'th-ux reran it')
  assert.notEqual(wrong.code, 0, 'th-ux ruled on a report addressed to th-office')
  assert.match(wrong.err, /addressed to th-office/)
  const ok = verdict('--report', drawer, '--verdict', 'accepted', '--by', 'th-office', '--evidence', 'th-office reran: node --test -> 3 pass')
  assert.equal(ok.code, 0, ok.err)
  assert.equal(byId(drawer).verdict, 'accepted')
  assert.equal(byId(drill).verdict, 'submitted')
  // With one head left open, a plain verdict is unambiguous again.
  const plain = verdict('--verdict', 'accepted', '--by', 'th-ux', '--evidence', 'th-ux reran: node --test -> 12 pass')
  assert.equal(plain.code, 0, plain.err)
  assert.equal(byId(drill).verdict, 'accepted')
})

test('a resubmit supersedes only the earlier open report to the same head', () => {
  const { drill, drawer } = liveShape()
  const drill2 = report('The department drill-down works on the second try. r2-drill', 'node --test -> 13 pass')
  assert.equal(byId(drill).verdict, 'superseded')
  assert.equal(byId(drill2).supersedes, byId(drill).at)
  assert.equal(byId(drawer).verdict, 'submitted', 'a resubmit to th-ux superseded the report to th-office')
  const drawer2 = report('drawer again', 'node --test -> 4 pass', '--to', 'th-office')
  assert.equal(byId(drawer).verdict, 'superseded')
  assert.equal(byId(drill2).verdict, 'submitted')
  assert.equal(byId(drawer2).verdict, 'submitted')
})

test('the round carries per head: a send-back from th-ux does not raise the round of th-office work', () => {
  const { drill } = liveShape()
  assert.equal(verdict('--report', drill, '--verdict', 'changes-requested', '--by', 'th-ux', '--reason', 'drill link 404').code, 0)
  const drill2 = report('The department drill-down is fixed. r2-drill', 'node --test -> 12 pass')
  assert.equal(byId(drill2).round, 1)
  const drawer2 = report('drawer v2', 'node --test -> 4 pass', '--to', 'th-office')
  assert.equal(byId(drawer2).round, 0, 'th-office work picked up th-ux round count')
})

test('--report naming a superseded, ruled or unknown report is refused', () => {
  const first = report('one', 'ev one')
  const second = report('two', 'ev two')
  const sup = verdict('--report', first, '--verdict', 'accepted', '--by', 'th-ux', '--evidence', 'reran')
  assert.notEqual(sup.code, 0)
  assert.match(sup.err, new RegExp(`${first} was superseded by ${second}`))
  assert.equal(verdict('--report', second, '--verdict', 'accepted', '--by', 'th-ux', '--evidence', 'th-ux reran: ok').code, 0)
  const again = verdict('--report', second, '--verdict', 'rejected', '--by', 'th-ux', '--reason', 'flip it')
  assert.notEqual(again.code, 0)
  assert.match(again.err, /already accepted/)
  const none = verdict('--report', 'rep-nope', '--verdict', 'accepted', '--by', 'th-ux', '--evidence', 'x')
  assert.notEqual(none.code, 0)
  assert.match(none.err, /no report rep-nope for staff-drill/)
  assert.equal(byId(second).verdict, 'accepted')
})

test('one head, the old flow: plain verdict rules on the latest open report', () => {
  report('one', 'ev one')
  const two = report('two', 'ev two')
  const r = verdict('--verdict', 'accepted', '--by', 'th-ux', '--evidence', 'th-ux reran: 2 pass')
  assert.equal(r.code, 0, r.err)
  assert.equal(byId(two).verdict, 'accepted')
  const again = verdict('--verdict', 'accepted', '--by', 'th-ux', '--evidence', 'th-ux reran again')
  assert.notEqual(again.code, 0)
  assert.match(again.err, /already accepted/)
})

test('every earlier refusal still holds with --report', () => {
  const { drill, drawer } = liveShape()
  const cases = [
    [['--report', drill, '--verdict', 'accepted', '--by', 'th-ux'], /--evidence .* is required to accept/],
    [['--report', drill, '--verdict', 'accepted', '--evidence', 'reran'], /--by <agentId> is required to accept/],
    [['--report', drill, '--verdict', 'accepted', '--by', 'th-ux', '--evidence', 'node --test -> 12 pass'], /transcribed, not verified/],
    [['--report', drill, '--verdict', 'accepted', '--by', 'staff-drill', '--evidence', 'mine'], /cannot rule on their own report/],
    [['--report', drill, '--verdict', 'accepted', '--by', 'rafiul', '--evidence', 'reran'], /--by rafiul is not an agent in this run/],
    [['--report', drill, '--verdict', 'accepted', '--by', 'qa-x', '--evidence', 'reran'], /only th-ux rules on staff-drill's report/],
    [['--report', drill, '--verdict', 'changes-requested', '--by', 'th-ux'], /--reason .* is required/],
    [['--report', drill, '--verdict', 'maybe', '--by', 'th-ux'], /--verdict must be one of/],
    [['--report', drawer, '--verdict', 'accepted', '--by', 'boss', '--evidence', 'reran'], /addressed to th-office/],
  ]
  for (const [argv, err] of cases) {
    const r = verdict(...argv)
    assert.notEqual(r.code, 0, `accepted: ${argv.join(' ')}`)
    assert.match(r.err, err, argv.join(' '))
  }
  assert.equal(byId(drill).verdict, 'submitted')
  assert.equal(byId(drawer).verdict, 'submitted')
})

// ---- round 1 (th-sys): --to is checked when the report is FILED, before anything is
// written. It must name an agent of this run whose role is tech-head, manager or
// commander; the agent's own reportsTo is always fine.
function refusedAtFiling(to, why) {
  const before = sb.readRun(runId, 'army.json')
  const evBefore = sb.events(runId).length
  const r = sb.run('report', '--run', runId, '--agent', 'staff-drill', '--summary', 's', '--evidence', 'e', '--to', to)
  assert.notEqual(r.code, 0, `--to ${to} was accepted at filing`)
  assert.ok(r.err.includes(to), `refusal does not name ${to}: ${r.err}`)
  assert.match(r.err, why)
  assert.equal(r.out, '', 'a refused report printed an id')
  assert.deepEqual(sb.readRun(runId, 'army.json'), before, `--to ${to}: army.json changed on a refused report`)
  assert.equal(sb.events(runId).length, evBefore, `--to ${to}: an event was written on a refused report`)
}

test('--to a staff peer is refused at filing, nothing written', () => refusedAtFiling('staff-peer', /role staff, not a head/))
test('--to a qa agent is refused at filing, nothing written', () => refusedAtFiling('qa-x', /role qa, not a head/))
test('--to an id that is not in this run is refused at filing (a head of another run)', () => refusedAtFiling('th-sys', /not an agent of this run/))
test('--to nobody is refused at filing', () => refusedAtFiling('nobody', /not an agent of this run/))
test('--to rafiul or any human name is refused at filing', () => {
  for (const h of ['rafiul', 'Rafiul', 'human', 'owner']) refusedAtFiling(h, /a person, not an agent/)
})
test('--to with no value is refused at filing', () => {
  const r = sb.run('report', '--run', runId, '--agent', 'staff-drill', '--summary', 's', '--evidence', 'e', '--to')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /--to needs an agent id/)
})
test('--to a head, a commander, or the agent\'s own head is accepted', () => {
  report('own head', 'ev', '--to', 'th-ux')
  report('other head', 'ev', '--to', 'th-office')
  report('commander', 'ev', '--to', 'boss')
  assert.deepEqual(reports().map(r => r.to), ['th-ux', 'th-office', 'boss'])
})

test('a report to a head other than reportsTo writes a warn feed line naming both heads', () => {
  report('drawer', 'ev', '--to', 'th-office')
  const warns = sb.events(runId).filter(e => e.level === 'warn' && e.agent === 'staff-drill')
  assert.equal(warns.length, 1, JSON.stringify(sb.events(runId).slice(-3)))
  assert.equal(warns[0].msg, 'staff-drill reported to th-office, not its own head th-ux')
})
test('a report to its own head, named or implied, writes no warn line', () => {
  report('implied', 'ev')
  report('named', 'ev', '--to', 'th-ux')
  assert.equal(sb.events(runId).filter(e => e.level === 'warn').length, 0)
})

test('verdict still refuses a non-head addressee on an old record (defence in depth)', () => {
  const id = report('to my head', 'ev')
  // An older record, written before filing-time checks, addressed to a staff peer.
  const army = sb.readRun(runId, 'army.json')
  army.agents.find(x => x.id === 'staff-drill').reports.at(-1).to = 'staff-peer'
  fs.writeFileSync(`${sb.root}/runs/${runId}/army.json`, JSON.stringify(army, null, 2))
  const r = verdict('--report', id, '--verdict', 'accepted', '--by', 'staff-peer', '--evidence', 'peer reran')
  assert.notEqual(r.code, 0, 'a staff peer accepted a report addressed to it')
  assert.match(r.err, /not a head/)
})
