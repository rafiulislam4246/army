// Run: node --test dashboard/test/body.test.ts   (Node 23.6+ strips the types)
//
// staff-mcp, r2-qafix-cli. qa-r2 G9: /api/control coerced its fields with `!!`, so
// {"autopilot":"false"} switched autopilot ON and {"paused":[]} paused the run.
// qa-r2 G11b: an 11 MB body was cut by Next's limit, failed to parse, and came back as
// 400 "bad runId" instead of 413.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAX_BODY, parseControlPatch, readJsonBody } from '../lib/body.ts'

const DASH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const post = (body: string, headers: Record<string, string> = {}) =>
  new Request('http://127.0.0.1:7777/api/control', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body })

test('G9 control fields must be real booleans: strings, arrays, numbers and null are refused', () => {
  for (const bad of [
    { autopilot: 'false' }, { autopilot: 'true' }, { autopilot: 0 }, { autopilot: 1 }, { autopilot: null },
    { paused: [] }, { paused: {} }, { paused: 'yes' }, { stopRequested: 0 }, { stopRequested: '' },
  ]) {
    const r = parseControlPatch({ runId: 'r', ...bad })
    assert.equal(r.ok, false, `${JSON.stringify(bad)} was accepted`)
    if (!r.ok) assert.match(r.error, /must be true or false/)
  }
})

test('G9 real booleans are taken exactly, and absent fields are left alone', () => {
  const r = parseControlPatch({ runId: 'r', autopilot: false, paused: true })
  assert.deepEqual(r, { ok: true, patch: { autopilot: false, paused: true } })
  const none = parseControlPatch({ runId: 'r' })
  assert.deepEqual(none, { ok: true, patch: {} })
  const stop = parseControlPatch({ runId: 'r', stopRequested: true })
  assert.deepEqual(stop, { ok: true, patch: { stopRequested: true } })
})

test('G11b a body over the limit is 413, by its declared length', async () => {
  const r = await readJsonBody(post('{}', { 'content-length': String(MAX_BODY + 1) }))
  assert.equal(r.ok, false)
  if (!r.ok) { assert.equal(r.status, 413); assert.match(r.error, /too large/) }
})

test('G11b a body over the limit is 413 when it really is that long', async () => {
  const big = JSON.stringify({ runId: 'r', question: 'x'.repeat(MAX_BODY) })
  const r = await readJsonBody(post(big))
  assert.equal(r.ok, false)
  if (!r.ok) assert.equal(r.status, 413)
})

test('G11b malformed JSON is 400 "body is not valid JSON", not "bad runId"', async () => {
  for (const b of ['{runId:', '{"items":[', '']) {
    const r = await readJsonBody(post(b))
    assert.equal(r.ok, false, b)
    if (!r.ok) { assert.equal(r.status, 400); assert.match(r.error, /not valid JSON/) }
  }
})

test('a normal body parses', async () => {
  const r = await readJsonBody(post('{"runId":"r","autopilot":false}'))
  assert.deepEqual(r, { ok: true, body: { runId: 'r', autopilot: false } })
})

test('the three write routes read their body through readJsonBody, and control has no !! coercion left', () => {
  for (const route of ['control', 'msg', 'answer']) {
    const src = fs.readFileSync(path.join(DASH, 'app', 'api', route, 'route.ts'), 'utf8')
    assert.match(src, /readJsonBody\(request\)/, `${route} does not use readJsonBody`)
    assert.doesNotMatch(src, /request\.json\(\)/, `${route} still parses with request.json()`)
  }
  const control = fs.readFileSync(path.join(DASH, 'app', 'api', 'control', 'route.ts'), 'utf8')
  assert.match(control, /parseControlPatch\(/)
  assert.doesNotMatch(control, /!!body\./, 'control still coerces with !!')
})
