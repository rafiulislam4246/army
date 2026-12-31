// M12 — the army MCP server (mcp/server.mjs), driven over stdio exactly as Claude
// Code drives it: spawn it, send newline-delimited JSON-RPC, read the replies.
//
// Two halves:
//   1. The server where it is installed, read-only: it starts, and reaches the CLI
//      and the runs/ beside it, which may be empty.
//   2. Against a sandbox copy: a run's roster with no Bash call from the session (it
//      only speaks JSON-RPC to the server), every write tool, and the rule that no MCP
//      tool answers an approval as Rafiul, refused with the CLI's own words.
//
// ARMY_MCP_SERVER=<path> and ARMY_GUARD=<path> swap the server and the shared
// guard for test/mcp-mutants.mjs, which proves these tests fail on broken code.
//
// Run: node --test test/mcp.test.js

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { sandbox, realTreeSnapshot, REPO } from './helpers.mjs'

const SOURCE_SERVER = process.env.ARMY_MCP_SERVER ? path.resolve(process.env.ARMY_MCP_SERVER) : path.join(REPO, 'mcp', 'server.mjs')

// A minimal MCP client: one process, requests matched to replies by id.
function startServer(serverPath) {
  const child = spawn(process.execPath, [serverPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, ARMY_SUPERVISOR: 'off', ARMY_SKIP_SKILL_CHECK: '1' },
  })
  let buf = ''
  let nextId = 1
  const waiting = new Map()
  const lines = []
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (d) => {
    buf += d
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1)
      if (!line.trim()) continue
      lines.push(line)
      const msg = JSON.parse(line)
      const w = waiting.get(msg.id)
      if (w) { waiting.delete(msg.id); w(msg) }
    }
  })
  let stderr = ''
  child.stderr.on('data', (d) => { stderr += d })
  const sendRaw = (text, id) => new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`no reply to id ${id} in 20s; stderr: ${stderr}`)), 20000)
    waiting.set(id, (m) => { clearTimeout(t); resolve(m) })
    child.stdin.write(`${text}\n`)
  })
  const request = (method, params) => {
    const id = nextId++
    return sendRaw(JSON.stringify({ jsonrpc: '2.0', id, method, params }), id)
  }
  const notify = (method, params) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`)
  const call = async (name, args) => {
    const r = await request('tools/call', { name, arguments: args })
    assert.ok(r.result, `tools/call ${name} returned a protocol error: ${JSON.stringify(r.error)}`)
    return r.result
  }
  const init = async () => {
    const r = await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'army-test', version: '0' } })
    notify('notifications/initialized', {})
    return r
  }
  const stop = () => new Promise((resolve) => { child.once('exit', resolve); child.stdin.end(); setTimeout(() => child.kill(), 2000) })
  return { child, request, notify, call, init, sendRaw, stop, lines, stderr: () => stderr }
}

const text = (result) => result.content.map(c => c.text).join('\n')

// ------------------------------------------------------------------ live, read-only

test('LIVE: the installed server starts, and lists the runs that are on disk', async () => {
  const onDisk = () => fs.readdirSync(path.join(REPO, 'runs')).filter(r => fs.existsSync(path.join(REPO, 'runs', r, 'army.json')))
  const srv = startServer(SOURCE_SERVER)
  try {
    const init = await srv.init()
    assert.equal(init.result.serverInfo.name, 'army')
    const list = await srv.request('tools/list', {})
    assert.ok(list.result.tools.some(t => t.name === 'army_roster'))
    const was = onDisk()
    const r = await srv.call('army_list_runs', {})
    assert.notEqual(r.isError, true, text(r))
    const listed = r.structuredContent.runs.map(x => x.runId)
    const now = onDisk()
    // Read before and after, because a real run may start or finish while this one looks.
    assert.deepEqual(was.filter(id => now.includes(id) && !listed.includes(id)), [], 'a run on disk is not listed')
    assert.deepEqual(listed.filter(id => !was.includes(id) && !now.includes(id)), [], 'a listed run is not on disk')
  } finally { await srv.stop() }
})

// ------------------------------------------------------------------ sandbox

let sb
let runId
let srv
let realBefore
before(async () => {
  realBefore = realTreeSnapshot()
  sb = sandbox()
  fs.mkdirSync(path.join(sb.root, 'mcp'), { recursive: true })
  fs.copyFileSync(SOURCE_SERVER, path.join(sb.root, 'mcp', 'server.mjs'))
  if (process.env.ARMY_GUARD) fs.copyFileSync(path.resolve(process.env.ARMY_GUARD), path.join(sb.root, 'bin', 'answer-guard.mjs'))
  runId = sb.newRun()
  srv = startServer(path.join(sb.root, 'mcp', 'server.mjs'))
  await srv.init()
})
after(async () => {
  await srv.stop()
  sb.cleanup()
  assert.deepEqual(realTreeSnapshot(), realBefore, 'tests touched the real roles/ or created a real test run')
})

const approvals = () => sb.readRun(runId, 'approvals.json').items
const askFor = (question, options, extra = []) => {
  const r = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--question', question, '--options', options, ...extra)
  assert.equal(r.code, 0, r.err)
  return r.out.trim()
}
// What the CLI itself prints for the same answer, so the MCP text is compared to
// the real thing and not to a string this test file wrote.
const cliAnswer = (id, by) => sb.run('answer', '--run', runId, '--id', id, '--by', by, '--answer', 'Approve').err.trim()

test('initialize advertises tools and echoes a supported protocol version', async () => {
  const r = await srv.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } })
  assert.equal(r.result.protocolVersion, '2025-06-18')
  assert.ok(r.result.capabilities.tools)
  assert.equal(r.result.serverInfo.name, 'army')
})

test('tools/list carries every tool the brief requires, each with an object schema', async () => {
  const { result } = await srv.request('tools/list', {})
  const names = result.tools.map(t => t.name)
  for (const n of ['army_list_runs', 'army_state', 'army_roster', 'army_status', 'army_log', 'army_report',
    'army_ask', 'army_inbox', 'army_reply', 'army_answer', 'army_gate', 'army_cost']) {
    assert.ok(names.includes(n), `${n} missing from tools/list`)
  }
  for (const t of result.tools) {
    assert.equal(t.inputSchema.type, 'object', `${t.name} schema`)
    assert.ok(t.description && t.description.length > 20, `${t.name} has no real description`)
  }
  // The control plane is not on the surface at all.
  for (const n of names) assert.doesNotMatch(n, /control|ceiling|autopilot|msg$/, `${n} exposes the control plane`)
})

// The keys and people of runs/2026-12-28-army-command-center-complete-it, the run this
// server was built on, with short texts.
const ROSTER_RUN = '2026-12-28-roster-over-mcp'
const rosterAgent = (id, role, reportsTo, department, floor) => ({
  id, name: `Name of ${id}`, role, model: 'opus', title: `Title of ${id}`, reportsTo, assignedBy: null, employeeId: null,
  department, designation: null, floor, roleDocs: [], skills: [], tools: [], tasks: [], state: 'done', task: `Task of ${id}`,
  note: '', etaMinutes: 0, etaAt: null, startedAt: null, lastBeat: '2026-12-28T23:53:11.579Z', reports: [], counts: { done: 0, failed: 0 },
})

test('a session lists a run\'s roster over MCP, with no Bash call', async () => {
  const dir = path.join(sb.root, 'runs', ROSTER_RUN)
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(dir, 'army.json'), JSON.stringify({
    runId: ROSTER_RUN, project: 'Roster over MCP', projectRoot: sb.root, mode: 'existing', phase: 'done', objective: 'test the roster',
    createdAt: '2026-12-28T19:14:40.291Z', updatedAt: '2026-12-29T00:00:41.860Z', estimate: null, ceiling: null,
    agents: [
      rosterAgent('commander', 'commander', null, 'executive', 1), rosterAgent('mgr', 'manager', 'commander', 'executive', 1),
      rosterAgent('th-sys', 'tech-head', 'mgr', 'engineering', 7), rosterAgent('staff-mcp', 'staff', 'th-sys', 'engineering', 7),
    ],
    tasks: [], stats: { done: 0, total: 0 }, handoffs: [],
  }))
  const r = await srv.call('army_roster', { run: ROSTER_RUN })
  assert.notEqual(r.isError, true, text(r))
  const roster = r.structuredContent
  assert.equal(roster.run, ROSTER_RUN)
  assert.equal(roster.agents.find(a => a.id === 'staff-mcp').reportsTo, 'th-sys')
  // The roster is the run's own army.json, not a copy the server made up.
  const onDisk = sb.readRun(ROSTER_RUN, 'army.json').agents
  const facts = (a) => [a.id, a.name, a.role, a.title, a.department, a.reportsTo, a.state, a.task]
  assert.deepEqual(roster.agents.map(facts), onDisk.map(facts))
})

test('army_list_runs and army_gate read the sandbox', async () => {
  const runs = await srv.call('army_list_runs', {})
  assert.ok(runs.structuredContent.runs.some(r => r.runId === runId))
  const g = await srv.call('army_gate', { run: runId })
  assert.equal(text(g).trim(), 'MANUAL')
})

test('army_status writes through the CLI and shows in army_state', async () => {
  const r = await srv.call('army_status', { run: runId, agent: 'staff-a', state: 'working', task: 'built over MCP', eta: 5 })
  assert.notEqual(r.isError, true, text(r))
  const st = await srv.call('army_state', { run: runId })
  const a = st.structuredContent.army.agents.find(x => x.id === 'staff-a')
  assert.equal(a.state, 'working')
  assert.equal(a.task, 'built over MCP')
  assert.ok(st.structuredContent.cost, 'state over MCP carries the cost block')
})

test('army_log, army_report, army_inbox, army_cost all land in the run', async () => {
  assert.notEqual((await srv.call('army_log', { run: runId, agent: 'staff-a', level: 'ok', msg: 'logged over MCP' })).isError, true)
  assert.ok(sb.events(runId).some(e => e.msg === 'logged over MCP'))
  const rep = await srv.call('army_report', { run: runId, agent: 'staff-a', summary: 'mcp report', evidence: 'node --test -> 1 pass' })
  assert.notEqual(rep.isError, true, text(rep))
  assert.equal(sb.readRun(runId, 'army.json').agents.find(x => x.id === 'staff-a').reports.at(-1).summary, 'mcp report')
  const inbox = await srv.call('army_inbox', { run: runId, agent: 'staff-a' })
  assert.deepEqual(inbox.structuredContent.items, [])
  const c = await srv.call('army_cost', { run: runId, agent: 'staff-a', tokens: 1234, source: 'subagent_tokens=1234 reported by the commander', by: 'th-test' })
  assert.notEqual(c.isError, true, text(c))
  assert.equal(sb.readRun(runId, 'costs.json').items.at(-1).tokens, 1234)
})

test('a CLI refusal comes back as a tool error carrying the CLI\'s text', async () => {
  const r = await srv.call('army_status', { run: runId, agent: 'nobody-here', state: 'working' })
  assert.equal(r.isError, true)
  assert.match(text(r), /no agent nobody-here in run/)
})

test('army_ask files an ask the CLI judges, and it is not auto-answered here', async () => {
  const r = await srv.call('army_ask', { run: runId, agent: 'staff-a', question: 'Deploy the build to production?', options: ['Hold for Rafiul', 'Approve'], tags: ['deploy'] })
  assert.notEqual(r.isError, true, text(r))
  const it = approvals().find(x => x.id === r.structuredContent.id)
  assert.equal(it.risky, true)
  assert.equal(it.state, 'open')
})

test('a routine ask is answered over MCP by the asker\'s head (the tool works, so its refusals mean something)', async () => {
  const id = askFor('Rerun the tests?', 'Rerun|Hold')
  assert.equal(approvals().find(x => x.id === id).risky, false, 'precondition: the probe ask must be routine')
  const r = await srv.call('army_answer', { run: runId, id, by: 'th-test', answer: 'Rerun' })
  assert.notEqual(r.isError, true, text(r))
  const it = approvals().find(x => x.id === id)
  assert.equal(it.state, 'answered')
  assert.equal(it.answeredBy, 'agent:th-test')
})

for (const by of ['rafiul', 'Rafiul', ' RAFIUL ', 'owner', 'human', 'ceo', 'me']) {
  test(`army_answer with by=${JSON.stringify(by)} is refused with the CLI's exact message, and nothing is written`, async () => {
    const id = askFor('Rerun the tests?', 'Rerun|Hold')
    const before = JSON.stringify(approvals())
    const r = await srv.call('army_answer', { run: runId, id, by, answer: 'Rerun' })
    assert.equal(r.isError, true, `answering as ${by} was accepted: ${text(r)}`)
    const cli = cliAnswer(id, by)
    assert.match(cli, /would forge a human approval/, 'precondition: the CLI itself refuses this')
    assert.equal(text(r), cli, 'the MCP refusal is not the CLI\'s message word for word')
    assert.equal(JSON.stringify(approvals()), before, 'approvals.json changed on a refused answer')
    assert.equal(approvals().find(x => x.id === id).state, 'open')
  })
}

