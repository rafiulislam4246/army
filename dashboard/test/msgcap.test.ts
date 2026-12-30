// Run: node --test dashboard/test/msgcap.test.ts   (Node 23.6+ strips the types)
import test from 'node:test'
import assert from 'node:assert/strict'
import { capMessage, MSG_CAP } from '../lib/msgcap.ts'

test('cap is 20,000, not 2,000', () => assert.equal(MSG_CAP, 20000))

test('a 2,500-character order is kept whole (it was cut at 2,000 before)', () => {
  const order = 'x'.repeat(2499) + 'Z'
  const r = capMessage(order)
  assert.equal(r.text, order)
  assert.equal(r.truncated, false)
})

test('exactly 20,000 characters is not marked', () => {
  const r = capMessage('a'.repeat(20000))
  assert.equal(r.truncated, false)
  assert.equal(r.text.length, 20000)
})

test('over the cap: first 20,000 kept and the cut is marked in the stored text', () => {
  const r = capMessage('b'.repeat(20000) + 'TAIL-NOT-STORED')
  assert.equal(r.truncated, true)
  assert.equal(r.sentLength, 20015)
  assert.ok(r.text.startsWith('b'.repeat(20000)))
  assert.ok(r.text.endsWith('[TRUNCATED: 15 more characters were sent and not stored]'))
  assert.ok(!r.text.includes('TAIL-NOT-STORED'))
})

test('non-string input does not throw', () => {
  assert.equal(capMessage(undefined).text, '')
  assert.equal(capMessage({ a: 1 }).text, '[object Object]')
})
