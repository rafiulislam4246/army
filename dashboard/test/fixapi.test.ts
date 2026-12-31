// Run: node --test dashboard/test/fixapi.test.ts   (Node 23.6+ strips the types)
//
// staff-fixapi, r2-qafix-api. Finishes qa-r2 G9 and G11b on top of lib/body.ts.
//
// G9: qa sent {"runId":R,"autopilot":"false"} and autopilot came on. body.test.ts
// covers the field types. These cover the rest of the contract: an unknown field is
// refused with its name, runId must be a string, and a body that is not an object is
// refused before anything else. A refused request changes nothing.
//
// G11b: qa sent an 11 MB body to /api/msg and got 400 "bad runId". Each POST route
// must answer 413 with "too large", by its declared length and by its real length.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAX_BODY, parseControlPatch, readJsonBody } from '../lib/body.ts'

const DASH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

test('G9 qa exact body {"runId":R,"autopilot":"false"} is refused and names autopilot', () => {
  const r = parseControlPatch(JSON.parse('{"runId":"R","autopilot":"false"}'))
  assert.equal(r.ok, false)
  if (!r.ok) assert.match(r.error, /^autopilot /)
})

test('G9 qa exact body {"paused":[],"stopRequested":0} is refused and names paused', () => {
  const r = parseControlPatch(JSON.parse('{"runId":"R","paused":[],"stopRequested":0}'))
  assert.equal(r.ok, false)
  if (!r.ok) assert.match(r.error, /^paused /)
})

test('G9 an unknown field is refused with its name, even beside a valid one', () => {
  for (const key of ['autoPilot', 'pause', 'stop', 'updatedAt', 'constructor', 'toString']) {
    const r = parseControlPatch({ runId: 'R', autopilot: false, [key]: true })
    assert.equal(r.ok, false, `${key} was accepted`)
    if (!r.ok) assert.match(r.error, new RegExp(`unknown field ${key}`))
  }
  const proto = parseControlPatch(JSON.parse('{"runId":"R","__proto__":{"autopilot":true}}'))
  assert.equal(proto.ok, false, '__proto__ was accepted')
  if (!proto.ok) assert.match(proto.error, /unknown field __proto__/)
})

test('G9 runId must be a string; a body that is not a JSON object is refused', () => {
  for (const runId of [1, true, ['R'], { x: 1 }, null]) {
    const r = parseControlPatch({ runId, autopilot: false })
    assert.equal(r.ok, false, `runId ${JSON.stringify(runId)} was accepted`)
    if (!r.ok) assert.match(r.error, /runId must be a string/)
  }
  for (const body of [null, [1, 2], 'x', 3, true]) {
    const r = parseControlPatch(body)
    assert.equal(r.ok, false, `${JSON.stringify(body)} was accepted`)
    if (!r.ok) assert.match(r.error, /must be a JSON object/)
  }
})

test('G9 the UI\'s own bodies still pass: {runId, autopilot} and {runId, paused}', () => {
  assert.deepEqual(parseControlPatch({ runId: 'R', autopilot: true }), { ok: true, patch: { autopilot: true } })
  assert.deepEqual(parseControlPatch({ runId: 'R', paused: false }), { ok: true, patch: { paused: false } })
})

test('G9 the control route validates the body before it reads or writes control.json', () => {
  const src = fs.readFileSync(path.join(DASH, 'app', 'api', 'control', 'route.ts'), 'utf8')
  const check = src.indexOf('parseControlPatch(')
  assert.ok(check > 0, 'route does not call parseControlPatch')
  for (const later of ['safeRun(body', 'readJsonForWrite<', 'writeJson(file']) {
    const at = src.indexOf(later)
    assert.ok(at > check, `${later} comes before the body check`)
  }
})

test('G11b qa 11 MB body is 413 "too large", not "bad runId" (declared length)', async () => {
  const req = new Request('http://127.0.0.1:7777/api/msg', {
    method: 'POST', headers: { 'content-type': 'application/json', 'content-length': String(11 * 1024 * 1024) }, body: '{}',
  })
  const r = await readJsonBody(req)
  assert.equal(r.ok, false)
  if (!r.ok) { assert.equal(r.status, 413); assert.match(r.error, /too large/); assert.doesNotMatch(r.error, /runId/) }
})

test('G11b a streamed body with no content-length is 413 once it passes the limit', async () => {
  const chunk = new TextEncoder().encode('x'.repeat(64 * 1024))
  let sent = 0
  const stream = new ReadableStream({
    pull(c) { if (sent > MAX_BODY + chunk.length) return c.close(); sent += chunk.length; c.enqueue(chunk) },
  })
  const req = new Request('http://127.0.0.1:7777/api/msg', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: stream, duplex: 'half',
  } as RequestInit)
  const r = await readJsonBody(req)
  assert.equal(r.ok, false)
  if (!r.ok) assert.equal(r.status, 413)
})

test('G11b every POST route under app/api reads its body through readJsonBody', () => {
  const api = path.join(DASH, 'app', 'api')
  const routes: string[] = []
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) walk(p)
      else if (e.name === 'route.ts' && /export\s+async\s+function\s+(POST|PUT|PATCH|DELETE)\b/.test(fs.readFileSync(p, 'utf8'))) routes.push(p)
    }
  }
  walk(api)
  assert.deepEqual(routes.map(r => path.relative(api, r)).sort(), ['answer/route.ts', 'control/route.ts', 'hire/route.ts', 'msg/route.ts', 'staffing/route.ts', 'thread/route.ts'])
  for (const r of routes) {
    const src = fs.readFileSync(r, 'utf8')
    assert.match(src, /readJsonBody\(request\)/, r)
    assert.match(src, /status: parsed\.status/, `${r} does not pass the 413 through`)
  }
})

