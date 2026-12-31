// One waiter of test/lock-stress.test.js, as its own process. argv[2] is the code it runs:
//   new   bin/run-lock.mjs, as bin/army.mjs uses it
//   dash  dashboard/lib/lock.ts
//   old   what bin/army.mjs did up to 30 December 2026, word for word: processes started
//         before the change keep running it
// For each { dir, at } it waits for the instant `at`, takes the lock, adds one to a counter by
// read, change and write, and says whether it met anybody inside.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const REPO = path.resolve(import.meta.dirname, '..')
const load = (f) => import(pathToFileURL(path.join(REPO, f)).href)
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
const pause = () => nap(20 + Math.floor(Math.random() * 60))
const LOCK_STALE_MS = 10000

async function lockWith(kind) {
  if (kind === 'dash') {
    const { withRunLock } = await load('dashboard/lib/lock.ts')
    return async (dir, fn) => { const r = await withRunLock(dir, () => { fn(); return new Response('ok') }); if (r.status !== 200) throw new Error(await r.text()) }
  }
  if (kind === 'new') {
    const { tryLock, release } = await load('bin/run-lock.mjs')
    return (dir, fn) => {
      const lock = path.join(dir, '.lock')
      const end = Date.now() + 20000
      let token
      while (!(token = tryLock(lock))) { if (Date.now() > end) throw new Error('timed out'); pause() }
      try { fn() } finally { release(token) }
    }
  }
  return (dir, fn) => {
    const lock = path.join(dir, '.lock')
    const started = Date.now()
    for (;;) {
      try { fs.mkdirSync(lock); break } catch (err) {
        if (err.code !== 'EEXIST') throw err
        try {
          if (Date.now() - fs.statSync(lock).mtimeMs > LOCK_STALE_MS) {
            fs.rmdirSync(lock)   // the holder died; take it over
            continue
          }
        } catch { /* the holder released it between our stat and now */ }
        if (Date.now() - started > 20000) throw new Error('timed out')
        pause()
      }
    }
    try { fn() } finally { try { fs.rmdirSync(lock) } catch { /* already gone */ } }
  }
}

const locked = await lockWith(process.argv[2])
process.on('message', async ({ dir, at }) => {
  let met = false
  let error = null
  while (Date.now() < at) { /* all start at one instant */ }
  try {
    await locked(dir, () => {
      const inside = path.join(dir, `in-${process.pid}`)
      const others = () => fs.readdirSync(dir).some(f => f.startsWith('in-') && f !== `in-${process.pid}`)
      fs.writeFileSync(inside, '')
      met = others()
      const n = Number(fs.readFileSync(path.join(dir, 'count'), 'utf8'))
      nap(2)
      met = others() || met
      fs.writeFileSync(path.join(dir, 'count'), String(n + 1))
      fs.unlinkSync(inside)
    })
  } catch (e) { error = String(e && e.message || e) }
  process.send({ met, error })
})
process.on('disconnect', () => process.exit(0))
process.send('ready')
