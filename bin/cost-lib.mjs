// M10 cost: validate a cost entry and aggregate the run's entries for `army state`.
//
// The rule is that every figure carries a source, and a figure with no real number
// behind it is { value: null, source: 'unknown' }. Nothing here estimates: tokens
// come only from an entry somebody observed, dollars only from an entry that cites
// a price source. Owner: staff-mcp (M10, run 2026-12-28-army-command-center-complete-it).

import fs from 'node:fs'
import { isHumanName, idFlagRefusal } from './answer-guard.mjs'

export const MAX_TOKENS = 1e12   // r2-qafix-cli (qa-r2 C2e): above this a number is not a real reading
export const UNKNOWN = Object.freeze({ value: null, source: 'unknown' })
const unknown = () => ({ ...UNKNOWN })

const given = (v) => v !== undefined && v !== true

// Turn CLI flags into an entry, or return { error } with the refusal text.
export function costEntry(a, agentIds) {
  const agent = given(a.agent) ? String(a.agent) : null
  if (!agent) return { error: '--agent <agentId> is required: a cost belongs to one agent' }
  if (!agentIds.includes(agent)) return { error: `no agent ${agent} in run ${a.run}` }
  // r2-qafix-cli (qa-r2 C4): who observed the number is part of the record.
  const byErr = checkBy(a.by, agentIds)
  if (byErr) return { error: byErr }
  const source = given(a.source) ? String(a.source).trim() : ''
  if (!source) return { error: '--source "<where the number came from>" is required. A cost with no source is an invented number.' }
  let tokens = null
  if (a.tokens !== undefined) {
    const t = String(a.tokens === true ? '' : a.tokens).trim()
    if (!/^\d+$/.test(t)) return { error: `--tokens must be a whole number of tokens, not ${JSON.stringify(a.tokens === true ? '' : a.tokens)}` }
    tokens = Number(t)
    if (t.length > 13 || tokens > MAX_TOKENS) return { error: `--tokens must be at most ${MAX_TOKENS} (1e12); ${t} is not a reading anyone observed` }
  }
  let usd = null
  let priceSource = null
  if (a.usd !== undefined) {
    const u = String(a.usd === true ? '' : a.usd).trim()
    if (!/^\d+(\.\d+)?$/.test(u)) return { error: `--usd must be a number of dollars, zero or more, not ${JSON.stringify(a.usd === true ? '' : a.usd)}` }
    priceSource = given(a['price-source']) ? String(a['price-source']).trim() : ''
    if (!priceSource) {
      return { error: '--usd needs --price-source "<the price table or invoice it came from>". No dollars without a cited price; leave --usd off and the dollars stay unknown.' }
    }
    usd = Number(u)
  }
  if (tokens === null && usd === null) return { error: 'a cost entry needs --tokens <n> or --usd <n> (with --price-source). Nothing to record.' }
  return {
    entry: {
      agent,
      tokens,
      usd,
      source,
      priceSource,
      by: String(a.by).trim(),
    },
  }
}

// --by: required, an agent in the run, never a human name (only the dashboard speaks
// for Rafiul). Returns the refusal text or null.
const COMMANDER = 'commander'

export function checkBy(by, agentIds) {
  if (!given(by) || !String(by).trim()) return '--by <agentId> is required: the agent that observed or recorded this'
  if (isHumanName(by)) return `--by "${by}" is refused: a cost is never recorded or voided in Rafiul's name from the CLI`
  { const why = idFlagRefusal('--by', String(by).trim()); if (why) return why }   // r5 round 2: ASCII ids only
  // r2-qafix-cost (qa-r2 C4): "commander" by name is always allowed, whatever id the
  // commander carries in the roster.
  if (String(by).trim() === COMMANDER) return null
  if (!agentIds.includes(String(by))) return `--by ${by} is not an agent in this run`
  return null
}

// May `by` void `entry`? The recorder, anyone above the recorder in the chain, or the
// commander. An entry with no recorder (written before --by was required) only the
// commander. Returns the refusal text or null.
export function voidRefusal(entry, by, agents) {
  const ids = agents.map(x => x.id)
  const byErr = checkBy(by, ids)
  if (byErr) return byErr
  if (String(by).trim() === COMMANDER) return null
  const me = agents.find(x => x.id === String(by))
  if (me && me.role === 'commander') return null
  const recorder = entry.by && ids.includes(entry.by) ? entry.by : null
  if (!recorder) return `${entry.id} has no recorder on file; only the commander may void it`
  if (by === recorder) return null
  const parentOf = new Map(agents.map(x => [x.id, x.reportsTo]))
  for (let up = parentOf.get(recorder), seen = 0; up && seen < 50; up = parentOf.get(up), seen++) if (up === by) return null
  return `only ${recorder} (who recorded ${entry.id}), an agent above ${recorder} in its chain, or the commander may void it; ${by} is none of those`
}

// Read costs.json without ever dying: state must keep working when it is bad.
export function readCosts(file) {
  let raw
  try { raw = fs.readFileSync(file, 'utf8') } catch (e) {
    if (e.code === 'ENOENT') return { items: [] }
    return { error: e.message }
  }
  let data
  try { data = JSON.parse(raw) } catch (e) { return { error: e.message } }
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.items)) return { error: 'items is not an array' }
  return { items: data.items }
}

