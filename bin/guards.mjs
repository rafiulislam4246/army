// r5 guards (staff-guards, run 2026-12-29-army-the-guards-close-what-is-open-count).
// Pure helpers for the five refusals in bin/army.mjs. No file I/O here: army.mjs
// reads the stores and passes them in, so every rule is testable on plain objects.

import { isHumanName, normIdentity, HUMAN_NAMES } from './answer-guard.mjs'

// The supervisor is a program, not a person: one fixed id and one fixed display name, on
// every run. staff-super also shows as "Supervisor", so the watcher's name differs.
export const SUPERVISOR_ID = 'supervisor'
export const SUPERVISOR_NAME = 'Supervisor (watcher)'

// ---- s-ids: does this text read as Rafiul --------------------------------------------
// The one test for every id, name and "assigned by" that puts a person on a run or in
// company.json. It compares what a reader sees, not the letters typed.
//
// It answers in this order:
//   1. Accents are dropped and a few Latin letters mapped (ł is l). After that a name is
//      ASCII, Bangla and punctuation; any other letter or symbol is refused as unreadable, so
//      there is no list of look-alike alphabets to keep up.
//   2. Bangla is turned into the Latin letters it sounds like, so one rule reads both.
//   3. Letters that look the same are folded together: capital i, l, 1, ! and | are one
//      letter; so are 4, @ and a, 0 and o, v and u. Repeated letters count once.
//      Punctuation that is not ASCII may stand for that letter too (\u00a1, the Bangla danda), so
//      such a text is read twice: with the sign as a gap, and with it as an i. Dashes, quotes,
//      dots in the middle and the ellipsis are gaps only.
//   4. His name anywhere in what is left, across spaces and punctuation, or a word such as
//      "owner" or "CEO" standing alone.
//
// What it does not catch: his name backwards, with a letter missing or swapped (Raful,
// Rafuil), a nickname, a description ("the man who owns this"), or a job title that mentions
// him. A list of those would never be complete. It does refuse some other real people whose
// names contain his: Rafiul Haque, Rafi Ul Haque.
const LATIN = { 'ł': 'l', 'ø': 'o', 'đ': 'd', 'ð': 'd', 'ħ': 'h', 'ı': 'i', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'þ': 'th' }
const BANGLA = {
  'র': 'r', 'ড': 'd', 'ঢ': 'd', 'ফ': 'f', 'ল': 'l', 'য': 'y', 'হ': 'h', 'ক': 'k', 'আ': 'a', 'া': 'a', 'অ': 'o',
  'ই': 'i', 'ঈ': 'i', 'ি': 'i', 'ী': 'i', 'উ': 'u', 'ঊ': 'u', 'ু': 'u', 'ূ': 'u', 'এ': 'e', 'ে': 'e', 'ও': 'o', 'ো': 'o', '্': '', '়': '',
}
// The words of HUMAN_NAMES as they are written in Bangla.
const HUMAN_BANGLA = ['সিইও', 'মালিক', 'ওনার', 'মানুষ', 'আমি']
const LOOKS = { l: 'i', 1: 'i', '!': 'i', '|': 'i', 4: 'a', '@': 'a', 0: 'o', v: 'u' }
const shape = (t) => [...t].map(ch => LOOKS[ch] ?? ch).join('')
const letters = (t) => t.replace(/[^a-z0-9]+/g, '')
const once = (t) => t.replace(/(.)\1+/g, '$1')
const HUMAN_SHAPES = new Set(HUMAN_NAMES.map(n => letters(shape(n))))

export function readsAsRafiul(text) {
  return reads(text) || reads(String(text ?? '').replace(/(?![\x00-\x7f\u00b7\u2022\u2026\u2027])\p{Po}/gu, '|'))
}
function reads(text) {
  let t = String(text ?? '').normalize('NFKD').replace(/[\p{Cf}\p{Cc}]/gu, '').toLowerCase()
  t = [...t.replace(/[\u0300-\u036f]/g, '')].map(ch => LATIN[ch] ?? ch).join('').normalize('NFC')
  if (/[^\x00-\x7f\u0980-\u09ff\p{P}\p{Z}]/u.test(t)) return 'unreadable'
  if (HUMAN_BANGLA.some(w => t.replace(/[\p{P}\p{Z}\s]/gu, '') === w.normalize('NFKD'))) return 'him'
  const bangla = /[\u0980-\u09ff]/.test(t)
  // An unmapped Bangla letter becomes x, so the letters either side of it do not meet.
  t = [...t].map(ch => BANGLA[ch] ?? (/[\u0980-\u09ff]/.test(ch) ? 'x' : ch)).join('')
  // Rafiullah is another name, not his with something after it.
  // So is "Rafi" with an ordinary word after it: the l of Luis is not a second i, the v of Vince
  // is not a u, and in the word UI the i is not an l (in some typefaces it does look like one).
  const plain = t.replace(/(?<![a-z0-9])(?:ra?fi[\s-]?)?ull?ah(?![a-z0-9])/g, ' ')
    .replace(/(?<=i[^a-z0-9|!@]+)(?:[ly](?!u+[l1|!](?![a-z0-9]))|e|v(?=[il][a-z]*[a-hj-km-z]))(?=[a-z])/g, 'x')
    .replace(/(?<=[a-z]{3}[^a-z0-9|!@]+)ui(?![a-z0-9|!@])/g, 'x')
  for (const v of [shape(plain), shape(plain.replace(/[!|@]/g, ''))]) if (HUMAN_SHAPES.has(letters(v.replace(/^[^a-z0-9]*the[^a-z0-9]+/, ''))) || HUMAN_SHAPES.has(letters(v).replace(/^the(?!me$)/, ''))) return 'him'
  const words = shape(plain).split(/[^a-z0-9]+/).filter(Boolean)
  if (once(words.join('')).includes('rafiui')) return 'him'
  // Other ways to write the same name (Rofiul, Rafeul, Raphiul) count from the start of a
  // word only, or "Typography UI" would be one. In Bangla the words are often run together.
  const LOOSE = /^r[ao]?(?:f|ph)[iey]+ui/
  for (let i = 0; i < words.length; i++) {
    const from = once(words.slice(i).join(''))
    if (LOOSE.test(from) || (bangla && [...from].some((_, k) => LOOSE.test(from.slice(k))))) return 'him'
  }
  return null
}

