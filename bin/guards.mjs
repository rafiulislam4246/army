// r5 guards (staff-guards, run 2026-12-29-army-the-guards-close-what-is-open-count).
// Pure helpers for the five refusals in bin/army.mjs. No file I/O here: army.mjs
// reads the stores and passes them in, so every rule is testable on plain objects.

import { isHumanName, normIdentity } from './answer-guard.mjs'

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
export function agentBeatAge(ag, army, now = Date.now()) {
  return minutesSince(ag.lastBeat || ag.startedAt || army.updatedAt || army.createdAt, now)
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

// Every obligation in the run, oldest first where it has a time. Four kinds:
//   verdict  a report addressed to a head, unruled
//   task     a task in doing or review, owed by whoever has the next move
//   ask      an open ask, owed an answer
//   order    an open item from Rafiul, owed a reply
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
    if (t.state !== 'doing' && t.state !== 'review') continue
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
