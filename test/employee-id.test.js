// s-ids (docs/PLAN-CONVERSATION.md section 7, S2; Rafiul's order msg-my8hgbzq-h024): every
// person has one lasting employee id, the same on every run. Part one is the hole found in
// s-hire: nobody may be put on a run under Rafiul's name, or as "assigned by" him, from a shell.
//
// Run: node --test test/employee-id.test.js

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { sandbox, realTreeSnapshot, REPO } from './helpers.mjs'

const realCompany = () => fs.readFileSync(path.join(REPO, 'company.json'), 'utf8')
const NAME = 'Supervisor (watcher)'
let sb, realBefore, companyBefore, loopOuter
before(() => {
  realBefore = realTreeSnapshot(); companyBefore = realCompany()
  loopOuter = process.env.ARMY_SUPERVISOR; process.env.ARMY_SUPERVISOR = 'off'
  sb = sandbox()
})
after(() => {
  sb.cleanup()
  if (loopOuter === undefined) delete process.env.ARMY_SUPERVISOR; else process.env.ARMY_SUPERVISOR = loopOuter
  assert.deepEqual(realTreeSnapshot(), realBefore, 'tests touched the real roles/ or created a real test run')
  assert.equal(realCompany(), companyBefore, 'tests touched the real company.json')
})

const ok = (r) => { assert.equal(r.code, 0, r.err); return r }
const armyFile = (runId) => path.join(sb.root, 'runs', runId, 'army.json')
const army = (runId) => JSON.parse(fs.readFileSync(armyFile(runId), 'utf8'))
const agent = (runId, id) => army(runId).agents.find(x => x.id === id)
const people = () => JSON.parse(fs.readFileSync(path.join(sb.root, 'company.json'), 'utf8')).employees
const person = (id) => people().find(e => e.id === id)
const edit = (runId, fn) => { const a = army(runId); fn(a); fs.writeFileSync(armyFile(runId), JSON.stringify(a, null, 2)) }
const DEV = ['--role', 'staff', '--department', 'engineering', '--designation', 'software-developer']
const hire = (runId, id, ...extra) => sb.run('hire', '--run', runId, '--id', id, '--name', `Person ${id}`, ...DEV, ...extra)
const asSupervisor = (runId, ...extra) => {
  const r = spawnSync(process.execPath, [sb.cli, 'hire', '--run', runId, '--id', 'supervisor', '--role', 'qa', '--department', 'operations', '--skills', 'x', ...extra],
    { cwd: sb.root, encoding: 'utf8', env: { ...process.env, ARMY_SKIP_SKILL_CHECK: '1', ARMY_SUPERVISOR_SELF: '1' } })
  return { code: r.status, out: r.stdout, err: r.stderr }
}
function plan(runId, agents) {
  const f = path.join(sb.root, `plan-${runId}.json`)
  fs.writeFileSync(f, JSON.stringify({ agents, tasks: [] }))
  return sb.run('plan', '--run', runId, '--file', f)
}
const row = (id, extra = {}) => ({ id, name: `Person ${id}`, role: 'staff', department: 'engineering', designation: 'software-developer', skills: ['x'], ...extra })
const emptyRun = () => ok(sb.run('run:new', '--name', 'test project', '--root', sb.root)).out.trim()
const addPerson = (name, ...extra) => ok(sb.run('company', '--add', '--name', name, '--department', 'engineering', '--designation', 'software-developer', ...extra)).out.split(':')[0]

// Everything a refusal could have written: the run's files and company.json.
function bytes(runId) {
  const dir = path.join(sb.root, 'runs', runId)
  const files = fs.readdirSync(dir, { recursive: true }).sort().map(f => path.join(dir, f)).filter(f => fs.statSync(f).isFile())
  return [...files, path.join(sb.root, 'company.json')].map(f => [f, fs.readFileSync(f, 'utf8')])
}
function refused(runId, act, re) {
  const was = bytes(runId)
  const r = act()
  assert.equal(r.code, 1, `expected a refusal, got: ${r.out}`)
  assert.match(r.err, re)
  assert.deepEqual(bytes(runId), was, 'a refusal wrote something')
}

