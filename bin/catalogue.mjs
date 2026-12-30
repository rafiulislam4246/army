// Parser for docs/ROLE-CATALOGUE.md. Zero dependencies.
//
// The markdown is the source. `bin/catalogue-check.mjs --write` turns it into
// bin/catalogue.json (which army.mjs reads, so the CLI never parses markdown at
// hire time) and into roles/<designation>/ROLE.md for every load-bearing row.
// `bin/catalogue-check.mjs` with no flag checks the markdown and that the JSON
// and the ROLE.md folders are in step with it.

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export function slugify(s) {
  return String(s).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function clean(cell) {
  return String(cell || '').replace(/\*\*/g, '').replace(/`/g, '').replace(/\s+/g, ' ').trim()
}

// Names used in the "Verified by" column that are not literally a designation's
// name. Each one is the catalogue's own shorthand, resolved to the row it means.
export const VERIFIER_ALIASES = {
  'legal-review': 'general-counsel',
  'pr-manager': 'public-relations-manager',
  'bd-manager': 'business-development-manager',
  'hr-manager': 'human-resources-manager',
  't-and-d-manager': 'training-and-development-manager',
  'operations-manager': 'general-and-operations-manager',
  'qa': 'qa-analyst-and-tester',
}

// Departments are the "## <n>. <Function>" sections that hold a designation table.
export function parseCatalogue(md) {
  const lines = String(md).split('\n')
  const departments = []
  const designations = []
  let dept = null
  let section = null
  for (const line of lines) {
    const h = line.match(/^## (\d+)\.\s+(.+?)\s*$/)
    if (h) { section = { number: Number(h[1]), name: h[2].trim() }; dept = null; continue }
    const row = line.match(/^\|\s*(\d+)\s*\|(.*)\|\s*$/)
    if (!row) continue
    const cells = row[2].split('|').map(c => c.trim())
    if (cells.length < 8) continue
    if (!dept && section) {
      dept = { id: slugify(section.name), name: section.name, section: section.number, floor: departments.length + 1 }
      departments.push(dept)
    }
    const [designation, reportsTo, accountableFor, deliverable, question, verifiedBy, scaleText, source] = cells
    const raw = clean(designation)
    const human = /human:/i.test(raw)
    const cliId = (designation.match(/`([^`]+)`/) || [])[1] || null
    const bare = raw.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
    const aliases = bare.split(' / ').map(slugify).filter(Boolean)
    const sc = clean(scaleText)
    const first = (sc.match(/^(LB|Lux|N\/T)/) || [])[1] || null
    designations.push({
      n: Number(row[1]),
      slug: aliases[0] || '',
      aliases,
      name: bare,
      label: raw,
      cliId,
      human,
      department: dept ? dept.id : null,
      reportsTo: clean(reportsTo),
      accountableFor: clean(accountableFor),
      deliverable: clean(deliverable),
      question: clean(question).replace(/^"|"$/g, ''),
      verifiedBy: clean(verifiedBy),
      scale: first,
      // A row whose scale names LB anywhere — "Lux, LB only on a growth project" — is
      // load-bearing for the projects it names, so it gets a ROLE.md too.
      loadBearing: !human && /\bLB\b/.test(sc),
      scaleText: sc,
      source: clean(source),
    })
  }
  return { departments, designations }
}

// "Controller (budget) + Owner (paid gate)" -> ['controller', 'owner']
export function verifierParties(text) {
  return String(text || '')
    .replace(/\([^)]*\)/g, ' ')
    .split(/,|\+|\bthen\b|\band\b(?= owner)/i)
    .map(p => p.replace(/\b(then|and|signs|for any deploy)\b/gi, ' ').trim())
    .filter(Boolean)
    .map(slugify)
    .filter(Boolean)
}

export function resolveDesignation(designations, party) {
  const p = VERIFIER_ALIASES[party] || party
  if (p === 'owner') return designations.find(d => d.human) || null
  return designations.find(d => d.aliases.includes(p))
    || designations.find(d => d.cliId && d.cliId.replace(/-\*$/, '') === p)
    || designations.find(d => d.aliases.some(a => a.startsWith(`${p}-`) || p.startsWith(`${a}-`)))
    || null
}

const CEO_NAMES = new Set(['ceo', 'chief-executive', 'chief-executive-officer'])

// Returns a list of problems, each a string naming the row. Empty means clean.
export function checkCatalogue(cat) {
  const problems = []
  const { departments, designations } = cat
  if (!designations.length) problems.push('no designation rows found')
  const seenSlug = new Map()
  designations.forEach((d, i) => {
    const tag = `#${d.n} "${d.name}"`
    if (d.n !== i + 1) problems.push(`${tag}: numbered ${d.n}, expected ${i + 1}`)
    if (!d.department) problems.push(`${tag}: no department (row sits outside a function section)`)
    if (!d.slug) problems.push(`${tag}: no designation name`)
    if (!d.deliverable) problems.push(`${tag}: no deliverable`)
    for (const a of d.aliases) {
      if (seenSlug.has(a)) problems.push(`${tag}: name "${a}" collides with #${seenSlug.get(a)}`)
      else seenSlug.set(a, d.n)
    }
    if (!d.scale) problems.push(`${tag}: scale "${d.scaleText}" is not LB, Lux or N/T`)
    if (d.human) return  // the Owner is Rafiul, not an agent: no verifier, never spawned
    if (d.aliases.some(a => CEO_NAMES.has(a)) || CEO_NAMES.has(slugify(d.cliId || ''))) {
      problems.push(`${tag}: an agent designation may not be the CEO — the CEO is the human Owner`)
    }
    const parties = verifierParties(d.verifiedBy)
    if (!d.verifiedBy || /^\(?none\)?$/i.test(d.verifiedBy) || !parties.length) {
      problems.push(`${tag}: no named verifier`)
      return
    }
    for (const p of parties) {
      const v = resolveDesignation(designations, p)
      if (!v) problems.push(`${tag}: verifier "${p}" (from "${d.verifiedBy}") is not a designation in the catalogue`)
      else if (v.n === d.n) problems.push(`${tag}: verifies itself`)
    }
  })
  const humans = designations.filter(d => d.human)
  if (humans.length !== 1) problems.push(`expected exactly 1 human row (the Owner), found ${humans.length}`)
  const ids = new Set()
  for (const dep of departments) {
    if (ids.has(dep.id)) problems.push(`department "${dep.id}" appears twice`)
    ids.add(dep.id)
    if (dep.id === 'ceo') problems.push('a department may not be named ceo')
  }
  return problems
}

