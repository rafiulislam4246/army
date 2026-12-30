// /flags shaping. Pure, so test/observe-flags.test.js runs this same file.
//
// Every input is a record the supervisor itself wrote (bin/supervisor-lib.mjs):
//   runs/<run>/supervisor/log.ndjson    one line per tick: { at, issues, high, msg: 'tick' }
//                                       plus loop lines ({ pid, msg }) that carry no count
//   runs/<run>/events.ndjson            its feed lines: "supervisor [kind] who: msg"
//   docs/proposals/<day>-<n>.md         one proposal each, header fields then sections
//   docs/proposals/ledger.ndjson        { type: 'written' | 'ask', id, askId, runId }
//   docs/proposals/held.ndjson          the shared queue over the daily cap of three
//   runs/<askRun>/approvals.json        the ask each proposal waits on
// The supervisor proposes and never applies; nothing here writes.

export interface LogLine { at?: string; msg?: string; issues?: number; high?: number; [k: string]: unknown }
export interface Ev { at: string; kind?: string; agent?: string | null; level?: string; msg: string }
export interface LedgerLine { type?: string; id?: string; askId?: string; runId?: string; day?: string; [k: string]: unknown }
export interface ApprovalLite { id: string; state?: string; answer?: string | null; answeredBy?: string | null; answeredAt?: string | null }
export interface HeldLine { at?: string; state?: string; heldUntil?: string; reason?: string; result?: string; releasedAt?: string; proposal?: { kind?: string; change?: string; saw?: string } }

export interface Scan { at: string | null; issues: number; high: number | null; ticks: number }

/** The count /flags headlines and the sidebar badge should show: issues in the newest tick. */
export function latestScan(log: LogLine[]): Scan | null {
  const ticks = log.filter((l) => l && l.msg === 'tick' && typeof l.issues === 'number')
  const last = ticks[ticks.length - 1]
  if (!last) return null
  return { at: last.at ?? null, issues: last.issues as number, high: typeof last.high === 'number' ? last.high : null, ticks: ticks.length }
}

const SEV_WORD: Record<string, string> = { fail: 'high', warn: 'warning', info: 'note', ok: 'note' }

export interface Caught { at: string; level: string; levelWord: string; kind: string | null; who: string | null; msg: string }

/** The supervisor's own feed lines, newest first. A line by any other agent is not a flag. */
export function parseCaught(events: Ev[]): Caught[] {
  return events
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e && e.agent === 'supervisor' && typeof e.msg === 'string')
    .sort((a, b) => (a.e.at < b.e.at ? 1 : a.e.at > b.e.at ? -1 : b.i - a.i))
    .map(({ e }) => {
      const level = e.level && SEV_WORD[e.level] ? e.level : 'info'
      const m = /^supervisor \[([^\]]+)\] ([^:]+): ([\s\S]*)$/.exec(e.msg)
      return { at: e.at, level, levelWord: SEV_WORD[level], kind: m ? m[1] : null, who: m ? m[2] : null, msg: m ? m[3] : e.msg }
    })
}

export interface Proposal {
  id: string
  file: string
  kind: string | null
  shape: string | null
  day: string | null
  at: string | null
  from: string | null
  fileStatus: string | null
  saw: string | null
  command: string | null
  change: string | null
  proof: string | null
}

