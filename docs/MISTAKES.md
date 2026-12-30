# Mistakes log

Every mistake this system has actually made, with how it was caught. Started
28 Dec 2026 at Rafiul's instruction. One row per mistake, newest last.

**The rule for this file:** a mistake goes in only when it was observed, with the
command or the screenshot that showed it. Not a worry, not a risk, not something
that might happen. Risks live in `architecture.md`. This file is a record of things
that went wrong.

**Why it exists:** the same shapes keep coming back. A claim that was never
re-run. A test that passes on broken code. A counter that cannot see the thing it
counts. Writing them down is how the supervisor (M15) learns what to look for.

---

## The shapes, so far

Every row below is one of these five. If a new mistake does not fit, add a shape.

| Shape | What it looks like |
|---|---|
| **A. Claimed, not re-run** | someone says it works; nobody ran the command again |
| **B. Proof that cannot fail** | a test, counter or check that stays green when the thing is broken |
| **C. Right answer, wrong place** | the work is correct but lands where nothing reads it |
| **D. Incomplete list** | a denylist of bad things, which can never be complete |
| **E. Silent death** | something stops and nothing says so |
| **F. The record disagrees with the world** | the state file says one thing and the machine another, and whoever reads the record acts on the wrong one |
| **G. Shared ground, no owner** | two agents write the same place, and that place is in nobody's file list |

---

## The log

