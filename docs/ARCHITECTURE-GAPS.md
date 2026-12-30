# Architecture gaps — what the mistakes are asking for

Written 29 Dec 2026, from run `2026-12-29-army-one-board-one-office-you-can-walk` while it was
still running, and from `docs/MISTAKES.md` rows 1-36.

**The one sentence.** Every mistake in rows 30 to 36 was *caught*, most of them within minutes,
and being caught changed nothing except which agent then spent a message on it. A supervisor flag
is a note. A CLI refusal is a stop. The work left is not more watching — it is converting
catches into refusals.

Each gap below names the mistake it comes from, what the pattern is, and the smallest thing that
closes it. Nothing here is built yet.

---

## 1. Phase-guarded verbs — one legality table, not a refusal per bug

**From:** row 31 (`plan --file` wiped a live run's phase and every agent's status; the dashboard
told Rafiul the run had not started for 47 minutes).

What is happening now is refusal-by-refusal. `bin/plan-validate.mjs` grew refusal #1 to #5 one
report at a time, and `qa-r3` then found two more ways past #5 (P7a/P7b: a tasks-only plan, and a
plan whose agents array is empty). That is shape **D** — a denylist, which can never be complete.

**The pattern:** one table of verb × phase, and one guard every verb passes through before it
touches state. `plan` is not a special case; `hire` resets a working agent, `done` closes a run
with tasks in flight, `verdict` rules after a workstream is filed. Each of those is the same
hazard with a different name.

```
            intake recon design awaiting-go running verify report done
plan --file   ok    ok    ok       ok         NO      NO     NO   NO
hire          -     -     -        ok         warn    NO     NO   NO
verdict       -     -     -        NO         ok      ok     ok   NO
done          -     -     -        NO         NO      NO     ok   NO
```

Smallest version: `bin/guards.mjs` exporting `assertLegal(verb, phase, state)`, called once at
the top of dispatch in `bin/army.mjs`, with the table as data. Generalise `plan-validate.mjs`
into it rather than adding a sixth refusal.

---

## 2. Correlation ids, and close-on-reply only

**From:** rows 30 and 32. An answer sent as a *new* message does not close the question it
answers. Two of the six items open on Rafiul's screen at 06:40 had already been answered — one of
them by the commander, in a message that literally opened with "Answer to your question on
P7a/P7b". The other was answered by fixing the phase, 48 minutes before.

**The pattern:** request-reply correlation. A message is not closed by anyone writing an answer
somewhere; it is closed by a reply that names it.

- Every `msg` and `ask` carries an id; `reply --id` is the **only** thing that moves it to
  `answered`. That part exists and was not used.
- `msg --from X --to Y` prints a refusal, or at minimum a loud warning, when Y already has an
  open question addressed to X. The commander would have been told, at 06:38, that it was writing
  prose instead of closing `msg-my8aiage-mbfe`.
- `done` is refused while any item addressed to the closer is open. Row 30's run closed with
  Rafiul's order still open; this is the guard that would have stopped it.
- `inbox` runs at the top of every loop pass, before any decision. That rule is in this run's
  standing orders already; the guard is what makes it true when a session gets busy.

Cost: about twenty lines and one field. This is the cheapest high-value gap in the list.

---

## 3. Ownership covers resources, not only files

**From:** row 33. One approved `npm install d3-hierarchy@3.1.3` pruned Playwright out of
`dashboard/node_modules` and broke the browser proof for **every** verifier at once. The commander
then sent eight messages, one per agent, telling each not to reinstall.

The file-ownership table in each brief lists `.tsx` and `.mjs` files. It does not list
`package.json`, `node_modules`, the ports, or the machine. So the one thing every agent depended
on belonged to nobody.

**The pattern:** two rules.

1. **An install is a gate, like a deploy.** One owner per run (the technical head), announced
   before it runs, lockfile diff recorded after. Not because installing is dangerous, but because
   it mutates ground that ten other agents are standing on.
