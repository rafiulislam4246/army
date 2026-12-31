// thread-lib: a conversation between Rafiul and an agent, kept line by line (step S8 of
// docs/PLAN-CONVERSATION.md, sections 4 and 5), and how the working window hears him in one
// (step S11, docs/CONVERSATION-DESK.md). This is the agents' side:
//
//   army thread:list --run <id> --agent <id>
//   army thread:read --run <id> --agent <id> --thread <threadId>
//   army thread:say  --run <id> --agent <id> --thread <threadId> --text "..." [--client <clientId>] [--played-by <commander>]
//   army thread:wait --run <id> --agent <id> [--timeout <seconds>]
//   army thread:brief --run <id> --agent <id> [--thread <threadId>] [--figures]
//
//   threads/<threadId>/thread.json    who it is with, open or closed, who has seen how far
//   threads/<threadId>/turns.ndjson   one line per turn, only ever added to
//   threads/.desk/<employeeId>.json   who is waiting to hear him, or has just heard him
//
// Opening, closing and reopening are the dashboard's (S9), and so is every turn by Rafiul: a
// turn written here says `person: "agent"`, and a human name is refused in every spelling.
// A turn is never an approval; nothing here opens approvals.json.
//
// Each thread has its own lock, and it is never held together with a run's.
//
// Zero dependencies. army.mjs passes in its own helpers, as for bin/meeting-lib.mjs.

import fs from 'node:fs'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { normIdentity, isHumanName, idFlagRefusal } from './answer-guard.mjs'
import { personRefusal, commanderOf, isUnstarted, staleMinutes, SUPERVISOR_ID } from './guards.mjs'
import { HUMAN } from './meeting-lib.mjs'
import { threadsPath } from './org-lib.mjs'

// It is a folder name. Small letters only: this disk takes `Th-1` and `th-1` for one folder.
const THREAD_ID = /^[a-z0-9][a-z0-9-]{0,80}$/
// An employee id is a file name in threads/.desk, for the same reason.
const EMPLOYEE_ID = /^[a-z0-9][a-z0-9-]{0,120}$/
const WAIT = { usual: 90, most: 43200, look: 1000, sign: 10000, fresh: 30000 }   // seconds, then milliseconds
// Where army.mjs leaves the flags that were given twice, since only the last value is kept.
export const TWICE = Symbol('flags given twice')
const NOT_YET = {
  kind: 'every turn written here is something said ("say"). Other kinds are not there yet',
  did: 'tying a turn to what was done is not there yet. Say it in --text',
}

function no(msg) { const e = new Error(msg); e.code = 'THREAD'; return e }
const given = (v) => typeof v === 'string' && v.trim() !== ''
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v)

// ---------------------------------------------------------------- what was typed

// A flag this command does not know, or a word outside the quotes, is refused: dropping it
// would lose part of what somebody said, or keep a turn twice.
function checkFlags(cmd, a, flags) {
  for (const k of Object.keys(a)) {
    if (k === '_' || flags.includes(k)) continue
    throw no(`--${k} is refused, nothing written: ${NOT_YET[k] || `${cmd} takes only ${flags.map(f => `--${f}`).join(', ')}`}`)
  }
  if (a[TWICE] && a[TWICE].length) throw no(`--${a[TWICE][0]} is given twice, nothing written: only one of the two would be kept`)
  if (a._.length) throw no(`${JSON.stringify(a._.join(' '))} belongs to no flag, nothing written. Put the whole text in quotes`)
}

function checkThreadId(id) {
  if (!given(id)) throw no('--thread <threadId> is required: an id that `army thread:list` prints')
  if (!THREAD_ID.test(id)) throw no(`--thread ${JSON.stringify(id)} is not a thread id: small letters, digits and dashes only, no slash or ..`)
  return id
}

function checkTimeout(v) {
  if (v === undefined) return WAIT.usual
  const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : 0
  if (n < 1 || n > WAIT.most) throw no(`--timeout ${v === true ? 'needs a value' : `${JSON.stringify(v)} is refused`}: a whole number of seconds, from 1 to ${WAIT.most} (12 hours)`)
  return n
}

// Only the dashboard writes as Rafiul. Every list and rule the program has is asked.
function nameRefusal(flag, v) {
  if (HUMAN.has(normIdentity(v)) || isHumanName(v)) return `${flag} ${JSON.stringify(v)} is refused: it names a person, and nothing on the CLI ever speaks as Rafiul`
  const why = idFlagRefusal(flag, v)
  if (why) return why
  const reads = personRefusal('id', v)
  return reads && `${flag}: ${reads}`
}

