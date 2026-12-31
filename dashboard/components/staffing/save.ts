// /staffing, server side: reading the sources and writing the one plan file.
// Node only, and no local imports, so dashboard/test/staffing.test.ts can run it
// against a scratch copy of army/. The route composes this with model.ts.
//
// Writes exactly one kind of file: <root>/staffing/<runId>.plan.json. The run id is
// the only input that reaches the path, it must name a run that exists, and the
// resolved path is checked to sit inside <root>/staffing/ before anything is written.
// It is outside runs/ on purpose: run:list, the snapshot and the supervisor scan
// runs/ for army.json, so a plan here can never be mistaken for a run.

import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const RUN_ID = /^[a-z0-9][a-z0-9._-]*$/i
const SLUG = /^[a-z0-9][a-z0-9-]*$/

export function staffingDir(root: string): string {
  return path.join(root, 'staffing')
}

/** The plan file for a run, or null when the id is not a run on disk or would leave the folder. */
export function planFileFor(root: string, runsDir: string, runId: string): string | null {
  if (typeof runId !== 'string' || !RUN_ID.test(runId) || runId.includes('..')) return null
  if (!fs.existsSync(path.join(runsDir, runId, 'army.json'))) return null
  const dir = path.resolve(staffingDir(root))
  const file = path.resolve(dir, `${runId}.plan.json`)
  if (path.dirname(file) !== dir) return null
  return file
}

