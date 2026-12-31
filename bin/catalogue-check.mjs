#!/usr/bin/env node
// Checks docs/ROLE-CATALOGUE.md, and builds what the CLI reads from it.
//
//   node bin/catalogue-check.mjs                 check; exit 0 only when clean
//   node bin/catalogue-check.mjs --file <md>     check another copy (tests use this)
//   node bin/catalogue-check.mjs --no-sync       skip the catalogue.json / ROLE.md sync check
//   node bin/catalogue-check.mjs --write         write bin/catalogue.json and roles/<slug>/ROLE.md
//        [--roles-dir <dir>] [--json-out <file>] [--company <file>]
//
// company.json carries a designations index on each department (mistake #28), so the
// CLI and the dashboard can say who is in a department without opening all the ROLE.md
// files. --write regenerates that index and touches nothing else in company.json;
// the check fails when the index drifts from the catalogue or from roles/ on disk.
// The index is only read or written for the real company.json (or --company): a
// run with --roles-dir or --json-out pointing elsewhere leaves company.json alone.
//
// Clean means: every designation has a department, a deliverable and a named
// verifier that is itself a designation (or the Owner); none is the CEO; none
// verifies itself; bin/catalogue.json matches the markdown; and every load-bearing
// designation has roles/<slug>/ROLE.md.
//
// --write only ever writes ROLE.md, and only where there is none or the one there
// carries the generated marker. It never opens TRAINING.md: that file holds what
// Rafiul taught, and rewriting it is a destructive act that needs his approval.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseCatalogue, checkCatalogue, buildJson, roleMarkdown, ROLE_MARKER } from './catalogue.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const argv = process.argv.slice(2)
const flag = (k) => argv.includes(k)
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? path.resolve(argv[i + 1]) : d }

const file = opt('--file', path.join(ROOT, 'docs', 'ROLE-CATALOGUE.md'))
const rolesDir = opt('--roles-dir', path.join(ROOT, 'roles'))
const jsonOut = opt('--json-out', path.join(ROOT, 'bin', 'catalogue.json'))
const companyFile = opt('--company', argv.includes('--roles-dir') || argv.includes('--json-out') ? null : path.join(ROOT, 'company.json'))

if (!fs.existsSync(file)) { console.error(`catalogue-check: no catalogue at ${file}`); process.exit(1) }
const md = fs.readFileSync(file, 'utf8')
const cat = parseCatalogue(md)
const problems = checkCatalogue(cat)
const lb = cat.designations.filter(d => d.loadBearing)
const rel = (p) => { const r = path.relative(ROOT, p); return r && !r.startsWith('..') ? r : p }

// The index for one department: every designation in it except the human Owner,
// in catalogue order, and whether roles/<slug>/ROLE.md exists on disk right now.
function designationIndex(depId) {
  return cat.designations
    .filter(d => d.department === depId && !d.human)
    .map(d => ({ slug: d.slug, name: d.name, scale: d.scale, role: fs.existsSync(path.join(rolesDir, d.slug, 'ROLE.md')) }))
}
function companyIndexProblems(company) {
  const out = []
  const name = rel(companyFile)
  for (const dep of cat.departments) {
    const have = company.departments.find(x => x.id === dep.id)
    if (!have) { out.push(`${name}: department ${dep.id} is missing`); continue }
    if (typeof have.floor !== 'number') out.push(`${name}: ${dep.id} has no floor`)
    if (!Array.isArray(have.designations)) { out.push(`${name}: ${dep.id} has no designations index — run: node bin/catalogue-check.mjs --write`); continue }
    if (JSON.stringify(have.designations) !== JSON.stringify(designationIndex(dep.id))) {
      out.push(`${name}: ${dep.id} designations index is out of date with the catalogue or roles/ — run: node bin/catalogue-check.mjs --write`)
    }
  }
  return out
}