// The agent who is speaking or reading.
function whoIs(h, a, needsEmployee) {
  if (!given(a.agent)) throw no('--agent <agentId> is required: who is speaking or reading')
  const why = nameRefusal('--agent', a.agent)
  if (why) throw no(why)
  const army = h.loadArmy(a.run)
  const agent = army.agents.find(x => x && x.id === a.agent)
  if (!agent) throw no(`--agent ${a.agent} is refused: ${a.agent} is not an agent on run ${a.run}`)
  if (needsEmployee && !given(agent.employeeId)) {
    const lead = `${a.agent} has no employee id, and a conversation is kept by the person, not by the run.`
    if (agent.id === SUPERVISOR_ID) throw no(`${lead} ${SUPERVISOR_ID} is a program, so it never gets one`)
    if (['done', 'stopped'].includes(army.phase)) throw no(`${lead} The run is ${army.phase}, so it gives out no ids. Speak from a run that is still going`)
    throw no(`${lead} Give one first, then run this again:\n  ${h.cli} employee --run ${a.run} --agent ${a.agent}`)
  }
  return { army, agent }
}

function playedBy(army, a) {
  const v = a['played-by']
  if (v === undefined) return {}
  if (!given(v)) throw no('--played-by needs the id of the commander of this run')
  const why = nameRefusal('--played-by', v)
  if (why) throw no(why)
  const commander = commanderOf(army)
  if (!army.agents.some(x => x && x.id === commander)) throw no(`--played-by ${v} is refused: there is no commander on this run`)
  if (v !== commander) throw no(`--played-by ${v} is refused: only ${commander}, the commander of this run, plays somebody else's part`)
  return { playedBy: v }
}

// A conversation is his with one person. That person may speak in it from any run, and so may
// the commander of this one, who holds the working window. Anybody else gives it to one of them.
function maySpeak(army, agent, thread) {
  const commander = commanderOf(army)
  if (agent.employeeId === thread.with || agent.id === commander) return
  const theirs = army.agents.find(x => x && given(x.employeeId) && x.employeeId === thread.with)
  const there = army.agents.some(x => x && x.id === commander)
  throw no(`${agent.id} may read thread ${thread.id}, not speak in it: it is between Rafiul and ${thread.with}${theirs ? `, who is ${theirs.id} on this run` : ', who is not on this run'}. `
    + `Give what you want to say to ${[theirs ? theirs.id : thread.with, ...(there ? [`${commander}, the commander of this run`] : [])].join(' or to ')}`)
}

// Nothing in it that anybody could see. The same rule as isEmptyText in dashboard/lib/thread.ts.
const isEmptyText = (s) => !s.replace(/[\p{Cf}\p{Cc}\p{Default_Ignorable_Code_Point}\s\u2800]/gu, '')

// ---------------------------------------------------------------- what is on disk

// A file's bytes, or null when it is not there. A link could lead out of the folder.
function bytes(file) {
  const s = fs.lstatSync(file, { throwIfNoEntry: false })
  if (!s) return null
  if (!s.isFile()) throw no(`${file} is refused: it is ${s.isSymbolicLink() ? 'a link' : 'not a file'}, and a thread is kept in its own folder`)
  return fs.readFileSync(file, 'utf8')
}

// One thread's folder and thread.json. Damage is an error that names the file; nothing is
// ever written over it.
function openThread(root, id) {
  const dir = path.join(root, id)
  const file = path.join(dir, 'thread.json')
  const s = fs.lstatSync(dir, { throwIfNoEntry: false })
  if (!s) throw no(`no thread ${id}. \`army thread:list\` shows those there are; only Rafiul opens one, on the dashboard`)
  if (!s.isDirectory()) throw no(`${dir} is refused: it is ${s.isSymbolicLink() ? 'a link' : 'not a folder'}, and a thread is kept in its own folder`)
  const raw = bytes(file)
  if (raw === null) throw no(`no thread ${id}: ${file} is not there`)
  const damaged = (why) => no(`${file} is unreadable (${why}). Nothing was written over it. A human must repair it`)
  let thread
  try { thread = JSON.parse(raw) } catch (e) { throw damaged(e.message) }
  if (!isObject(thread)) throw damaged('not an object')
  if (thread.id !== id) throw damaged(`its id is ${JSON.stringify(thread.id)}, and its folder is ${id}`)
  if (!['open', 'closed'].includes(thread.state)) throw damaged(`its state is ${JSON.stringify(thread.state)}, not open or closed`)
  if (thread.seen !== undefined && !isObject(thread.seen)) throw damaged('seen is not an object')
  if (!given(thread.with)) throw damaged('it does not say who the conversation is with')
  return { dir, file, thread }
}

