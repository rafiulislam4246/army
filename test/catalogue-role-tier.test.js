// roleMarkdown() keeps the research status and the tier (staff-guards, run 5, order
// msg-my8kmqgq-t1tz; Rafiul's answer to ask-my8j2f37-ndqr). Regenerating the catalogue
// with `catalogue-check --write` erased both lines from every generated ROLE.md, so
// scripts/roles-check.mjs failed on 40 files and a generated stub lost the line that
// marks it as not researched. The generator now writes both lines itself. The tier is
// read from the table in docs/ROLE-STANDARD.md section 3, where the standard keeps it.
//
// Every write goes to a temp copy of bin/ + roles/ + docs/ + scripts/. Never the real roles/.
//
// Run: node --test test/catalogue-role-tier.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseCatalogue, roleMarkdown, ROLE_MARKER } from '../bin/catalogue.mjs'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const cat = parseCatalogue(fs.readFileSync(path.join(REPO, 'docs', 'ROLE-CATALOGUE.md'), 'utf8'))
const des = (slug) => cat.designations.find(d => d.slug === slug)
const STATUS_RE = /^Research status: (NOT YET RESEARCHED|RESEARCHED (\d{4}-\d{2}-\d{2}))$/   // scripts/roles-check.mjs
const TIER_RE = /^Tier: \*\*(top|specialist)\*\*/                                          // scripts/roles-check.mjs
const lines = (md, re) => md.split('\n').filter(l => re.test(l))

const temps = []
after(() => temps.forEach(d => fs.rmSync(d, { recursive: true, force: true })))

test('a generated ROLE.md carries exactly one NOT YET RESEARCHED line and one Tier line, in the checker\'s form', () => {
  for (const [slug, tier] of [['account-executive', 'specialist'], ['controller', 'top'], ['software-developer', 'specialist'], ['engineering-manager', 'top']]) {
    const md = roleMarkdown(des(slug), cat)
    assert.deepEqual(lines(md, /^Research status:/), ['Research status: NOT YET RESEARCHED'], slug)
    assert.ok(lines(md, /^Research status:/).every(l => STATUS_RE.test(l)))
    const t = lines(md, /^Tier:/)
    assert.equal(t.length, 1, slug)
    assert.match(t[0], TIER_RE)
    assert.equal(t[0], `Tier: **${tier}** (docs/ROLE-STANDARD.md, section 3)`, slug)
  }
})

test('regenerating erases nothing: roleMarkdown() reproduces every generated ROLE.md on disk byte for byte', () => {
  let n = 0
  for (const d of cat.designations.filter(x => !x.human)) {
    const f = path.join(REPO, 'roles', d.slug, 'ROLE.md')
    if (!fs.existsSync(f)) continue
    const disk = fs.readFileSync(f, 'utf8')
    if (!disk.startsWith(ROLE_MARKER)) continue   // hand-written (researched): --write keeps it
    assert.equal(roleMarkdown(d, cat), disk, `${d.slug}/ROLE.md would change on --write`)
    n++
  }
  // Counted from the status lines, not from ROLE_MARKER, which the loop above uses.
  const stubs = fs.readdirSync(path.join(REPO, 'roles')).filter(s => fs.existsSync(path.join(REPO, 'roles', s, 'ROLE.md')) && /^Research status: NOT YET RESEARCHED$/m.test(fs.readFileSync(path.join(REPO, 'roles', s, 'ROLE.md'), 'utf8'))).length
  assert.equal(n, stubs, `compared ${n} generated docs, ${stubs} say NOT YET RESEARCHED`)
})

test('the tier comes from the section 3 table: a designation the table does not list is written as unlisted, never guessed', () => {
  const md = roleMarkdown(des('account-executive'), cat, { standardText: '## 3. Which tier each designation is\n\n| # | Designation | Department | Tier |\n|---|---|---|---|\n| 1 | `owner` | Executive | excluded |\n\n## 4. Next\n' })
  assert.deepEqual(lines(md, /^Tier:/), ['Tier: **unlisted** (docs/ROLE-STANDARD.md, section 3, does not list account-executive)'])
  const none = roleMarkdown(des('account-executive'), cat, { standardText: null })
  assert.match(lines(none, /^Tier:/)[0], /^Tier: \*\*unlisted\*\*/)
  assert.deepEqual(lines(none, /^Research status:/), ['Research status: NOT YET RESEARCHED'])
})

test('scratch proof: catalogue-check --write then roles-check prints 0 problems and the awaiting and researched counts that roles/ holds', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'army-roletier-'))
  temps.push(root)
  const realBefore = fs.readFileSync(path.join(REPO, 'roles', 'account-executive', 'ROLE.md'), 'utf8')
  for (const d of ['bin', 'roles', 'docs', 'scripts']) fs.cpSync(path.join(REPO, d), path.join(root, d), { recursive: true })
  fs.copyFileSync(path.join(REPO, 'company.json'), path.join(root, 'company.json'))
  // A researched doc cites a local run file as a source (R3); copy what the docs cite, read only.
  for (const f of fs.readdirSync(path.join(REPO, 'roles'))) {
    const p = path.join(REPO, 'roles', f, 'ROLE.md')
    if (!fs.existsSync(p)) continue
    for (const m of fs.readFileSync(p, 'utf8').matchAll(/\b(runs\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\.(?:json|md|ndjson))\b/g)) {
      const src = path.join(REPO, m[1])
      if (fs.existsSync(src)) { fs.mkdirSync(path.dirname(path.join(root, m[1])), { recursive: true }); fs.copyFileSync(src, path.join(root, m[1])) }
    }
  }
  const node = (...argv) => spawnSync(process.execPath, argv, { cwd: root, encoding: 'utf8' })
  const w = node(path.join(root, 'bin', 'catalogue-check.mjs'), '--write')
  assert.equal(w.status, 0, w.stdout + w.stderr)
  assert.match(w.stdout, /wrote \d+ ROLE\.md files/)
  const c = node(path.join(root, 'scripts', 'roles-check.mjs'))
  assert.equal(c.status, 0, c.stdout + c.stderr)
  assert.match(c.stdout, /^0 problems$/m)
  // The expected counts come from the status lines on disk, so researching a role does not break this.
  const status = fs.readdirSync(path.join(REPO, 'roles')).map(s => path.join(REPO, 'roles', s, 'ROLE.md')).filter(f => fs.existsSync(f)).flatMap(f => lines(fs.readFileSync(f, 'utf8'), STATUS_RE))
  const awaiting = status.filter(l => l === 'Research status: NOT YET RESEARCHED').length
  const researched = status.length - awaiting
  assert.equal(awaiting + researched, 96, 'every hireable designation has one status line')
  assert.equal(/^(\d+) awaiting research$/m.exec(c.stdout)?.[1], String(awaiting), c.stdout)
  assert.equal(/^(\d+) researched:/m.exec(c.stdout)?.[1], String(researched), c.stdout)
  assert.equal(fs.readFileSync(path.join(REPO, 'roles', 'account-executive', 'ROLE.md'), 'utf8'), realBefore, 'the real roles/ was not written')
})
