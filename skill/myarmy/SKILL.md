---
name: myarmy
description: "Run a project with a real agent team instead of one agent. Two halves. Planning (`/myarmy`, `/myarmy <brief>`, `/myarmy <project path>`) reads a brief or an existing codebase, researches the work, designs a chain of command (manager, technical heads, staff, QA), prices the headcount against wall-clock time, asks how many agents to field, writes a self-contained BRIEF.md, and hands back one terminal command. Execution (`/myarmy run <runId>`) reads that brief and runs the team as subagents reporting up the chain with evidence at every step, with the Army dashboard as the only place it asks for a decision. Triggers on: myarmy, /myarmy, myarmy run, team banaw, agent team, run a team on this, build this with a team, project ta team diye koro, koijon agent lagbe, army run koro."
user_invocable: true
---

# myarmy

One agent on a large project is a bottleneck with good intentions. A flat swarm of
agents is worse: nobody verifies, everybody reports success, and the failures surface
after Rafiul has already acted on them.

This skill builds an org instead. One commander talking to Rafiul, a manager owning
sequencing, a technical head per workstream who reruns every check before anything
goes up, and staff doing the work. Nothing reaches Rafiul that has not been verified
by someone who ran the command themselves.

---

## Which mode am I in

**Read this before anything else.** This skill has two modes and they share almost no
behaviour. Branch on the argument, now.

| The argument | Mode | Phases | What it does |
|---|---|---|---|
| starts with `run` — `/myarmy run <runId>` | **Run mode** | 7–11 | Reads `BRIEF.md` off disk, spawns the team, executes, reports. **Plans nothing.** |
| anything else, or nothing — `/myarmy`, `/myarmy <brief>`, `/myarmy <path>`, any Banglish trigger | **Plan mode** | 1–6 | Researches, designs the org, asks the headcount, writes the brief, prints one command. **Spawns nothing.** |

The split exists for a practical reason. Rafiul works in the Antigravity IDE, whose own
approval layer prompts on every tool call whatever his permission settings say — they
are already `bypassPermissions` at both global and project level, so there is nothing
left to loosen there. A terminal session honours those settings and runs quietly. So he
plans here, where the conversation is, and runs there, where it will not interrupt him,
with the dashboard as the only thing that asks him for a decision.

**Never spawn an agent in plan mode. Never re-plan in run mode.** Those are the two
ways this goes wrong.

If the argument is `run` with no run id, list the candidates and pick:

```bash
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs run:list
```

One run at phase `awaiting-go` — use it. Several — ask through `AskUserQuestion`. None —
say so, and offer to plan one.

---

## Paths and constants

```
army root        /Users/rafiulislam/Work/n8n/army
the CLI          node /Users/rafiulislam/Work/n8n/army/bin/army.mjs
runs             /Users/rafiulislam/Work/n8n/army/runs/<RUN_ID>/
dashboard        http://localhost:7777
```

**Nothing carries between commands. Spell out the CLI path and the run id, every
time.** Each Bash call runs in its own shell, so a variable or function set in one call
is simply gone by the next. A `CLI=` shortcut defined earlier expands to nothing later;
so does a `RUN_ID=` set three steps ago, which silently becomes `--run ""` and either
fails or hits the wrong run. On top of that, Rafiul's shell is zsh, which does not
word-split an unquoted expansion, so `$CLI run:new` would try to exec one file named
`node /Users/.../army.mjs` even within a single call.

So every command below carries the full path and a literal run id:

```bash
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs status --run 2026-12-28-example \
  --agent th-api --state working
```

Where a block is a template rather than a line you can run, it uses `<RUN_ID>` as an
obvious placeholder — substitute the real id before running it. **Never leave a
`$VARIABLE` that something earlier was supposed to have set.**

The one safe exception is a variable set and used inside a *single* command, because
that is one shell. Keep any such line whole; splitting it in two breaks it.

---
---

# PLAN MODE — phases 1 to 6

Ends with a brief on disk and one command on screen. No agent runs here.

---

## 1. Boot the command room

The dashboard is not optional. It is how Rafiul watches, approves, and gives orders
mid-run.

```bash
lsof -ti tcp:7777
```

If nothing is listening, start it in the background and wait for its ready line:

