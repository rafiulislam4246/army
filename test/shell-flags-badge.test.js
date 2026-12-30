// staff-drill — the sidebar's Flags badge and the /flags page use one rule.
//
// Run: node --test test/shell-flags-badge.test.js
//
// The badge reads /api/flags (dashboard/app/api/flags/route.ts) -> scan.issues.
// /flags headlines latestScan() from dashboard/components/sections/flags/shape.ts:
// issues in the newest line with msg 'tick'. A loop restart appends a line with no
// count; if the route read "the last line" the badge would vanish while /flags still
// showed a number. These tests fail if the route stops using latestScan.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { latestScan } from '../dashboard/components/sections/flags/shape.ts'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const route = fs.readFileSync(path.join(root, 'dashboard/app/api/flags/route.ts'), 'utf8')

test('the flags route imports latestScan from the /flags shape module', () => {
  assert.match(route, /import\s*\{[^}]*\blatestScan\b[^}]*\}\s*from\s*'@\/components\/sections\/flags\/shape'/)
})

test('the scan the route returns is latestScan(log), not the last log line', () => {
  assert.match(route, /scan:\s*latestScan\(log\)/)
  assert.doesNotMatch(route, /log\[log\.length - 1\]/)
})

test('a loop line after the newest tick keeps the count the badge shows', () => {
  const log = [
    { at: 't1', msg: 'tick', issues: 4, high: 1 },
    { at: 't2', pid: 7, msg: 'supervisor loop took over from stale loop 3' },
  ]
  assert.equal(latestScan(log)?.issues, 4)
})
