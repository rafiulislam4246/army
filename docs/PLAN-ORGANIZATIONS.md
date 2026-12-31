# One office for each company: the plan

## 1. For Rafiul

Only the first step, a repair, is built. There are 17 steps and one optional.

**What you will see**

- The dashboard opens on a choice of four offices: Nexxorex, Ecomsixx, where you work, and Clients. Each shows how many things are waiting for you.
- Inside an office you see only its people, projects, reports and 3D floor.
- Each office has its own staff. A person belongs to one office. What a job knows is shared; what you teach them stays in their office, unless you say it is for all.
- In Clients, each client is a project. A team that asks for another client's work is refused.

**What changes for you**

You choose the office first. If someone tries to open another office's work, they are refused, and you see that it happened. If one office needs something from another, it asks you.

**What it does not do**

- It is not a locked door. Everyone runs under your one login on one laptop, so a program that ignores the rules can still open any file. The refusals stop honest mistakes, not someone determined.
- It does not give you more people at once. The laptop's limit of eight is shared by all four offices.
- It does not change approvals. Deploys, payments and messages still wait for you.

**When**

It comes after the repairs now under way and the conversation work, because they change the same files. Your existing work stays where it is until you say it may move.

**What only you can decide**

1. **What should the office for where you work be called?** It is not written down here. I recommend the company's everyday name. You can change it later at no cost.
2. **Who owns each of these: (a) the ads system, (b) the SEO dashboard?** For each, say: where I work, a client, or my own company, and which one. The two answers can differ. I recommend going by who owns it, not who uses it. A wrong answer shows that work to the wrong team until it is moved. With no answer it stays outside the offices, where every team can open it.
3. **May Nexxorex own this system, and the website checker you planned?** I recommend yes to both; you can say yes to one only. This system already carries the Nexxorex look, and nothing ties it to another company. Your 12 present staff then belong to Nexxorex, and the other offices start empty. The cost: the checker lists every website on your account, so Nexxorex staff would see the names and state of your other companies' sites.
4. **Should each office have its own manager and assistant?** I recommend yes, each pair hired when its office gets its first work. One shared pair would see every company's work, which is what you asked to stop. The cost is up to six new people to brief. Only people at work, waiting or blocked count towards the limit of eight, but if all four pairs work at once they fill it, and the next hire is refused. Two busy offices leave room for four others.
5. **Do you need a real wall, not only refusals?** I recommend no, unless a contract demands it. A wall means a separate laptop login for each office. You sign in to Claude in each, and no single screen shows all four.
6. **At the end, may we (a) move your 11 real projects into their offices and (b) delete 60 test leftovers?** I recommend yes to both, after you see the list. You can say yes to one only. For 59 of the 60, deleting is permanent. Office folders are also kept out of this project's saved history, so anything deleted there later cannot be brought back from it. If you say no, old work stays outside the offices, open to every team.
7. **May we change the myarmy command you start projects with, so that it asks which office?** I recommend yes. If you say no, then once the offices open, a project started that way is refused, and the office must be typed by hand on every command for it.

**What Rafiul answered on 30 December 2026**

- Question 1: call it "Work" for now.
- Question 2: both the ads system and the SEO dashboard belong to a client. Which client is not yet named; we ask before step 17.
- Question 3: yes, Nexxorex owns both this system and the website checker.
- Question 4: yes, each office has its own manager and assistant.
- Question 5: refusals are enough, no real wall.
- Question 6: not asked yet. It comes at the end, with the list.
- Question 7: yes, change the myarmy command.

**When each answer is needed**

- Question 4: before step 4.
- Question 5: before step 9, where the dashboard work starts. If you ask for a wall after that, the screen with all four offices was built for nothing.
- Question 7: before step 13.
- Questions 1 and 3: before step 15, when the offices open.
- Questions 2 and 6: before step 17, the last one.

Steps 1 to 3 need nothing from you. We will ask for two more yeses when their time comes. One is to restart your dashboard, just before the offices open; until you agree, you keep today's screen and do not see the offices. The other is for the optional step, which changes your Claude settings; without it, nothing else is lost.

---

## How to read the rest

Written 30 December 2026 by `staff-scope` for task `g-scope`. Paths are relative to `army/`. `path#name` is a function, constant or route handler in that file; it is used instead of a line number because `bin/army.mjs` is being changed by others today. **(new)** marks a file a step creates. "Measured" means the command was run in a scratch copy, never on the real `runs/`.

On the screen the word is "office". In the code it is `org`, because "office" already means the 3D room there (`dashboard/lib/office/`).

Steps are O1 to O18, in section 5. S-numbers are the steps of `docs/PLAN-CONVERSATION.md`, section 7.

**Decided here, because it can be undone, so not asked:** client teams are kept apart inside Clients (O6). A lesson stays in the office where it was taught unless it is marked for every office (O5). Tell us if either is wrong.

## 2. Where things live

### What exists today