```bash
cd /Users/rafiulislam/Work/n8n/army/dashboard && npm run dev
```

If `dashboard/node_modules` does not exist, run `npm install` there first.

Open the run:

```bash
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs run:new \
  --name "<project>" --root "<abs path to project>" --mode new|existing
```

It prints the run id, like `2026-12-28-vercel-status-cli`. **Read it off stdout and
paste it literally into every command from here on.** Do not assign it to a variable —
the next command runs in a different shell and would see nothing.

`--mode new` for a brief with no code yet, `existing` for a codebase already on disk.
`--root` defaults to the current directory, so pass it explicitly.

Then tell him the URLs in **two lines**, and nothing else yet:

> Command room is open: http://localhost:7777 — run `<RUN_ID>`
> Org chart: http://localhost:7777/chart?run=<RUN_ID> — the whole chain as one tree of cards, to leave open on a second screen while the run goes

---

## 2. Intake

Produce one paragraph: what is being built, for whom, and what "done" means. Nothing
else happens until that paragraph exists.

**Existing codebase** — read it before you theorise:

- `README.md` and any docs directory
- the package manifest (`package.json`, `pyproject.toml`, `go.mod`, whatever it is)
- the directory shape, two levels deep
- `git log --oneline -30` if it is a repo
- `.forge/` and `.continuum/` state if present — these carry the project's own
  engineering process and current workstream, and contradicting them wastes a run
- any `CLAUDE.md` in or above the project root

**A brief** — read the brief, and read whatever it references.

Record it:

```bash
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs plan --run <RUN_ID> --objective "<the paragraph>"
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs phase recon --run <RUN_ID>
```

If the objective is genuinely unclear after reading — not merely underspecified, but
ambiguous in a way that changes the team — ask through `AskUserQuestion` **once**, with
concrete options. Not three rounds of clarification. Underspecified is normal; make a
call, state the assumption in the objective, and let him correct it at the go/no-go.

**Write down what you learn as you go.** Phase 6 needs all of it, and a fresh session
will have none of this conversation.

---

## 3. Recon

Research the real shape of this work before inventing roles. A team designed from a
guess staffs the wrong problem.

**Skills.** Read `~/.claude/skills-library/INDEX.md` — 100+ skills, none auto-load, and
the session also lists installed skills. Decide which skills each role loads, by name.
A staff agent told to "use the right skill" uses none. Note the house rules that bind
regardless: `forge` for gated engineering process, `ui-ux-pro-max` and `unslop` for any
UI, `mobile-responsive` before any UI claim.

**Prior art.** If this kind of work has been done in this workspace before, find it and
read it. Repeating a solved problem with five agents is the most expensive way to be
wrong.

**The surface the work integrates with.** This is the part that gets skipped, and
skipping it is how a staff agent spends its first hour rediscovering what planning was
supposed to hand it. Whatever the work actually touches, learn it now and write the
findings into the brief:

| If the work touches | Establish |
|---|---|
| An HTTP API | the base URL, the exact endpoints, the auth header shape, pagination, rate limits, the error shape |
| A file format | the schema, required fields, how it is validated, a real sample |
| A database | the tables in scope, the columns, what is indexed, what cannot change |
| A CLI or service | the exact invocation, the flags, the exit codes, what it writes where |
| A UI | the components that exist, the design tokens, the routes, the breakpoints |

Verify against the source — the vendor's docs, the actual schema file, the real
response — not from memory. A remembered endpoint that has since moved costs more than
the lookup. If a task in your plan says "paginate past 100 projects", the brief must
already say how that API paginates.

**The laptop.** Check what the work needs that may not be here, and split it into two
lists with the exact command for each:

| | |
|---|---|
| Already here | verified present — say how you checked |
| Must be installed | the exact install command, and who runs it |

Check, do not assume: CLIs (`which <tool>`), language runtimes and versions, browser
drivers (Playwright/Chromium), fonts, local models, and API keys. **Never assume a paid
API is available** — if the work needs one, it is an approval gate in phase 5, not a
line item.

---

## 4. Design the org

Read `/Users/rafiulislam/Work/n8n/army/docs/ORG-PATTERNS.md` and pick the smallest
shape that fits. Do not invent a new shape.

