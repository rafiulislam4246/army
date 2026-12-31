# Army

Run a project with an agent team instead of one agent, and watch it happen.

A run has a chain of command: a commander (the Claude session talking to Rafiul), a
manager owning sequencing, a technical head per workstream who reruns every check, and
staff doing the work. Nothing reaches Rafiul that someone has not verified by running
the command themselves.

---

## How the pieces fit

Three parts, one shared source of truth on disk.

```
  myarmy skill  ──drives──┐
  (plans, spawns,         │
   routes, reports)       ▼
                    bin/army.mjs  ──writes──►  runs/<runId>/*.json
  agents (subagents) ─────┘                         │
                                                    │ reads
                              dashboard/  ◄─────────┘
                              (Next.js, :7777)  ──writes──► control, approvals, messages
```

- **`bin/army.mjs`** — the state CLI. Zero dependencies. Every agent writes its status,
  logs, reports and questions through it. Agents never touch the JSON directly.
- **`dashboard/`** — a Next.js app on port 7777. Reads the run state live. Rafiul
  approves, toggles autopilot, pauses, and sends questions or orders to a named agent
  from here.
- **The `myarmy` skill** — at `~/.claude/skills-library/myarmy/SKILL.md`. Drives both:
  researches the work, designs the org, prices the headcount, asks, then spawns and
  runs the team.

The dashboard writes only three things — `control.json`, answers into `approvals.json`,
and messages into `messages.json`. Everything else flows one way: CLI writes, dashboard
reads.

---

## Two sessions: plan, then run

A run is split across two Claude sessions, and the skill branches on its argument.

| | Where | Command | Does |
|---|---|---|---|
| **Plan** | the IDE, where the conversation is | `/myarmy`, or `/myarmy <brief or path>` | Researches the work, designs the org, asks the headcount, writes `BRIEF.md`, prints one command. Spawns nothing. |
| **Run** | a terminal | `/myarmy run <runId>` | Reads `BRIEF.md`, spawns the team, executes, reports. Plans nothing. |

The IDE adds its own approval layer on top of Claude Code, so it prompts on every tool
call whatever the permission settings say. A terminal session honours those settings
and runs quietly. Planning is a conversation and belongs in the IDE; execution is not,
and belongs where it will not interrupt.

Plan mode ends by printing the command to paste:

```bash
cd /Users/rafiulislam/Work/n8n && claude --permission-mode bypassPermissions "/myarmy run <runId>"
```

`bypassPermissions` silences the harness asking about tool calls. It does not touch the
hard gates below — those live in the state file and hold regardless.

`runs/<runId>/BRIEF.md` is the whole handoff. The terminal session has no memory of the
planning conversation, so the brief carries the objective, what recon found, the
toolchain, the roster tree, the task table, the decisions already settled, and the gates
to expect.

---

## Start it

```bash
cd /Users/rafiulislam/Work/n8n/army/dashboard
npm install        # first time only
npm run dev        # http://localhost:7777
```

It listens on `127.0.0.1` only, so nobody else on the wifi can open it. Always start it
with `npm run dev` or `npm start`. A bare `next dev` listens on every interface, and so
does `-H 0.0.0.0`. Never use either: anyone on the network could then answer an approval.
A Host check in `dashboard/middleware.ts` is the second layer. It refuses any request
whose Host is not `localhost` or `127.0.0.1`. That stops DNS rebinding from a page in
your browser, and it refuses a LAN visitor even if the bind is lost. There is no login.
Do not expose this port through a tunnel or a proxy until M13's auth exists
(`docs/engineering/002-army-command-center/architecture.md`, section 12).

The skill starts it for you if it is not already up. To do it by hand, the commands
above. Then invoke the skill — `/myarmy` or "run a team on this project" — and it opens
the run and tells you the URL.

Check whether it is already up:

```bash
lsof -ti tcp:7777
```

### Org chart

The whole chain of command for a run, as one tree of cards, for a second screen:

```
http://localhost:7777/chart?run=<runId>
```