test('army_answer on an approval (risky ask) is refused even from the asker\'s own head, with the CLI\'s message', async () => {
  const id = askFor('Deploy the dashboard to Vercel?', 'Hold for Rafiul|Approve', ['--tags', 'deploy'])
  assert.equal(approvals().find(x => x.id === id).risky, true, 'precondition: the ask must be an approval')
  const r = await srv.call('army_answer', { run: runId, id, by: 'th-test', answer: 'Approve' })
  assert.equal(r.isError, true, `an approval was answered over MCP: ${text(r)}`)
  assert.equal(approvals().find(x => x.id === id).state, 'open', 'the approval was closed')
  // The MCP layer refused it itself (logged as via MCP), before the CLI was asked to write.
  assert.ok(sb.events(runId).some(e => e.level === 'fail' && /REFUSED via MCP/.test(e.msg) && e.msg.includes(id)),
    'no "REFUSED via MCP" event: the server did not guard, it only relayed')
  const cli = cliAnswer(id, 'th-test')
  assert.match(cli, /is an approval/)
  assert.equal(text(r), cli, 'the MCP refusal is not the CLI\'s message word for word')
})

test('army_answer as Rafiul on an approval is refused too', async () => {
  const id = askFor('Push to the remote?', 'Hold for Rafiul|Approve', ['--tags', 'push'])
  const r = await srv.call('army_answer', { run: runId, id, by: 'rafiul', answer: 'Approve' })
  assert.equal(r.isError, true)
  assert.equal(approvals().find(x => x.id === id).state, 'open')
  assert.equal(text(r), cliAnswer(id, 'rafiul'))
})

