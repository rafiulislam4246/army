# Talking to your team: the plan

## 1. For Rafiul

**Is this one day's work?** No, not as one piece. It is 19 steps, plus 3 optional ones, and each is small enough for one person. Every group below leaves you something you can use. Nothing has been built yet.

**What you will be able to do, in the order it arrives**

1. **Trust what you send.** Today a message can vanish if you and an agent save at the same instant. Hiring someone under an id already in use wipes that person's work and reports. Both were seen in test copies. These two repairs start now, on their own. Two steps, seven files.
2. **Name a person.** Everyone gets one lasting id, shown in their panel and easy to copy. Two steps, four files.
3. **Put more people under someone.** You do it from their panel, with a suggested hire you can change. New people read "hired, not started yet", and you see how many are waiting. Four steps, about fourteen files.
4. **Hold a real conversation.** It has many turns, stays open until you close it, and sits beside the office as a fourth tab. One is with your manager, one with your assistant. Five steps, about sixteen files.
5. **Call people.** Opening a conversation calls that person to your room; a button calls several to the meeting room. They finish the step they are on, save their place and walk over. When you leave the conversation they go back to the same work, and the conversation stays open for next time. Three steps, about fifteen files.
6. **Let them act on what you say.** The manager hires and meets the other heads for you. The assistant arranges meetings and writes them up. Three steps, about nine files.

**What a conversation can honestly be**

An agent only thinks while a Claude window is open on your laptop. With no window open, your words are saved and the screen says nobody is there to answer. With a window open and free, you get an answer. If the person is in the middle of something, you see that, and why. The screen will never show "typing" unless someone really is. How quick each case is has not been measured; measuring it is one of the first steps.

A "yes" typed in a conversation will never approve a deploy, a payment or a message to a client. Those still need the approval button.

**What only you can decide**

1. **Who answers you?** I recommend a second Claude window just for conversations. You must leave it open, it uses the same plan allowance as your other work, and it cannot bring back someone who has stopped: only the working window can. Otherwise the working window answers, and you wait whenever it is busy.
2. **What if no window is open?** I recommend saving your words and saying so. Otherwise the dashboard starts Claude by itself. That uses your plan with nobody watching, can cost money beyond your plan's limits, and needs your separate approval.
3. **Should the dashboard check that it is really you?** I recommend yes, by fingerprint, before calls are switched on. Today a program on this laptop can send as you, approvals included. The check makes a fake show up as a fake. It does not stop one, because a program could still change the files directly. If you say no, conversations carry that same weakness.
4. **May we add a small notice to your Claude settings, so a called person hears you at their next step?** I recommend yes, once it is measured. Otherwise they hear you when they next check in, which can be a whole task later.
5. **Who gets a lasting id?** I recommend the manager, the assistant, everyone on the run in hand, and every new hire. If you also want people from old runs, somebody must first decide which of them were the same person.

**Your answers, 30 December 2026.** 1: the working window answers; no second window. 3: yes, check by fingerprint. 4: yes, once it is measured. 5: the manager, the assistant, everyone on this run and every new hire. Question 2 is still open.

**When each answer is needed.** Group 1 and the measuring need nothing from you. Question 5: before group 2 hands out ids. Question 1: before group 4 is finished. Questions 3 and 4: before group 5. Question 2 can wait until everything else works; until you answer, your words are saved and nothing starts by itself.

---

## How to read the rest

Written 30 December 2026 by `staff-scope` for task `o-scope`. Every existing name was checked in the working tree that day. A path is relative to `army/`; `path#name` is a function or constant in that file. **(new)** marks something a step would create, which does not exist yet. "Measured" means a command was run in a scratch copy. "Documented" means Anthropic's documentation says so and we have not tried it. Steps are S0 to S21 and are listed in section 7. S21 was split from S5 after the first review, so it sits beside S5 in the table.

## 2. What exists and what is missing

### Order 1: the conversation (`msg-my8hpu1r-cpz5`)

| | Today | Missing |
|---|---|---|
| Turns | `bin/army.mjs#closeMessage` writes one answer and closes the item. `dashboard/app/api/msg/route.ts` writes one question | A record with many turns (S8) |
| Meeting | `bin/meeting-lib.mjs#planMeeting` takes one line in, `bin/meeting-lib.mjs#planClose` one line out. No run now on this machine has recorded a meeting | Turns during it, and a write-up (S15) |
| Before a run exists | Messages, approvals and meetings all live in a run folder | A place outside `runs/` (S8) |
| The manager's knowledge | `roles/delivery-manager/ROLE.md` is researched. `bin/army.mjs#roleDocsFor` finds it from the designation | Live figures beside it: who is on, their own ETA, cost, the ceiling (S11) |
| The assistant | `roles/executive-secretary/ROLE.md` is researched | It cannot call a meeting. Measured: `pa is staff. A meeting is called by the manager, a head or the commander.` (S15) |
| Full screen | `dashboard/components/shell/OfficeSlot.tsx` already mounts the drawer inside the full-screen element | The tab itself, and a real click (S10, S17) |

In the run that received these orders, `mgr` and `pa` are on the roster with no start time and no heartbeat. They never ran, and all five orders are still open.

### Order 2: where it happens, and calling (`msg-my8hscl6-asuu`)

