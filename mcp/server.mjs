#!/usr/bin/env node
// army MCP server — the army CLI as MCP tools, so a Claude Code session reads and
// drives a run without a Bash call. Local stdio, newline-delimited JSON-RPC 2.0.
// Zero dependencies, like bin/army.mjs (the SDK is not installed in this repo).
//
// One rule set: every tool runs bin/army.mjs itself (execFile, no shell), so the
// locking, the capability matrix, the chain-of-command checks and every refusal are
// the CLI's own. The server reads and writes no state file directly.
//
// On top of that, `army_answer` checks the shared guard (bin/answer-guard.mjs)
// BEFORE the CLI is asked to write: no MCP tool answers an approval, or answers as
// Rafiul. The refusal text is the CLI's, word for word, because it is the same code.
//
// Owner: staff-mcp (M12, run 2026-12-28-army-command-center-complete-it).

import path from 'node:path'
import readline from 'node:readline'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { humanByRefusal, escalationRefusal, approvalRefusal } from '../bin/answer-guard.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const CLI = path.join(HERE, '..', 'bin', 'army.mjs')
const ESCALATE_AT = 3   // bin/army.mjs ESCALATE_AT; only used in the escalation message's fallback
const SERVER_INFO = { name: 'army', version: '1.0.0' }
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05']

// ------------------------------------------------------------------ the CLI

function cli(argv) {
  const r = spawnSync(process.execPath, [CLI, ...argv], { encoding: 'utf8', env: process.env, timeout: 60000 })
  return { code: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() || (r.error ? String(r.error) : '') }
}

class ToolError extends Error {}

const ok = (textOut, structured) => ({
  content: [{ type: 'text', text: textOut || 'ok' }],
  ...(structured !== undefined ? { structuredContent: structured } : {}),
})
const fail = (msg) => ({ content: [{ type: 'text', text: msg }], isError: true })

// Run the CLI; a non-zero exit is a tool error carrying exactly what the CLI said.
function run(argv) {
  const r = cli(argv)
  if (r.code !== 0) throw new ToolError(r.err || `army ${argv[0]} exited ${r.code}`)
  return r.out
}
const json = (s) => { try { return JSON.parse(s) } catch { return undefined } }

// ------------------------------------------------------------------ schemas

const S = {
  run: { type: 'string', description: 'Run id, e.g. 2026-12-28-army-command-center-complete-it (see army_list_runs)' },
  agent: { type: 'string', description: 'Your agent id in the run, e.g. staff-mcp' },
}
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false })