export function writePlanFile(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`)
  fs.renameSync(tmp, file)
}

export function readSavedPlans(root: string): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  let names: string[] = []
  try { names = fs.readdirSync(staffingDir(root)) } catch { return out }
  for (const n of names) {
    const m = /^([a-z0-9][a-z0-9._-]*)\.plan\.json$/i.exec(n)
    if (!m) continue
    try { out[m[1]] = JSON.parse(fs.readFileSync(path.join(staffingDir(root), n), 'utf8')) } catch { /* unreadable: not shown */ }
  }
  return out
}

export function readRoleTexts(root: string): { slug: string; text: string }[] {
  const dir = path.join(root, 'roles')
  let names: string[] = []
  try { names = fs.readdirSync(dir) } catch { return [] }
  return names.sort().flatMap((slug) => {
    const f = path.join(dir, slug, 'ROLE.md')
    if (!SLUG.test(slug) || !fs.existsSync(f)) return []
    return [{ slug, text: fs.readFileSync(f, 'utf8') }]
  })
}

export function readText(root: string, rel: string): string | null {
  try { return fs.readFileSync(path.join(root, rel), 'utf8') } catch { return null }
}

/** Department ids the CLI accepts: bin/catalogue.json, the file placeAgent() reads. */
export function catalogueDepartments(root: string): string[] {
  try {
    const c = JSON.parse(fs.readFileSync(path.join(root, 'bin', 'catalogue.json'), 'utf8')) as { departments?: { id: string }[] }
    return (c.departments ?? []).map((d) => d.id)
  } catch { return [] }
}

function run(cmd: string, args: string[], opts: { cwd: string; env?: NodeJS.ProcessEnv; timeout?: number }): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd: opts.cwd, env: opts.env, timeout: opts.timeout ?? 20000, maxBuffer: 8 << 20 }, (err, stdout, stderr) => {
      const code = err ? (typeof (err as { code?: unknown }).code === 'number' ? (err as { code: number }).code : 1) : 0
      resolve({ code, stdout: String(stdout), stderr: String(stderr) })
    })
  })
}

/** bin/, catalogue, company.json, capabilities.json and this run's army.json only, in a fresh temp folder. The caller removes it. */
function practiceCopy(root: string, runsDir: string, runId: string): string {
  const box = fs.mkdtempSync(path.join(os.tmpdir(), 'army-staffing-'))
  try {
    fs.mkdirSync(path.join(box, 'bin'))
    for (const f of fs.readdirSync(path.join(root, 'bin'))) {
      if (/\.(mjs|json)$/.test(f)) fs.copyFileSync(path.join(root, 'bin', f), path.join(box, 'bin', f))
    }
    for (const f of ['company.json', 'capabilities.json']) {
      if (fs.existsSync(path.join(root, f))) fs.copyFileSync(path.join(root, f), path.join(box, f))
    }
    fs.mkdirSync(path.join(box, 'runs', runId), { recursive: true })
    fs.copyFileSync(path.join(runsDir, runId, 'army.json'), path.join(box, 'runs', runId, 'army.json'))
    return box
  } catch (e) {
    fs.rmSync(box, { recursive: true, force: true })
    throw e
  }
}

/** The CLI's own words: what it printed, without its name in front and without its warnings. */
const cliWords = (r: { stdout: string; stderr: string }) =>
  (r.stderr || r.stdout).split('\n').map((l) => l.replace(/^army: /, '')).filter((l) => l && !/^army: warning/.test(l)).join(' ').trim()

/**
 * Run the real `army plan --file` on a throwaway copy, in a temp folder that is
 * removed afterwards. Same code, same refusals (role, model, designation,
 * department, skills that do not resolve on this laptop, a role change on an id),
 * and nothing in army/ is touched.
 */
export async function cliDryRun(root: string, runsDir: string, runId: string, plan: unknown): Promise<{ ok: boolean; code: number; message: string; agents: number | null }> {
  const box = practiceCopy(root, runsDir, runId)
  try {
    const planFile = path.join(box, 'plan.json')
    fs.writeFileSync(planFile, JSON.stringify(plan))
    const env = { ...process.env }
    delete env.ARMY_SKIP_SKILL_CHECK
    const r = await run(process.execPath, [path.join(box, 'bin', 'army.mjs'), 'plan', '--run', runId, '--file', planFile], { cwd: box, env })
    let agents: number | null = null
    if (r.code === 0) {
      try { agents = (JSON.parse(fs.readFileSync(path.join(box, 'runs', runId, 'army.json'), 'utf8')) as { agents: unknown[] }).agents.length } catch { agents = null }
    }
    return { ok: r.code === 0 && agents !== null, code: r.code, message: cliWords(r), agents }
  } finally {
    fs.rmSync(box, { recursive: true, force: true })
  }
}

// ------------------------------------------------------------------ one new person

/** What `army hire` is given. No value may begin with `--`: the CLI would read it as an option of its own. */
export interface NewPerson {
  runId: string
  id: string
  name: string
  title: string
  role: string
  designation: string
  model: string
  reportsTo: string
  skills: string[]
}

/**
 * `army hire` for one new person: `trial` on a throwaway copy, otherwise for real in `root`.
 * The copy holds one run, so only the real command counts the people at work on every run.
 * No watcher is started by either, and nothing in the server's own environment loosens a check.
 */
export async function cliHire(root: string, runsDir: string, p: NewPerson, { trial }: { trial: boolean }): Promise<{ ok: boolean; message: string }> {
  const at = trial ? practiceCopy(root, runsDir, p.runId) : root
  try {
    const env: NodeJS.ProcessEnv = { ...process.env, ARMY_SUPERVISOR: 'off' }
    delete env.ARMY_SKIP_SKILL_CHECK
    delete env.ARMY_SUPERVISOR_SELF
    const argv = ['hire', '--run', p.runId, '--id', p.id, '--name', p.name, '--title', p.title, '--role', p.role,
      '--designation', p.designation, '--model', p.model, '--reports-to', p.reportsTo, ...(p.skills.length ? ['--skills', p.skills.join(',')] : [])]
    // The real one waits up to 20 seconds each for the lock of the run and of company.json.
    const r = await run(process.execPath, [path.join(at, 'bin', 'army.mjs'), ...argv], { cwd: at, env, timeout: trial ? 20000 : 60000 })
    return { ok: r.code === 0, message: cliWords(r) || `exit ${r.code}` }
  } finally {
    if (trial) fs.rmSync(at, { recursive: true, force: true })
  }
}

// ------------------------------------------------------------------ the cost ledger, per model

type Fig = { value: number | null; source: string }
interface StateOut {
  army?: { agents?: { id: string; model?: string }[] }
  cost?: { agents?: Record<string, { tokens: Fig; usd: Fig }> }
}

export interface ModelFigureOut {
  model: string
  agents: number
  tokensMean: number | null
  usdMean: number | null
  source: string
}

/**
 * Per-model figures from every run that has a costs.json, read through
 * `army state --run <id>` (the same command /costs reads, so the two cannot disagree).
 * A model with no recorded agent is absent, so the screen says "not measured".
 */
export async function modelFigures(root: string, runsDir: string): Promise<ModelFigureOut[]> {
  let runs: string[] = []
  try { runs = fs.readdirSync(runsDir).filter((d) => RUN_ID.test(d) && fs.existsSync(path.join(runsDir, d, 'costs.json')) && fs.existsSync(path.join(runsDir, d, 'army.json'))) } catch { return [] }
  const tok: Record<string, { id: string; run: string; v: number }[]> = {}
  const usd: Record<string, number[]> = {}
  for (const id of runs.sort()) {
    const r = await run(process.execPath, [path.join(root, 'bin', 'army.mjs'), 'state', '--run', id], { cwd: root })
    if (r.code !== 0) continue
    let s: StateOut
    try { s = JSON.parse(r.stdout) as StateOut } catch { continue }
    for (const a of s.army?.agents ?? []) {
      const c = s.cost?.agents?.[a.id]
      if (!c || !a.model) continue
      if (typeof c.tokens?.value === 'number') (tok[a.model] ??= []).push({ id: a.id, run: id, v: c.tokens.value })
      if (typeof c.usd?.value === 'number') (usd[a.model] ??= []).push(c.usd.value)
    }
  }
  return Object.keys(tok).sort().map((model) => {
    const list = tok[model]
    const mean = Math.round(list.reduce((x, y) => x + y.v, 0) / list.length)
    const u = usd[model]
    const runsNamed = [...new Set(list.map((x) => x.run))].join(', ')
    return {
      model,
      agents: list.length,
      tokensMean: mean,
      usdMean: u && u.length ? Math.round((u.reduce((x, y) => x + y, 0) / u.length) * 100) / 100 : null,
      source: `army state, costs.json of ${runsNamed}: ${list.length} ${model} agent${list.length === 1 ? '' : 's'} with recorded tokens (${list.map((x) => `${x.id}=${x.v}`).join(', ')}), mean ${mean} per agent`
        + (u && u.length ? `; ${u.length} with priced dollars` : '; no entry cites a price, so dollars are not measured'),
    }
  })
}