The tiers:

- **Commander** — the session that runs the team. Rafiul's single point of contact.
  Not a spawned agent.
- **Manager** — owns scope and sequencing. Appears at two or more parallel workstreams,
  not before.
- **Technical head** — one per workstream. Reviews and verifies before anything goes up.
- **Staff** — do the work, under a technical head.
- **QA** — only when there is a surface worth attacking independently (a page, an
  endpoint, an auth flow, anything touching money or client data). Reports to the
  manager, never to the technical head who built the thing.

**The four rules that make this work.** Write them into the plan, not just your head:

1. A staff agent never reports to Rafiul directly.
2. A technical head never verifies by reading a claim. They run the command and read
   the output themselves.
3. The manager accepts no workstream without evidence on record.
4. The commander is the only one who speaks to Rafiul.

**Size each tier from the work:**

- Parallel workstreams decide the number of technical heads.
- The count of genuinely independent tasks decides the staff under each head.
- Two staff on one file is one staff and an argument. Split by file boundary, not by
  task count.

**The ceiling is about 8 concurrent agents.** Past that, verification serialises, file
collisions become routine, and the commander spends more time coordinating than the
agents save. When the work needs more, **queue a second wave** rather than widening.

### Pick a model for each agent

Every agent carries a model. Recommend one **per agent, from the work it does** — not
from its role. A staff agent renaming a symbol across forty files and a staff agent
designing a data model are not the same job and should not get the same model.

| Model | What it buys |
|---|---|
| `haiku` | Cheapest and fastest. Mechanical, well-specified work with an obvious right answer |
| `sonnet` | The balanced middle. Most implementation work sits here |
| `opus` | The most capable and the most expensive. Design, verification, anything subtle |
| `fable` | The other option, when the work suits it |

Defaults if you say nothing: `opus` for commander, technical head and QA, `sonnet` for
manager and staff. They are a starting point, not an answer.

**Two rules, because these are the ones that actually cost something:**

1. **The verifier is never weaker than the builder.** A technical head reviewing `opus`
   work on `haiku` is theatre — it will accept what it cannot evaluate. If a staff agent
   is on `opus`, the head above it is too.
2. **Headcount multiplies the model.** Five agents on `opus` is a different bill from
   five on `sonnet`. Say that next to the headcount question, before the run, not after.

Give one clause of reasoning per agent, so he can argue with it:

- *`th-api` on opus — it reruns every check and is the last gate before the manager*
- *`staff-routes` on sonnet — handlers against a spec that is already written*
- *`staff-rename` on haiku — a mechanical rename with a grep to prove it*

---

## 5. Cost the plan and ask

Write the roster to a plan JSON, then load it.

```json
{
  "objective": "one paragraph from phase 2",
  "estimate": { "agents": 5, "wallClockMinutes": 90, "note": "two workstreams, integration last" },
  "agents": [
    {
      "id": "commander",
      "name": "Commander",
      "role": "commander",
      "title": "The terminal session — not a spawned agent",
      "reportsTo": null,
      "model": "opus",
      "skills": [],
      "tasks": ["hold the chain", "report to Rafiul once, at the end"]
    },
    {
      "id": "manager",
      "name": "Manager",
      "role": "manager",
      "title": "Scope and sequencing",
      "reportsTo": "commander",
      "model": "sonnet",
      "skills": ["forge", "planning-and-task-breakdown"],
      "tools": [],
      "tasks": ["sequence the two streams", "accept each stream on evidence"]
    },
    {
      "id": "th-api",
      "name": "API head",
      "role": "tech-head",
      "title": "Technical head, API",
      "reportsTo": "manager",
      "model": "opus",
      "skills": ["test-driven-development", "api-and-interface-design"],
      "tasks": ["review and rerun every API check"]
    },
    {
      "id": "staff-routes",
      "name": "Routes",
      "role": "staff",
      "title": "Route handlers",
      "reportsTo": "th-api",
      "model": "sonnet",
      "skills": ["test-driven-development"],
      "tasks": ["t-routes"]
    }
  ],
  "tasks": [
    { "id": "t-routes", "title": "Write the route handlers with tests", "owner": "staff-routes", "state": "todo" }
  ]
}
```

