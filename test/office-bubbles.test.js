// Whose name bubble shows over the office floor: everyone, the people working, or nobody
// (Rafiul, 30 December). The rule is dashboard/lib/office/bubbles.ts; the rendered page is
// measured by dashboard/test/office-bubbles-browser.mjs.
//
// Run: node --test test/office-bubbles.test.js

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BUBBLE_CHOICES, readShown, saveShown, isWorking, bubblesFor, withRulingWords } from '../dashboard/lib/office/bubbles.ts'
import { officeFrame, STALE_BEAT_MS } from '../dashboard/lib/office/movement.ts'
import { buildFloors } from '../dashboard/lib/office/layout.ts'

const NOW = Date.parse('2026-12-30T10:00:00Z')
const ago = (ms) => new Date(NOW - ms).toISOString()
const STATES = ['working', 'verifying', 'waiting', 'blocked', 'idle', 'done', 'failed']
const person = (id, state, silentMs = 0) => ({ id, name: id, state, lastBeat: ago(silentMs), reports: [], reportsTo: null })
const roster = [...STATES.map((s) => person(s, s)), person('silent', 'working', STALE_BEAT_MS + 1000)]
const frameOf = (agents, more = {}, at = NOW) => officeFrame({ agents, events: [], approvals: [], ...more }, at)
const anchors = (agents) => agents.map((a) => ({ key: `desk:${a.id}`, agentId: a.id }))
const ids = (list) => list.map((a) => a.agentId)

test('everyone: every bubble, in the same order', () => {
  const all = anchors(roster)
  assert.deepEqual(bubblesFor('everyone', all, frameOf(roster).agents), all)
})

test('working only: working and verifying, never silent, waiting, blocked, idle, done or failed', () => {
  assert.deepEqual(ids(bubblesFor('working', anchors(roster), frameOf(roster).agents)), ['working', 'verifying'])
})

test('working only: someone the frame does not know is not working', () => {
  assert.deepEqual(bubblesFor('working', [{ agentId: 'ghost' }], frameOf(roster).agents), [])
  assert.equal(isWorking(undefined), false)
})

test('nobody: no bubble at all', () => {
  assert.deepEqual(bubblesFor('nobody', anchors(roster), frameOf(roster).agents), [])
})

test('working counts at the desk, at the meeting table and on a walk', () => {
  const agents = [
    person('head', 'working'),
    { ...person('sitter', 'working'), reportsTo: 'head' },
    person('newcomer', 'working'),
    { ...person('waiter', 'waiting') },
  ]
  const f = frameOf(agents, {
    meetings: [{ id: 'm', state: 'open', attendees: ['sitter', 'waiter'] }],
    events: [{ at: ago(1000), kind: 'hire', agent: 'newcomer', msg: 'hired' }],
  })
  assert.deepEqual(agents.map((a) => f.agents[a.id].at), ['desk', 'meeting', 'walking', 'meeting'])
  assert.deepEqual(ids(bubblesFor('working', anchors(agents), f.agents)), ['head', 'sitter', 'newcomer'])
})

// Their own bubbles say "waiting for a ruling" and "waiting for you", so they are not working (th-audit, round 1).
test('working only: not someone at the head\'s desk with a report, whatever their state says', () => {
  for (const state of ['working', 'verifying']) {
    const agents = [person('head', 'working'), { ...person('visitor', state), reports: [{ to: 'head', at: ago(3600_000), verdict: 'submitted' }] }]
    const f = frameOf(agents)
    assert.equal(f.agents.visitor.at, 'head')
    assert.deepEqual(ids(bubblesFor('working', anchors(agents), f.agents)), ['head'])
    assert.deepEqual(ids(bubblesFor('everyone', anchors(agents), f.agents)), ['head', 'visitor'])
  }
})

test('working only: not someone in the CEO room with an open ask, whatever their state says', () => {
  for (const state of ['working', 'verifying']) {
    const agents = [person('head', 'working'), person('asker', state)]
    const f = frameOf(agents, { approvals: [{ id: 'ask', agent: 'asker', state: 'open', at: ago(3600_000) }] })
    assert.equal(f.agents.asker.at, 'ceo')
    assert.deepEqual(ids(bubblesFor('working', anchors(agents), f.agents)), ['head'])
    assert.deepEqual(ids(bubblesFor('everyone', anchors(agents), f.agents)), ['head', 'asker'])
  }
})

test('a report waiting for a ruling reads the same on every floor, wherever the head sits', () => {
  const report = { to: 'head', at: ago(3600_000), verdict: 'submitted' }
  const agents = [
    { ...person('head', 'working'), name: 'Head', role: 'tech-head', department: 'engineering', floor: 7 },
    { ...person('near', 'working'), role: 'staff', department: 'engineering', floor: 7, reportsTo: 'head', reports: [report] },
    { ...person('far', 'verifying'), role: 'staff', department: 'marketing', floor: 9, reportsTo: 'head', reports: [report] },
    { ...person('busy', 'working'), role: 'staff', department: 'marketing', floor: 9, reportsTo: 'head' },
  ]
  const f = frameOf(agents), run = { runId: 'r', project: 'p', agents }
  const nameOf = (id) => agents.find((a) => a.id === id)?.name ?? id
  const wordsOn = (floor) => {
    // what the floor alone can say: the state word, at the person's own desk
    const plain = floor.desks.map((d, i) => ({ key: `desk:${d.agentId}`, agentId: d.agentId, x: i, y: 1, z: i, word: 'working', pose: 'typing' }))
    const out = withRulingWords(plain, f.agents, nameOf)
    assert.deepEqual(out.map(({ x, y, z, key }) => ({ x, y, z, key })), plain.map(({ x, y, z, key }) => ({ x, y, z, key })), 'nobody moved')
    return out.map((a) => [a.agentId, a.word, a.pose])
  }
  const ruling = 'report with Head, waiting for a ruling'
  const want = [['busy', 'working', 'typing'], ['far', ruling, 'waiting'], ['head', 'working', 'typing'], ['near', ruling, 'waiting']]
  const [whole] = buildFloors(null, run, { group: 'run' })
  const depts = buildFloors(null, run, { group: 'department' })
  assert.equal(depts.length, 2)
  assert.ok(!depts.some((d) => ['head', 'far'].every((id) => d.desks.some((k) => k.agentId === id))), 'far and the head share no department floor')
  assert.deepEqual(wordsOn(whole).sort(), want)
  assert.deepEqual(depts.flatMap(wordsOn).sort(), want)
})

test('the choice is remembered, each of the three', () => {
  const kept = new Map()
  const store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) }
  for (const { id } of BUBBLE_CHOICES) {
    saveShown(() => store, id)
    assert.equal(readShown(() => store), id)
  }
})

test('nothing stored, a stale value, or storage refused: everyone, and no throw', () => {
  const none = () => { throw new Error('refused') }
  assert.equal(readShown(() => ({ getItem: () => null })), 'everyone')
  assert.equal(readShown(() => ({ getItem: () => 'above' })), 'everyone')
  assert.equal(readShown(none), 'everyone')
  assert.doesNotThrow(() => saveShown(none, 'nobody'))
})

test('three choices, in his words, everyone first', () => {
  assert.deepEqual(BUBBLE_CHOICES.map((c) => c.label), ['Everyone', 'Working only', 'Nobody'])
})