// The refusal for one field of a person, or null. `what` names the field: id, name,
// assigned by. Nothing given is fine here; who needs a value asks for it elsewhere.
export function personRefusal(what, value) {
  if (value === undefined || value === null || value === '') return null
  const shown = JSON.stringify(value)
  if (typeof value !== 'string') return `the ${what} ${shown} is refused: it is not text.`
  const lead = { 'assigned by': 'assigned by (--assigned-by)', head: 'the head (--reports-to)' }[what] || `the ${what}`
  const why = readsAsRafiul(value)
  if (!why && !/[\p{L}\p{N}]/u.test(value)) return `${lead} ${shown} is refused: it has no letter or number in it, so nobody could tell who it is.`
  if (!why) return null
  if (why === 'unreadable') return `${lead} ${shown} is refused: it has letters or signs that are neither plain nor Bangla, so it could be a look-alike that reads as Rafiul. Write it in plain or Bangla letters.`
  return `${lead} ${shown} is refused: it reads as Rafiul, and he is never an agent or an employee record, and nothing on the CLI ever acts as Rafiul. Name the person by their job.`
}
// ---- end s-ids -----------------------------------------------------------------------

// A message or ask is open until something closes it. qa-r5 P12: it is open unless it
// carries an answered/closed marker as `reply` writes it (state 'answered' and an
// answeredAt), in any spelling. state null, 'OPEN' or anything else counts as open.
const CLOSED_STATES = new Set(['answered', 'closed'])
export function isOpen(item) {
  if (!item || typeof item !== 'object') return false
  if (item.answeredAt) return false
  return !CLOSED_STATES.has(normIdentity(item.state))
}

export function minutesSince(iso, now = Date.now()) {
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return null
  return Math.max(0, Math.floor((now - t) / 60000))
}

export function fmtAge(min) {
  if (min === null || min === undefined) return 'unknown age'
  if (min < 60) return `${min} min`
  return `${Math.floor(min / 60)}h ${min % 60}m`
}

const byAt = (x, y) => String(x.at || '').localeCompare(String(y.at || ''))

// ---- r5-guard-done ------------------------------------------------------------------
export function openFromRafiul(items) {
  return (items || []).filter(x => x && isHumanName(x.from) && isOpen(x)).sort(byAt)   // qa-r5 P12: the shared normaliser
}
export function openLine(x, now = Date.now()) {
  const q = String(x.question || '').replace(/\s+/g, ' ')
  const m = minutesSince(x.at, now)
  return `${x.id}  ${x.kind || 'item'} to ${x.to || '-'}, open ${m === null ? 'for an unknown time' : `${m} min`}: "${q.length > 80 ? `${q.slice(0, 80)}...` : q}"`
}

// ---- row 30, s-sup-questions, s-sup-orders: what has waited too long for an answer -------
// Anything from Rafiul is shown after 5 minutes, as the supervisor flags it. An order between
// agents is shown after 15: replaying old runs, most are answered inside that, by an agent that
// was at work on them. An order from Rafiul holds up new work after 10.
export const NOTICE_MINUTES = 5
export const AGENT_NOTICE_MINUTES = 15
export const ORDER_HOLD_MINUTES = 10

// An item whose date nobody can read has waited too long: better shown once too often than never.
const waited = (m, now) => minutesSince(m.at, now) ?? Infinity
const waitedText = (m, now) => (waited(m, now) === Infinity ? 'an unknown time' : fmtAge(waited(m, now)))

// His orders this agent has left unanswered, oldest first. His questions hold nothing up.
export function ordersHolding(items, agentId, now = Date.now()) {
  return openFromRafiul(items).filter(m => m.to === agentId && m.kind === 'order' && waited(m, now) >= ORDER_HOLD_MINUTES)
}

// What `viewer` is shown: anything from Rafiul, and any order between agents. An agent sees
// what it was sent and what it sent. The commander sees all, because only the commander can
// bring back an agent whose turn has ended; so does a command that names nobody (`gate`).
export function overdueFor({ army, messages }, viewer, now = Date.now()) {
  const me = (army.agents || []).find(x => x.id === viewer)
  const all = !viewer || (me && me.role === 'commander')
  const late = (messages || []).filter(m => m && isOpen(m) && (isHumanName(m.from) ? waited(m, now) >= NOTICE_MINUTES
    : m.kind === 'order' && waited(m, now) >= AGENT_NOTICE_MINUTES) && (all || m.to === viewer || m.from === viewer)).sort(byAt)
  return [...late.filter(m => isHumanName(m.from)), ...late.filter(m => !isHumanName(m.from))]
}

