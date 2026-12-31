# Army — where it stands, what Rafiul wants, what is left

Written 29 Dec 2026, measured against the tree on disk and run
`2026-12-29-army-one-board-one-office-you-can-walk` while it was still running.
Every figure here was read off the files or the CLI, not remembered.

---

## 1. Where it stands, measured

| | Measured | How |
|---|---|---|
| Dashboard sections | **13**, in four groups (COMMAND, CONTROL, OBSERVE, COMPANY) | `components/shell/sections.ts` |
| Routes answering 200 | **14 of 14** (`/` is a 307 redirect) | `curl` each, 29 Dec |
| API routes | **15** | `find app/api -name route.ts` |
| API routes that can **write** | **4**: `answer`, `control`, `msg`, `staffing` | `grep -c "export async function POST"` |
| CLI verbs | **24** | `army help` |
| MCP tools | **16**, all for a run that already exists | `mcp/server.mjs` |
| Role files | **42** | `ls roles/` |
| Departments | **14**, each with designations (slug, name, scale LB/Lux, role flag) | `company.json` |
| Persistent employees | **0** | `company.json` `employees` |
| Projects | **the key does not exist** | `company.json` has `about`, `departments`, `employees` |
| Root test suite | 487/487 at run 2's close, 28 Dec | run 2 `CLOSING.md` |
| Mistakes logged | **36**, with 7 shapes | `docs/MISTAKES.md` |

**The one-line verdict.** This is a strong *run* engine with a *read-only* company. Everything
that executes a piece of work — spawn, report, verify, gate, approve, cost, walk, meet — is built
and tested. Everything that *runs a company* — employees, designations, skills, reporting lines,
projects — exists as files and CLI verbs that have never been populated and have no write screen.

```
company   employees, designations, skills, reporting lines   files + CLI exist, 0 rows, no write UI
project   which work, which folder, which department          DOES NOT EXIST
run       one execution                                       built, verified, in daily use
```

In a proper system the company is the source, a project draws people from it, and a run is one
execution of a project. Today the run is everything and the company is decoration.

---

## 1b. 29 December, what actually happened

**Was everything agreed for today finished? Yes — and then a second, larger list arrived that was
not.** Both halves are true and neither cancels the other.

**Shipped, run 4, closed 09:17Z, 6 of 6 tasks, each accepted on `th-ux`'s own rerun:** the CEO room
as a real office (25.65 m², bigger than the meeting room, badge count unchanged); the Org chart
fitting the screen at 13 and at 40 people; the person panel opening with the person instead of a
field table; every skill carrying its own plain description; office hours, so the floor empties once
at close with an announcement the CLI now refuses to omit. Run 3 closed before it with 9 of 9.

**Fixed by hand, outside any run:**

- **His dashboard was dead and he could not send an order at all.** `qa-r4` had started its fixture
  server from the live `dashboard/` directory, so two Next dev servers shared one `.next/`:
  `POST /api/msg` returned 404 although the route file is on disk, `/orders` returned 500, then every
  page returned 000. Killing the second server took `/api/msg` from 404 to a correct 400 — that is
  the proof — and after clearing `.next/` and restarting, 14 of 14 routes returned 200. Mistake 37.
- **Two abandoned runs were holding 16 agent slots.** `2026-12-28-smoke-test` and
  `2026-12-28-seo-dashboard-057-fixes` were still `running` with 8 "active" agents each whose last
  heartbeat was 18 and 19 hours old. The ceiling counted 19 of 8 and refused every `hire`. Both
  stopped, with his approval.
- **A manager and an assistant were hired** (`mgr`, `delivery-manager`; `pa`, `executive-secretary`)
  because seven of his orders had piled up with no owner. **Neither was ever spawned** — the run
  closed first.

**Not done, and why.** The seven items in Wave A2. Every one was filed as an order while run 4 was
still going, and the run closed with **eleven of his orders open, the oldest 65 minutes**. That is
not a scheduling accident, it is a missing refusal: `done` should not close a run while anything
from Rafiul is unanswered. Mistake 39.