// Each tool: schema, and a handler from validated args to a tool result.
// `flags` maps an argument to its CLI flag, in order.
const TOOLS = [
  {
    name: 'army_list_runs',
    description: 'List every Army run: runId, project, phase, agent count, last update. Read only.',
    inputSchema: obj({}),
    handle: () => { const runs = json(run(['run:list'])) || []; return ok(JSON.stringify(runs, null, 2), { runs }) },
  },
  {
    name: 'army_state',
    description: "A run's whole state: army (agents, tasks, handoffs, stats), control, approvals, messages and the cost block. Read only.",
    inputSchema: obj({ run: S.run }, ['run']),
    handle: (a) => { const out = run(['state', '--run', a.run]); return ok(out, json(out)) },
  },
  {
    name: 'army_roster',
    description: "A run's roster: each agent's id, name, role, title, department, reportsTo, state, task, ETA and last heartbeat. Read only.",
    inputSchema: obj({ run: S.run }, ['run']),
    handle: (a) => {
      const st = json(run(['state', '--run', a.run])) || {}
      const agents = ((st.army && st.army.agents) || []).map(x => ({
        id: x.id, name: x.name, role: x.role, title: x.title || null, department: x.department || null,
        reportsTo: x.reportsTo || null, state: x.state, task: x.task || null, etaAt: x.etaAt || null, lastBeat: x.lastBeat || null,
      }))
      const roster = { run: a.run, phase: st.army ? st.army.phase : null, agents }
      const lines = agents.map(x => `${x.id}  ${x.role}  reportsTo=${x.reportsTo || '-'}  ${x.state}${x.task ? `  — ${x.task}` : ''}`)
      return ok(`${a.run} (${agents.length} agents)\n${lines.join('\n')}`, roster)
    },
  },
  {
    name: 'army_gate',
    description: 'Pause/stop check. Returns one word: STOP, PAUSED, AUTOPILOT or MANUAL. Check between tasks and before long steps.',
    inputSchema: obj({ run: S.run }, ['run']),
    handle: (a) => ok(run(['gate', '--run', a.run])),
  },
  {
    name: 'army_status',
    description: 'File your state (working|verifying|blocked|waiting|done|failed), what you are doing, and minutes to finish.',
    inputSchema: obj({
      run: S.run, agent: S.agent,
      state: { type: 'string', enum: ['working', 'verifying', 'blocked', 'waiting', 'done', 'failed'] },
      task: { type: 'string', description: 'What you are doing, in plain words' },
      note: { type: 'string', description: 'Why, when blocked or failed' },
      eta: { type: 'number', minimum: 0, description: 'Minutes until the current task is done' },
    }, ['run', 'agent']),
    flags: ['run', 'agent', 'state', 'task', 'note', 'eta'],
    cmd: 'status',
  },
  {
    name: 'army_log',
    description: 'Write a line to the run\'s activity feed.',
    inputSchema: obj({ run: S.run, agent: S.agent, level: { type: 'string', enum: ['info', 'ok', 'warn', 'fail'] }, msg: { type: 'string' } }, ['run', 'agent', 'msg']),
    flags: ['run', 'agent', 'level', 'msg'],
    cmd: 'log',
  },
  {
    name: 'army_task',
    description: 'Move a task: todo|doing|review|done|blocked, with the evidence (command -> what it printed) when done.',
    inputSchema: obj({ run: S.run, id: { type: 'string' }, state: { type: 'string', enum: ['todo', 'doing', 'review', 'done', 'blocked'] }, evidence: { type: 'string' } }, ['run', 'id', 'state']),
    flags: ['run', 'id', 'state', 'evidence'],
    cmd: 'task',
  },
  {
    name: 'army_checkpoint',
    description: 'File a checkpoint at a task boundary: done (with the proving command), doing, next, stuck. At least one of done/doing/next.',
    inputSchema: obj({ run: S.run, agent: S.agent, done: { type: 'string' }, doing: { type: 'string' }, next: { type: 'string' }, stuck: { type: 'string' } }, ['run', 'agent']),
    flags: ['run', 'agent', 'done', 'doing', 'next', 'stuck'],
    cmd: 'checkpoint',
  },
  {
    name: 'army_report',
    description: 'Report finished work to the agent you report to, with the command that proves it. A report cannot carry its own verdict.',
    inputSchema: obj({ run: S.run, agent: S.agent, summary: { type: 'string' }, evidence: { type: 'string', description: 'command -> what it printed' } }, ['run', 'agent', 'summary', 'evidence']),
    flags: ['run', 'agent', 'summary', 'evidence'],
    cmd: 'report',
  },
  {
    name: 'army_verdict',
    description: 'A head rules on its staff agent\'s latest report: accepted (needs evidence from your own rerun), changes-requested or rejected (need reason).',
    inputSchema: obj({
      run: S.run, agent: { type: 'string', description: 'The agent being ruled on' },
      verdict: { type: 'string', enum: ['accepted', 'changes-requested', 'rejected'] },
      by: { type: 'string', description: 'Your own id' }, evidence: { type: 'string' }, reason: { type: 'string' },
      report: { type: 'string', description: 'The report id to rule on (army_report returns it). Required when the agent has open reports to more than one head.' },
    }, ['run', 'agent', 'verdict', 'by']),
    flags: ['run', 'agent', 'verdict', 'by', 'evidence', 'reason', 'report'],
    cmd: 'verdict',
  },
  {
    name: 'army_ask',
    description: 'File a question for a decision. Put the safest option first. Tags deploy|push|paid-api|sms|email|destructive|money|client force a human answer. Returns the ask id; poll it with army_state.',
    inputSchema: obj({
      run: S.run, agent: S.agent, question: { type: 'string' }, detail: { type: 'string' },
      options: { type: 'array', items: { type: 'string' }, minItems: 1 },
      tags: { type: 'array', items: { type: 'string' } },
      risk: { type: 'string', enum: ['high'] },
      scope: { type: 'string', enum: ['sandbox', 'project', 'outside'] },
    }, ['run', 'agent', 'question']),
    handle: (a) => {
      const argv = ['ask', '--run', a.run, '--agent', a.agent, '--question', a.question]
      if (a.detail !== undefined) argv.push('--detail', a.detail)
      if (a.options) argv.push('--options', a.options.join('|'))
      if (a.tags && a.tags.length) argv.push('--tags', a.tags.join(','))
      if (a.risk) argv.push('--risk', a.risk)
      if (a.scope) argv.push('--scope', a.scope)
      const id = run(argv)
      return ok(id, { id })
    },
  },
  {
    name: 'army_answer',
    description: "Answer a ROUTINE ask, as an agent above the asker in its reporting chain. Approvals (risky asks), escalations and any answer as Rafiul are refused: only Rafiul answers those, on the dashboard.",
    inputSchema: obj({ run: S.run, id: { type: 'string', description: 'The ask id' }, by: { type: 'string', description: 'Your own agent id' }, answer: { type: 'string' } }, ['run', 'id', 'by', 'answer']),
    handle: (a) => answer(a),
  },
  {
    name: 'army_inbox',
    description: 'Your unanswered messages from Rafiul (questions and orders). Reply to each with army_reply.',
    inputSchema: obj({ run: S.run, agent: S.agent }, ['run', 'agent']),
    handle: (a) => { const items = json(run(['inbox', '--run', a.run, '--agent', a.agent])) || []; return ok(JSON.stringify(items, null, 2), { items }) },
  },
  {
    name: 'army_reply',
    description: 'Reply to a message addressed to you, by its id. Closes it on Rafiul\'s screen.',
    inputSchema: obj({ run: S.run, agent: S.agent, id: { type: 'string' }, answer: { type: 'string' } }, ['run', 'agent', 'id', 'answer']),
    flags: ['run', 'agent', 'id', 'answer'],
    cmd: 'reply',
  },
  {
    name: 'army_cost',
    description: 'Record an OBSERVED cost for one agent: tokens with the source of the number (e.g. "subagent usage reported by the commander: subagent_tokens=144887"). usd only with price_source citing the price table or invoice. Never an estimate.',
    inputSchema: obj({
      run: S.run, agent: S.agent,
      tokens: { type: 'integer', minimum: 0 }, usd: { type: 'number', minimum: 0 },
      source: { type: 'string', description: 'Where the number came from' },
      price_source: { type: 'string', description: 'The price table or invoice, required with usd' },
      by: { type: 'string', description: 'Your own agent id: who observed or recorded it (required; never Rafiul)' },
    }, ['run', 'agent', 'source', 'by']),
    handle: (a) => {
      const argv = ['cost', '--run', a.run, '--agent', a.agent, '--source', a.source]
      if (a.tokens !== undefined) argv.push('--tokens', String(a.tokens))
      if (a.usd !== undefined) argv.push('--usd', String(a.usd))
      if (a.price_source !== undefined) argv.push('--price-source', a.price_source)
      argv.push('--by', a.by)
      const id = run(argv)
      return ok(id, { id })
    },
  },
]

