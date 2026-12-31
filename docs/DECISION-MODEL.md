# The decision model

Who decides what in an Army run, and where the system enforces it. Written and checked
against the code on 30 December 2026, after Rafiul asked *"kono decision model use korbo
naki oita kamon hbe"* (`AUDIT-2026-12-30.md`, Wave 7).

**We already run a decision model. It had never been written down**, so agents learned it
by being refused. This file adds no authority and removes none. If it and the code ever
disagree, the code is right and this file has a defect.

**The model in three lines:**

1. What cannot be undone is Rafiul's to decide, by his typed approval.
2. What can be undone is decided by the role accountable for it, and recorded.
3. Nobody rules on their own work.

---

## 1. The four mechanisms that already decide things

Code is named by function, not line number, because `bin/army.mjs` changes often.

| Mechanism | What it decides | Where |
|---|---|---|
| **The capability matrix** | Whether a request is `allowed`, needs `approval` or is `refused`, by capability, role, scope and run ceiling. The strictest answer wins, so no layer can loosen another | `capabilities.json`, read by `loadMatrix`, `effectiveCells` and `judge` in `bin/army.mjs` |
| **The hard-gate tags** | What no agent may ever decide: `deploy`, `push`, `paid-api`, `sms`, `email`, `client`, `destructive`, `money` | Rows of `capabilities.json`; `PROTOCOL.md` section 6; `approvalRefusal` in `bin/answer-guard.mjs` stops an agent answering one |
| **The verdict line** | Who rules on a report: the head it is addressed to, which is the author's `reportsTo` unless it was sent to another head. Never the author. A `qa` agent may send work back but never accepts | `cmds['verdict']` in `bin/army.mjs`; `PROTOCOL.md` section 9 |
| **Autopilot** | Which questions answer themselves. Today that is only a plain test or lint rerun, by Rafiul's decision of 29 December (`ask-my7m50sq-1egk`) | `control.json`; `safeVocabulary` and `cmds['ask']` in `bin/army.mjs`; `gate` prints the setting |

**The limit of the enforcement.** The CLI judges the requests agents file. It is not a
sandbox: `capabilities.json` says so itself. Nothing here stops an agent that runs a
deploy command without asking. The standing orders in `PROTOCOL.md` section 6 are what
cover that.

## 2. The one borrowed idea: reversibility

A **one-way door** cannot be put back as it was: money is spent, data is gone, or
somebody outside has seen it. A **two-way door** can.

The eight hard-gate tags are all one-way doors. They cover six kinds of action, because
three of the tags are one kind:

| Kind of action | Tags | Why it cannot be undone |
|---|---|---|
| Deploying | `deploy` | Real users have already met it |
| Pushing | `push` | The remote, and anyone who pulled, has it |
| Messaging a person outside | `sms`, `email`, `client` | It has been read |
| Destroying | `destructive` | The files or records are gone |
| Paid API calls | `paid-api` | The call is billed |
| Other spending | `money` | The money has left |

**One-way doors are Rafiul's, every time.** Autopilot never opens one, no channel is
exempt, and nothing acts as him. A timed-out approval is not a yes. A missing approval is
not a yes.

**Two-way doors belong to the role accountable for them.** That agent decides, records
the decision with `log`, and moves on.

**The gates hold more than the one-way doors, on purpose.** The matrix also holds
`install` and `secrets`, and refuses `control-plane` to every agent. Any `ask` it does not
recognise waits for Rafiul too. Some of those can be undone. They are held as caution, and
being reversible does not take an action out from behind a gate that exists.

## 3. How good the evidence is

| Idea | Grade | Basis |
|---|---|---|
| RAPID (Bain) | **Unevidenced** | Practitioner framework. The audit's search on 30 December found no controlled study; claims such as "a single decider prevents stalled decisions" are asserted, not measured |
| DACI | **Unevidenced** | The same |
| One-way and two-way doors | **Heuristic, untested** | Primary source: Bezos, [Amazon shareholder letter for 2015](https://www.sec.gov/Archives/edgar/data/1018724/000119312516530910/d168744dex991.htm). It argues for lighter process on reversible decisions. It is not a study |

**Only reversibility is adopted**, and only because it describes what the hard gates
already are. RAPID and DACI are not adopted: no new roles, no acronym, no matrix to fill
in before work starts. That one named agent rules on a report, and never its author, was
in the CLI before this file and is not borrowed from them.

## 4. What writing it down earns

1. **A test for a new kind of action.** Ask "can this be put back exactly as it was?" If
   not, and no hard-gate tag covers it, the tag list has a defect: report it. An `ask`
   nobody foresaw already waits for Rafiul. The gap is the action an agent never thinks
   to ask about.
2. **A name for the decider.** Two measured failures came from a decision made without
   what was owed to it: `MISTAKES.md` row 35, a verdict three minutes behind an open
   instruction, and row 39, a run closed over eleven of Rafiul's open orders. The CLI now
   refuses row 39: `cmds['done']` stops while the run owes anything, unless the closer
   records why. **Row 35 is only partly closed.** `cmds['verdict']` refuses an acceptance
   only when the open message or ask names the task with `--task`. Without `--task`, as in
   the real case, the acceptance still goes through. So put `--task <taskId>` on every
   instruction about a piece of work.
3. **Speed where it is safe.** A reversible decision sent to Rafiul costs him time and
   stops the agent. Treat one as a defect in this page, not a fault in the agent.

## 5. How to use it

1. Name the action. Can it be put back exactly as it was, with nothing spent, lost or
   seen outside?
2. **No, or you cannot tell:** file an `ask` with the tag and wait. Do not look for
   another route to the same effect. A needless question costs one question.
3. **Yes, but a gate holds it anyway** (section 2): the gate wins. File the `ask`.
4. **Yes, and it is yours:** decide, `log` it, carry on.
5. **Yes, and it is somebody else's, or you want a second view:** send your head a `msg`
   and note the id it prints. Do not use `ask` for this. Unless it is a plain test or lint
   rerun, an `ask` goes to Rafiul, and your head cannot answer it for him.
   - **Do not stop to wait.** A head whose turn has ended reads it only when resumed. Carry
     on with the choice that is easiest to undo, and `log` it.
   - **Read the answer** with `state --run <run>`, under `messages`, by that id. It does
     not come to your `inbox`.
   - **A head's reply is never an approval.** `msg` is not judged by the matrix, so it will
     carry a gated question without stopping you. Anything in section 2's table, or held by
     a gate, still goes to `ask`.
6. **It is a ruling on somebody's work:** the head the report is addressed to decides.

## 6. What this page does not do

It does not weaken a gate or make an exception to one. It does not give autopilot a path
to one. It does not let anything act as Rafiul, and it does not let anyone rule on their
own work.