| # | Date | Shape | What happened | Caught by | Fixed |
|---|---|---|---|---|---|
| 1 | 28 Dec | A | The radial command wall was reported as having **zero overlap twice**, by the same fork, and was overlapping both times. "Audit head" sat on the Frontend unit. | Claude screenshotted `/wall` at 1920x1080 and read it | Layout replaced; the shape was the defect |
| 2 | 28 Dec | D | `isRisky` read only `--tags`. With autopilot on, `ask --question "Deploy the build to production?"` with no tags returned `risky:false, answer:"Approve", answeredBy:"autopilot"`. A hard gate was skippable by forgetting a flag. | Permissions researcher read the source; Claude proved it by running the CLI | M0, fixed and verified |
| 3 | 28 Dec | D | Default ask options were `Approve \| Reject`. Autopilot answers with option `[0]`, so the default answer to anything was Approve. | Same | M0, now `Hold for Rafiul \| Approve` |
| 4 | 28 Dec | A | `answer --by rafiul` wrote `answeredBy: "rafiul"` from any process. A forged human approval. | Same | M0, refused from the CLI |
| 5 | 28 Dec | B | Ads audit: `th-audit` ruled 38 findings, 7 downgraded and 1 rejected; `qa-break` knocked down 5 more. **Every counter read `accepted`, rejected 0.** The rejections lived inside report bodies where no counter could see them. | Claude read the reports after the supervisor said "nothing has been rejected yet" | M5 |
| 6 | 28 Dec | C | Ads audit: task `t-integrations` stayed `todo` while its agent `s-integrations` was `done`. The work existed; the task row never moved. | Counting tasks against agent states | Open, same shape as #14 |
| 7 | 28 Dec | A | Skills were assigned to the audit roster from the installed list only. The 131-skill library was never read, and the commander carried no skills at all. | Rafiul | CLI skill gate added: an unknown skill refuses the plan; a `tech-head` or `qa` with no skills is refused |
| 8 | 28 Dec | C | Forge's project root is `$HOME`, not the repo, because `~/.forge` exists. Four workstream docs were written to the wrong `docs/engineering/` and forge reported **0 real tasks**. | `forge status` disagreeing with the files on disk | Files moved; now 83 tasks |
| 9 | 28 Dec | — | zsh does not word-split an unquoted expansion, so `CLI="node bin/army.mjs"; $CLI x` tries to exec one file. Already documented in SKILL.md, and **it still happened again mid-session**. | The command failing | Documented twice. A note is not a fix. |
| 10 | 29 Dec | B | `node --test test/` was written into BRIEF.md as the proof command. On Node 25 it reads the directory as a module and dies with `MODULE_NOT_FOUND`, which looks exactly like a failing test. Bare `node --test` picks up the ads-audit `.ts` repro files under `runs/` and reports 16 false failures. | `mgr` found it first and wrote the note in plan.md; Claude hit it independently later | Brief fixed: `node --test test/*.test.js`, 110 pass |
| 11 | 29 Dec | D | `staff-matrix` reported M2 closed the gate. `th-core` re-ran it on a scratch copy with autopilot on and probed 62 new wordings: **24 were auto-approved**, including `"Tell Avery it is done?"`, `"Tell Blake the numbers are final?"`, `"Text Casey the link?"`. | th-core, by re-running rather than reading | Round 1 sent back |
| 12 | 29 Dec | D | Round 2 held every round-1 wording, and a subtler class leaked: the **question is safe and the option is destructive**. `"Which option for the old table?"` with `drop\|keep` auto-answers `drop`. The matrix read the question, not the options. | th-core round 2 | Sent back; Rafiul moved autopilot to an allowlist |
| 13 | 29 Dec | B | `staff-continuity`'s handoff tests passed on deliberately broken code. `th-proto` ran mutation testing: a mutant that set `claimEvidence = evidence` **survived**, so the test guarding the staff claim was guarding nothing. | th-proto, unprompted | Sent back |
| 14 | 29 Dec | A | `staff-continuity`'s round-1 resubmit did not carry the round-1 fixes. The two new tests existed only in the uncommitted working tree. `git archive 89699e1` showed zero. | th-proto, by checking out the commit instead of reading the tree | Sent back |
| 15 | 29 Dec | B | Round counter: filing a second report before the head rules resets `round` to 0, so **round-3 escalation never fires**. Proved by looping 5 times: rejected 5, escalated 0. | th-proto | Open |
| 16 | 29 Dec | B | `dashboard/lib/permissions.ts` "widest capability held" keeps the first row allowed at the broadest scope. Row 1 is `decision`, allowed everywhere, so **every agent showed the same line** while the same table showed Core head could edit and test. | th-ui, by opening the page and reading it | Sent back |
| 17 | 29 Dec | E | The dashboard dev server exited. Nothing said so. For an unknown period `localhost:7777` was down, so any approval an agent filed had nowhere to be answered. | Claude, by curling it during a monitoring pass | Restarted. Nothing watches it yet |
| 18 | 29 Dec | E | `bin/supervise.mjs` already checks for unverified claims, self-signed reports, stale agents and unanswered approvals. **Nothing runs it.** It is wired into no command, no hook and no prompt. | Claude, grepping for who calls it | Open, and the reason M15 exists |
| 19 | 29 Dec | E | Two of Rafiul's own orders to `th-core` sat unanswered for 19 and 16 minutes. Nothing surfaced it until `supervise.mjs` was run by hand. | supervise.mjs, run by hand | Open |
| 20 | 29 Dec | B | A safety rule blocked a safety escalation: the CLI refuses any `ask` that names the autopilot switch by its real name, so an agent **cannot escalate a question about autopilot to Rafiul**. The commander had to word around its own gate to ask. | commander, when it tried and was refused | Open |
| 21 | 29 Dec | C | Nine tasks sat at state `review` while 10 reports were accepted. The dashboard read `0/9 done` for over an hour of real progress. | Claude, comparing task rows to reports | Open |
| 22 | 29 Dec | B | Claude's own monitor counted a report with no verdict yet (`submitted`) as a send-back, so it reported rejections that had not happened, repeatedly. | Claude, reading its own output | Fixed: monitor re-armed, `submitted` excluded, and it now runs `supervise.mjs` every 45s and surfaces its `[high]` flags |

