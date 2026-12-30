/**
 * Reading a write route's JSON body, and the control route's fields.
 * staff-mcp, r2-qafix-cli (qa-r2 G9, G11b).
 *
 * G11b: an oversized body was cut by Next's 10 MB limit, failed to parse, and the
 * route answered 400 "bad runId". Now a body over MAX_BODY is 413, and a body that
 * does not parse is 400 "body is not valid JSON". Nothing a route accepts is near
 * this size: a message is stored at 20,000 characters at most.
 *
 * G9: /api/control set each field with `!!`, so "false" (a string) switched autopilot
 * on and [] paused the run. The control plane takes real booleans only.
 */
export const MAX_BODY = 1024 * 1024

export type BodyResult =
  | { ok: true; body: unknown }
  | { ok: false; status: 400 | 413; error: string }

export async function readJsonBody(request: Request): Promise<BodyResult> {
  const declared = Number(request.headers.get('content-length') ?? '')
  if (Number.isFinite(declared) && declared > MAX_BODY) {
    return { ok: false, status: 413, error: `body too large: ${declared} bytes, the limit is ${MAX_BODY}` }
  }
  let text: string
  try { text = await request.text() } catch {
    return { ok: false, status: 413, error: `body too large or unreadable; the limit is ${MAX_BODY} bytes` }
  }
  if (Buffer.byteLength(text, 'utf8') > MAX_BODY) {
    return { ok: false, status: 413, error: `body too large: over ${MAX_BODY} bytes` }
  }
  try { return { ok: true, body: JSON.parse(text) } } catch {
    return { ok: false, status: 400, error: 'body is not valid JSON' }
  }
}

export type ControlPatch = { autopilot?: boolean; paused?: boolean; stopRequested?: boolean }

// staff-fixapi (qa-r2 G9, rest of the contract): the only fields /api/control takes.
// Anything else is refused by name, so a typo such as "autoPilot" is an error rather
// than a silent no-op, and __proto__ / constructor never reach Object.assign.
const CONTROL_FIELDS = new Set(['runId', 'autopilot', 'paused', 'stopRequested'])

export function parseControlPatch(body: unknown): { ok: true; patch: ControlPatch } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'body must be a JSON object' }
  }
  const b = body as Record<string, unknown>
  for (const key of Object.keys(b)) {
    if (!CONTROL_FIELDS.has(key)) {
      return { ok: false, error: `unknown field ${key}; /api/control takes runId, autopilot, paused, stopRequested` }
    }
  }
  if (typeof b.runId !== 'string') {
    return { ok: false, error: `runId must be a string, not ${JSON.stringify(b.runId ?? null)}` }
  }
  const patch: ControlPatch = {}
  for (const key of ['autopilot', 'paused', 'stopRequested'] as const) {
    if (!Object.hasOwn(b, key)) continue
    const v = b[key]
    if (v !== true && v !== false) {
      return { ok: false, error: `${key} must be true or false (a JSON boolean), not ${JSON.stringify(v)}` }
    }
    patch[key] = v
  }
  return { ok: true, patch }
}

// ---------------------------------------------------------------- /api/msg
// staff-fixapi, r2-qafix-msg (qa-r2 OR1, OR2, OR5).
// OR1: the route only trimmed `to`, so orders to "nobody-here" and to an agent of
// another run were stored. OR2: an order to "rafiul" was stored. OR5: kind "Order"
// became a question with no error. Now: the recipient must be an agent of THAT run,
// never a person, and kind is exactly "order" or "question" (case-sensitive). A body
// with no kind at all is a question, as before; a kind that is sent and wrong is a 400.

// The same list as bin/answer-guard.mjs HUMAN_NAMES. Copied, not imported, so the
// Next build never reaches outside dashboard/; test/fixapi.test.ts holds them equal.
export const HUMAN_NAMES = ['rafiul', 'human', 'owner', 'ceo', 'me'] as const
export const MSG_KINDS = ['order', 'question'] as const
export type MsgKind = (typeof MSG_KINDS)[number]

export type MsgParse =
  | { ok: true; to: string; kind: MsgKind; question: string }
  | { ok: false; error: string }

export function parseMsgBody(body: unknown, agentIds: readonly string[]): MsgParse {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'body must be a JSON object' }
  const b = body as Record<string, unknown>
  if (typeof b.to !== 'string' || !b.to.trim()) return { ok: false, error: 'to is required: an agent id in this run' }
  if (typeof b.question !== 'string' || !b.question.trim()) return { ok: false, error: 'question is required: the text to send' }
  const to = b.to.trim()
  if ((HUMAN_NAMES as readonly string[]).includes(to.toLowerCase())) {
    return { ok: false, error: `${to} is a person, not an agent; messages from the dashboard go to agents only` }
  }
  if (!agentIds.includes(to)) {
    return { ok: false, error: `${to} is not an agent in this run` }
  }
  let kind: MsgKind = 'question'
  if (Object.hasOwn(b, 'kind')) {
    if (!(MSG_KINDS as readonly unknown[]).includes(b.kind)) {
      return { ok: false, error: `kind must be exactly one of ${MSG_KINDS.join(', ')} (lower case), not ${JSON.stringify(b.kind)}` }
    }
    kind = b.kind as MsgKind
  }
  return { ok: true, to, kind, question: b.question }
}
