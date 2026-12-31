// docs/MISTAKES.md row 32: an answer sent as a new message left the question open for 47
// minutes. A new message to somebody waiting for your answer now says which it is.
//
// Run: node --test test/mistake-32.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { sandbox } from './helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const sb = sandbox()
after(() => sb.cleanup())
const msg = (id, from, to, text, ...more) => sb.run('msg', '--run', id, '--from', from, '--to', to, '--question', text, ...more)
const items = (id) => sb.readRun(id, 'messages.json').items

test('row 32: messages with nothing waiting between the two are taken as before', () => {
  const id = sb.newRun()
  assert.equal(msg(id, 'th-test', 'staff-a', 'Which test fails?').code, 0)
  assert.equal(msg(id, 'th-test', 'staff-a', 'And is the build green?').code, 0, 'the one who asked may ask again')
})

test('row 32: a separate question goes through with --new, and the first stays open', () => {
  const id = sb.newRun()
  const q = msg(id, 'th-test', 'staff-a', 'Which test fails?').out.trim()
  const r = msg(id, 'staff-a', 'th-test', 'May I rename the file?', '--new')
  assert.equal(r.code, 0, r.err)
  assert.deepEqual(items(id).map(m => m.state), ['open', 'open'])
  assert.equal(items(id)[0].id, q)
})

test('row 32: an answer sent as a new message is refused, and each printed command puts it right', () => {
  const id = sb.newRun()
  const q = msg(id, 'th-test', 'staff-a', 'Do we recall the staffing agent?').out.trim()
  for (const kind of ['order', 'question']) {
    const r = msg(id, 'staff-a', 'th-test', 'Answer to your question: yes.', '--kind', kind)
    assert.equal(r.code, 1, `taken as ${kind}`)
    assert.match(r.err, new RegExp(`msg --run ${id} --from staff-a --answers ${q} --answer`))
    assert.match(r.err, /--new/)
    assert.match(r.err, /Do we recall the staffing agent/)
  }
  assert.equal(items(id).length, 1, 'something was written')
  assert.equal(sb.run('msg', '--run', id, '--from', 'staff-a', '--answers', q, '--answer', 'Yes.').code, 0)
  assert.equal(items(id)[0].state, 'answered')
  assert.equal(msg(id, 'staff-a', 'th-test', 'Next one?').code, 0)
})

test('row 32: army help shows --new', () => {
  assert.match(sb.run('help').out, /msg --run <id> --from <agentId> --to <agentId>[^\n]*--new/)
})