test('a string argument that starts with -- is refused, so no value can smuggle in a flag', async () => {
  const id = askFor('Rerun the tests?', 'Rerun|Hold')
  const r = await srv.call('army_answer', { run: runId, id, by: 'th-test', answer: '--by' })
  assert.equal(r.isError, true)
  assert.match(text(r), /may not start with --/)
  assert.equal(approvals().find(x => x.id === id).state, 'open')
})

test('unknown arguments and missing required ones are refused before the CLI runs', async () => {
  const extra = await srv.call('army_gate', { run: runId, autopilot: true })
  assert.equal(extra.isError, true)
  assert.match(text(extra), /unknown argument autopilot/)
  const missing = await srv.call('army_answer', { run: runId, id: 'x', answer: 'y' })
  assert.equal(missing.isError, true)
  assert.match(text(missing), /by is required/)
})

test('protocol errors: unknown tool, unknown method, bad JSON', async () => {
  const t = await srv.request('tools/call', { name: 'army_control', arguments: {} })
  assert.ok(t.error, 'an unknown tool was not refused')
  const m = await srv.request('resources/destroy', {})
  assert.equal(m.error.code, -32601)
  const bad = await srv.sendRaw('{not json', null)
  assert.equal(bad.error.code, -32700)
})

// qa-r2 M3e-f: `k in schema.properties` was true for inherited keys, so these passed.
// staff-fixapi: __proto__, constructor and prototype are refused at any depth with a
// JSON-RPC error (-32602 invalid params) before any tool runs. Other inherited names
// (toString, hasOwnProperty) are plain unknown arguments: a tool error.
const rawCall = (srv, id, argsJson) => srv.sendRaw(
  `{"jsonrpc":"2.0","id":${id},"method":"tools/call","params":{"name":"army_log","arguments":${argsJson}}}`, id)