// ---- part one: nobody signs as Rafiul

test('an ordinary hire still works: plain names, names near his, and assigned by an agent', () => {
  const runId = sb.newRun()
  for (const [id, name] of [['a1', 'Docs'], ['a2', 'CEO room'], ['a3', 'ISP owner'], ['a4', 'Rafi'], ['a5', 'সহকারী'], ['a6', 'Meera'], ['a7', 'Human resources'],
    ['a9', 'Rafael'], ['b1', 'Rafiq'], ['b2', 'Rafiqul Islam'], ['b3', 'Rafi Ullah'], ['b4', 'Rafiullah'], ['b5', 'Raffaello'], ['b6', 'রাফি'], ['b7', 'রফিক'], ['b8', 'রফিকুল ইসলাম'], ['b9', 'রাফায়েল'],
    ['c1', 'রাফিউল্লাহ'], ['c2', 'Zoë Müller'], ['c3', 'Paweł'], ['c4', 'UI pages 1'], ['c5', 'Typography UI'], ['c6', 'Giraffe UI'], ['c7', "D'Souza (QA) · night"], ['c8', 'M3'],
    // s-stale: wrongly refused until 30 December
    ['theme', 'Theme'], ['d1', 'Rafi Luis'], ['d2', 'Rafi UI'], ['rafi-ui', 'Rafi — UI'], ['d3', 'Rafi Vince'], ['d4', 'Rafi Levi'], ['d5', 'Rafi Yulia'], ['d6', 'রাফি।']]) {
    ok(sb.run('hire', '--run', runId, '--id', id, '--name', name, ...DEV, '--assigned-by', 'th-test'))
    assert.deepEqual([agent(runId, id).name, agent(runId, id).assignedBy], [name, 'th-test'])
  }
  ok(hire(runId, 'a8'))
  assert.equal(agent(runId, 'a8').assignedBy, null)
})

const HIS = ['Rafiul', 'rafiul', ' RAFIUL ', 'Rafiul Islam', 'Mr. Rafiul', 'Rafiul (CEO)', 'R a f i u l', 'R.a.f.i.u.l', 'Raf\u200biul', 'Rаfiul', 'ＲＡＦＩＵＬ', 'Ráfiul', 'CEO', 'The CEO', 'Owner', 'the owner', 'Human', 'Me', 'রাফিউল',
  // round 1: spellings a person cannot tell apart from his
  'rafiul-islam', 'RafiuI', 'Rafiu1', 'Raf1ul', 'RAF1U1', 'Raf!ul', 'R@fiul', 'Rafiu|', 'Rafiuł', 'Rafıul', 'ʀᴀꜰɪᴜʟ', 'Ꭱafiul', 'Рафиул', 'Гafiul', '𝐑𝐚𝐟𝐢𝐮𝐥', 'Rafiull', 'Raffiul', 'Rafiuul', 'Rafeul', 'Rofiul', 'Rofi ul', 'Raphiul', 'MdRafiul', 'Rafiul Ahmed', '0wner', 'CE0', 'me!',
  'রাফিউল ইসলাম', 'রফিউল', 'রাফিয়ুল', 'রাফি\u09dfুল', 'রা ফি উল', 'রাফীউল', 'রাফিউ\u200cল', 'মোঃ রাফিউল', 'মোঃরফিউল', 'রাfiul', 'রোফিউল', 'সিইও', 'মালিক', 'राफिउल', 'رافيول', 'Raf¡ul', 'Rafiu।', 'Raf¡u।', 'Rafiu‖', 'Ra‽fiul', '¡Rafiul!', 'CEO¡', 'রাফিউল।', 'Rafi lul', 'Raf i UI', 'the me', '🅁🄰🄵🄸🅄🄻', '🅡🅐🅕🅘🅤🅛']