| | Today | Proof |
|---|---|---|
| Organization | None. A run has a project name and a folder, and no owner above them | `bin/army.mjs#cmdsNew` writes `project` and `projectRoot`, and no organization field |
| Company | One file, 14 departments, **12 employees** | `python3 -c "import json;c=json.load(open('company.json'));print(len(c['departments']),len(c['employees']))"` prints `14 12`. The audit's "0 employees" was true that morning; `bin/army.mjs#addEmployee` has filled it since |
| Runs | One flat folder, 71 entries | `ls -1 runs`, saved at 20:25:22 (+06) on 30 December 2026 |
| Employees on runs | Only one of the 20 runs that are not `mgr-hours-s-` tests carries employee ids: this one, on 10 of its 11 rows. The eleventh is the supervisor, a program | Counted from `employeeId` in each `army.json`; `bin/army.mjs#PROGRAM` says why the supervisor has none |
| Standing project | None. "Project" is a text label on one run | `bin/army.mjs#cmdsNew`, `project: a.name` |
| The CLI's folder | Fixed. It is worked out from where the program sits, and cannot be pointed elsewhere | `bin/army.mjs#RUNS` is `path.join(ROOT, 'runs')` |
| The dashboard's folder | One folder for the whole server | `dashboard/lib/state.ts#RUNS` |

### Three shapes compared

- **A, a label.** Runs stay in `runs/`. Each `army.json` gains an `org` field, and every reader filters by it.
- **B, a folder per office.** `orgs/<org>/` holds that office's people, projects, runs and lessons. One program and one dashboard serve all of them.
- **C, a full copy per office.** Four copies of `army/`, each with its own program, dashboard and files.

| What could break | A, a label | B, a folder | C, a copy |
|---|---|---|---|
| **The CLI** | Little breaks. But it lists the runs folder in two places (`bin/army.mjs#allRuns` and `cmds['run:list']`), and opens a run by id everywhere else. One forgotten filter shows everything | 21 lines of `bin/army.mjs` name the runs folder (`grep -cE "RUNS\b\|'runs'" bin/army.mjs` prints 21), and 18 of `bin/supervisor-lib.mjs`. All must go through one function first | Nothing breaks, but every repair is made four times. The limit of eight is counted inside one copy (`bin/army.mjs#allRuns` reads its own `RUNS`), so four copies allow 32 people |
| **The dashboard** | Works at once. Every route needs the filter, and a missed one leaks | 13 route files read `RUNS` or `safeRun` (`grep -rlE "RUNS\b\|safeRun" dashboard/app` lists them), and two more send the whole feed. Each needs the office | Four servers on four ports. No screen shows what is waiting in all four |
| **The MCP server** | It runs the CLI (`mcp/server.mjs#cli`), so it inherits whatever the CLI does | Same. It is started for one office and passes that on | Four servers to register |
| **The tests** | Unaffected | The role checker reads files in `runs/` (section 4). The sandbox makes a plain `runs/` (`test/helpers.mjs#sandbox`). That must keep working when no office exists, and then the old tests pass unedited | Unaffected, but run four times |
| **A run in progress** | Unaffected | Its commands and prompts hold full paths to `runs/<id>/`. It must finish where it is, so `runs/` stays readable and only finished runs move | It cannot be split off while it runs |
| **Someone in two organizations** | Easy to allow, and so nothing stops them carrying work across | The record sits in one office's file, so a second office has to hire its own person. The job's knowledge in `roles/` is shared | Two records, and the same id can be given to two people, because `bin/army.mjs#addEmployee` counts ids only in its own copy |
| **When a check is forgotten** | It fails open: the reader sees everyone's work | It fails closed: the reader is standing in one office's folder | It fails closed |

**Recommended: B.** His order is that nothing crosses, so the shape should be the one that shows too little when somebody makes a mistake. It is also the only shape besides C that a stronger wall could later be built on, because a login or a setting can be tied to a folder and cannot be tied to a field inside a file. C buys the same with four times the upkeep and no single screen.

### The layout

```
army/
  bin/  dashboard/  mcp/  test/  docs/  capabilities.json      shared: the program
  roles/<job>/ROLE.md                                          shared: what a job knows
  orgs.json                                    (new)           the offices: id, name on screen, "apart" yes or no
  orgs/<org>/company.json                      (new)           its people
  orgs/<org>/projects/<project>/project.json   (new)           a standing project: name, folder, people
  orgs/<org>/runs/<runId>/                     (new)           exactly today's run folder, unchanged inside
  orgs/<org>/training/<job>.md                 (new)           what Rafiul taught in this office
  orgs/<org>/proposals/                        (new)           what its supervisor suggests
  orgs/<org>/threads/                          (new)           its conversations, once S8 exists
  runs/  runs-briefs/                                          old and unsorted work, until it is moved
```

Why there:

- **A run sits beside its project, not inside it.** The run names its project in `army.json`. A run put under the wrong project is then a one-word correction, and no path inside its prompts changes.
- **Ids are counted across all offices.** `docs/PLAN-CONVERSATION.md` section 2 already says an employee id carries no office and must be unique everywhere. The counting reads every office and gives back one number, nothing else. Run ids are unique across offices too, so an id always means one folder.
- **`runs/` is not an office.** It and today's `company.json` keep today's rules, so the runs in progress do not notice. That also means every office can still open what is in it, until O17 empties it.
- **With no `orgs.json`, everything behaves as it does today.** That is what lets the program change land first and the offices open much later.
- **One employee, one office.** Where two offices need the same trade, each hires its own person from the same job page. Rafiul is in none of them and sees all of them.

A Legacy Network engagement would sit in the Clients office as one project, and agents do not work on it.

## 3. Nothing crosses

### How a refusal works

Every command says which office it speaks for, as `--org <id>`, the way it says `--run` today. The program looks in that office's folder and nowhere else. Another office's run is answered with the same words as a run that does not exist, so the answer gives nothing away. Each refused try is written to `orgs/refused.ndjson`, and the dashboard shows the count.

This proves what a caller **says**, not who the caller **is**. Nothing in the program can tell one agent from another: `bin/army.mjs`, in the comment inside `cmds['control']`, says "Any process on this laptop can run this CLI and nothing here can tell Rafiul from a subagent".

### Every route found

Two runs were made in a scratch copy, X and Y, standing for two offices. "Measured" gives the command run as X, and what came back about Y.

| # | Route today | Shown by | Closed by |
|---|---|---|---|
| 1 | List every run | Measured: `army run:list` prints both projects, `Office Y job` and `Office X job` | O3 |
| 2 | Read a whole run: goal, tasks, approvals, messages, cost | Measured: `army state --run <Y>` prints `"objective": "Y private objective"` and `"title": "The private task"` | O3 |
| 3 | Take over somebody's place | Measured: `army resume --run <Y> --agent staff-y` prints the goal, `secret step` and `secret next` | O3 |
| 4 | See everyone employed, and what they are on | Measured: `army company --who emp-015` prints Y's project and `Building the private thing` | O4 |
| 5 | Hire the other office's person | Measured: `army hire --run <X> --employee emp-015` prints `borrowed: engineering (floor 7), software-developer, employee emp-015`, exit 0 | O4 |
| 6 | Write in the other run's log, under a name that is not on it | Measured: `army log --run <Y> --agent head-x` writes the line, exit 0 | O3 |
| 7 | Close the other run's task | Measured: `army task --run <Y> --id t1 --state done --evidence ...` leaves `"state": "done"` | O3 |
| 8 | Send orders inside the other run, in its head's name | Measured: `army msg --run <Y> --from head-y --to staff-y` puts the question in that person's inbox | O3 |
| 9 | Stop or close the other run | Measured: `army control --run <Y> --stop true`, then `army gate` prints `STOP`. `army phase stopped --run <Y>` leaves `"phase": "stopped"` | O3 |
| 10 | Teach a lesson that reaches every office | Measured: `army train architect --note "Lesson from office Y."`, then `army resume` in X prints that lesson | O5 |
| 11 | See other runs in the "too many people" refusal | Measured: the refusal names Y's run under "Not counted". `bin/army.mjs#staleNote` | O4. The shared count stays, as a number without names |
| 12 | See and stop old runs of every office | Measured: `army stale` lists both runs with the command that stops each | O3 |
| 13 | The supervisor compares all runs and names them in one daily page | Measured: `bin/supervisor-lib.mjs#findRepeats` returns `silent-working` for X and Y together. The real page `docs/proposals/digest-2026-12-30.md` line 8 names runs of three different projects | O7 |
| 14 | A command in one run restarts the watcher of another | `bin/supervisor-lib.mjs#ensureLoop` walks `listRuns(root)` | O7 |
| 15 | Check another run's health | Measured: `node bin/supervise.mjs <Y>` prints its phase, people and tasks | O7 |
| 16 | The MCP server lists every run | Measured: `army_list_runs` returns both projects | O8 |
| 17 | The MCP server writes into any run | Measured: `army_log` with Y's id answers `log ok`, and the line is in Y's log | O8 |
| 18 | The dashboard sends every run, with messages and approvals, to whoever connects | `dashboard/lib/state.ts#snapshot`, sent by `dashboard/app/api/state/route.ts#GET` and `dashboard/app/api/stream/route.ts#GET` | O9 for the page. Not for a program: see below |
| 19 | The dashboard gives any run's log, people, cost and flags by id | `dashboard/app/api/activity/route.ts#GET`, `dashboard/app/api/agent/route.ts#GET`, `dashboard/app/api/costs/route.ts#GET`, `dashboard/app/api/flags/route.ts#GET`, `dashboard/app/api/observe/flags/route.ts#GET`; all look only at `dashboard/lib/state.ts#safeRun` | O10, with the same limit |
| 20 | The dashboard gives the one staff list | `dashboard/app/api/company/route.ts#GET` | O10, with the same limit |
| 21 | The staffing screen averages costs over all runs and names them, and lists every saved plan | `dashboard/components/staffing/save.ts#modelFigures` and `dashboard/components/staffing/save.ts#readSavedPlans`, called in `dashboard/app/api/staffing/route.ts#GET` | O10, with the same limit |
| 22 | The dashboard writes an order, an approval or a pause into any run | `dashboard/app/api/msg/route.ts#POST`, `dashboard/app/api/answer/route.ts#POST`, `dashboard/app/api/control/route.ts#POST` | O11, with the same limit. S19 makes a fake show as a fake |
| 23 | Conversations, planned in one shared folder | `docs/PLAN-CONVERSATION.md` section 4, `army/threads/` | O3 for the program, O11 for the route |
| 24 | Open the files directly | Measured: `cat runs/<Y>/checkpoints/staff-y.json` prints `secret step` | **None.** O18 makes it harder |
| 25 | Open another office's project folder | Every `army.json` holds `projectRoot`, and `stat -f '%Su %Sp' runs` prints `rafiulislam drwxr-xr-x`: one owner for everything | **None.** O18 makes it harder |
| 26 | The history of this folder keeps old runs | `git ls-files runs \| awk -F/ '{print $2}' \| sort -u` prints seven runs, of several projects | **None** for what is already in it: rewriting history is destructive. O15 keeps office folders out from then on, which also means that history is no copy of them. Nothing has left the laptop this way: `git remote -v` prints nothing |
| 27 | Shared documents name every office's work, and `runs-briefs/` holds another project's brief | `docs/RAFIUL-REQUESTS.md` and `docs/MISTAKES.md` cover all projects. `ls runs-briefs` prints `057-wave1-brief.md`, whose first lines name the run `2026-12-28-seo-dashboard-057-fixes` | **None** by a refusal. O13 adds the rule that shared documents carry no client detail. O17 moves the brief into its own run's folder |
| 28 | Claude's own memory of the workspace, given to every session started here | The session that wrote this plan runs in `army/` and was handed the notes for the whole workspace. `ls ~/.claude/projects/-Users-rafiulislam-Work-n8n/memory \| wc -l` prints 385 | **None.** It is outside this system |
| 29 | Saved transcripts of earlier sessions | `ls ~/.claude/projects/-Users-rafiulislam-Work-n8n/*.jsonl \| wc -l` prints 88 | **None** |

