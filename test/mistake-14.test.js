// docs/MISTAKES.md row 14: a report claimed a fix whose tests were in the working tree only. The
// commit it named did not have them.
//
// Run: node --test test/mistake-14.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { sandbox } from './helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const sb = sandbox()
const made = []
after(() => { sb.cleanup(); for (const d of made) fs.rmSync(d, { recursive: true, force: true }) })

const git = (dir, ...v) => execFileSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...v], { encoding: 'utf8' })
function project(repo = true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'army-row14-'))
  made.push(dir)
  fs.writeFileSync(path.join(dir, 'app.js'), 'one\n')
  fs.writeFileSync(path.join(dir, 'old.js'), 'old\n')
  fs.writeFileSync(path.join(dir, '.gitignore'), 'secret.log\n')
  if (repo) { git(dir, 'init', '-q'); git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'first') }
  const id = sb.newRun()
  const f = path.join(sb.root, 'runs', id, 'army.json')
  const a = JSON.parse(fs.readFileSync(f, 'utf8'))
  a.projectRoot = dir
  fs.writeFileSync(f, JSON.stringify(a))
  const report = (...more) => sb.run('report', '--run', id, '--agent', 'staff-a', '--task', 't1', '--summary', 'The fix works now.', '--evidence', '3 pass', ...more)
  const last = () => sb.readRun(id, 'army.json').agents.find(x => x.id === 'staff-a').reports.at(-1)
  return { dir, id, report, last }
}

test('row 14: committed work is taken, by short, full and deleted path, and nothing extra is printed', () => {
  const p = project()
  git(p.dir, 'rm', '-q', 'old.js'); git(p.dir, 'commit', '-qm', 'gone')
  const r = p.report('--files', `app.js,${path.join(p.dir, '.gitignore')},old.js`)
  assert.equal(r.code, 0, r.err)
  assert.equal(r.err, '')
  assert.deepEqual(p.last().files.length, 3)
  assert.equal('uncommitted' in p.last(), false)
  assert.equal(project().report().err, '', 'a clean project says nothing about a report with no files')
})

test('row 14: a project with no repository is not refused and gets no note', () => {
  const p = project(false)
  const r = p.report('--files', 'app.js')
  assert.equal(r.code, 0, r.err)
  assert.equal(r.err, '')
  assert.equal(p.report().err, '')
})

test('row 14: a new, changed, staged, ignored or deleted file that is not committed is refused, and nothing is written', () => {
  const p = project()
  fs.writeFileSync(path.join(p.dir, 'fix.test.js'), 'new\n')
  fs.writeFileSync(path.join(p.dir, 'staged.js'), 'new\n'); git(p.dir, 'add', 'staged.js')
  fs.appendFileSync(path.join(p.dir, 'app.js'), 'two\n')
  fs.writeFileSync(path.join(p.dir, 'secret.log'), 'x\n')
  fs.rmSync(path.join(p.dir, 'old.js'))
  for (const f of ['fix.test.js', 'staged.js', 'app.js', 'secret.log', 'old.js', '.', 'app.js,.gitignore']) {
    const r = p.report('--files', f)
    assert.equal(r.code, 1, `${f} is taken`)
    assert.match(r.err, /--uncommitted "<why>"/)
  }
  assert.equal(sb.readRun(p.id, 'army.json').agents.find(x => x.id === 'staff-a').reports.length, 0)
  git(p.dir, 'add', 'fix.test.js'); git(p.dir, 'commit', '-qm', 'the test')
  assert.equal(p.report('--files', 'fix.test.js').code, 0)
})

test('row 14: a reason is enough, and it is kept with the files it covers', () => {
  const p = project()
  fs.writeFileSync(path.join(p.dir, 'fix.test.js'), 'new\n')
  const r = p.report('--files', 'fix.test.js,app.js', '--uncommitted', 'by order')
  assert.equal(r.code, 0, r.err)
  assert.deepEqual(p.last().uncommitted, { files: ['fix.test.js'], why: 'by order' })
  assert.equal(p.report('--files', 'fix.test.js', '--uncommitted').code, 1)
})

test('row 14: a head gives one reason for the whole run, and can end it', () => {
  const p = project()
  fs.writeFileSync(path.join(p.dir, 'fix.test.js'), 'new\n')
  const whole = (...v) => sb.run('uncommitted', '--run', p.id, ...v)
  assert.equal(whole('--by', 'staff-a', '--why', 'x').code, 1)
  assert.equal(whole('--by', 'th-test').code, 1)
  assert.equal(whole('--by', 'th-test', '--why', 'nobody commits on this run, by order').code, 0)
  const r = p.report('--files', 'fix.test.js')
  assert.equal(r.code, 0, r.err)
  assert.equal(r.err, '')
  assert.deepEqual(p.last().uncommitted, { files: ['fix.test.js'], why: 'nobody commits on this run, by order', by: 'th-test' })
  assert.equal(p.report().err, '')
  assert.equal(whole('--by', 'th-test', '--off').code, 0)
  assert.equal(p.report('--files', 'fix.test.js').code, 1)
})

test('row 14: the old command, naming no files, is taken with a note that stays on the report', () => {
  const p = project()
  fs.writeFileSync(path.join(p.dir, 'fix.test.js'), 'new\n')
  const r = p.report()
  assert.equal(r.code, 0, r.err)
  assert.match(r.err, /1 file changed since you started is not committed \(fix\.test\.js\)/)
  assert.deepEqual(p.last().uncommitted, { files: ['fix.test.js'], count: 1, why: null })
})

test('row 14: a path that does not exist is refused by name', () => {
  const p = project()
  const r = p.report('--files', 'fx.test.js', '--uncommitted', 'by order')
  assert.equal(r.code, 1)
  assert.match(r.err, /names fx\.test\.js/)
  assert.equal(p.report('--files').code, 1)
})