2. **Verification tooling does not live inside the project being modified.** A pinned tool root
   (one Playwright, one browser cache, read-only) that no task can change. Today the proofs run
   from the `umnotho` project's copy by accident; it should be by design. A dependency change
   must not be able to disarm the verifiers — that is shape **B**, a proof that stops being able
   to fail.

Every brief's ownership table gains rows for `package.json`, `node_modules`, ports and the tool
root, each with exactly one owner or the word `nobody — gate`.

---

## 4. Admission control for the machine, not a request to be considerate

**From:** row 34. Eleven agents each started a Next.js dev server. Load average reached 13.8,
Rafiul's own dashboard on 7777 stopped answering (`curl` → 000 after 100 s, twice), and
`staff-plain` could not run its check at all. The commander fixed it by hand, mid-run, with a cap
of two scratch dashboards; load came back to 2.11.

An agent cannot see the other ten processes. Asking each one to be considerate of a shared machine
is the same category error as asking each one not to collide on a file — which is why briefs
assign files instead of asking nicely.

**The pattern:** leases, handed out by the thing that can count.

```
army port:lease  --run <id> --agent <id> --purpose dashboard   # prints a port, or REFUSED: 2/2 in use
army port:release --run <id> --agent <id>
```

- A cap in `control.json` (`maxScratchServers: 2`, `maxBrowsers: 1`), so Rafiul can raise it on
  the dashboard when his laptop is free.
- **7777 is reserved.** Nothing in a run may compete with the CEO's own window; a run that cannot
  read 7777 pauses rather than hammering it.
- A lease that is never released expires, so a dead agent does not hold a port forever.

---

## 5. A verdict checks for instructions still in flight

**From:** row 35. At 06:24 `mgr` asked `th-ux` to fold a finding into its chart ruling; at 06:27
`th-ux` accepted the work; at 06:28 the commander asked whether the finding was in what it
accepted, and it was not.

Nothing in `verdict` looks for an open item about the task being ruled on. The verifier was not
careless — it answered correctly for what had reached it.

**The pattern:** preconditions on the gate, same shape as gap 1. `ask` and `msg` take
`--task <id>`; `verdict --verdict accepted` is refused while an open item references that task,
and names it in the refusal. The verifier then either folds it in or rejects, which is the whole
point of having a gate.

---

## 6. The supervisor needs teeth: the third repeat becomes a refusal

**From:** the supervisor's own output. Its last tick at 07:03 reported 7 issues, 1 high, and
**eight proposals, every one of them `duplicate:repeat:*`** — meaning it has seen each pattern
before and has nothing new to say. The daily digest shows `order-unanswered` repeating across
three runs, `silent-working`, `eta-passed` and `no-checkpoint` across four. Five of the eight sit
under **Held — held to 2026-12-30**.

A pattern seen in three separate runs is not news. It is a finished specification for a guard,
written by the system itself.

**The pattern:** a promotion rule.

- First appearance: a flag.
- Second: a flag, counted.
- **Third: the supervisor files one `ask` that proposes the specific CLI refusal in words Rafiul
  can approve or reject**, and that ask stays at the top of the digest until he answers. It never
  goes to Held.

Rafiul's own standing requirement (he asked for an agent that catches wrongdoing, fixes it, and
updates the system daily — *with his approval, and the fix verified*) is exactly this loop. Right
now it stops at "proposed, held", which is why rows 30 to 36 are all still Open.

Also, trivially: the never-spoke check must skip the `supervisor` role, which cannot file a status
because it is the loop doing the checking (row 36). A watcher that reports itself as missing
teaches whoever reads the flags to skim them.

---

## Run 5 status (th-core, 29 Dec 2026, `2026-12-29-army-the-guards-close-what-is-open-count`)

Ticked only on a head's own rerun. `[x]` closed, `[~]` partly closed, `[ ]` not closed.

