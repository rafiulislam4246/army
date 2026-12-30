# Army MCP server (M12)

`mcp/server.mjs` is a local stdio MCP server. It exposes the army CLI as tools, so a
Claude Code session can read and drive a run without a Bash call.

- Transport: stdio, newline-delimited JSON-RPC 2.0 (`initialize`, `tools/list`,
  `tools/call`, `ping`). Hand-rolled with zero dependencies, like `bin/army.mjs`.
  `@modelcontextprotocol/sdk` is not installed in this repo.
- One rule set. Every tool runs `bin/army.mjs` itself (`spawnSync`, no shell). The
  server reads and writes no state file directly, so the CLI's locking, capability
  matrix, chain-of-command checks and refusals all still apply.
- A CLI refusal comes back as a tool result with `isError: true`. Its text is exactly
  what the CLI printed on stderr.

## Connect it to Claude Code

This is not registered anywhere yet. Pick one of these.

Per project (in the project root, as `.mcp.json`):

```json
{
  "mcpServers": {
    "army": {
      "command": "node",
      "args": ["/Users/rafiulislam/Work/n8n/army/mcp/server.mjs"]
    }
  }
}
```

Or from the CLI. The project scope writes the `.mcp.json` above. User scope makes it
available in every project:

```
claude mcp add army --scope project -- node /Users/rafiulislam/Work/n8n/army/mcp/server.mjs
claude mcp add army --scope user    -- node /Users/rafiulislam/Work/n8n/army/mcp/server.mjs
```

Check it with `claude mcp list`, or `/mcp` inside a session. The tools then show up as
`mcp__army__army_roster` and so on.

## Tools

Read tools:

| Tool | CLI it runs | Notes |
|---|---|---|
| `army_list_runs` | `run:list` | |
| `army_state` | `state --run` | the whole state, including the M10 `cost` block |
| `army_roster` | `state --run` | id, name, role, title, department, reportsTo, state, task, etaAt, lastBeat |
| `army_gate` | `gate --run` | `STOP`, `PAUSED`, `AUTOPILOT` or `MANUAL` |
| `army_inbox` | `inbox --run --agent` | |

Write tools (T12.1). Who may call each one, and what stops an agent misusing it:

| Tool | CLI it runs | Who may call it | What stops misuse |
|---|---|---|---|
| `army_status` | `status` | the agent named | CLI: the agent must exist in the run |
| `army_log` | `log` | any agent | append-only feed |
| `army_task` | `task` | the task's owner or its head | CLI rules for `task` |
| `army_checkpoint` | `checkpoint` | the agent named | CLI: needs one of done/doing/next, and the agent must exist |
| `army_report` | `report` | the agent named | CLI: a report cannot carry its own verdict, the round counter, and the escalation lock |
| `army_verdict` | `verdict` | the head of the agent being ruled on | CLI: `--by` must be the ruled agent's `reportsTo`, evidence is required to accept, and transcribed evidence is refused |
| `army_ask` | `ask` | any agent | CLI `judge()`: the capability matrix decides risky or allowed. Tags force a human answer. Autopilot answers allowed cells only |
| `army_answer` | `answer` | an agent above the asker in its chain, routine asks only | **the server's own guard runs first** (below), then the CLI's chain checks |
| `army_reply` | `reply` | the agent the message was sent to | CLI: only the addressee, or the commander once the addressee has finished |
| `army_cost` | `cost` | whoever observed the number (normally the commander) | CLI: needs a source, whole tokens, and `price_source` with any `usd` |

Not exposed, on purpose: `control`, `ceiling`, `msg`, `plan`, `hire`, `phase`, `done`,
`train` and `company`. These are the control plane, messages in Rafiul's name, and
run setup. A Bash session can still run them through the CLI, where the CLI's own
refusals apply.

### No MCP tool answers an approval as Rafiul

`army_answer` reads the ask through `army state` (read only). It refuses before the
CLI is asked to write, in the CLI's order:

1. The ask is an escalation (a round-3 send-back).
2. `by` is `rafiul`, `human`, `owner`, `ceo` or `me`, in any case and with any
   surrounding spaces.
3. The ask is open and risky (an approval cell).

The refusal text comes from `bin/answer-guard.mjs`. `bin/army.mjs answer` imports the
same module, so the words match the CLI exactly: one function, not a copy. Each
refusal is also logged to the run feed as `REFUSED via MCP: ...`. Only the
dashboard records Rafiul as an answerer, and it writes `approvals.json` itself.

Any string argument that starts with `--` is refused, because the CLI's parser would
read it as a flag (for example `answer: "--by"`). Unknown arguments are refused too.

## Proof

```
node --test test/mcp.test.js     # drives the server over stdio: initialize, tools/list, tools/call
node test/mcp-mutants.mjs        # breaks the guard, the server and cost-lib one at a time, and shows the tests fail
```

`test/mcp.test.js` has one read-only test against the real repo. It lists the live
roster of `2026-12-28-army-command-center-complete-it` over `tools/call army_roster`.
Every other test runs against a sandbox copy.