| | Today | Missing |
|---|---|---|
| The tab | `dashboard/components/shell/drawerModel.ts#DRAWER_TABS` has three. `dashboard/lib/office/ceo.ts#DrawerTab` repeats the list and must change with it | The fourth (S10) |
| Calling | No action, route or verb | Opening a conversation is a call, and so are two buttons (S12, S13) |
| The refusal | `bin/meeting-lib.mjs#planMeeting` refuses `--called-by rafiul`, now at line 62 | It stays. The dashboard path and the note beside it are new (S12, S13) |
| Walking to your room | `dashboard/lib/office/ceo.ts#ceoTrips` walks an agent there for an open ask only | A walk for a call (S14) |
| Your seat | `dashboard/components/office/People.tsx#RafiulAtDesk` is a fixed figure | You at the table (S14) |
| A group walking | `dashboard/lib/office/movement.ts#scheduleTrips` drops a walk once `BATCH_PAST` (3) are waiting | Measured: six people called, four walk and two simply appear. Calls must not drop anyone (S14) |

**A trap found while checking.** `bin/meeting-lib.mjs#planClose` uses the caller's name when `--by` is left out. Give it a meeting whose caller is `rafiul` and any agent can close it, and the record says he did. Measured: `closedBy: 'rafiul'`, outcome `agent closed it`. It cannot happen today, because no such meeting can exist. S12 closes it before S13 makes one possible.

### Order 3: pause, never lose (`msg-my8hsseo-mmkt`)

| | Today | Missing |
|---|---|---|
| Saving their place | `army checkpoint` and `army resume` work, one file per agent | A rule tying it to a call (S12) |
| Hearing the call | Agents read `army inbox` and `army gate` between tasks (`docs/PROTOCOL.md` sections 5 and 7) | Anything quicker (S0, S18) |
| Keeping the hold | An agent row has one hold. Measured: an agent waiting on a deploy approval re-filed `waiting` on something else, and the first hold was gone from its row. The approval itself stayed open | A call that never touches the hold (S12) |

### Order 4: the employee id (`msg-my8hgbzq-h024`)

| | Today | Missing |
|---|---|---|
| The record | `bin/army.mjs#companyAdd` refuses a duplicate. `bin/army.mjs#companyWho` lists a person's projects | Use: 0 employees, and no agent in any run has an id |
| Someone already working | Only `army hire`, which wipes them (order 5) | A verb that attaches an id and changes nothing else (S2) |
| Two rows, one person | Measured: `army plan` loaded two agents on the same unknown employee id, exit 0 | Two refusals (S2) |
| The panel | `dashboard/components/agent/AgentDetail.tsx` never shows it | S3 |

`docs/AUDIT-2026-12-30.md` later splits the company into several offices. Ids must therefore be unique across all of them, so an id carries no office or department in it.

### Order 5: add someone under this person (`msg-my8hc7ks-c22n`)

| | Today | Missing |
|---|---|---|
| The CLI | `cmds['hire']` in `bin/army.mjs` | Measured: hiring an id that exists resets state, task, note and ETA, **and erases its reports** (1 became 0). Hiring on a finished run succeeds, exit 0. Both must be refused (S5, which starts now) |
| Your way in | Four routes write: `dashboard/app/api/msg/route.ts`, `dashboard/app/api/control/route.ts`, `dashboard/app/api/answer/route.ts`, `dashboard/app/api/staffing/route.ts` | A hire route and form (S7) |
| The trial run | `dashboard/components/staffing/save.ts#cliDryRun` runs `army plan` on a throwaway copy | The same for `army hire`. Its copy must set `ARMY_SUPERVISOR` to `off`, or a trial on a running run starts a background watcher in a folder about to be deleted (`bin/supervisor-lib.mjs#ensureLoop`). The copy holds one run, so the machine ceiling is only truly checked by the real command |
| The verifier rule | `dashboard/components/staffing/model.ts#verifierIssues` | Applying it to one new hire (S7) |
| "Not started" | An idle row with no start time and no heartbeat already means it, but nothing says so | S21, S6 |

**The known staffing gap.** `dashboard/components/staffing/model.ts#validatePlan` accepts a row that has a department and no designation. Measured on one plan: the form found no errors, and the CLI refused it with `has no designation`. Nothing wrong is saved, because the trial run catches it, but you learn only when you press Save (S4).

## 3. The hard part: who is there to answer

An agent is not a process that sleeps. It is a turn, and when the turn ends nobody is there (`docs/ARCHITECTURE-LIVENESS.md` section 1, `docs/MISTAKES.md` row 41). Only an open Claude session can start one or bring one back. The dashboard can store words. It cannot think.

| Situation | What truly happens | What the screen says |
|---|---|---|
| No session open | The turn is saved. No reply is possible until you open one | "Saved. Nobody is here to answer." |
| Session open and free | A background wait notices the turn and wakes the session, which reads the thread and answers. Our tool description says a finished background command wakes a session. Speed: not measured (S0) | "Your manager is here", only while the wait keeps signing in |
| Session open but busy | The turn waits for the session to reach it. Whether that is the next step or the end of the job is not measured (S0) | "Your manager is busy. Your message is waiting." |
| The agent is mid-task | It hears at a step boundary at best, and at its next check-in otherwise | "Finishing a step", then the reason if it takes long |
| The agent's turn has ended | Documented: the session that started it can bring it back with its memory. Another session cannot; it can only start a new agent from `army resume` | "Not at their desk. Being brought back", or "Nobody can bring them back until the work window is open" |