### What cannot be closed

While every agent runs as the same user on the same laptop:

- **Any agent can open any file with an ordinary command** (rows 24 to 29). The refusals live in our program, and a person who does not use the program does not meet them.
- **Any agent can claim to be from any office**, by typing another office's name after `--org`.
- **Any program on the laptop can ask the dashboard for any office.** `dashboard/lib/guard.ts` says it in its opening comment: "a local process (an agent with a shell, curl) can set any header it likes, so it can still pass. There is no authentication here."

So the refusals stop accidents, wrong ids, and agents doing as they are told. In this system those are the likely cases. They are not protection against an agent that has been tricked or has gone wrong.

**What would close them.** A separate laptop login per office, with each office's folder readable by its own login only. That is question 5. Claude Code also has settings that refuse named folders; O18 measures them. Its own documentation says of command sandboxing that it "isn't a security boundary", and that the built-in reading and writing tools run outside it ([sandboxing](https://code.claude.com/docs/en/sandboxing)). Its permission rules can refuse a folder, but "some commands can still read or change a denied file" ([permissions](https://code.claude.com/docs/en/permissions)). So O18 is a second fence, not a wall.

## 4. Moving what exists

The list was saved once, at **20:25:22 (+06) on 30 December 2026**: 71 folders. A folder that appeared later is not in it. **Nothing has been moved or deleted, and nothing will be without his approval.**

| | Folders |
|---|---|
| Real work: Nexxorex | 1 |
| Real work: unclear | 10 |
| Test leftovers | 60, of which 51 are the `mgr-hours-s-` set |
| **Total** | **71** |

"Unclear" means the record does not say whose work it is. Three of the real runs mention Ecomsixx (`grep -rilI ecomsixx runs/<id>`), but none has it as its project or its goal. One quotes this order, one names it as an exception to the brand, and the Nexxorex run plans to build on its product. No record says where he works.

### Real work