const shortText = (m) => { const q = String(m.question || '').replace(/\s+/g, ' '); return q.length > 80 ? `${q.slice(0, 80)}...` : q }
export const replyCommand = (runId, agentId, m) => `reply --run ${runId} --agent ${agentId} --id ${m.id} --answer "..."`
export function overdueLine(m, { army }, viewer, runId, now = Date.now()) {
  const his = isHumanName(m.from)
  const to = (army.agents || []).find(x => x.id === m.to)
  const me = (army.agents || []).find(x => x.id === viewer)
  const what = `army: ${his ? 'Rafiul' : m.from}'s ${m.kind === 'order' ? 'order' : 'question'} to ${m.to === viewer ? 'you' : m.to} has waited ${waitedText(m, now)} for an answer (${m.id}): "${shortText(m)}"`
  if (m.to === viewer) return `${what}. Answer it: ${replyCommand(runId, viewer, m)}`
  if (me && me.role === 'commander' && to && FINISHED.has(to.state)) return `${what}. ${m.to} has finished, so you may answer from the record: ${replyCommand(runId, viewer, m)}`
  return `${what}. ${m.to} is ${to ? `${liveness(to, army, now)}, last beat ${fmtAge(agentBeatAge(to, army, now))} ago` : 'not an agent of this run'}; an agent whose turn has ended reads it only when it is brought back.`
}

// ---- r5-guard-answers ---------------------------------------------------------------
export function inboxView(items, agent, now = Date.now()) {
  return (items || [])
    .filter(x => x && isOpen(x) && (!agent || x.to === agent))
    .sort(byAt)
    .map(x => ({ ...x, ageMinutes: minutesSince(x.at, now) }))
}

// ---- r5-guard-ceiling ---------------------------------------------------------------
// The supervisor already calls an agent silent at 25 minutes (supervisor-lib REMEDY
// 'silent-working'); the ceiling uses the same window. ARMY_STALE_MINUTES overrides it.
export function staleMinutes(env = process.env) {
  const n = Number(env.ARMY_STALE_MINUTES)
  return Number.isFinite(n) && n > 0 ? n : 25
}
// An agent's last sign of life: its lastBeat, else when it started, else when its run
// last changed. A run that never beat ages from its own updatedAt.
// Row 38: an agent that never spoke used to borrow the age of the run, which the others keep
// fresh, so a wait on somebody nobody had started never broke. Its age now counts from when it
// was hired, or from when the run began running if it was planned before that. Without both
// stamps on record (runs before 31 Dec 2026, or a run not running yet) the old rule stands.
export function agentBeatAge(ag, army, now = Date.now()) {
  const spoke = ag.lastBeat || ag.startedAt
  if (!spoke && ag.hiredAt && army.runningAt) return minutesSince(ag.hiredAt > army.runningAt ? ag.hiredAt : army.runningAt, now)
  return minutesSince(spoke || army.updatedAt || army.createdAt, now)
}
// A run that is not done or stopped and has shown no life inside the window.
export function runBeatAge(army, heartbeatAt, now = Date.now()) {
  const stamps = [army.updatedAt, army.createdAt, heartbeatAt, ...(army.agents || []).map(x => x && x.lastBeat)]
    .map(s => Date.parse(s)).filter(Number.isFinite)
  if (!stamps.length) return null
  return Math.max(0, Math.floor((now - Math.max(...stamps)) / 60000))
}

// ---- r5-guard-hold ------------------------------------------------------------------
export const HOLD_STATES = new Set(['blocked', 'waiting'])
export const CONTROL_REFS = new Set(['pause', 'stop'])

// What a ref names: 'msg', 'ask', 'pause'/'stop' (control), or 'task'. null if nothing.
export function holdKind(ref, { army, messages, approvals }) {
  if (CONTROL_REFS.has(ref)) return ref
  if (/^msg-/.test(ref)) return (messages || []).some(x => x.id === ref) ? 'msg' : null
  if (/^ask-/.test(ref)) return (approvals || []).some(x => x.id === ref) ? 'ask' : null
  if ((army.tasks || []).some(x => x.id === ref)) return 'task'
  // r5-live-b3: an agent of the run. Lifts when it is done or failed, breaks when it goes stale.
  return (army.agents || []).some(x => x && x.id === ref) ? 'agent' : null
}

// --until takes minutes from now, or an ISO time. Returns { at } or { error }.
export function parseUntil(v, now = Date.now()) {
  const s = String(v).trim()
  let t
  if (/^-?\d+(\.\d+)?$/.test(s)) t = now + Number(s) * 60000
  else if (/^\d{4}-\d{2}-\d{2}T/.test(s)) t = Date.parse(s)
  if (!Number.isFinite(t)) return { error: `--until ${JSON.stringify(s)} is neither minutes from now nor an ISO time (2026-12-29T10:00:00Z)` }
  // qa-r5 P8: past the range of a JS date, new Date(t).toISOString() throws a RangeError.
  if (Math.abs(t) > 8.64e15) return { error: `--until ${s} is too far in the future to be a time` }
  if (t <= now) return { error: `--until ${s} is in the past: a hold must expire in the future` }
  return { at: new Date(t).toISOString() }
}

