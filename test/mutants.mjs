#!/usr/bin/env node
// Watch the tests fail. Each mutant breaks one behaviour in a copy of bin/army.mjs
// (or bin/supervise.mjs), and the named test file is run against that copy. A
// mutant the tests do not catch is a test that proves nothing, so this exits 1 if
// any mutant survives, or if a mutant's source line is no longer in the file.
//
//   node test/mutants.mjs            all mutants
//   node test/mutants.mjs train      only those whose name contains "train"
//
// The real files are never modified: mutants are written to a temp directory.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// `node --test` with no file list also picks up every .mjs under test/. This is a
// runner, not a test: under the test runner it steps aside instead of recursing.
if (process.env.NODE_TEST_CONTEXT) {
  console.log('test/mutants.mjs is run directly: node test/mutants.mjs')
  process.exit(0)
}

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.ARMY_CLI ? path.resolve(process.env.ARMY_CLI) : path.join(REPO, 'bin', 'army.mjs')

const MUTANTS = [
  // ---- M6 train
  { name: 'train: empty note accepted', test: 'train', find: "if (!note.trim()) {", replace: 'if (false) {' },
  { name: 'train: --forget upper bound off', test: 'train', find: 'n > blocks.length)', replace: 'n > blocks.length + 100)' },
  { name: 'train: --forget lower bound off', test: 'train', find: 'n < 1 ||', replace: 'n < -100 ||' },
  { name: 'train: lesson number = count (reuses a label)', test: 'train', find: 'const count = (nums.length ? Math.max(...nums) : 0) + 1', replace: "const count = (fs.readFileSync(file, 'utf8').match(/^## /gm) || []).length + 1" },
  { name: 'train: no role slugs to "undefined"', test: 'train', find: "const r = (role && role !== true && roleSlug(role)) || die(", replace: 'const r = roleSlug(role) || die(' },
  { name: 'train: --list creates nothing message gone', test: 'train', find: 'nothing taught yet.`)', replace: 'empty.`)' },
  { name: 'train: forget drops the header', test: 'train', find: 'fs.writeFileSync(file, [head, ...blocks].join', replace: 'fs.writeFileSync(file, [...blocks].join' },
  { name: 'train: resume omits training', test: 'train', find: 'if (training || roleTraining || desTraining) {', replace: 'if (false) {' },
  // ---- M7 checkpoint / resume
  { name: 'checkpoint: empty checkpoint accepted', test: 'continuity', find: 'if (!entry.doing && !entry.done && !entry.next) {', replace: 'if (false) {' },
  { name: 'checkpoint: unknown agent accepted', test: 'continuity', find: "if (!loadArmy(a.run).agents.some(x => x.id === agent)) die(", replace: 'if (false) die(' },
  { name: 'checkpoint: history cap 21', test: 'continuity', find: '.slice(-20)', replace: '.slice(-21)' },
  { name: 'checkpoint: latest not updated', test: 'continuity', find: 'prev.latest = entry', replace: 'prev.latest = prev.latest || entry' },
  { name: 'resume: no-checkpoint branch removed', test: 'continuity', find: 'if (!L) {', replace: 'if (false) {' },
  { name: 'resume: start here dropped', test: 'continuity', find: "out.push(`## Start here\\n\\n${L.next", replace: "out.push(`## Next\\n\\n${L.next" },
  { name: 'resume: objective dropped', test: 'continuity', find: "out.push(army.objective || '(none recorded)')", replace: "out.push('(none recorded)')" },
  { name: 'resume: rules dropped', test: 'continuity', find: "out.push('## The rules you work under')", replace: "out.push('')" },
  { name: 'resume: skills dropped', test: 'continuity', find: "out.push('## Load these first, by name')", replace: "out.push('## Skills')" },
  { name: 'resume: already-landed dropped', test: 'continuity', find: 'if (L.done) out.push(', replace: 'if (false) out.push(' },
  { name: 'supervise: no checkpoint flag', file: 'supervise.mjs', test: 'continuity', find: 'if (last === null && working >= 20) {', replace: 'if (false) {' },
  { name: 'supervise: stale checkpoint flag', file: 'supervise.mjs', test: 'continuity', find: '} else if (last !== null && last >= 20) {', replace: '} else if (false) {' },
  { name: 'supervise: flags short sessions', file: 'supervise.mjs', test: 'continuity', find: 'if (last === null && working >= 20) {', replace: 'if (last === null && working >= 0) {' },
  // ---- M5 handoff
  { name: 'handoff: report may carry its own verdict', test: 'handoff', find: "if (a.verdict !== undefined && a.verdict !== 'submitted') {", replace: 'if (false) {' },
  { name: 'handoff: send-back does not bump round', test: 'handoff', find: 'last.round += 1', replace: 'last.round += 0' },
  { name: 'handoff: resubmit resets round', test: 'handoff', find: 'const round = open ? (prev.round || 0) : 0', replace: 'const round = prev && SENT_BACK.includes(prev.verdict) ? (prev.round || 0) : 0' },
  { name: 'round reset: second report restarts at 0', test: 'handoff', find: 'const round = open ? (prev.round || 0) : 0', replace: 'const round = 0' },
  { name: 'round reset: accept does not close the work', test: 'handoff', find: "const open = !!prev && prev.verdict !== 'accepted'", replace: 'const open = !!prev' },
  { name: 'round reset: unruled report not superseded', test: 'handoff', find: 'if (unruled) {', replace: 'if (false) {' },
  { name: 'round reset: superseded counted as submitted', test: 'handoff', find: "superseded: all.filter(r => r.verdict === 'superseded').length,", replace: 'superseded: 0,' },
  { name: 'handoff: counters ignore changes-requested', test: 'handoff', find: "const SENT_BACK = ['changes-requested', 'rejected']", replace: "const SENT_BACK = ['rejected']" },
  { name: 'handoff: no escalation at round 3', test: 'handoff', find: 'if (sendBack && last.round >= ESCALATE_AT) {', replace: 'if (false) {' },
  { name: 'handoff: escalation not risky', test: 'handoff', find: "risky: true,\n      capability: 'escalation',", replace: "risky: false,\n      capability: 'escalation'," },
  { name: 'handoff: report allowed past open escalation', test: 'handoff', find: 'if (esc) {', replace: 'if (false) {' },
  { name: 'handoff: agent may answer an escalation', test: 'handoff', find: 'if (escalationRefusal(item, ESCALATE_AT)) die(', replace: 'if (false) die(' },   // staff-mcp: the check moved to bin/answer-guard.mjs in r2-mcp
  { name: 'handoff: double send-back allowed', test: 'handoff', find: "if (last.verdict && last.verdict !== 'submitted') {", replace: 'if (false) {' },
  { name: 'handoff: transcribed evidence accepted', test: 'handoff', find: 'if (claim && norm(capText(a.evidence)) === norm(claim)) {', replace: 'if (false) {' },   // staff-mcp r2-qafix-cli2: line now compares capped
  { name: 'handoff: send-back without --reason', test: 'handoff', find: "if (!a.reason || a.reason === true) die('--reason", replace: "if (false) die('--reason" },
  { name: 'handoff: any verdict word stored', test: 'handoff', find: 'if (!VERDICTS.includes(verdict)) die(', replace: 'if (false) die(' },
  { name: 'handoff: no TASK_ASSIGNED', test: 'handoff', find: "handoff(army, { tag: 'TASK_ASSIGNED'", replace: "void ({ tag: 'TASK_ASSIGNED'" },
  { name: 'handoff: self-verdict allowed', test: 'handoff', find: 'if (a.by === a.agent) die(', replace: 'if (false) die(' },
  { name: 'th-proto r1: accept overwrites claimEvidence', test: 'handoff', find: "last.evidence = a.evidence && a.evidence !== true ? capText(a.evidence) : ''", replace: "last.evidence = a.evidence && a.evidence !== true ? capText(a.evidence) : ''; last.claimEvidence = last.evidence" },   // staff-mcp r2-qafix-cli2: line now caps
  { name: 'th-proto r1: state does not recompute stats', test: 'handoff', find: 'if (army && Array.isArray(army.tasks)) army.stats = statsOf(army)', replace: '' },
  { name: 'qa 8b/8d: anyone may rule', test: 'handoff', find: 'if (a.by !== head) {', replace: 'if (false) {' },
  { name: 'qa 8d: qa may accept', test: 'handoff', find: "if (verdict === 'accepted' && judge && judge.role === 'qa') {", replace: 'if (false) {' },
  { name: 'qa 2e: sibling may answer', test: 'handoff', find: 'if (!above.includes(a.by)) {', replace: 'if (false) {' },
  { name: 'qa 5d: reply without --agent', test: 'handoff', find: "const who = a.agent && a.agent !== true ? String(a.agent) : die(", replace: "const who = a.agent && a.agent !== true ? String(a.agent) : 'commander'; void (" },
  { name: 'qa 5d: anyone closes any message', test: 'handoff', find: 'if (!(me.role === \'commander\' && finished)) {', replace: 'if (false) {' },
  { name: 'qa 5d: commander closes for a working agent', test: 'handoff', find: "const finished = !!to && ['done', 'failed'].includes(to.state)", replace: 'const finished = true' },
  { name: 'supervise: counts only "rejected"', file: 'supervise.mjs', test: 'handoff', find: "const SENT_BACK = new Set(['rejected', 'changes-requested'])", replace: "const SENT_BACK = new Set(['rejected'])" },
]

