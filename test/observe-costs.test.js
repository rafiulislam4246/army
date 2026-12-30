// r2-observe — /costs shaping (dashboard/components/sections/costs/shape.ts).
//
// Run: node --test test/observe-costs.test.js
//
// Input is the `cost` block `army state --run <id>` prints. Every figure on the page
// carries its source; an unmeasured figure is the word "unknown", never 0; a voided
// entry is shown as void and its reason, and never counts.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { figure, costView } from '../dashboard/components/sections/costs/shape.ts'

test('figure: a null value is the word unknown, not zero', () => {
  assert.deepEqual(figure({ value: null, source: 'unknown' }, 'tokens'), { text: 'unknown', measured: false, source: 'not measured' })
  assert.deepEqual(figure(undefined, 'usd'), { text: 'unknown', measured: false, source: 'not measured' })
})

test('figure: a real value is formatted and keeps its source verbatim', () => {
  assert.deepEqual(figure({ value: 1203898, source: 'sum of recorded tokens' }, 'tokens'), { text: '1,203,898', measured: true, source: 'sum of recorded tokens' })
  assert.deepEqual(figure({ value: 0, source: 'invoice 12' }, 'usd'), { text: '$0.00', measured: true, source: 'invoice 12' })
  assert.deepEqual(figure({ value: 12.345, source: 'priced at x' }, 'usd'), { text: '$12.35', measured: true, source: 'priced at x' })
})

const block = {
  entries: [
    { id: 'c1', at: '2026-12-29T01:00:00Z', agent: 'th-ux', tokens: 132064, usd: null, source: 'notif A', priceSource: null, by: 'commander', voided: { at: '2026-12-29T02:00:00Z', reason: 'cumulative, double counts', by: 'commander' } },
    { id: 'c2', at: '2026-12-29T03:00:00Z', agent: 'th-ux', tokens: 174366, usd: null, source: 'notif B', priceSource: null, by: 'commander' },
    { id: 'c3', at: '2026-12-29T03:30:00Z', agent: 'staff-a', tokens: 5, usd: 0.5, source: 'notif C', priceSource: 'price sheet', by: 'commander' },
  ],
  agents: {
    commander: { tokens: { value: null, source: 'unknown' }, usd: { value: null, source: 'unknown' }, entries: 0 },
    'th-ux': { tokens: { value: 174366, source: 'notif B' }, usd: { value: null, source: 'unknown' }, entries: 1 },
    'staff-a': { tokens: { value: 5, source: 'notif C' }, usd: { value: 0.5, source: 'price sheet' }, entries: 1 },
  },
  total: { tokens: { value: 174371, source: 'sum of recorded tokens: th-ux=174366, staff-a=5' }, usd: { value: null, source: 'unknown: 1 agent(s) have no price' } },
}

test('costView: per-agent rows, measured first by tokens, unknown agents kept and labelled', () => {
  const v = costView(block)
  assert.deepEqual(v.agents.map((a) => a.agent), ['th-ux', 'staff-a', 'commander'])
  const cmd = v.agents.find((a) => a.agent === 'commander')
  assert.equal(cmd.tokens.text, 'unknown')
  assert.equal(cmd.usd.text, 'unknown')
  assert.equal(v.measuredAgents, 2)
  assert.equal(v.unknownAgents, 1)
})

test('costView: total keeps the CLI source, the unknown usd stays unknown with its reason', () => {
  const v = costView(block)
  assert.equal(v.total.tokens.text, '174,371')
  assert.equal(v.total.tokens.source, 'sum of recorded tokens: th-ux=174366, staff-a=5')
  assert.equal(v.total.usd.text, 'unknown')
  assert.equal(v.total.usd.source, 'unknown: 1 agent(s) have no price')
})

test('costView: entries newest first, a voided entry is marked void with its reason', () => {
  const v = costView(block)
  assert.deepEqual(v.entries.map((e) => e.id), ['c3', 'c2', 'c1'])
  const voided = v.entries.find((e) => e.id === 'c1')
  assert.equal(voided.void?.reason, 'cumulative, double counts')
  assert.equal(voided.void?.by, 'commander')
  assert.equal(v.entries.find((e) => e.id === 'c2').void, null)
  assert.equal(v.voidCount, 1)
  // the entry's own usd null is unknown, not $0
  assert.equal(voided.usd, 'unknown')
  assert.equal(v.entries.find((e) => e.id === 'c3').usd, '$0.50')
  assert.equal(v.entries.find((e) => e.id === 'c3').priceSource, 'price sheet')
})

test('costView: null block (no cost recorded) is null, so the page says so in words', () => {
  assert.equal(costView(null), null)
  assert.equal(costView(undefined), null)
})

test('costView: a block with no entries and no agents still shapes, with zero rows', () => {
  const v = costView({ entries: [], agents: {}, total: { tokens: { value: null, source: 'unknown' }, usd: { value: null, source: 'unknown' } } })
  assert.equal(v.agents.length, 0)
  assert.equal(v.entries.length, 0)
  assert.equal(v.total.tokens.text, 'unknown')
})
