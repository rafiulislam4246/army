// Defensive reading of approvals.json. Client-safe, pure.
//
// The file is written by the CLI and can also be hand-edited or corrupted (qa-gates
// S1-S8). Nothing here may throw, and nothing may make a pending approval vanish:
// a field of the wrong type is coerced, never dropped, and options that cannot be
// read fall back to the safe "Hold for Rafiul", never to Approve.

import type { ApprovalItem } from './types'

export const SAFE_OPTION = 'Hold for Rafiul'
/** Longest question/detail the snapshot carries; the rest stays in the file. */
export const TEXT_CAP = 20000

/** Fields the dashboard adds or reads beyond lib/types.ts's ApprovalItem. */
export type NormalApproval = ApprovalItem & {
  kind?: string
  round?: number
  /** The options field was missing or not a list of strings. */
  optionsMalformed?: boolean
  /** Characters in the original question/detail, when they were capped. */
  questionLength?: number
  detailLength?: number
}

function text(v: unknown): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  try { return JSON.stringify(v) } catch { return '[unreadable value]' }
}

export function normaliseOptions(v: unknown): { options: string[]; malformed: boolean } {
  if (Array.isArray(v)) {
    const opts = v
      .map((o) => (typeof o === 'string' ? o : typeof o === 'number' ? String(o) : ''))
      .map((o) => o.trim())
      .filter(Boolean)
    if (opts.length > 0) return { options: Array.from(new Set(opts)), malformed: false }
  }
  return { options: [SAFE_OPTION], malformed: true }
}

/** `state` compared without case or padding: "Open" is open, as ask:wait treats it. */
export function isOpenState(v: unknown): boolean {
  return typeof v === 'string' && v.trim().toLowerCase() === 'open'
}

export function normaliseApproval(raw: unknown, index: number): NormalApproval {
  const r = (raw && typeof raw === 'object' ? raw : { question: raw }) as Record<string, unknown>
  const q = text(r.question) || '(no question in the file)'
  const d = text(r.detail)
  const { options, malformed } = normaliseOptions(r.options)
  const state: ApprovalItem['state'] = isOpenState(r.state)
    ? 'open'
    : typeof r.state === 'string' && r.state.trim().toLowerCase() === 'answered' ? 'answered'
    // Unknown or missing state: treat as open, so it is seen rather than lost.
    : r.answeredAt || r.answer ? 'answered' : 'open'
  const out: NormalApproval = {
    id: text(r.id) || `unnamed-${index}`,
    at: text(r.at),
    agent: r.agent == null ? null : text(r.agent),
    question: q.length > TEXT_CAP ? q.slice(0, TEXT_CAP) : q,
    detail: d.length > TEXT_CAP ? d.slice(0, TEXT_CAP) : d,
    options,
    tags: text(r.tags),
    // Fail safe: anything but a real `false` is treated as a hard gate.
    risky: r.risky !== false,
    state,
    answer: r.answer == null ? null : text(r.answer),
    answeredBy: r.answeredBy == null ? null : text(r.answeredBy),
    answeredAt: r.answeredAt == null ? null : text(r.answeredAt),
  }
  // Normalising twice (server snapshot, then the board) must not lose these flags.
  if (malformed || r.optionsMalformed === true) out.optionsMalformed = true
  const ql = Math.max(q.length, typeof r.questionLength === 'number' ? r.questionLength : 0)
  const dl = Math.max(d.length, typeof r.detailLength === 'number' ? r.detailLength : 0)
  if (ql > TEXT_CAP) out.questionLength = ql
  if (dl > TEXT_CAP) out.detailLength = dl
  if (typeof r.kind === 'string') out.kind = r.kind
  if (typeof r.round === 'number') out.round = r.round
  return out
}

export interface ApprovalsRead {
  items: NormalApproval[]
  /** Set when the file exists but could not be read as { items: [...] }. */
  error: string | null
  /** For an unreadable file: how many `"state": "open"` appear in the raw text. A floor, not a count. */
  openAtLeast: number
}

/** Parse the raw text of approvals.json. Missing file -> empty and no error. */
export function readApprovalsText(raw: string | null): ApprovalsRead {
  if (raw === null) return { items: [], error: null, openAtLeast: 0 }
  const floor = (raw.match(/"state"\s*:\s*"open"/gi) || []).length
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (e) {
    return { items: [], error: `not valid JSON (${e instanceof Error ? e.message.slice(0, 80) : 'parse error'})`, openAtLeast: floor }
  }
  const items = (parsed as { items?: unknown } | null)?.items
  if (!Array.isArray(items)) {
    // An object of items is still readable: take its values rather than lose them.
    if (items && typeof items === 'object') {
      return {
        items: Object.values(items as Record<string, unknown>).map(normaliseApproval),
        error: '"items" is an object, not a list; read its values',
        openAtLeast: floor,
      }
    }
    return { items: [], error: '"items" is missing or not a list', openAtLeast: floor }
  }
  return { items: items.map(normaliseApproval), error: null, openAtLeast: floor }
}