// The turns, and what the next line needs. A line that does not parse is one its writer never
// finished: it is passed over and counted. A whole last line without its line end is a turn.
function readTurns(dir) {
  const file = path.join(dir, 'turns.ndjson')
  const raw = bytes(file) ?? ''
  const turns = []
  let torn = 0
  for (const line of raw.split('\n')) {
    if (!line) continue
    let t = null
    try { t = JSON.parse(line) } catch { /* counted below */ }
    if (isObject(t) && Number.isSafeInteger(t.seq) && t.seq > 0) turns.push(t)
    else torn++
  }
  return { file, turns, torn, lastSeq: turns.reduce((top, t) => Math.max(top, t.seq), 0), freshLine: raw !== '' && !raw.endsWith('\n') }
}

const byPerson = (t, employeeId) => isObject(t.by) && t.by.person === 'agent' && t.by.employeeId === employeeId
const byRafiul = (t) => isObject(t.by) && t.by.person === 'rafiul'
const seenBy = (thread, employeeId) => { const n = (thread.seen || {})[employeeId]; return Number.isSafeInteger(n) ? n : 0 }
const print = (v) => process.stdout.write(`${JSON.stringify(v, null, 2)}\n`)
const note = (s) => process.stderr.write(`army: ${s}\n`)

// Every thread, one after the other. A damaged one is told to `damaged` and hides none.
function eachThread(root, look, damaged) {
  for (const id of fs.readdirSync(root).sort()) {
    if (id.startsWith('.')) continue
    try {
      if (!THREAD_ID.test(id)) throw no(`${path.join(root, id)} is not a thread: its name is no thread id`)
      look(id)
    } catch (e) {
      if (!e.code) throw e
      damaged(id, e)
    }
  }
}

// ---------------------------------------------------------------- who is listening

// The sign-in of one person, or null: none, damaged, or not theirs. An id that is no file name
// has none. It is only ever replaced or removed whole, so a damaged one is nobody's.
function deskEntry(desk, employeeId) {
  if (typeof employeeId !== 'string' || !EMPLOYEE_ID.test(employeeId)) return null
  try {
    const s = JSON.parse(bytes(path.join(desk, `${employeeId}.json`)))
    return isObject(s) && s.employeeId === employeeId ? s : null
  } catch { return null }
}
const age = (s) => Math.abs(Date.now() - Date.parse(s.at))   // NaN is never fresh
const isHere = (s) => s.state === 'here' && age(s) <= WAIT.fresh
function processRuns(pid) {
  if (!Number.isSafeInteger(pid) || pid < 1) return false
  try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' }
}

// The processes that run now, or null when that cannot be asked. One that was killed and that
// its parent has not cleared away yet (a zombie) still has its number, and does not run.
function processes() {
  const r = spawnSync('ps', ['-A', '-o', 'pid=,ppid=,stat=,comm='], { encoding: 'utf8', timeout: 5000, maxBuffer: 64 * 1024 * 1024 })
  if (r.error || r.status !== 0) return null
  const all = new Map()
  for (const line of r.stdout.split('\n')) {
    const [, pid, ppid, stat, comm] = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line) || []
    if (pid && !stat.startsWith('Z')) all.set(Number(pid), { ppid: Number(ppid), name: path.basename(comm) })
  }
  return all
}

