// Plain words on top, the technical detail underneath (BRIEF.md Job 5, staff-plain).
//
// Agents write one plain sentence first and the ids, codes and paths after it
// (docs/PROTOCOL.md section 11; bin/plain-check.mjs refuses the rest). The dashboard
// shows that first sentence as the headline and keeps the remainder for a details
// disclosure, so proof stays exact without being the first thing a person reads.
// Pure, so dashboard/test/plain.test.ts runs this same file.

export interface Plain { head: string; detail: string }

/** First sentence: up to the first blank line, then the first . ! or ? followed by a space or the end. Same rule as the CLI check. */
export function splitPlain(text: string | null | undefined): Plain {
  const t = String(text ?? '').trim()
  if (!t) return { head: '', detail: '' }
  const blank = /\n\s*\n/.exec(t)
  const para = blank ? t.slice(0, blank.index) : t
  const m = /^[\s\S]*?[.!?](?=\s|$)/.exec(para)
  const head = (m ? m[0] : para).trim()
  return { head, detail: t.slice(t.indexOf(head) + head.length).trim() }
}

function escapeRe(s: string): string { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }

/** An id that cannot be an ordinary word: a hyphen or digit (th-ux, staff-2), or a vowel-less abbreviation (mgr). Same rule as bin/plain-check.mjs. */
export function idLooksLikeCode(id: string): boolean {
  if (/[-\d_]/.test(id)) return true
  return id.length >= 3 && !/[aeiouy]/i.test(id)
}

/** Every agent id of the run, as a whole word, replaced by the name a person knows. */
export function withNames(text: string, names: Map<string, string>): string {
  let out = text
  // Longest ids first, so "staff-board-2" is not half-replaced by "staff-board".
  for (const id of [...names.keys()].sort((a, b) => b.length - a.length)) {
    const name = names.get(id)
    if (!name || name === id || !idLooksLikeCode(id)) continue
    out = out.replace(new RegExp(`(?<![\\w/'\u2019-])${escapeRe(id)}(?![\\w/-])`, 'g'), name)
  }
  return out
}

/** "the Manager", "the Experience head"; Rafiul and the commander keep their own form. */
function theName(id: string | null | undefined, names: Map<string, string>): string {
  if (!id || id === 'commander') return 'the commander'
  const n = names.get(id)
  return n ? `the ${n}` : id
}

function nameOf(id: string | null | undefined, names: Map<string, string>): string {
  if (!id) return 'Someone'
  return names.get(id) ?? id
}

const VERDICT_WORD: Record<string, string> = {
  accepted: 'checked and accepted',
  'changes-requested': 'sent back for changes',
  rejected: 'rejected',
}

/** The stand-in for a summary written before the rule, when its first sentence is all ids and paths. */
export const OLD_SUMMARY = 'a technical summary, written before plain summaries were required (open the technical detail to read it).'

export interface PlainEv { at?: string; kind?: string; agent?: string | null; to?: string | null; msg: string }

