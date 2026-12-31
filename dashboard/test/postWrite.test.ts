// Run: node --test dashboard/test/postWrite.test.ts   (Node 23.6+ strips the types)
//
// s-form, s-dash-503. A refused save was invisible, and later every refusal read "Nothing
// was saved", even when the server had said it could not know. This holds the outcomes
// apart, by the mark the server sends and never by its sentence, and holds every component
// that saves to the same words. The rendered page is measured by save-refused-browser.mjs,
// and the marks the routes send by lock.test.ts.
import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SAVED_HEADER, notSaved, nothingSaved, postForReply, postWrite, type SaveKind } from '../lib/postWrite.ts'

const DASH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const KINDS: SaveKind[] = ['message', 'control', 'answer', 'plan', 'turn', 'conversation']
const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })
const answer = (f: () => Response | Promise<Response>) => { globalThis.fetch = (async () => f()) as typeof fetch }

test('a save that went through says nothing, and hands back the reply', async () => {
  let sent: RequestInit | undefined
  globalThis.fetch = (async (_url: string, init: RequestInit) => { sent = init; return Response.json({ at: 'now' }) }) as typeof fetch
  assert.deepEqual(await postForReply('/api/control', { paused: true }), { posted: 'saved', reply: { at: 'now' } })
  assert.deepEqual([sent?.method, sent?.body], ['POST', '{"paused":true}'])
  for (const k of KINDS) assert.equal(notSaved('saved', k), null)
})

test('a refusal marked as not saved says nothing was saved, whatever its sentence says', async () => {
  for (const status of [400, 404, 409, 500, 503]) {
    for (const error of ['why', 'This may not have been saved.']) {
      answer(() => nothingSaved(Response.json({ error }, { status })))
      assert.equal(await postWrite('/api/control', {}), 'refused', `${status} ${error}`)
    }
  }
  for (const k of KINDS) {
    const w = notSaved('refused', k)!
    assert.match(w.why, /Nothing was saved\.$/, k)
    assert.deepEqual([w.next, w.page], ['Try again in a moment.', null], k)
  }
})

test('any other refusal may have been saved, whatever its sentence says', async () => {
  const cases: Record<string, () => Response> = {
    'marked maybe': () => Response.json({ error: 'why' }, { status: 503, headers: { [SAVED_HEADER]: 'maybe' } }),
    'an older reply with no mark': () => Response.json({ error: 'Nothing was saved. Try again in a moment.' }, { status: 503 }),
    'a mark this page does not know': () => Response.json({ error: 'Nothing was saved.' }, { status: 503, headers: { [SAVED_HEADER]: 'later' } }),
    'a crash page': () => new Response('<h1>Internal Server Error</h1>', { status: 500 }),
    'an empty 500': () => new Response(null, { status: 500 }),
  }
  for (const [name, f] of Object.entries(cases)) { answer(f); assert.equal(await postWrite('/api/control', {}), 'maybe', name) }
  for (const k of KINDS) {
    const w = notSaved('maybe', k)!
    assert.match(w.why, /^This may have been (saved|sent)\.$/, k)
    assert.match(w.next, /[Ll]ook .* (again|before you \w+)/, `${k}: does not say where to look first`)
    assert.doesNotMatch(`${w.why} ${w.next}`, /nothing was|not sent|did not|try again/i, k)
  }
  assert.equal(notSaved('maybe', 'message')!.page?.href, '/orders')
  assert.equal(notSaved('maybe', 'plan')!.page?.href, '/staffing')
})

test('no answer at all keeps its own words, and does not claim to know', async () => {
  answer(() => { throw new TypeError('Failed to fetch') })
  assert.equal(await postWrite('/api/control', {}), 'unknown')
  for (const k of KINDS) assert.equal(notSaved('unknown', k)!.why, 'The dashboard did not answer, so this may not have been saved.', k)
  for (const k of ['control', 'answer'] as const) assert.equal(notSaved('unknown', k)!.next, 'Try again in a moment.', k)
  assert.match(notSaved('unknown', 'message')!.next, /before you send it again/)
})

test('a turn in a conversation is looked for above, not on the Orders page, and may be sent again', () => {
  for (const posted of ['maybe', 'unknown'] as const) {
    const w = notSaved(posted, 'turn')!
    assert.equal(w.next, 'Look at the conversation above before you send it again. Sending the same words again adds no second turn.', posted)
    assert.equal(w.page, null)
  }
  assert.equal(notSaved('refused', 'turn')!.why, 'Not sent. Nothing was saved.')
  assert.equal(notSaved('maybe', 'turn')!.why, 'This may have been sent.')
})

test('every component that saves goes through postWrite and shows its words', () => {
  const files = ['app', 'components', 'lib'].flatMap((d) => fs.readdirSync(path.join(DASH, d), { recursive: true, encoding: 'utf8' }).map((f) => path.join(d, f)))
    .filter((f) => /\.tsx?$/.test(f) && !f.startsWith(path.join('app', 'api')))
  const text = new Map(files.map((f) => [f, fs.readFileSync(path.join(DASH, f), 'utf8')]))
  const having = (re: RegExp) => [...text].filter(([, t]) => re.test(t)).map(([f]) => f).sort()

  assert.deepEqual(having(/method:\s*['"`](POST|PUT|PATCH|DELETE)|sendBeacon\(|XMLHttpRequest/), ['lib/postWrite.ts'], 'a save that does not go through postWrite')
  const shows = having(/<NotSaved\b/)
  assert.deepEqual(having(/\b(postWrite|postForReply|useAskReport)\(/).filter((f) => !['lib/postWrite.ts', 'components/agent/askReport.ts'].includes(f)), shows, 'saves without showing the words, or the other way round')
  assert.deepEqual(shows, [
    'components/AgentDrawer.tsx', 'components/Dispatch.tsx', 'components/TopBar.tsx', 'components/agent/AddUnder.tsx', 'components/agent/AgentDetail.tsx', 'components/board/AgentCard.tsx',
    'components/board/Chamber.tsx', 'components/shell/Conversation.tsx', 'components/shell/OrderBox.tsx', 'components/shell/Shell.tsx', 'components/staffing/StaffingView.tsx',
  ], 'a new place that saves needs its own case in save-refused-browser.mjs, or a browser check of its own')
})

test('lib/lock.ts sends the mark this file reads, and loads in plain Node', async () => {
  // It keeps its own copy of the name, because test/lock-worker.mjs loads it with no resolver.
  assert.ok(fs.readFileSync(path.join(DASH, 'lib/lock.ts'), 'utf8').includes(`const SAVED = '${SAVED_HEADER}'\n`))
  assert.equal(typeof (await import('../lib/lock.ts')).withRunLock, 'function')
})