Rafiul at the top, then the commander, the manager, the technical heads, and staff and
QA under their own head. Each card shows a state word in a coloured pill, the office
person at their desk in the pose of their live state, the ETA line and the model; an
escalated card carries a red border. The old radial "command wall" was removed in run 3
(29 Dec 2026); `/wall` now redirects here.

---

## Runs on disk

One directory per run, under `runs/`, named `YYYY-MM-DD-<project-slug>`.

| File | Written by | Holds |
|---|---|---|
| `army.json` | CLI | The run: project, root, mode, phase, objective, estimate, the agent roster, tasks, stats |
| `control.json` | dashboard, CLI | `autopilot`, `paused`, `stopRequested` |
| `approvals.json` | CLI, dashboard | Every `ask` and its answer |
| `messages.json` | dashboard, CLI | Rafiul's questions and orders to a named agent, and the replies |
| `events.ndjson` | CLI | Append-only activity feed, one JSON object per line |
| `heartbeat.json` | CLI | Last write time, so the dashboard knows the run is alive |

Deleting a run directory deletes the run. Nothing else references it.

### Agent record

Each entry in `army.json.agents`:

| Field | Meaning |
|---|---|
| `id` | Stable handle used in every command |
| `name`, `title` | What the dashboard shows |
| `role` | `commander` · `manager` · `tech-head` · `staff` · `qa` |
| `reportsTo` | The `id` this agent reports to |
| `skills`, `tools` | What it loads and needs |
| `state` | `idle` · `working` · `verifying` · `blocked` · `waiting` · `done` · `failed` |
| `task`, `note` | What it is doing now, and any caveat |
| `etaMinutes`, `etaAt` | Drives the countdown on the dashboard |
| `startedAt`, `lastBeat` | First `working` filing, and the last write of any kind |
| `reports` | Every report filed, with evidence and the verdict on it |
| `counts` | `done` and `failed` tallies |

---

## CLI

```bash
node /Users/rafiulislam/Work/n8n/army/bin/army.mjs <command> [flags]
```

`node bin/army.mjs help` prints the canonical list.

### Run

| Command | Flags | Does |
|---|---|---|
| `run:new` | `--name "<project>"` · `--root <path>` · `--mode new\|existing` · `--objective "..."` | Opens a run. **Prints the run id on stdout** — capture it. `--root` defaults to cwd. |
| `run:list` | | Every run as JSON, newest first |
| `phase` | `<name>` positional · `--run <id>` | Sets the phase: `intake` `recon` `design` `awaiting-go` `running` `verify` `report` `done` `stopped` |
| `plan` | `--run <id>` · `--file <plan.json>` · `--objective "..."` | Loads objective, estimate, roster and tasks |
| `state` | `--run <id>` | The whole run as one JSON blob |
| `done` | `--run <id>` · `--msg "..."` | Phase to `done`, marks every non-failed agent done |

### Roster

| Command | Flags | Does |
|---|---|---|
| `hire` | `--run <id>` · `--id <agentId>` · `--name "..."` · `--role <role>` · `--title "..."` · `--reports-to <agentId>` · `--skills a,b` · `--tools a,b` | Adds one new agent. Refused for an id already on the run, and on a run that is done or stopped |
| `status` | `--run <id>` · `--agent <id>` · `--state <state>` · `--task "..."` · `--note "..."` · `--eta <minutes>` | Where an agent is and when it lands |
| `task` | `--run <id>` · `--id <taskId>` · `--title "..."` · `--owner <agentId>` · `--state todo\|doing\|review\|done\|blocked` · `--evidence "..."` | Creates or moves a task |
| `log` | `--run <id>` · `--agent <id>` · `--level info\|ok\|warn\|fail` · `--msg "..."` | One line into the activity feed |

### Chain of command

| Command | Flags | Does |
|---|---|---|
| `report` | `--run <id>` · `--agent <id>` · `--to <agentId>` · `--summary "..."` · `--evidence "..."` | Files work upward. `--to` defaults to the agent's `reportsTo`. |
| `verdict` | `--run <id>` · `--agent <id>` · `--verdict accepted\|rejected` · `--by <agentId>` · `--reason "..."` | Rules on that agent's **most recent** report |