// ------------------------------------------------------------------ the answer guard

function answer(a) {
  // Read the ask through the CLI (read only), then refuse in the CLI's order:
  // escalation, answering as a human, then an open approval.
  const st = json(run(['state', '--run', a.run])) || {}
  const item = ((st.approvals && st.approvals.items) || []).find(x => x.id === a.id)
  let refusal = null
  if (item) {
    const esc = escalationRefusal(item, ESCALATE_AT)
    const human = humanByRefusal(a.by)
    const appr = item.state === 'open' ? approvalRefusal(item) : null
    if (esc) refusal = `army: ${esc}`
    else if (human) refusal = `army: ${human}`
    else if (appr) refusal = `army: answer refused: ${appr}`
  } else if (humanByRefusal(a.by)) {
    // No such ask, but answering as Rafiul is refused whatever the id.
    refusal = `army: ${humanByRefusal(a.by)}`
  }
  if (refusal) {
    cli(['log', '--run', a.run, '--level', 'fail',
      '--msg', `An answer sent through the MCP server was refused. REFUSED via MCP: army_answer ${a.id} by ${JSON.stringify(a.by)}: ${refusal.split('\n')[0].replace(/^army: /, '')}`])
    return fail(refusal)
  }
  run(['answer', '--run', a.run, '--id', a.id, '--by', a.by, '--answer', a.answer])
  return ok(`answered ${a.id}`, { id: a.id, answeredBy: `agent:${a.by}` })
}

// ------------------------------------------------------------------ validation

// staff-fixapi (qa-r2 M3e-f): keys that name an object's prototype chain are refused
// anywhere in the arguments, at any depth, before any tool runs. JSON.parse makes
// "__proto__" an own key, so Object.keys sees it. Returns why the arguments are refused,
// or null. Nesting past 64 levels is refused too, so depth is never a way round it.
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
function forbiddenKey(v, depth = 0) {
  if (!v || typeof v !== 'object') return null
  if (depth > 64) return 'arguments nested deeper than 64 levels'
  for (const k of Object.keys(v)) {
    if (FORBIDDEN_KEYS.has(k)) return `forbidden key ${k} in arguments`
    const inner = forbiddenKey(v[k], depth + 1)
    if (inner) return inner
  }
  return null
}

