# Setup

Clone this on any machine and run a team on your own project. Nothing here is tied to
the laptop it was built on: the CLI and the MCP server find their own root, so the
repo works wherever you put it.

---

## What you are installing

Four pieces that share one source of truth on disk.

```
bin/army.mjs      the CLI. Zero dependencies. Writes runs/<runId>/*.json
dashboard/        Next.js command room on :7777. Reads those files, writes
                  control, approvals and messages back
skill/myarmy/     the skill that plans a run, spawns the team and routes orders
mcp/server.mjs    optional. The same CLI as MCP tools, so a session can drive a
                  run without a Bash call
```

`runs/` is not in this repo. It is your data, and the first `run:new` creates it.

---

## 1. Requirements

| | |
|---|---|
| Node | 22 or newer. Built and run on 25.4.0. The test suite uses the built-in runner (`node --test`), so nothing is installed for tests |
| npm | ships with Node |
| Claude Code | the CLI, to run the team. Any surface works for planning |
| Disk | about 4 MB for the repo, about 550 MB once the dashboard's `node_modules` is installed |

Check:

```bash
node --version   # v22 or higher
```

---

## 2. Clone

```bash
git clone https://github.com/rafiulislam4246/army.git
cd army
```

Nothing is hardcoded to a path. Run it from anywhere, including a different user and a
different operating system. Wherever the repo sits, that directory is the army root,
and `runs/` is created inside it.

---

## 3. Install the skill

The CLI and the dashboard are in this repo. The thing that *drives* them — plans a
run, designs the chain of command, spawns the agents, routes your orders — is a Claude
Code skill, and skills live outside a project. Copy it in:

```bash
mkdir -p ~/.claude/skills/myarmy
cp skill/myarmy/SKILL.md ~/.claude/skills/myarmy/SKILL.md
```

Then in a Claude Code session, `/myarmy` plans a run and `/myarmy run <runId>` executes
one. Without this step the CLI still works by hand, but nobody is driving it.

**One thing to change after copying.** `SKILL.md` names the army root in its paths. Open
it and replace `/Users/rafiulislam/Work/n8n/army` with wherever you cloned to. It is a
plain find-and-replace:

```bash
sed -i '' "s#/Users/rafiulislam/Work/n8n/army#$(pwd)#g" ~/.claude/skills/myarmy/SKILL.md   # macOS
sed -i    "s#/Users/rafiulislam/Work/n8n/army#$(pwd)#g" ~/.claude/skills/myarmy/SKILL.md   # Linux
```

Run that from the repo root, so `$(pwd)` is the army root. The same string appears in
`README.md`, `docs/PROTOCOL.md` and `mcp/README.md` as an example path; those are
documentation and do not affect behaviour.

---

## 4. Start the dashboard

```bash
cd dashboard
npm install
npm run dev
```

It serves on **http://localhost:7777**. Leave it running: it is where you approve
things, send orders and watch the floor.

The first load of a route compiles it, which can take more than 20 seconds. If you are
checking it with `curl`, give it a 90 second timeout, or a timeout will look like a
dead route.

**Never start a second dev server from this folder with `npx next dev` directly.** Two
Next dev servers sharing `.next/` corrupt each other's manifests, and the symptom is
misleading: routes that exist start returning 404, then 500, then nothing at all. It
cost an hour the day it happened, and it is `docs/MISTAKES.md` row 37.

A scratch instance has a script that cannot do that. It takes its own build directory
and its own tsconfig, refuses port 7777, and refuses a port that is already listening:

```bash
node scripts/scratch-dev.mjs --port 7799 --runs <dir> [--dist-dir .next-<name>] [--dry-run]
```

Details in [docs/SCRATCH-DASHBOARD.md](docs/SCRATCH-DASHBOARD.md).

---

## 5. Your first run

```bash
node bin/army.mjs run:new --name "My project" --root "/abs/path/to/project" --mode existing
```

It prints a run id. Use that id literally in every command after it; nothing carries
between shell calls.

Then, in Claude Code:

```
/myarmy
```

It reads your project, researches the work, designs a chain of command, asks you how
many agents to field and which models, writes a self-contained `BRIEF.md` into the run
folder, and hands you one command to execute it in a terminal.

Useful on their own:

```bash
node bin/army.mjs run:list                       # every run, newest first
node bin/army.mjs state --run <runId>            # the whole run as JSON
node bin/army.mjs inbox --run <runId>            # your open orders and questions
node bin/army.mjs gate  --run <runId>            # STOP | PAUSED | AUTOPILOT | MANUAL
node bin/army.mjs stale                          # runs nobody is driving any more
node bin/army.mjs help                           # every verb
```

---

## 6. The MCP server, if you want it

Optional. It exposes the CLI as MCP tools so a session can read and drive a run without
shelling out. It runs every call through `bin/army.mjs` itself, so every refusal and
every lock still applies.

In your project root, as `.mcp.json`:

```json
{
  "mcpServers": {
    "army": { "command": "node", "args": ["/abs/path/to/army/mcp/server.mjs"] }
  }
}
```

Full notes in [mcp/README.md](mcp/README.md).

---

## 7. Check it works

```bash
node --test test/*.test.js
```

Zero dependencies, so this runs straight after cloning, before `npm install`. It is a
large suite and takes a few minutes.

**One test fails on a fresh clone, and that is expected.** `test/scratch-dev.test.js`
P6 checks that a scratch dashboard is refused a run folder inside the live `runs/`
directory, and it needs at least one real run on disk to check against. On a clone
`runs/` is empty, so it reports *expected at least one live run folder*. Do your first
`run:new` and it passes. Everything else is green from the start.

Then open http://localhost:7777 and confirm the sidebar loads with no run selected.

---

## 8. Before you let it loose

Read [docs/PROTOCOL.md](docs/PROTOCOL.md). It is what every agent is handed, and it is
the difference between a team and a swarm.

These never run on their own, and autopilot does not change that:

- deploying anything, anywhere
- pushing to a remote, force-pushing, opening a pull request
- any paid API call
- any message to a client or a third party
- anything destructive: deleting files, branches, tables, records, `rm -rf`, a reset
  that discards work
- anything that spends money

Autopilot is changed from the dashboard and nowhere else. The CLI refuses to turn it
on for any agent, including the commander; it may only turn it off, pause, or stop.
That is deliberate: a system that can grant itself permission has no permissions.

---

## Where things are

| | |
|---|---|
| [README.md](README.md) | how the pieces fit, and the full CLI table |
| [docs/PROTOCOL.md](docs/PROTOCOL.md) | what every agent is given |
| [docs/ORG-PATTERNS.md](docs/ORG-PATTERNS.md) | the team shapes to pick from |
| [docs/MISTAKES.md](docs/MISTAKES.md) | every failure this system has had, and what it cost |
| [docs/ARCHITECTURE-GAPS.md](docs/ARCHITECTURE-GAPS.md) | known gaps and the smallest fix for each |
| [docs/ARCHITECTURE-LIVENESS.md](docs/ARCHITECTURE-LIVENESS.md) | why an agent's row can lie, and the design that stops it |
| [docs/ROLE-STANDARD.md](docs/ROLE-STANDARD.md) | what a role doc must contain, in two tiers |
| [docs/SCRATCH-DASHBOARD.md](docs/SCRATCH-DASHBOARD.md) | running a second dashboard without breaking the first |
| [roles/](roles/) | a folder per designation: ROLE.md, and TRAINING.md for what you teach it |

`docs/MISTAKES.md` is worth reading before you build on this. Most of the refusals in
the CLI exist because of a specific row in it.