- [~] **Gap 1, phase-guarded verbs.** Part closed by the guards, accepted 29 Dec (round 2, `rep-my8koz6g-53bt`). `done` and `phase done` refuse while an item from Rafiul is open, listing them oldest first. `--leave-open "<reason>"` records the reason and the ids. `phase stopped` stays allowed and logs the ids it leaves open. `phase` refuses any name that is not a real phase (`Done`, ` done`, `wave-2`). Evidence: th-core scratch reruns at 09:58Z and 10:57Z, and `guards.test.js` 52/52. Still open: the verb × phase table itself. These are still refusals per verb, not one `assertLegal` table.
- [x] **Gap 2, close-on-reply.** Closed by the guards, accepted 29 Dec. `reply --id` and `msg --answers` share `closeMessage()`, which records the same fields and the same event. It refuses an item that is already answered (QA P5), the wrong recipient, and an unknown id. A plain `msg` to someone with an open message to the sender prints the `--answers` hint. `inbox` lists oldest first with `ageMinutes`. `done` refuses while Rafiul's items are open, whatever the casing of `from` or `state` (QA P12). Every identity flag refuses a person's name and any non-ASCII look-alike (Cyrillic `rаfiul`, Greek `οwner`). Evidence: th-core scratch reruns at 09:57Z, 10:16Z and 10:57Z, and `guards.test.js` 52/52, full suite 655/655.
- [ ] **Gap 3, ownership covers resources.** Not closed in run 5. The installs gate exists only as a brief rule, and there is no pinned tool root.
- [~] **Gap 4, admission control.** Ceiling part closed by the guards, accepted 29 Dec. An agent with no beat for 25 min (`ARMY_STALE_MINUTES`) is not counted. hire's refusal names the stale runs and their age. `stale` prints each `phase stopped` command and runs none: on the real runs/ it listed 15, and the army.json hashes and mtimes were unchanged. Scratch part: Part closed by `r5-tool-distdir`, accepted 29 Dec. `dashboard/scripts/scratch-dev.mjs` refuses 7777 (also `07777` and `--port=7777`) and a busy port, and refuses to start while 2 `next-server` processes run. Each scratch server gets its own `distDir` and tsconfig. Evidence: 7777 served 16/16 pages at 200 before, during and after a scratch server on 7811. `tsconfig.json` and `next-env.d.ts` hashed the same throughout. A third server was refused with "2 Next dev servers are already running; the machine cap is 2". Still open: leases (`port:lease`/`port:release`), the cap in `control.json`, and lease expiry. The ceiling's staleness rule (`r5-guard-ceiling`) waits on the guards rework.
- [x] **Gap 5, verdict waits for instructions in flight.** Closed by the guards, accepted 29 Dec. `ask`, `msg` and `report` take a validated `--task`. `verdict accepted` is refused while an open ask or message carries any of the report's tasks (or the agent's own tasks), plus any `verdict --task`. An unknown `--task` is refused. Send-backs are never held. Evidence: th-core scratch reruns at 10:16Z and 10:57Z. A foreign or bogus `--task` no longer slips past. Mutant (union reverted) fails 1 test. Still open, out of scope: Rafiul's dashboard messages carry no task (QA P4), so they cannot block a verdict by task.
- [ ] **Gap 6, supervisor promotion.** Out of run 5 by decision.

## What is already working, measured, so none of the above reads as a verdict on the system

- **The chain caught real defects, and the heads reran rather than transcribed.** `th-ux` rejected
  `r3-chart` at round 0 on its own measurement (`chart.css:72/77` clamping text to two lines while
  the card had 40-60 px blank below it), and confirmed CH7 on its own scratch run (`minCardW`
  512 px at 1920) before ruling.
- **QA found things that mattered**: the plan loader accepting a dangling `reportsTo`, cycles,
  self-report and duplicate ids (P3-P6); two ways past the new live-run refusal (P7a/P7b); a report
  sent to the wrong head making a person walk twice; `1 people` in the chart header.
- **Routing held under load.** Of roughly fifty messages, every one but the two in row 32 was
  answered, most inside a few minutes, through three tiers.
- **The machine recovered.** Load 13.8 → 2.11 with one listener left, after the commander's cap.

The gaps above are about turning a system that notices into a system that refuses.