**What today proved about the shape, not the features.** Rafiul does not work in run-sized batches.
He watches, he reacts, and he sends orders continuously — eleven in ninety minutes. A roster with no
manager cannot absorb that, and a commander working serially will log orders rather than route them.
The manager tier is not organisational decoration; it is the thing that makes a continuous stream of
instructions survivable. This brief's author dropped it from run 4 and was wrong.

---

## 2. What Rafiul asked for, and where each piece stands

Grouped by what it is, not by when he said it. **Done** means measured, not claimed.

### The board and the chart

| Ask | State |
|---|---|
| Card-based org chart with avatars, to the four references | **Done** run 3 (`r3-chart`): Cards and Chain merged into one, ACME-style card, status pill incl. Escalate, columns capped at 256px |
| **The chart must fit the screen, not scroll** | **Not done** — `OrgTree.tsx:30` zooms to fit only while the tree is up to 8% too wide (`MIN_ZOOM` 0.92, floored by MASTER.md's 11px text), then scrolls. Thirteen full cards are wider than that |
| **Click a person: what their job actually is, what they work on, what they are expert in, then order them** | **Half.** The panel exists with five tabs and an order box inside it (`AgentDetail.tsx:65`). But `Designation` reads `NOT_SET` on every agent — `hire --designation` exists and the plan never passes it; `Skills` lists a name and a disk path, not what the person is good at; and `Overview` is a field table (`Project / Tier / Model / State`), not an overview |
| The radial wall was bad — delete it | **Done** run 3 (`r3-wall`): `/wall` removed, redirects to `/chart` |
| Avatar: not photoreal, 3D like our own office people, at a desk with a laptop | **Done** run 3 (`r3-avatar`): built from the procedural figure, 9 poses, CC0 fallback never needed |
| Nexxorex light outside the 3D canvas, the office keeps its own colours | **Done**, `docs/NEXXOREX-TOKENS.md` read off the live site |
| Plain language everywhere a person reads | **Done** run 3 (`r3-plain`): rule in `PROTOCOL.md`, CLI refuses, dashboard copy rewritten |

### The 3D office

| Ask | State |
|---|---|
| Full screen, run from there, side drawer for approvals and orders | **Done** run 2 |
| CEO room where approvals and reports arrive | **Done** run 2 (`lib/office/ceo.ts`) |
| Move around with the cursor, room to room | **Done** run 3 (`r3-camera`): bounded drag, zoom, click-a-room, labels follow the camera |
| Room labels were too big | **Done** run 3: one line at rest, detail on hover |
| Clicking a person opens the panel, in full screen too | **Fixed 29 Dec** (`OfficeSlot.tsx`), proof pending |
| Real office life: report walks, order carried, meeting room fills | **In review** run 3 (`r3-life`, `r3-meeting`) |
| **Finished people must stay seated, not vanish** | **Ordered 29 Dec 07:29**, in flight — 9 of 13 desks are empty right now |
| **The CEO needs a proper room** | **Not done** — it exists but is 2.2 units wide against the meeting room's 5.2 |
| **Outside the office there is nothing** | **Not done** — windows are a flat `#bcd8ec` panel, no ground, street, grass or sky |
| Multi-floor, one department per floor | One floor now, by his decision; floors later |

### The company

| Ask | State |
|---|---|
| Every role a big company runs, with designations | **Done**: 97 designations, 14 departments, counted 30 December (`node bin/catalogue-check.mjs`) |
| Department-wise sections | **Done**: `/departments`, `/roles`, `/capabilities` — all read-only |
| Per-project recommended roster he can change himself | **Done** run 3 (`r3-staffing`): `/staffing`, with model figures and two carried rules |
| **Projects inside sections, employees assigned to them** | **Not done** — no project object anywhere |
| **Assign skill, designation, department, who reports to whom, from the dashboard** | **Not done** — CLI only (`company --add`, `hire --skills --reports-to`) |
| **`train <employee> <instruction>`, saved into that role's skill** | **Not built** — not one of the 24 verbs |
| Session continuity when tokens run high | **Done** run 2 (checkpoints, handoff) |

### Control and watching

| Ask | State |
|---|---|
| Approve and give orders from the dashboard | **Done** |
| Ask any employee a question, take a report | **Done** |
| Autopilot toggle, only Rafiul may turn it on | **Done** — the CLI refuses to raise it |
| Monitor everything continuously | **Done**, with a caveat: see `docs/ARCHITECTURE-GAPS.md` |
| An agent that watches everyone and catches wrongdoing | **Built** (`supervisor`), **but it only writes notes** |
| The system fixes its own mistakes daily, with his approval, verified | **Half**: it proposes; the third repeat does not become a guard |
| **Open a new project from the dashboard without Claude Code** | **Not done** — no route creates a run, and no web route can spawn an agent |
| **Decide a new project or a change by meeting the commander and manager** | **Not possible yet** — four reasons, section 4 |
| Deploy the whole system + custom MCP, manageable both ways | **Half**: MCP reads and drives an existing run; it cannot create one. Deploy not done |
| Voice | **Deferred by him**; paid STT/TTS when it returns, each live call a hard gate |

---

## 3. What is left, in the order it has to happen

Each wave needs the one before it. That ordering is not a preference; item 7 has nothing to point
at until item 4 exists.

### Wave A — finish the office — **DONE, run 4, closed 29 Dec 09:17Z**

All six tasks landed and were accepted on `th-ux`'s own reruns. Evidence is the run's stored closing
announcement (`army.json` `closing.msg`), which is itself the proof that item 1b works — that field
did not exist this morning.

| | Landed | Measured |
|---|---|---|
| 1 | Finished people stay seated | run 3, `r3-life` |
| 1b | Office hours; the floor empties once, at close, announced | a close with no announcement is now refused by the CLI; `closing.msg` is stored |
| 2 | The CEO room is a real office | **25.65 m²** against the meeting room's 22.36; Rafiul behind a walnut desk with a visitor chair; **the door badge count is identical**, so the arrivals logic was not touched |
| 4 | The chart fits the screen | fits at 13 **and at 40**; the full card stays the default and the compact card takes over only when the full card would scroll; text never below 12px |
| 5 | The person panel tells him about the person | opens with three or four plain sentences; every skill carries its own one-line description from its own frontmatter; the field table moved below |
| 3 | The world outside | **removed by Rafiul**, stays below |

### Wave A, as it was planned (kept for the record)

1. **Finished people stay seated.** `rooms.ts:107` `done: 'away'` deletes the figure
   (`People.tsx:193`). A new seated pose, and `away` keeps meaning genuinely away.
   *Ordered 29 Dec, in flight on run 3.*
1b. **Office hours.** His words, 29 Dec: *"jotokkon offic hour ses nh hobe sobai bose thakbe,
   office ses hole comander sobaik k janiye dibe cole jabe."* The floor empties **once, at the end,
   announced** — never quietly as each person finishes. `army done --msg` becomes that
   announcement: required, non-empty, stored with its time, and the thing the office reads before
   the lights go down. Today there is no field for it at all, which is why mistake 24 ("`doneMsg`
   is empty") keeps returning. Not a timer: "office hours" means the run is open.
2. **The CEO room becomes a room.** 2.2 → a proper office, with his desk, the arrivals he already
   gets, and a seat at it.
3. **The world outside.** Ground, a street with a footpath in front, grass and trees, two or three
   building silhouettes behind, a sky dome. Visible through the glass. One block, not a city:
   his choice, 29 Dec, for frame rate.
4. **The chart fits the screen.** He should never scroll to see his own org. Thirteen cards are
   wider than `MIN_ZOOM` 0.92 allows, and 11px text is the floor, so the answer is a compact card
   for a large roster — name, state, avatar — with the full card on click. Not smaller text.
5. **The person panel tells him about the person.** His words, 29 Dec: *"overview te details
   passi nh oi employ somporke."* Three things: set `designation` for real (the verb takes it, the
   plan never passes it); give each skill its own plain one-line description, read from the skill's
   own frontmatter, instead of a disk path; and open the Overview with a few plain sentences about
   what this person does and is good at, with the field table below it. The order box is already
   in that panel, so once he knows who he is reading, he can order them from the same place.

### Wave A1.5 — the guards, and the roles behind them (runs 5 and 6, planned 29 Dec)

Wave A2 was going to be next. It is not, because Rafiul read the day's mistake log and said
*aii gap gola aj k fix korbo* — fix today's gaps today. Features built on a system that closes
runs over open orders and miscounts who is alive just inherit both.

**Run 5 — `2026-12-29-army-the-guards-close-what-is-open-count`, 7 agents, all opus, ~150 min.**
Loaded and waiting at `awaiting-go`. Eight jobs, each one tied to a row in MISTAKES.md or to
something he can see:

| | What | From |
|---|---|---|
| 1 | The CEO room is drawn as a room. `buildInterior` only walls `kind: 'glass-room'`, and the CEO room is `kind: 'ceo'`, so it has furniture and no enclosure | *ceo room to dekteci nh offic a* |
| 2 | `done` refused while any item from Rafiul is open | row 39 |
| 3 | An answer closes the question it answers | row 32 |
| 4 | The machine ceiling counts only agents that are alive | row 40 |
| 5 | A hold carries an owner and a condition | row 38 |
| 6 | A verdict waits for instructions still in flight | row 35 |
| 7 | A scratch dashboard cannot share the live `.next/` | row 37 |
| 8 | The standard a researched role doc is built to, and somewhere for `train` to write | measured below |

**Run 6 — every role gets real expertise.** Its own research team, its own run. The measurement
that forced it, taken 29 Dec: **42 role folders, 42 of 42 machine-generated, 42 of 42 saying
"the catalogue names none" where the skills belong, 0 with a named skill list, 0 ever
hand-edited, 0 `TRAINING.md` files in the whole repository, and 50 designations with no folder
at all.** Every role in this company is a job title with no trade behind it.

Rafiul set the bar: *research kore best advance skill experties dibo amra potita role k ... also
research capability verify rule kono kico guess korbe nh*, and then the half that decides the
shape: *jara topr role like manager researcher department head top role golar kinto sob kico
somporke jante hbe tader onek dik theke expert hoite hbe.*

So the standard has two tiers. A specialist is deep in one trade. A top role — commander,
manager, department head, technical head, researcher — is broad across everything beneath it
and deep enough in each direction to judge work it did not do. That is not decoration: the rule
that a verifier is never weaker than the builder cannot be enforced if the verifier's own role
doc describes one narrow trade, and the manager he described meets other department heads for
him and relays between them, which is breadth or it is nothing.

Run 5 writes that standard and proves it on three roles done in full. Run 6 does the other 90.
Nothing generated is ever described as researched; the 50 new folders carry a greppable mark
saying their expertise is not yet researched, which is also run 6's worklist.

### Wave A2 — the office you can talk to (asked for on 29 Dec, none of it started)

Seven things Rafiul asked for after run 4 had already started. Every one was filed as an order; the
run closed on top of all of them. They are the next run's scope, and they are in the order he asked.

12. **The chart, three more things** (`msg-my8gu2sm-c21k`). It must never scroll at any headcount —
    fit-to-screen on load is the real answer, not a fallback. **He zooms in and out himself**:
    buttons, modifier plus wheel, and `+` `-` `0`. And the **navbar hides and shows**, remembered,
    keyboard reachable, with the chart reflowing into the freed width. The 11px floor applies to what
    the system ships, so zooming in may never go below it; zooming out is his choice at that moment
    and may go smaller.
13. **The label button on the right of the office** (`msg-my8h8s7h-qr2f`). Three settings for what
    sits above people's heads: everyone (today's behaviour, the default), only the people working,
    or nobody — just the figures, which is the one he wants for looking at the office. Not the
    existing `LabelMode`, which is *where* a label sits, not *which* labels show. Room plates, the
    clock and the door lamp never change. Must work in full screen, proven by a real click.
