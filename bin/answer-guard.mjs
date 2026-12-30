// The answer guard: who may close an ask, and the exact words used to refuse.
//
// Shared by bin/army.mjs (`answer`) and mcp/server.mjs (the `answer` tool), so the
// MCP surface refuses with the same message the CLI gives and the rule lives in one
// place. Each function returns the refusal text, or null when the guard passes.
// Owner: staff-mcp (M12, run 2026-12-28-army-command-center-complete-it).

// Names that mean "Rafiul decided". Only the dashboard may record one of these as
// the answerer; it writes approvals.json itself and never goes through here.
export const HUMAN_NAMES = ['rafiul', 'human', 'owner', 'ceo', 'me']

// r5 (staff-guards, qa-r5 P2): THE identity normaliser. Every check of "is this
// Rafiul / a human" goes through it, so a look-alike cannot pass one check and fail
// another: NFKC (full-width letters fold to ASCII), zero-width and other format or
// control characters stripped, trimmed, lowercased. `rafiul\u200b`, `ＲＡＦＩＵＬ` and
// ` Rafiul ` all normalise to `rafiul`.
export function normIdentity(name) {
  return String(name ?? '').normalize('NFKC').replace(/[\p{Cf}\p{Cc}]/gu, '').trim().toLowerCase()
}

export function isHumanName(name) {
  return HUMAN_NAMES.includes(normIdentity(name))
}

// r5 round 2 (th-core): NFKC does not fold look-alike letters from other alphabets
// (Cyrillic а in rаfiul, Greek ο in οwner), so an agent id is plain ASCII by pattern.
// All 185 agent ids across the real runs match it (th-core, round 2).
export const AGENT_ID_RE = /^[a-z0-9][a-z0-9-]*$/

// Every flag that names an agent (msg --from, answer --by, verdict --by, reply --agent,
// report --to, meeting --called-by/--with, meeting:close --by, cost --by,
// hire --assigned-by): a value that is not an agent id by AGENT_ID_RE is refused.
// `allowed` lists the literal values a flag accepts today that are not agent ids.
export function idFlagRefusal(flag, value, allowed = []) {
  const v = String(value ?? '')
  if (allowed.includes(v) || AGENT_ID_RE.test(v)) return null
  return `${flag} ${JSON.stringify(v)} is refused: it is not an ASCII agent id (lowercase a-z, 0-9 and hyphens). `
    + 'A name with letters from another alphabet can look exactly like Rafiul\'s.'
}

// r5 (staff-guards, qa-r5 P1/P2): an agent id is refused if it is a human name in any
// spelling, carries invisible or space characters, or is not already in normal form
// (so the id on screen is exactly the id compared). Returns the refusal, or null.
export function agentIdRefusal(id) {
  const raw = String(id ?? '')
  const shown = JSON.stringify(raw)
  if (/[\p{Cf}\p{Cc}]/u.test(raw)) return `id ${shown} is refused: it carries invisible characters, so it would not read as what it is`
  if (/[\p{Z}\s]/u.test(raw)) return `id ${shown} is refused: an agent id has no spaces`
  if (isHumanName(raw)) return `id ${shown} is refused: it names a person (${normIdentity(raw)}), and nothing on the CLI ever acts as Rafiul`
  if (normIdentity(raw) !== raw) return `id ${shown} is refused: write it in normal form, ${JSON.stringify(normIdentity(raw))} (lowercase, NFKC)`
  if (!AGENT_ID_RE.test(raw)) return `id ${shown} is refused: an agent id is lowercase ASCII letters, digits and hyphens, starting with a letter or digit`
  return null
}

// --by naming a human. Refused from every non-dashboard path: it would forge his
// approval (proven 28 Dec 2026, MISTAKES.md #4).
export function humanByRefusal(by) {
  // r5 round 2: ASCII ids only. An empty --by is left to the caller's "--by is required".
  if (!isHumanName(by)) return String(by ?? '').trim() ? idFlagRefusal('--by', String(by).trim()) : null
  return `--by "${by}" is refused from the CLI: it would forge a human approval.\n`
    + `  Answer it on the dashboard, or pass --by <agentId> to record who really answered.`
}

// An escalation (round-3 send-back) is Rafiul's alone.
export function escalationRefusal(item, escalateAt) {
  if (!item || item.kind !== 'escalation') return null
  return `${item.id} is an escalation to Rafiul after ${item.round || escalateAt} send-backs. Only he answers it, on the dashboard.`
}

// An approval cell (risky ask) is Rafiul's alone, whoever --by names.
export function approvalRefusal(item) {
  if (!item || !item.risky) return null
  return `"${item.question}" is an approval (${item.capability || 'risky'}). Only Rafiul answers approvals, on the dashboard. `
    + 'The control plane is refused for every agent in capabilities.json.'
}

// ---- r2-qafix-m6 (staff-fixcost, qa-r2 M6c) ----------------------------------------
// An answer must be one of the ask's options: compared trimmed and case-insensitive,
// and stored as the option is written in the ask. Free text is refused, because
// autopilot, the dashboard and the asking agent all read the answer as one of the
// choices they were offered. Returns { option } or { refusal }.
export function matchOption(item, answer) {
  const options = item && Array.isArray(item.options) ? item.options.map(String) : []
  if (!options.length) return { refusal: `${item && item.id} has no options on record, so no answer can be matched. Answer it on the dashboard.` }
  const want = String(answer ?? '').trim().toLowerCase()
  const hit = options.find(o => o.trim().toLowerCase() === want)
  if (hit !== undefined && want) return { option: hit }
  return { refusal: `${JSON.stringify(String(answer ?? ''))} is not one of the options for ${item.id}: ${options.map(o => JSON.stringify(o)).join(', ')}` }
}
// ---- end r2-qafix-m6 -----------------------------------------------------------------
