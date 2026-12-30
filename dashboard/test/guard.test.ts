// Run: node --test dashboard/test/guard.test.ts   (Node 23.6+ strips the types)
//
// staff-deploy, r2-bind, 29 Dec. The dashboard is bound to 127.0.0.1, so nothing on the
// wifi can connect. What the bind does NOT stop is DNS rebinding: a page on
// rebind.evil.example re-points its own hostname at 127.0.0.1, and the browser then
// sends the attacker's requests to this server as *same-origin* for that hostname.
// Before this test, POST /api/control with Host + Origin rebind.evil.example:7777 and
// Sec-Fetch-Site same-origin reached the route (400 "bad runId", not 403), and
// GET /api/state with that Host returned the whole snapshot (200, 302433 bytes).
// The defence is the Host header: a rebound request carries the attacker's hostname.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isLoopbackHost, refuseUnlessLoopbackHost, refuseUnlessSameOrigin } from '../lib/guard.ts'

const DASH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function req(headers: Record<string, string>, method = 'POST'): Request {
  return new Request('http://127.0.0.1:7777/api/control', { method, headers })
}

const REBOUND = {
  host: 'rebind.evil.example:7777',
  origin: 'http://rebind.evil.example:7777',
  'sec-fetch-site': 'same-origin',
  'content-type': 'application/json',
}

test('loopback hostnames on any port are accepted', () => {
  for (const h of ['localhost:7777', '127.0.0.1:7777', '127.0.0.1:7787', '[::1]:7777', 'LOCALHOST:7777', 'localhost']) {
    assert.equal(isLoopbackHost(h), true, h)
  }
})

test('anything else is refused, including look-alikes and the LAN address', () => {
  for (const h of [
    'rebind.evil.example:7777',
    '10.203.14.20:7777',
    '0.0.0.0:7777',
    'localhost.evil.example:7777',
    '127.0.0.1.nip.io:7777',
    'evil.example',
    'localhost:7777@evil.example',
    '',
  ]) {
    assert.equal(isLoopbackHost(h), false, h)
  }
  assert.equal(isLoopbackHost(null), false)
})

test('a DNS-rebound POST is refused even though the browser calls it same-origin', async () => {
  const r = refuseUnlessSameOrigin(req(REBOUND))
  assert.ok(r, 'rebound request must be refused')
  assert.equal(r.status, 403)
  assert.match(String((await r.json()).error), /host/i)
})

test('the dashboard posting to itself still passes', () => {
  assert.equal(
    refuseUnlessSameOrigin(
      req({ host: 'localhost:7777', origin: 'http://localhost:7777', 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }),
    ),
    null,
  )
  assert.equal(
    refuseUnlessSameOrigin(req({ host: '127.0.0.1:7777', 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' })),
    null,
  )
})

test('a cross-site page is still refused (the old guard, kept)', () => {
  const r = refuseUnlessSameOrigin(
    req({ host: '127.0.0.1:7777', origin: 'https://evil.example', 'sec-fetch-site': 'cross-site', 'content-type': 'application/json' }),
  )
  assert.equal(r?.status, 403)
})

test('a non-JSON body is still refused with 415 (no simple-request CSRF)', () => {
  const r = refuseUnlessSameOrigin(req({ host: 'localhost:7777', 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' }))
  assert.equal(r?.status, 415)
})

test('reads are covered too: a rebound GET is refused, a loopback GET passes', () => {
  assert.equal(refuseUnlessLoopbackHost(req({ host: 'rebind.evil.example:7777' }, 'GET'))?.status, 403)
  assert.equal(refuseUnlessLoopbackHost(req({ host: '10.203.14.20:7777' }, 'GET'))?.status, 403)
  assert.equal(refuseUnlessLoopbackHost(req({ host: 'localhost:7777' }, 'GET')), null)
})

test('wiring: every mutating route calls the guard before reading the body', () => {
  for (const name of ['answer', 'control', 'msg']) {
    const src = fs.readFileSync(path.join(DASH, 'app/api', name, 'route.ts'), 'utf8')
    const g = src.indexOf('refuseUnlessSameOrigin(request)')
    // r2-qafix-cli: the body is now read through readJsonBody (lib/body.ts); either form counts.
    const reads = [src.indexOf('request.json('), src.indexOf('readJsonBody(request)')].filter(i => i >= 0)
    const b = reads.length ? Math.min(...reads) : -1
    assert.ok(g > 0, `${name}: guard not called`)
    assert.ok(b > g, `${name}: body read before the guard`)
  }
})

test('wiring: middleware applies the Host check to every path, with no matcher that skips /api', () => {
  const file = path.join(DASH, 'middleware.ts')
  assert.ok(fs.existsSync(file), 'dashboard/middleware.ts missing')
  const src = fs.readFileSync(file, 'utf8')
  assert.match(src, /refuseUnlessLoopbackHost\(request\)/)
  assert.doesNotMatch(src, /export\s+const\s+config|matcher\s*:/, 'a matcher would let some paths skip the check; none is wanted')
})

test('wiring: both package scripts bind to 127.0.0.1, never all interfaces', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(DASH, 'package.json'), 'utf8'))
  for (const s of ['dev', 'start']) {
    assert.match(pkg.scripts[s], /-H 127\.0\.0\.1\b/, s)
    assert.doesNotMatch(pkg.scripts[s], /0\.0\.0\.0|::/, s)
  }
})