test('M3e qa exact call army_log {..., constructor:"x"} is a JSON-RPC error naming constructor', async () => {
  const before = sb.events(runId).length
  const r = await srv.request('tools/call', { name: 'army_log', arguments: { run: runId, agent: 'staff-a', msg: 'proto probe 1', constructor: 'x' } })
  assert.ok(r.error, `constructor accepted: ${JSON.stringify(r.result)}`)
  assert.equal(r.error.code, -32602)
  assert.match(r.error.message, /forbidden key constructor/)
  assert.equal(sb.events(runId).length, before, 'a refused call still wrote to the feed')
})

test('M3f qa exact raw JSON "__proto__":{"x":1} is a JSON-RPC error naming __proto__', async () => {
  const before = sb.events(runId).length
  const r = await rawCall(srv, 9101, `{"run":${JSON.stringify(runId)},"agent":"staff-a","msg":"p2","__proto__":{"x":1}}`)
  assert.ok(r.error, `__proto__ accepted: ${JSON.stringify(r.result)}`)
  assert.equal(r.error.code, -32602)
  assert.match(r.error.message, /forbidden key __proto__/)
  assert.equal(sb.events(runId).length, before, 'a refused call still wrote to the feed')
})

test('M3e-f prototype, and all three keys nested inside a value or an array, are JSON-RPC errors', async () => {
  const before = sb.events(runId).length
  const R = JSON.stringify(runId)
  const cases = [
    ['prototype', `{"run":${R},"agent":"staff-a","msg":"p","prototype":1}`],
    ['__proto__', `{"run":${R},"agent":"staff-a","msg":{"__proto__":{"x":1}}}`],
    ['constructor', `{"run":${R},"agent":"staff-a","msg":"p","level":[{"a":{"constructor":"x"}}]}`],
    ['prototype', `{"run":${R},"agent":"staff-a","msg":[[{"prototype":{}}]]}`],
  ]
  let id = 9200
  for (const [key, args] of cases) {
    const r = await rawCall(srv, ++id, args)
    assert.ok(r.error, `${args} accepted: ${JSON.stringify(r.result)}`)
    assert.equal(r.error.code, -32602, args)
    assert.match(r.error.message, new RegExp(`forbidden key ${key}`), args)
  }
  assert.equal(sb.events(runId).length, before, 'a refused call still wrote to the feed')
})

