// The run lock, shared with the CLI. Node runtime only.
//
// Every write to a run is read, change, write back. bin/army.mjs (withLock, lockDir)
// makes the directory <run>/.lock before it reads and removes it after it writes, so
// two commands never overwrite each other. The write routes take the same lock, or a
// message sent from the dashboard while an agent was filing could vanish.
//
// Same path and same rule as bin/run-lock.mjs, which explains it: a token file named after
// the holder, a takeover that only one process can win, and never from a process that still
// runs. Change one, change both.

import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

/** A lock older than this belongs to a process that died, if that process is gone: LOCK_STALE_MS in bin/run-lock.mjs. */
const LOCK_STALE_MS = 10_000
/** Longer than the stale rule, so a dead process never makes a write fail. */
const LOCK_WAIT_MS = 12_000
const CLAIM = 'claim'
/** SAVED_HEADER in lib/postWrite.ts, which the page reads. Written out here so this file loads on its own, as test/lock-worker.mjs loads it. */
const SAVED = 'x-army-saved'
const MODE = 0o700

const quiet = (fn: () => void) => { try { fn() } catch { /* already gone */ } }

/** Is the process that made this token still there? One that started later is somebody else. */
function running(token: string): boolean {
  const [pid, since] = token.split('-').map(Number)
  try { process.kill(pid, 0) } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ESRCH') return false }
  const out = String(spawnSync('ps', ['-o', 'stat=,lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).stdout || '').trim()
  if (!out) return true
  if (out.startsWith('Z')) return false
  return !(Date.parse(out.replace(/^\S+\s+/, '')) > since + 2000)
}

/** The dead lock at this path, or null when it is free, young, or held by a living process. */
function deadLock(lock: string): { ino: number; born: number; entry: string | null } | null {
  try {
    const d = fs.statSync(lock)
    if (Date.now() - d.mtimeMs <= LOCK_STALE_MS) return null
    const names = fs.readdirSync(lock)
    const tokens = names.filter((n) => n !== CLAIM)
    if (tokens.some(running)) return null
    if (fs.statSync(lock).mtimeMs !== d.mtimeMs) return null
    return { ino: d.ino, born: d.birthtimeMs, entry: tokens[0] ?? names[0] ?? null }
  } catch {
    return null
  }
}

/** One attempt, with no await in it. The token's path when this call now holds the lock. */
function tryLock(lock: string): string | null {
  const name = `${process.pid}-${Math.round(performance.timeOrigin)}-${randomBytes(8).toString('hex')}`
  const token = path.join(lock, name)
  const claim = path.join(lock, CLAIM)
  let dead: ReturnType<typeof deadLock> = null
  try {
    fs.mkdirSync(lock, MODE)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    dead = deadLock(lock)
    if (!dead) return null
  }
  try {
    if (dead?.entry) fs.renameSync(path.join(lock, dead.entry), token)
    else {
      fs.writeFileSync(claim, '', { flag: 'wx' })
      if (fs.readdirSync(lock).some((n) => n !== CLAIM)) { quiet(() => fs.unlinkSync(claim)); return null }
      fs.renameSync(claim, token)
    }
    const d = fs.statSync(lock)
    const same = dead ? d.ino === dead.ino && d.birthtimeMs === dead.born : (d.mode & 0o777) === MODE
    if (same && fs.readdirSync(lock).every((n) => n === name || n === CLAIM)) return token
  } catch { /* someone else was faster at one of these steps */ }
  quiet(() => fs.unlinkSync(token))
  return null
}

/** The token of the write that is running now. One is enough: `write` below has no await in it. */
let writing: string | null = null

class LockLost extends Error {}

/** Called by writeJson just before a save lands: throws when the running write no longer has its lock. Outside a lock it does nothing. */
export function stillLocked(): void {
  if (writing && !fs.existsSync(writing)) throw new LockLost('the lock was lost')
}

/**
 * Hold a run's lock across `write`, which must do the whole read, change and write.
 * `write` is synchronous on purpose: an async one does not type-check, so nothing can
 * be awaited, and no child process waited for, while the lock is held.
 *
 * Waiting uses a timer, so the server keeps answering. When the lock cannot be had,
 * `write` never runs and the caller gets a 503 that says nothing was saved.
 *
 * `what` is how those replies name the thing being saved. A conversation has a lock of its
 * own in its own folder (app/api/thread/route.ts), so there it is not "this run".
 */
export async function withRunLock(dir: string, write: () => Response, what: `this ${string}` = 'this run'): Promise<Response> {
  const lock = path.join(dir, '.lock')
  let token: string | null = null
  const giveUpAt = performance.now() + LOCK_WAIT_MS
  try {
    while (!(token = tryLock(lock))) {
      if (performance.now() >= giveUpAt) {
        return Response.json({ error: `Nothing was saved. Something else has been saving ${what} for 12 seconds. Try again in a moment.` }, { status: 503, headers: { [SAVED]: 'no' } })
      }
      await sleep(20 + Math.random() * 60)
    }
  } catch (e) {
    return Response.json({ error: `Nothing was saved. ${what.replace('this', 'This')} could not be locked: ${(e as Error).message}` }, { status: 503, headers: { [SAVED]: 'no' } })
  }
  const held = token
  try {
    writing = held
    const response = write()
    // Lost while it was writing: another writer may have saved over it, so it is not a success.
    stillLocked()
    return response
  } catch (e) {
    if (!(e instanceof LockLost)) throw e
    return Response.json({ error: `This may not have been saved, because something else took over ${what} while it was saving. Look at ${what.replace('this', 'the')}, then try again if it is missing.` }, { status: 503, headers: { [SAVED]: 'maybe' } })
  } finally {
    writing = null
    // Our own token first. When it is gone, the lock there now is somebody else's.
    let ours = true
    try { fs.unlinkSync(held) } catch { ours = false }
    if (ours) quiet(() => fs.rmdirSync(lock))
  }
}
