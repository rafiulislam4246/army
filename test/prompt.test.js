// a-prompt (docs/AUDIT-2026-12-30.md Wave 2h, docs/PROTOCOL.md section 12): the prompt that
// spawns an agent is kept on record against that agent, byte for byte, with who wrote it,
// and a senior who did not write it rules on it. The ruling is tied to the exact text by its
// sha256, so an edited prompt is not covered by an old ruling.
//
// Run: node --test test/prompt.test.js

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { sandbox, realTreeSnapshot } from './helpers.mjs'

let sb
let realBefore
before(() => { realBefore = realTreeSnapshot(); sb = sandbox() })
after(() => {
  sb.cleanup()
  assert.deepEqual(realTreeSnapshot(), realBefore, 'tests touched the real roles/ or created a real test run')
})

const person = (id, role, reportsTo, designation, department = 'engineering') => ({ id, name: id, role, reportsTo, designation, department, skills: ['code-review-and-quality'] })
// commander > mgr > th-a and th-b; staff-a under th-a; qa-a under th-a
const ROSTER = [
  person('commander', 'commander', null, 'chief-of-staff', 'executive'),
  person('mgr', 'manager', 'commander', 'delivery-manager', 'executive'),
  person('th-a', 'tech-head', 'mgr', 'architect'),
  person('th-b', 'tech-head', 'mgr', 'architect'),
  person('staff-a', 'staff', 'th-a', 'software-developer'),
  person('staff-b', 'staff', 'th-a', 'software-developer'),
  person('qa-a', 'qa', 'th-a', 'qa-analyst-and-tester'),
  person('staff-q', 'staff', 'qa-a', 'software-developer'),
]
const newRun = () => sb.newRun({ agents: ROSTER })
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex')
let n = 0
function write(text) { const f = path.join(sb.root, `prompt-${++n}.md`); fs.writeFileSync(f, text); return f }
const rec = (runId, id) => sb.readRun(runId, 'army.json').agents.find(x => x.id === id).prompts || []
const file = (runId, agent, author, f) => sb.run('prompt', '--run', runId, '--agent', agent, '--author', author, '--file', f)
function filed(runId, agent, author, text) {
  const r = file(runId, agent, author, write(text))
  assert.equal(r.code, 0, r.err)
  return sha(text)
}
const rule = (runId, agent, by, s, ...extra) => sb.run('prompt:rule', '--run', runId, '--agent', agent, '--by', by, '--sha', s,
  ...(extra.length ? extra : ['--verdict', 'accepted', '--evidence', 'read all of it: envelope, done when, designation and paths are there']))
const show = (runId, ...extra) => { const r = sb.run('prompt:show', '--run', runId, ...extra); assert.equal(r.code, 0, r.err); return r.out }
// A refusal writes nothing to the run record.
function refused(runId, r, re) {
  assert.equal(r.code, 1, `expected a refusal, got: ${r.out}`)
  assert.match(r.err, re)
}
function refusedRule(runId, agent, by, s, re, ...extra) {
  const was = JSON.stringify(sb.readRun(runId, 'army.json'))
  refused(runId, rule(runId, agent, by, s, ...extra), re)
  assert.equal(JSON.stringify(sb.readRun(runId, 'army.json')), was, 'a refused ruling changed the record')
}

// ------------------------------------------------------------------ the record

test('a prompt is kept against its agent byte for byte, with its author and hash', () => {
  const runId = newRun()
  // Long, non-ASCII, CRLF and no final newline: nothing may be capped or normalised.
  const text = `# আদেশ\r\n${'proof envelope — done when — paths\n'.repeat(3000)}end`
  const f = write(text)
  const r = file(runId, 'staff-a', 'th-a', f)
  assert.equal(r.code, 0, r.err)
  const [p] = rec(runId, 'staff-a')
  assert.equal(p.sha256, sha(text))
  assert.equal(p.author, 'th-a')
  assert.equal(p.verdict, 'unruled')
  assert.equal(p.bytes, Buffer.byteLength(text))
  assert.ok(!Number.isNaN(Date.parse(p.at)))
  assert.ok(fs.readFileSync(path.join(sb.root, 'runs', runId, p.file)).equals(Buffer.from(text)))
  assert.ok(r.out.includes(p.sha256), 'the hash the ruling needs is printed')
  assert.match(r.out, /mgr rules on it/)
  assert.ok(!JSON.stringify(sb.readRun(runId, 'army.json')).includes('proof envelope'), 'the text stays out of army.json')
})

