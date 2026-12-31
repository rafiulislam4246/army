// Words he typed and has not sent (d-words-kept). Run: node --test dashboard/test/kept-words.test.ts
import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'

const box = new Map<string, string>()
let full = false
Object.assign(globalThis, { window: { sessionStorage: {
  getItem: (k: string) => { if (full) throw new Error('blocked'); return box.get(k) ?? null },
  setItem: (k: string, v: string) => { if (full) throw new Error('full'); box.set(k, v) },
  removeItem: (k: string) => { if (full) throw new Error('blocked'); box.delete(k) },
} } })
const { keepWords, keptWords, sentWords, markWords, forgetMemory, subscribeWords, CONVERSATION, keptTries, startTry, markTry, endTry } = await import('../components/shell/keptWords.ts')
beforeEach(() => { box.clear(); full = false; forgetMemory() })

test('words are kept for one person on one project, with whether they are an order or a question', () => {
  keepWords('run-a', 'sam', { text: 'Stop the build', kind: 'question' })
  assert.deepEqual(keptWords('run-a', 'sam'), { text: 'Stop the build', kind: 'question' })
  assert.equal(keptWords('run-a', 'ana'), null)
  assert.equal(keptWords('run-b', 'sam'), null)
})

test('no two pairs of a project and a person can be taken for each other', () => {
  keepWords('a:b', 'c', { text: 'one', kind: 'order' })
  keepWords('a', 'b:c', { text: 'two', kind: 'order' })
  assert.deepEqual([keptWords('a:b', 'c')?.text, keptWords('a', 'b:c')?.text], ['one', 'two'])
})

test('they are there after the page is loaded again in the same tab', () => {
  keepWords('run-a', 'sam', { text: 'Stop the build', kind: 'order' })
  forgetMemory()
  assert.equal(keptWords('run-a', 'sam')?.text, 'Stop the build')
})

test('they go when they are sent, for that person only, and not what he typed since', () => {
  for (const who of ['sam', 'ana']) keepWords('run-a', who, { text: ' Stop the build ', kind: 'order' })
  sentWords('run-a', 'sam', 'Stop the build')
  assert.equal(keptWords('run-a', 'sam'), null)
  assert.equal(keptWords('run-a', 'ana')?.text, ' Stop the build ')
  keepWords('run-a', 'ana', { text: 'Something newer', kind: 'order' })
  sentWords('run-a', 'ana', 'Stop the build')
  assert.equal(keptWords('run-a', 'ana')?.text, 'Something newer')
  forgetMemory()
  assert.equal(keptWords('run-a', 'sam'), null, 'and they do not come back')
})

test('an emptied box keeps nothing', () => {
  keepWords('run-a', 'sam', { text: 'x', kind: 'order' })
  keepWords('run-a', 'sam', { text: '', kind: 'order' })
  assert.equal(keptWords('run-a', 'sam'), null)
  assert.equal(box.size, 0)
})

test('a browser that keeps nothing still keeps them until the page is loaded again', () => {
  full = true
  keepWords('run-a', 'sam', { text: 'Stop', kind: 'order' })
  assert.equal(keptWords('run-a', 'sam')?.text, 'Stop')
  sentWords('run-a', 'sam', 'Stop')
  assert.equal(keptWords('run-a', 'sam'), null)
})

test('what is stored and cannot be read is no words, and everybody who shows them is told of a change', () => {
  keepWords('run-a', 'sam', { text: 'x', kind: 'order' })
  for (const k of box.keys()) box.set(k, '{ broken')
  forgetMemory()
  assert.equal(keptWords('run-a', 'sam'), null)
  let told = 0
  const stop = subscribeWords(() => { told++ })
  keepWords('run-a', 'sam', { text: 'y', kind: 'order' }); stop(); keepWords('run-a', 'sam', { text: 'z', kind: 'order' })
  assert.equal(told, 1)
})

