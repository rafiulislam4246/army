// r2-qafix-m6 (staff-fixcost): the root suite (`node --test test/*.test.js`) never ran
// dashboard/test/*.test.ts, so a broken dashboard test stayed invisible to it. This
// file runs that suite as one child process and fails if any of it fails.
//
// No double run and no recursion: the root glob matches only test/*.test.js, the
// child is given only the dashboard/test/*.test.ts paths, resolved here in JS, and
// NODE_TEST_CONTEXT is removed from the child's environment so it reports in full
// instead of streaming into this runner.
//
// Run: node --test test/dashboard-suite.test.js

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { REPO } from './helpers.mjs'

const DIR = path.join(REPO, 'dashboard', 'test')
const files = fs.existsSync(DIR)
  ? fs.readdirSync(DIR).filter(f => f.endsWith('.test.ts')).sort().map(f => path.join('dashboard', 'test', f))
  : []

test('dashboard/test/*.test.ts all pass when run from the repo root', () => {
  // A suite that finds nothing to run would pass while proving nothing.
  assert.ok(files.length > 0, `no *.test.ts files found in ${DIR}`)
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'NODE_TEST_CONTEXT'))
  const r = spawnSync(process.execPath, ['--test', ...files], { cwd: REPO, encoding: 'utf8', env, timeout: 300000 })
  const out = `${r.stdout || ''}${r.stderr || ''}`
  const num = (k) => Number((out.match(new RegExp(`ℹ ${k} (\\d+)`)) || [])[1] ?? NaN)
  const tests = num('tests')
  const fail = num('fail')
  const failing = out.split('\n').filter(l => /^✖ /.test(l)).slice(0, 20).join('\n')
  console.log(`# dashboard suite: ${files.length} files, tests ${tests}, pass ${num('pass')}, fail ${fail}, exit ${r.status}`)
  assert.ok(tests > 0, `the dashboard suite ran no tests (exit ${r.status}):\n${out.slice(-2000)}`)
  assert.equal(fail, 0, `dashboard tests failed:\n${failing || out.slice(-2000)}`)
  assert.equal(r.status, 0, `node --test exited ${r.status}:\n${out.slice(-2000)}`)
})
