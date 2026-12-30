// Run: node --test dashboard/test/character.test.ts
// r3-avatar: the shared office character's pose table. The pixel-level proof that a
// typing card and a stuck card render differently is the browser check recorded in the
// run (shots/cards-two.png and the image hashes); this file pins the data both the
// office and the card draw from, so a pose cannot quietly collapse into another.
import test from 'node:test'
import assert from 'node:assert/strict'
import { CARD_POSE, POSE_WORD, avatarKey, hash, shirt, tones, type CardPose } from '../components/character/pose.ts'
import { restPose } from '../lib/office/movement.ts'
import { MATERIAL } from '../lib/office/palette.ts'

const C = { ink: '#110229', brand: '#5b0dd5', brandBright: '#b69cff', warm: '#efe9fd' }
const NOW = Date.parse('2026-12-29T12:00:00Z')
const fresh = new Date(NOW - 60_000).toISOString()

test('every office rest pose has a card pose and a word', () => {
  const states = ['idle', 'working', 'verifying', 'blocked', 'waiting', 'done', 'failed'] as const
  for (const s of states) {
    const p = restPose({ state: s, lastBeat: fresh }, NOW)
    assert.ok(CARD_POSE[p], `no card pose for ${s} -> ${p}`)
    assert.ok(POSE_WORD[p], `no word for ${p}`)
  }
  assert.equal(restPose({ state: 'working', lastBeat: new Date(NOW - 30 * 60_000).toISOString() }, NOW), 'quiet')
})

test('typing is typing: hands on the keys, screen lit', () => {
  const t = CARD_POSE.typing
  assert.equal(t.body, 'seated')
  assert.equal(t.typing, true)
  assert.equal(t.screen, 'lit')
})

test('stuck is not typing: hands off the keys, a hand on the head, head down, screen dark', () => {
  const s = CARD_POSE.stuck
  assert.equal(s.typing, false)
  assert.notEqual(s.screen, 'lit')
  assert.ok(s.arms, 'stuck has its own arm pose')
  assert.ok(Math.min(s.arms![0][0], s.arms![1][0]) < -2.5, 'one arm raised to the head')
  assert.ok((s.head?.[0] ?? 0) > 0.2, 'head tilted down')
  assert.notDeepEqual(s, CARD_POSE.typing)
})

test('no two card poses are the same picture', () => {
  const keys = Object.keys(CARD_POSE) as CardPose[]
  const seen = new Map<string, CardPose>()
  for (const k of keys) {
    const sig = JSON.stringify(CARD_POSE[k])
    assert.ok(!seen.has(sig), `${k} draws the same as ${seen.get(sig)}`)
    seen.set(sig, k)
  }
  assert.equal(seen.size, 10)   // + finished (Rafiul 29 Dec 07:29)
})

test('Rafiul is a person, visibly not a worker', () => {
  const r = CARD_POSE.rafiul
  assert.equal(r.ceo, true)
  assert.equal(r.stand, 'behind-ceo-desk')
  for (const k of Object.keys(CARD_POSE) as CardPose[]) if (k !== 'rafiul') assert.ok(!CARD_POSE[k].ceo, `${k} must not be drawn as Rafiul`)
})

test('shirt by role is the office rule, and skin/hair are stable per id', () => {
  assert.equal(shirt('manager', C), C.ink)
  assert.equal(shirt('commander', C), C.ink)
  assert.equal(shirt('tech-head', C), C.brand)
  assert.equal(shirt('qa', C), C.warm)
  assert.equal(shirt('staff', C), C.brandBright)
  const a = tones('staff-avatar', MATERIAL.skin, MATERIAL.hair)
  assert.deepEqual(a, tones('staff-avatar', MATERIAL.skin, MATERIAL.hair))
  assert.equal(a.skin, MATERIAL.skin[hash('staff-avatar') % MATERIAL.skin.length])
  assert.equal(a.hair, MATERIAL.hair[(hash('staff-avatar') >> 3) % MATERIAL.hair.length])
})

test('the render key changes with the pose, so typing and stuck never share an image', () => {
  const base = { shirt: C.brandBright, skin: MATERIAL.skin[0], hair: MATERIAL.hair[0] }
  assert.notEqual(avatarKey({ ...base, pose: 'typing' }), avatarKey({ ...base, pose: 'stuck' }))
  assert.equal(avatarKey({ ...base, pose: 'typing' }), avatarKey({ ...base, pose: 'typing' }))
})

// Rafiul, 29 Dec 07:29: a finished person stays in the chair, so the office is not empty.
test('done is seated at the desk: hands resting, laptop shut, the word "finished"; away keeps meaning away', () => {
  const f = CARD_POSE.finished
  assert.equal(f.body, 'seated')
  assert.equal(f.typing, false)
  assert.equal(f.screen, 'closed')
  assert.ok(f.arms, 'hands placed, not the idle lap pose')
  assert.notDeepEqual(f, CARD_POSE.seated)
  assert.notDeepEqual(f, CARD_POSE.quiet)
  assert.equal(POSE_WORD.finished, 'finished')
  assert.equal(POSE_WORD.away, 'away from the desk')
  assert.equal(CARD_POSE.away.body, 'standing')
})