```bash
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs plan --run <RUN_ID> \
  --file "/tmp/army-plan-<RUN_ID>.json"
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs phase awaiting-go --run <RUN_ID>
```

**The `commander` row is required, and it is never spawned as a subagent.** It stands
for the terminal session itself. Both the dashboard and the Org chart centre the
chart on it, and every top-tier agent hangs off it — leave it out and the manager
points at an id that does not exist, so it renders with no line upward and the chart has
no core. Its `reportsTo` is `null`; nothing else in the roster may be.

`role` must be exactly one of `commander`, `manager`, `tech-head`, `staff`, `qa` — the
CLI rejects anything else, because the chart filters on those five and a near miss like
`tech_head` would hire an agent that works but never appears. `model` must be one of
`opus`, `sonnet`, `haiku`, `fable`, and is also rejected on a typo. Task `state` is
`todo`, `doing`, `review`, `done` or `blocked`.

> **`plan --file` replaces the entire agents array.** Load the plan once, before anyone
> starts. Running it again mid-run wipes every agent's live state, task and ETA. Add a
> late joiner with `hire`, never by re-loading the plan.

**Then show him, and stop.** In the message, before the question:

- the roster as a tree: who reports to whom, and what each one does
- the named skills each role loads
- the recommended model beside each agent, with the one clause of reasoning
- the install list from phase 3, with the commands
- anything that will hit an approval gate (deploys, paid APIs, client messages)

**First question — how many agents to field.** Two or three concrete options, each
stating what that headcount costs in wall-clock time and what gets dropped. Not "how
many do you want" — a real trade:

- *5 agents, about 90 minutes — both streams in parallel, QA on the public page.*
- *3 agents, about 2.5 hours — API first, then UI, no independent QA.*
- *1 agent, about 4 hours — serial, cheapest in tokens, no second pair of eyes.*

**Second question — the models, asked straight after he answers the first.** Show the
roster again with the model beside each name, then put the choice to him. Concrete
options, not an open prompt:

- *Take the recommendation — opus on the two heads and QA, sonnet on the three staff.*
- *Everything on sonnet — cheaper, and the heads review at the same level they build.*
- *Raise the verifiers only — heads and QA to opus, staff stay where they are.*

Say in the question that he can instead just name the agents he wants moved, and that
`model` changes any of them later. **Never silently put an agent on an expensive
model** — the recommendation is a proposal, and he answers it.

If he changes the shape or the models, rewrite the plan JSON and load it again — at
this point no agent has state to lose.

---

## 6. Hand off

Only after he has answered both questions — the headcount and the models.

**The session that reads what you write here is a brand new Claude with no memory of
this conversation.** It cannot ask you what you meant. Everything it needs must be on
the page. This is the step that fails, and it fails by being too short.

Write `/Users/rafiulislam/Work/n8n/army/runs/<RUN_ID>/BRIEF.md` to this shape:

```markdown
# Brief — <project name>

Run id: `<RUN_ID>`
Project root: `<absolute path>`
Mode: new | existing

Headcount — use whichever line is true, and never the first unless he answered:
Agreed with Rafiul on <date>: <N> agents, about <M> minutes.
Chosen by the planning session on <date>, not put to Rafiul: <N> agents, about <M>
minutes, because <reason>.

## Objective

<The full paragraph from phase 2. Not a summary of it. If an assumption was made
because something was underspecified, state the assumption here in full.>

## What is already there

<From recon. The stack and versions. The shape of the codebase — the directories that
matter and what lives in each. The entry points. What already works and must not be
rebuilt. Any .forge or .continuum state and what it says. Any CLAUDE.md rule that binds
this work. Constraints found in the code: a schema that cannot change, an API contract,
a deploy target.>

## Toolchain

| Need | State | Command |
|---|---|---|
| <tool> | already here, verified by `<how>` | — |
| <tool> | must be installed | `<exact command>` |

## Roster

<The tree. Indented, so the shape is visible at a glance.>

commander — the terminal session                               [opus]
└── manager (id: `manager`) — Scope and sequencing             [sonnet]
    ├── th-api (id: `th-api`) — Technical head, API            [opus]
    │   └── staff-routes (id: `staff-routes`) — Route handlers [sonnet]
    └── th-ui (id: `th-ui`) — Technical head, UI               [opus]
        └── staff-pages (id: `staff-pages`) — Pages            [sonnet]

Then one block per agent:

### `<agentId>` — <name>
- Role: <role>, reports to `<agentId>`
- Model: <opus|sonnet|haiku|fable> — spawn this agent with it
- Skills to load, by name: <skill>, <skill>
- Owns tasks: `<taskId>`, `<taskId>`
- Paths in scope: <absolute paths>
- Stay out of: <paths another agent owns>

Rafiul chose these models. They are a settled decision, like the headcount — the run
does not revisit them.

## What gets built, and where

<The file tree of the deliverable, as a contract. Every file an agent is expected to
create, with one line on what lives in it. This is the layout agents build to, so it
cannot be left to be inferred from the proof commands below.>

src/vercel.mjs      the API client — fetch, auth, pagination
src/render.mjs      the table renderer
bin/status.mjs      the entry point, argument parsing, exit code

## How it is invoked

<How Rafiul actually runs the finished thing, end to end. The install step if there is
one, the entry point, the real command with its flags, what it prints, and what each
exit code means. A deliverable nobody can run is not done.>

```
VERCEL_TOKEN=... node bin/status.mjs
VERCEL_TOKEN=... node bin/status.mjs --help
```

## Tasks

| id | title | owner | done when | the command that proves it |
|---|---|---|---|---|
| `t-routes` | Write the route handlers with tests | `staff-routes` | tests green | `npm test -- routes` |

Every "done when" must be something a command can decide. "Prints a note" cannot be
tested; "exits 0 and stdout contains BUILDING" can. If a proof command exercises a
flag or a file, that flag or file belongs to somebody's task in this table — a
requirement that exists only inside someone else's verification step is a requirement
nobody was asked to build.

## Decided, do not reopen

<Every decision Rafiul made during planning, and everything he ruled out. One line
each, with what he chose. A run-mode session that reopens a settled question wastes
the planning entirely.>

## Expect to hit a gate

<Named in advance: which steps will need his approval and why. Deploys, paid APIs,
pushes, client messages.>

## Standing orders

Every subagent prompt carries `/Users/rafiulislam/Work/n8n/army/docs/PROTOCOL.md`
verbatim, with the run id and that agent's id filled in.

## Dashboard

- Command room: http://localhost:7777
- Org chart: http://localhost:7777/chart?run=<RUN_ID>
```

Leave the phase at `awaiting-go`. Run mode moves it to `running`.

**Then print the command, and let it be the last thing on screen.** One short line
above it, then the block. No summary after it, nothing below it.

> Plan is on disk. Run it in a terminal — it will work quietly and ask you for anything
> it needs on the dashboard, not in the terminal.

```bash
cd /Users/rafiulislam/Work/n8n && claude --permission-mode bypassPermissions "/myarmy run <RUN_ID>"
```

Substitute the real run id. Never print the placeholder.

---
---

# RUN MODE — phases 7 to 11

Invoked as `/myarmy run <runId>`, normally from a terminal. The brief is the only
context there is.

---

## 7. Pick up the brief

In this order, before anything else. Take the run id from the argument:

The id is the word after `run` in the invocation. Paste it literally into this and
every command that follows:

```bash
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs state --run <RUN_ID>
```

If the run does not exist, stop and say so. Do not open a new one.

Then read, completely:

1. `/Users/rafiulislam/Work/n8n/army/runs/<RUN_ID>/BRIEF.md`
2. `/Users/rafiulislam/Work/n8n/army/docs/PROTOCOL.md`

**If `BRIEF.md` is missing, stop.** Do not improvise a plan — run mode that silently
re-plans throws away decisions he already made, and he will not know it happened until
the wrong thing is built. Say the run was never planned, and give him this, which opens
a planning session in the IDE against the same project:

> This run has no brief, so it was never planned. Plan it first with `/myarmy` in the
> IDE, pointed at `<projectRoot from state>`, and it will hand back the command to run
> it here.

**Check the phase before spawning anything.** `state` prints it.

| Phase | Do |
|---|---|
| `awaiting-go` | Normal. Go. |
| `running` or `verify` | A session is already on this run, or one died mid-flight. Say which agents are not `done` and ask through the dashboard whether to resume those or stop. Never re-spawn the whole roster over a live run. |
| `done` or `stopped` | Finished. Report what the record says and stop. Do not re-run it. |