// ---------------------------------------------------------------- r2-qafix-msg
// qa-r2 batch 6. OR1: /api/msg stored orders to "nobody-here" and to staff-z (an
// agent of another run). OR2: an order to "rafiul" was stored, from rafiul to rafiul.
// OR5: kind "Order" was silently stored as a question.
import { MSG_KINDS, HUMAN_NAMES as DASH_HUMANS, parseMsgBody } from '../lib/body.ts'
import { HUMAN_NAMES as CLI_HUMANS } from '../../bin/answer-guard.mjs'

const RUN_AGENTS = ['commander', 'mgr', 'th-sys', 'staff-a']

test('OR1 qa exact body: an order to "nobody-here" is refused, naming it', () => {
  const r = parseMsgBody(JSON.parse('{"runId":"2026-12-28-qa2-recheck-throwaway","to":"nobody-here","kind":"order","question":"qa-r2 order to nobody"}'), RUN_AGENTS)
  assert.equal(r.ok, false)
  if (!r.ok) assert.match(r.error, /nobody-here is not an agent in this run/)
})

test('OR1 an agent of another run (staff-z) is refused', () => {
  const r = parseMsgBody({ runId: 'R', to: 'staff-z', kind: 'order', question: 'qa-r2 order to nobody' }, RUN_AGENTS)
  assert.equal(r.ok, false)
  if (!r.ok) assert.match(r.error, /staff-z is not an agent in this run/)
})

test('OR2 qa exact body: an order to rafiul is refused, and every human name, any case or padding', () => {
  const r = parseMsgBody(JSON.parse('{"runId":"R","to":"rafiul","kind":"order","question":"x"}'), RUN_AGENTS)
  assert.equal(r.ok, false)
  if (!r.ok) assert.match(r.error, /rafiul is a person, not an agent/)
  for (const to of ['Rafiul', ' RAFIUL ', 'human', 'owner', 'ceo', 'me']) {
    // even if a roster somehow listed the name, a person is never a recipient
    const h = parseMsgBody({ runId: 'R', to, kind: 'question', question: 'x' }, [...RUN_AGENTS, to.trim()])
    assert.equal(h.ok, false, `${to} accepted`)
  }
})

test('OR2 the dashboard human list is the CLI one (bin/answer-guard.mjs)', () => {
  assert.deepEqual([...DASH_HUMANS].sort(), [...CLI_HUMANS].sort())
})

test('OR5 qa exact kind "Order" is refused, naming the allowed set; so is any other kind', () => {
  for (const kind of ['Order', 'ORDER', 'order ', 'Question', 'approve', '', 1, null, ['order']]) {
    const r = parseMsgBody({ runId: 'R', to: 'staff-a', kind, question: 'x' }, RUN_AGENTS)
    assert.equal(r.ok, false, `kind ${JSON.stringify(kind)} accepted`)
    if (!r.ok) assert.match(r.error, /kind must be exactly one of order, question/)
  }
  assert.deepEqual([...MSG_KINDS].sort(), ['order', 'question'])
})

test('OR1/OR5 the dashboard\'s own bodies still pass (OrderBox, AgentDrawer, askReport), padded id trimmed (OR4)', () => {
  assert.deepEqual(parseMsgBody({ runId: 'R', to: 'staff-a', question: 'do X', kind: 'order' }, RUN_AGENTS),
    { ok: true, to: 'staff-a', kind: 'order', question: 'do X' })
  assert.deepEqual(parseMsgBody({ runId: 'R', to: 'th-sys', question: 'status?', kind: 'question' }, RUN_AGENTS),
    { ok: true, to: 'th-sys', kind: 'question', question: 'status?' })
  const padded = parseMsgBody({ runId: 'R', to: 'staff-a ', question: 'x', kind: 'order' }, RUN_AGENTS)
  assert.equal(padded.ok && padded.to, 'staff-a')
})

test('OR1 to and question must be strings; question must not be empty', () => {
  for (const bad of [{ to: 5 }, { to: ['staff-a'] }, { to: '' }, { question: '' }, { question: '   ' }, { question: 7 }]) {
    const r = parseMsgBody({ runId: 'R', to: 'staff-a', kind: 'order', question: 'x', ...bad }, RUN_AGENTS)
    assert.equal(r.ok, false, `${JSON.stringify(bad)} accepted`)
  }
})

test('OR1 the msg route checks the recipient against that run\'s army.json before it writes', () => {
  const src = fs.readFileSync(path.join(DASH, 'app', 'api', 'msg', 'route.ts'), 'utf8')
  const check = src.indexOf('parseMsgBody(')
  assert.ok(check > 0, 'msg route does not call parseMsgBody')
  assert.match(src, /army\.json/)
  assert.ok(src.indexOf('writeJson(file') > check, 'writeJson comes before the check')
  assert.doesNotMatch(src, /body\.kind === 'order' \? 'order' : 'question'/, 'kind is still coerced')
})