14. **A way to put more people under someone who is working** (`msg-my8hc7ks-c22n`). `hire` already
    does it in the CLI; what is missing is his way in. Written through the CLI on a throwaway copy
    first, like `/staffing`. Two refusals in the route itself: `hire` on an existing id (it resets
    that agent and wipes its task, note and eta) and `hire` on a finished run. And a new hire must
    read as **"hired, not started yet"**, never as plain `idle` — an idle row is indistinguishable
    from a dead one, which is how `staff-ceo` sat unspawned for half an hour today.
15. **A unique employee id, shown in the panel** (`msg-my8hgbzq-h024`). Measured: `employeeId` is
    null on all seven agents, `company.json` has **0** employees, all 14 departments read 0. The
    machinery exists and has never been used. **The run agent id (`staff-ceo`) belongs to one run and
    is thrown away with it; the employee id is the person, across every run and project.** One person
    on three projects is one id. It is also the handle he gives orders with: *"two more under
    &lt;id&gt;"*.
16. **A real two-way conversation** with the manager and with the office assistant
    (`msg-my8hpu1r-cpz5`). Many turns, every turn attributed, the thread stays open until he closes
    it and he can come back to it later. His own words: like the conversation he is having with
    Claude. Blocked today by the data shape — `messages.json` is `question → answer → state`, one
    round then closed, and a meeting is one `about` line in and one `outcome` line out with nothing
    between. Everything that exists stays; this is a channel beside it.
    - `mgr` carries real expertise from `roles/delivery-manager/ROLE.md` and its skills, and argues
      back when he is wrong.
    - `mgr` meets the other department heads for him, so he never has to know which head owns what.
    - `pa` does one thing: arranges every meeting and writes the report, in plain words.