/** One activity line as a person reads it: a plain headline, and the rest for the disclosure. */
export function plainEvent(e: PlainEv, names: Map<string, string>): Plain {
  const msg = String(e.msg ?? '')
  const kind = e.kind || 'log'
  let m: RegExpExecArray | null

  if (kind === 'report' && (m = /^[^:]*?->\s*[^:]+:\s*([\s\S]*)$/.exec(msg))) {
    const p = plainOr(m[1], names, OLD_SUMMARY)
    return { head: `${nameOf(e.agent, names)} reported to ${theName(e.to, names)}: ${p.head}`, detail: p.detail }
  }
  if ((m = /^supervisor \[([^\]]+)\] ([^:]+): ([\s\S]*)$/.exec(msg))) {
    const who = m[2].split(', ').map((w) => nameOf(w.trim(), names)).join(', ')
    const p = splitPlain(m[3])
    const lead = `The supervisor noticed a problem with ${who} (${m[1]})`
    return isPlain(p.head, names.keys())
      ? { head: `${lead}: ${withNames(p.head, names)}`, detail: p.detail }
      : { head: `${lead}.`, detail: m[3].trim() }
  }
  if (kind === 'msg' && (m = /^(\S+) (ordered|asked) (\S+): (?:From \S+: )?([\s\S]*)$/.exec(msg))) {
    const p = splitPlain(m[4])
    const verb = m[2] === 'ordered' ? 'gave' : 'asked'
    const what = m[2] === 'ordered' ? ' an order' : ''
    return { head: `${nameOf(m[1], names)} ${verb} ${nameOf(m[3], names)}${what}: ${withNames(p.head, names)}`, detail: p.detail }
  }
  if (kind === 'verdict' && (m = /^(\S+) (accepted|changes-requested|rejected) ([\s\S]*?'s work)(?:: ([\s\S]*))?$/.exec(msg))) {
    const p = splitPlain(m[4] ?? '')
    const head = `${nameOf(m[1], names)} ${VERDICT_WORD[m[2]]} ${m[3]}${p.head ? `: ${withNames(p.head, names)}` : ''}`
    return { head, detail: p.detail }
  }
  if (kind === 'phase' && (m = /^Phase -> (.*)$/.exec(msg))) {
    return { head: `The run moved to: ${m[1]}`, detail: '' }
  }
  if (kind === 'checkpoint' && (m = /^checkpoint\s*[—-]\s*(?:next:\s*)?([\s\S]*)$/.exec(msg))) {
    // Checkpoints are notes to a successor session, not written for a reader, so the
    // next step stays in the disclosure.
    return { head: 'Saved where it got to, so a fresh session can carry on.', detail: m[1].trim() ? `Next: ${m[1].trim()}` : '' }
  }
  if (kind === 'ask' && (m = /^APPROVAL \(risky\):\s*([\s\S]*)$/.exec(msg))) {
    const p = splitPlain(m[1])
    return { head: `Asked for your approval: ${withNames(p.head, names)}`, detail: p.detail }
  }
  if (kind === 'reply' && (m = /^(\S+) answered:\s*([\s\S]*)$/.exec(msg))) {
    const p = splitPlain(m[2])
    return { head: `${nameOf(m[1], names)} replied: ${withNames(p.head, names)}`, detail: p.detail }
  }
  if (kind === 'status' && (m = /^([^:]+): (working|verifying|waiting|blocked|idle|done|failed)(?: — ([\s\S]*))?$/.exec(msg))) {
    const p = splitPlain(m[3] ?? '')
    if (p.head && echoesState(m[2], p.head)) return { head: `${m[1]}: ${withNames(p.head, names)}`, detail: p.detail }
    const state = { working: 'is working', verifying: 'is checking work', waiting: 'is waiting', blocked: 'is stuck', idle: 'is free', done: 'has finished', failed: 'could not finish' }[m[2]]
    return { head: `${m[1]} ${state}${p.head ? `: ${withNames(p.head, names)}` : ''}`, detail: p.detail }
  }
  const p = splitPlain(msg)
  return { head: withNames(p.head, names), detail: p.detail }
}

/** "Reports to the Office head", from reportsTo. */
export function reportsToLine(reportsTo: string | null | undefined, names: Map<string, string>): string {
  if (!reportsTo) return 'Reports to Rafiul'
  if (reportsTo === 'commander') return 'Reports to the commander, who reports to Rafiul'
  const n = names.get(reportsTo)
  return n ? `Reports to the ${n}` : `Reports to ${reportsTo}`
}

/** Tasks done of tasks owned, and the time left from timeLeft() when there is one. */
export function progressLine(done: number, owned: number, left: string | null): string {
  const tasks = owned === 0 ? 'No task assigned yet.' : `${done} of ${owned} ${owned === 1 ? 'task' : 'tasks'} done.`
  const eta = !left || left === '—' ? 'No finish time given.'
    : left.startsWith('over by') ? `Past its own estimate: ${left}.`
    : `Expects to finish in about ${left}.`
  return `${tasks} ${eta}`
}

/** The kind of a feed line, in a word a person uses. Unknown kinds pass through. */
export const KIND_WORD: Record<string, string> = {
  status: 'update', log: 'note', report: 'report', verdict: 'decision', ask: 'question',
  answer: 'answer', msg: 'message', reply: 'reply', checkpoint: 'progress saved', task: 'task',
  phase: 'run', plan: 'plan', hire: 'joined', run: 'run', cost: 'cost', model: 'model',
}
export function kindWord(kind: string | null | undefined): string {
  const k = kind || 'log'
  return KIND_WORD[k] ?? k
}

// ---- older text, filed before the rule ----------------------------------------------
// Lines filed before the CLI started checking (29 Dec) often open with an id or a path.
// The same narrow test the CLI uses decides whether a first sentence is fit to lead;
// when it is not, a plain stand-in leads and the original moves into the disclosure.

const FILE_EXT = 'mjs|cjs|js|jsx|ts|tsx|json|ndjson|md|mdx|css|scss|html|py|sh|yml|yaml|toml|txt|lock|env'
const PLAIN_AGENT_WORDS = new Set(['commander', 'supervisor', 'manager'])
const PLAIN_CODES = new Set(['Q1', 'Q2', 'Q3', 'Q4', 'H1', 'H2'])

/** True when the sentence carries no task id, finding code, file path or agent id. Mirrors bin/plain-check.mjs. */
export function isPlain(sentence: string, agentIds: Iterable<string> = []): boolean {
  const s = sentence
  if (/(?<![\w/-])r\d+-[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?![\w/])/.test(s)) return false
  for (const m of s.matchAll(/(?<![\w/-])[A-Z]\d+[a-z]?(?:[-.]\d+[a-z]?)?(?![\w/])/g)) if (!PLAIN_CODES.has(m[0])) return false
  if (/https?:\/\//i.test(s)) return false
  if (new RegExp(`(?<![\\w/.-])[\\w-]+\\.(?:${FILE_EXT})(?![\\w])`, 'i').test(s)) return false
  for (const m of s.matchAll(/(?<![\w])(?:\.{1,2}\/|~\/|\/)?(?:[\w@.-]+\/)+[\w@.-]*/g)) {
    const w = m[0].replace(/[.,;:)]+$/, '')
    if (/^(?:\.{1,2}\/|~\/)/.test(w) || (w.match(/\//g) || []).length >= 2) return false
  }
  for (const id of agentIds) {
    if (!id || PLAIN_AGENT_WORDS.has(id.toLowerCase()) || !idLooksLikeCode(id)) continue
    if (new RegExp(`(?<![\\w/'\u2019-])${escapeRe(id)}(?![\\w/-]|\\.\\w)`).test(s)) return false
  }
  return true
}

/** splitPlain, but an unfit first sentence gives way to `fallback` and the whole text becomes the detail. */
export function plainOr(text: string | null | undefined, names: Map<string, string>, fallback: string): Plain {
  const p = splitPlain(text)
  if (!p.head) return p
  if (isPlain(p.head, names.keys())) return { head: withNames(p.head, names), detail: p.detail }
  return { head: fallback, detail: String(text ?? '').trim() }
}

// ---- the state and the task, as one sentence ---------------------------------------
// "Checking Trying to…" glued the state onto the task; "has finished: Finished…" said it
// twice (round 1, th-ux). A task that already opens with its state speaks alone.

const STATE_LABEL: Record<string, string> = {
  working: '', verifying: 'Checking work:', waiting: 'Waiting:', blocked: 'Stuck:',
  idle: 'Free right now.', 'not-started': 'Hired, not started yet.', done: 'Finished:', failed: 'Could not finish:',
}
const STATE_ECHO: Record<string, RegExp> = {
  working: /^work/i, verifying: /^(check|verif|review|test)/i, waiting: /^(wait|hold)/i,
  blocked: /^(stuck|block)/i, done: /^(finish|done|complet)/i, failed: /^(could not|fail)/i, idle: /^(free|idle)/i,
}

export function echoesState(state: string, text: string): boolean {
  return !!STATE_ECHO[state]?.test(text.trim())
}

/** What someone is doing, from their state and the plain head of their task. */
export function doingLine(state: string, head: string): string {
  const label = STATE_LABEL[state] ?? `${state}:`
  const h = head.trim()
  if (state === 'not-started') return h ? `${label} Written down for them: ${h}` : label
  if (!h) return state === 'idle' ? label : `${label || 'Working:'} nothing written down yet.`
  if (state === 'working' || echoesState(state, h) || state === 'idle') return h
  return `${label} ${h}`
}

// ---- who the person is, in plain sentences ----------------------------------------
// Three or four plain sentences lead the Overview tab (BRIEF.md Job 3c): what they do
// here, what they are on now, who they answer to, what they are good at. Every
// sentence obeys PROTOCOL.md section 11: no task ids, no finding codes, no file paths,
// no agent ids. The existing field table still sits below these sentences, so the
// technical detail is one scroll away.

export interface RoleText { title: string; accountable: string; question: string }
export interface SkillText { name: string; resolvedFrom: string | null; description: string | null }

/** One plain sentence about the role: "They design the screens people use." */
export function roleSentence(role: RoleText | null | undefined): string {
  if (!role) return 'No role on file for them yet.'
  const a = (role.accountable || '').trim().replace(/[.!?]+$/, '')
  if (a) {
    const lower = a[0].toLowerCase() + a.slice(1)
    return `They look after ${lower}.`
  }
  const t = (role.title || '').trim().replace(/[.!?]+$/, '')
  if (t) return `Their role is ${t}.`
  return 'No role on file for them yet.'
}

/** One plain sentence about what they are good at, from skill descriptions. */
export function skillsSentence(skills: SkillText[] | null | undefined): string {
  if (!skills || skills.length === 0) return 'No skills on their card yet.'
  const named = skills.filter((s) => s.description && s.description.trim())
  if (named.length === 0) return 'Their skills do not come with a short write-up on this laptop, so what they are good at is on the skill list below.'
  const firsts = named.slice(0, 2).map((s) => firstSentenceOf(s.description!)).filter(Boolean)
  if (firsts.length === 0) return 'What they are good at reads on the skill list below.'
  const joined = firsts.length === 1 ? firsts[0] : `${firsts[0]} ${firsts[1]}`
  return `What they are good at: ${joined}`
}

function firstSentenceOf(s: string): string {
  const t = s.trim()
  const m = /^[\s\S]*?[.!?](?=\s|$)/.exec(t)
  return (m ? m[0] : t).trim()
}

/** One plain sentence on who they answer to and what they are on. */
export function workSentence(state: string, doing: string, bossName: string | null): string {
  const d = (doing || '').trim().replace(/[.!?]+$/, '')
  const boss = bossName ? `, reporting to ${bossName}` : ''
  const verb =
    state === 'idle' ? 'They are free right now'
    : state === 'not-started' ? 'Hired, not started yet'
    : state === 'done' ? 'They have finished what was assigned'
    : state === 'blocked' ? 'They are stuck'
    : state === 'waiting' ? 'They are waiting'
    : state === 'failed' ? 'They could not finish'
    : state === 'verifying' ? 'Right now they are checking work'
    : null
  if (verb) return `${verb}${boss}.`
  if (!d) return `Right now they are at work${boss}.`
  return `Right now they are on ${d}${boss}.`
}

export interface PersonOverview { role: string; work: string; good: string }

/** The three plain sentences that open the Overview tab. */
export function personOverview(
  args: {
    role: RoleText | null | undefined
    skills: SkillText[] | null | undefined
    state: string
    doing: string
    bossName: string | null
  },
): PersonOverview {
  return {
    role: roleSentence(args.role),
    work: workSentence(args.state, args.doing, args.bossName),
    good: skillsSentence(args.skills),
  }
}

/** The designation a reader sees: the role's title if known, otherwise a plain stand-in. */
export function designationLabel(role: RoleText | null | undefined, designation: string | null | undefined): string {
  if (role && role.title) return role.title
  if (designation) return designation.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  return 'No role on file for them yet'
}