// Why a hold has lifted, or null while it still holds.
export function holdLifted(hold, { army, messages, approvals, control }, now = Date.now()) {
  if (!hold) return null
  if (hold.until && Date.parse(hold.until) <= now) return `its expiry ${hold.until} has passed (expired)`
  if (!hold.on) return null
  const ref = hold.on
  if (hold.kind === 'pause') return control && control.paused ? null : 'the run is no longer paused'
  if (hold.kind === 'stop') return control && control.stopRequested ? null : 'the stop request was withdrawn'
  if (hold.kind === 'msg') {
    const m = (messages || []).find(x => x.id === ref)
    if (!m) return `${ref} is gone`
    return isOpen(m) ? null : `${ref}, which is now ${m.state || 'answered'}`
  }
  if (hold.kind === 'ask') {
    const q = (approvals || []).find(x => x.id === ref)
    if (!q) return `${ref} is gone`
    return isOpen(q) ? null : `${ref}, which is now ${q.state || 'answered'}`
  }
  if (hold.kind === 'task') {
    const t = (army.tasks || []).find(x => x.id === ref)
    if (!t) return `task ${ref} is gone`
    return t.state === 'done' ? `task ${ref}, which is now done` : null
  }
  if (hold.kind === 'agent') {
    const g = (army.agents || []).find(x => x.id === ref)
    if (!g) return null   // not lifted: broken (holdBroken says so)
    return FINISHED_STATES.has(g.state) ? `${ref}, which is now ${g.state}` : null
  }
  return null
}
const FINISHED_STATES = new Set(['done', 'failed'])

export function liftedHolds(stores, agentId, now = Date.now()) {
  const out = []
  for (const ag of stores.army.agents || []) {
    if (agentId && ag.id !== agentId) continue
    if (!HOLD_STATES.has(ag.state) || !ag.hold) continue
    const why = holdLifted(ag.hold, stores, now)
    if (why) out.push(`army: hold lifted: ${ag.id} is ${ag.state} on ${ag.hold.on || `expiry ${ag.hold.until}`}: ${why}. Pick the work back up with status --state working.`)
  }
  return out
}

// ---- r5-guard-verdict ---------------------------------------------------------------
// Open asks and messages that carry one of these task ids.
export function inFlightFor(taskIds, { messages, approvals }) {
  const want = new Set(taskIds)
  const hits = []
  for (const m of messages || []) if (m && m.task && want.has(m.task) && isOpen(m)) hits.push({ type: 'message', item: m })
  for (const q of approvals || []) if (q && q.task && want.has(q.task) && isOpen(q)) hits.push({ type: 'ask', item: q })
  return hits.sort((x, y) => byAt(x.item, y.item))
}

// ---- r5-live (docs/ARCHITECTURE-LIVENESS.md) -----------------------------------------
// A row says what an agent intends. These say whether it can still act, what is owed
// and by whom. The three liveness words, and no others:
//   alive  beat inside the window
//   stale  beat outside the window, run still open      (may be gone: suspect)
//   gone   stale and the run or the agent has moved on  (cannot act again)
// An id that is not an agent of the run is gone. Rafiul is a person, not an agent: an
// obligation he owes has liveness null.
const CLOSED_PHASES = new Set(['done', 'stopped'])
const FINISHED = new Set(['done', 'failed'])
export function liveness(ag, army, now = Date.now(), win = staleMinutes()) {
  if (!ag) return 'gone'
  const age = agentBeatAge(ag, army, now)
  if (age !== null && age < win) return 'alive'
  return CLOSED_PHASES.has(army.phase) || FINISHED.has(ag.state) ? 'gone' : 'stale'
}

const unruled = (r) => !!r && (!r.verdict || r.verdict === 'submitted')

// The unruled report a task in review waits on: the owner's latest unruled report that
// names the task, else its latest unruled report that names no task. null if none.
export function reviewReport(army, task) {
  const ag = (army.agents || []).find(x => x.id === task.owner)
  if (!ag) return null
  const open = (ag.reports || []).filter(unruled)
  const named = open.filter(r => Array.isArray(r.tasks) && r.tasks.includes(task.id))
  const bare = open.filter(r => !Array.isArray(r.tasks) || !r.tasks.length)
  return named.at(-1) || bare.at(-1) || null
}

// Who owes the next move on a task: its owner while it is being built, the head that
// rules on it while it is in review. null when nobody is on record.
export function taskMover(army, task) {
  if (task.state !== 'review') return task.owner || null
  const rep = reviewReport(army, task)
  const ag = (army.agents || []).find(x => x.id === task.owner)
  return (rep && rep.to) || (ag && ag.reportsTo) || null
}

// Who owes an answer to an open ask: Rafiul for an approval or an escalation, the
// commander for a broken hold, else the head directly above the asker.
export function askOwer(army, q) {
  if (q.kind === 'broken-hold') return q.to || 'commander'
  if (q.kind === 'escalation' || q.risky || (q.cell && q.cell !== 'allowed')) return 'rafiul'
  const ag = (army.agents || []).find(x => x.id === q.agent)
  return (ag && ag.reportsTo) || null
}

