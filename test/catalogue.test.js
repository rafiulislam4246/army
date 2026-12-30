// M1 — the role catalogue. test-plan.md M1.1, M1.2, M1.5, M1.6 (catalogue half).
//
// Run: node --test test/catalogue.test.js
//
// Reads the real docs/ROLE-CATALOGUE.md and roles/ (read only). Every write goes
// to a fresh temp directory; the last test proves roles/ was not touched.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CHECK = path.join(REPO, 'bin', 'catalogue-check.mjs')
const CATALOGUE = path.join(REPO, 'docs', 'ROLE-CATALOGUE.md')
const temps = []
function tmp() { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'army-cat-')); temps.push(d); return d }
after(() => temps.forEach(d => fs.rmSync(d, { recursive: true, force: true })))

function check(...argv) {
  const r = spawnSync(process.execPath, [CHECK, ...argv], { encoding: 'utf8' })
  return { code: r.status, out: r.stdout, err: r.stderr }
}

function rolesSnapshot() {
  const out = {}
  const walk = (dir) => {
    let ents = []
    try { ents = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of ents) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else out[path.relative(REPO, p)] = fs.statSync(p).mtimeMs
    }
  }
  walk(path.join(REPO, 'roles'))
  return out
}
const rolesBefore = rolesSnapshot()

// A broken copy of the real catalogue: `mutate` gets the markdown, returns new markdown.
function brokenCopy(mutate) {
  const dir = tmp()
  const file = path.join(dir, 'ROLE-CATALOGUE.md')
  const md = fs.readFileSync(CATALOGUE, 'utf8')
  const out = mutate(md)
  assert.notEqual(out, md, 'the mutation changed nothing, so this test would prove nothing')
  fs.writeFileSync(file, out)
  return file
}

test('M1.1/M1.2 the real catalogue passes: exit 0, 93 designations, 14 departments', () => {
  const r = check()
  assert.equal(r.code, 0, `${r.out}\n${r.err}`)
  assert.match(r.out, /93 designations/)
  assert.match(r.out, /14 departments/)
  assert.match(r.out, /0 problems/)
})

