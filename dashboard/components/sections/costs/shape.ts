// /costs shaping. Pure, so test/observe-costs.test.js runs this same file.
//
// Input is the `cost` block `node bin/army.mjs state --run <id>` prints (bin/army.mjs
// M10). Every figure there is { value, source } and an unmeasured one is
// { value: null, source: 'unknown' }. This keeps that contract on screen: a null is
// the word "unknown", never 0, and every number shows the source it came from.

export interface Fig { value: number | null; source: string }

export interface RawEntry {
  id: string
  at: string
  agent: string
  tokens: number | null
  usd: number | null
  source: string
  priceSource: string | null
  by: string
  voided?: { at: string; reason: string; by: string }
}

export interface CostBlock {
  entries: RawEntry[]
  agents: Record<string, { tokens: Fig; usd: Fig; entries: number }>
  total: { tokens: Fig; usd: Fig }
}

export interface Shown { text: string; measured: boolean; source: string }

const NOT_MEASURED = 'not measured'

export function figure(f: Fig | null | undefined, unit: 'tokens' | 'usd'): Shown {
  // A null keeps the CLI's own reason when it gave one ("unknown: 1 agent(s) have no price").
  if (!f || typeof f.value !== 'number' || !Number.isFinite(f.value)) {
    return { text: 'unknown', measured: false, source: f?.source && f.source !== 'unknown' ? f.source : NOT_MEASURED }
  }
  const text = unit === 'usd' ? `$${f.value.toFixed(2)}` : f.value.toLocaleString('en-US')
  return { text, measured: true, source: f.source && f.source !== 'unknown' ? f.source : NOT_MEASURED }
}

const plain = (v: number | null | undefined, unit: 'tokens' | 'usd'): string =>
  typeof v === 'number' && Number.isFinite(v) ? (unit === 'usd' ? `$${v.toFixed(2)}` : v.toLocaleString('en-US')) : 'unknown'

export interface CostView {
  agents: { agent: string; tokens: Shown; usd: Shown; entries: number }[]
  total: { tokens: Shown; usd: Shown }
  entries: { id: string; at: string; agent: string; tokens: string; usd: string; source: string; priceSource: string | null; by: string; void: { at: string; reason: string; by: string } | null }[]
  measuredAgents: number
  unknownAgents: number
  voidCount: number
}

export function costView(block: CostBlock | null | undefined): CostView | null {
  if (!block) return null
  const agents = Object.entries(block.agents ?? {}).map(([agent, a]) => ({
    agent,
    tokens: figure(a?.tokens, 'tokens'),
    usd: figure(a?.usd, 'usd'),
    entries: a?.entries ?? 0,
    _t: typeof a?.tokens?.value === 'number' ? a.tokens.value : -1,
  }))
  agents.sort((x, y) => y._t - x._t || x.agent.localeCompare(y.agent))
  const entries = [...(block.entries ?? [])]
    .sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0))
    .map((e) => ({
      id: e.id,
      at: e.at,
      agent: e.agent,
      tokens: plain(e.tokens, 'tokens'),
      usd: plain(e.usd, 'usd'),
      source: e.source || NOT_MEASURED,
      priceSource: e.priceSource ?? null,
      by: e.by,
      void: e.voided ? { at: e.voided.at, reason: e.voided.reason, by: e.voided.by } : null,
    }))
  const measuredAgents = agents.filter((a) => a.tokens.measured || a.usd.measured).length
  return {
    agents: agents.map(({ _t, ...a }) => a),
    total: { tokens: figure(block.total?.tokens, 'tokens'), usd: figure(block.total?.usd, 'usd') },
    entries,
    measuredAgents,
    unknownAgents: agents.length - measuredAgents,
    voidCount: entries.filter((e) => e.void).length,
  }
}
