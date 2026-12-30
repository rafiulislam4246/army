// Run: node --test dashboard/test/dashboard-suite.test.js
//
// r4-person and r4-skilltext (BRIEF.md Job 3). The person panel opens with who the
// person is, not a field table; every skill carries the one-line description read
// from its own frontmatter; a person with no designation, no skills, no reports
// still renders; a skill whose folder is missing renders and says so in plain
// words.

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  readSkillDescription,
  readRoleText,
  resolveSkillFile,
} from '../lib/skills.ts'
import {
  personOverview,
  roleSentence,
  skillsSentence,
  workSentence,
  designationLabel,
  isPlain,
} from '../lib/plain.ts'

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'army-dashboard-suite-'))

// --------------------------------------------------- Skill frontmatter: description
//
// The brief: every skill shows its own one-line `description:` from frontmatter.
// This is what replaced the disk path in the panel; without it the user sees nothing.

test('readSkillDescription: a plain line value comes through intact', () => {
  const file = path.join(TMP, 'plain.md')
  fs.writeFileSync(file,
    '---\n' +
    'name: plain-skill\n' +
    'description: Guides stable API and interface design.\n' +
    '---\n\n# Plain Skill\nBody.\n',
  )
  assert.equal(readSkillDescription(file), 'Guides stable API and interface design.')
})

test('readSkillDescription: a quoted value drops its surrounding quotes', () => {
  const file = path.join(TMP, 'quoted.md')
  fs.writeFileSync(file,
    '---\nname: q\ndescription: "Rewrite AI-sounding text so it reads like the writer."\n---\n',
  )
  assert.equal(readSkillDescription(file), 'Rewrite AI-sounding text so it reads like the writer.')
})

test('readSkillDescription: a block value reads as one line', () => {
  const file = path.join(TMP, 'block.md')
  fs.writeFileSync(file,
    '---\nname: b\ndescription: |\n' +
    '  Rewrite AI-sounding text so it reads like the writer without changing what it says.\n' +
    '  Use when editing or reviewing prose for AI tells.\n' +
    '---\n',
  )
  const out = readSkillDescription(file)
  assert.ok(out && out.startsWith('Rewrite AI-sounding text'))
  assert.ok(out.includes('Use when editing or reviewing prose for AI tells.'))
  assert.ok(!out.includes('\n'))
})

test('readSkillDescription: a SKILL.md with no frontmatter returns null', () => {
  const file = path.join(TMP, 'nofm.md')
  fs.writeFileSync(file, '# Just a heading, no YAML up top\n\nBody.\n')
  assert.equal(readSkillDescription(file), null)
})

test('readSkillDescription: a SKILL.md with frontmatter but no description returns null', () => {
  const file = path.join(TMP, 'noDesc.md')
  fs.writeFileSync(file, '---\nname: x\n---\n')
  assert.equal(readSkillDescription(file), null)
})

test('readSkillDescription: a missing file returns null', () => {
  assert.equal(readSkillDescription(path.join(TMP, 'does-not-exist.md')), null)
})

test('readSkillDescription: a null path returns null', () => {
  assert.equal(readSkillDescription(null), null)
})

// --------------------------------------------------- Role text from ROLE.md
//
// The brief: the panel should say what the designation means in words from the
// role's own ROLE.md, not print a slug. That reads from a fixed table in ROLE.md.

test('readRoleText: a role file yields title, accountable and the one question', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'army-roles-'))
  const dir = path.join(root, 'roles', 'web-and-digital-interface-designer')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'ROLE.md'),
    '# Web and Digital Interface Designer\n\n' +
    'Designation `web-and-digital-interface-designer`\n\n' +
    '| | |\n|---|---|\n' +
    '| Accountable for | The screens people use |\n' +
    '| Deliverable | Designed screens with states and responsive behaviour |\n' +
    '| The one question it answers | Can someone get through this without help? |\n',
  )
  const out = readRoleText(root, 'web-and-digital-interface-designer')
  assert.ok(out)
  assert.equal(out.title, 'Web and Digital Interface Designer')
  assert.equal(out.accountable, 'The screens people use')
  assert.equal(out.question, 'Can someone get through this without help?')
})

test('readRoleText: no designation returns null', () => {
  assert.equal(readRoleText('/tmp', null), null)
  assert.equal(readRoleText('/tmp', undefined), null)
  assert.equal(readRoleText('/tmp', ''), null)
})

test('readRoleText: a missing role folder returns null without throwing', () => {
  assert.equal(readRoleText(TMP, 'no-such-role'), null)
})