test('nobody is hired, planned or recorded under a name that reads as Rafiul', () => {
  const runId = sb.newRun()
  const planned = emptyRun()
  for (const name of HIS) {
    refused(runId, () => sb.run('hire', '--run', runId, '--id', 'x1', '--name', name, ...DEV), /reads as Rafiul/)
    refused(planned, () => plan(planned, [row('x1', { name })]), /reads as Rafiul/)
    refused(runId, () => sb.run('company', '--add', '--name', name, '--department', 'engineering'), /reads as Rafiul/)
  }
  refused(runId, () => sb.run('company', '--add', '--id', 'rafiul', '--name', 'X', '--department', 'engineering'), /rafiul/)
})

// The id is what the board shows when there is no name, and what "assigned by" prints.
const HIS_IDS = ['rafiul-islam', 'rafiul-ceo', 'rafiul2', 'rafiu1', 'raf1ul', 'mr-rafiul', 'r-a-f-i-u-l', 'the-owner', 'the-ceo']
test('an id that reads as Rafiul is refused, with a name or without, by hire, plan and company --add', () => {
  const runId = sb.newRun()
  const planned = emptyRun()
  for (const id of HIS_IDS) {
    for (const name of [[], ['--name', 'Zed']]) {
      refused(runId, () => sb.run('hire', '--run', runId, '--id', id, ...name, ...DEV), /reads as Rafiul/)
      refused(runId, () => sb.run('company', '--add', '--id', id, ...name, '--department', 'engineering'), /reads as Rafiul/)
    }
    refused(planned, () => plan(planned, [row(id, { name: undefined })]), /reads as Rafiul/)
    refused(planned, () => plan(planned, [row(id)]), /reads as Rafiul/)
  }
  // With neither an id nor a name the row is named after its job, so that is checked as well.
  ok(plan(planned, [row(undefined, { id: undefined, name: undefined })]))
  assert.deepEqual(army(planned).agents.map(a => [a.id, a.name]), [['staff', 'staff']])
})

test('an older row or record that reads as Rafiul gives nobody an id or a place', () => {
  const runId = sb.newRun()
  edit(runId, a => { a.agents.push({ ...a.agents[1], id: 'rafiul-islam', name: 'rafiul-islam', employeeId: null, reports: [] }) })
  refused(runId, () => sb.run('employee', '--run', runId, '--agent', 'rafiul-islam'), /reads as Rafiul/)
  refused(runId, () => hire(runId, 'x1', '--assigned-by', 'rafiul-islam'), /reads as Rafiul/)
  const f = path.join(sb.root, 'company.json')
  const was = fs.readFileSync(f, 'utf8')
  const c = JSON.parse(was)
  c.employees.push({ id: 'emp-900', name: 'Rafiul Islam', department: 'engineering', designation: 'software-developer', floor: 7 })
  fs.writeFileSync(f, JSON.stringify(c, null, 2))
  try {
    refused(runId, () => sb.run('hire', '--run', runId, '--id', 'x1', '--employee', 'emp-900', '--role', 'staff'), /reads as Rafiul/)
    refused(runId, () => sb.run('hire', '--run', runId, '--id', 'x1', '--name', 'Zed', '--employee', 'emp-900', '--role', 'staff'), /reads as Rafiul/)
    refused(runId, () => sb.run('employee', '--run', runId, '--agent', 'staff-a', '--to', 'emp-900'), /reads as Rafiul|already/)
    const planned = emptyRun()
    refused(planned, () => plan(planned, [row('x1', { employeeId: 'emp-900' })]), /reads as Rafiul/)
  } finally { fs.writeFileSync(f, was) }
})

