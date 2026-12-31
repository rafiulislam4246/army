// File-state layer for the Army dashboard. Node runtime only.
// The army CLI (army/bin/army.mjs) writes these files; this module reads them
// and applies the few writes the dashboard is allowed to make.

import fs from 'node:fs'
import path from 'node:path'

export const RUNS = process.env.ARMY_RUNS
  ? path.resolve(process.env.ARMY_RUNS)
  : path.resolve(process.cwd(), '..', 'runs')

/** The conversations, beside the runs: one may begin before any run (bin/org-lib.mjs threadsPath). */
export const THREADS = path.join(path.dirname(RUNS), 'threads')

import type { ArmyEvent, Control, Message, Run, Snapshot } from './types'
import { readApprovalsText } from './approvals'
import { stillLocked } from './lock'
import { threadsForFeed, threadsStamp } from './thread'

export type * from './types'

// ---------------------------------------------------------------- io

export function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T
  } catch {
    return fallback
  }
}

/**
 * Read a file that a route is about to write back. A missing file gives the
 * fallback; a file that exists but is not a JSON object gives an error, so the
 * caller refuses to write instead of replacing a corrupt file with defaults
 * (qa-gates S1b in the CLI; the same flaw lived in these routes).
 */
export function readJsonForWrite<T extends object>(
  file: string,
  fallback: T,
): { ok: true; data: T } | { ok: false; error: string } {
  let raw: string
  try {
    raw = fs.readFileSync(file, 'utf8')
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { ok: true, data: fallback }
    return { ok: false, error: `cannot read ${path.basename(file)}: ${(e as Error).message}` }
  }
  try {
    const data = JSON.parse(raw) as unknown
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, error: `${path.basename(file)} is not a JSON object` }
    }
    return { ok: true, data: data as T }
  } catch (e) {
    return { ok: false, error: `${path.basename(file)} is not valid JSON (${(e as Error).message})` }
  }
}

export function writeJson(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2))
  // The last moment before it lands. Lost the lock: what is on disk now is newer than `data`.
  try { stillLocked() } catch (e) { fs.rmSync(tmp, { force: true }); throw e }
  fs.renameSync(tmp, file)
}

export function tailEvents(runId: string, n = 200): ArmyEvent[] {
  const file = path.join(RUNS, runId, 'events.ndjson')
  if (!fs.existsSync(file)) return []
  const lines = fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean)
  return lines
    .slice(-n)
    .map((l) => {
      try {
        return JSON.parse(l) as ArmyEvent
      } catch {
        return null
      }
    })
    .filter((e): e is ArmyEvent => e !== null)
}

const DEFAULT_CONTROL: Control = { autopilot: false, paused: false, stopRequested: false }

export function snapshot(): Snapshot {
  const talks = threadsForFeed(THREADS)
  if (!fs.existsSync(RUNS)) return { runs: [], at: new Date().toISOString(), ...talks }
  const runs = fs
    .readdirSync(RUNS)
    .filter((d) => fs.existsSync(path.join(RUNS, d, 'army.json')))
    .map((d) => {
      const army = readJson<Partial<Run>>(path.join(RUNS, d, 'army.json'), {})
      // approvals.json is read defensively (qa-gates S1-S8): coerced, never thrown on,
      // and an unreadable file is reported on the run instead of silently emptied.
      let raw: string | null = null
      try { raw = fs.readFileSync(path.join(RUNS, d, 'approvals.json'), 'utf8') } catch { raw = null }
      const approvals = readApprovalsText(raw)
      const messages = readJson<{ items?: unknown }>(path.join(RUNS, d, 'messages.json'), { items: [] }).items
      return {
        ...army,
        agents: Array.isArray(army.agents) ? army.agents : [],
        control: readJson<Control>(path.join(RUNS, d, 'control.json'), DEFAULT_CONTROL),
        approvals: approvals.items,
        approvalsError: approvals.error,
        approvalsOpenAtLeast: approvals.openAtLeast,
        messages: Array.isArray(messages) ? (messages as Message[]) : [],
        events: tailEvents(d),
      } as Run
    })
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
  return { runs, at: new Date().toISOString(), ...talks }
}

export function fingerprint(): string {
  return runsStamp() + threadsStamp(THREADS)
}

function runsStamp(): string {
  if (!fs.existsSync(RUNS)) return '0'
  const parts: string[] = []
  for (const d of fs.readdirSync(RUNS)) {
    const dir = path.join(RUNS, d)
    try {
      if (!fs.statSync(dir).isDirectory()) continue
    } catch {
      continue
    }
    for (const f of fs.readdirSync(dir)) {
      try {
        const s = fs.statSync(path.join(dir, f))
        parts.push(`${d}/${f}:${s.mtimeMs}:${s.size}`)
      } catch {
        // file vanished mid-scan
      }
    }
  }
  return parts.join('|')
}

export function safeRun(runId: unknown): string | null {
  if (typeof runId !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/i.test(runId)) return null
  const dir = path.join(RUNS, runId)
  if (!path.resolve(dir).startsWith(path.resolve(RUNS) + path.sep)) return null
  if (!fs.existsSync(path.join(dir, 'army.json'))) return null
  return dir
}

export function appendEvent(runId: string, event: Omit<ArmyEvent, 'at'>): void {
  const file = path.join(RUNS, runId, 'events.ndjson')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.appendFileSync(file, `${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`)
  writeJson(path.join(RUNS, runId, 'heartbeat.json'), { at: new Date().toISOString() })
}