| Folder | Office | What the record says |
|---|---|---|
| `2026-12-29-bd-isp-ai-solution` | Nexxorex | Its goal starts "Find the best AI solution Nexxorex can offer". It plans to build on the Ecomsixx product, so it will need something from another office: see below. Phase `report`, so it must be closed before it can move |
| `2026-12-28-ads-system-audit` | unclear | A check of the ads system. It speaks of that system's clients, and not of whether its owner is his employer, his client or himself. Question 2 |
| `2026-12-28-seo-dashboard-057-fixes` | unclear | Repairs to the SEO dashboard. Same gap. Question 2 |
| `2026-12-29-seo-dashboard-057-fixes-run-2` | unclear | The second round of the same work. Question 2 |
| `2026-12-28-vercel-deploy-status-cli` | unclear | A checker for all his websites, so it spans offices. Never started: phase `awaiting-go`. Question 3 |
| `2026-12-28-army-command-center` | unclear | This system. It wears the Nexxorex colours, but no record says Nexxorex owns it. Question 3 |
| `2026-12-28-army-command-center-complete-it` | unclear | This system. Question 3 |
| `2026-12-29-army-ceo-room-chart-that-fits-and-a-pers` | unclear | This system. Question 3 |
| `2026-12-29-army-one-board-one-office-you-can-walk` | unclear | This system. Question 3 |
| `2026-12-29-army-the-guards-close-what-is-open-count` | unclear | This system. Phase `running`, so it must be closed before it can move. Question 3 |
| `2026-12-30-army-the-audit-fixes-proof-expertise-pro` | unclear | This system, and the run writing this plan. It moves last. Question 3 |

**One real case of work that crosses.** The Nexxorex run above says "keep Ecomsixx for the first client" as the base of its offer (`meeting/architect.md` in its folder). After the split, that team cannot open Ecomsixx's runs or borrow its people. It files an `ask` tagged `client`, which always waits for Rafiul (`docs/PROTOCOL.md` section 6), and he decides what is handed over. The product's own code is a project folder, which our refusals do not cover (row 25 of section 3).

### Test leftovers

None belongs to an office. Each says in its own record or name that it is a test.

| Folder | What the record says |
|---|---|
| `2026-12-28-board-proof-throwaway` | "Not real work" |
| `2026-12-28-rooms-proof-throwaway` | "screenshot proof, throwaway" |
| `2026-12-28-smoke-test` | Project "Smoke test", in `/tmp` |
| `2026-12-28-th-ui-chamber-probe-throwaway` | "no work" |
| `2026-12-29-mgr-r4-hours-shot` | Project "office hours screenshot" |
| `2026-12-29-office-freeze-throwaway` | "throwaway copy" |
| `2026-12-29-scratch-docs-hire-proof` | "Not real work" |
| `2026-12-29-th-office-verify-throwaway` | A copy of an older run, named throwaway |
| `2026-12-30-designation-refusal-demo` | Project "designation refusal demo", in `/tmp` |
| `2026-12-29-mgr-hours-s-0HvkID` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-0TeW87` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-0U6XA5` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-1ipN2b` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-1sjuxb` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-3xE77k` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-4VwwFv` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-5BObrZ` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-6KlVNb` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-6mCY2U` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-6Zjn1G` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-aFRy7w` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-assv2k` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-bbwI9V` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-bcX9QX` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-cLlKq3` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-dQEOpw` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-EEtgZO` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-f6rLZ7` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-gEhHWa` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-johJ7D` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-kOkXOn` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-LNkuio` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-lV48rM` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-Mb8J9Y` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-MzFGux` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-P7KcfW` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-PdaHK4` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-pWPEYn` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-qHfBbc` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-r2VmuH` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-rDpbE9` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-RlCBTD` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-SesopQ` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-sWPcDC` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-umNz2l` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-VbKUfo` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-VieqC7` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-vJKG9H` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-wgLkQG` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-WpH71F` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-wx3XmR` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-Xi8MKw` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-XqRJYc` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-xR9TQg` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-xtOZfR` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-YtGAqN` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-yWUnRb` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-Ywxm91` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-zG3L9M` | Project "r4 hours test" |
| `2026-12-29-mgr-hours-s-zoKfKR` | Project "r4 hours test" |

**Where the 51 come from.** One test file, `dashboard/test/office-ceo.test.js`, wrote into the real folder instead of a scratch one. Each time somebody ran it on the live tree it left 3 folders, and 51 is 17 such runs. **That is repaired** (this run's task `g-leak`, which is step O1). Measured again after the repair, in a scratch copy with an empty `runs/`: the file passes 10 tests and leaves 0 folders. So the 51 no longer grow, but they are still there.

**How he could be rid of them**

1. **The leak is stopped (O1), so they will not come back.**
2. **Delete the 60, on his yes (O17).** They hold 840 KB in all (`du -sck` on them), so the gain is a clean list, not disk space.
3. **It is permanent for 59 of them.** Only the smoke test is in this folder's history: `git ls-files runs/2026-12-28-smoke-test | wc -l` prints 9, and the same command on the others prints 0.
4. Until then they do some harm: the supervisor counts four of the test folders as real repeats (`docs/proposals/digest-2026-12-30.md` lines 9 and 10).

**How a real run moves (O16, O17).** Only when its phase is `done` or `stopped`. It is copied, the copy is compared file by file, and only then is the original removed. `orgs/moved.json` keeps old place and new place, because other files name `runs/<id>/`.

**What a move would break.** Three test files needed real runs; `g-leak` gave them their own, and with an empty `runs/` they now pass, 61 of 61. The role checker still needs them: five role pages, such as `roles/architect/ROLE.md`, name a file in `runs/` as a source, and with an empty `runs/` `scripts/roles-check.mjs` prints `5 problems`. O16 makes it look in `orgs/moved.json` before it complains.

**One brief sits outside `runs/`.** `runs-briefs/057-wave1-brief.md` belongs to the first SEO dashboard run. It moves with that run, into its folder (O17). It is not one of the 71.

## 5. The steps

One agent each. Test commands run from `army/`. Every new test uses `test/helpers.mjs#sandbox` or a temp folder, never the real `runs/`.