export function buildJson(md, sourcePath) {
  const cat = parseCatalogue(md)
  return {
    generatedBy: 'bin/catalogue-check.mjs --write',
    source: sourcePath,
    sourceSha256: crypto.createHash('sha256').update(String(md)).digest('hex'),
    departments: cat.departments,
    designations: cat.designations,
  }
}

export const ROLE_MARKER = '<!-- generated by bin/catalogue-check.mjs from docs/ROLE-CATALOGUE.md; edit the catalogue, not this file -->'

// r5 (staff-guards, order msg-my8kmqgq-t1tz, Rafiul on ask-my8j2f37-ndqr): the generator
// writes the "## Expertise" section itself, with the one Tier line and the one
// "Research status: NOT YET RESEARCHED" line scripts/roles-check.mjs requires, so a
// --write can no longer erase them. A generated doc is never researched: a researched
// doc is hand-written, carries no ROLE_MARKER, and --write keeps it.
// The tier is READ from the table in docs/ROLE-STANDARD.md section 3, where the standard
// keeps it; it is not recomputed here. A designation the table does not list (or no
// standard next to bin/) is written as **unlisted**, which roles-check refuses: never a guess.
const STANDARD_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'ROLE-STANDARD.md')
let standardCache
function readStandard() {
  if (standardCache === undefined) { try { standardCache = fs.readFileSync(STANDARD_FILE, 'utf8') } catch { standardCache = null } }
  return standardCache
}
export function tierFromStandard(slug, text) {
  if (typeof text !== 'string') return null
  const m = text.match(/^## 3\.[^\n]*\n([\s\S]*?)(?=^## \d+\.|(?![\s\S]))/m)
  if (!m) return null
  for (const line of m[1].split('\n')) {
    const cells = line.split('|').map(c => c.trim())
    // | # | `slug` | Department | Tier | ...
    if (cells.length > 4 && cells[2] === `\`${slug}\`` && /^(top|specialist)$/.test(cells[4])) return cells[4]
  }
  return null
}
function expertiseSection(d, standardText) {
  const tier = tierFromStandard(d.slug, standardText)
  const tierLine = tier
    ? `Tier: **${tier}** (docs/ROLE-STANDARD.md, section 3)`
    : `Tier: **unlisted** (docs/ROLE-STANDARD.md, section 3, does not list ${d.slug})`
  return `
## Expertise

${tierLine}

Research status: NOT YET RESEARCHED

This file is the catalogue row for the job, generated from docs/ROLE-CATALOGUE.md. It says
what the job is accountable for. It holds no researched expertise: no trade practice, no
sources, no skills chosen for the trade. Do not read it as a researched role. Run 6
researches it to docs/ROLE-STANDARD.md and replaces this section. Until then, an agent
hired as this designation works from the skills its hiring brief names and from that
brief's own research.
`
}

// opts.standardText: the standard's text, for tests; default reads docs/ROLE-STANDARD.md.
export function roleMarkdown(d, cat, opts = {}) {
  const standardText = 'standardText' in opts ? opts.standardText : readStandard()
  const dept = cat.departments.find(x => x.id === d.department)
  const verifiers = verifierParties(d.verifiedBy)
    .map(p => resolveDesignation(cat.designations, p))
    .filter(Boolean)
    .map(v => (v.human ? 'the Owner (Rafiul)' : `\`${v.slug}\``))
  return `${ROLE_MARKER}
# ${d.name}

Designation \`${d.slug}\` · catalogue row #${d.n} · department **${dept ? dept.name : d.department}** (floor ${dept ? dept.floor : '?'})
${d.aliases.length > 1 ? `\nAlso answers to: ${d.aliases.slice(1).map(a => `\`${a}\``).join(', ')}\n` : ''}${d.cliId ? `\nCLI identifier today: \`${d.cliId}\`\n` : ''}
| | |
|---|---|
| Accountable for | ${d.accountableFor} |
| Deliverable | ${d.deliverable} |
| The one question it answers | ${d.question} |
| Reports to | ${d.reportsTo} |
| Verified by | ${d.verifiedBy}${verifiers.length ? ` (${verifiers.join(', ')})` : ''} |
| Scale | ${d.scaleText} |
| Source | ${d.source} |

**Default model:** the catalogue does not set one. The CLI default for the agent's
CLI role applies (opus for tech-head, qa and commander; sonnet otherwise) unless the
hiring brief says otherwise.

**Skills to load:** the catalogue names none. The hiring brief names them, and the
CLI refuses any name that does not resolve on this laptop. Expertise comes from named
skills, then \`TRAINING.md\` in this folder, then the brief's recon — never from a line
saying "you are an expert".

A verifier never reports to the role it verifies.
${expertiseSection(d, standardText)}`
}
