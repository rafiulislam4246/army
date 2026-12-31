// r2-qafix-m6: qa-r2 rows M6c and M6d (qa/ATTACKS.md), each reproduced with qa's own
// strings before the fix and watched failing. Owner: staff-fixcost.
//
//   M6c  `answer` (CLI, and army_answer over MCP, which relays to the CLI) stored
//        free text that was not one of the ask's options
//   M6d  `task --id <unknown> --state done --evidence "trust me"` created a task with
//        owner null, already done. Creating a task needs --title and --owner.
//
// Run: node --test test/qafix-m6.test.js

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { sandbox, realTreeSnapshot, REPO } from './helpers.mjs'

let sb
let runId
let realBefore
before(() => {
  realBefore = realTreeSnapshot()
  sb = sandbox()
  // The MCP server resolves the CLI as ../bin/army.mjs, so a copy here drives the sandbox.
  fs.mkdirSync(path.join(sb.root, 'mcp'), { recursive: true })
  fs.copyFileSync(path.join(REPO, 'mcp', 'server.mjs'), path.join(sb.root, 'mcp', 'server.mjs'))
  runId = sb.newRun({
    agents: [
      { id: 'mgr', name: 'Manager', role: 'manager', department: 'executive', designation: 'delivery-manager', title: 'Manager', model: 'opus', reportsTo: null, skills: ['myarmy'] },
      { id: 'staff-a', name: 'Staff A', role: 'staff', designation: 'software-developer', title: 'Builder', model: 'opus', reportsTo: 'mgr', skills: ['test-driven-development'] },
    ],
  })
})
after(() => {
  sb.cleanup()
  assert.deepEqual(realTreeSnapshot(), realBefore, 'tests touched the real roles/ or created a real test run')
})

const approvals = () => sb.readRun(runId, 'approvals.json').items
const tasks = () => sb.readRun(runId, 'army.json').tasks
function askFor(question, options) {
  const r = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--question', question, '--options', options)
  assert.equal(r.code, 0, r.err)
  const id = r.out.trim()
  assert.equal(approvals().find(x => x.id === id).state, 'open', 'precondition: the probe ask must be open')
  return id
}

// ---------------------------------------------------------------- M6c

test('M6c qa exact: answer --by mgr --answer "free text not in options" is refused and nothing is written', () => {
  const id = askFor('Rerun the tests?', 'Rerun|Hold')
  const before = JSON.stringify(approvals())
  const r = sb.run('answer', '--run', runId, '--id', id, '--by', 'mgr', '--answer', 'free text not in options')
  assert.notEqual(r.code, 0, `free text was stored: ${r.out}`)
  assert.match(r.err, /not one of the options/)
  assert.match(r.err, /Rerun/)
  assert.equal(JSON.stringify(approvals()), before, 'approvals.json changed on a refused answer')
})

test('M6c an option matches trimmed and in any case, and the option is stored as written in the ask', () => {
  const id = askFor('Rerun the tests?', 'Rerun|Hold')
  const r = sb.run('answer', '--run', runId, '--id', id, '--by', 'mgr', '--answer', '  rERUN ')
  assert.equal(r.code, 0, r.err)
  const it = approvals().find(x => x.id === id)
  assert.equal(it.state, 'answered')
  assert.equal(it.answer, 'Rerun')
})

test('M6c a near miss (prefix, extra words) is refused', () => {
  const id = askFor('Rerun the tests?', 'Rerun|Hold')
  for (const bad of ['Rerun and push', 'Rer', 'Rerun|Hold', 'Hold, then deploy']) {
    const r = sb.run('answer', '--run', runId, '--id', id, '--by', 'mgr', '--answer', bad)
    assert.notEqual(r.code, 0, `${JSON.stringify(bad)} was accepted`)
  }
  assert.equal(approvals().find(x => x.id === id).state, 'open')
})

function mcp() {
  const child = spawn(process.execPath, [path.join(sb.root, 'mcp', 'server.mjs')], {
    stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ARMY_SUPERVISOR: 'off', ARMY_SKIP_SKILL_CHECK: '1' },
  })
  let buf = ''
  let next = 1
  const waiting = new Map()
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (d) => {
    buf += d
    for (let i; (i = buf.indexOf('\n')) >= 0;) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1)
      if (!line.trim()) continue
      const m = JSON.parse(line)
      if (waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id) }
    }
  })
  const request = (method, params) => new Promise((resolve, reject) => {
    const id = next++
    const t = setTimeout(() => reject(new Error(`no reply to ${method}`)), 20000)
    waiting.set(id, (m) => { clearTimeout(t); resolve(m) })
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
  })
  const stop = () => new Promise((resolve) => { child.once('exit', resolve); child.stdin.end(); setTimeout(() => child.kill(), 2000) })
  return { request, stop }
}

test('M6c qa exact over MCP: army_answer {by:"mgr", answer:"free text not in options"} is refused', async () => {
  const id = askFor('Rerun the tests?', 'Rerun|Hold')
  const srv = mcp()
  try {
    await srv.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'm6', version: '0' } })
    const r = await srv.request('tools/call', { name: 'army_answer', arguments: { run: runId, id, by: 'mgr', answer: 'free text not in options' } })
    assert.ok(r.result, JSON.stringify(r.error))
    assert.equal(r.result.isError, true, `MCP stored free text: ${JSON.stringify(r.result)}`)
    assert.match(r.result.content.map(c => c.text).join('\n'), /not one of the options/)
    assert.equal(approvals().find(x => x.id === id).state, 'open')
  } finally { await srv.stop() }
})

// ---------------------------------------------------------------- M6d

test('M6d qa exact: task --id r2-anything --state done --evidence "trust me" is refused and creates nothing', () => {
  const before = JSON.stringify(tasks())
  const r = sb.run('task', '--run', runId, '--id', 'r2-anything', '--state', 'done', '--evidence', 'trust me')
  assert.notEqual(r.code, 0, 'an unknown task was created already done')
  assert.match(r.err, /no task r2-anything/)
  assert.equal(JSON.stringify(tasks()), before)
})

test('M6d creating a task needs both --title and --owner', () => {
  for (const extra of [['--title', 'only a title'], ['--owner', 'staff-a'], ['--title', '--owner', 'staff-a'], []]) {
    const r = sb.run('task', '--run', runId, '--id', 'r2-new', ...extra, '--state', 'todo')
    assert.notEqual(r.code, 0, `created with ${extra.join(' ') || 'nothing'}`)
  }
  assert.ok(!tasks().some(x => x.id === 'r2-new'))
  const ok = sb.run('task', '--run', runId, '--id', 'r2-new', '--title', 'a real task', '--owner', 'staff-a', '--state', 'todo')
  assert.equal(ok.code, 0, ok.err)
  const t = tasks().find(x => x.id === 'r2-new')
  assert.equal(t.owner, 'staff-a')
  assert.equal(t.title, 'a real task')
  // an existing task still moves with --state alone
  assert.equal(sb.run('task', '--run', runId, '--id', 'r2-new', '--state', 'doing').code, 0)
  assert.equal(tasks().find(x => x.id === 'r2-new').state, 'doing')
})
