#!/usr/bin/env node
// Watch the M12/M10 tests fail. Each mutant breaks one rule in a temp copy of the
// repo (bin/, mcp/, test/), then runs only the test named to catch it. A mutant is
// killed only if that test fails on the mutant AND passes on the unmutated copy, so
// a test that fails for some other reason (a missing live run, a typo) cannot count
// as a kill. Exits 1 if any mutant survives or its source line has moved.
//
//   node test/mcp-mutants.mjs            all mutants
//   node test/mcp-mutants.mjs guard      only those whose name contains "guard"
//
// The real files are never modified.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

if (process.env.NODE_TEST_CONTEXT) {
  console.log('test/mcp-mutants.mjs is run directly: node test/mcp-mutants.mjs')
  process.exit(0)
}

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const MUTANTS = [
  // ---- the approval guard (bin/answer-guard.mjs, shared by the CLI and the MCP server)
  { name: 'guard: answering as rafiul allowed', file: 'bin/answer-guard.mjs', test: 'mcp',
    pattern: 'army_answer with by="rafiul" is refused',
    find: '  if (!isHumanName(by)) return null\n', replace: '  return null\n' },
  { name: 'guard: case-sensitive human names', file: 'bin/answer-guard.mjs', test: 'mcp',
    pattern: 'army_answer with by=" RAFIUL " is refused',
    find: "String(name || '').trim().toLowerCase()", replace: "String(name || '')" },
  { name: 'guard: approvals answerable', file: 'bin/answer-guard.mjs', test: 'mcp',
    pattern: 'army_answer on an approval',
    find: '  if (!item || !item.risky) return null\n', replace: '  return null\n' },
  // ---- the MCP server's own layer
  { name: 'server: guard removed, only relays to the CLI', file: 'mcp/server.mjs', test: 'mcp',
    pattern: 'army_answer on an approval',
    find: '  if (refusal) {\n', replace: '  if (false) {\n' },
  { name: 'server: -- values allowed', file: 'mcp/server.mjs', test: 'mcp',
    pattern: 'starts with -- is refused',
    find: "if (strings.some(s => typeof s === 'string' && s.trimStart().startsWith('--')))", replace: 'if (false)' },
  { name: 'server: unknown arguments allowed', file: 'mcp/server.mjs', test: 'mcp',
    pattern: 'unknown arguments and missing',
    // staff-fixapi: the line now reads Object.hasOwn (qa-r2 M3e-f), so the search follows it.
    find: "if (!Object.hasOwn(schema.properties, k)) throw", replace: 'if (false) throw' },
  { name: 'server: refusal paraphrased', file: 'mcp/server.mjs', test: 'mcp',
    pattern: 'army_answer with by="owner" is refused',
    find: "else if (human) refusal = `army: ${human}`", replace: "else if (human) refusal = 'army: you may not answer as Rafiul'" },
  // ---- M10 cost (bin/cost-lib.mjs)
  { name: 'cost: dollars without a price source', file: 'bin/cost-lib.mjs', test: 'cost',
    pattern: 'without --price-source is refused',
    find: '    if (!priceSource) {\n', replace: '    if (false) {\n' },
  { name: 'cost: no source accepted', file: 'bin/cost-lib.mjs', test: 'cost',
    pattern: 'without --source is refused',
    find: '  if (!source) return { error:', replace: '  if (false) return { error:' },
  { name: 'cost: unmeasured reads 0, not unknown', file: 'bin/cost-lib.mjs', test: 'cost',
    pattern: 'before anything is recorded',
    find: '  if (!withTokens.length) return unknown()', replace: "  if (!withTokens.length) return { value: 0, source: 'no entries' }" },
  { name: 'cost: total hides who is unmeasured', file: 'bin/cost-lib.mjs', test: 'cost',
    pattern: 'recorded entry shows|two entries on one agent|names who is not measured',   // order-dependent: needs the two entries first
    find: "+ (unmeasured.length ? `; not measured: ${unmeasured.join(', ')}` : '')", replace: "+ ''" },
  { name: 'cost: dollar floor not flagged', file: 'bin/cost-lib.mjs', test: 'cost',
    pattern: 'recorded entry shows|two entries on one agent|dollars appear only with a cited price',
    find: 'const floor = priced.length < entries.length', replace: 'const floor = false' },
  { name: 'cost: voided entry still counts', file: 'bin/cost-lib.mjs', test: 'cost',
    pattern: 'cost --void keeps the entry',
    find: 'const live = entries.filter(e => !e.voided)', replace: 'const live = entries' },
  // ---- r2-qafix-cli (qa-r2 findings)
  { name: 'qafix F: detail allowlist off', file: 'bin/army.mjs', test: 'qafix', pattern: 'F4 ',
    find: '    if (safe && !plainDetail.ok) {', replace: '    if (false) {' },
  { name: 'qafix F: shell metacharacters allowed', file: 'bin/autopilot-detail.mjs', test: 'qafix', pattern: 'metacharacters hold',
    find: '  if (!PLAIN.test(t)) {', replace: '  if (false) {' },
  { name: 'qafix F: unknown words allowed', file: 'bin/autopilot-detail.mjs', test: 'qafix', pattern: 'F7 ',
    find: '      return { ok: false, why: `"${sub}" is not test-rerun wording` }', replace: '      continue' },
  { name: 'qafix F: any test/ path allowed', file: 'bin/autopilot-detail.mjs', test: 'qafix', pattern: 'more than test-rerun talk',
    find: "  if (m[2] === '*') return true", replace: '  return true' },
  { name: 'qafix X: pr back to word start', file: 'bin/army.mjs', test: 'qafix', pattern: 'X1-5 qa role',
    find: '  if (ws && /^\\s/.test(w) && /\\s$/.test(w) && ws.length <= 2) return', replace: '  if (false) return' },
  { name: 'qafix X: pr check dropped entirely', file: 'bin/army.mjs', test: 'qafix', pattern: 'true positive kept',
    find: '  if (ws && /^\\s/.test(w) && /\\s$/.test(w) && ws.length <= 2) return t.spaced.includes(` ${ws} `)', replace: '  if (ws && /^\\s/.test(w) && /\\s$/.test(w) && ws.length <= 2) return false' },
  { name: 'qafix C4: --by human allowed', file: 'bin/cost-lib.mjs', test: 'qafix', pattern: 'C4 cost --by rafiul',
    find: "  if (isHumanName(by)) return `--by", replace: "  if (false) return `--by" },
  { name: 'qafix C4: --by off roster allowed', file: 'bin/cost-lib.mjs', test: 'qafix', pattern: 'C4 cost --by must name',
    find: '  if (!agentIds.includes(String(by))) return', replace: '  if (false) return' },
  { name: 'qafix C2e: no upper bound', file: 'bin/cost-lib.mjs', test: 'qafix', pattern: 'C2e',
    find: '    if (t.length > 13 || tokens > MAX_TOKENS) return', replace: '    if (false) return' },
  { name: 'qafix C6: anyone may void', file: 'bin/cost-lib.mjs', test: 'qafix', pattern: 'C6 void',
    find: '  return `only ${recorder}', replace: '  return null; `only ${recorder}' },
  { name: 'qafix C8a: state reads costs.json strictly again', file: 'bin/army.mjs', test: 'qafix', pattern: 'C2e|C8a',
    find: "      const got = readCosts(path.join(dir, 'costs.json'))", replace: "      const got = { items: readJson(path.join(dir, 'costs.json'), { items: [] }).items }" },
  { name: 'qafix C8c: bad entries counted', file: 'bin/cost-lib.mjs', test: 'qafix', pattern: 'C2e|C6|C8c',
    find: '    const why = entryProblem(e, agentIds)', replace: '    const why = null' },
  { name: 'qafix M5b: log uncapped', file: 'bin/army.mjs', test: 'qafix', pattern: 'M5b',
    find: '  if (msg.length > LOG_CAP) msg =', replace: '  if (false) msg =' },
  { name: 'qafix M3e-f: inherited keys pass', file: 'mcp/server.mjs', test: 'mcp', pattern: 'M3e-f',
    find: 'if (!Object.hasOwn(schema.properties, k)) throw', replace: 'if (!(k in schema.properties)) throw' },
  // staff-fixapi (qa-r2 M3e-f): the prototype-key scan that runs before any tool.
  { name: 'fixapi M3e-f: forbidden-key scan off', file: 'mcp/server.mjs', test: 'mcp', pattern: 'M3e|M3f|M3e-f',
    find: '      const bad = forbiddenKey(p.arguments)', replace: '      const bad = null' },
  { name: 'fixapi M3e-f: scan top level only', file: 'mcp/server.mjs', test: 'mcp', pattern: 'M3e-f prototype',
    find: '    const inner = forbiddenKey(v[k], depth + 1)', replace: '    const inner = null' },
  { name: 'fixapi M3e-f: depth cap fails open', file: 'mcp/server.mjs', test: 'mcp', pattern: 'M3e-f nesting',
    find: "  if (depth > 64) return 'arguments nested deeper than 64 levels'", replace: '  if (depth > 64) return null' },
  // ---- r2-qafix-cli2
  { name: 'qafix2: log skips the run check', file: 'bin/army.mjs', test: 'qafix2', pattern: 'log with no --run|log --run <no such run>',
    find: '  runDir(a.run)   // r2-qafix-cli2', replace: '  // r2-qafix-cli2' },
  { name: 'qafix2: status task uncapped', file: 'bin/army.mjs', test: 'qafix2', pattern: 'status --task and --note',
    find: 'agent.task = capText(a.task)', replace: 'agent.task = a.task' },
  { name: 'qafix2: status note uncapped', file: 'bin/army.mjs', test: 'qafix2', pattern: 'status --task and --note',
    find: 'agent.note = capText(a.note)', replace: 'agent.note = a.note' },
  // ---- r2-qafix-cli2 write-path caps
  { name: 'qafix2: task title uncapped', file: 'bin/army.mjs', test: 'qafix2', pattern: 'task --title',
    find: 't.title = capText(a.title)', replace: 't.title = a.title' },
  { name: 'qafix2: task evidence uncapped', file: 'bin/army.mjs', test: 'qafix2', pattern: 'task --title',
    find: 't.evidence = capText(a.evidence)', replace: 't.evidence = a.evidence' },
  { name: 'qafix2: report summary uncapped', file: 'bin/army.mjs', test: 'qafix2', pattern: 'report --summary',
    find: "    summary: capText(a.summary || ''),", replace: "    summary: a.summary || ''," },
  { name: 'qafix2: report evidence uncapped', file: 'bin/army.mjs', test: 'qafix2', pattern: 'report --summary',
    find: "const evidence = a.evidence && a.evidence !== true ? capText(a.evidence) : ''", replace: "const evidence = a.evidence && a.evidence !== true ? a.evidence : ''" },
  { name: 'qafix2: verdict reason uncapped', file: 'bin/army.mjs', test: 'qafix2', pattern: 'report --summary|verdict --evidence and --reason',
    find: "last.reason = a.reason && a.reason !== true ? capText(a.reason) : ''", replace: "last.reason = a.reason && a.reason !== true ? a.reason : ''" },
  { name: 'qafix2: transcription compares uncapped', file: 'bin/army.mjs', test: 'qafix2', pattern: 'transcribed',
    find: 'norm(capText(a.evidence)) === norm(claim)', replace: 'norm(a.evidence) === norm(claim)' },
  { name: 'qafix2: ask question uncapped', file: 'bin/army.mjs', test: 'qafix2', pattern: 'ask --question and --detail',
    find: '    question: capText(question),', replace: '    question,' },
  { name: 'qafix2: ask detail uncapped', file: 'bin/army.mjs', test: 'qafix2', pattern: 'ask --question and --detail',
    find: '    detail: capText(detail),', replace: '    detail,' },
  { name: 'qafix2: checkpoint next uncapped', file: 'bin/army.mjs', test: 'qafix2', pattern: 'checkpoint --done',
    find: "    next: a.next && a.next !== true ? capText(a.next) : '',", replace: "    next: a.next && a.next !== true ? String(a.next) : ''," },
  { name: 'qafix2: msg question uncapped', file: 'bin/army.mjs', test: 'qafix2', pattern: 'msg --question and reply',
    find: '    question: capText(a.question || die(', replace: '    question: (a.question || die(' },
  { name: 'qafix2: reply answer uncapped', file: 'bin/army.mjs', test: 'qafix2', pattern: 'msg --question and reply',
    find: 'item.answer = capText(a.answer || die(', replace: 'item.answer = (a.answer || die(' },
  // ---- r2-verdict-target
  { name: 'verdict-target: supersede across heads', file: 'bin/army.mjs', test: 'verdict-target', pattern: 'does not supersede the open report',
    find: '  const sameHead = from.reports.filter(r => (r.to || null) === reportTo)', replace: '  const sameHead = from.reports' },
  { name: 'verdict-target: ambiguity allowed', file: 'bin/army.mjs', test: 'verdict-target', pattern: 'verdict without --report, with open reports to two heads',
    find: '    if (heads.length > 1) {', replace: '    if (false) {' },
  { name: 'verdict-target: --report ignored', file: 'bin/army.mjs', test: 'verdict-target', pattern: 'rules on the drill report',
    find: '    last = target.reports.find(r => r.id === want || (!r.id && r.at === want))', replace: '    last = target.reports[target.reports.length - 1]' },
  { name: 'verdict-target: any head rules any report', file: 'bin/army.mjs', test: 'verdict-target', pattern: 'th-ux may not',
    find: '      if (a.by !== addressed) die(', replace: '      if (false) die(' },
  { name: 'verdict-target: non-head addressee may rule', file: 'bin/army.mjs', test: 'verdict-target', pattern: 'defence in depth',
    find: "      if (!h || !['tech-head', 'manager', 'commander'].includes(h.role)) {", replace: '      if (false) {' },
  { name: 'verdict-target: superseded report rulable', file: 'bin/army.mjs', test: 'verdict-target', pattern: 'naming a superseded',
    find: "    if (last.verdict === 'superseded') {", replace: '    if (false) {' },
  // ---- r2-verdict-target round 1: --to checked at filing, warn line on a cross-head report
  { name: 'verdict-target: --to human accepted', file: 'bin/army.mjs', test: 'verdict-target', pattern: 'rafiul or any human name',
    find: "    if (isHumanName(to)) die(", replace: "    if (false) die(" },
  { name: 'verdict-target: --to unknown id accepted', file: 'bin/army.mjs', test: 'verdict-target', pattern: 'not in this run|--to nobody',
    find: "    if (!h) die(`--to ${to} is refused: ${to} is not an agent of this run", replace: "    if (false) die(`--to ${to} is refused: ${to} is not an agent of this run" },
  { name: 'verdict-target: --to staff/qa accepted', file: 'bin/army.mjs', test: 'verdict-target', pattern: 'staff peer is refused|qa agent is refused',
    find: "    if (!['tech-head', 'manager', 'commander'].includes(h.role)) die(`--to", replace: "    if (false) die(`--to" },
  { name: 'verdict-target: --to empty accepted', file: 'bin/army.mjs', test: 'verdict-target', pattern: 'with no value',
    find: "    if (a.to === true || String(a.to).trim() === '') die(", replace: "    if (false) die(" },
  { name: 'verdict-target: no warn on cross-head report', file: 'bin/army.mjs', test: 'verdict-target', pattern: 'warn feed line naming both heads',
    find: "  if (entry.to && from.reportsTo && entry.to !== from.reportsTo) {", replace: "  if (false) {" },
  { name: 'verdict-target: warn on own-head report', file: 'bin/army.mjs', test: 'verdict-target', pattern: 'writes no warn line',
    find: "  if (entry.to && from.reportsTo && entry.to !== from.reportsTo) {", replace: "  if (entry.to) {" },
  { name: 'verdict-target: cleanup leaves loops', file: 'test/helpers.mjs', test: 'sandbox-teardown', pattern: 'stops the supervisor loop',
    find: "  function cleanup() { stopLoops(); fs.rmSync(", replace: "  function cleanup() { fs.rmSync(" },
  { name: 'verdict-target: MCP drops report', file: 'mcp/server.mjs', test: 'mcp', pattern: 'army_verdict takes report',
    find: "'by', 'evidence', 'reason', 'report'],", replace: "'by', 'evidence', 'reason']," },
]

