// org-lib: the one place that decides which folder a run lives in (step O2 of
// docs/PLAN-ORGANIZATIONS.md, section 2 "The layout").
//
// Without orgs.json there are no offices and every run is in runs/, as it always was.
// With it, a run is in its own office's folder, orgs/<org>/runs/<runId>/, or still in the
// old runs/. New runs are made in runs/ until step O3 gives a command its office.
//
// orgs.json: { "orgs": [ { "id": "nexxorex", "name": "Nexxorex", "apart": false } ] }
//
// A damaged orgs.json is an error that names the file. Reading it as "no offices" would show
// the old folder in place of an office's own, and nobody would know why.

import fs from 'node:fs'
import path from 'node:path'

const RUNS = 'runs'
const THREADS = 'threads'
const OFFICES = 'orgs'
const LIST = 'orgs.json'
// It becomes a folder name. Small letters only: this disk takes `Work` and `work` for one folder.
const ORG_ID = /^[a-z0-9][a-z0-9-]{0,60}$/

function orgError(msg) { const e = new Error(msg); e.code = 'ORG_FOLDERS'; return e }

export function offices(root) {
  const file = path.join(root, LIST)
  const damaged = (why) => orgError(`${file} is unreadable (${why}). It says which office a run belongs to, so nothing was read from ${RUNS}/ in its place. A human must repair it.`)
  let raw
  try { raw = fs.readFileSync(file, 'utf8') } catch (e) {
    // A link that points nowhere is a list that is there and cannot be read.
    if (e.code === 'ENOENT' && !fs.lstatSync(file, { throwIfNoEntry: false })) return []
    throw damaged(e.message)
  }
  let list
  try { list = JSON.parse(raw).orgs } catch (e) { throw damaged(e.message) }
  if (!Array.isArray(list)) throw damaged('orgs is not a list')
  const ids = list.map(o => o && o.id)
  for (const [i, id] of ids.entries()) {
    if (typeof id !== 'string' || !ORG_ID.test(id)) throw damaged(`${JSON.stringify(id)} is not an office id`)
    if (ids.indexOf(id) !== i) throw damaged(`office ${id} is in it twice`)
  }
  return list
}

// Every folder that holds runs: each office's own, then the old one.
function folders(root) {
  return [...offices(root).map(o => path.join(root, OFFICES, o.id, RUNS)), path.join(root, RUNS)]
}

// The folder of one run. For a run that is nowhere, the place where it would be made.
export function runPath(root, runId) {
  const places = folders(root).map(f => path.join(f, runId))
  const found = places.length > 1 ? places.filter(p => fs.existsSync(p)) : places
  if (found.length > 1) throw orgError(`run ${runId} is in ${found.length} folders: ${found.join(', ')}. A run has one folder, so nothing was done. A human must say which one is right.`)
  return found[0] || places.at(-1)
}

// Every entry of every folder that holds runs, as { runId, dir }.
export function runDirs(root) {
  return folders(root).filter(f => fs.existsSync(f))
    .flatMap(f => fs.readdirSync(f).map(runId => ({ runId, dir: path.join(f, runId) })))
}

// The folder of the conversations (S8). It is outside runs/, because one may begin before a run.
// An office's own, orgs/<org>/threads/, comes with step O3; until then a damaged orgs.json is
// an error here too.
export function threadsPath(root) {
  offices(root)
  return path.join(root, THREADS)
}

// The folder of the run that a file is part of, or null when it is part of none.
export function runDirOf(root, file) {
  for (const f of folders(root)) {
    const rel = path.relative(f, file)
    if (!rel.startsWith('..') && !path.isAbsolute(rel) && rel.includes(path.sep)) return path.join(f, rel.split(path.sep)[0])
  }
  return null
}