### Decisions and approvals

| Command | Flags | Does |
|---|---|---|
| `ask` | `--run <id>` · `--agent <id>` · `--question "..."` · `--detail "..."` · `--options "A\|B"` · `--tags deploy,paid-api` · `--risk high` | Files a question. **Prints the ask id.** Options default to `Approve\|Reject`. |
| `ask:wait` | `--run <id>` · `--id <askId>` · `--timeout <seconds>` | Blocks until answered. Prints the answer, or `TIMEOUT` and exits 2. Default timeout 1800s. |
| `answer` | `--run <id>` · `--id <askId>` · `--answer "..."` · `--by rafiul` | Answers from the CLI side |

### Rafiul's channel

| Command | Flags | Does |
|---|---|---|
| `msg` | `--run <id>` · `--to <agentId>` · `--question "..."` · `--kind question\|order` | Sends to a named agent. **Prints the message id.** The dashboard writes these. |
| `inbox` | `--run <id>` · `--agent <id>` | That agent's open items as JSON; `[]` when clear |
| `reply` | `--run <id>` · `--id <msgId>` · `--answer "..."` | Answers one item and closes it |

### Control

| Command | Flags | Does |
|---|---|---|
| `control` | `--run <id>` · `--autopilot true\|false` · `--paused true\|false` · `--stop true\|false` | Sets the flags, prints the result |
| `gate` | `--run <id>` | Prints `STOP`, `PAUSED`, `AUTOPILOT` or `MANUAL` |

---

## Autopilot, and what it never covers

With autopilot on, a **non-risky** `ask` is answered automatically with its **first
option**. So order the options with the safest first, always.

These always wait for Rafiul's typed approval, autopilot or not:

deploys · pushes and PRs · paid API calls · SMS, email, or any message to a client or
third party · anything destructive · anything that spends money

The CLI holds them by tag. Any of `deploy`, `push`, `paid-api`, `sms`, `email`,
`destructive`, `money`, `client` — or `--risk high` — marks the request risky and it
waits regardless of autopilot. Agents are told to tag such requests in
[docs/PROTOCOL.md](docs/PROTOCOL.md).

---

## Two traps

**`plan --file` replaces the entire agents array.** Load the plan once, before anyone
starts. Running it again mid-run wipes every agent's live state, task and ETA. Add a
late joiner with `hire`.

**`hire` never touches an agent that is already there.** Hiring an id that is on the run is
refused and nothing changes. Use `status` to move an agent along and `model` to change its
model.

---

## Files

| Path | What |
|---|---|
| `bin/army.mjs` | The state CLI |
| `dashboard/` | Next.js dashboard, port 7777 |
| `docs/PROTOCOL.md` | Standing orders pasted into every subagent prompt |
| `docs/ORG-PATTERNS.md` | The five team shapes, the standing roles every run carries, and the coordination ceiling |
| `docs/DECISION-MODEL.md` | Who decides what, and which actions can never be undone from inside |
| `docs/ROLE-STANDARD.md` | What a researched role doc must contain |
| `docs/ROLE-CATALOGUE.md` | Every designation, by department, with its source |
| `docs/RAFIUL-REQUESTS.md` | Everything Rafiul asked for, with its status. Read it at the start of every session |
| `docs/MISTAKES.md` | What went wrong, and what now prevents it |
| `docs/AUDIT-2026-12-30.md` | Why work comes back, measured, and the plan to fix it |
| `docs/ROADMAP.md` | Where the system stands and what is left |
| `docs/ARCHITECTURE-GAPS.md` | The gaps the mistakes point at |
| `docs/ARCHITECTURE-LIVENESS.md` | How a run stalls on an agent that is gone, and the fixes |
| `docs/SCRATCH-DASHBOARD.md` | How to run a test dashboard without breaking the real one |
| `docs/NEXXOREX-TOKENS.md` | The design tokens the dashboard uses |
| `runs/` | One directory per run |
| `~/.claude/skills-library/myarmy/SKILL.md` | The skill that drives all of it |