// --------------------------------------------------- Overview sentences
//
// Three or four plain sentences lead the tab. PROTOCOL.md §11 binds every one of
// them: the first sentence of each string holds no task ids, no finding codes, no
// file paths, no agent ids. The read-aloud check (Job 3 proof 5) runs isPlain on
// each sentence here.

const AGENTS = new Set(['th-ux', 'staff-ceo', 'staff-chart', 'staff-person', 'qa-r4', 'mgr', 'commander'])

function assertPlain(sentence, label) {
  assert.ok(sentence, `${label}: empty`)
  assert.ok(isPlain(sentence, AGENTS), `${label} carries an id or path: ${sentence}`)
}

test('roleSentence: a known role reads as what they look after', () => {
  const s = roleSentence({ title: 'Web and Digital Interface Designer', accountable: 'The screens people use', question: 'Can someone get through this without help?' })
  assertPlain(s, 'roleSentence known')
  assert.ok(s.toLowerCase().includes('screens people use'))
})

test('roleSentence: no role on file reads in plain words', () => {
  assertPlain(roleSentence(null), 'roleSentence null')
  assertPlain(roleSentence(undefined), 'roleSentence undef')
})

test('skillsSentence: skills with a short write-up open with what they are good at', () => {
  const s = skillsSentence([
    { name: 'frontend-ui-engineering', resolvedFrom: '~/x', description: 'Builds production-quality, accessible, responsive user-facing UIs. Use when building UIs.' },
    { name: 'humanizer', resolvedFrom: '~/y', description: 'Rewrite AI-sounding text so it reads like the writer.' },
  ])
  assertPlain(s.split(':')[0] + '.', 'skillsSentence head')
  assert.ok(s.includes('production-quality'))
})

test('skillsSentence: no skills reads in plain words', () => {
  assertPlain(skillsSentence([]), 'skillsSentence empty')
  assertPlain(skillsSentence(null), 'skillsSentence null')
})

test('skillsSentence: skills present but none have a write-up still reads in plain words', () => {
  const s = skillsSentence([
    { name: 'mystery', resolvedFrom: '~/z', description: null },
    { name: 'secret', resolvedFrom: null, description: null },
  ])
  assertPlain(s, 'skillsSentence no desc')
})

test('workSentence: a working agent with a plain task reads as what they are on', () => {
  const s = workSentence('working', 'Writing the person panel', 'Design head')
  assertPlain(s, 'workSentence working')
  assert.ok(s.includes('reporting to Design head'))
})

test('workSentence: an idle agent reads in plain words', () => {
  assertPlain(workSentence('idle', '', 'Rafiul'), 'workSentence idle')
})

test('personOverview: the three sentences for a fully fitted person are all plain', () => {
  const ov = personOverview({
    role: { title: 'Web and Digital Interface Designer', accountable: 'The screens people use', question: 'Can someone get through this without help?' },
    skills: [{ name: 'frontend-ui-engineering', resolvedFrom: '~/x', description: 'Builds production-quality user-facing UIs.' }],
    state: 'working',
    doing: 'Writing the person panel',
    bossName: 'Design head',
  })
  assertPlain(ov.role, 'overview.role')
  assertPlain(ov.work, 'overview.work')
  assertPlain(ov.good, 'overview.good')
})

test('personOverview: a person with no designation, no skills, no boss still renders three plain sentences', () => {
  const ov = personOverview({
    role: null,
    skills: null,
    state: 'idle',
    doing: '',
    bossName: null,
  })
  assertPlain(ov.role, 'overview.role (empty)')
  assertPlain(ov.work, 'overview.work (empty)')
  assertPlain(ov.good, 'overview.good (empty)')
  assert.ok(ov.role.toLowerCase().includes('no role'))
  assert.ok(ov.good.toLowerCase().includes('no skills'))
})

test('designationLabel: a known role shows its title, not its slug', () => {
  assert.equal(
    designationLabel({ title: 'Web and Digital Interface Designer', accountable: '', question: '' }, 'web-and-digital-interface-designer'),
    'Web and Digital Interface Designer',
  )
})

test('designationLabel: no role file falls back to the slug in words, not a slug', () => {
  const label = designationLabel(null, 'web-and-digital-interface-designer')
  assert.ok(!label.includes('-'), `label still has a slug: ${label}`)
})

test('designationLabel: no designation at all reads in plain words', () => {
  const label = designationLabel(null, null)
  assert.ok(label.toLowerCase().includes('no role'), label)
})

// --------------------------------------------------- Missing skill folder (Job 3 proof 3)

test('resolveSkillFile: a skill whose folder does not exist on this laptop resolves to null', () => {
  assert.equal(resolveSkillFile('skill-that-cannot-exist-here-' + Date.now()), null)
})