| Step | What | Files | Done when | After |
|---|---|---|---|---|
| **O1** | **Under way as `g-leak`: the change is on disk.** The tests stop using the real runs folder: one leaked into it, three needed runs that are in it | `dashboard/test/office-ceo.test.js`, `test/mcp.test.js`, `test/company.test.js`, `test/scratch-dev.test.js` | In a scratch copy with an empty `runs/`, all four files pass and `ls runs \| wc -l` still prints 0. Before the change three of them failed and the first left 3 folders | none |
| **O2** | One place in the program decides which folder is meant. Nothing else changes | `bin/org-lib.mjs` **(new)**, `bin/army.mjs`, `bin/supervisor-lib.mjs`, `bin/supervise.mjs`, `bin/supervisor-loop.mjs`, `bin/supervisor.mjs`, `test/org-paths.test.js` **(new)** | `grep -lE "'runs'" bin/*.mjs` prints only `bin/org-lib.mjs`. With no `orgs.json` the whole suite passes and no older test file changed, by checksum before and after. The new test: with two offices, a run is found in its own office's folder | s-stale, s-lessons, s-repeat-1, s-repeat-2, s-repeat-3, S21 |
| **O3** | The refusal. `army org --add` and `army org --list`. Every command says `--org`, and a run in another office does not exist for it. `army org --add` creates `orgs.json`, which switches the refusals on, so it is never run live before O15 | `bin/army.mjs`, `bin/org-lib.mjs`, `test/org-refusals.test.js` **(new)** | The new test takes the commands from the program's own table, not from a typed list, and covers each one that accepts `--run` or names a conversation. In the right office each works as before. With the wrong office, or none, each exits 1 with the words used for a run that does not exist, no file of the other office changes by checksum, and one line is added to `orgs/refused.ndjson`. `run:list` and `stale` show one office. Once `orgs.json` exists, `run:new` without `--org` is refused and the refusal names the offices. A run in the old `runs/` still answers without `--org` | O2, S12 |
| **O4** | **Waits for question 4.** People belong to one office. If he wants one shared manager and assistant, those two are a named exception, and the only one | `bin/army.mjs`, `bin/catalogue-check.mjs`, `test/org-people.test.js` **(new)** | The new test: hiring in office X works and writes only X's `company.json`; hiring Y's person into X exits 1; 20 hires across two offices give 20 different ids; the "too many people" refusal counts all offices and names no run of another | O3 |
| **O5** | Lessons stay in the office where they were taught, unless marked for every office | `bin/army.mjs`, `test/org-lessons.test.js` **(new)** | The new test: a lesson taught in Y shows in `army resume` for that job in Y and not in X; with `--every-org` it shows in both; every lesson already in `roles/` still shows in both | O4 |
| **O6** | Standing projects, and client teams kept apart | `bin/army.mjs`, `bin/org-lib.mjs`, `test/org-projects.test.js` **(new)** | The new test: `army project --add` makes one, and two runs can belong to it; in an office marked `apart`, a command for project A that names a run of project B is refused like another office's run; in an office not marked, it works | O5 |
| **O7** | Each office's supervisor sees and writes only its own | `bin/supervisor-lib.mjs`, `bin/supervisor-loop.mjs`, `bin/supervise.mjs`, `test/org-supervisor.test.js` **(new)** | The new test: the same fault in one run of X and one of Y is no repeat, and in two runs of X it is; X's daily page has no run id of Y; a command in X starts no watcher in Y; the supervisor still cannot write outside its two allowed places | O3 |
| **O8** | The MCP server is started for one office | `mcp/server.mjs`, `mcp/README.md`, `test/mcp-org.test.js` **(new)** | The new test: started for X, every tool that takes a run is refused on Y's run and works on X's; the run list has X only; no tool has an argument that changes the office | O3 |
| **O9** | **Best after question 5:** a wall makes O9 to O12 useless. The dashboard's feed is for one office, with a count of what waits in each | `dashboard/lib/orgs.ts` **(new)**, `dashboard/lib/state.ts`, `dashboard/lib/types.ts`, `dashboard/app/api/state/route.ts`, `dashboard/app/api/stream/route.ts`, `dashboard/app/api/orgs/route.ts` **(new)**, `dashboard/scripts/scratch-dev.mjs`, `dashboard/test/org-feed.test.ts` **(new)** | The new test: the feed for X has no id, name or message of Y anywhere in its text; the office list gives a name and a number for each and nothing more; with no `orgs.json` the feed equals today's. A scratch dashboard pointed at `orgs/` is refused, as it is for `runs/` | O2, S9 |
| **O10** | Every other page that reads asks for one office | `dashboard/app/api/activity/route.ts`, `dashboard/app/api/agent/route.ts`, `dashboard/app/api/capabilities/route.ts`, `dashboard/app/api/company/route.ts`, `dashboard/app/api/costs/route.ts`, `dashboard/app/api/flags/route.ts`, `dashboard/app/api/observe/flags/route.ts`, `dashboard/app/api/roles/route.ts`, `dashboard/app/api/roles/cards/route.ts`, `dashboard/app/api/staffing/route.ts`, `dashboard/components/staffing/save.ts`, `dashboard/test/org-read.test.ts` **(new)** | The new test finds the read routes by listing `dashboard/app/api`, so a new one cannot be missed. Each answers 404 for office X with Y's run id. The staffing averages use X's runs only | O3, O4, O5, O7, O9, S7 |
| **O11** | An order, approval, pause, hire, call or conversation reaches only the office on the screen | `dashboard/app/api/msg/route.ts`, `dashboard/app/api/answer/route.ts`, `dashboard/app/api/control/route.ts`, `dashboard/app/api/hire/route.ts` (made by S7), `dashboard/app/api/thread/route.ts` (made by S9), `dashboard/app/api/call/route.ts` (made by S13), `dashboard/test/org-write.test.ts` **(new)** | The new test: each route works for its own office; with X and Y's run id each answers 404, and no file of Y changes by checksum | O9, S13, S19 |
| **O12** | Choose the office first, then the project, then the run | `dashboard/components/shell/OrgPicker.tsx` **(new)**, `dashboard/components/shell/ShellContext.tsx`, `dashboard/components/shell/Shell.tsx`, `dashboard/components/shell/pickRun.ts`, `dashboard/lib/useSnapshot.ts`, `dashboard/app/(shell)/shell.css`, `dashboard/test/org-picker-browser.mjs` **(new)** | By headless clicks on a scratch copy: four offices are offered with their counts; choosing X shows only X's people in the list and in the 3D office; an approval opened in Y raises Y's count while X is on the screen; a link to Y's run opened in X says it is not in this office; the count of refused tries is shown | O10, O11 |
| **O13** | **Waits for his yes, question 7,** because the `myarmy` skill is his and outside `army/`. The standing orders and the skill say `--org`, and shared documents carry no client detail. If he says no, the two files inside `army/` are still done | `docs/PROTOCOL.md`, `README.md`, `~/.claude/skills-library/myarmy/SKILL.md`, `test/org-orders.test.js` **(new)** | The new test finds every example command with `--run` in the three files, or in two if question 7 is no, and fails on one without `--org`. The filled-in commands of section 2 of the orders run as written in a sandbox office | O6, S17 |
| **O14** | Somebody who built none of it tries every route in section 3 | `test/org-crossing.test.js` **(new)**, `dashboard/test/org-crossing.test.ts` **(new)** | One case for each of rows 1 to 23, named by its number: 23 cases, all refused. The cases for rows 1 to 22, run on a copy of the program from before O2, are not refused, which proves the cases can fail. Rows 24 to 29 are listed as open, each with the command that still works | O5, O6, O7, O8, O10, O11 |
| **O15** | **Waits for questions 1 and 3.** Open the four offices. If question 4 is yes, a manager and an assistant are hired into an office with its first run, by the ordinary `army hire` | `orgs.json` **(new)**, `orgs/nexxorex/company.json` **(new)**, `orgs/ecomsixx/company.json` **(new)**, `orgs/work/company.json` **(new)**, `orgs/clients/company.json` **(new)**, `.gitignore` | `army org --list` prints four offices with the names he gave, and Clients is marked apart. `army company --list --org` on the office from question 3 prints the 12 present employees with the same ids, and nobody on each of the others. `git check-ignore orgs/clients/company.json` prints the path | O12, O13, O14 |
| **O16** | The mover. It shows what it would do, and does nothing without `--go` | `bin/org-move.mjs` **(new)**, `scripts/roles-check.mjs`, `test/org-move.test.js` **(new)** | The new test: without `--go` no file changes; a run that is not `done` or `stopped` is refused; a folder with no office named is refused; after a move every file matches by checksum, the old place is gone, and `orgs/moved.json` names both; a copy broken on purpose leaves the original in place; a role page whose source has moved is not a problem to the role checker, and one whose source is gone still is; a brief in `runs-briefs/` goes with the run it names | O2 |
| **O17** | **Hard gate: destructive. Waits for questions 2 and 6.** Move the real work, delete the leftovers | `runs/`, `runs-briefs/`, `orgs/`, `orgs/moved.json` **(new)** | Not to be started without his typed approval of the printed list. Then `ls runs-briefs` prints nothing, `ls runs` prints only folders whose phase is not `done` or `stopped`, and every moved run opens on the dashboard in its office. The list is made again that day, because folders will have appeared | O1, O15, O16 |
| **O18** | **Optional, needs his yes: it changes Claude settings.** Refuse the other offices' folders in each office's own window | `orgs/nexxorex/.claude/settings.json` **(new)**, `orgs/ecomsixx/.claude/settings.json` **(new)**, `orgs/work/.claude/settings.json` **(new)**, `orgs/clients/.claude/settings.json` **(new)**, `docs/ORG-WALL.md` **(new)** | Measured first, in a scratch project: the file has a row each for the reading tool, `cat`, `node -e` and a subagent, with the command, and "refused" or "still opens". Nothing in it is called a wall | O15 |