test('the record survives the original file being edited or removed', () => {
  const runId = newRun()
  const f = write('version one')
  assert.equal(file(runId, 'staff-a', 'th-a', f).code, 0)
  fs.rmSync(f)
  const [p] = rec(runId, 'staff-a')
  assert.equal(fs.readFileSync(path.join(sb.root, 'runs', runId, p.file), 'utf8'), 'version one')
})

test('the record survives a refused second hire and a re-plan', () => {
  const runId = newRun()
  const s = filed(runId, 'staff-a', 'commander', 'keep me')
  assert.equal(rule(runId, 'staff-a', 'th-a', s).code, 0)
  const h = sb.run('hire', '--run', runId, '--id', 'staff-a', '--name', 'S', '--role', 'staff', '--department', 'engineering', '--designation', 'software-developer', '--reports-to', 'th-a')
  assert.equal(h.code, 1, h.out)
  assert.equal(rec(runId, 'staff-a')[0].verdict, 'accepted')
  const plan = path.join(sb.root, `plan-${runId}.json`)
  const r = sb.run('plan', '--run', runId, '--file', plan)
  assert.equal(r.code, 0, r.err)
  assert.equal(rec(runId, 'staff-a')[0].verdict, 'accepted')
})

test('a plan file cannot bring its own prompt ruling', () => {
  const runId = newRun()
  const plan = path.join(sb.root, `plan-${runId}.json`)
  const j = JSON.parse(fs.readFileSync(plan, 'utf8'))
  j.agents.find(x => x.id === 'staff-a').prompts = [{ sha256: 'f'.repeat(64), author: 'th-a', verdict: 'accepted' }]
  fs.writeFileSync(plan, JSON.stringify(j))
  assert.equal(sb.run('plan', '--run', runId, '--file', plan).code, 0)
  assert.deepEqual(rec(runId, 'staff-a'), [])
})

test('filing needs a real agent, a real author and a readable, non-empty file', () => {
  const runId = newRun()
  const f = write('x')
  refused(runId, file(runId, 'nobody', 'th-a', f), /no agent nobody/)
  refused(runId, file(runId, 'staff-a', 'nobody', f), /--author nobody is not an agent/)
  refused(runId, file(runId, 'staff-a', 'rafiul', f), /--author/)
  refused(runId, sb.run('prompt', '--run', runId, '--agent', 'staff-a', '--file', f), /--author/)
  refused(runId, sb.run('prompt', '--run', runId, '--agent', 'staff-a', '--author', 'th-a'), /--file/)
  refused(runId, file(runId, 'staff-a', 'th-a', path.join(sb.root, 'missing.md')), /cannot read/)
  refused(runId, file(runId, 'staff-a', 'th-a', sb.root), /cannot read/)
  refused(runId, file(runId, 'staff-a', 'th-a', write(' \n')), /empty/)
  assert.deepEqual(rec(runId, 'staff-a'), [])
})

test('filing the same text again adds nothing and keeps its ruling', () => {
  const runId = newRun()
  const s = filed(runId, 'staff-a', 'commander', 'same')
  assert.equal(rule(runId, 'staff-a', 'th-a', s).code, 0)
  const r = file(runId, 'staff-a', 'commander', write('same'))
  assert.equal(r.code, 0, r.err)
  assert.match(r.out, /already on record/)
  assert.equal(rec(runId, 'staff-a').length, 1)
  assert.equal(rec(runId, 'staff-a')[0].verdict, 'accepted')
})

test('the same text cannot be filed again under another author, which would move the ruling', () => {
  const runId = newRun()
  filed(runId, 'staff-a', 'th-a', 'mine')
  refused(runId, file(runId, 'staff-a', 'commander', write('mine')), /already on record as written by th-a/)
  assert.equal(rec(runId, 'staff-a').length, 1)
})

// ------------------------------------------------------------------ who rules