const only = process.argv[2]
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'army-mutants-'))
let survived = 0
let stale = 0
for (const m of MUTANTS.filter(x => !only || x.name.includes(only))) {
  const isSup = m.file === 'supervise.mjs'
  const src = isSup ? path.join(REPO, 'bin', 'supervise.mjs') : BASE
  const body = fs.readFileSync(src, 'utf8')
  const n = body.split(m.find).length - 1
  if (n !== 1) { stale++; console.log(`STALE     ${m.name}  (source line found ${n} times)`); continue }
  const dir = fs.mkdtempSync(path.join(tmp, 'm-'))
  const out = path.join(dir, isSup ? 'supervise.mjs' : 'army.mjs')
  fs.writeFileSync(out, body.replace(m.find, m.replace))
  const env = { ...process.env }
  delete env.NODE_TEST_CONTEXT
  if (isSup) { env.ARMY_SUPERVISE = out; env.ARMY_CLI = BASE } else env.ARMY_CLI = out
  const r = spawnSync(process.execPath, ['--test', path.join(REPO, 'test', `${m.test}.test.js`)], { encoding: 'utf8', env })
  const failed = (r.stdout.match(/^✖ (?!failing tests:).*$/gm) || []).filter((l, i, a) => a.indexOf(l) === i)
  if (r.status === 0) { survived++; console.log(`SURVIVED  ${m.name}`) } else {
    console.log(`killed    ${m.name}`)
    for (const l of failed) console.log(`            ${l.replace(/ \([\d.]+ms\)$/, '')}`)
  }
}
fs.rmSync(tmp, { recursive: true, force: true })
console.log(`\n${MUTANTS.filter(x => !only || x.name.includes(only)).length} mutants: ${survived} survived, ${stale} stale`)
process.exit(survived || stale ? 1 : 0)