// Why an entry read back from disk cannot be counted, or null if it can.
function entryProblem(e, agentIds = []) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return 'not an object'
  // r2-qafix-owner (staff-fixcost): a recorder named on disk must be an agent of the
  // run or "commander", never a human name. An entry with no by (written before --by
  // was required) is still counted.
  if (e.by !== undefined && e.by !== null) {
    const by = String(e.by)
    if (isHumanName(by)) return `by ${JSON.stringify(by)} is a human name; a cost is never recorded in Rafiul's name`
    if (by.trim() !== COMMANDER && !agentIds.includes(by)) return `by ${JSON.stringify(by)} is not an agent in this run`
  }
  if (typeof e.source !== 'string' || !e.source.trim()) return 'no source'
  if (e.tokens !== null && e.tokens !== undefined
    && !(Number.isSafeInteger(e.tokens) && e.tokens >= 0 && e.tokens <= MAX_TOKENS)) {
    return `tokens ${JSON.stringify(e.tokens)} is not a whole number from 0 to 1e12`
  }
  if (e.usd !== null && e.usd !== undefined) {
    if (!(typeof e.usd === 'number' && Number.isFinite(e.usd) && e.usd >= 0)) return `usd ${JSON.stringify(e.usd)} is not a number of dollars, zero or more`
    if (typeof e.priceSource !== 'string' || !e.priceSource.trim()) return 'usd with no price source'
  }
  if ((e.tokens === null || e.tokens === undefined) && (e.usd === null || e.usd === undefined)) return 'neither tokens nor usd'
  return null
}

// The cost block when costs.json cannot be read: every figure says so.
export function unreadableSummary(agentIds, why) {
  const source = `costs.json unreadable: ${why}`
  const fig = () => ({ value: null, source })
  const agents = {}
  for (const id of agentIds) agents[id] = { tokens: fig(), usd: fig(), entries: 0 }
  return { unreadable: true, source, entries: [], rejected: [], flagged: [], agents,
    total: { tokens: fig(), usd: fig(), measured: [], unmeasured: [...agentIds], complete: false } }
}

const round = (n) => Math.round(n * 1e6) / 1e6

function tokenFigure(entries) {
  const withTokens = entries.filter(e => Number.isInteger(e.tokens))
  if (!withTokens.length) return unknown()
  const value = withTokens.reduce((s, e) => s + e.tokens, 0)
  if (withTokens.length === 1) return { value, source: withTokens[0].source }
  return { value, source: `sum of ${withTokens.length} entries: ${withTokens.map(e => `${e.tokens} (${e.source})`).join('; ')}` }
}

function usdFigure(entries) {
  const priced = entries.filter(e => typeof e.usd === 'number' && e.priceSource)
  if (!priced.length) return unknown()
  const value = round(priced.reduce((s, e) => s + e.usd, 0))
  const cites = [...new Set(priced.map(e => e.priceSource))].join('; ')
  const floor = priced.length < entries.length
    ? `; ${entries.length - priced.length} entries cite no price, so this is a floor, not a total`
    : ''
  return { value, source: `${priced.length} of ${entries.length} entries cite a price (${cites})${floor}` }
}

// The `cost` block of `army state`. Every agent on the roster appears, measured or not.
export function costSummary(agentIds, items) {
  const all = Array.isArray(items) ? items : []
  // r2-qafix-cli (qa-r2 C8c): an entry with a bad number is shown as rejected and
  // counted nowhere, rather than summed (-100) or silently dropped ("500").
  const rejected = []
  const entries = []
  for (const e of all) {
    const why = entryProblem(e, agentIds)
    if (why) rejected.push({ id: e && typeof e === 'object' && typeof e.id === 'string' ? e.id : null, reason: why })
    else entries.push(e)
  }
  // A voided entry stays on record (entries) but counts in no figure.
  const live = entries.filter(e => !e.voided)
  const agents = {}
  for (const id of agentIds) {
    const mine = live.filter(e => e.agent === id)
    agents[id] = { tokens: tokenFigure(mine), usd: usdFigure(mine), entries: mine.length }
  }
  const measured = agentIds.filter(id => agents[id].tokens.value !== null)
  const unmeasured = agentIds.filter(id => agents[id].tokens.value === null)
  const tokens = measured.length
    ? {
        value: measured.reduce((s, id) => s + agents[id].tokens.value, 0),
        source: `sum of recorded tokens: ${measured.map(id => `${id}=${agents[id].tokens.value}`).join(', ')}`
          + (unmeasured.length ? `; not measured: ${unmeasured.join(', ')}` : ''),
      }
    : unknown()
  return {
    entries,
    rejected,
    // r2-qafix-cost (qa-r2 C8c): the same list under the name the brief uses.
    flagged: rejected,
    agents,
    total: {
      tokens,
      usd: usdFigure(live),
      measured,
      unmeasured,
      complete: unmeasured.length === 0 && agentIds.length > 0,
    },
  }
}
