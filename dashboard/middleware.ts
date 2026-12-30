// Host check on every request: pages, API reads, API writes, _next assets.
// Stops DNS rebinding and LAN access by Host name. See lib/guard.ts for the layers.
// No `config.matcher` on purpose: a matcher is how a path quietly skips the check.
import { refuseUnlessLoopbackHost } from './lib/guard'

export function middleware(request: Request): Response | undefined {
  return refuseUnlessLoopbackHost(request) ?? undefined
}