function validate(tool, args) {
  const schema = tool.inputSchema
  const a = args && typeof args === 'object' && !Array.isArray(args) ? args : {}
  // Own properties only: `k in` was true for inherited keys (constructor, __proto__,
  // toString), so they passed as known arguments (qa-r2 M3e-f).
  for (const k of Object.keys(a)) if (!Object.hasOwn(schema.properties, k)) throw new ToolError(`unknown argument ${k} for ${tool.name}`)
  for (const k of schema.required) {
    if (a[k] === undefined || a[k] === null || a[k] === '') throw new ToolError(`${k} is required for ${tool.name}`)
  }
  for (const [k, v] of Object.entries(a)) {
    const p = schema.properties[k]
    const bad = (what) => { throw new ToolError(`${k} must be ${what}`) }
    if (p.type === 'string') {
      if (typeof v !== 'string') bad('a string')
      if (p.enum && !p.enum.includes(v)) bad(`one of ${p.enum.join(', ')}`)
    } else if (p.type === 'number' || p.type === 'integer') {
      if (typeof v !== 'number' || !Number.isFinite(v)) bad('a number')
      if (p.type === 'integer' && !Number.isInteger(v)) bad('a whole number')
      if (p.minimum !== undefined && v < p.minimum) bad(`at least ${p.minimum}`)
    } else if (p.type === 'array') {
      if (!Array.isArray(v) || v.some(x => typeof x !== 'string')) bad('an array of strings')
      if (p.minItems && v.length < p.minItems) bad(`at least ${p.minItems} item(s)`)
    }
    // The CLI's parser reads any argument that starts with -- as a flag, so a value
    // like "--by" would smuggle one in. Refused outright.
    const strings = Array.isArray(v) ? v : [v]
    if (strings.some(s => typeof s === 'string' && s.trimStart().startsWith('--'))) throw new ToolError(`${k} may not start with --`)
  }
  return a
}

function callTool(name, args) {
  const tool = TOOLS.find(t => t.name === name)
  if (!tool) return null
  try {
    const a = validate(tool, args)
    if (tool.handle) return tool.handle(a)
    const argv = [tool.cmd]
    for (const k of tool.flags) if (a[k] !== undefined) argv.push(`--${k}`, String(a[k]))
    const out = run(argv)
    return ok(out || `${tool.cmd} ok`, json(out))
  } catch (e) {
    if (e instanceof ToolError) return fail(e.message)
    return fail(`army MCP server error: ${e && e.message ? e.message : e}`)
  }
}

// ------------------------------------------------------------------ JSON-RPC over stdio

function send(msg) { process.stdout.write(`${JSON.stringify(msg)}\n`) }
const reply = (id, result) => send({ jsonrpc: '2.0', id, result })
const error = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } })

function handle(msg) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return error(msg && msg.id !== undefined ? msg.id : null, -32600, 'invalid request')
  }
  const isNotification = msg.id === undefined
  const p = msg.params || {}
  switch (msg.method) {
    case 'initialize': {
      const v = PROTOCOLS.includes(p.protocolVersion) ? p.protocolVersion : PROTOCOLS[0]
      return reply(msg.id, {
        protocolVersion: v,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: 'The Army command center. Every tool runs bin/army.mjs, so its rules hold. '
          + 'No tool answers an approval or answers as Rafiul; he does that on the dashboard.',
      })
    }
    case 'ping': return isNotification ? undefined : reply(msg.id, {})
    case 'tools/list':
      return reply(msg.id, { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) })
    case 'tools/call': {
      const bad = forbiddenKey(p.arguments)
      if (bad) return error(msg.id, -32602, `invalid params: ${bad}`)
      const result = callTool(p.name, p.arguments)
      if (!result) return error(msg.id, -32602, `unknown tool: ${p.name}`)
      return reply(msg.id, result)
    }
    default:
      if (isNotification) return undefined   // notifications/initialized, cancelled, ...
      return error(msg.id, -32601, `method not found: ${msg.method}`)
  }
}

const rl = readline.createInterface({ input: process.stdin })
rl.on('line', (line) => {
  if (!line.trim()) return
  let msg
  try { msg = JSON.parse(line) } catch { return error(null, -32700, 'parse error') }
  try { handle(msg) } catch (e) { error(msg && msg.id !== undefined ? msg.id : null, -32603, `internal error: ${e.message}`) }
})
rl.on('close', () => process.exit(0))