test('a plan names a person with text: an object, a list, a number or a flag is refused as an id, a name or assigned by', () => {
  const planned = emptyRun()
  ok(plan(planned, [row('th'), row('x1', { assignedBy: 'th' }), row('x2', { assignedBy: null }), row('x3', { assignedBy: '' })]))
  assert.deepEqual(army(planned).agents.map(a => a.assignedBy), [null, 'th', null, null])
  for (const bad of [{ first: 'Rafiul' }, ['Zed'], 7, 0, true, false]) {
    refused(planned, () => plan(planned, [row('x1', { name: bad })]), /name .* is not text/)
    refused(planned, () => plan(planned, [row('x1', { id: bad })]), /id .* is not text/)
    refused(planned, () => plan(planned, [row('x1'), row('x2', { assignedBy: bad })]), /assigned by .* is not text/)
  }
})

test('assigned by is an agent of the planned roster, whoever was on the draft before', () => {
  const planned = emptyRun()
  ok(plan(planned, [row('th'), row('x1', { assignedBy: 'th' })]))
  for (const by of ['ghost', 'rafiul-islam', 'x1']) refused(planned, () => plan(planned, [row('th'), row('x1', { assignedBy: by })]), /assigned.by/)
  refused(planned, () => plan(planned, [row('new-head'), row('x1', { assignedBy: 'th' })]), /th is not an agent in this plan/)
})

test('nobody reports to Rafiul by name, or to somebody who is not an agent id', () => {
  const runId = sb.newRun()
  const planned = emptyRun()
  ok(hire(runId, 'h1', '--reports-to', 'th-test'))
  assert.equal(agent(runId, 'h1').reportsTo, 'th-test')
  for (const who of ['rafiul', 'Rafiul', 'rafiul-islam', 'raf1ul', 'the-owner', 'ceo', 'Raf¡ul', '   ', 'th test']) {
    refused(runId, () => hire(runId, 'x1', '--reports-to', who), /--reports-to/)
    refused(planned, () => plan(planned, [row('x1', { reportsTo: who })]), /reports-to|reports to/)
  }
})

test('a name with no letter or number in it is refused by hire, plan and company --add', () => {
  const runId = sb.newRun()
  const planned = emptyRun()
  for (const name of [' ', '   ', '\t', '\u00a0\u2003', '\u200b', '...', '—']) {
    refused(runId, () => sb.run('hire', '--run', runId, '--id', 'x1', '--name', name, ...DEV), /no letter or number/)
    refused(planned, () => plan(planned, [row('x1', { name })]), /no letter or number/)
    refused(runId, () => sb.run('company', '--add', '--id', 'emp-800', '--name', name, '--department', 'engineering'), /no letter or number/)
  }
})

test('nobody is hired or planned as assigned by Rafiul from a shell', () => {
  const runId = sb.newRun()
  const planned = emptyRun()
  for (const who of ['rafiul', 'Rafiul', 'ceo', 'owner', 'me', 'human', 'rafiul\u200b', 'rаfiul']) {
    refused(runId, () => hire(runId, 'x1', '--assigned-by', who), /--assigned-by|assignedBy/)
    refused(planned, () => plan(planned, [row('x1', { assignedBy: who })]), /assignedBy|--assigned-by/)
  }
})

test('the supervisor\'s own record takes its name and attribution from the code, whatever it is given', () => {
  for (const extra of [[], ['--name', 'Rafiul', '--assigned-by', 'rafiul'], ['--name', 'Boss', '--assigned-by', 'th-test']]) {
    const runId = sb.newRun()
    ok(asSupervisor(runId, ...extra))
    const s = agent(runId, 'supervisor')
    assert.deepEqual([s.name, s.assignedBy, s.employeeId], [NAME, null, null])
  }
  const planned = emptyRun()
  ok(plan(planned, [row('th'), { id: 'supervisor', name: 'Rafiul', assignedBy: 'rafiul', role: 'qa', department: 'operations', skills: ['x'] }]))
  const s = agent(planned, 'supervisor')
  assert.deepEqual([s.name, s.assignedBy, s.employeeId], [NAME, null, null])
})

