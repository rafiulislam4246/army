// s-lessons: `army lesson` gives a role a lesson from docs/LESSONS-PROPOSED.md that Rafiul
// approved, in roles/<designation>/LESSONS.md. It is never written in his name.
//
// Run: node --test test/lessons.test.js

import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { sandbox, realTreeSnapshot, REPO } from './helpers.mjs'
import { proposedLessons, answeredNumbers } from '../bin/guards.mjs'

const HEADING = "What this system's own mistakes taught this role"
const HIS_HEADING = 'What Rafiul has taught this role'
const PROPOSAL = 'docs/LESSONS-PROPOSED.md'

let sb, runId, realBefore
const at = (...p) => path.join(sb.root, ...p)
const read = (f) => fs.readFileSync(f, 'utf8')
const lessonsOf = (role) => at('roles', role, 'LESSONS.md')
const lesson = (n, ask, ...more) => sb.run('lesson', ...[n].flat().map(String), '--run', runId, '--approval', ask, ...more)

// 25 rows as in the real file, and a 26th added after he answered.
const ROLE = { 2: 'software-developer', 3: 'architect', 9: 'chief-of-staff' }
const row = (n) => `| ${n} | \`${ROLE[n] || 'software-developer'}\` | Lesson text ${n}. | ${n + 30}${n === 1 ? ', 13' : ''} |`
const proposal = (count = 26) => `# Lessons proposed\n\n| # | Role (designation) | Lesson | From row |\n|---|---|---|---|\n${Array.from({ length: count }, (_, i) => row(i + 1)).join('\n')}\n\nRows 2, 3, 4, 7 and 8 have no lesson here.\n`

const ASK = {
  id: 'ask-yes', at: '2026-12-30T11:49:27.460Z', agent: 'commander', question: 'May the 25 lessons be given to the roles?',
  detail: `The list is in ${PROPOSAL}. You can also type the numbers you want.`, options: ['Yes, all 25', 'Not now'],
  risky: true, state: 'answered', answer: 'Yes, all 25', answeredBy: 'rafiul', answeredAt: '2026-12-30T11:50:20.318Z',
}

before(() => {
  realBefore = realTreeSnapshot()
  sb = sandbox()
  runId = sb.newRun()
  const items = [
    ASK,
    { ...ASK, id: 'ask-some', answer: '1, 2 and 9' },
    { ...ASK, id: 'ask-not-now', answer: 'Not now' },
    { ...ASK, id: 'ask-other', question: 'May the 25 invoices be sent?', detail: 'The list is in docs/INVOICES.md.' },
    { ...ASK, id: 'ask-lookalike', detail: 'The list is in docs/LESSONS-PROPOSED.md.bak and olddocs/LESSONS-PROPOSED.md.' },
    { ...ASK, id: 'ask-open', state: 'open', answer: null, answeredBy: null, answeredAt: null },
    { ...ASK, id: 'ask-open-filled', state: 'open' },
    { ...ASK, id: 'ask-agent', answeredBy: 'agent:commander' },
    { ...ASK, id: 'ask-autopilot', answeredBy: 'autopilot' },
    { ...ASK, id: 'ask-undated', answeredAt: null },
  ]
  fs.writeFileSync(at('runs', runId, 'approvals.json'), JSON.stringify({ items }))
})
const store = () => sb.readRun(runId, 'approvals.json')
function put(item) {
  const items = store().items.filter(x => x.id !== item.id)
  fs.writeFileSync(at('runs', runId, 'approvals.json'), JSON.stringify({ items: [...items, item] }))
}
beforeEach(() => {
  fs.rmSync(at('roles'), { recursive: true, force: true })
  fs.mkdirSync(at('roles', 'software-developer'), { recursive: true })
  fs.writeFileSync(at('roles', 'software-developer', 'ROLE.md'), '# Software Developer\n\nROLE-TEXT\n')
  fs.writeFileSync(at('roles', 'software-developer', 'TRAINING.md'), `# Training — software-developer\n\n${HIS_HEADING}.\n\n## 1. 2026-12-30\n\nHIS-OWN-LESSON\n`)
  fs.writeFileSync(at(PROPOSAL), proposal())
  fs.utimesSync(at(PROPOSAL), new Date('2026-12-30T11:00:00Z'), new Date('2026-12-30T11:00:00Z'))
})
after(() => {
  sb.cleanup()
  assert.deepEqual(realTreeSnapshot(), realBefore, 'tests touched the real roles/ or created a real test run')
})