test('the agent the new hire reports to rules on a prompt it did not write', () => {
  const runId = newRun()
  const s = filed(runId, 'staff-a', 'commander', 'by the commander')
  const r = rule(runId, 'staff-a', 'th-a', s)
  assert.equal(r.code, 0, r.err)
  const [p] = rec(runId, 'staff-a')
  assert.equal(p.verdict, 'accepted')
  assert.equal(p.ruledBy, 'th-a')
  assert.match(p.evidence, /read all of it/)
  assert.ok(Date.parse(p.verdictAt) >= Date.parse(p.at))
})

test('if that agent wrote it, the next one up rules', () => {
  const runId = newRun()
  const s = filed(runId, 'staff-a', 'th-a', 'by the head')
  refusedRule(runId, 'staff-a', 'th-a', s, /th-a wrote this prompt.*mgr/s)
  refusedRule(runId, 'staff-a', 'commander', s, /only mgr rules/)
  assert.equal(rule(runId, 'staff-a', 'mgr', s).code, 0)
})

test('nobody at the writer\'s own tier rules: a prompt by another head goes to the manager', () => {
  const runId = newRun()
  const s = filed(runId, 'staff-a', 'th-b', 'by the other head')
  refusedRule(runId, 'staff-a', 'th-a', s, /only mgr rules/)
  assert.equal(rule(runId, 'staff-a', 'mgr', s).code, 0)
})

test('a prompt written by a colleague on the staff is ruled by the head', () => {
  const runId = newRun()
  const s = filed(runId, 'staff-a', 'staff-b', 'by a prompt writer')
  assert.equal(rule(runId, 'staff-a', 'th-a', s).code, 0)
})

// A run with the roster a test needs; only that ruler, and nobody else on the run, may rule.
function rulerIs(roster, hire, author, want) {
  const runId = sb.newRun({ agents: roster })
  const armyFile = path.join(sb.root, 'runs', runId, 'army.json')
  const s = filed(runId, hire, author, `${hire} by ${author}`)
  const saved = fs.readFileSync(armyFile)
  const took = roster.map(x => x.id).filter(by => {
    const ok = rule(runId, hire, by, s).code === 0
    fs.writeFileSync(armyFile, saved)
    return ok
  })
  assert.deepEqual(took, want ? [want] : [], `${hire}'s prompt by ${author}`)
}
const TOP = [person('commander', 'commander', null, 'chief-of-staff', 'executive'), person('mgr', 'manager', 'commander', 'delivery-manager', 'executive')]
const head = (id, up) => person(id, 'tech-head', up, 'architect')
const dev = (id, up) => person(id, 'staff', up, 'software-developer')

test('a head above a head rules on what the lower one wrote: same job, but its senior', () => {
  const roster = [...TOP, head('th-up', 'mgr'), head('th-low', 'th-up'), dev('s-1', 'th-low')]
  rulerIs(roster, 's-1', 'th-low', 'th-up')
})

test('a head below the writer is not its senior, so the ruling goes past both', () => {
  const roster = [...TOP, head('th-up', 'mgr'), head('th-low', 'th-up'), dev('s-1', 'th-low')]
  rulerIs(roster, 's-1', 'th-up', 'mgr')
})

test('a head in another branch is not senior to the writer, however much higher it sits', () => {
  const roster = [...TOP, head('th-high', 'mgr'), head('th-mid', 'mgr'), head('th-deep', 'th-mid'), dev('s-high', 'th-high'), dev('s-deep', 'th-deep')]
  rulerIs(roster, 's-high', 'th-deep', 'mgr')   // the head is one level higher than the writer
  rulerIs(roster, 's-deep', 'th-high', 'mgr')   // and one level lower
})

test('a manager and a head on the same level are not peers: the manager rules on the head\'s prompt', () => {
  const roster = [...TOP, head('th-side', 'commander'), dev('s-1', 'mgr')]
  rulerIs(roster, 's-1', 'th-side', 'mgr')
})

test('a writer whose reporting line loops back to itself still never rules on its own prompt', () => {
  const runId = newRun()
  const f = path.join(sb.root, 'runs', runId, 'army.json')
  const army = JSON.parse(fs.readFileSync(f, 'utf8'))
  army.agents.find(x => x.id === 'mgr').reportsTo = 'mgr'
  fs.writeFileSync(f, JSON.stringify(army))
  const s = filed(runId, 'th-a', 'mgr', 'loop')
  refusedRule(runId, 'th-a', 'mgr', s, /mgr wrote this prompt/)
})

