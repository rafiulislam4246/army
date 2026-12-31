// The lock around every read, change and write of a run's files, and of company.json.
// s-stale (staff-cli, 30 Dec 2026). dashboard/lib/lock.ts holds the same rule in TypeScript,
// because the dashboard cannot import from bin/. Change one, change both:
// test/lock-stress.test.js runs the two against each other.
//
// The lock is the directory `.lock`; making it is atomic. The holder puts one file in it,
// its token, named <pid>-<when that process started>-<random>. A token is never used twice, which is what the old code
// lacked: two waiters both saw a dead lock, and the slower one removed the lock the faster
// one had just made, because on disk the two looked the same.
//
//   Take over  A lock is dead when it is more than 10 seconds old and its holder's process is
//              gone. It is taken over by renaming the dead holder's token to one's own: a
//              rename from one name succeeds for one process only.
//   No token   Left by the older code, or by a process that died on the way in. Waiters
//              settle it with the file `claim`, which only one can create.
//   Living     A holder whose process still runs is never taken over, however old its lock:
//              after a laptop's sleep every lock looks old. If it hangs, waiters give up with
//              an error that names it.
//   Release    A holder removes its own token first, and the directory only when empty. So one
//              that did lose its lock cannot remove the next holder's.
//
// Beside a process running the older code (an empty `.lock`, a plain rmdir to take over): its
// rmdir fails on a directory with a token in it. The instant between mkdir and token is
// covered by `same` below: a lock made here has mode 0700, the older code's has not. An older
// holder leaves no name, so its lock is judged by age alone, as before.

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'

export const LOCK_STALE_MS = 10000
const CLAIM = 'claim'
const MODE = 0o700
const quiet = (fn) => { try { fn() } catch { /* already gone */ } }

// Is the process that made this token still there? A dead one's number is given out again, so
// a process that started later than the token says is somebody else.
function running(token) {
  const [pid, since] = token.split('-').map(Number)
  try { process.kill(pid, 0) } catch (e) { if (e.code === 'ESRCH') return false }
  const out = String(spawnSync('ps', ['-o', 'stat=,lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).stdout || '').trim()
  if (!out) return true   // ps could not say: leave the lock alone
  if (out.startsWith('Z')) return false
  const started = Date.parse(out.replace(/^\S+\s+/, ''))
  return !(started > since + 2000)   // lstart is in whole seconds
}

// The dead lock at this path, or null when it is free, young, or held by a living process.
function deadLock(lock) {
  try {
    const d = fs.statSync(lock)
    if (Date.now() - d.mtimeMs <= LOCK_STALE_MS) return null
    const names = fs.readdirSync(lock)
    const tokens = names.filter(n => n !== CLAIM)
    if (tokens.some(running)) return null
    if (fs.statSync(lock).mtimeMs !== d.mtimeMs) return null
    return { ino: d.ino, born: d.birthtimeMs, entry: tokens[0] || names[0] || null }
  } catch { return null }
}

// One attempt, without waiting. The token's path when this call now holds the lock, or null.
export function tryLock(lock) {
  const name = `${process.pid}-${Math.round(performance.timeOrigin)}-${crypto.randomBytes(8).toString('hex')}`
  const token = path.join(lock, name)
  const claim = path.join(lock, CLAIM)
  let dead = null
  try { fs.mkdirSync(lock, MODE) } catch (e) {
    if (e.code !== 'EEXIST') throw e
    dead = deadLock(lock)
    if (!dead) return null
  }
  try {
    if (dead && dead.entry) fs.renameSync(path.join(lock, dead.entry), token)
    else {
      fs.writeFileSync(claim, '', { flag: 'wx' })
      if (fs.readdirSync(lock).some(n => n !== CLAIM)) { quiet(() => fs.unlinkSync(claim)); return null }
      fs.renameSync(claim, token)
    }
    // Still the directory that was made or judged, and nobody else's token in it.
    const d = fs.statSync(lock)
    const same = dead ? d.ino === dead.ino && d.birthtimeMs === dead.born : (d.mode & 0o777) === MODE
    if (same && fs.readdirSync(lock).every(n => n === name || n === CLAIM)) return token
  } catch { /* someone else was faster at one of these steps */ }
  quiet(() => fs.unlinkSync(token))
  return null
}

export function holds(token) { return fs.existsSync(token) }

export function release(token) {
  try { fs.unlinkSync(token) } catch { return }   // lost: what is there now is not ours
  quiet(() => fs.rmdirSync(path.dirname(token)))
}

// Who has it, for the error a waiter gives up with.
export function holderOf(lock) {
  try { const pid = parseInt(fs.readdirSync(lock).find(n => n !== CLAIM), 10); return pid > 0 ? pid : null } catch { return null }
}
