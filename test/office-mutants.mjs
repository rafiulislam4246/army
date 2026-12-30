#!/usr/bin/env node
// Watch the office tests fail. Each mutant breaks one office behaviour in a temp copy of
// dashboard/lib/office/, and the named test files run against that copy. A mutant a
// test file does not catch is reported as SURVIVED for that file.
//
//   node test/office-mutants.mjs
//
// The point of the first mutant (th-office, round 1 on r2-rooms): an idle agent who
// wanders once a minute passes the old 0-vs-20 s freeze test in office-movement.test.js
// and must die under the multi-offset test in office-freeze.test.js.
// Exit 1 if any mutant survives a file it is `mustDie` in, or its source line is gone.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

if (process.env.NODE_TEST_CONTEXT) {
  console.log('test/office-mutants.mjs is run directly: node test/office-mutants.mjs')
  process.exit(0)
}

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OFFICE = path.join(REPO, 'dashboard', 'lib', 'office')

const MUTANTS = [
  {
    name: 'idle wander every 60 s (an idle agent stands up on odd minutes)',
    file: 'movement.ts',
    find: '    const pose = restPose(a, now)\n',
    replace: "    const pose = a.state === 'idle' && Math.floor(now / 60_000) % 2 === 1 ? 'standing' : restPose(a, now)\n",
    files: { 'office-movement.test.js': 'report', 'office-freeze.test.js': 'mustDie' },
  },
  {
    name: 'meeting fills on a timer (every 5 min, the first two agents meet)',
    file: 'rooms.ts',
    find: 'export function meetingMembers(run: RunRooms): string[] {\n  const out: string[] = []\n',
    replace: 'export function meetingMembers(run: RunRooms): string[] {\n  const out: string[] = Math.floor(Date.now() / 300_000) % 2 ? (run.agents ?? []).slice(0, 2).map((a) => a.id) : []\n',
    files: { 'office-rooms.test.js': 'report', 'office-freeze.test.js': 'mustDie' },
  },
  // r3-life / r3-meeting (staff-life): a walk that starts with no event behind it.
  {
    name: 'head visit on a timer (every 5 min, a ruled report keeps its author at the head desk)',
    file: 'movement.ts',
    find: "    if (!last || last.verdict !== 'submitted') continue\n",
    replace: "    if (!last || (last.verdict !== 'submitted' && Math.floor(Date.now() / 300_000) % 2 === 0)) continue\n",
    files: { 'office-movement.test.js': 'report', 'office-freeze.test.js': 'mustDie' },
  },
  {
    name: 'meeting seat on a timer (every 5 min, the caller leaves the table)',
    file: 'movement.ts',
    find: '  const out = (m?.attendees ?? []).filter((id) => by.has(id) && !GONE_STATES.has(by.get(id)!.state))\n',
    replace: '  const out = (m?.attendees ?? []).filter((id, i) => by.has(id) && !GONE_STATES.has(by.get(id)!.state) && !(i === 0 && Math.floor(Date.now() / 300_000) % 2 === 1))\n',
    files: { 'office-rooms.test.js': 'report', 'office-freeze.test.js': 'mustDie' },
  },
  {
    name: 'a question walks like an order (a msg that is not an order carries something)',
    file: 'rooms.ts',
    find: "if (!m || m[2] !== 'ordered' || m[3] !== ev.agent",
    replace: "if (!m || m[3] !== ev.agent",
    files: { 'office-rooms.test.js': 'mustDie', 'office-freeze.test.js': 'mustDie' },
  },
  {
    name: 'an acceptance draws no walk home (the run-2 rule)',
    file: 'movement.ts',
    find: '    if (!m) return null\n    const by = on(m[1]) ? m[1] : who.reportsTo\n',
    replace: "    if (!m || m[2] === 'accepted') return null\n    const by = on(m[1]) ? m[1] : who.reportsTo\n",
    files: { 'office-movement.test.js': 'mustDie' },
  },
]

let bad = 0
for (const m of MUTANTS) {
  const src = fs.readFileSync(path.join(OFFICE, m.file), 'utf8')
  if (!src.includes(m.find)) { console.log(`MISSING  ${m.name}: source line not found in ${m.file}`); bad++; continue }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'office-mut-'))
  const off = path.join(tmp, 'dashboard', 'lib', 'office')
  fs.mkdirSync(off, { recursive: true })
  fs.mkdirSync(path.join(tmp, 'test'))
  for (const f of fs.readdirSync(OFFICE)) fs.copyFileSync(path.join(OFFICE, f), path.join(off, f))
  fs.writeFileSync(path.join(off, m.file), src.replace(m.find, m.replace))
  for (const [file, want] of Object.entries(m.files)) {
    fs.copyFileSync(path.join(REPO, 'test', file), path.join(tmp, 'test', file))
    const r = spawnSync(process.execPath, ['--test', path.join(tmp, 'test', file)], { encoding: 'utf8', cwd: tmp })
    const died = r.status !== 0
    const line = (r.stdout.match(/^ℹ fail \d+/m) || ['?'])[0]
    console.log(`${died ? 'KILLED  ' : 'SURVIVED'} ${m.name}  <- ${file} (${line})${want === 'mustDie' && !died ? '  << must die here' : ''}`)
    if (want === 'mustDie' && !died) bad++
  }
  fs.rmSync(tmp, { recursive: true, force: true })
}
process.exit(bad ? 1 : 0)