// Every file under roles/ with its bytes: a refusal must leave this exactly as it was.
function roles() {
  const out = {}
  for (const f of fs.readdirSync(at('roles'), { recursive: true })) {
    const p = at('roles', f)
    out[f] = fs.statSync(p).isDirectory() ? 'dir' : read(p)
  }
  return out
}
function refused(result, why, before) {
  assert.notEqual(result.code, 0, `accepted: ${result.out}`)
  assert.match(result.err, why)
  assert.deepEqual(roles(), before, 'a refusal wrote something under roles/')
}

test('an approved lesson is written with its row, the date he approved it and the ask', () => {
  const training = read(at('roles', 'software-developer', 'TRAINING.md'))
  const r = lesson(1, 'ask-yes')
  assert.equal(r.code, 0, r.err)
  assert.equal(r.err, '')
  const body = read(lessonsOf('software-developer'))
  assert.equal(body.split('\n')[0], `# ${HEADING}`)
  assert.match(body, /^## Lesson 1$/m)
  assert.match(body, /^Lesson text 1\.$/m)
  assert.match(body, /rows 31, 13 of docs\/MISTAKES\.md/)
  assert.match(body, /approved by Rafiul on 2026-12-30 \(ask-yes\)/)
  assert.ok(!body.includes(HIS_HEADING), 'the lesson is presented as something he said')
  assert.equal(read(at('roles', 'software-developer', 'TRAINING.md')), training, 'TRAINING.md was touched')
})

test('several numbers go in with one command, each to its own role', () => {
  const r = lesson([1, 2, 9], 'ask-some')
  assert.equal(r.code, 0, r.err)
  assert.deepEqual(read(lessonsOf('software-developer')).match(/^## .*/gm), ['## Lesson 1', '## Lesson 2'])
  assert.deepEqual(read(lessonsOf('chief-of-staff')).match(/^## .*/gm), ['## Lesson 9'])
})

test('writing a lesson twice does not repeat it, in one command or two', () => {
  assert.equal(lesson([1, 1], 'ask-yes').code, 0)
  const once = read(lessonsOf('software-developer'))
  assert.equal(once.match(/^## Lesson 1$/gm).length, 1)
  const again = lesson(1, 'ask-yes')
  assert.equal(again.code, 0, again.err)
  assert.match(again.out, /already/)
  assert.equal(read(lessonsOf('software-developer')), once)
  // Lesson 1 being there must not hide lesson 11, nor the other way round.
  assert.equal(lesson(11, 'ask-yes').code, 0)
  assert.deepEqual(read(lessonsOf('software-developer')).match(/^## .*/gm), ['## Lesson 1', '## Lesson 11'])
  fs.rmSync(lessonsOf('software-developer'))
  assert.equal(lesson([11, 1], 'ask-yes').code, 0)
  assert.deepEqual(read(lessonsOf('software-developer')).match(/^## .*/gm), ['## Lesson 11', '## Lesson 1'])
})

test('two commands at once lose no lesson', async () => {
  const go = (n) => new Promise(done => {
    spawn(process.execPath, [sb.cli, 'lesson', String(n), '--run', runId, '--approval', 'ask-yes'], { cwd: sb.root }).on('close', done)
  })
  assert.deepEqual(await Promise.all([1, 2, 4, 5, 6, 7].map(go)), [0, 0, 0, 0, 0, 0])
  assert.equal(read(lessonsOf('software-developer')).match(/^## Lesson /gm).length, 6)
})

test('a number that is not in the file is refused, and nothing is written', () => {
  const was = roles()
  for (const n of ['27', '0', '-1', '1.5', 'one', '01']) refused(lesson(n, 'ask-yes'), /lesson/, was)
  refused(lesson([1, 27], 'ask-yes'), /no lesson 27/, was)
  refused(sb.run('lesson', '--run', runId, '--approval', 'ask-yes'), /lesson/, was)
})

test('a lesson his answer does not cover is refused, and nothing is written', () => {
  const was = roles()
  refused(lesson(26, 'ask-yes'), /does not cover lesson 26/, was)
  refused(lesson(3, 'ask-some'), /does not cover lesson 3/, was)
  refused(lesson([1, 3], 'ask-some'), /does not cover lesson 3/, was)
  refused(lesson(1, 'ask-not-now'), /does not cover lesson 1/, was)
})

test('an approval that is not his answer about this file is refused, and nothing is written', () => {
  const was = roles()
  refused(lesson(1, 'ask-other'), /does not name docs\/LESSONS-PROPOSED\.md/, was)
  refused(lesson(1, 'ask-lookalike'), /does not name docs\/LESSONS-PROPOSED\.md/, was)
  for (const id of ['ask-open', 'ask-open-filled', 'ask-agent', 'ask-autopilot', 'ask-undated']) refused(lesson(1, id), /not answered by Rafiul/, was)
  refused(lesson(1, 'ask-nobody'), /no such ask/, was)
  refused(sb.run('lesson', '1', '--run', runId), /--approval/, was)
  refused(sb.run('lesson', '1', '--approval', 'ask-yes'), /--run/, was)
})

test('a broken proposal is refused, and nothing is written', () => {
  const was = roles()
  fs.writeFileSync(at(PROPOSAL), proposal().replace('| `software-developer` | Lesson text 1.', '| `no-such-trade` | Lesson text 1.'))
  refused(lesson([2, 1], 'ask-yes'), /no-such-trade/, was)
  fs.writeFileSync(at(PROPOSAL), `${proposal()}${row(1)}\n`)
  refused(lesson(1, 'ask-yes'), /lesson 1 .*more than once/, was)
  fs.rmSync(at(PROPOSAL))
  refused(lesson(1, 'ask-yes'), /LESSONS-PROPOSED\.md/, was)
})

// The live ask, word for word, and the refusal's own ask below: both must go on counting.
test('his real ask still approves, word for word', () => {
  put({ ...ASK, id: 'ask-real', question: 'May the 25 lessons from our own mistakes be given to the roles they belong to?',
    detail: 'Each lesson comes from a mistake in our log and names the role it is for. The list is in docs/LESSONS-PROPOSED.md. Recommended: yes, all 25.' })
  fs.utimesSync(at(PROPOSAL), new Date('2026-12-30T11:26:02Z'), new Date('2026-12-30T11:26:02Z'))
  const r = lesson(1, 'ask-real')
  assert.equal(r.code, 0, r.err)
})

test('a proposal edited after he was asked is refused, before and after his answer', () => {
  const was = roles()
  // Asked 11:49:27, answered 11:50:20.
  for (const when of ['2026-12-30T11:50:00Z', '2026-12-30T12:00:00Z']) {
    fs.writeFileSync(at(PROPOSAL), proposal().replace('Lesson text 4.', 'EDITED LATER.'))
    fs.utimesSync(at(PROPOSAL), new Date(when), new Date(when))
    refused(lesson(4, 'ask-yes'), /changed after he was asked[^]*army ask .*May lesson 4 be given to its role\?/, was)
  }
})

test('a lesson already written still says so after the proposal is edited', () => {
  assert.equal(lesson(1, 'ask-yes').code, 0)
  const was = roles()
  fs.utimesSync(at(PROPOSAL), new Date(), new Date())
  const r = lesson(1, 'ask-yes')
  assert.equal(r.code, 0, r.err)
  assert.match(r.out, /lesson 1 is already in/)
  assert.deepEqual(roles(), was)
  refused(lesson([1, 2], 'ask-yes'), /changed after he was asked/, was)
})

test("a refusal's own ask, filed as printed and answered by him, is accepted", () => {
  for (const [n, option] of [[[4], '4'], [[1, 2, 9], '1, 2 and 9']]) {
    const printed = /army (ask .*)$/m.exec(lesson(n, 'ask-not-now').err)[1]
    const argv = printed.match(/"[^"]*"|\S+/g).map(x => x.replace(/^"|"$/g, '')).map(x => (x === '<you>' ? 'staff-a' : x))
    const filed = sb.run(...argv)
    assert.equal(filed.code, 0, filed.err)
    const item = store().items.find(x => x.id === filed.out.trim())
    assert.equal(item.state, 'open')
    assert.equal(item.risky, true)
    assert.ok(item.options.includes(option), item.options.join('|'))
    put({ ...item, state: 'answered', answer: option, answeredBy: 'rafiul', answeredAt: new Date().toISOString() })
    const r = lesson(n, item.id)
    assert.equal(r.code, 0, r.err)
  }
})

test('an ask filed from now on is tied to the text itself, not to the time of the file', () => {
  const id = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--risk', 'high', '--question', 'May lessons 4 and 5 be given to their roles?',
    '--detail', `The list is in ${PROPOSAL}.`, '--options', 'Not now|4 and 5').out.trim()
  put({ ...store().items.find(x => x.id === id), state: 'answered', answer: '4 and 5', answeredBy: 'rafiul', answeredAt: new Date().toISOString() })
  // A checkout gives the same text a new time: still approved.
  fs.utimesSync(at(PROPOSAL), new Date(Date.now() + 60000), new Date(Date.now() + 60000))
  const same = lesson(4, id)
  assert.equal(same.code, 0, same.err)
  // Another text with an old time, as `cp -p` leaves it: refused.
  const was = roles()
  fs.writeFileSync(at(PROPOSAL), proposal().replace('Lesson text 5.', 'EDITED LATER.'))
  fs.utimesSync(at(PROPOSAL), new Date('2026-12-30T11:00:00Z'), new Date('2026-12-30T11:00:00Z'))
  refused(lesson(5, id), /changed after he was asked/, was)
})

test('a yes to a different question about the same file is refused, and nothing is written', () => {
  const was = roles()
  for (const [question, answer] of [
    ['Which lessons should be dropped from docs/LESSONS-PROPOSED.md?', '1, 2 and 9'],
    ['Delete all 25 rows of docs/LESSONS-PROPOSED.md?', 'Yes, all 25'],
    ['Which lessons should not be given to roles?', '1, 2 and 9'],
    ['May the 25 lessons not be given to the roles?', 'Yes, all 25'],
    ['Drop the lessons that were to be given to the roles?', 'Yes, all 25'],
    ['May the 25 lessons be given to the roles? Or dropped?', 'Yes, all 25'],
    ['Who said may the 25 lessons be given to the roles?', 'Yes, all 25'],
    // The right question, about fewer lessons than the answer names.
    ['May lesson 3 be given to its role?', 'Yes, all 25'],
    ['May the 0 lessons be given to the roles?', '1'],
  ]) {
    put({ ...ASK, id: 'ask-wrong', question, answer })
    refused(lesson(1, 'ask-wrong'), /did not ask for lesson 1 to be given/, was)
  }
})

test('a hired software-developer gets the three files, and resume prints each under its own heading', () => {
  assert.equal(lesson(1, 'ask-yes').code, 0)
  const h = sb.run('hire', '--run', runId, '--id', 'dev-1', '--name', 'Dev', '--role', 'staff',
    '--department', 'engineering', '--designation', 'software-developer', '--reports-to', 'th-test')
  assert.equal(h.code, 0, h.err)
  const docs = ['ROLE.md', 'TRAINING.md', 'LESSONS.md'].map(f => `roles/software-developer/${f}`)
  assert.deepEqual(sb.readRun(runId, 'army.json').agents.find(x => x.id === 'dev-1').roleDocs, docs)

  const out = sb.run('resume', '--run', runId, '--agent', 'dev-1').out
  // Which "## " section of the page a text is printed in.
  const under = (text) => out.slice(0, out.indexOf(text)).match(/^## .*/gm).filter(x => !/^## \d/.test(x)).pop()
  assert.match(under('ROLE-TEXT'), /^## Your role/)
  assert.match(under('HIS-OWN-LESSON'), new RegExp(`^## ${HIS_HEADING}`))
  assert.equal(under('Lesson text 1.'), `## ${HEADING}`)
  assert.equal(out.split(HEADING).length - 1, 1, 'the heading is printed twice')
})

test('a role without the file works as before', () => {
  const h = sb.run('hire', '--run', runId, '--id', 'dev-2', '--name', 'Dev Two', '--role', 'staff',
    '--department', 'engineering', '--designation', 'software-developer', '--reports-to', 'th-test')
  assert.equal(h.code, 0, h.err)
  assert.deepEqual(sb.readRun(runId, 'army.json').agents.find(x => x.id === 'dev-2').roleDocs,
    ['roles/software-developer/ROLE.md', 'roles/software-developer/TRAINING.md'])
  assert.ok(!sb.run('resume', '--run', runId, '--agent', 'dev-2').out.includes(HEADING))
})

test('which numbers an answer covers', () => {
  const upTo = (n) => Array.from({ length: n }, (_, i) => i + 1)
  for (const [answer, want] of [
    ['Yes, all 25', upTo(25)], ['yes all 3', upTo(3)], [' Yes, all 2. ', upTo(2)],
    ['1, 2 and 9', [1, 2, 9]], ['7', [7]], ['1, 2, and 9', [1, 2, 9]],
    // Anything else covers nothing: a sentence with numbers in it may mean the opposite.
    ['Not now', []], ['Yes', []], ['', []], [null, []], ['No, all 25 wait', []], ['all but 3', []],
    ['Not 1, 2 and 9', []], ['Yes, all 25 except 3', []], ['1 to 5', []], ['1-5', []], ['Yes, all 0', []], ['1 2', []],
  ]) assert.deepEqual([...answeredNumbers(answer)], want, JSON.stringify(answer))
})

test('the real proposal reads as numbered lessons, each for a designation that has a folder', () => {
  const all = proposedLessons(read(path.join(REPO, PROPOSAL)))
  assert.ok(all.length >= 25)
  assert.deepEqual(all.slice(0, 25).map(l => l.n), Array.from({ length: 25 }, (_, i) => i + 1))
  for (const l of all) assert.ok(fs.existsSync(path.join(REPO, 'roles', l.role, 'ROLE.md')), `lesson ${l.n}: ${l.role}`)
  assert.deepEqual(all[0].rows, '12, 13')
})