test('M1.1 a row with no deliverable fails, naming the row', () => {
  const file = brokenCopy(md => md.replace(
    '| Burn rate, cost variance, forecast at completion, variance analysis |', '|  |'))
  const r = check('--file', file, '--no-sync')
  assert.notEqual(r.code, 0)
  assert.match(r.out + r.err, /#7 "Project Accountant \/ Cost Controller": no deliverable/)
})

test('M1.1 a row whose verifier is (none) fails, unless it is the human Owner', () => {
  const file = brokenCopy(md => md.replace(
    '| "Is this estimate believable?" | Controller |', '| "Is this estimate believable?" | (none) |'))
  const r = check('--file', file, '--no-sync')
  assert.notEqual(r.code, 0)
  assert.match(r.out + r.err, /#8 "Budget Analyst": no named verifier/)
})

test('M1.1 a verifier that names no designation in the catalogue fails', () => {
  const file = brokenCopy(md => md.replace(
    '| "Is this estimate believable?" | Controller |', '| "Is this estimate believable?" | Somebody Sensible |'))
  const r = check('--file', file, '--no-sync')
  assert.notEqual(r.code, 0)
  assert.match(r.out + r.err, /verifier "somebody-sensible"/)
})

test('M1.2 an agent designation named CEO fails', () => {
  const file = brokenCopy(md => md.replace('| 5 | Chief Operating Officer |', '| 5 | CEO |'))
  const r = check('--file', file, '--no-sync')
  assert.notEqual(r.code, 0)
  assert.match(r.out + r.err, /#5 "CEO": an agent designation may not be the CEO/)
})

test('M1.6 a designation that verifies itself fails', () => {
  const file = brokenCopy(md => md.replace(
    '| "Is this estimate believable?" | Controller |', '| "Is this estimate believable?" | Budget Analyst |'))
  const r = check('--file', file, '--no-sync')
  assert.notEqual(r.code, 0)
  assert.match(r.out + r.err, /#8 "Budget Analyst": verifies itself/)
})

test('M1.5 every load-bearing designation has roles/<slug>/ROLE.md — zero misses', () => {
  const cat = JSON.parse(fs.readFileSync(path.join(REPO, 'bin', 'catalogue.json'), 'utf8'))
  const lb = cat.designations.filter(d => d.loadBearing)
  assert.ok(lb.length >= 40, `only ${lb.length} load-bearing rows parsed`)
  const misses = lb.filter(d => !fs.existsSync(path.join(REPO, 'roles', d.slug, 'ROLE.md'))).map(d => d.slug)
  assert.deepEqual(misses, [])
  // and the human Owner has no ROLE.md: it is never hired
  assert.equal(fs.existsSync(path.join(REPO, 'roles', 'owner', 'ROLE.md')), false)
})

test('bin/catalogue.json is in step with the markdown it was built from', () => {
  const r = check()
  assert.doesNotMatch(r.out + r.err, /out of date/)
  const stale = brokenCopy(md => `${md}\n<!-- edited -->\n`)
  const s = check('--file', stale)
  assert.notEqual(s.code, 0)
  assert.match(s.out + s.err, /catalogue\.json is out of date/)
})

test('--write never overwrites TRAINING.md, and never overwrites a hand-written ROLE.md', () => {
  const roles = tmp()
  fs.mkdirSync(path.join(roles, 'editor'), { recursive: true })
  const training = '# Training — editor\n\n## 1. 2026-12-28\n\nRafiul taught this. Keep it.\n'
  fs.writeFileSync(path.join(roles, 'editor', 'TRAINING.md'), training)
  fs.mkdirSync(path.join(roles, 'controller'), { recursive: true })
  fs.writeFileSync(path.join(roles, 'controller', 'ROLE.md'), 'hand written, no marker\n')
  const json = path.join(tmp(), 'catalogue.json')

  const r = check('--write', '--roles-dir', roles, '--json-out', json)
  assert.equal(r.code, 0, `${r.out}\n${r.err}`)
  assert.equal(fs.readFileSync(path.join(roles, 'editor', 'TRAINING.md'), 'utf8'), training)
  assert.match(fs.readFileSync(path.join(roles, 'editor', 'ROLE.md'), 'utf8'), /Deliverable/)
  assert.equal(fs.readFileSync(path.join(roles, 'controller', 'ROLE.md'), 'utf8'), 'hand written, no marker\n')
  assert.match(r.out, /kept hand-written controller\/ROLE\.md/)

  // a second write over its own output is allowed and changes nothing in TRAINING.md
  const again = check('--write', '--roles-dir', roles, '--json-out', json)
  assert.equal(again.code, 0, again.err)
  assert.equal(fs.readFileSync(path.join(roles, 'editor', 'TRAINING.md'), 'utf8'), training)
})

test('this file wrote nothing under the real roles/', () => {
  assert.deepEqual(rolesSnapshot(), rolesBefore)
})

test('dashboard/lib/types.ts DepartmentId lists exactly the catalogue departments, in floor order', () => {
  const cat = JSON.parse(fs.readFileSync(path.join(REPO, 'bin', 'catalogue.json'), 'utf8'))
  const ts = fs.readFileSync(path.join(REPO, 'dashboard', 'lib', 'types.ts'), 'utf8')
  const block = ts.match(/export type DepartmentId =([\s\S]*?)\n\n/)
  assert.ok(block, 'no DepartmentId type in types.ts')
  const ids = [...block[1].matchAll(/'([a-z-]+)'/g)].map(m => m[1])
  assert.deepEqual(ids, cat.departments.map(d => d.id))
  assert.deepEqual(cat.departments.map(d => d.floor), cat.departments.map((_, i) => i + 1))
})