17. **Where it happens, and how he calls someone** (`msg-my8hscl6-asuu`). He sits in the meeting room
    or calls someone into his room, and the conversation is a **fourth tab in the office drawer**
    beside approvals, orders and reports — not a new panel. The 3D agrees with it: open a
    conversation and that person walks to his room and sits; call a meeting and they walk to the
    table; close it and they walk back. Every walk caused by the real event, no timer.
    - **Two call actions**: *call to my room*, and *call to the meeting room* with more than one
      person.
    - The rule, written next to the refusal so nobody later reads the two as a contradiction:
      `meeting-lib.mjs:60` refuses `--called-by rafiul` because **an agent** must never act as him,
      and that stays; **he** calling a meeting from the dashboard is not impersonation, so it gets its
      own dashboard-only path — the same asymmetry `control --autopilot` already has.
18. **Called means pause, never lose** (`msg-my8hsseo-mmkt`). When he calls, they leave their work
    and come; when he is done, they go back and carry on from where they were. So: finish the step
    you are inside, write a `checkpoint`, then come — seconds, not minutes, and `checkpoint` already
    exists for this. The task keeps its state and its place, and the dashboard shows it back on the
    same task, not restarted. Nothing half written is ever left behind. **Being called never
    satisfies a gate**: someone waiting on an approval is still waiting when they return. The walk
    back to the desk is the proof nothing was thrown away.

