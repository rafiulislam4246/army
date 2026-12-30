// Request guard for the dashboard. Runs in the Node route handlers and in
// middleware.ts (edge), so it imports nothing: plain Request in, plain Response out.
//
// Three layers, outermost first:
//
// 1. The bind. package.json starts the server with -H 127.0.0.1, so nothing on the
//    wifi can open a connection at all (29 Dec: before the bind, curl to the LAN IP
//    returned 200).
//
// 2. The Host check (refuseUnlessLoopbackHost, every path, via middleware.ts).
//    What it stops: DNS rebinding. A page on rebind.evil.example re-points its own
//    hostname at 127.0.0.1; the browser then treats its requests to this server as
//    same-origin for that hostname, so Sec-Fetch-Site says "same-origin" and layer 3
//    alone lets them through. The Host header still carries the attacker's hostname,
//    and a page cannot change it. Also refuses the LAN address as a Host, so if the
//    server is ever started on 0.0.0.0 by hand, a LAN visitor is still refused.
//
// 3. The same-origin check (refuseUnlessSameOrigin, the mutating routes).
//    What it stops: a page on another site, open in Rafiul's browser, POSTing to
//    localhost:7777 (qa-gates 1g, 2k, 5c). Browsers send Sec-Fetch-Site and Origin and
//    a page cannot forge them; a cross-site JSON body also needs a CORS preflight the
//    server never grants.
//
// What none of this stops: a local process (an agent with a shell, curl) can set any
// header it likes, so it can still pass. There is no authentication here. Do not
// describe this as anything more than a network and cross-site guard. Once the
// dashboard is reachable from anywhere but this machine, real auth is required
// (architecture.md, M13).

const ALLOWED_ORIGINS = new Set(['http://localhost:7777', 'http://127.0.0.1:7777'])
const LOOPBACK_NAMES = new Set(['localhost', '127.0.0.1', '[::1]'])

/** True only for localhost / 127.0.0.1 / [::1], with or without a port. */
export function isLoopbackHost(host: string | null): boolean {
  if (!host) return false
  const m = /^(\[[0-9a-f:]+\]|[^:\[\]]+)(?::(\d{1,5}))?$/i.exec(host.trim())
  if (!m) return false
  return LOOPBACK_NAMES.has(m[1].toLowerCase())
}

export function refuseUnlessLoopbackHost(request: Request): Response | null {
  if (isLoopbackHost(request.headers.get('host'))) return null
  return Response.json(
    { error: 'refused: Host is not localhost or 127.0.0.1 (DNS rebinding or LAN access)' },
    { status: 403 },
  )
}

export function refuseUnlessSameOrigin(request: Request): Response | null {
  const ct = (request.headers.get('content-type') || '').toLowerCase()
  if (!ct.startsWith('application/json')) {
    return Response.json({ error: 'content-type must be application/json' }, { status: 415 })
  }
  // Checked here as well as in middleware.ts, so a mutating route is never one
  // config change away from losing it.
  const badHost = refuseUnlessLoopbackHost(request)
  if (badHost) return badHost
  const site = (request.headers.get('sec-fetch-site') || '').toLowerCase()
  const origin = request.headers.get('origin')
  const okSite = site === 'same-origin' || site === 'none'
  const okOrigin = origin !== null && ALLOWED_ORIGINS.has(origin)
  if (!okSite && !okOrigin) {
    return Response.json(
      { error: 'refused: not a same-origin request from the dashboard' },
      { status: 403 },
    )
  }
  return null
}
