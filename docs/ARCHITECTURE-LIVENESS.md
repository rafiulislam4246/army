# Liveness and obligations

*Written 29 December 2026, after a run stopped dead for eighteen minutes with three
agents alive and nothing happening. Rafiul: "proper architecture plan kore apply koro
arokom aro ja bug samne hoite pare all find kore fix koro."*

**Status, 30 December 2026:** the fixes for B1 to B7 are in `bin/army.mjs`, `bin/guards.mjs` and the
supervisor, with 30 passing tests in `test/liveness.test.js`. They were built in run
`2026-12-29-army-the-guards-close-what-is-open-count`, where three of the tasks (`r5-live-b4b3`,
`r5-live-b1b2b7`, `r5-live-b5`) still wait for a ruling. Nothing here needs building again.

Everything in this file was measured in the running system on 29 December between
10:37Z and 10:57Z. Nothing here is inferred from how the code reads.

---

## 1. The one root

The state file records what an agent **intends** — `working`, `waiting`, `blocked` —
and nothing records whether it is still **able to act**.

A subagent is not a process that sleeps. It is a turn. When the turn ends the agent is
gone, and the only thing left behind is a row saying `waiting`. Every reader of that
row — the ceiling, the dashboard, the manager above it, the staff below it — believes
an agent is about to do something when there is nobody there.

The whole class of bugs below is that one fact, met in different places.

```
intent     written by the agent, survives its death          we have this
capability can this agent still act, right now               we do not
obligation what is owed, by whom, and is that whom alive      we do not
```

`bin/guards.mjs` already computes the first half of capability: `agentBeatAge`,
`runBeatAge`, `staleMinutes`. What is missing is that **nothing consults it before
believing a row**.

---

## 2. What actually happened, with times

| Time | |
|---|---|
| 10:37:47Z | `th-core` writes `status --state waiting --on r5-guard-verdict` and its turn ends |
| 10:38:16Z | `staff-guards` files its report, 29 seconds later. Nobody reads it |
| 10:42:00Z | the supervisor flags one unanswered order, and that is the last it says |
| 10:52:00Z | `staff-guards` re-files `waiting`, `--until 11:12Z` |
| 10:54:08Z | `mgr` is still beating, still "waiting for the core head's sign-off" |
| 10:54:30Z | measured: `th-core` silent 17 min, `commander` silent 49 min, no file changed since 10:36Z, run shows 6 of 11 done and 5 in review |
| 10:56:04Z | three orders from Rafiul land |
| 10:57:12Z | `mgr` returns, `th-core` respawns and verifies, `staff-guards` resumes, commander acts |

The run would have shown "6 of 11 done, 5 in review" for ever. Nothing in the system
was going to notice.

---

## 3. The bugs of this class, each one measured

### B1 — a hold may name a thing only the holder can advance
`th-core`'s hold, read from `army.json`:

```json
{ "on": "r5-guard-verdict", "kind": "task", "since": "2026-12-29T10:37:47.903Z" }
```

`r5-guard-verdict` is a task whose next move **is th-core's own verdict**. It waited
on itself. `holdKind` (`bin/guards.mjs:74`) resolves whether the reference *exists*;
it never asks whether anybody other than the holder can satisfy it.

**Fix.** Refuse a hold on a task the holder owns, and on a task whose only pending
move is a verdict by the holder. The refusal names the task and says who would have
had to move it.

### B2 — an agent sat in a hold state with no hold recorded
`mgr`'s row at 10:54Z was `state: waiting` with **no `hold` object at all**, which the
guard at `bin/army.mjs:1007` is supposed to make impossible. The re-file branch
(`else if (!(agent.hold && HOLD_STATES.has(agent.state)))`) lets a repeat call through
on the strength of a hold that may since have been deleted, and `agent.state` there is
still the *previous* state, not the one being written.

**Fix.** Validate the hold on **every** write, not only the first. A re-filed hold is
re-checked against the world as it is now. If it no longer holds, the write is
refused with what changed.

### B3 — a hold cannot name an agent
`--on` takes a message id, an ask id, a task id, `pause` or `stop`. The commonest real
dependency in this company — *I am waiting for the head above me to rule* — cannot be
written down at all. So `mgr` wrote it in prose, in a `--task` string, where no code
can read it.

**Fix.** `--on <agentId>` becomes legal. It lifts when that agent reaches `done` or
`failed`. It **breaks** when that agent's heartbeat goes stale.

### B4 — no hold ever checks whether anyone is left to lift it
`holdLifted` (`bin/guards.mjs:95`) asks whether the awaited item has closed. It never
asks whether the agent who would close it still exists. A hold on a task owned by a
gone agent is a hold on nothing.

