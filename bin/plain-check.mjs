// r3-plain (staff-plain, Job 5): the first sentence of anything a person reads is plain.
//
// PROTOCOL.md section 11. A report --summary, an ask --question and --detail, a
// status --task, a log --msg and a verdict --reason open with one sentence a
// non-technical reader understands. This is the narrow, mechanical half of that rule:
// the first sentence may not carry a task id, a finding code, a file path or an agent
// id of the run. It does not judge prose; the head reads the rest by eye.
// --evidence is never checked: evidence is proof, and proof stays technical.

// The flags checked, per command.
export const PLAIN_FIELDS = {
  report: ['summary'],
  ask: ['question', 'detail'],
  status: ['task'],
  log: ['msg'],
  verdict: ['reason'],
}

// ask --detail doubles as the evidence autopilot reads (the CLI help calls it
// "evidence so far", and bin/autopilot-detail.mjs decides a rerun from it), so a
// command or a file name may lead it. Ids, codes and agent ids still may not.
const PATHS_ALLOWED = new Set(['ask.detail'])

// Agent ids that are also ordinary English words a reader understands.
const PLAIN_AGENT_WORDS = new Set(['commander', 'supervisor', 'manager'])

const FILE_EXT = 'mjs|cjs|js|jsx|ts|tsx|json|ndjson|md|mdx|css|scss|html|py|sh|yml|yaml|toml|txt|lock|env'

// Text up to the first blank line, then up to the first . ! or ? followed by a space
// or the end. A dot inside a name (Card.tsx, 127.0.0.1) does not end the sentence.
export function firstSentence(text) {
  const para = String(text ?? '').split(/\n\s*\n/)[0]
  const m = para.match(/^[\s\S]*?[.!?](?=\s|$)/)
  return (m ? m[0] : para).trim()
}

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }

// A whole-token match: not glued to letters, digits, hyphens, underscores, slashes or
// an apostrophe (so the s of "board's" is never an id). Case-sensitive: ids are lower
// case, and "Staff" at the start of a sentence is a word.
function hasToken(sentence, token) {
  const re = new RegExp(`(?<![\\w/'\u2019-])${escapeRe(token)}(?![\\w/-]|\\.\\w)`)
  return re.test(sentence)
}

// An agent id is checked only when it cannot be an ordinary word: it carries a hyphen
// or a digit (th-ux, staff-2, qa1), or it is a vowel-less abbreviation of three or more
// letters (mgr). "staff", "designer" and "s" are left alone (round 1, th-ux).
export function idLooksLikeCode(id) {
  if (/[-\d_]/.test(id)) return true
  return id.length >= 3 && !/[aeiouy]/i.test(id)
}

// Quarter and half-year names read as plain words, not finding codes.
const PLAIN_CODES = new Set(['Q1', 'Q2', 'Q3', 'Q4', 'H1', 'H2'])

// Every forbidden thing in the first sentence, as { kind, word }.
export function plainFindings(text, army = {}, { paths = true } = {}) {
  const s = firstSentence(text)
  const found = []
  const seen = new Set()
  const add = (kind, word) => { const k = `${kind}:${word}`; if (!seen.has(k)) { seen.add(k); found.push({ kind, word }) } }

  // File paths: a slash with a file extension, ./ ../ ~/, or two or more slashes;
  // or a bare file name with a code extension (army.mjs). A single /page is a page.
  if (paths) for (const m of s.matchAll(/(?<![\w])(?:\.{1,2}\/|~\/|\/)?(?:[\w@.-]+\/)+[\w@.-]*/g)) {
    const w = m[0].replace(/[.,;:)]+$/, '')
    const slashes = (w.match(/\//g) || []).length
    const lead = /^(?:\.{1,2}\/|~\/)/.test(w)
    const ext = new RegExp(`\\.(?:${FILE_EXT})$`, 'i').test(w)
    if (/^\/\/|^https?:/i.test(w)) continue
    if (lead || ext || slashes >= 2) add('file path', w)
  }
  if (paths) for (const m of s.matchAll(new RegExp(`(?<![\\w/.-])[\\w-]+\\.(?:${FILE_EXT})(?![\\w])`, 'gi'))) {
    if (![...seen].some(k => k.startsWith('file path:') && k.includes(m[0]))) add('file path', m[0])
  }
  // URLs count as paths too.
  if (paths) for (const m of s.matchAll(/https?:\/\/\S+/gi)) add('file path', m[0].replace(/[.,;:)]+$/, ''))

  // Task ids: any task of this run, and the rN-name shape of every run.
  for (const t of army.tasks || []) if (t && t.id && idLooksLikeCode(String(t.id)) && hasToken(s, String(t.id))) add('task id', String(t.id))
  for (const m of s.matchAll(/(?<![\w/-])r\d+-[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?![\w/])/g)) add('task id', m[0])

  // Finding codes: one capital letter and a number, F12, M5b, X1-5, T15.7.
  for (const m of s.matchAll(/(?<![\w/-])[A-Z]\d+[a-z]?(?:[-.]\d+[a-z]?)?(?![\w/])/g)) if (!PLAIN_CODES.has(m[0])) add('finding code', m[0])

  // Agent ids of the run, except the ones that are plain English words.
  for (const a of army.agents || []) {
    const id = a && a.id ? String(a.id) : ''
    if (!id || PLAIN_AGENT_WORDS.has(id.toLowerCase()) || !idLooksLikeCode(id)) continue
    if (hasToken(s, id)) add('agent id', id)
  }
  return found
}

// A refusal message, or null when the first sentence is plain.
export function plainRefusal(text, army = {}, flag = null, opts = {}) {
  if (typeof text !== 'string' || text.trim() === '') return null
  const found = plainFindings(text, army, opts)
  if (!found.length) return null
  const what = found.map(f => `${f.kind} "${f.word}"`).join(', ')
  return `refused: the first sentence${flag ? ` of --${flag}` : ''} carries ${what}. `
    + 'A person reads that sentence first, and an id, code or path means nothing to them. '
    + 'Say what changed in everyday words, and name people by their job ("the Office head"). '
    + 'Put the ids, codes and paths after the first sentence, where they are welcome. '
    + 'Example: "Agent cards no longer cut off long job titles. r3-chart, F3, components/chart/Card.tsx." '
    + '(PROTOCOL.md section 11; --evidence is never checked.)'
}

// For bin/army.mjs: the refusal for this command's checked flags, or null.
export function commandRefusal(cmd, flags, army) {
  for (const flag of PLAIN_FIELDS[cmd] || []) {
    const v = flags[flag]
    if (typeof v !== 'string') continue
    const why = plainRefusal(v, army, flag, { paths: !PATHS_ALLOWED.has(`${cmd}.${flag}`) })
    if (why) return why
  }
  return null
}