test('prompts filed and ruled at the same moment are all kept', async () => {
  const runId = newRun()
  const cli = (...argv) => new Promise(done => {
    const c = spawn(process.execPath, [sb.cli, ...argv], { cwd: sb.root, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ARMY_SKIP_SKILL_CHECK: '1' } })
    let err = ''
    c.stderr.on('data', d => { err += d })
    c.on('close', code => done({ code, err }))
  })
  const hires = ['staff-a', 'staff-b', 'qa-a']
  const jobs = hires.flatMap(id => [1, 2, 3, 4].map(k => [id, `${id} version ${k}`]))
  const filedAll = await Promise.all(jobs.map(([id, text]) => cli('prompt', '--run', runId, '--agent', id, '--author', 'commander', '--file', write(text))))
  assert.deepEqual(filedAll.map(r => r.err), jobs.map(() => ''))
  for (const id of hires) {
    assert.deepEqual(rec(runId, id).map(p => p.sha256).sort(), jobs.filter(j => j[0] === id).map(j => sha(j[1])).sort(), id)
  }
  const ruled = await Promise.all(hires.map(id => cli('prompt:rule', '--run', runId, '--agent', id, '--by', 'th-a', '--sha', rec(runId, id).at(-1).sha256, '--verdict', 'accepted', '--evidence', 'read it')))
  assert.deepEqual(ruled.map(r => r.err), hires.map(() => ''))
  assert.deepEqual(hires.map(id => rec(runId, id).at(-1).verdict), hires.map(() => 'accepted'))
})

// Every author against every would-be ruler: exactly one may rule, and never one of the three
// that section 12 forbids.
test('for every author there is at most one ruler, and it is never the writer, the hire or an outsider', () => {
  const chain = { 'staff-a': ['th-a', 'mgr', 'commander'], 'th-a': ['mgr', 'commander'], mgr: ['commander'], commander: [] }
  const want = {
    'staff-a': { commander: 'th-a', mgr: 'th-a', 'th-a': 'mgr', 'th-b': 'mgr', 'staff-a': 'th-a', 'staff-b': 'th-a', 'qa-a': 'th-a' },
    'th-a': { commander: 'mgr', mgr: 'commander', 'th-a': 'mgr', 'th-b': 'mgr', 'staff-a': 'mgr' },
    mgr: { commander: null, mgr: 'commander', 'th-a': 'commander' },
    commander: { commander: null, mgr: null },
  }
  const runId = newRun()
  const armyFile = path.join(sb.root, 'runs', runId, 'army.json')
  for (const [hire, authors] of Object.entries(want)) {
    for (const [author, ruler] of Object.entries(authors)) {
      const s = filed(runId, hire, author, `${hire} by ${author}`)
      const saved = fs.readFileSync(armyFile)
      const took = ROSTER.map(x => x.id).filter(by => {
        const ok = rule(runId, hire, by, s).code === 0
        fs.writeFileSync(armyFile, saved)
        return ok
      })
      assert.deepEqual(took, ruler ? [ruler] : [], `${hire}'s prompt by ${author}`)
      for (const by of took) assert.ok(by !== author && by !== hire && chain[hire].includes(by))
    }
  }
})