**Fix.** A hold has two outcomes, not one. **Lifted** — the thing happened. **Broken**
— the thing can no longer happen, because whoever had to do it has no heartbeat.
Broken is not a quiet state: it is promoted to the commander as an ask, because the
commander is the only agent that can spawn a replacement.

### B5 — nobody runs the lift
`liftedHolds` exists and is correct. It is run by the agent that holds the hold —
which, if that agent is gone, is never. The one function that would have caught today
could only be called by the thing it was meant to catch.

**Fix.** The sweep belongs to whoever is still alive: `gate` and `inbox` run it on
every call and print lifted and broken holds, and the supervisor escalates a broken
hold it has seen twice.

### B6 — an unruled report has no owner on record
`army.json` has **`reports: 0`** for this run. Reports exist only as events. So the
question "who owes a verdict, and are they alive" cannot be asked of the state at all,
and the thing that stalled the run was invisible by construction.

**Fix.** An obligations view — one verb, one list: every report awaiting a verdict,
every task in `doing`, every open ask, every open order, each with the agent who owes
it and that agent's liveness. The commander reads it before it decides anything, and
`done` reads it before it closes.

### B7 — a turn may end with obligations outstanding
`th-core` ended its turn with five reports addressed to it and no verdict on any.
Nothing objected.

**Fix.** `status --state waiting|blocked` is refused for an agent that has reports
addressed to it awaiting a verdict. The refusal lists them. You rule, then you wait.

### B8 — the ceiling counts ghosts
Mistake 40, already in run 5 as `r5-guard-ceiling`. It is the same root: a row that
says `working` is believed by the budget long after the agent is gone. Recorded here
so the class is complete, not as new work.

---

## 4. The design

One concept, three consumers, and nothing new invented.

**Liveness** is already computable. `agentBeatAge(ag, army)` against `staleMinutes()`
gives three answers, and every consumer uses these words and no others:

```
alive   beat inside the window
stale   beat outside the window, run still open      -> may be gone, treat as suspect
gone    stale and the run or session has moved on    -> cannot act again
```

**An obligation** is a thing owed by a named agent. Four kinds, all of which already
exist in the data and none of which are currently queryable together:

```
verdict   a report addressed to a head, unruled
task      a task in doing or review, with an owner
ask       an open ask, owed an answer
order     an open item from Rafiul, owed a reply
```

**A hold** is a declared dependency: *this agent cannot proceed until that happens.*
It gets a third outcome. Today a hold is held or lifted. It must also be **breakable**,
and the thing that breaks it is the liveness of whoever owed the obligation it waits
on.

That is the whole design. Everything in section 3 falls out of it:

| | |
|---|---|
| B1 | a hold whose obligation is owed by the holder is refused at write time |
| B2 | the hold is re-validated on every write, so a stale hold cannot be inherited |
| B3 | `--on <agentId>` makes the obligation nameable |
| B4 | a hold whose obligation is owed by a gone agent is **broken**, not held |
| B5 | `gate` and `inbox` run the sweep, because they are run by whoever is alive |
| B6 | obligations are queryable, so "who owes what, and are they there" is one command |
| B7 | a turn cannot end in a hold while the agent owes a verdict |
| B8 | the ceiling counts alive, not `working` |

---

## 5. What this must not do

- **No hold may be broken silently.** Breaking a hold means somebody's work was
  abandoned. It goes to the commander as an ask, with what was owed and by whom.
- **No guard may spawn, kill, stop or retry anything by itself.** It refuses, it
  reports, it escalates. Stopping a run stays Rafiul's, as it was this morning.
- **Nothing acts as Rafiul.** `bin/meeting-lib.mjs:60` stands. A broken hold escalates
  to the commander, never to a synthesised instruction from him.
- **No refusal may block legitimate work.** Every guard here ships with its passing
  case written first: the wait that is correct must still be writable. A guard that
  stops real work is worse than the hole it closed.
- **The supervisor flags, the CLI stops.** A flag is a note; only a refusal is a stop.
  Anything in this file that matters is a refusal.

---

## 6. Where it lands

All of it is `bin/army.mjs` and `bin/guards.mjs`, which `staff-guards` owns for run 5.
It is the same code it is already inside for `r5-guard-hold` and `r5-guard-ceiling`,
which is why it goes there rather than into a new run: a second editor in that file is
how run 3 lost time.

Order of work, because the later ones depend on the earlier:

1. B6, the obligations view — everything else reads it
2. B4 and B3, broken holds and `--on <agentId>`
3. B1, B2 and B7, the three write-time refusals
4. B5, the sweep in `gate` and `inbox`

Each one ships with a test in `test/guards.test.js` in both directions, and the whole
of section 2's timeline is the regression case: load a run where a head holds on its
own verdict and then goes stale, and the system must say so rather than wait.
