// M6 — `army train`. test-plan.md M6.1–M6.6, plus resume showing the training.
// M6.7 (hiring pastes TRAINING.md) depends on T1.4 and is not covered here.
//
// Run: node --test test/train.test.js

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox, realTreeSnapshot } from './helpers.mjs'

let sb
let realBefore
before(() => { realBefore = realTreeSnapshot(); sb = sandbox() })
after(() => {
  sb.cleanup()
  assert.deepEqual(realTreeSnapshot(), realBefore, 'tests touched the real roles/ or created a real test run')
})

const file = (role) => path.join(sb.root, 'roles', role, 'TRAINING.md')

test('M6.1 two --note calls give two numbered, dated lessons', () => {
  const a = sb.run('train', 'accountant', '--note', 'Never estimate a cost and call it measured.')
  assert.equal(a.code, 0, a.err)
  assert.match(a.out, /accountant: lesson 1 saved/)
  const b = sb.run('train', 'accountant', '--note', 'Quote the month every figure was measured in.')
  assert.equal(b.code, 0, b.err)
  assert.match(b.out, /accountant: lesson 2 saved/)

  const body = fs.readFileSync(file('accountant'), 'utf8')
  const today = new Date().toISOString().slice(0, 10)
  assert.match(body, /^# Training — accountant/)
  assert.match(body, new RegExp(`^## 1\\. ${today}\\n\\nNever estimate a cost and call it measured\\.$`, 'm'))
  assert.match(body, new RegExp(`^## 2\\. ${today}\\n\\nQuote the month every figure was measured in\\.$`, 'm'))
  assert.ok(body.indexOf('Never estimate') < body.indexOf('Quote the month'), 'newest last')
})

test('M6.2 bare words with no --note are saved', () => {
  const r = sb.run('train', 'scout', 'Check', 'the', 'Downloads', 'folder', 'first.')
  assert.equal(r.code, 0, r.err)
  assert.match(fs.readFileSync(file('scout'), 'utf8'), /^Check the Downloads folder first\.$/m)
})

test('role names are slugged, so "Tech Head" and tech-head are one file', () => {
  const r = sb.run('train', 'Tech Head', '--note', 'Rerun the check yourself.')
  assert.equal(r.code, 0, r.err)
  assert.ok(fs.existsSync(file('tech-head')))
})

test('M6.3 --list on an untaught role says so and exits 0', () => {
  const r = sb.run('train', 'nobody-taught-me', '--list')
  assert.equal(r.code, 0, r.err)
  assert.match(r.out, /nobody-taught-me: nothing taught yet\./)
  assert.ok(!fs.existsSync(file('nobody-taught-me')), '--list must not create the file')
})

test('--list on a taught role prints the lessons', () => {
  const r = sb.run('train', 'accountant', '--list')
  assert.equal(r.code, 0, r.err)
  assert.match(r.out, /Never estimate a cost/)
  assert.match(r.out, /Quote the month/)
})

test('M6.4 --forget 1 removes that lesson and keeps the order of the rest', () => {
  sb.run('train', 'forgetter', '--note', 'lesson alpha')
  sb.run('train', 'forgetter', '--note', 'lesson bravo')
  sb.run('train', 'forgetter', '--note', 'lesson charlie')
  const r = sb.run('train', 'forgetter', '--forget', '1')
  assert.equal(r.code, 0, r.err)
  assert.match(r.out, /forgetter: forgot #1/)
  const body = fs.readFileSync(file('forgetter'), 'utf8')
  assert.ok(!body.includes('lesson alpha'))
  assert.ok(body.includes('lesson bravo') && body.includes('lesson charlie'))
  assert.ok(body.indexOf('lesson bravo') < body.indexOf('lesson charlie'))
  assert.match(body, /^# Training — forgetter/, 'the header survives a forget')
})

test('after a forget, the next lesson does not reuse a number already on file', () => {
  // forgetter now holds the lessons numbered 2 and 3. A new one must not be "## 3."
  // again: --list would then show two lessons labelled 3, and the label would no
  // longer tell Rafiul which one --forget removes.
  const r = sb.run('train', 'forgetter', '--note', 'lesson delta')
  assert.equal(r.code, 0, r.err)
  const labels = [...fs.readFileSync(file('forgetter'), 'utf8').matchAll(/^## (\d+)\./gm)].map(m => m[1])
  assert.equal(new Set(labels).size, labels.length, `duplicate lesson labels: ${labels.join(', ')}`)
})

test('M6.5 --forget 99 is refused and states the valid range', () => {
  const before = fs.readFileSync(file('accountant'), 'utf8')
  const r = sb.run('train', 'accountant', '--forget', '99')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /--forget <n> must be 1\.\.2/)
  assert.equal(fs.readFileSync(file('accountant'), 'utf8'), before, 'a refused forget must not change the file')
})

test('--forget 0, a negative and a non-number are all refused', () => {
  for (const bad of ['0', '-1', 'two', '1.5']) {
    const r = sb.run('train', 'accountant', '--forget', bad)
    assert.notEqual(r.code, 0, `--forget ${bad} was accepted`)
    assert.match(r.err, /must be 1\.\.2/)
  }
})

test('--forget on an untaught role is refused', () => {
  const r = sb.run('train', 'ghost-role', '--forget', '1')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /nothing taught yet, so nothing to forget/)
})

test('M6.6 an empty note is refused and prints usage', () => {
  for (const argv of [['train', 'accountant', '--note', ''], ['train', 'accountant', '--note', '   '], ['train', 'accountant']]) {
    const r = sb.run(...argv)
    assert.notEqual(r.code, 0, `${JSON.stringify(argv)} was accepted`)
    assert.match(r.err, /say what to teach: army train <role> --note/)
    assert.match(r.err, /--list/)
    assert.match(r.err, /--forget <n>/)
  }
  const labels = fs.readFileSync(file('accountant'), 'utf8').match(/^## /gm)
  assert.equal(labels.length, 2, 'an empty note must not add a lesson')
})

test('train with no role at all is refused', () => {
  const r = sb.run('train', '--note', 'orphan lesson')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /name the role or the employee/)
})

test('resume shows what the role and the agent were taught', () => {
  const runId = sb.newRun()
  sb.run('train', 'staff', '--note', 'Staff lesson: watch the test fail first.')
  sb.run('train', 'staff-a', '--note', 'Agent lesson: staff-a commits last.')
  const r = sb.run('resume', '--run', runId, '--agent', 'staff-a')
  assert.equal(r.code, 0, r.err)
  assert.match(r.out, /## What Rafiul has taught this role — standing orders/)
  assert.match(r.out, /Staff lesson: watch the test fail first\./)
  assert.match(r.out, /Agent lesson: staff-a commits last\./)
})
