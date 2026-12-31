// a-rolecheck: scripts/roles-check.mjs holds "## How the best in this trade actually work"
// (docs/ROLE-STANDARD.md section 11). Before this, a doc marked RESEARCHED passed without
// the section, and nothing checked that a method in it had a source or an evidence grade.
//
// The checker finds roles/ from its own location, so each case runs a copy in a temp tree
// where every designation is a generated stub except one doc written here. HOME points at
// the same tree, so the result does not depend on the skills on this laptop.
//
// Run: node --test test/roles-check-section.test.js

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { REPO } from './helpers.mjs'
import { roleMarkdown } from '../bin/catalogue.mjs'

const SLUG = 'proofreader'   // a specialist that verifies nobody: no Breadth or Verifies needed
const HEADING = 'How the best in this trade actually work'
const GOOD = [
  '- **Two passes.** Read once for sense and once for marks. Measured in one survey. [S1] `strong`',
  '- **Read aloud.** Practitioner advice, nothing measured. [S1] [L1] `weak`',
  '- **Read backwards.** Found in a secondary page only; a study would confirm it. [S1] `unverified`',
]
const TODAY = new Date().toISOString().slice(0, 10)
let root

before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'army-rolesection-'))
  for (const d of ['bin', 'scripts']) fs.cpSync(path.join(REPO, d), path.join(root, d), { recursive: true })
  fs.mkdirSync(path.join(root, 'docs'))
  for (const f of ['ROLE-STANDARD.md', 'ROLE-CATALOGUE.md']) fs.copyFileSync(path.join(REPO, 'docs', f), path.join(root, 'docs', f))
  fs.mkdirSync(path.join(root, '.claude', 'skills', 'copy-editing'), { recursive: true })
  fs.writeFileSync(path.join(root, '.claude', 'skills', 'copy-editing', 'SKILL.md'), '# fixture\n')
  const cat = JSON.parse(fs.readFileSync(path.join(root, 'bin', 'catalogue.json'), 'utf8'))
  for (const d of cat.designations.filter(x => !x.human)) {
    const dir = path.join(root, 'roles', d.slug)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'ROLE.md'), roleMarkdown(d, cat))
    fs.writeFileSync(path.join(dir, 'TRAINING.md'), `# Training — ${d.slug}\n\nWritten by \`node bin/army.mjs train ${d.slug} --note "<lesson>"\` and nothing else.\n`)
  }
})
after(() => fs.rmSync(root, { recursive: true, force: true }))

/** A researched doc that passes every rule. `best` is the section's lines; null leaves the section out. */
function researched(best) {
  const claim = (t) => [`## ${t}`, '', '- A sourced line. [S1]', '']
  return [
    '# Proofreader', '', 'Tier: **specialist** (docs/ROLE-STANDARD.md, section 3)', '',
    `Research status: RESEARCHED ${TODAY}`, '',
    ...claim('What the trade is'), ...claim('What it does now'), ...claim('How good work is judged'),
    ...(best ? [`## ${HEADING}`, '', 'An intro line needs no source.', '', ...best, ''] : []),
    ...claim('In this company'),
    '## Skills to load', '', '- `copy-editing`: the trade.', '',
    '## Research and verify', '', 'Open the source.', '',
    '## Not covered', '', 'Nothing.', '',
    '## Sources', '', '| Id | URL or path | What it is | Opened | Date |', '|---|---|---|---|---|',
    `| S1 | https://example.org/ | a fixture | opened ${TODAY} | none |`,
    `| L1 | docs/ROLE-CATALOGUE.md | a fixture | opened ${TODAY} | this repo |`, '',
  ].join('\n')
}

function check(doc) {
  const file = path.join(root, 'roles', SLUG, 'ROLE.md')
  const stub = fs.readFileSync(file, 'utf8')
  try {
    if (doc !== undefined) fs.writeFileSync(file, doc)
    const r = spawnSync(process.execPath, [path.join(root, 'scripts', 'roles-check.mjs')], { cwd: root, encoding: 'utf8', env: { ...process.env, HOME: root } })
    return { code: r.status, out: r.stdout + r.stderr, problems: r.stdout.split('\n').filter(l => l.startsWith('  - ')).map(l => l.slice(4)) }
  } finally { fs.writeFileSync(file, stub) }
}

/** Exactly one problem, so the refusal is for the reason named and not for a broken fixture. */
function refusedOnce(doc, re) {
  const r = check(doc)
  assert.equal(r.problems.length, 1, r.out)
  assert.match(r.problems[0], re)
  assert.equal(r.code, 1)
}

test('a complete researched doc passes, with all three grades in use', () => {
  const r = check(researched(GOOD))
  assert.deepEqual(r.problems, [])
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /^1 researched: proofreader \(passes/m)
})

test('a stub marked NOT YET RESEARCHED passes as a stub, without the section', () => {
  const r = check()
  assert.ok(!fs.readFileSync(path.join(root, 'roles', SLUG, 'ROLE.md'), 'utf8').includes(HEADING))
  assert.deepEqual(r.problems, [])
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /^0 researched: -$/m)
})

test('a researched doc without the section is refused', () => {
  refusedOnce(researched(null), /^proofreader: R1 missing section "## How the best in this trade actually work"$/)
})

test('the section with no method in it is refused', () => {
  refusedOnce(researched(['Methods to follow.']), /R9 .*no method/)
})

test('a bullet that does not end in a grade is refused, whatever the near miss', () => {
  for (const tail of ['', ' strong', ' `strong`.', ' `Strong`', ' `medium`', ' `strong` or so', ' `strong` `proven`', ' `weak evidence`']) {
    refusedOnce(researched([...GOOD, `- **Ungraded.** A method. [S1]${tail}`]), /R9 .*`strong`, `weak` or `unverified`.*Ungraded/)
  }
})

test('every bullet is held, not only the last or the top-level ones', () => {
  refusedOnce(researched(['- **Ungraded.** A method. [S1]', ...GOOD]), /R9 .*Ungraded/)
  refusedOnce(researched([GOOD[0], '  - **Ungraded.** Nested. [S1]', GOOD[1]]), /R9 .*Ungraded/)
})

test('a graded bullet with no source is refused, and so is an undefined one', () => {
  for (const g of ['strong', 'weak', 'unverified']) {
    refusedOnce(researched([...GOOD, `- **Unsourced.** A method. \`${g}\``]), /R2 uncited claim in "How the best in this trade actually work": - \*\*Unsourced/)
  }
  refusedOnce(researched([...GOOD, '- **Dangling.** A method. [S9] `weak`']), /R3 cites \[S9\]/)
})

test('a method under another list marker cannot slip past the source and grade rules', () => {
  for (const m of ['*', '+', '1.', '2)']) refusedOnce(researched([...GOOD, `${m} **Other marker.** No source, no grade.`]), /R9 .*"- ".*Other marker/)
})

test('the real researched docs carry the section with three to six methods each', () => {
  for (const slug of ['architect', 'delivery-manager', 'executive-secretary']) {
    const md = fs.readFileSync(path.join(REPO, 'roles', slug, 'ROLE.md'), 'utf8')
    const body = md.split(`\n## ${HEADING}\n`)[1]
    assert.ok(body, `${slug} has the section`)
    const n = body.split('\n## ')[0].split('\n').filter(l => l.startsWith('- **')).length
    assert.ok(n >= 3 && n <= 6, `${slug} has ${n} methods`)
  }
})