Check the dashboard is up, and start it if not:

```bash
lsof -ti tcp:7777 || (cd /Users/rafiulislam/Work/n8n/army/dashboard && npm run dev)
```

Then say one line: the run, the headcount, and the two URLs. Then go.

---

## 8. Deploy

```bash
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs phase running --run <RUN_ID>
```

That is the first state change run mode makes, so the dashboard tells the truth about
which half he is in.

**Create the project root before anything is spawned.** On a `new` run it does not
exist yet, and a subagent launched against a directory that is not there fails in a way
nobody owns. This is the commander's job, not a staff task:

```bash
mkdir -p "<projectRoot from the brief>"
```

On an `existing` run, confirm it is there rather than creating it — if the root in the
brief is missing on an existing run, something is wrong with the brief, so stop and say
so instead of making an empty directory and carrying on.

The plan file already created the roster. Use `hire` only for an agent added after the
plan was loaded:

```bash
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs hire --run <RUN_ID> \
  --id <agentId> --name "<name>" --role <role> --model <model> \
  --title "<title>" --reports-to <agentId> --skills a,b --tools a,b
```

> `hire` on an agent that already exists **resets** `state` to `idle` and clears
> `task`, `note` and `eta` for any flag you omit. Never re-run `hire` on a working
> agent.

Then spawn. Paste `/Users/rafiulislam/Work/n8n/army/docs/PROTOCOL.md` verbatim into
**every** subagent prompt, with `<RUN_ID>` and `<YOUR_ID>` filled in.

Launch all staff and technical heads for a wave **in one message**, so they run
concurrently.

**Pass each agent's model to the Agent tool.** Read it from `army.json` — the roster
holds what Rafiul chose — and set the Agent tool's `model` parameter to that value
(`opus`, `sonnet`, `haiku` or `fable`) on every spawn:

```bash
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs state --run <RUN_ID>
```

Leave `model` out and the subagent falls back to the configured default subagent model,
or to whatever this session is running on — either way it is **not** what he chose, and
nothing warns you. The model comes from the roster, never from the session's own.

A fresh subagent has none of this session's context. Each prompt carries:

1. The protocol file, with the ids filled in.
2. Who they are: `agentId`, role, title, and the id of the agent they report to.
3. The objective paragraph, from the brief.
4. Their tasks, by task id, with what "done" means for each and the command that proves it.
5. The skills they must load, by name.
6. The absolute paths they need — project root, the files in scope, and where not to go.
7. What another agent is handling, so they do not duplicate or collide.

All seven are in `BRIEF.md`, as is the model for the eighth. Copy from it rather than
paraphrasing it.

---

## 9. Run the loop

While work is out, the commander holds three jobs. Do them in a loop, not once.

**Gate, before every decision point:**

```bash
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs gate --run <RUN_ID>
```

| Prints | Do |
|---|---|
| `STOP` | Stop spawning. Let running agents finish or stop them. Report where things stand. |
| `PAUSED` | Hold. Spawn nothing new. Wait, and re-check. |
| `AUTOPILOT` | Safe decisions answer themselves. Hard gates still wait. |
| `MANUAL` | Every decision waits for Rafiul. |

**Inbox, continuously.** Rafiul sends questions and orders from the dashboard:

```bash
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs inbox --run <RUN_ID>
```

Route each item to the named agent. If that agent has already finished, answer it
yourself from the record and close it:

```bash
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs reply --run <RUN_ID> \
  --id <msgId> --answer "<answer>"
```

An item with `kind: "order"` overrides the current plan for its recipient — unless it
collides with a hard gate, in which case reply saying so and file an `ask`. Never leave
an item open; it sits on his screen looking ignored.

**Decisions:**

`ask` prints the ask id, and `ask:wait` needs it. Chain them in **one** command, so the
id survives — split across two calls the second shell sees nothing:

```bash
ASK=$(node /Users/rafiulislam/Work/n8n/army/bin/army.mjs ask --run <RUN_ID> \
  --agent <agentId> --question "<q>" \
  --detail "<what you know>" --options "<safest>|<other>") && \
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs ask:wait --run <RUN_ID> \
  --id "$ASK" --timeout 90
```