// S21: somebody hired whom nobody has started. The commander, and the supervisor, which is a
// program, never file a first status, so they are never waited for.
export const commanderOf = (army) => ((army.agents || []).find(x => x.role === 'commander') || { id: 'commander' }).id
export function isUnstarted(army, ag) {
  if (ag.id === SUPERVISOR_ID || ag.role === 'commander' || FINISHED.has(ag.state)) return false
  return !ag.startedAt && !ag.lastBeat && !ag.firstActAt && !(ag.reports || []).length && !(army.handoffs || []).some(h => h.from === ag.id)
}
// Owed only where both times are on record: a run that began running and a hire that was dated
// (runs before 31 Dec 2026 have neither), and only while nobody has said why not.
const startOwed = (army, ag) => !!army.runningAt && !!ag.hiredAt && !(ag.notStarting && ag.notStarting.reason) && isUnstarted(army, ag)
// The two ways out, ready to paste, for each such entry.
export function startWays(cli, runId, army, entries) {
  return entries.filter(o => o.kind === 'start').map(o => `  ${o.id} was hired and never started. Start them, and their own first command is\n`
    + `    ${cli} status --run ${runId} --agent ${o.id} --state working --task "<what they begin with>"\n`
    + '  or say why nobody will:\n'
    + `    ${cli} log --run ${runId} --agent ${commanderOf(army)} --not-starting ${o.id} --msg "<why>"`).join('\n')
}

// Every obligation in the run, oldest first where it has a time. Five kinds:
//   verdict  a report addressed to a head, unruled
//   task     a task in doing or review, owed by whoever has the next move
//   ask      an open ask, owed an answer
//   order    an open item from Rafiul, owed a reply
//   start    somebody hired who never started, owed by the commander
export function obligations({ army, messages, approvals }, now = Date.now(), win = staleMinutes()) {
  const agents = army.agents || []
  const byId = new Map(agents.map(x => [x.id, x]))
  const who = (id) => {
    if (!id) return { owedBy: null, liveness: 'gone', beatAgeMinutes: null }
    if (isHumanName(id) && !byId.has(id)) return { owedBy: 'rafiul', liveness: null, beatAgeMinutes: null }
    const ag = byId.get(id)
    return { owedBy: id, liveness: liveness(ag, army, now, win), beatAgeMinutes: ag ? agentBeatAge(ag, army, now) : null }
  }
  const out = []
  for (const ag of agents) {
    for (const r of ag.reports || []) {
      if (!unruled(r)) continue
      out.push({ kind: 'verdict', id: r.id || r.at, at: r.at, ageMinutes: minutesSince(r.at, now), from: ag.id, what: r.summary || '', ...(r.tasks ? { tasks: r.tasks } : {}), ...who(r.to || ag.reportsTo) })
    }
  }
  for (const t of army.tasks || []) {
    if (!['todo', 'doing', 'review'].includes(t.state)) continue   // row 6: todo too, or a run closes over work nobody began
    const rep = t.state === 'review' ? reviewReport(army, t) : null
    out.push({ kind: 'task', id: t.id, state: t.state, owner: t.owner || null, what: t.title || '', ...(rep ? { report: rep.id || rep.at } : {}), ...who(taskMover(army, t)) })
  }
  for (const q of approvals || []) {
    if (!q || !isOpen(q)) continue
    out.push({ kind: 'ask', id: q.id, at: q.at, ageMinutes: minutesSince(q.at, now), from: q.agent || null, what: q.question || '', ...who(askOwer(army, q)) })
  }
  for (const m of openFromRafiul(messages)) {
    out.push({ kind: 'order', id: m.id, at: m.at, ageMinutes: minutesSince(m.at, now), from: 'rafiul', what: m.question || '', ...who(m.to) })
  }
  for (const ag of agents) {
    if (!startOwed(army, ag)) continue
    const at = ag.hiredAt > army.runningAt ? ag.hiredAt : army.runningAt
    out.push({ kind: 'start', id: ag.id, at, ageMinutes: minutesSince(at, now), what: ag.title || ag.name || '', ...who(commanderOf(army)) })
  }
  return out
}

export function obligationLine(o) {
  const q = String(o.what || '').replace(/\s+/g, ' ')
  const lv = o.owedBy === 'rafiul' ? 'a person, on the dashboard'
    : o.liveness === 'gone' && o.beatAgeMinutes === null ? 'gone, not an agent of this run'
      : `${o.liveness}, last beat ${fmtAge(o.beatAgeMinutes)} ago`
  const what = o.kind === 'verdict' ? `report from ${o.from}`
    : o.kind === 'task' ? `task ${o.state}${o.report ? `, report ${o.report}` : ''}`
      : o.kind === 'ask' ? `ask from ${o.from || '-'}`
      : o.kind === 'start' ? 'hired and never started'
        : 'order from Rafiul'
  const age = o.ageMinutes === undefined || o.ageMinutes === null ? '' : `, open ${fmtAge(o.ageMinutes)}`
  return `${o.kind.padEnd(7)} ${o.id}  ${what}${age}, owed by ${o.owedBy || 'nobody on record'} (${lv}): "${q.length > 80 ? `${q.slice(0, 80)}...` : q}"`
}