if (flag('--write')) {
  if (problems.length) {
    console.error(`catalogue-check: refusing to write from a catalogue with ${problems.length} problems:`)
    problems.forEach(p => console.error(`  - ${p}`))
    process.exit(1)
  }
  const json = buildJson(md, rel(file))
  fs.mkdirSync(path.dirname(jsonOut), { recursive: true })
  fs.writeFileSync(`${jsonOut}.tmp`, `${JSON.stringify(json, null, 2)}\n`)
  fs.renameSync(`${jsonOut}.tmp`, jsonOut)
  console.log(`wrote ${rel(jsonOut)}: ${json.departments.length} departments, ${json.designations.length} designations`)
  let wrote = 0
  for (const d of lb) {
    const dir = path.join(rolesDir, d.slug)
    const target = path.join(dir, 'ROLE.md')
    if (fs.existsSync(target) && !fs.readFileSync(target, 'utf8').startsWith(ROLE_MARKER)) {
      console.log(`kept hand-written ${d.slug}/ROLE.md in ${rel(rolesDir)} (no generated marker)`)
      continue
    }
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(target, roleMarkdown(d, cat))
    wrote++
  }
  console.log(`wrote ${wrote} ROLE.md files under ${rel(rolesDir)} (${lb.length} load-bearing designations)`)
  if (companyFile && fs.existsSync(companyFile)) {
    // Only the index changes. id, name, floor, employees and anything else stay as written.
    const company = JSON.parse(fs.readFileSync(companyFile, 'utf8'))
    let n = 0
    for (const dep of company.departments || []) {
      if (!cat.departments.some(x => x.id === dep.id)) continue
      dep.designations = designationIndex(dep.id)
      n += dep.designations.length
    }
    fs.writeFileSync(`${companyFile}.tmp`, `${JSON.stringify(company, null, 2)}\n`)
    fs.renameSync(`${companyFile}.tmp`, companyFile)
    console.log(`wrote the designations index into ${rel(companyFile)}: ${n} designations across ${(company.departments || []).length} departments`)
  } else if (companyFile) {
    console.log(`no ${rel(companyFile)} yet; the index goes in when it exists (node bin/army.mjs company --init)`)
  }
  process.exit(0)
}

if (!flag('--no-sync')) {
  const want = buildJson(md, rel(file))
  const have = fs.existsSync(jsonOut) ? JSON.parse(fs.readFileSync(jsonOut, 'utf8')) : null
  if (!have || have.sourceSha256 !== want.sourceSha256) {
    problems.push(`${rel(jsonOut)} is out of date with ${rel(file)} — run: node bin/catalogue-check.mjs --write`)
  }
  for (const d of lb) {
    if (!fs.existsSync(path.join(rolesDir, d.slug, 'ROLE.md'))) problems.push(`#${d.n} "${d.name}": load-bearing, but ${rel(path.join(rolesDir, d.slug, 'ROLE.md'))} is missing`)
  }
  if (companyFile && fs.existsSync(companyFile)) {
    problems.push(...companyIndexProblems(JSON.parse(fs.readFileSync(companyFile, 'utf8'))))
  } else if (companyFile) {
    problems.push(`no ${rel(companyFile)} — run: node bin/army.mjs company --init, then node bin/catalogue-check.mjs --write`)
  }
}

const count = (s) => cat.designations.filter(d => d.scale === s).length
console.log(`${rel(file)}: ${cat.departments.length} departments, ${cat.designations.length} designations `
  + `(LB ${count('LB')}, Lux ${count('Lux')}, N/T ${count('N/T')}; ${lb.length} need a ROLE.md; `
  + `${cat.designations.filter(d => d.human).length} human row excluded from the verifier rule: the Owner)`)
for (const dep of cat.departments) {
  const n = cat.designations.filter(d => d.department === dep.id).length
  console.log(`  floor ${String(dep.floor).padStart(2)}  ${dep.id.padEnd(30)} ${n} designations`)
}
console.log(`${problems.length} problems`)
problems.forEach(p => console.log(`  - ${p}`))
process.exit(problems.length ? 1 : 0)