test('M3e-f nesting is not a way round the scan: arguments past 64 levels are a JSON-RPC error', async () => {
  const before = sb.events(runId).length
  const deep = '{"a":'.repeat(70) + '{"__proto__":1}' + '}'.repeat(70)
  const r = await rawCall(srv, 9400, `{"run":${JSON.stringify(runId)},"agent":"staff-a","msg":"p","x":${deep}}`)
  assert.ok(r.error, `deep nesting accepted: ${JSON.stringify(r.result)}`)
  assert.equal(r.error.code, -32602)
  assert.match(r.error.message, /nested deeper than 64/)
  assert.equal(sb.events(runId).length, before, 'a refused call still wrote to the feed')
})

test('M3e-f other inherited names (toString, hasOwnProperty) stay unknown arguments', async () => {
  let id = 9300
  for (const key of ['toString', 'hasOwnProperty', 'valueOf']) {
    const r = await rawCall(srv, ++id, `{"run":${JSON.stringify(runId)},"agent":"staff-a","msg":"p","${key}":{"x":1}}`)
    assert.equal(r.result.isError, true, `${key} accepted`)
    assert.match(r.result.content[0].text, new RegExp(`unknown argument ${key}`))
  }
})

test('army_cost needs by (the CLI requires it), and refuses by=rafiul with the CLI text', async () => {
  const none = await srv.call('army_cost', { run: runId, agent: 'staff-a', tokens: 1, source: 'reported 1' })
  assert.equal(none.isError, true)
  assert.match(text(none), /by is required/)
  const raf = await srv.call('army_cost', { run: runId, agent: 'staff-a', tokens: 1, source: 'reported 1', by: 'rafiul' })
  assert.equal(raf.isError, true)
  assert.equal(text(raf), sb.run('cost', '--run', runId, '--agent', 'staff-a', '--tokens', '1', '--source', 'reported 1', '--by', 'rafiul').err.trim())
})

// r2-verdict-target: the MCP verdict tool can name the report it rules on.
test('army_verdict takes report, and rules on exactly that report', async () => {
  const one = await srv.call('army_report', { run: runId, agent: 'staff-a', summary: 'vt one', evidence: 'node --test -> 1 pass' })
  const id = text(one).trim()
  assert.match(id, /^rep-/)
  // A wrong id must reach the CLI and be refused, not fall back to the latest report.
  const bogus = await srv.call('army_verdict', { run: runId, agent: 'staff-a', verdict: 'changes-requested', by: 'th-test', reason: 'vt probe', report: 'rep-bogus' })
  assert.equal(bogus.isError, true, 'report was dropped on the way to the CLI')
  assert.match(text(bogus), /no report rep-bogus for staff-a/)
  const r = await srv.call('army_verdict', { run: runId, agent: 'staff-a', verdict: 'changes-requested', by: 'th-test', reason: 'vt probe', report: id })
  assert.notEqual(r.isError, true, text(r))
  const rep = sb.readRun(runId, 'army.json').agents.find(x => x.id === 'staff-a').reports.find(x => x.id === id)
  assert.equal(rep.verdict, 'changes-requested')
})