That is the safe exception from the top of this file: one command, one shell. If you
ever need the id in a later call, read it off stdout and paste it literally.

Put the safest option first: under autopilot a non-risky question is auto-answered with
the first option.

**`ask:wait` is a short wait, and you re-wait in a loop.** It defaults to 90 seconds and
the CLI caps it at 300, because the Bash tool kills a call at 600 — a longer wait never
reaches the timeout path at all, so instead of a clean `TIMEOUT` the agent gets an
opaque tool error and no idea whether it was approved. Three outcomes, and all three
need handling:

| Exit | Prints | Means | Do |
|---|---|---|---|
| 0 | the answer | Rafiul or autopilot answered | Act on it |
| 2 | `TIMEOUT` | nobody has answered yet | File `status --state waiting` and wait again |
| 1 | `no such ask: <id>` | the question is not in the file | Do **not** proceed — file the ask again, and if it vanishes twice, report it as blocked |

Re-filing `status` on every pass is not bookkeeping — it keeps `lastBeat` fresh, so the
dashboard shows the agent as waiting rather than fading out as if it had died:

Run the loop as one command, with the ask id pasted in literally:

```bash
while :; do
  node /Users/rafiulislam/Work/n8n/army/bin/army.mjs ask:wait \
    --run <RUN_ID> --id <ASK_ID> --timeout 90 && break
  node /Users/rafiulislam/Work/n8n/army/bin/army.mjs status --run <RUN_ID> \
    --agent <agentId> --state waiting --on <ASK_ID> --task "waiting on: <q>"
done
```

Each pass is at most 90 seconds of wall clock, so the whole loop still has to fit
inside the Bash tool's 600-second ceiling — about six passes. If it is still unanswered
when the call ends, that is not a failure to hide: file the agent as `blocked`, say
what it is waiting on, and let the commander decide whether to keep waiting.

Never proceed on an assumption because a wait expired. An unanswered question is
blocked, and blocked is a thing to report, not to work around.

**Ask on the dashboard, never in the terminal.** He is not watching the terminal; that
is the whole point of running here. `AskUserQuestion` in run mode blocks a session
nobody is looking at. Use `ask` + `ask:wait` for every decision.

**Keep ETAs honest.** The dashboard counts down from each agent's `--eta`. When an
agent reports a new estimate, push it through:

```bash
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs status --run <RUN_ID> \
  --agent <agentId> --state working --task "<task>" --eta <minutes>
```

A countdown that expired twenty minutes ago is worse than no countdown, because he
plans around it.

---

## 10. Verify up the chain

```bash
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs phase verify --run <RUN_ID>
```

The path every piece of work takes:

1. **Staff reports** to their technical head, with evidence:

   ```bash
   node /Users/rafiulislam/Work/n8n/army/bin/army.mjs report --run <RUN_ID> \
     --agent <staffId> --summary "<what>" --evidence "<command -> output>"
   ```

2. **The technical head reruns the check themselves** — runs the test, opens the page,
   hits the endpoint, reads the output. Reading the staff agent's claim is not
   verification. Then rules on it:

   ```bash
   node /Users/rafiulislam/Work/n8n/army/bin/army.mjs verdict --run <RUN_ID> \
     --agent <staffId> --verdict accepted --by <headId> \
     --evidence "<the command the head ran -> what it printed>"
   ```

   **The `--evidence` on a verdict is the head's own rerun, never a copy of the staff
   agent's line.** There is a sharp test for this: if the head's evidence string is
   identical to the staff agent's, nothing was verified, it was transcribed — and a
   transcription is exactly the failure this whole chain exists to catch. The two
   strings should differ, because two people ran the command at two different times
   and saw two different outputs.

   The CLI will not accept a report without evidence, will not take a `--by`
   that is not an agent in this run, and will not let an agent rule on its own report.
   Those three refusals are the only thing standing between this system and a chain of
   agents agreeing with each other, so do not work around them: if you cannot produce
   the output of a command you ran yourself, the verdict is `rejected`, not `accepted`.

   A rejection takes `--reason` instead:

   ```bash
   node /Users/rafiulislam/Work/n8n/army/bin/army.mjs verdict --run <RUN_ID> \
     --agent <staffId> --verdict rejected --by <headId> --reason "<what failed>"
   ```

   `verdict` rules on that agent's most recent report, so rule before they file another.