**The thing that protects all of it.** Every walk in this office is caused by a real event and
nothing keeps a timer. That is what makes it a view of the state rather than a cartoon of it. The
first decorative animation added "because it looks better" is the moment the picture and the state
part company, and from then on nothing he sees is worth believing.

### Wave B — the company becomes real

4. **The project object.** `projects[]` in `company.json`: name, root folder, department, status.
   Project → runs → agents. A `/projects` screen. His choice, 29 Dec.
5. **Company write screens.** Employee, designation, skill, department, reports-to — the system
   recommends, he overrides. Built on `/staffing`'s proven pattern: **every write goes through the
   CLI on a throwaway copy first**, so a screen can never save what the CLI would refuse
   (`app/api/staffing/route.ts:78`). One set of guards, not two.
6. **`train` as a CLI verb, then a screen.** Name an employee, type the instruction, it lands in
   that role's skill and binds from then on.

### Wave C — he starts work without opening Claude Code

7. **The meeting that decides a project.** Not a form. He calls the commander and the manager,
   they discuss in a thread, he closes it with an outcome, and the outcome *is* the new project or
   the change. See section 4 for the four things that block it today.
8. **The queue and the resident worker.** The dashboard writes `queue/<id>.json`; a Claude Code
   session left open with `/loop` picks it up, plans it, writes `BRIEF.md`, and runs it — the same
   shape as `seo-worker`, which already works. His choice, 29 Dec: laptop-resident now, cloud later,
   with the worker kept swappable so neither road closes.