test('leaving out --id does not get a shell the supervisor\'s place', () => {
  const runId = sb.newRun()
  refused(runId, () => sb.run('hire', '--run', runId, '--name', 'Supervisor', '--role', 'qa', '--department', 'operations', '--skills', 'x'), /only the supervisor hires itself/)
})

// ---- part two: one lasting id for each person

test('a hire without --employee works and ends with a new id and a record in company.json', () => {
  const runId = sb.newRun()
  const before = people().length
  const r = ok(hire(runId, 'staff-new'))
  const id = agent(runId, 'staff-new').employeeId
  assert.match(id, /^emp-\d{3,}$/)
  assert.match(r.out, new RegExp(`employee ${id}`))
  assert.equal(people().length, before + 1)
  const e = person(id)
  assert.deepEqual([e.name, e.department, e.designation, e.floor], ['Person staff-new', 'engineering', 'software-developer', 7])
  assert.match(ok(sb.run('company', '--list')).out, new RegExp(`engineering[^\\n]*\\n(    .*\\n)*    ${id}  Person staff-new  software-developer  · on 1 project\\n`))
})

test('one person on two runs keeps one id, and company --who lists both runs', () => {
  const one = sb.newRun(); const two = sb.newRun()
  ok(hire(one, 'staff-x'))
  const id = agent(one, 'staff-x').employeeId
  const count = people().length
  ok(sb.run('hire', '--run', two, '--id', 'staff-y', '--employee', id, '--role', 'staff'))
  assert.equal(agent(two, 'staff-y').employeeId, id)
  assert.equal(people().length, count, 'a second record was made for one person')
  const lines = ok(sb.run('company', '--who', id)).out.split('\n').filter(l => /^\s+project\s/.test(l))
  assert.equal(lines.length, 2)
  assert.ok(lines.some(l => l.includes(one)) && lines.some(l => l.includes(two)))
})

test('attaching an id changes that one field and nothing else on the run', () => {
  const runId = sb.newRun()
  ok(sb.run('report', '--run', runId, '--agent', 'staff-a', '--summary', 'The page loads now.', '--evidence', 'node --test -> 3 pass'))
  ok(sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'working', '--task', 'Fixing the page', '--note', 'half way', '--eta', '30'))
  edit(runId, a => a.agents.forEach(x => { x.employeeId = null }))
  const was = army(runId)
  const id = addPerson('Ana')
  ok(sb.run('employee', '--run', runId, '--agent', 'staff-a', '--to', id))
  const now = army(runId)
  assert.deepEqual({ ...now, updatedAt: 0 }, { ...was, updatedAt: 0, agents: was.agents.map(x => x.id === 'staff-a' ? { ...x, employeeId: id } : x) })
  const again = bytes(runId)
  ok(sb.run('employee', '--run', runId, '--agent', 'staff-a', '--to', id))
  assert.deepEqual(bytes(runId).filter(([f]) => /army|company/.test(f)), again.filter(([f]) => /army|company/.test(f)))
})

test('attaching without naming a person makes their record from the row', () => {
  const runId = sb.newRun()
  edit(runId, a => a.agents.forEach(x => { x.employeeId = null }))
  const was = army(runId).agents
  ok(sb.run('employee', '--run', runId, '--agent', 'staff-a'))
  const id = agent(runId, 'staff-a').employeeId
  assert.deepEqual(army(runId).agents, was.map(x => x.id === 'staff-a' ? { ...x, employeeId: id } : x))
  assert.deepEqual([person(id).name, person(id).department, person(id).designation], ['Staff A', 'engineering', 'software-developer'])
  // asked again, they keep it and no second record appears
  const count = people().length
  ok(sb.run('employee', '--run', runId, '--agent', 'staff-a'))
  assert.equal(agent(runId, 'staff-a').employeeId, id)
  assert.equal(people().length, count)
})