function section(md: string, heading: string): string | null {
  const re = new RegExp(`^## ${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm')
  const m = re.exec(md)
  if (!m) return null
  const rest = md.slice(m.index + m[0].length)
  const end = rest.search(/^## /m)
  const body = (end >= 0 ? rest.slice(0, end) : rest).trim()
  return body || null
}

export function parseProposal(file: string, md: string): Proposal {
  const field = (k: string) => (new RegExp(`^${k}: (.*)$`, 'm').exec(md) || [])[1]?.trim() || null
  const base = file.split('/').pop()?.replace(/\.md$/, '') ?? file
  const cmd = section(md, 'The command that showed it')
  return {
    id: field('id') ?? base,
    file,
    kind: field('kind'),
    shape: field('shape'),
    day: field('day'),
    at: field('at'),
    from: field('from'),
    fileStatus: field('status'),
    saw: section(md, 'What it saw'),
    command: cmd ? cmd.replace(/^```\w*\n?/, '').replace(/\n?```$/, '').trim() : null,
    change: section(md, 'Proposed change'),
    proof: section(md, 'What would prove the change worked'),
  }
}

export type AskWord = 'open' | 'approved' | 'rejected' | 'answered' | 'ask missing' | 'no ask filed'

export interface AskState { state: AskWord; askId: string | null; runId: string | null; answer: string | null; by: string | null; at: string | null }

// Same reading as bin/supervisor-lib.mjs `decided`, so the page and the digest agree.
function decided(answer: string | null | undefined): AskWord {
  const s = String(answer || '').trim()
  if (/^(approve|approved|yes)\b/i.test(s)) return 'approved'
  if (/^(reject|rejected|no|deny|denied|declin\w*)\b/i.test(s)) return 'rejected'
  return s ? 'answered' : 'open'
}

export function askState(id: string, ledger: LedgerLine[], approvals: Record<string, ApprovalLite[]>): AskState {
  const asks = ledger.filter((l) => l.type === 'ask' && l.id === id)
  const ask = asks[asks.length - 1]
  if (!ask) return { state: 'no ask filed', askId: null, runId: null, answer: null, by: null, at: null }
  const item = (approvals[ask.runId ?? ''] ?? []).find((i) => i.id === ask.askId)
  if (!item) return { state: 'ask missing', askId: ask.askId ?? null, runId: ask.runId ?? null, answer: null, by: null, at: null }
  return {
    state: item.state === 'open' ? 'open' : decided(item.answer),
    askId: item.id,
    runId: ask.runId ?? null,
    answer: item.answer ?? null,
    by: item.answeredBy ?? null,
    at: item.answeredAt ?? null,
  }
}

export interface HeldRow { at: string | null; state: string; kind: string; heldUntil: string | null; reason: string | null; result: string | null; change: string | null }

export interface FlagsInput {
  runId: string
  log: LogLine[]
  events: Ev[]
  proposals: { file: string; text: string | null }[]
  ledger: LedgerLine[]
  approvals: Record<string, ApprovalLite[]>
  held: HeldLine[]
  digest: { file: string; day: string; today: boolean; text: string | null } | null
}

export interface FlagsView {
  runId: string
  scan: Scan | null
  /** null when the supervisor has never scanned this run: no number, not zero. */
  count: number | null
  caught: Caught[]
  proposals: (Proposal & { ask: AskState })[]
  held: { waiting: HeldRow[]; done: HeldRow[] }
  digest: FlagsInput['digest']
}

const order = (id: string): [string, number] => {
  const m = /^(\d{4}-\d{2}-\d{2})-(\d+)$/.exec(id)
  return m ? [m[1], Number(m[2])] : [id, 0]
}

export function flagsView(input: FlagsInput): FlagsView {
  const scan = latestScan(input.log)
  const proposals = input.proposals
    .filter((p) => typeof p.text === 'string')
    .map((p) => {
      const parsed = parseProposal(p.file, p.text as string)
      return { ...parsed, ask: askState(parsed.id, input.ledger, input.approvals) }
    })
    .sort((a, b) => {
      const [da, na] = order(a.id)
      const [db, nb] = order(b.id)
      return da === db ? nb - na : da < db ? 1 : -1
    })
  const held: HeldRow[] = input.held.map((h) => ({
    at: h.at ?? null,
    state: h.state ?? 'unknown',
    kind: h.proposal?.kind ?? 'unknown kind',
    heldUntil: h.heldUntil ?? null,
    reason: h.reason ?? null,
    result: h.result ?? null,
    change: h.proposal?.change ?? null,
  }))
  return {
    runId: input.runId,
    scan,
    count: scan ? scan.issues : null,
    caught: parseCaught(input.events),
    proposals,
    held: { waiting: held.filter((h) => h.state === 'held'), done: held.filter((h) => h.state !== 'held') },
    digest: input.digest,
  }
}