`orgs/work` is a stand-in for the office of question 1. Its folder takes the id he picks.

### What can run side by side

| Wave | Together |
|---|---|
| 1 | O1 |
| 2 | O2 |
| 3 | O3, O16 |
| 4 | O4, O7, O8, O9 |
| 5 | O5 |
| 6 | O6, O10, O11 |
| 7 | O12, O13, O14 |
| 8 | O15 |
| 9 | O17 |
| On his yes | O18 |

A wave starts when everything in the "After" column of its steps is done, the S-steps included.

### How it fits with work already planned

Three queues want `bin/army.mjs`. Only one step may hold it at a time, in this order:

1. **This run's open tasks:** `s-stale`, `s-lessons`, `s-repeat-1`, `s-repeat-2`, `s-repeat-3`, all owned by `staff-cli`. `s-nag` is done. Their scope also takes `bin/supervisor-lib.mjs` and `bin/supervise.mjs`, and any older test whose expected result must change.
2. **S21**, from the conversation plan. S2 and S5 are done, as `s-ids` and `s-hire`.
3. **O2.** It goes before S8 on purpose. S8 makes a store for conversations outside any run; if O2 is there first, S8 asks it for the folder and nothing has to be moved later. This puts one step in front of the conversation work. The head ruled for it on 30 December, and S8's row in that plan names O2.
4. **S8, S11, S12.**
5. **O3, O4, O5, O6.** The offices wait here for the conversation, because he called it the thing he wants most.