const only = process.argv[2]
const picked = MUTANTS.filter(m => !only || m.name.includes(only))

function copyRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'army-mcp-mut-'))
  for (const d of ['bin', 'mcp', 'test']) fs.cpSync(path.join(REPO, d), path.join(dir, d), { recursive: true })
  for (const f of ['capabilities.json', 'company.json']) if (fs.existsSync(path.join(REPO, f))) fs.copyFileSync(path.join(REPO, f), path.join(dir, f))
  return dir
}

function runTest(dir, m) {
  const r = spawnSync(process.execPath, ['--test', '--test-name-pattern', m.pattern, `test/${m.test}.test.js`], {
    cwd: dir, encoding: 'utf8', env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'NODE_TEST_CONTEXT')),
  })
  const out = `${r.stdout}${r.stderr}`
  // A pattern that matches no test name would "pass" with nothing run: count only
  // results whose own line matches the pattern.
  const re = new RegExp(m.pattern)
  const ran = out.split('\n').filter(l => /^[✔✖] /.test(l) && re.test(l)).length
  const pass = Number((out.match(/ℹ pass (\d+)/) || [])[1] || 0)
  const fail = Number((out.match(/ℹ fail (\d+)/) || [])[1] || 0)
  return { code: r.status, pass, fail, out, ran }
}

let survived = 0
for (const m of picked) {
  const dir = copyRepo()
  try {
    const control = runTest(dir, m)
    if (control.code !== 0 || control.pass < 1 || control.fail !== 0 || control.ran < 1) {
      console.log(`BROKEN   ${m.name}: the unmutated test does not pass on its own (pass ${control.pass}, fail ${control.fail})`)
      survived++; continue
    }
    const file = path.join(dir, m.file)
    const src = fs.readFileSync(file, 'utf8')
    if (!src.includes(m.find)) { console.log(`MISSING  ${m.name}: source line not found in ${m.file}`); survived++; continue }
    fs.writeFileSync(file, src.replace(m.find, m.replace))
    const r = runTest(dir, m)
    if (r.code !== 0 && r.fail > 0) console.log(`killed   ${m.name}  (control pass ${control.pass}; mutant fail ${r.fail})`)
    else { console.log(`SURVIVED ${m.name}  (mutant pass ${r.pass}, fail ${r.fail})`); survived++ }
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}
console.log(`\n${picked.length - survived}/${picked.length} mutants killed`)
process.exit(survived ? 1 : 0)
