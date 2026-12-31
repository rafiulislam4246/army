// Mistake #28 — company.json departments carried only id, name and floor, so "who
// is in Engineering" needed a scan of every roles/*/ROLE.md. These tests hold the
// designations index that closes it:
//
//   - company.json carries `designations` on every department, next to `floor`;
//   - that index agrees with the ROLE.md files on disk, both ways (no drift);
//   - `army company --in <dept>` answers from company.json alone: it still answers
//     with roles/ deleted, and it prints what company.json says even when that
//     disagrees with bin/catalogue.json, so it cannot be reading either of them;
//   - `catalogue-check` fails when the index drifts, and `--write` regenerates it
//     without touching departments, floors or employees.
//
// Run: node --test test/designations.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const temps = []
after(() => temps.forEach(d => fs.rmSync(d, { recursive: true, force: true })))

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))

// Every ROLE.md on disk, read the slow way: the ground truth the index must match.
function roleFiles(rolesDir) {
  const out = []
  for (const d of fs.readdirSync(rolesDir)) {
    const f = path.join(rolesDir, d, 'ROLE.md')
    if (!fs.existsSync(f)) continue
    const md = fs.readFileSync(f, 'utf8')
    const slug = (md.match(/Designation `([^`]+)`/) || [])[1]
    const dept = (md.match(/department \*\*([^*]+)\*\*/) || [])[1]
    assert.ok(slug && dept, `${d}/ROLE.md has no "Designation \`slug\`" or "department **Name**" line`)
    out.push({ dir: d, slug, deptName: dept })
  }
  return out
}

// A copy of the repo's CLI, catalogue, company.json and (optionally) roles/, so a
// test can break any of them without touching the real tree.
function sandbox({ roles = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'army-desig-'))
  temps.push(root)
  fs.mkdirSync(path.join(root, 'bin'))
  for (const f of fs.readdirSync(path.join(REPO, 'bin'))) {
    if (f.endsWith('.mjs') || f.endsWith('.json')) fs.copyFileSync(path.join(REPO, 'bin', f), path.join(root, 'bin', f))
  }
  fs.mkdirSync(path.join(root, 'docs'))
  fs.copyFileSync(path.join(REPO, 'docs', 'ROLE-CATALOGUE.md'), path.join(root, 'docs', 'ROLE-CATALOGUE.md'))
  fs.copyFileSync(path.join(REPO, 'company.json'), path.join(root, 'company.json'))
  if (roles) {
    for (const d of fs.readdirSync(path.join(REPO, 'roles'))) {
      const src = path.join(REPO, 'roles', d, 'ROLE.md')
      if (!fs.existsSync(src)) continue
      fs.mkdirSync(path.join(root, 'roles', d), { recursive: true })
      fs.copyFileSync(src, path.join(root, 'roles', d, 'ROLE.md'))
    }
  }
  fs.mkdirSync(path.join(root, 'runs'))
  const node = (script, ...argv) => {
    const r = spawnSync(process.execPath, [path.join(root, 'bin', script), ...argv], {
      cwd: root, encoding: 'utf8', env: { ...process.env, ARMY_SKIP_SKILL_CHECK: '1' },
    })
    return { code: r.status, out: r.stdout, err: r.stderr }
  }
  return {
    root,
    cli: (...a) => node('army.mjs', ...a),
    check: (...a) => node('catalogue-check.mjs', ...a),
    company: () => readJson(path.join(root, 'company.json')),
    writeCompany: (c) => fs.writeFileSync(path.join(root, 'company.json'), `${JSON.stringify(c, null, 2)}\n`),
  }
}

test('#28 every company.json department carries floor and a designations index', () => {
  const company = readJson(path.join(REPO, 'company.json'))
  assert.equal(company.departments.length, 14)
  for (const dep of company.departments) {
    assert.equal(typeof dep.floor, 'number', `${dep.id}: floor missing`)
    assert.ok(Array.isArray(dep.designations), `${dep.id}: no designations index in company.json`)
    assert.ok(dep.designations.length > 0, `${dep.id}: designations index is empty`)
    for (const d of dep.designations) {
      assert.ok(d.slug && d.name, `${dep.id}: designation entry without slug or name: ${JSON.stringify(d)}`)
      assert.equal(typeof d.role, 'boolean', `${dep.id}/${d.slug}: "role" must say whether roles/${d.slug}/ROLE.md exists`)
    }
  }
})

test('#28 the index matches the ROLE.md files on disk, both ways', () => {
  const company = readJson(path.join(REPO, 'company.json'))
  const byName = new Map(company.departments.map(d => [d.name, d.id]))
  const onDisk = roleFiles(path.join(REPO, 'roles'))
  assert.equal(onDisk.length, 96, `expected a ROLE.md for every hireable designation, found ${onDisk.length}`)

  const fromFiles = new Set(onDisk.map(r => {
    const id = byName.get(r.deptName)
    assert.ok(id, `${r.dir}/ROLE.md names department "${r.deptName}", which company.json does not have`)
    assert.equal(r.dir, r.slug, `${r.dir}/ROLE.md says designation ${r.slug}`)
    return `${id}/${r.slug}`
  }))
  const fromIndex = new Set(company.departments.flatMap(dep =>
    (dep.designations || []).filter(d => d.role).map(d => `${dep.id}/${d.slug}`)))

  const missing = [...fromFiles].filter(x => !fromIndex.has(x))
  const extra = [...fromIndex].filter(x => !fromFiles.has(x))
  assert.deepEqual(missing, [], `ROLE.md files the index does not list as role:true: ${missing.join(', ')}`)
  assert.deepEqual(extra, [], `index says role:true but no ROLE.md in that department: ${extra.join(', ')}`)

  // A slug appears once in the whole company: one designation, one department.
  const all = company.departments.flatMap(dep => (dep.designations || []).map(d => d.slug))
  assert.equal(new Set(all).size, all.length, 'a designation is listed under two departments')
})

test('#28 company --in engineering answers from company.json with roles/ gone', () => {
  const sb = sandbox({ roles: false })
  assert.ok(!fs.existsSync(path.join(sb.root, 'roles')))
  const r = sb.cli('company', '--in', 'engineering')
  assert.equal(r.code, 0, r.err)
  const eng = sb.company().departments.find(d => d.id === 'engineering')
  for (const d of eng.designations) assert.match(r.out, new RegExp(`\\b${d.slug}\\b`), `missing ${d.slug}:\n${r.out}`)
  assert.match(r.out, /floor 7/)
})

test('#28 company --in prints what company.json says, not the catalogue', () => {
  const sb = sandbox()
  const c = sb.company()
  const eng = c.departments.find(d => d.id === 'engineering')
  eng.designations = [{ slug: 'zz-sentinel-designation', name: 'Sentinel', scale: 'LB', role: false }]
  c.employees = []   // the people line names their designations too
  sb.writeCompany(c)
  const r = sb.cli('company', '--in', 'engineering')
  assert.equal(r.code, 0, r.err)
  assert.match(r.out, /zz-sentinel-designation/)
  assert.doesNotMatch(r.out, /software-developer/, 'output came from somewhere other than company.json')
})

test('#28 company --in refuses when company.json has no index, and names the fix', () => {
  const sb = sandbox()
  const c = sb.company()
  for (const d of c.departments) delete d.designations
  sb.writeCompany(c)
  const r = sb.cli('company', '--in', 'engineering')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /catalogue-check\.mjs --write/)
})

test('#28 company --in nonsense is refused, naming the departments', () => {
  const sb = sandbox()
  const r = sb.cli('company', '--in', 'nonsense')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /engineering/)
  assert.match(r.err, /administration-front-office/)
})

test('#28 catalogue-check fails when the company.json index drifts', () => {
  const sb = sandbox()
  const clean = sb.check()
  assert.equal(clean.code, 0, clean.out + clean.err)
  const c = sb.company()
  c.departments.find(d => d.id === 'engineering').designations.pop()
  sb.writeCompany(c)
  const drift = sb.check()
  assert.equal(drift.code, 1, drift.out)
  assert.match(drift.out, /company\.json/)
})

test('#28 catalogue-check --write rebuilds the index and keeps floors and employees', () => {
  const sb = sandbox()
  const c = sb.company()
  for (const d of c.departments) delete d.designations
  c.employees = [{ id: 'emp-keep', name: 'Keep me', department: 'design', designation: null, floor: 8 }]
  c.departments.find(d => d.id === 'sales').floor = 3
  sb.writeCompany(c)
  const w = sb.check('--write')
  assert.equal(w.code, 0, w.err)
  const after = sb.company()
  assert.deepEqual(after.employees, c.employees)
  assert.deepEqual(after.departments.map(d => [d.id, d.name, d.floor]), c.departments.map(d => [d.id, d.name, d.floor]))
  assert.ok(after.departments.every(d => Array.isArray(d.designations) && d.designations.length))
  assert.equal(sb.check().code, 0)
})