Other shared files, and what keeps them apart:

| File | Conversation plan | This plan |
|---|---|---|
| `dashboard/lib/state.ts`, `dashboard/lib/types.ts` | S9 | O9, after S9 |
| `dashboard/components/staffing/save.ts` | S7 | O10, after S7 |
| The routes that write | S19 changes them all; S7, S9 and S13 make three | O11, after S13 and S19 |
| `docs/PROTOCOL.md` | S17 | O13, after S17 |

One request to that plan: S8 should take its folder from `bin/org-lib.mjs`.

**Gates and yeses.** O17 is the only hard gate (`destructive`).

| Step | Waits for |
|---|---|
| O4 | Question 4 |
| O9 | Question 5, best answered first |
| O13 | His yes on the `myarmy` skill, question 7 |
| O15 | Questions 1 and 3, and his yes to restart the dashboard on port 7777 |
| O17 | Questions 2 and 6, and his typed approval of the list |
| O18 | His yes on Claude settings |

O1, O2, O3, O5 to O8, O10 to O12, O14 and O16 wait for no answer of their own. Nothing he sees changes before the restart, because without `orgs.json` everything behaves as today.

## 6. Every sentence of his order

His order is one long sentence, in `docs/AUDIT-2026-12-30.md` under "Wave 8". It is split here at each thing he asks for.

| # | He said | Answered by |
|---|---|---|
| 1 | "amar poti company jonno ami alada office rakte pari": a separate office for each company | O2 and O3 make it possible, O15 opens them, O12 shows them |
| 2 | "like organization nexxorex jonno akta": one for Nexxorex | O15. Its one clear run moves at O17 |
| 3 | "ecomsixx jonno akta": one for Ecomsixx | O15. It starts with no work: no run on record is its own |
| 4 | "ba jekane kaj kori tar jonno akta": one for where I work | O15, once question 1 gives the name. Question 2 decides whether three runs go there |
| 5 | "amar baki all client jonno akta": one for all remaining clients | O15. O6 makes each client a project and keeps them apart |
| 6 | "okane sudu oii gola niye kaj hbe": there, only those are worked on | O3 to O11, and O14 proves it. Not covered: rows 24 to 29 of section 3, because every agent shares one login. Question 5 |

The register repeats it as "each seeing only its own" (`docs/RAFIUL-REQUESTS.md`, last row of section B). That is line 6.

The audit adds five things to the same wave:

| The audit asks for | Answered by |
|---|---|
| An organization id, and a staff list for each | O3, O4 |
| Standing employees whose ids last | The ids exist since today (`s-ids`, done). O4 keeps them inside one office |
| Standing projects with their own people | O6 |
| The dashboard picks the office, then the project, then the run | O12 |
| A refusal, not a filter on a page | O3 for the program, O9 to O11 on the dashboard's own server and not only on the page |