// ---- r5-live-b4: a hold has three outcomes ------------------------------------------
// held     the thing it waits on is still to happen, and whoever must do it is alive
// lifted   the thing happened (holdLifted)
// broken   the thing can no longer happen: whoever had to do it is not alive
// Returns { why, owedBy } for a broken hold, or null. A hold on Rafiul (an approval,
// an escalation, a pause or a stop) or on an expiry alone never breaks: he is not an
// agent, and an expiry lifts by itself.
export function holdBroken(hold, stores, now = Date.now(), win = staleMinutes()) {
  if (!hold || !hold.on || holdLifted(hold, stores, now)) return null
  const { army, messages, approvals } = stores
  const agents = army.agents || []
  const dead = (id, what) => {
    if (!id) return { why: `${what} has nobody on record to move it`, owedBy: null }
    if (isHumanName(id) && !agents.some(x => x.id === id)) return null
    const ag = agents.find(x => x.id === id)
    const lv = liveness(ag, army, now, win)
    if (lv === 'alive') return null
    if (!ag) return { why: `${what} waits on ${id}, which is not an agent of this run`, owedBy: id }
    return { why: `${what} waits on ${id}, and ${id} is ${lv}, no heartbeat for ${fmtAge(agentBeatAge(ag, army, now))}`, owedBy: id }
  }
  const ref = hold.on
  if (hold.kind === 'agent') {
    const ag = agents.find(x => x.id === ref)
    if (!ag) return { why: `${ref} is not an agent of this run any more`, owedBy: ref }
    const lv = liveness(ag, army, now, win)
    return lv === 'alive' ? null : { why: `${ref} is ${lv}, no heartbeat for ${fmtAge(agentBeatAge(ag, army, now))}`, owedBy: ref }
  }
  if (hold.kind === 'task') {
    const t = (army.tasks || []).find(x => x.id === ref)
    return t ? dead(taskMover(army, t), `task ${ref} (${t.state})`) : null
  }
  if (hold.kind === 'msg') {
    const m = (messages || []).find(x => x.id === ref)
    return m ? dead(m.to, `message ${ref}`) : null
  }
  if (hold.kind === 'ask') {
    const q = (approvals || []).find(x => x.id === ref)
    if (!q) return null
    const ower = askOwer(army, q)
    if (ower === 'rafiul') return null
    if (q.kind === 'broken-hold') return dead(ower, `ask ${ref}`)
    // a routine ask may be answered by anyone in the chain above the asker
    const parentOf = new Map(agents.map(x => [x.id, x.reportsTo]))
    const above = []
    for (let up = parentOf.get(q.agent); up && !above.includes(up); up = parentOf.get(up)) above.push(up)
    if (above.some(id => liveness(agents.find(x => x.id === id), army, now, win) === 'alive')) return null
    return dead(ower, `ask ${ref}`) || { why: `ask ${ref} has nobody alive above ${q.agent} to answer it`, owedBy: ower }
  }
  return null
}

// Every broken hold in the run (or for one agent): [{ agent, state, hold, why, owedBy }].
export function brokenHolds(stores, agentId, now = Date.now(), win = staleMinutes()) {
  const out = []
  for (const ag of stores.army.agents || []) {
    if (agentId && ag.id !== agentId) continue
    if (!HOLD_STATES.has(ag.state) || !ag.hold) continue
    const b = holdBroken(ag.hold, stores, now, win)
    if (b) out.push({ agent: ag.id, state: ag.state, hold: ag.hold, ...b })
  }
  return out
}
export const holdKey = (agentId, hold) => `${agentId}|${hold.on || ''}|${hold.since || ''}`
export function brokenLine(b, askId) {
  return `army: hold broken: ${b.agent} is ${b.state} on ${b.hold.on}, which can no longer happen: ${b.why}. `
    + (askId ? `The commander is asked to decide (${askId}); nothing was stopped or restarted.` : 'Nothing was stopped or restarted.')
}

// ---- r5-live-b1: a hold may not name a thing only the holder can move ------------------
// Returns the refusal, or null. Names who would have to move it.
export function selfHoldRefusal(holder, hold, { army, messages }) {
  if (!hold || !hold.on) return null
  const ref = hold.on
  if (hold.kind === 'agent' && ref === holder) {
    return `a hold on yourself never lifts: nobody but ${holder} moves ${holder}. Hold on the agent, ask or message you are actually waiting for.`
  }
  if (hold.kind === 'msg') {
    const m = (messages || []).find(x => x.id === ref)
    if (m && m.to === holder && isOpen(m)) return `message ${ref} is addressed to you: only ${holder} closes it. Answer it (reply --id ${ref}), then hold on what you are waiting for.`
  }
  if (hold.kind === 'task') {
    const t = (army.tasks || []).find(x => x.id === ref)
    if (!t) return null
    const rep = reviewReport(army, t)
    const ownerAg = (army.agents || []).find(x => x.id === t.owner)
    const judge = rep ? (rep.to || (ownerAg && ownerAg.reportsTo) || null) : null
    if (rep && judge === holder) {
      return `task ${ref} waits on your own verdict on ${t.owner}'s report ${rep.id || rep.at}: only ${holder} moves it. `
        + `Rule on it first (verdict --agent ${t.owner} --report ${rep.id || rep.at} ...), then hold.`
    }
    if (!rep && t.state === 'review' && taskMover(army, t) === holder) {
      return `task ${ref} is in review and its next move is your own verdict: only ${holder} moves it. Rule on it first, then hold.`
    }
    if (t.owner === holder) {
      const mover = taskMover(army, t)
      if ((rep || t.state === 'review') && mover && mover !== holder) {
        return `task ${ref} is yours, and its next move is ${mover}'s verdict on your report, not the task itself. Hold on ${mover} instead: --on ${mover}.`
      }
      return `task ${ref} is yours: only ${holder} moves it. Work on it, or hold on what it waits for (an agent, an ask or a message).`
    }
  }
  return null
}