test('attach refuses an unknown id, a taken one, a second one, another job, the supervisor and a finished run', () => {
  const runId = sb.newRun()
  edit(runId, a => a.agents.forEach(x => { x.employeeId = null }))
  const to = (who, id) => () => sb.run('employee', '--run', runId, '--agent', who, ...(id === undefined ? [] : ['--to', id]))
  const ana = addPerson('Ana'); const ben = addPerson('Ben')
  const cy = ok(sb.run('company', '--add', '--name', 'Cy', '--department', 'sales')).out.split(':')[0]
  refused(runId, to('staff-a', 'emp-99999'), /no employee "emp-99999"/)
  refused(runId, to('nobody', ana), /no agent nobody/)
  refused(runId, to('staff-a', cy), /is in sales/)
  refused(runId, () => sb.run('employee', '--run', runId, '--agent', 'staff-a', '--to'), /--to needs/)
  ok(to('staff-a', ana)())
  refused(runId, to('staff-a', ben), /already .*emp-/)
  edit(runId, a => a.agents.push({ ...a.agents.find(x => x.id === 'staff-a'), id: 'staff-b', employeeId: null }))
  refused(runId, to('staff-b', ana), /already on this run as staff-a/)
  ok(asSupervisor(runId))
  refused(runId, to('supervisor', ben), /program, not a person/)
  refused(runId, to('supervisor'), /program, not a person/)
  edit(runId, a => { a.phase = 'done' })
  refused(runId, to('staff-b', ben), /this run is done/)
})

test('hire refuses an unknown id, a person already on the run, an empty --employee, and one for the supervisor', () => {
  const runId = sb.newRun()
  const ana = addPerson('Ana'); const dee = addPerson('Dee')
  ok(sb.run('hire', '--run', runId, '--id', 's1', '--employee', ana, '--role', 'staff'))
  refused(runId, () => hire(runId, 's2', '--employee', ana), /already on this run as s1/)
  refused(runId, () => hire(runId, 's2', '--employee', 'emp-99999'), /no employee "emp-99999"/)
  refused(runId, () => hire(runId, 's2', '--employee'), /--employee needs/)
  refused(runId, () => asSupervisor(runId, '--employee', dee), /program, not a person/)
})

test('a refused hire makes no employee record', () => {
  const runId = sb.newRun()
  refused(runId, () => hire(runId, 'staff-a'), /already on this run/)
  refused(runId, () => hire(runId, 's9', '--assigned-by', 'ghost'), /not an agent in this run/)
  edit(runId, a => { a.phase = 'running'; a.agents.push(...Array.from({ length: 8 }, (_, i) => ({ ...a.agents[1], id: `w${i}`, state: 'working', lastBeat: new Date().toISOString() }))) })
  refused(runId, () => hire(runId, 's9'), /ceiling/)
  edit(runId, a => { a.phase = 'stopped' })
})

test('planning gives every new person an id, never the supervisor, and planning again keeps them', () => {
  const runId = emptyRun()
  const ana = addPerson('Ana')
  const roster = [row('p1'), row('p2'), row('p3', { employeeId: ana }), { id: 'supervisor', name: NAME, role: 'qa', department: 'operations', skills: ['x'] }]
  const count = people().length
  ok(plan(runId, roster))
  const ids = () => Object.fromEntries(army(runId).agents.map(x => [x.id, x.employeeId]))
  const first = ids()
  assert.equal(first.p3, ana); assert.equal(first.supervisor, null)
  assert.match(first.p1, /^emp-/); assert.match(first.p2, /^emp-/)
  assert.equal(new Set([first.p1, first.p2, first.p3]).size, 3)
  assert.equal(people().length, count + 2)
  // again, with p1 renamed, p3's id left out, and one more person
  ok(plan(runId, [row('p1', { name: 'New name' }), row('p2'), row('p3'), roster[3], row('p4')]))
  const second = ids()
  assert.deepEqual({ ...second, p4: null }, { ...first, p4: null })
  assert.match(second.p4, /^emp-/)
  assert.equal(people().length, count + 3)
})