test('the refusals say why: the writer, the hire, an outsider, a person, an unknown name', () => {
  const runId = newRun()
  const s = filed(runId, 'staff-a', 'commander', 'who')
  refusedRule(runId, 'staff-a', 'commander', s, /commander wrote this prompt/)
  refusedRule(runId, 'staff-a', 'staff-a', s, /staff-a cannot rule on their own prompt/)
  refusedRule(runId, 'staff-a', 'th-b', s, /only th-a rules on staff-a's prompt/)
  refusedRule(runId, 'staff-a', 'staff-b', s, /only th-a rules on staff-a's prompt/)
  refusedRule(runId, 'staff-a', 'rafiul', s, /not an agent in this run/)
  refusedRule(runId, 'staff-a', 'ghost', s, /not an agent in this run/)
  refusedRule(runId, 'staff-a', 'th-\u0430', s, /not an ASCII agent id/)
})

test('a qa agent may send a prompt back and never accepts one', () => {
  const runId = newRun()
  const s = filed(runId, 'staff-q', 'commander', 'under qa')
  refusedRule(runId, 'staff-q', 'qa-a', s, /a qa agent never accepts/)
  const r = rule(runId, 'staff-q', 'qa-a', s, '--verdict', 'changes-requested', '--reason', 'It never says how the work is proved.')
  assert.equal(r.code, 0, r.err)
})

test('a prompt with nobody above its author is recorded as unruled, and that is not an error', () => {
  const runId = newRun()
  const r = file(runId, 'mgr', 'commander', write('top'))
  assert.equal(r.code, 0, r.err)
  assert.equal(r.err, '')
  assert.match(r.out, /unruled/)
  assert.match(r.out, /nobody above commander/)
  assert.equal(rec(runId, 'mgr')[0].verdict, 'unruled')
  assert.match(show(runId, '--agent', 'mgr'), /unruled.*nobody above commander/s)
  refusedRule(runId, 'mgr', 'commander', sha('top'), /commander wrote this prompt/)
  const ev = sb.events(runId).find(e => e.kind === 'prompt' && e.agent === 'mgr')
  assert.match(ev.msg, /unruled/)
  assert.notEqual(ev.level, 'fail')
})

test('a reporting line that names nobody on the run ends the chain, it does not crash', () => {
  const runId = newRun()
  const f = path.join(sb.root, 'runs', runId, 'army.json')
  const army = JSON.parse(fs.readFileSync(f, 'utf8'))
  army.agents.find(x => x.id === 'th-a').reportsTo = 'gone'
  army.agents.find(x => x.id === 'mgr').reportsTo = 'mgr'
  fs.writeFileSync(f, JSON.stringify(army))
  assert.match(file(runId, 'staff-a', 'th-a', write('a')).out, /unruled/)
  assert.match(file(runId, 'mgr', 'commander', write('b')).out, /unruled/)
})

// ------------------------------------------------------------------ the ruling is on this text

test('an edited prompt is not covered by the old ruling and is ruled again', () => {
  const runId = newRun()
  const s1 = filed(runId, 'staff-a', 'commander', 'one')
  assert.equal(rule(runId, 'staff-a', 'th-a', s1).code, 0)
  assert.match(show(runId, '--agent', 'staff-a', '--file', write('one')), /accepted by th-a/)
  assert.match(show(runId, '--agent', 'staff-a', '--file', write('one ')), /no ruling covers this text/)
  const s2 = filed(runId, 'staff-a', 'commander', 'one ')
  const [a, b] = rec(runId, 'staff-a')
  assert.equal(a.verdict, 'accepted')
  assert.equal(b.verdict, 'unruled')
  assert.match(show(runId, '--agent', 'staff-a', '--file', write('one ')), /unruled/)
  assert.equal(rule(runId, 'staff-a', 'th-a', s2).code, 0)
  assert.equal(rec(runId, 'staff-a')[0].verdictAt, a.verdictAt)
})

test('a ruling names the text it read, and only the latest prompt can be ruled', () => {
  const runId = newRun()
  const s1 = filed(runId, 'staff-a', 'commander', 'first')
  const s2 = filed(runId, 'staff-a', 'commander', 'second')
  refusedRule(runId, 'staff-a', 'th-a', s1, /not the latest prompt/)
  refusedRule(runId, 'staff-a', 'th-a', 'abc', /--sha/)
  refusedRule(runId, 'staff-a', 'th-a', '0'.repeat(64), /not the latest prompt/)
  refused(runId, sb.run('prompt:rule', '--run', runId, '--agent', 'staff-a', '--by', 'th-a', '--verdict', 'accepted', '--evidence', 'read'), /--sha/)
  assert.equal(rule(runId, 'staff-a', 'th-a', s2.slice(0, 12)).code, 0)
})

test('a stored copy that was changed after filing cannot be ruled, and is shown as changed', () => {
  const runId = newRun()
  const s = filed(runId, 'staff-a', 'commander', 'honest')
  fs.writeFileSync(path.join(sb.root, 'runs', runId, rec(runId, 'staff-a')[0].file), 'swapped')
  refusedRule(runId, 'staff-a', 'th-a', s, /stored copy/)
  assert.match(show(runId, '--agent', 'staff-a'), /stored copy/)
})

test('a prompt is ruled once, and a sent-back one must change before it is filed again', () => {
  const runId = newRun()
  const s = filed(runId, 'staff-a', 'commander', 'no envelope')
  const back = ['--verdict', 'changes-requested', '--reason', 'It never says how the work is proved.']
  refusedRule(runId, 'staff-a', 'th-a', s, /--reason/, '--verdict', 'changes-requested')
  assert.equal(rule(runId, 'staff-a', 'th-a', s, ...back).code, 0)
  assert.equal(rec(runId, 'staff-a')[0].reason, 'It never says how the work is proved.')
  refusedRule(runId, 'staff-a', 'th-a', s, /already changes-requested/)
  refused(runId, file(runId, 'staff-a', 'commander', write('no envelope')), /sent back.*change it/s)
  const s2 = filed(runId, 'staff-a', 'commander', 'with envelope')
  assert.equal(rule(runId, 'staff-a', 'th-a', s2).code, 0)
})

test('a sent-back text cannot come back by way of another version', () => {
  const runId = newRun()
  const s = filed(runId, 'staff-a', 'commander', 'bad')
  assert.equal(rule(runId, 'staff-a', 'th-a', s, '--verdict', 'rejected', '--reason', 'Wrong job entirely.').code, 0)
  filed(runId, 'staff-a', 'commander', 'other')
  refused(runId, file(runId, 'staff-a', 'commander', write('bad')), /sent back.*change it/s)
})

test('going back to an earlier version files it as the latest, to be ruled again', () => {
  const runId = newRun()
  const s = filed(runId, 'staff-a', 'commander', 'v1')
  assert.equal(rule(runId, 'staff-a', 'th-a', s).code, 0)
  filed(runId, 'staff-a', 'commander', 'v2')
  filed(runId, 'staff-a', 'commander', 'v1')
  assert.deepEqual(rec(runId, 'staff-a').map(p => p.verdict), ['accepted', 'unruled', 'unruled'])
})

test('a ruling needs a real verdict, evidence to accept, and a plain first sentence', () => {
  const runId = newRun()
  const s = filed(runId, 'staff-a', 'commander', 'args')
  refusedRule(runId, 'staff-a', 'th-a', s, /--verdict must be one of/, '--verdict', 'fine')
  refusedRule(runId, 'staff-a', 'th-a', s, /--verdict must be one of/, '--evidence', 'read it')
  refusedRule(runId, 'staff-a', 'th-a', s, /--evidence/, '--verdict', 'accepted')
  refusedRule(runId, 'staff-a', 'th-a', s, /first sentence/, '--verdict', 'rejected', '--reason', 'F3 is missing')
  refused(runId, sb.run('prompt:rule', '--run', runId, '--agent', 'staff-a', '--sha', s, '--verdict', 'accepted', '--evidence', 'read'), /--by/)
  refusedRule(runId, 'staff-b', 'th-a', s, /no prompt on record/)
})

// ------------------------------------------------------------------ it gates nothing else

test('an agent works, files and is ruled on with no prompt on record', () => {
  const runId = newRun()
  assert.equal(sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'working', '--task', 'Working').code, 0)
  assert.equal(sb.run('report', '--run', runId, '--agent', 'staff-a', '--summary', 'It works now.', '--evidence', 'ran').code, 0)
  const v = sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'accepted', '--by', 'th-a', '--evidence', 'ran it again')
  assert.equal(v.code, 0, v.err)
  assert.match(show(runId), /staff-a\s+no prompt on record/)
})

test('prompt:show is read-only and starts no supervisor on a live run', () => {
  const runId = newRun()
  filed(runId, 'staff-a', 'commander', 'look')
  const dir = path.join(sb.root, 'runs', runId)
  const f = path.join(dir, 'army.json')
  fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), phase: 'running' }))
  const snap = () => fs.readdirSync(dir, { recursive: true }).sort().map(x => { const st = fs.statSync(path.join(dir, x)); return [x, st.isFile() ? st.mtimeMs : 0] })
  const outer = process.env.ARMY_SUPERVISOR
  delete process.env.ARMY_SUPERVISOR   // with it off the loop never starts and this would prove nothing
  try {
    const was = snap()
    show(runId)
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 600)   // a loop writes its pid file within this
    assert.deepEqual(snap(), was)
  } finally { if (outer !== undefined) process.env.ARMY_SUPERVISOR = outer }
})

test('help lists the three commands', () => {
  const out = sb.run('help').out
  for (const c of ['prompt --run', 'prompt:rule --run', 'prompt:show --run']) assert.ok(out.includes(c), c)
})