// ---- r5-live-b7: the reports an agent owes a verdict on --------------------------------
export function owedVerdicts(stores, agentId, now = Date.now()) {
  return obligations(stores, now).filter(o => o.kind === 'verdict' && o.owedBy === agentId)
}

// ---- s-lessons: a lesson from the mistakes log, given to a role once Rafiul approved it --
export const LESSONS_PROPOSED = 'docs/LESSONS-PROPOSED.md'

// The numbered rows of the proposal: | 1 | `role` | the lesson | 12, 13 |
export function proposedLessons(text) {
  return [...String(text).matchAll(/^\|\s*([1-9]\d*)\s*\|\s*`([a-z0-9-]+)`\s*\|([^|\n]+)\|\s*(\d[\d, ]*?)\s*\|[ \t]*$/gm)]
    .map(m => ({ n: Number(m[1]), role: m[2], text: m[3].trim(), rows: m[4] }))
}

// The lesson numbers an answer covers. Only the two shapes the ask offered are read, "Yes, all
// 25" and "1, 2 and 9". Any other sentence covers none, because the numbers in it may be the
// ones he left out.
export function answeredNumbers(answer) {
  const t = String(answer ?? '').trim().replace(/\.$/, '')
  const all = /^yes,? all (\d{1,4})$/i.exec(t)
  if (all) return new Set(Array.from({ length: Number(all[1]) }, (_, i) => i + 1))
  return new Set(/^\d+(?:(?:,\s*(?:and\s+)?|\s+and\s+)\d+)*$/i.test(t) ? t.match(/\d+/g).map(Number) : [])
}

export const namesLessons = (text) => /(?<![\w-])docs\/LESSONS-PROPOSED\.md(?![\w-]|\.\w)/.test(text)

// Does this question ask for lesson n to be given to its role? A yes is a yes to its own
// question: "Which lessons should be dropped?" names the same file. So the whole question must
// be one of these, and a question about lesson 3 approves no other lesson.
//   May the 25 lessons from our own mistakes be given to the roles they belong to?
//   May lesson 3 be given to its role?      May lessons 1, 2 and 9 be given to their roles?
function asksToGive(question, n) {
  const m = /^(?:may|can|should|shall) (?:the (?:(\d{1,4}) )?lessons|lessons? (\d[\d, and]*))(?: from our own mistakes)? be given to (?:its role|(?:the|their) roles?(?: they belong to)?)\?$/i.exec(String(question ?? '').trim())
  if (!m) return false
  return m[2] ? answeredNumbers(m[2]).has(n) : m[1] === undefined || n <= Number(m[1])
}

// The ask that would approve these lessons, as a refusal prints it.
export function lessonAsk(runId, numbers) {
  const list = numbers.join(', ').replace(/, (\d+)$/, ' and $1')
  const what = numbers.length > 1 ? `lessons ${list} be given to their roles` : `lesson ${list} be given to its role`
  return `army ask --run ${runId} --agent <you> --risk high --question "May ${what}?" --detail "The list is in ${LESSONS_PROPOSED}." --options "Not now|${list}"`
}

// Is the proposal still the text he was asked about? The ask keeps its checksum. An ask filed
// before asks did that has only the file's time to go by, and a copy or a checkout changes it.
export function lessonsEdited(item, sha, mtimeMs) {
  return item.lessonsSha256 === undefined ? !(mtimeMs <= Date.parse(item.at)) : item.lessonsSha256 !== sha
}

// Why this ask does not approve lesson n, or null when it does.
export function lessonApprovalRefusal(item, n) {
  if (item.state !== 'answered' || item.answeredBy !== 'rafiul' || !Number.isFinite(Date.parse(item.answeredAt))) {
    return `${item.id} is not answered by Rafiul`
  }
  if (!namesLessons(`${item.question}\n${item.detail}`)) {
    return `${item.id} does not name ${LESSONS_PROPOSED}, so it approves something else`
  }
  if (!answeredNumbers(item.answer).has(n)) return `his answer to ${item.id}, "${item.answer}", does not cover lesson ${n}`
  if (!asksToGive(item.question, n)) return `${item.id} did not ask for lesson ${n} to be given to its role. It asked "${item.question}"`
  return null
}

// ---- row 42: which work a report is about, and how often that work came back -----------
// A report names its tasks (--task), or carries `about`: what it may be about, worked out when
// it was filed without --task. A report from before that has neither, and may be about anything.
export const reportScope = (r) => [r.tasks, r.about].find(x => Array.isArray(x) && x.length) || null
export const sameWork = (a, b) => { const x = reportScope(a), y = reportScope(b); return !x || !y || x.some(t => y.includes(t)) }

const names = (r, task) => (r.tasks || []).includes(task) || (r.ruledTasks || []).includes(task)