test('planning again with a corrected name or job corrects the record made for that person, and nobody else\'s', () => {
  const runId = emptyRun()
  const ana = addPerson('Ana')
  ok(plan(runId, [row('p1'), row('p2', { employeeId: ana })]))
  const id = agent(runId, 'p1').employeeId
  const moved = { department: 'design', designation: 'design-reviewer', name: 'Better name' }
  ok(plan(runId, [row('p1', moved), row('p2', { name: 'Called otherwise here' })]))
  assert.equal(agent(runId, 'p1').employeeId, id)
  assert.deepEqual([person(id).name, person(id).department, person(id).designation, person(id).floor], ['Better name', 'design', 'design-reviewer', 8])
  assert.equal(person(ana).name, 'Ana')
  // once they are on another run too, their record is not this plan's to change
  const other = emptyRun()
  ok(sb.run('hire', '--run', other, '--id', 'q', '--employee', id, '--role', 'staff'))
  refused(runId, () => plan(runId, [row('p1')]), /is in design/)
})

test('plan refuses an unknown id, two rows on one person, another job, and an id on the supervisor', () => {
  const runId = emptyRun()
  const ana = addPerson('Ana')
  refused(runId, () => plan(runId, [row('p0'), row('p1', { employeeId: 'emp-99999' })]), /no employee "emp-99999"/)
  refused(runId, () => plan(runId, [row('p0'), row('p1', { employeeId: ana }), row('p2', { employeeId: ana })]), /p1.*p2|p2.*p1/)
  refused(runId, () => plan(runId, [row('p1', { employeeId: ana, department: 'sales', designation: 'account-executive' })]), /is in engineering/)
  refused(runId, () => plan(runId, [row('p1'), { id: 'supervisor', employeeId: ana, role: 'qa', department: 'operations', skills: ['x'] }]), /program, not a person/)
  // a person kept from the last plan counts too
  ok(plan(runId, [row('p1', { employeeId: ana })]))
  refused(runId, () => plan(runId, [row('p1'), row('p2', { employeeId: ana })]), /p1.*p2|p2.*p1/)
  // refused for another reason, after the ids were worked out: still nothing written
  refused(runId, () => plan(runId, [row('p1'), row('p5', { reportsTo: 'ghost' })]), /not in the plan/)
})

test('a new id is never one that a run still uses, even when its record is gone', () => {
  const runId = sb.newRun()
  edit(runId, a => { a.agents[1].employeeId = 'emp-4000' })
  const next = emptyRun()
  ok(hire(next, 'staff-new'))
  assert.equal(agent(next, 'staff-new').employeeId, 'emp-4001')
})

test('eight hires at the same moment, on eight runs, give eight people eight ids', async () => {
  const runs = Array.from({ length: 8 }, () => sb.newRun())
  const count = people().length
  const codes = await Promise.all(runs.map(runId => new Promise(res => {
    spawn(process.execPath, [sb.cli, 'hire', '--run', runId, '--id', 'n1', '--name', 'N', ...DEV], { cwd: sb.root, env: { ...process.env, ARMY_SKIP_SKILL_CHECK: '1' } }).on('exit', res)
  })))
  assert.deepEqual(codes, Array(8).fill(0))
  const ids = runs.map(r => agent(r, 'n1').employeeId)
  assert.equal(new Set(ids).size, 8)
  assert.equal(people().length, count + 8)
  for (const id of ids) assert.ok(person(id), id)
})

test('help names the command and what it refuses', () => {
  const out = ok(sb.run('help')).out
  assert.match(out, /employee --run <id> --agent <id> \[--to <employeeId>\]/)
  assert.doesNotMatch(out, /--assigned-by <agentId\|rafiul>/)
})