| 23 | 29 Dec | E | The run moved itself to `phase done` with **four of Rafiul's direct orders unanswered** — three to `th-core` at 41, 38 and 22 minutes, one to `commander` at 5. Nothing blocked the close, and nothing told him. | `supervise.mjs`, run by hand after the close | Open. Closing a run with an unanswered order should be refused, not warned about |
| 24 | 29 Dec | E | The run closed with **no final report**. `doneMsg` is empty. PROTOCOL says the commander reports to Rafiul once, at the end; it ended and said nothing. | Reading the closed state | Open |
| 25 | 29 Dec | C | `phase done` with **all 9 tasks still at `review`** and 16 reports accepted. `review` is a state with no exit: a staff agent moves a task in when it reports, accepting the report does not move it on, and closing it was on nobody's list. The dashboard reads 0/9 on a run that shipped 20 commits. | Claude, comparing task rows to accepted reports | Open. Same shape as #6, now at the scale of a whole run |
| 26 | 29 Dec | B | `staff-matrix` was sent back twice and filed a third round; `escalated` stayed **0**. The round-reset hole was found and fixed mid-run (`8985edb`), but nothing re-checked whether escalation then fired on the case that triggered the fix. | Reading stats after the close | Open |

| 27 | 29 Dec | B | The board was built with `ui-ux-pro-max` and `unslop` named in the roster, and **neither was actually used**: no `search.py --design-system` run, no design-system file, no `MASTER.md`. The palette is generic dark greys with stock semantic colours, and **the Nexxorex brand appears nowhere** (#5b0dd5 purple, #110229 ink, #f6f3ff lavender, the default for everything Rafiul hands out). | Rafiul asked why the UI agent had not done the research; Claude grepped the evidence folder and the CSS | Open, and the cause is in the brief, not the agent |
| 28 | 29 Dec | C | `company.json` departments carry only `id`, `name` and `floor` — **no designations**. The link exists one way only, in each `ROLE.md`'s text, so "who is in Engineering" needs a scan of 42 files rather than a lookup. | Claude, reading company.json to answer how departments are used | Open |

| 29 | 29 Dec | D | Fixing #27, Claude wrote the brand into the run brief **from `brand.json`, without once looking at the live product**, and got the usage backwards: it told the team to build a dark scale out of `--nx-ink` and let purple carry emphasis. On nexxorex.com the ground is white, `#110229` is the dominant colour at 362 uses, `#5b0dd5` is a text colour set 4 times and a background zero times, there is a separate `--nx-dark #101010` for dark surfaces, and the premium signature is a four-layer `rgba(68,48,126,…)` shadow that `brand.json` does not mention at all. Eight colours were taken for a design system that turned out to have about fifty tokens. | Rafiul looked at the brief against the real site and said the colours looked wrong | Fixed before the run started: `docs/NEXXOREX-TOKENS.md` written from the live CSS, brief and skill corrected |

---

| 30 | 29 Dec | C | Rafiul sent an order from the dashboard at 22:26Z. At 23:02Z it was **still `open`** — 35 minutes — while the commander was alive and logging (22:58Z) and five agents were working. No task was created for it, no reply was filed, and nothing in the loop forces the inbox to be drained before the next decision. The supervisor caught it at 5m and again later; being caught changed nothing, because a supervisor flag is a note, not a stop. The brief already says "Never leave an item open; it sits on his screen looking ignored", so this is a rule the run had and did not keep. | Rafiul asked what was happening with the order he had just sent | **Cause found:** at 22:47Z the commander logged a relayed chat line, `"Rafiul (chat, ~04:30 Dhaka): finish everything, test it, leave it ready; he is asleep; no approvals needed"`, and switched into a closing sequence. It has not run `inbox` since. The 22:26Z `msg` event is written by the CLI when the message is filed, not by the commander reading it, so an unread order looks identical to a read one in the feed. Precedent: the 19:40Z order got its reply at 20:29Z, 49 minutes later - the inbox is drained once per wave, not continuously as the protocol says. Open |
| 31 | 29 Dec | F | Run 3 was re-planned at **05:05:01Z** while it was live. `plan --file` set `phase` back to `awaiting-go` and wiped every agent's status. It was corrected at **05:52:09Z** — for **47 minutes** the dashboard told Rafiul the run had not started while eleven agents worked and filed reports. The same wipe cleared `th-ux`'s status, so the supervisor flagged it as *never spoke*, and the commander spent a message at 05:55 telling a working technical head to prove it existed. The skill's own text says `plan --file` mid-run wipes state; it was run anyway, because nothing refused it. | `mgr` noticed at 05:28 (`msg-my89losy-bno6`) | Being fixed **inside this run**: `bin/plan-validate.mjs` refusal #5 refuses `plan --file` when phase is `running` or `verify`, and `qa-r3` found two ways past it (P7a/P7b), now with the recalled `staff-staffing`. The guard arrives after the damage, which is the right order but worth stating. Open |
| 32 | 29 Dec | F | **An answer sent as a new message does not close the question it answers.** `mgr` asked the commander at 05:53 whether to recall the released `staff-staffing` for the P7a/P7b fix (`msg-my8aiage-mbfe`). The commander decided and acted, then told `mgr` so at 06:38 in a **new order** (`msg-my8c3xti-ugrw`, first words: "Answer to your question on P7a/P7b"). The original question was still `open` at 06:40, **47 minutes old**. Same for `msg-my89losy-bno6`: answered by fixing the phase at 05:52, never closed, open 72 minutes. So of six open items on Rafiul's screen, **two were already answered** and the count he reads is wrong. Row 30 was this failure pointing at Rafiul; this is the same failure pointing between agents, and `reply --id` exists and was not used. | Claude, counting open items against the replies in the feed | Not fixed. Needs a mechanical close, not a habit: see the correlation-id note below. Open |
| 33 | 29 Dec | G | One agent ran `npm install d3-hierarchy@3.1.3` in `army/dashboard` — Rafiul had approved the package (`ask-my88er36-aa3l`) — and npm **pruned Playwright out of `dashboard/node_modules`**, breaking the browser proof for every other agent at once. The commander then sent **eight separate messages** (05:08Z, `msg-my88vput` through `msg-my88vqco`) telling each agent not to reinstall and to require another project's Playwright copy read-only instead. `dashboard/node_modules` and `package.json` appear in no agent's file-ownership row, so the one shared thing every verifier depends on had no owner. | The agent whose browser check stopped working | Worked around, not fixed: proofs now load Playwright from the `umnotho` project and from Python site-packages. Open |
| 34 | 29 Dec | G | **Eleven agents each started their own Next.js dev server and took down the CEO's dashboard.** Scratch servers ran on 7791, 7795, 7797, 7798 and 7799 beside Rafiul's own 7777; load average reached **13.02**, then 13.8. `curl http://127.0.0.1:7777/reports` returned **000 after 100 s, twice**, so `staff-plain` could not run Job 5's check 4 at all, and Rafiul's own dashboard stopped answering while he was watching it. Nothing in the protocol budgets the machine, and an agent cannot see the other ten. | `mgr` at 06:13 (`msg-my8b7qus-ztjh`), after Rafiul said the laptop was struggling | Fixed by hand, mid-run: the commander capped it at two scratch dashboards and stopped the idle ones. Measured after: load **2.11**, one listener (7777). The cap lives in a message, not in `PROTOCOL.md` or the CLI. Open |
| 35 | 29 Dec | F | A verdict was given on information three minutes stale. At **06:24** `mgr` asked `th-ux` to fold `qa-r3`'s CH7 into its chart ruling (with one or two people on the Org chart each card stretched to **1568 px**). At **06:27** `th-ux` accepted `r3-chart` round 1. At 06:28 the commander asked whether CH7 was in what it accepted; the answer was **"Not fixed in what I accepted."** Nothing in `verdict` looks for an open instruction about the task being ruled on. | The commander, one minute later (`msg-my8bqj6i-lnu9`) | Followed up: columns capped at 256 px, measured at 1, 2 and 3 people. The race itself is unguarded. Open |
| 37 | 29 Dec | G | **A scratch dashboard run from the live folder broke Rafiul's own dashboard.** `qa-r4` started its fixture server with `cd /Users/rafiulislam/Work/n8n/army/dashboard && ARMY_RUNS=…/qa/fixtures/runs npx next dev -p 7799` — the right port, the wrong directory. Two Next dev servers sharing one `.next/` corrupt each other's manifests, so on **his** 7777: `POST /api/msg` returned **404** although `app/api/msg/route.ts` is on disk, `/orders` returned **500**, and then every page returned **000**. He could not send an order at all, which is the one thing the dashboard is for. Port discipline was in the brief; the directory was not, because nobody had thought of it. | Rafiul said the commander was not answering; the order could not be filed | Fixed by hand: killed the 7799 server (`/api/msg` went from 404 to a correct 400 the moment it died, which is the proof), then cleared the 168 MB `.next/` and restarted 7777. **14 of 14 routes 200 after.** The durable fix is `--dist-dir` or a copied directory per scratch server, and ownership of the build directory, which is `ARCHITECTURE-GAPS.md` gap 3. Open |
| 38 | 29 Dec | E | **A subagent was never spawned, and four agents waited on it for half an hour.** On run 4 `staff-ceo` sat `idle` with no heartbeat from the start. `th-ux` reported *"Waiting on the CEO room and office hours"*, and `staff-chart` (31m), `staff-person` (24m) and `qa-r4` (31m) all waited behind it. Rafiul's question — *"ceo room kaj kortece nh kano"* — stayed **open 22 minutes** while the commander sent six messages about dashboard ports and none about the agent the whole run was blocked on. The brief's first standing order is to run `inbox` at the top of every pass, citing mistake 30. | Rafiul asked why the CEO room was not moving | Partly caused by this brief: it held `staff-ceo` behind the previous run, and the previous run finished its office work but never moved its phase off `running`, so the hold never lifted. A hold with no expiry and no owner is a deadlock. Rafiul released it himself. **Open: a held agent needs a stated condition the commander re-checks every pass, not a sentence in a brief.** |
| 39 | 29 Dec | C | **A run closed with eleven of Rafiul's orders still open**, the oldest 65 minutes. Run 4 reached `phase done` with 6 of 6 tasks and a well-written closing announcement, while the chart items, the label button, the hire path, the employee id, the conversation, the call and the pause-and-resume rule all sat unanswered. `mgr` and `pa`, hired specifically to absorb that queue, **were never spawned**; they read `done` only because `done` sets every agent's state to done. The commander logged each order as it arrived and routed none. | Claude, counting open orders against the run's phase | Not fixed. `done` must be refused while any item from Rafiul is open — the same guard shape as the plan phase allow-list. Rows 30, 32 and this one are one missing refusal, and this is the most expensive instance: the work was not delayed, it was closed over. Open |
| 40 | 29 Dec | F | **The machine ceiling counts ghosts.** `hire` refused a manager with *"20 agents are active now across 3 runs; the machine ceiling is 8"* while exactly **two** agents were alive. Two abandoned runs from 28 Dec were still `running` with 8 "active" agents each whose last heartbeat was **18 and 19 hours** old. The ceiling reads an agent's last written state, so a session that ends leaves its agents `working` for ever and spends the machine budget of every run after it. The guard then blocks real work on a machine that is idle, and the only way past is `--over-ceiling`, which teaches the habit of stepping over guards. | `hire` refusing a manager Rafiul had just approved | Unblocked by stopping both runs, with his approval; the count fell to 3 and the hire went through. **The real fix is to stop counting an agent as active when its heartbeat is stale**, which is mistake 38's shape — an idle row and a dead row look the same — applied to the budget. Open |
| 41 | 29 Dec | E | **A technical head returned without ruling, and two live agents waited on a ghost.** `th-core` wrote `status --state waiting` at 10:37:47Z and ended its turn; `staff-guards` filed its report **29 seconds later**, at 10:38:16Z. Nothing read it. Seventeen minutes on, `mgr` (last beat 10:54:08Z) and `staff-guards` (10:52:00Z) were both alive and looping on "waiting for the Core head", th-core had produced no event since 10:37:47Z, the commander none since 10:04:56Z, and no file in the repository had changed since 10:36Z. The run showed 6 of 11 done and 5 in review, and would have shown that for ever. **A subagent cannot wait. When its turn ends it is gone, and only its roster row keeps saying `waiting`.** Beneath that sits the structural half: only the commander spawns an agent, and the commander cannot act while its subagents are still running. So a head that leaves without a verdict freezes everyone below it and the one agent able to replace it never finds out. | Rafiul, asking why the work had stopped | Not fixed. `r5-guard-hold` makes a hold carry an owner and a condition; this needs the other half — **a hold must be refused, or broken, when the agent it waits on has no heartbeat**, and a tech-head's turn must not end with reports addressed to it unruled. The same shape as 38, one tier up: there a held agent waited on a hold with no owner, here live agents wait on an owner with no heartbeat. Open |
| 36 | 29 Dec | F | The supervisor flags **its own roster row** as "never spoke, may never have been spawned". It is the one agent that cannot file a status, because it is the loop doing the checking. A watcher that reports itself as missing teaches whoever reads the flags to skim them. | The commander, reading its own supervisor output | Recorded as open for CLOSING.md; the never-spoke check should skip the `supervisor` role. Open |

## A note on row 29, because it followed row 27 by twenty minutes

Row 27 was *the brand was never applied*. The fix for it was *write the brand down*.
And the fix was itself wrong, because the brand got written down from the nearest
file with colours in it instead of from the product people actually see.

A config file tells you which colours exist. It cannot tell you which one is the
ground, which is the ink, which one is used four times, or that the thing carrying
the premium feel is a shadow and not a colour at all. **Usage is most of a brand, and
only the live thing has it.**

So the rule is: before writing any brand down, read the running product — `curl` the
site, count the colours, see which property each one sets. It takes two minutes and
it is the difference between a palette and a design system.

---

## A note on row 27, which is the sharpest one here

Naming a skill in the roster does not make an agent use it. The brief has to say
*run this script, persist the output, build against it* — and mine did not.

Worse, the "done when" I wrote for the board was: *14 departments read at scale 1.0
at 1920, and no horizontal scroll at 390.* That is a **layout** test. It says nothing
about brand, palette or premium feel. The agent passed the test it was given, and a
board can satisfy every word of that test and still look like nothing.

So this is shape B once more, and the most expensive version of it: **the check could
not fail on the thing Rafiul actually cared about.** Every other B in this log is a
test that could not catch a bug. This one is a test that could not catch "it does not
look like ours".

The fix is not a reminder. It is a premium bar written as something a command or a
read screenshot can decide, in the brief, before the work starts.

---

## A note on rows 23 to 25

The work was good. 20 commits, 130 tests green, `/board` serving, the capability
matrix through three adversarial rounds, a head that caught 24 auto-approved client
messages by re-running rather than reading.

And the run still closed badly: silent, with four of the owner's orders unanswered
and a board reading zero.

Those are not two separate stories. **Everything that was verified went right, and
everything that nobody was asked to verify went wrong.** No agent owned "did the
run end properly", so the run did not end properly. That is the whole thesis of this
system, pointed back at itself.

---

## A note on row 22

It is worth saying plainly that the monitor built to watch for mistakes made shape B
within the hour, and that the thing it got wrong was **reporting failures that had
not happened**. A watcher that cries wolf is not a smaller problem than one that
stays silent: it trains the reader to skim, and the next real send-back arrives in a
block of text that looks exactly like the last four false ones.

The supervisor in M15 will make this same mistake. T15.9's "what I got wrong" section
in the daily digest exists for precisely this row.

---

## What the log already says

Count the shapes: **B (a proof that cannot fail) is the most common, then A, then D and E.**

That is worth sitting with. The failure is rarely that the work was bad. It is that
the check was incapable of failing. A test that stays green on broken code, a counter
that cannot see a rejection, a permission line that is the same for everyone, a task
board stuck at 0/9 while ten reports pass.

So the supervisor's first question about any check is not "did it pass". It is
**"could this have failed?"**