// The window that started this wait. Claude Code names it to the shells it starts, in CLAUDE_PID:
// that process and the shells between are watched. The name also tells of a window that was gone
// before this wait could look up. Without it, every process above is watched: which of them is the
// window cannot be told, and the shell outlives it. When one is gone the wait ends: it could wake
// nobody, or it is started again.
function startedUnder() {
  const all = processes()
  if (!all) throw no('this wait did not start: `ps` does not say which processes run, so it could not tell when its window is gone')
  const named = /^[1-9]\d*$/.test(process.env.CLAUDE_PID || '') ? Number(process.env.CLAUDE_PID) : null
  const above = []
  for (let pid = process.ppid; pid > 1 && all.has(pid) && !above.some(x => x.pid === pid || x.pid === named); pid = all.get(pid).ppid) above.push({ pid, name: all.get(pid).name })
  const ended = (why) => no(`this wait has ended: ${why}. Nobody would be told what he says. Start a new one from the window that is open, with its shell tool's own background setting and without a trailing &`)
  if (!above.length) throw ended('what started it is gone already')
  if (named && !above.some(x => x.pid === named)) above.push({ pid: named, name: all.has(named) ? all.get(named).name : 'its window' })
  // False: not known.
  const look = (now) => {
    const gone = now && above.find(x => !now.has(x.pid))
    if (gone) throw ended(`it was started under process ${gone.pid} (${gone.name}), which is gone`)
    return !!now
  }
  look(all)
  return () => look(processes())
}

// One wait's own sign-in. Every look and write is under a lock on the folder, so two waits that
// start together, or one that wakes after another took its place, never write over each other.
function signIn(h, root, who) {
  const stillStarted = startedUnder()
  const desk = path.join(root, '.desk')
  const file = path.join(desk, `${who.employeeId}.json`)
  fs.mkdirSync(desk, { recursive: true })
  if (!fs.lstatSync(desk).isDirectory()) throw no(`${desk} is refused: it is not a folder`)
  const since = h.nowIso()
  let last = 0
  const locked = (fn) => h.lockDir(desk, 'the list of who is listening', () => fn(deskEntry(desk, who.employeeId)))
  const mine = (s) => s.pid === process.pid && s.since === since
  const write = (state) => {
    h.writeJson(file, { ...who, pid: process.pid, state, since, at: h.nowIso() })
    last = Date.now()
  }
  const again = (state) => locked((s) => {
    if (s && !mine(s)) throw no(`this wait has ended: ${s.agentId} on run ${s.runId} (process ${s.pid}) now listens for ${who.employeeId} in its place`)
    write(state)
  })
  locked((s) => {
    if (s && isHere(s) && processRuns(s.pid)) throw no(`${who.employeeId} is already waiting: ${s.agentId} on run ${s.runId}, process ${s.pid}, since ${s.since}. One wait hears everything; a second would answer him twice`)
    write('here')
  })
  return {
    // Also after the clock was set back, or the laptop slept. While it is not known whether the
    // window is there, nothing is written, so "here" lapses, and the next look asks again.
    keep() { if (Math.abs(Date.now() - last) >= WAIT.sign && stillStarted()) again('here') },
    busy() { stillStarted(); again('busy') },
    out() { locked((s) => { if (s && mine(s)) fs.rmSync(file, { force: true }) }) },
  }
}

// ---------------------------------------------------------------- the commands

/**
 * Bound to army.mjs's own helpers:
 *   root      the program's folder
 *   cli       how a printed command starts
 *   beat      (runId, agentId) writes lastBeat under the run's lock. Returns null, or the
 *             reason it could not; it never ends the command
 *   alive     (runId, agentId): does that run's record show a sign of life that is not stale
 *   facts     (runId, army): the figures of `gate`, `state`, `cycle` and the machine ceiling
 *   roleDocs  (agent): the paths of that person's role documents
 *   employee  (employeeId): their row in company.json, or null
 */