test('that they may have been sent is kept with the words, and with no others', () => {
  const words = { text: ' Stop the build ', kind: 'question' } as const
  for (const [run, who] of [['run-a', 'sam'], ['run-a', 'ana'], ['run-b', 'sam']]) keepWords(run, who, words)
  markWords('run-a', 'sam', 'Stop the build', 'maybe')
  forgetMemory()
  assert.deepEqual(keptWords('run-a', 'sam'), { ...words, unclear: 'maybe' })
  assert.deepEqual([keptWords('run-a', 'ana'), keptWords('run-b', 'sam')], [words, words])
  markWords('run-a', 'sam', 'Stop the build', undefined)
  assert.deepEqual(keptWords('run-a', 'sam'), words)
  // The answer came after he had typed something else, or had emptied the box.
  keepWords('run-a', 'sam', { text: 'Something newer', kind: 'order' })
  markWords('run-a', 'sam', 'Stop the build', 'unknown')
  assert.deepEqual(keptWords('run-a', 'sam'), { text: 'Something newer', kind: 'order' })
  keepWords('run-a', 'sam', { text: '', kind: 'order' })
  markWords('run-a', 'sam', 'Stop the build', 'unknown')
  assert.equal(keptWords('run-a', 'sam'), null)
})

// ---------------------------------------------------------------- a conversation (c-thread-tab)

let made = 0
const newId = () => `id-${++made}`

test('words in a conversation are its own: no order box, no other conversation has them', () => {
  keepWords(CONVERSATION, 'th-1', { text: 'Hello', kind: 'order' })
  assert.equal(keptWords(CONVERSATION, 'th-2'), null)
  assert.equal(keptWords('run-a', 'th-1'), null)
  assert.doesNotMatch(CONVERSATION, /^[a-z0-9][a-z0-9._-]*$/i, 'no project can have this id')
  startTry('th-1', 'Hello', newId)
  assert.deepEqual(keptTries('th-2'), [])
})

test('the same words go under the same id, also after the page is loaded again and after other words in between', () => {
  const first = startTry('th-1', 'Hello', newId)
  assert.deepEqual(keptTries('th-1'), [{ text: 'Hello', clientId: first, unclear: 'unknown' }], 'it may have gone from the press on')
  markTry('th-1', first, 'maybe')
  forgetMemory()
  assert.equal(startTry('th-1', 'Hello', newId), first)
  const other = startTry('th-1', 'Hello there', newId)
  assert.notEqual(other, first)
  assert.equal(startTry('th-1', 'Hello', newId), first)
  assert.equal(startTry('th-1', 'Hello there', newId), other)
  assert.notEqual(startTry('th-2', 'Hello', newId), first, 'another conversation')
  markTry('th-1', first, undefined)
  assert.equal(startTry('th-1', 'Hello', newId), first, 'a refusal kept nothing, so its id is still free for these words')
})

test('a try that is in the conversation takes its words with it, and nothing he typed since; the same words later are a new turn', () => {
  keepWords(CONVERSATION, 'th-1', { text: ' Hello ', kind: 'order' })
  const id = startTry('th-1', 'Hello', newId)
  endTry('th-1', 'id-of-nobody')
  assert.equal(keptTries('th-1').length, 1)
  endTry('th-1', id)
  assert.deepEqual([keptWords(CONVERSATION, 'th-1'), keptTries('th-1')], [null, []])
  assert.equal(box.size, 0)
  const again = startTry('th-1', 'Hello', newId)
  assert.notEqual(again, id)
  keepWords(CONVERSATION, 'th-1', { text: 'Something newer', kind: 'order' })
  endTry('th-1', again)
  assert.equal(keptWords(CONVERSATION, 'th-1')?.text, 'Something newer')
})

test('tries that cannot be read are no tries', () => {
  startTry('th-1', 'Hello', newId)
  const [key] = [...box.keys()]
  for (const bad of ['{ broken', '4', 'null', '{}', '[null, 3, {"text":"x"}, {"text":"x","clientId":""}]']) { box.set(key, bad); forgetMemory(); assert.deepEqual(keptTries('th-1'), [], bad) }
})