9. **The plan page.** The roster, headcount with its time trade, each model with one clause of
   reasoning, the cost, the gates named in advance, the task table. He edits, then one Start button.
   This is `/staffing` grown up, not a new screen.

### Wave D — the gaps that are nobody's feature

10. The six in `docs/ARCHITECTURE-GAPS.md`: phase-guarded verbs as one table; correlation ids so an
    answer closes its question; ownership that covers `node_modules`, ports and the machine;
    admission control instead of asking agents to be considerate; verdict preconditions; and the
    supervisor's third repeat becoming a refusal rather than a digest line.
11. Run 2's leftovers he must still decide: who-is-calling auth (QA's one Critical), the deploy,
    the five throwaway runs, the noise ask, the empty `doneMsg`.

---

## 4. Why the meeting cannot happen yet

He said on 29 Dec that a new project, or a change to one, is settled by meeting the commander and
the manager. Four things are in the way, and the first of them should **not** be removed.

1. **`--called-by rafiul` is refused on purpose** (`bin/meeting-lib.mjs:60`): *"rafiul is a person,
   not an agent."* That rule is right and stays — nothing ever acts as him. But as written it also
   means he has no seat: `--with` takes only agents on the run.
2. **A meeting is not a conversation.** One `about` line in, one `outcome` line out, nothing
   between.
3. **A message is not a thread.** `messages.json` is `question → answer → state`: one round, then
   closed.
4. **A meeting lives inside a run** (`army.json` `meetings[]`). When he is deciding whether to
   start a project, **there is no run yet.** The decision happens before the thing that would hold
   it exists.

So what Wave C needs is a **company-level meeting**: outside any run, with him as a real attendee,
a thread of many turns, and an outcome structured enough to become a project (name, folder,
department, what changes, why). In the office he then sits at the meeting-room table, and he
watches the discussion happen rather than reading it afterwards.

---

## 5. Rules that bind every wave

Carried from `PROTOCOL.md`, `MISTAKES.md` and his own decisions. None of these is reopened by a
later wave.

- **Hard gates never run on autopilot**: deploy, push or PR, any paid API, any message to a client
  or third party, anything destructive, anything that spends money.
- **Nothing acts as Rafiul.** `msg --to commander` is refused without `--from <agentId>`;
  `control --autopilot true` is refused for every agent including the commander. Only he raises it,
  on the dashboard.
- **Never route around a gate.** A blocked approval stays blocked.
- **Evidence or it did not happen.** No past-tense sentence about work not yet executed.
- **A verifier never verifies its own work**, and never reads a claim instead of running the command.
- **Legacy Network client work is out of scope** — it routes to `legacy-client-reply`.
- **No browser ever appears on his screen**: headless, or headful off-screen with its own
  `--user-data-dir` in scratch, closed in a `finally`. Never his own Chrome profile.
- **Commits at close only, never pushed.** Git author read from config as Rafiul Islam, never
  overridden with `-c author`.
- The 3D canvas keeps its own palette; Nexxorex light applies everywhere outside it.
- Plain language in everything a person reads; `--evidence` stays technical.