3. **A rejected report goes back to the same staff agent** with what failed. Not to a
   new agent, and not fixed by the head to save time — that hides whether the staff
   agent can do the work.
4. **Only accepted work reaches the manager**, who checks the workstream against the
   objective, not against the task list. A workstream can pass every task and still
   miss the point.
5. **The commander reports to Rafiul once**, at the end — unless he asks sooner from
   the dashboard.

---

## 11. Report and close

```bash
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs phase report --run <RUN_ID>
```

One message, written to be read later on the dashboard rather than live in a terminal:

- **What was built** — in his terms, not in task ids.
- **The evidence for each claim** — the command and what it printed. Every claim.
- **What was not done, and why** — dropped on purpose, blocked, or failed. Say which.
- **What still needs his hand** — approvals held at a gate, installs, decisions.

Then:

```bash
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs done --run <RUN_ID> --msg "<one line>"
```

Leave the dashboard running. He reads the record after the fact.

---

## Hard gates

These never run on autopilot. Even with autopilot on, they wait for Rafiul's typed
approval:

- Deploying anything, anywhere
- Pushing to a remote, force-pushing, opening a PR
- Any paid API call
- Any SMS, email, or message to a client or third party
- Anything destructive: deleting files, branches, tables, records; `rm -rf`; a reset
  that discards work
- Anything that spends money

The CLI enforces this through its `risky` flag. Agents must tag the request so it is
recognised:

```bash
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs ask --run <RUN_ID> \
  --agent <agentId> --question "Deploy to Vercel?" \
  --detail "npm run build -> compiled, 0 errors" --tags deploy
```

Recognised tags: `deploy`, `push`, `paid-api`, `sms`, `email`, `destructive`, `money`,
`client`. Any of them — or `--risk high` — forces a human answer regardless of
autopilot.

**`--permission-mode bypassPermissions` does not touch these.** It silences the
harness asking about tool calls. The hard gates are the army's own, they live in the
state file, and they hold whatever the terminal is doing.

**Never route around a gate.** A blocked approval stays blocked. Do not find another
path to the same effect.

**Evidence or it did not happen.** No agent declares anything done, fixed or working
without a command that ran and output that was read. No past-tense sentence about work
not yet executed.

**Legacy Network client work is out of scope.** Anything touching Dianne, Carl, Glenn,
Riley or Legacy IQ Brain routes to the `legacy-client-reply` skill instead. Do not
staff a team on it.

---

## CLI quick reference

Full table in `/Users/rafiulislam/Work/n8n/army/README.md`. For the canonical list:

```bash
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs help
```

| Command | Use |
|---|---|
| `run:new --name --root --mode` | Open a run; prints the run id |
| `run:list` | Every run as JSON, newest first |
| `plan --run --file --objective` | Load the roster and objective (**replaces agents**) |
| `phase <name> --run` | `intake` `recon` `design` `awaiting-go` `running` `verify` `report` `done` `stopped` |
| `hire --run --id --name --role --model --reports-to --skills` | Add one agent (**resets an existing one**) |
| `model --run --agent --to` | Move one agent to `opus` `sonnet` `haiku` `fable`; a running agent keeps what it was spawned with |
| `status --run --agent --state --task --note --eta` | Where an agent is, and when it lands |
| `task --run --id --title --owner --state --evidence` | Move a task along |
| `log --run --agent --level --msg` | Activity feed |
| `report --run --agent --summary --evidence` | File work upward |
| `verdict --run --agent --verdict --by --evidence` | Rule on the last report; accepting needs `--by` and `--evidence`, and no self-verdicts |
| `ask` / `ask:wait` / `answer` | Decisions and approvals; `ask:wait` defaults to 90s, caps at 300s, re-wait in a loop |
| `inbox` / `reply` | Rafiul's questions and orders |
| `gate --run` | `STOP` `PAUSED` `AUTOPILOT` `MANUAL` |
| `state --run` | Whole run as JSON |
| `done --run --msg` | Close the run |