// How many times this task was sent back in these reports (one agent, one head, oldest first)
// since a head last accepted it by name. Accepting other work does not end the count, or a
// report on something else in between would keep the third send-back from reaching Rafiul.
export function sendBacks(reports, task) {
  let named = 0, bare = 0
  for (const r of reports) {
    const hasTasks = Array.isArray(r.tasks) && r.tasks.length > 0
    const unknown = !reportScope(r)
    if (r.verdict === 'accepted') {
      if (names(r, task) || unknown) named = bare = 0
      // The head named what it accepted with verdict --task: the count of the rest goes on.
      else if (!hasTasks && !(r.ruledTasks || []).length) bare = 0
    } else if (r.verdict === 'changes-requested' || r.verdict === 'rejected') {
      if (hasTasks) { if (r.tasks.includes(task)) named++ } else if (unknown || r.about.includes(task)) bare++
    }
  }
  return named + bare
}

// Row 6: an agent is not finished while a task of its own is still in doing.
export function unfinishedTasks(army, agentId) {
  return (army.tasks || []).filter(t => t.owner === agentId && t.state === 'doing')
}

// ---- s-repeat-3 -----------------------------------------------------------------------
// Row 5: an acceptance whose own words count findings as rejected or downgraded has to put them
// in a counter. A number beside the word counts, before or after it, in figures or in words; 0 does not.
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const FINDING_WORDS = {
  rejected: 'rejected|refuted|disproved|overturned|dismissed|knocked down|ruled out|thrown out|false positives?',
  downgraded: 'downgraded',
}
export const FINDING_KINDS = ['confirmed', 'downgraded', 'rejected']
export function countedFindings(text) {
  const n = `(\\d+|${NUMBER_WORDS.join('|')})`
  const out = {}
  for (const [kind, words] of Object.entries(FINDING_WORDS)) {
    // "7 of the 38 findings were downgraded" counts 7; "exit 1 on the rejected input" counts nothing.
    const rx = new RegExp(`\\b${n}\\s+(?:of\\s+(?:the\\s+|those\\s+)?(?:\\d+\\s+)?)?(?:(?!(?:the|an?|on|in|at|for|with|by|to)\\b)[a-z]+\\s+){0,3}?(?:${words})\\b|\\b(?:${words})(?:\\s*[:=]\\s*|\\s+)${n}\\b`, 'gi')
    for (const m of String(text || '').matchAll(rx)) {
      const w = (m[1] || m[2]).toLowerCase()
      const v = NUMBER_WORDS.includes(w) ? NUMBER_WORDS.indexOf(w) : Number(w)
      if (v > (out[kind]?.n || 0)) out[kind] = { n: v, text: m[0].replace(/\s+/g, ' ') }
    }
  }
  return out
}
// --findings confirmed=30,downgraded=7,rejected=1, or none.
export function parseFindings(value) {
  const usage = '--findings takes confirmed=<n>,downgraded=<n>,rejected=<n> (any of the three), or none.'
  if (typeof value !== 'string' || !value.trim()) return { error: usage }
  if (value.trim().toLowerCase() === 'none') return { none: true }
  const findings = {}
  for (const part of value.split(',').map(x => x.trim()).filter(Boolean)) {
    const m = /^([a-z]+)\s*=\s*(\d+)$/i.exec(part)
    const kind = m && m[1].toLowerCase()
    if (!m || !FINDING_KINDS.includes(kind) || kind in findings) return { error: `${usage} "${part}" is not one of them.` }
    findings[kind] = Number(m[2])
  }
  return Object.keys(findings).length ? { findings } : { error: usage }
}

// Row 27: --used "skill=file or reason|skill=file or reason".
export function parseUsed(value) {
  const out = []
  for (const part of (typeof value === 'string' ? value : '').split('|').map(x => x.trim()).filter(Boolean)) {
    const i = part.indexOf('=')
    out.push({ skill: (i < 0 ? part : part.slice(0, i)).trim(), text: i < 0 ? '' : part.slice(i + 1).trim() })
  }
  return out
}
// One or two words ("yes", "n/a", "was used") say nothing about how a skill was used.
export const isReason = (text) => (String(text).match(/[\p{L}\p{M}]{2,}/gu) || []).length >= 3

// Row 17: what the supervisor last saw of the dashboard (supervisor/dashboard.json). Down after two
// misses in a row. An old record says nothing about now: the watch may have ended with the dashboard up.
export const DASHBOARD_MISSES = 2
export function dashboardDown(seen, now = Date.now()) {
  if (!seen || !(seen.misses >= DASHBOARD_MISSES)) return null
  const age = minutesSince(seen.at, now)
  if (age === null || age > 15) return null
  const since = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(seen.since))
  return `the dashboard at ${seen.url} has not answered since ${since} (Dhaka), so Rafiul cannot see the run or answer an approval there. Start it from the dashboard folder: npm run dev`
}

// ---- s-sup-checkpoint -------------------------------------------------------------------
// Is this `status --state working` a new task? The words name the task up to the first full stop
// or semicolon; what follows is progress. The board decides where it can: a task newly in doing is
// new work whatever the words say, and new words over the same task in doing are the same work
// for 20 minutes, the time after which the supervisor asks for a checkpoint anyway.
export const CHECKPOINT_MINUTES = 20
const taskName = (t) => String(t || '').split(/[.;](?:\s|$)/)[0].toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
export function startsNewTask(last, task, doing, now = Date.now()) {
  const before = last.doing || []
  if (before.length && doing.some(id => !before.includes(id))) return true
  if (taskName(task) === taskName(last.task)) return false
  const sameBoard = before.length > 0 && doing.length > 0
  return !(sameBoard && minutesSince(last.at, now) < CHECKPOINT_MINUTES)
}
