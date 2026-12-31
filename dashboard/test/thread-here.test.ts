// Run: node --test dashboard/test/thread-here.test.ts   (Node 23.6+ strips the types)
//
// c-thread-tab (step S10 of docs/PLAN-CONVERSATION.md): the Conversation tab's rules without a page.
// The page is tried by conversation-browser.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { byLastSpoken, peopleToPick, spokenBy, whoIsThere } from '../components/shell/conversationModel.ts'

type Json = Record<string, any>

test('who is there is not known yet, so it is said of nobody, and not that nobody is there', () => {
  assert.equal(whoIsThere(false), 'This page cannot show yet who is here.')
  assert.equal(whoIsThere(true), 'Saved. This page cannot show yet who is here.')
})

const agent = (id: string, name: string, employeeId: string | null, more: Json = {}) => ({ id, name, title: `${name} title`, role: 'staff', employeeId, ...more }) as any
test('he picks each employee once, never the supervisor, and also those he already talks with', () => {
  const runs = [
    { runId: 'a', agents: [agent('c', 'Commander', 'emp-1'), agent('supervisor', 'Supervisor', 'emp-0'), agent('x', 'Xavi', null)] },
    { runId: 'b', agents: [agent('c2', 'Commander', 'emp-1'), agent('s', 'Sam', 'emp-2'), agent('x', 'Xavi', undefined as any)] },
  ]
  const { people, without } = peopleToPick(runs, [{ with: 'emp-2' }, { with: 'emp-7' }, { with: 'emp-7' }, { with: 'emp-8' }], (id) => (id === 'emp-7' ? 'Old friend' : null))
  assert.deepEqual(people.map((p) => [p.id, p.name]), [['emp-1', 'Commander'], ['emp-2', 'Sam'], ['emp-7', 'Old friend'], ['emp-8', 'emp-8']])
  assert.deepEqual(without.map((w) => w.name), ['Xavi', 'Xavi'])
  assert.equal(new Set(without.map((w) => w.key)).size, 2)
})

test('the conversation last spoken in is on top, and one where nothing was said comes last', () => {
  const t = (id: string, lastAt: string | null) => ({ id, with: 'e', title: '', state: 'open' as const, lastSeq: 1, lastAt })
  assert.deepEqual(byLastSpoken([t('a', null), t('b', '2026-12-30T10:00:00Z'), t('c', '2026-12-31T10:00:00Z'), t('d', null)]).map((x) => x.id), ['c', 'b', 'd', 'a'])
})

test('a turn carries the speaker\'s own name, and says when the commander played the part', () => {
  const runs = [{ runId: 'r', agents: [agent('commander', 'Commander', 'emp-1'), agent('mgr', 'Manager', 'emp-2', { role: 'manager' }), agent('ana', 'Ana', 'emp-3')] }]
  const nameOf = (id: string) => runs[0].agents.find((a) => a.employeeId === id)?.name ?? null
  const says = (by: unknown) => spokenBy({ by } as any, nameOf, runs)
  assert.deepEqual(says({ person: 'rafiul' }), { who: 'You', his: true, note: null })
  assert.deepEqual(says({ person: 'agent', employeeId: 'emp-1', runId: 'r', agentId: 'commander' }), { who: 'Commander', his: false, note: null })
  assert.equal(says({ person: 'agent', employeeId: 'emp-2', runId: 'r', agentId: 'mgr', playedBy: 'commander' }).note, 'answered by the commander’s session, as manager')
  assert.equal(says({ person: 'agent', employeeId: 'emp-3', runId: 'r', agentId: 'ana', playedBy: 'commander' }).note, 'answered by the commander’s session, as Ana')
  assert.equal(says({ person: 'agent', employeeId: 'emp-9', runId: 'gone', agentId: 'old-one' }).who, 'old-one')
  assert.equal(says({ person: 'someone' }).who, 'The record does not say who')
  assert.equal(says(undefined).his, false)
})
