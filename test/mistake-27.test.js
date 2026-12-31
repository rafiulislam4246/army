// docs/MISTAKES.md row 27: an agent was hired with two named skills, used neither, and nobody
// could see it: the report did not say, the head accepted, and no flag was raised.
//
// Run: node --test test/mistake-27.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox } from './helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const sb = sandbox()
after(() => sb.cleanup())

const agent = (skills) => ({ id: 'staff-a', name: 'Staff A', role: 'staff', title: 'Builder', reportsTo: 'th-test', designation: 'software-developer', skills })
const head = { id: 'th-test', name: 'Head', role: 'tech-head', title: 'Verifier', reportsTo: null, designation: 'architect', skills: ['x'] }
// The sandbox hires with the skill check off, so these names need not be on this laptop. The
// report runs without that, as an agent's own shell does.
function run(skills = ['ui-ux-pro-max', 'unslop']) {
  const id = sb.newRun({ agents: [head, agent(skills)] })
  const env = { ...process.env }
  delete env.ARMY_SKIP_SKILL_CHECK
  const report = (...more) => {
    const r = spawnSync(process.execPath, [sb.cli, 'report', '--run', id, '--agent', 'staff-a', '--task', 't1', '--summary', 'The board is ready.', '--evidence', '3 pass', ...more], { encoding: 'utf8', env })
    return { code: r.status, err: r.stderr }
  }
  return { id, report, me: () => sb.readRun(id, 'army.json').agents.find(a => a.id === 'staff-a') }
}

test('row 27: an agent hired with no skills reports as before', () => {
  const r = run([]).report()
  assert.equal(r.code, 0, r.err)
  assert.equal(r.err, '')
})

test('row 27: a file or a few words is enough for each skill, and it is asked once', () => {
  const r = run()
  fs.mkdirSync(path.join(sb.root, 'design'), { recursive: true })
  fs.writeFileSync(path.join(sb.root, 'design', 'MASTER.md'), 'palette\n')
  const one = r.report('--used', 'ui-ux-pro-max=design/MASTER.md|unslop=read the copy with it, changed 4 lines')
  assert.equal(one.code, 0, one.err)
  assert.deepEqual(r.me().reports[0].used, { 'ui-ux-pro-max': { file: path.join(sb.root, 'design', 'MASTER.md') }, unslop: { reason: 'read the copy with it, changed 4 lines' } })
  const two = r.report()
  assert.equal(two.code, 0, two.err)
})

test('row 27: the old command is refused with each skill named, nothing is written, and the flag it prints works', () => {
  const r = run()
  const no = r.report()
  assert.equal(no.code, 1, 'taken without a word about the skills')
  assert.match(no.err, /skill ui-ux-pro-max: /)
  assert.match(no.err, /skill unslop: /)
  assert.equal(r.me().reports.length, 0)
  const flag = /--used "([^"]+)"/.exec(no.err)[1].replace(/<[^>]+>/g, 'not used, the work had no screen')
  const yes = r.report('--used', flag)
  assert.equal(yes.code, 0, yes.err)
})

test('row 27: a missing file, an empty file, one word or no answer does not count, and what was right is kept in the printed flag', () => {
  const r = run()
  fs.writeFileSync(path.join(sb.root, 'empty.md'), '')
  for (const v of ['design/none.md', 'none.md', 'empty.md', 'yes', 'n/a', 'was used', '', '- - -']) {
    const x = r.report('--used', `ui-ux-pro-max=${v}|unslop=read the copy with it`)
    assert.equal(x.code, 1, `"${v}" is taken`)
    assert.match(x.err, /skill ui-ux-pro-max: /)
    assert.match(x.err, /--used "unslop=read the copy with it\|ui-ux-pro-max=</)
  }
  assert.equal(r.report('--used', 'ui-ux-pro-max=the palette came from it').code, 1, 'unslop is not answered')
  assert.equal(r.report('--used').code, 1)
})

test('rows 14 and 27: what is missing about files and skills comes in one refusal', () => {
  const r = run(['unslop'])
  spawnSync('git', ['-C', sb.root, 'init', '-q'])
  fs.writeFileSync(path.join(sb.root, 'fix.js'), 'x')
  const no = r.report('--files', 'fix.js')
  fs.rmSync(path.join(sb.root, '.git'), { recursive: true, force: true })
  assert.equal(no.code, 1)
  assert.match(no.err, /add: --uncommitted "<why>" --used "unslop=</)
})