With no real manager on a run, whoever holds the session plays the part, and each turn says so: "answered by the commander's session, as manager". That is what order 4 asks for.

### The options

| | How | What it costs | Verdict |
|---|---|---|---|
| **A** | The working session answers | Plan usage only. Every wake sends that session's whole history, which is large mid-run. You wait while it is busy | Fallback |
| **B** | A second session kept open for conversations | Plan usage only, from a smaller history. One more window to keep open. It cannot bring back another session's agents, so calls travel through the files | **Recommended.** It is the resident worker already chosen in `docs/ROADMAP.md`, item 8 |
| **C** | The dashboard starts `claude -p` for each turn | Works with no window open while the laptop is on. Help page dated 30 October 2026: signed in with the plan, it draws on the plan's limits. With an API key it is billed per use, and usage credits switched on can be spent past the limit. A web address that starts an agent also needs the identity check first | **Hard gate** (`paid-api`, `money`). S20, only on your approval |
| **D** | The dashboard calls the Claude API directly | Billed on every turn. No tools and no access to the runs unless we rebuild them | **Hard gate** (`paid-api`). Not recommended, not planned |

Sources: [headless](https://code.claude.com/docs/en/headless), [plan usage](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan), [costs](https://code.claude.com/docs/en/costs), [subagents](https://code.claude.com/docs/en/sub-agents), [hooks](https://code.claude.com/docs/en/hooks).

## 4. The shape of a thread

`messages.json` stays exactly as it is. A thread lives outside every run, because a conversation may come before one:

```
army/threads/<threadId>/thread.json     (new)  small, rewritten under the lock
army/threads/<threadId>/turns.ndjson    (new)  one line per turn, only ever added to
```

```json
{ "id": "th-...", "with": "<employeeId>", "title": "...", "state": "open",
  "openedAt": "...", "closedAt": null, "runId": null,
  "seen": { "<employeeId>": 7 } }

{ "seq": 8, "at": "...", "clientId": "...", "kind": "say",
  "by": { "person": "agent", "employeeId": "...", "runId": "...", "agentId": "mgr", "playedBy": "commander" },
  "text": "...", "did": [{ "what": "hire", "runId": "...", "id": "staff-x" }] }
```

- **Attribution.** `by.person` is `rafiul` or `agent`. The dashboard route writes only the first and the CLI only the second. `playedBy` is filled when one session plays another's part.
- **Open until you close it.** Only the dashboard closes a thread, and it can reopen one.
- **Sent, seen, answered** are worked out from `seq` and `seen`. No status is stored that could go stale.
- **`did`** ties "I hired two" to records. The CLI refuses a `did` whose record does not exist (S16).
- **`kind`** is `say`, `report` (the meeting write-up) or `note` (a call, a wait and its reason).
- `runs/` readers never meet a thread: `dashboard/lib/state.ts#snapshot` and `bin/army.mjs#allRuns` read `runs/` only. The live feed must therefore learn the new folder in `dashboard/lib/state.ts#fingerprint` (S9).

### Simultaneous writes

`bin/army.mjs#lockDir` already locks any folder by making `.lock` in it. It takes over after 10 seconds and gives up after 20. Each thread folder gets its own lock, so a conversation never holds up a run. `seq` is assigned inside the lock, and a repeated `clientId` returns the first turn instead of adding a second. The lock covers one file write, never the time an agent spends thinking.

**The dashboard takes no lock today.** Its routes read, change and replace the same files the CLI does. Measured under deliberate hammering, using the dashboard's own read and write functions beside the real CLI: 14 of 60 CLI messages and 65 of 1,087 dashboard messages were lost. The head repeated it at three speeds: with 3 ms between dashboard writes 8 of 60 and 27 of 991 were lost, at 50 ms 1 and 4, at 500 ms none. So ordinary use collides far less often, but a lost approval or order leaves no sign. S1 fixes this now, because threads would inherit it. The dashboard's lock must wait without blocking the server, and a test holds its two time limits equal to the CLI's.

## 5. Nothing speaks as Rafiul

**The rule in code.** Every agent-side verb refuses a human name through `bin/answer-guard.mjs#isHumanName` and `bin/answer-guard.mjs#idFlagRefusal`. The list in `bin/meeting-lib.mjs` also has `you`, so the new verbs use both lists. Opening, closing and calling exist only as dashboard routes. In the CLI, `army call` **(new)** does nothing but refuse and explain, as `cmds['control']` does for autopilot. The note beside the refusal in `bin/meeting-lib.mjs` will read:

> An agent may never call a meeting as Rafiul, so this refusal stays. Rafiul calling one himself comes through the dashboard's call route, as switching autopilot on does. Same asymmetry, same reason. Neither replaces the other: do not remove one because the other exists.

**What that does not stop.** The write routes have no authentication. `dashboard/lib/guard.ts` says so in its own header, and it was checked: a request with no browser headers gets 403, and the same request with one `Origin` header typed by hand passes. Any program on this laptop can do that, or edit the files directly. So today "dashboard only" is a rule agents follow, not a wall, and that already covers approvals and autopilot. This plan does not make it worse, but must not claim more:

1. **A turn is never an approval.** Threads never write `approvals.json`. An agent told "yes, deploy it" files an `army ask`, and the thread links to it. S8 tests this.
2. **A forged turn can cause only what can be undone.** A turn can lead to a hire, a meeting or a call. Anything behind a gate still waits for the button.
3. **S19 adds a real check.** A passkey unlocked by fingerprint signs what you send, and an agent cannot make that signature. An agent could still edit the files or the dashboard's own code, but an unsigned turn or approval would then show as unsigned. That is evidence of tampering, not prevention. It should cover approvals and autopilot too, where the risk is greater.

## 6. Pause, never lose

A call is its own record, `calls[]` **(new)** in the run's `army.json`. It never changes the agent's `state`, `task`, `hold` or tasks. That is the whole safety argument: what is never touched needs no restoring.

| Moment | Who writes it | What it requires |
|---|---|---|
| called | The dashboard (S13) | The person is on the run and not finished. The call keeps a copy of their state, task and hold, for comparison only |
| `army call:soon` **(new)** | The agent | A reason in plain words, shown to you |
| `army call:here` **(new)** | The agent | A checkpoint by that agent newer than the call, or it is refused. **They walk now**, not when you press the button |
| ended | The dashboard, when he leaves the conversation | Nothing else. The thread stays open |
| `army call:back` **(new)** | The agent | The call has ended, or his page has been gone for two minutes. It prints their task and the checkpoint's `next`. **They walk back now** |

Nothing in a call kills, stops or restarts an agent. The walk home shows that the agent itself signed back in, and the dashboard compares the task with the copy taken at the call. If nobody signs in, the person is not drawn at the desk working: the screen says "has not picked the work back up".

**What a step is.** One tool call. A single file write finishes before the agent can hear anything, so a call cannot cut a file in half. How the agent hears, slowest first:

1. Every `army` command an agent runs prints a waiting call, as `bin/army.mjs#printLiftedHolds` does for holds (S12). This can take a whole task.
2. A hook that speaks after every tool call (S18). Documented: hooks fire inside subagents and carry an `agent_id`. Not known: how to match that id to our agent id. S0 finds out. It changes your Claude settings, so it needs your yes.

### Opening a conversation is a call

Rafiul's words are "If I open a conversation with mgr, mgr WALKS to my room". So there are two separate things, and only one of them can hold a person:

- **The thread** is the record. It stays open for days, until he closes it. An open thread never holds anyone away from work.
- **The call** is the visit. It lasts while he is in the conversation, and it is what pauses them.

| He does | The call | The thread |
|---|---|---|
| Opens a conversation with a person | Starts, to his room. If that person is already called, the same call is used | Opens, or carries on |
| Looks at the list, or picks "Read without calling" | None. Nobody is disturbed | Unchanged |
| Leaves: closes the drawer, changes tab, opens another conversation, or presses "Let them go back" | **Ends.** They sign back in and walk to their desk | **Stays open** |
| Closes the conversation | Ends | Closes. He can reopen it, and that is a new call |
| Closes the browser or the laptop | The page can say nothing, so it ends when the agent finds his page has been gone for two minutes. The record says "his page was gone", never that he ended it | Stays open |

The two minutes are a limit on waiting, not a timer behind a walk: they walk back only when they sign in, as everywhere else. If nobody can come, opening still works. The turn is saved, the reason is shown, and nobody walks.

### When a step cannot stop cleanly

| Case | What the agent does |
|---|---|
| A long command, such as a build or the full tests | Files `army call:soon` **(new)** first if it can. If the call lands mid-command it cannot speak until the command ends, so the screen says "no answer yet, last seen" with the time |
| A change spread over several files | Finishes the set that must agree, or lists the unfinished files in the checkpoint's `--files` and `--stuck`. Then comes |
| Holding a lock others wait on | Releases it first |
| Waiting on an approval | Comes between two `army ask:wait` passes |
| Its turn has ended | Nobody comes until a session brings it back. The call says so |
| No sign of life within `bin/guards.mjs#staleMinutes` | The screen says it may be gone. No walk is drawn |

Time spent with you must not look like death. `army thread:say` **(new)** and the call verbs refresh `lastBeat`, and the ETA countdown moves on by the time away.

### Being called never satisfies a gate

The proof is S12's test, which must be able to fail. An agent waits on a deploy approval, is called, comes, and goes back. Then:

- `approvals.json` is byte for byte what it was;
- the agent's `hold` still names the same ask;
- `army ask:wait` still prints `TIMEOUT`, exit 2;
- with a deliberate fault that clears the hold on return, the test goes red.

## 7. The steps

One agent each. Every "done when" can fail. Test commands run from `army/`.

| Step | What | Files | Done when | After |
|---|---|---|---|---|
| **S0** | Measure what section 3 leaves open: waking a free session, a busy one, messaging a running agent, bringing back an ended one, a hook inside a subagent and its id. Scratch project only | `docs/CONVERSATION-PROBE.md` **(new)** | The file has five rows, M1 to M5, each with a command, two timestamps and the output, or "could not measure" and why. Counting rows that start `M` and a digit gives 5 | none |
| **S1** | **Starts now.** The dashboard takes the CLI's lock | `dashboard/lib/lock.ts` **(new)**, `dashboard/app/api/msg/route.ts`, `dashboard/app/api/control/route.ts`, `dashboard/app/api/answer/route.ts`, `dashboard/test/lock.test.ts` **(new)** | `node --test` on the new test: 60 CLI writes beside 1,000 dashboard writes, none lost. The same test without the lock goes red | none |
| **S2** | Employee ids: attach one to an existing row, refuse an unknown one, refuse two rows on one person in a run | `bin/army.mjs`, `test/employee-id.test.js` **(new)** | The new test: attaching changes one field and nothing else on the row; both refusals exit 1; `army company --who` lists one person on two runs. Then, on the run in hand, every agent has an id and no two match | S5 |
| **S3** | The id in the panel, selectable, with a copy button | `dashboard/components/agent/AgentDetail.tsx`, `dashboard/test/employee-id-browser.mjs` **(new)** | A headless click on copy puts the id shown on the page into the clipboard. An agent without one reads "no id yet" | S2 |
| **S4** | The staffing form refuses a row with no designation | `dashboard/components/staffing/model.ts`, `dashboard/test/staffing.test.ts` | On one such plan, the form's check and the CLI trial both refuse. The supervisor row stays allowed, as in `bin/army.mjs#designationRefusal` | none |
| **S5** | **Starts now.** `army hire` refuses an existing id and a finished run | `bin/army.mjs`, `test/hire-guard.test.js` **(new)** | The new test: an ordinary hire still works; both refusals exit 1 and name what is wrong; `army.json` is byte for byte unchanged, reports included. First check that nothing relies on re-hiring | none |
| **S21** | Someone hired and never started is owed by the commander, who starts them or logs why not | `bin/army.mjs`, `bin/guards.mjs`, `test/not-started.test.js` **(new)** | The new test: `army obligations` lists the new hire until its first `army status`; `army done` refuses while one is listed | S2, S5 |
| **S6** | "Hired, not started yet" and the count | `dashboard/lib/plain.ts`, `dashboard/components/board/AgentCard.tsx`, `dashboard/components/shell/views/OverviewView.tsx`, `dashboard/test/not-started.test.ts` **(new)** | The new test: the count is 1 after a hire and 0 after that agent's first status, and the words are never "Idle" or "Free" | S21 |
| **S7** | "Add someone under this person": a suggested role, designation, model and skills, one clause of reason each, all editable | `dashboard/app/api/hire/route.ts` **(new)**, `dashboard/components/agent/AddUnder.tsx` **(new)**, `dashboard/components/agent/AgentDetail.tsx`, `dashboard/components/staffing/save.ts`, `dashboard/test/hire-route.test.ts` **(new)** | The new test: a bad designation is refused in the CLI's own words; the route itself refuses an existing id and a finished run; a head weaker than the new hire is refused; every other agent row is identical before and after. The real `army hire` writes, after the trial passes | S3, S4, S6 |
| **S8** | The thread store and the agents' side: list, read, say | `bin/thread-lib.mjs` **(new)**, `bin/army.mjs`, `test/thread.test.js` **(new)** | The new test: 8 writers at once, no turn lost and no `seq` repeated; every human spelling refused; a closed thread refuses a turn; a turn saying "approved, deploy" leaves `approvals.json` unchanged | S21, and O2 of `docs/PLAN-ORGANIZATIONS.md` |
| **S9** | Your side: open, say, close, reopen, and the live feed | `dashboard/app/api/thread/route.ts` **(new)**, `dashboard/lib/thread.ts` **(new)**, `dashboard/lib/state.ts`, `dashboard/lib/types.ts`, `dashboard/test/thread-route.test.ts` **(new)** | The new test: 5 turns each way, close, reopen, and the sixth follows the fifth; a cross-site request gets 403; the existing message, answer and control tests pass unedited | S1, S8 |
| **S10** | The Conversation tab, fourth in the drawer | `dashboard/components/shell/drawerModel.ts`, `dashboard/lib/office/ceo.ts`, `dashboard/components/shell/OfficeDrawer.tsx`, `dashboard/components/shell/Conversation.tsx` **(new)**, `test/office-drawer.test.js` | The drawer test expects four tabs. With no listener signed in, the page says nobody is here. "Busy" and "here" appear only from a real sign-in | S9 |
| **S11** | The conversation window: a wait that ends when you speak, and a brief that prints the role, the roster, ETAs, `army cycle`, cost and the ceiling | `bin/thread-lib.mjs` (made by S8), `bin/army.mjs`, `docs/CONVERSATION-DESK.md` **(new)**, `test/thread-desk.test.js` **(new)** | The new test: a turn ends the wait, silence prints `TIMEOUT`, and the brief's figures equal `army state` on the same run, with "unknown" where cost was not recorded. Then the head asks it three wrong things, such as "put two more under them" at the ceiling, and rules on the answers by reading them. No command can judge that part | S0, S8 |
| **S12** | Calls, the agents' side; the note beside the refusal; closing the trap in section 2 | `bin/call-lib.mjs` **(new)**, `bin/army.mjs`, `bin/meeting-lib.mjs`, `test/call.test.js` **(new)** | The new test: the four gate checks in section 6; arriving without a fresh checkpoint is refused; going back is refused while he is still there, and allowed once the call has ended or his page has been gone two minutes, with the thread still open both times; `--called-by rafiul` is still refused; an agent closing a meeting you called is refused; the note is in the file | S11 |
| **S13** | Opening a conversation calls that person to your room, and leaving it ends the call while the thread stays open. Also your two call buttons, on the person panel and in your room. A meeting-room call takes up to 5 people, because you have the sixth seat, and writes a real `meetings[]` record | `dashboard/app/api/call/route.ts` **(new)**, `dashboard/components/agent/CallButton.tsx` **(new)**, `dashboard/components/agent/AgentDetail.tsx`, `dashboard/components/shell/Conversation.tsx` (made by S10), `dashboard/test/call-route.test.ts` **(new)**, `dashboard/test/open-calls-browser.mjs` **(new)** | By headless clicks: opening the manager's conversation makes one call to your room, and opening it again makes no second; closing the drawer ends the call and the thread still reads `open`; "Read without calling" makes none. The new route test: one person to your room and three to the meeting room each make one record; a sixth person, a finished person and a second open meeting are refused with the reason | S7, S10, S12 |
| **S14** | The office agrees: they walk on arriving and on going back, sit in your visitor chair or at the table, and you are at the table | `dashboard/lib/office/movement.ts`, `dashboard/lib/office/rooms.ts`, `dashboard/lib/office/ceo.ts`, `dashboard/components/office/People.tsx`, `test/office-call.test.js` **(new)** | The new test: no walk on "called"; one each on arriving and going back; five people called, five walk; the freeze test `test/office-freeze.test.js` passes unedited | S10, S12 |
| **S15** | The assistant arranges meetings and writes them up. The one staff role allowed to call one, in its own name, naming the turn where you asked | `bin/meeting-lib.mjs`, `bin/thread-lib.mjs` (made by S8), `dashboard/components/sections/reports/ReportsSection.tsx`, `test/meeting.test.js`, `test/meeting-report.test.js` **(new)** | The new test: `pa` may call and any other staff agent is still refused; a closed meeting with no write-up is listed as owed by `pa`; the write-up passes `bin/plain-check.mjs` and shows under Reports | S12 |
| **S16** | The manager acts on what you say: hires under an employee id, meets a head, brings back the answer, and links the records | `bin/thread-lib.mjs` (made by S8), `docs/CONVERSATION-DESK.md` (made by S11), `test/thread-actions.test.js` **(new)** | The new test: "two more under" an id leads to two agents reporting to that person, both named in the reply's `did`; a `did` naming a hire that does not exist is refused; an unknown id is answered with a question, not a guess | S5, S15 |
| **S17** | The standing orders, and the whole thing by real clicks | `docs/PROTOCOL.md`, `dashboard/test/conversation-browser.mjs` **(new)** | A headless browser on a scratch run, in full screen: open the manager's conversation, see them walk in, send a turn, see the reply, leave, see them back on the same task, and find the thread still open with both turns. Each click lands on the visible control | S13, S14, S16 |
| **S18** | **Needs your yes: it changes your Claude settings.** The after-every-step notice | `bin/call-hook.mjs` **(new)**, `test/call-hook.test.js` **(new)** | The new test: silent with no call, one line with one, never an error that stops work. In a scratch project, a called subagent hears at its next step | S0, S12 |
| **S19** | **Needs your yes.** The fingerprint check on turns, calls, approvals and autopilot | `dashboard/lib/owner.ts` **(new)**, the write routes, `dashboard/test/owner.test.ts` **(new)** | The new test: the hand-typed `Origin` request that passes today is refused. Enrolment is one press by you | S9 |
| **S20** | **Hard gate: spending.** The dashboard starts a session when none is open | `dashboard/lib/starter.ts` **(new)**, `dashboard/test/starter.test.ts` **(new)** | Not to be started without your typed approval. The new test uses a stand-in program: it refuses to run while an API key is set, without S19, or past a daily count | S17, S19 |

### What can run side by side

S1 and S5 go first and alone. They repair faults in what is already running, which the head reproduced, and are not part of the conversation Rafiul asked to hear about before it is built. They share no file, so they run side by side.

`bin/army.mjs` is touched by S5, S2, S21, S8, S11 and S12, so those run one after another in that order. `dashboard/components/agent/AgentDetail.tsx` is touched by S3, S7 and S13, in that order.

| Wave | Together |
|---|---|
| **Now** | S1, S5 |
| 1 | S0, S2, S4 |
| 2 | S3, S21 |
| 3 | S6, S8 |
| 4 | S7, S9, S11 |
| 5 | S10, S12 |
| 6 | S13, S14, S15 |
| 7 | S16 |
| 8 | S17 |
| On your yes | S18 after S12. S19 after S9, and best before S13. S20 last |

S10 and S14 both change `dashboard/lib/office/ceo.ts`, and wave order keeps them apart. S19 changes every write route, so no other route step runs beside it.

**Gates.** S0 to S17 and S21 cross no hard gate. S0 and S11 use your plan's allowance, as any session does. S18 waits for your yes on settings, S19 for your yes on the check, and S20 for typed approval under `paid-api` and `money`. Nothing here deploys, pushes or messages anyone outside. Putting the result on port 7777 means restarting your dashboard, and that waits for your word too.

## 8. Every sentence of the five orders

The number is the order, then the sentence. "Context" means the sentence explains and asks for nothing by itself.

| # | He said | Where |
|---|---|---|
| 1.1 | The thing I want most, for mgr to scope ... | This plan |
| 1.2 | Tell me honestly if it is tomorrow work. | Section 1, first answer |
| 1.3 | I WANT A REAL TWO-WAY CONVERSATION with the person ... | S8, S9, S10, S11 |
| 1.4 | Like the conversation I am having right now with ... | S11. Limits in section 3 |
| 1.5 | I say do this, do that, add two more ... | S16 acts on it; S8 keeps the many turns |
| 1.6 | Not one message with one reply. | S8 |
| 1.7 | Why it does not work today, measured: messages.json is ... | Context, confirmed in section 2 |
| 1.8 | ONE round, then the item closes. | Context, confirmed in section 2 |
| 1.9 | A meeting is worse: one about line in, one ... | S8: threads live outside runs. S15 for meetings |
| 1.10 | What I want: | Context |
| 1.11 | A thread with mgr and a thread with pa. | S9 opens both; S11 answers in both |
| 1.12 | Many turns each, every turn attributed, the thread stays ... | S8, S9. An open thread holds nobody away from work (S12, S13) |
| 1.13 | It should feel like talking to a person, not ... | S11. The head judges it by reading, no command can. Not covered: an instant reply with no window open, because nobody is there (section 3) |
| 1.14 | Everything that exists now stays exactly as it is: ... | S9: the existing tests pass unedited. Not covered to the letter: S1 adds a lock to three routes and S19 a check, because writes are lost today |
| 1.15 | This is a new channel beside them, not a ... | S8: its own folder |
| 1.16 | mgr needs real expert knowledge of all of it, ... | S11, the brief |
| 1.17 | When I say "this one says five hours, put ... | S11 gives the figures and tests the arguing. Not covered: a dollar cost where none was recorded, because the brief must say "unknown" |
| 1.18 | mgr talks to the other department heads for me. | S16 |
| 1.19 | When I want something from another department, I say ... | S16. Not covered: a head no run employs, because there is nobody to meet; the manager says so and offers to hire one |
| 1.20 | I should not have to know which head owns ... | S16 |
| 1.21 | pa arranges every meeting and writes the report. | S15 |
| 1.22 | That is its whole job. | S15: its only added right |
| 1.23 | When I say "set up a meeting about X", ... | S15 |
| 1.24 | I talk from the CEO room, and it must ... | S10, S17 |
| 1.25 | One rule that does not bend: nothing ever speaks ... | S12 keeps it, S8 extends it, section 5 |
| 1.26 | But I do get a seat: | S13, S14 |
| 1.27 | I am in the conversation and at the meeting ... | S9 for the turns, S14 for the seat |
| 1.28 | mgr: come back with what this takes, what lands ... | Section 1 and section 7. Not covered: "today" and "tomorrow", because nothing has been timed; sizes are given instead |
| 1.29 | Do not start building it before you have told ... | Kept: nothing was built |
| 2.1 | Two more things on the conversation, both answers to ... | Context |
| 2.2 | WHERE IT HAPPENS. | Context |
| 2.3 | I sit in the meeting room, or I call ... | S10 |
| 2.4 | Conversation is the fourth tab. | S10 |
| 2.5 | Do not build a new panel somewhere else. | S10 |
| 2.6 | And the 3D must agree with it. | S14 |
| 2.7 | If I open a conversation with mgr, mgr WALKS ... | S13: opening it is the call. S14: the walk. S10: the thread beside it. They set off when they have stopped their step, not when you click. Not covered: a walk in a conversation tied to no run, because the office draws the people of a run |
| 2.8 | If it is a meeting, the people I called ... | S13, S14 |
| 2.9 | When I close it, they walk back to their ... | S13: leaving ends the call. S12, S14: they walk back. The thread stays open |
| 2.10 | Every one of those walks is caused by the ... | S14 |
| 2.11 | Do not add a timer. | S14: no walk without an event |
| 2.12 | HOW I CALL SOMEONE. | Context |
| 2.13 | Right now I cannot, and there is no call ... | Context, confirmed in section 2 |
| 2.14 | I want two, on the person panel and from ... | S13 |
| 2.15 | call to my room | S13 |
| 2.16 | call to the meeting room, with more than one ... | S13, up to 5 people |
| 2.17 | On the rule: meeting-lib.mjs line 60 refuses --called-by rafiul ... | S12 |
| 2.18 | That refusal stays exactly as it is. | S12: a test holds it |
| 2.19 | Me calling a meeting from the dashboard is not ... | S13 |
| 2.20 | So it gets its own path, dashboard only, mirroring ... | S12, S13 |
| 2.21 | Same asymmetry, same reason. | Section 5 |
| 2.22 | Write that down next to the refusal so nobody ... | S12: the text is in section 5 |
| 2.23 | So when I call someone, the meeting record is ... | S13, S14, S15 |
| 2.24 | mgr: fold this into the answer I already asked ... | This plan |
| 2.25 | What it takes, what lands today, what is tomorrow. | Section 1 and section 7, sized and not timed |
| 2.26 | Tell me before building. | Kept: nothing was built |
| 3.1 | One rule on top of the call, and it ... | Section 6 |
| 3.2 | WHEN I CALL, THEY LEAVE THEIR WORK AND COME. | S12, S18 |
| 3.3 | When I have finished talking, they go back and ... | S12, S13: leaving the conversation ends the call |
| 3.4 | But "leave their work" must mean PAUSE, never LOSE. | S12: a call never changes their work |
| 3.5 | An agent killed in the middle of writing a ... | S12: nothing is ever killed |
| 3.6 | So: | Context |
| 3.7 | The agent finishes the step it is inside, not ... | S12: a checkpoint is required before arriving |
| 3.8 | Seconds, not minutes. checkpoint already exists for exactly this ... | S18 for the speed; S12 reuses the checkpoint. Not covered yet: a promise of seconds, because S0 has to measure it, and without S18 it can be a whole task |
| 3.9 | Its task keeps its state and its place. | S12 |
| 3.10 | When I am done, it resumes from the checkpoint, ... | S12, S17 |
| 3.11 | Nothing half written is ever left behind. | S12, section 6. Not covered: a laptop crash or a closed window mid-step, because no call rule can stop that |
| 3.12 | If a step cannot be stopped cleanly in seconds, ... | S12 |
| 3.13 | Being called never satisfies a gate. | S12: the four gate checks |
| 3.14 | If someone is waiting on an approval, they are ... | S12: the four gate checks |
| 3.15 | In the office I should see it: they stand ... | S13, S14: leaving or closing sends them back |
| 3.16 | The walk back is the proof that nothing was ... | S12, S14: they walk back only when the agent signs in |
| 3.17 | mgr: this goes in the same answer. | This plan |
| 3.18 | It is the part most likely to be built ... | Section 6 |
| 4.1 | Two things, and they go together. | Context |
| 4.2 | This is how I actually want to run the ... | Context |
| 4.3 | What I do: | Context |
| 4.4 | I read a person panel, it tells me the ... | S16 |
| 4.5 | For that I have to be able to NAME ... | S2, S3 |
| 4.6 | Today I cannot. | Context, confirmed in section 2 |
| 4.7 | EVERY EMPLOYEE NEEDS A UNIQUE ID, AND I WANT ... | S2, S3 |
| 4.8 | Measured right now: employeeId is None on all seven ... | Context, confirmed again today |
| 4.9 | The machinery is all there and has never been ... | S2 puts it to use |
| 4.10 | Get the distinction right, because it is the whole ... | Context |
| 4.11 | The run agent id, like staff-ceo, belongs to this ... | Context |
| 4.12 | The EMPLOYEE ID is the person, and it is ... | S2 |
| 4.13 | One person on three projects is one id. | S2: the test uses two runs |
| 4.14 | So: give the people on this run real employee ... | S2, S3. "This run" was closed on 29 December, so ids go to the run in hand; old runs are decision 5 |
| 4.15 | When I say "two more under <id>", that must ... | S2 for the lookup, S16 for the phrase |
| 4.16 | I GIVE THAT INSTRUCTION FROM THE CEO ROOM. | S10, S16 |
| 4.17 | I do not want to fill in a hire ... | S16 |
| 4.18 | I want to say it: | S16 |
| 4.19 | "this one says five hours, put two more under ... | S16 |
| 4.20 | The manager takes it from there and does the ... | S16 |
| 4.21 | The order I sent before (msg-my8hc7ks-c22n) still stands, because ... | S7 and S16, both ways in |
| 4.22 | Note for you: this run has no manager, I ... | Context for that run |
| 4.23 | Say so plainly rather than pretending a manager exists. | S11: a turn says who played the part |
| 4.24 | Done when, each able to fail: every agent on ... | S2 (every agent, no two the same, the list, the lookup, the next run), S3 (visible and selectable), S16 ("two more under" an id) |
| 5.1 | I need a way to put more people under ... | S7 |
| 5.2 | Build it now. hire already does this in the ... | S7. Not covered: building it now, because this task is the plan only |
| 5.3 | Where it goes: in the person panel, where I ... | S7 |
| 5.4 | An action on that person, something like "Add someone ... | S7 |
| 5.5 | What it does: it proposes a sensible new hire ... | S7 |
| 5.6 | The role, a designation from that person department, a ... | S7 |
| 5.7 | The verifier rule still holds: nobody who checks another ... | S7 |
| 5.8 | How it writes: exactly like /staffing. | S7 |
| 5.9 | Run the real CLI on a throwaway copy first ... | S7 |
| 5.10 | One set of guards, not two. | S5, S7: the CLI refuses too |
| 5.11 | Two refusals the route itself must enforce, not just ... | S7 |
| 5.12 | hire on an id that already exists is REFUSED. | S5, S7 |
| 5.13 | It resets that agent state and wipes its task, ... | S5. It also erases their reports (section 2) |
| 5.14 | Today nothing stops it. | Context, confirmed in section 2 |
| 5.15 | hire on a run whose phase is done or ... | S5, S7 |
| 5.16 | And the part that matters most, because it just ... | Context |
| 5.17 | A hired agent arrives as idle, and an idle ... | Context |
| 5.18 | So: | Context |
| 5.19 | a new hire shows as "hired, not started yet", ... | S6 |
| 5.20 | the dashboard shows how many are in that state, ... | S6 |
| 5.21 | and the commander must either spawn them on its ... | S21 |
| 5.22 | A button that quietly makes idle rows is worse ... | S6, S21 land before S7 |
| 5.23 | Done when, each able to fail: | Context |
| 5.24 | I add someone under a working agent from the ... | S7 (appears, refusals, trial, others untouched), S5 (refusals), S6 (state and count) |
| 5.25 | Nobody free owns the agent panel: staff-person has not ... | Context for that run |
| 5.26 | So hire a new staff agent under th-ux for ... | Not covered, because that run is closed and its head with it. The commander assigns S7 on the new run and gives you the id |
| 5.27 | Use hire to do it, which is the same ... | S7 is assigned with `army hire` |