export function threadCommands(h) {
  const list = (a) => {
    checkFlags('thread:list', a, ['run', 'agent'])
    const { agent } = whoIs(h, a, false)
    const root = threadsPath(h.root)
    // A link that points nowhere is a folder that is there and cannot be read.
    if (!fs.lstatSync(root, { throwIfNoEntry: false })) return print([])
    const out = []
    eachThread(root, (id) => {
      const { dir, thread } = openThread(root, id)
      const { turns, lastSeq } = readTurns(dir)
      const me = given(agent.employeeId) ? agent.employeeId : null
      out.push({ ...thread, lastSeq, unread: me && turns.filter(t => t.seq > seenBy(thread, me) && !byPerson(t, me)).length })
    }, (id, e) => note(`left out of the list: ${e.message}`))
    print(out)
  }

  const read = (a) => {
    checkFlags('thread:read', a, ['run', 'agent', 'thread'])
    const id = checkThreadId(a.thread)
    const { agent } = whoIs(h, a, true)
    const root = threadsPath(h.root)
    const { dir } = openThread(root, id)
    const got = h.lockDir(dir, `thread ${id}`, () => {
      const { file, thread } = openThread(root, id)
      const { file: from, turns, torn, lastSeq } = readTurns(dir)
      if (lastSeq > seenBy(thread, agent.employeeId)) {
        thread.seen = { ...thread.seen, [agent.employeeId]: lastSeq }
        h.writeJson(file, thread)
      }
      if (torn) note(`${torn} line${torn === 1 ? '' : 's'} of ${from} ${torn === 1 ? 'is' : 'are'} not whole, so ${torn === 1 ? 'it was' : 'they were'} passed over: a writer stopped in the middle`)
      return { thread, turns }
    })
    print(got)
  }

  const say = (a) => {
    checkFlags('thread:say', a, ['run', 'agent', 'thread', 'text', 'client', 'played-by'])
    const id = checkThreadId(a.thread)
    if (!given(a.text) || isEmptyText(a.text)) throw no('--text "<what you say>" is required and was empty. A text that starts with -- is read as a flag: put a word before it')
    if (a.client !== undefined && !given(a.client)) throw no('--client needs a value: one id per turn, the same one when you send that turn again')
    const { army, agent } = whoIs(h, a, true)
    const by = { person: 'agent', employeeId: agent.employeeId, runId: a.run, agentId: agent.id, ...playedBy(army, a) }
    const clientId = a.client ?? null
    const root = threadsPath(h.root)
    const { dir } = openThread(root, id)
    const turn = h.lockDir(dir, `thread ${id}`, () => {
      const { thread } = openThread(root, id)
      maySpeak(army, agent, thread)
      const { file, turns, lastSeq, freshLine } = readTurns(dir)
      const first = clientId !== null && turns.find(t => t.clientId === clientId && byPerson(t, agent.employeeId))
      if (first && first.text !== a.text) throw no(`--client ${JSON.stringify(clientId)} is refused, nothing written: turn ${first.seq} already has that id, with other words. Give new words a new id`)
      if (first) return first
      if (thread.state !== 'open') throw no(`thread ${id} is closed, so nothing was written. Only Rafiul opens it again, on the dashboard`)
      const t = { seq: lastSeq + 1, at: h.nowIso(), clientId, kind: 'say', by, text: a.text }
      h.stillLocked(file, true)
      // One write, on the disk before anybody is told it is kept.
      fs.appendFileSync(file, `${freshLine ? '\n' : ''}${JSON.stringify(t)}\n`, { flush: true })
      h.stillLocked(file, false)
      return t
    })
    print(turn)   // before the beat, which may wait for the run
    const why = h.beat(a.run, agent.id)
    if (why) note(`turn ${turn.seq} in thread ${id} is kept; do not send it again. Only the sign of life on run ${a.run} was not written: ${why}`)
  }

  const wait = async (a) => {
    checkFlags('thread:wait', a, ['run', 'agent', 'timeout'])
    const seconds = checkTimeout(a.timeout)
    const { army, agent } = whoIs(h, a, true)
    const me = agent.employeeId
    if (!EMPLOYEE_ID.test(me)) throw no(`${a.agent} has the employee id ${JSON.stringify(me)}, which is not a plain id: small letters, digits and dashes only`)
    const hearsAll = agent.id === commanderOf(army)
    const root = threadsPath(h.root)

    // A turn is left to its own person while they listen, or are at work on what they heard:
    // hearing him is itself a sign of life, which their run's record does not have yet.
    const answersIt = (employeeId) => {
      if (employeeId === me) return false
      const s = deskEntry(path.join(root, '.desk'), employeeId)
      return !!s && (isHere(s) || (s.state === 'busy' && (age(s) < staleMinutes() * 60000 || h.alive(s.runId, s.agentId))))
    }
    // Asked before the files are read, so a change in between is seen at the next look.
    const stamp = (id) => ['thread.json', 'turns.ndjson'].map((f) => {
      const s = fs.lstatSync(path.join(root, id, f), { bigint: true, throwIfNoEntry: false })
      return s ? `${s.ino} ${s.size} ${s.mtimeNs} ${s.ctimeNs}` : '-'
    }).join(' / ')
    const known = new Map()
    const named = new Set()
    const unheard = () => {
      const out = []
      eachThread(root, (id) => {
        const now = stamp(id)
        if ((known.get(id) || {}).now !== now) {
          known.delete(id)   // what cannot be read is tried again at the next look
          const { dir, thread } = openThread(root, id)
          const turns = hearsAll || thread.with === me ? readTurns(dir).turns.filter(t => byRafiul(t) && t.seq > seenBy(thread, me)) : []
          known.set(id, { now, found: { id, title: thread.title, with: thread.with, state: thread.state, turns } })
        }
        const { found } = known.get(id)
        if (found.turns.length && !answersIt(found.with)) out.push(found)
      }, (id, e) => {
        if (!named.has(id)) note(`this wait cannot hear one conversation: ${e.message}`)
        named.add(id)
      })
      return out
    }

    const desk = signIn(h, root, { employeeId: me, runId: a.run, agentId: agent.id })
    const until = Date.now() + seconds * 1000   // from here on: a slow start does not eat the time he is heard
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
      process.on(signal, () => { try { desk.out() } finally { process.exit(128 + os.constants.signals[signal]) } })
    }
    try {
      for (;;) {
        const threads = unheard()
        if (threads.length) {
          desk.busy()
          return print({ ended: 'turn', threads })
        }
        if (Date.now() >= until) break
        desk.keep()
        await new Promise(r => setTimeout(r, Math.min(WAIT.look, Math.max(0, until - Date.now()))))
      }
    } catch (e) {
      try { desk.out() } catch { /* the first reason is the one to tell */ }
      throw e
    }
    desk.out()
    process.stdout.write('TIMEOUT\n')
    process.exitCode = 2
  }

  const brief = (a) => {
    checkFlags('thread:brief', a, ['run', 'agent', 'thread', 'figures'])
    if (a.figures !== undefined && a.figures !== true) throw no(`--figures takes no value, and was given ${JSON.stringify(a.figures)}`)
    const threadId = a.thread === undefined ? null : checkThreadId(a.thread)
    const { army, agent } = whoIs(h, a, false)
    const root = threadsPath(h.root)
    const agents = army.agents.filter(Boolean)

    const employeeId = threadId === null ? agent.employeeId ?? null : openThread(root, threadId).thread.with
    const here = threadId === null ? agent : agents.find(x => given(x.employeeId) && x.employeeId === employeeId)
    const person = here || h.employee(employeeId) || {}
    const docs = h.roleDocs(here || { designation: person.designation })
    const called = here ? here.id : employeeId
    const role = {
      employeeId, agentId: here ? here.id : null, name: person.name ?? null, designation: person.designation ?? null, onThisRun: !!here,
      documents: docs.map(file => ({ path: file, ...(a.figures ? {} : { text: fs.readFileSync(file, 'utf8') }) })),
      note: docs.length ? null : `There is no role document for ${called}${person.designation ? ` (${person.designation})` : ', who has no designation on record'}. Nothing here says what they know`,
    }

    const unanswered = []
    if (fs.lstatSync(root, { throwIfNoEntry: false })) {
      eachThread(root, (id) => {
        const { dir, thread } = openThread(root, id)
        const { turns, lastSeq } = readTurns(dir)
        const turn = turns.find(t => t.seq === lastSeq)
        if (thread.state === 'open' && turn && byRafiul(turn)) unanswered.push({ id, title: thread.title, with: thread.with, turn })
      }, (id, e) => note(`left out of the brief: ${e.message}`))
    }

    const { gate, machine, cycle, cost } = h.facts(a.run, army)
    print({
      at: h.nowIso(),
      unanswered,
      run: { id: a.run, objective: army.objective ?? null, phase: army.phase ?? null, ceiling: army.ceiling ?? null, estimate: army.estimate ?? null, gate },
      machine,
      people: agents.map(x => ({
        id: x.id, name: x.name ?? null, role: x.role ?? null, designation: x.designation ?? null, employeeId: x.employeeId ?? null, reportsTo: x.reportsTo ?? null,
        state: x.state ?? null, task: x.task ?? null, etaMinutes: x.etaMinutes ?? null, etaAt: x.etaAt ?? null, lastBeat: x.lastBeat ?? null, started: !isUnstarted(army, x),
      })),
      cycle,
      cost,
      role,
    })
  }

  // A refusal, or a disk that will not write, ends the command with its reason.
  const orDie = (fn) => async (a) => { try { return await fn(a) } catch (e) { if (!e.code) throw e; return h.die(e.message) } }
  return { 'thread:list': orDie(list), 'thread:read': orDie(read), 'thread:say': orDie(say), 'thread:wait': orDie(wait), 'thread:brief': orDie(brief) }
}
