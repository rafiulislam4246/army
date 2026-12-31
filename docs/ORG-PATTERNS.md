# Org patterns

Five team shapes. Pick the smallest one that fits the work. The number of agents is
an output of the work, never an input — do not pick a headcount and then invent roles
to fill it.

Every shape has the commander at the top: the main session, Rafiul's single point of
contact. The commander is not a spawned agent and does not count toward the headcount.

Three standing roles, the librarian, continuity, and prompts and evals, go with every shape.
They have their own section after the five patterns.

---

## 1. Solo surgical fix

**Headcount: 1** (commander only, no spawn)

One bounded change in one or two files. A typo, a single function, a mechanical rename,
one failing test with an obvious cause.

The commander does it directly. Spawning a team here costs more than the fix.

**Fits when:** the change is obvious, the blast radius is one or two files, and you can
already name the command that proves it.

**Stop and widen if:** you open the file and the cause is somewhere else, or the fix
touches a third file. That is pattern 2.

---

## 2. One technical head, two staff

**Headcount: 3** (1 tech-head + 2 staff)

The default for a single feature or a contained build. One workstream, split into
independent pieces.

```
commander
└── th-build  (technical head)
    ├── staff-a
    └── staff-b
```

The technical head owns the interface between the two pieces, reviews both, and runs
the checks. Staff work on pieces that do not touch the same files.

**Fits when:** the work is one coherent thing, and it splits into two parts that can
progress without waiting on each other.

**Do not use when:** the two pieces share a file or a schema. Serial work under one
staff agent beats two agents fighting over the same lines.

---

## 3. Two workstreams in parallel

**Headcount: 5–7** (1 manager + 2 tech-heads + 2–4 staff)

Two genuinely separate surfaces. Backend and frontend. Data layer and UI. Two features
with no shared file.

```
commander
└── manager
    ├── th-one
    │   ├── staff-a
    │   └── staff-b
    └── th-two
        ├── staff-c
        └── staff-d
```

The manager appears at this size and not before. Below it, the commander can hold the
sequencing in its own head. At two workstreams the ordering problems start — what has
to land first, what is blocked on what — and that needs an owner who is not also
reviewing code.

**Fits when:** two workstreams, each with its own definition of done, that integrate
once at the end.

**The integration is a task, not an afterthought.** Give it to one of the technical
heads by name, after both streams are accepted. Unowned integration is where this
shape fails.

---

## 4. Build plus an independent QA line

**Headcount: 5–6** (1 manager + 1 tech-head + 2 staff + 1–2 qa)

A build with a surface worth attacking independently. A public page, an API others
call, an auth flow, anything handling money or client data.

```
commander
└── manager
    ├── th-build
    │   ├── staff-a
    │   └── staff-b
    └── qa-1  (reports to manager, not to th-build)
```

**The QA line reports to the manager, never to the technical head who built the thing.**
That is the whole point. A QA agent under the builder gets told what to test and finds
what it was told to find.

QA writes no product code. It runs the thing, tries to break it, and files what broke
with the exact reproduction.

**Fits when:** there is a real surface — a page, an endpoint, a flow — and the cost of
shipping it broken is more than the cost of one extra agent.

**Skip QA when:** the deliverable is a script, a doc, or an internal tool only Rafiul
runs. The technical head's own verification is enough there.

---

## 5. Research fan-out, collapsing to one writer

**Headcount: 5–7** (1 tech-head + 3–5 researchers + 1 writer)

A question with several independent sub-questions. Competitor landscape, a technology
choice, an audit across unrelated dimensions.

```
commander
└── th-research
    ├── researcher-a  ──┐
    ├── researcher-b  ──┤
    ├── researcher-c  ──┤
    └── writer  ◄───────┘
```

Researchers run concurrently, each on one sub-question, each returning findings with
sources. **They write no prose for the final deliverable.** They return findings.

The writer runs after all researchers return, and is the only one who writes the
output. This is the part people get wrong: five agents each writing a section produces
five voices and three contradictions. One writer over five sets of findings produces
one document.

**Fits when:** the sub-questions are genuinely independent and none needs another's
answer first.

**Do not use when:** the second question depends on the first's answer. That is
sequential, and a fan-out just produces confident answers to the wrong question.

---

## The three standing roles

Three jobs stand on every run, whatever its shape: the librarian, continuity, and prompts
and evals. Rafiul asked for them on 30 December 2026 (`AUDIT-2026-12-30.md`, Waves 2c, 2d
and 2h).

**A standing role is a duty on every run. It is a separate agent only on a run that has a
manager, and even then it is live only while it has something to do.** Three extra live
agents do not fit: pattern 3 at its smallest is 5, three more make 8, and the commander
is a ninth on the machine's count.

What never changes with size: each duty has one named carrier, and its closing check runs.

### What each one owns, and what it must not touch

**The librarian** (`document-management-specialist`), one per project. Two runs on the same
project share one.

- Owns the shape of the project folder: where docs and code live, what a file is called,
  nothing orphaned, nothing kept at two paths.
- Owns the `.md` files being current and not contradicting each other. Each says at the top
  what it is for and when it was last true. One index, named in `BRIEF.md`, reaches them all.
- Owns the reports: collected, readable, and the closing report matching the record.
- Must not touch product code, verdicts, or another agent's evidence. It arranges, it does
  not decide.
- Must not delete a file (a hard gate, `PROTOCOL.md` section 6), hand-edit a generated one,
  or move or edit a file in a live agent's scope.

**The continuity role** (`session-continuity-coordinator`), one per run.

- Owns the checkpoint register: each working agent's latest checkpoint and its age.
- Owns the session change. When an agent's session has to be replaced, it sees that the
  checkpoint is good enough first, then hands the successor the output of `resume`.
- Owns one rehearsal per run: `resume` for one agent, read by somebody who has only that
  output and can say what the next step is.
- Must not write another agent's checkpoint. It finds the missing or stale one and sends it
  back. The supervisor loop already flags them; this role gets them fixed.
- Must not touch the project's documents (the librarian's) or carry on the work of the agent
  being replaced.

**The prompt and evals role** (`prompt-and-evals-engineer`), one per project.

- Owns the spawn prompts: every one on record against its agent, exactly as sent, carrying
  the proof envelope (`PROTOCOL.md` section 8).
- Owns the trace of every send-back: the agent missed it, or the prompt never asked for it.
- Owns the project's evals: the real tasks this project keeps spawning, with what a good
  answer looks like. Prompt versions are compared on that set, not argued about.
- Must not rule on a prompt it wrote. The agent the new hire reports to does that, before
  the spawn (`PROTOCOL.md` section 12).
- Must not test the product (that is QA), change a task's scope, loosen a gate, or weaken a
  head's check to bring the send-back rate down.

### Who carries the duty

| Shape | Librarian | Continuity | Prompts and evals |
|---|---|---|---|
| 1, solo | Commander | Commander | Nothing to do: nobody is spawned |
| 2, one head | One staff agent, as its last task. The head rules on it | Commander | Commander writes and records each prompt. The head rules on its staff's |
| One head, three or more staff, no manager | The staff agent hired for the documents. If there is none, one staff agent, as its last task. The head rules on it | Commander | Same as pattern 2 |
| 5, research | The writer, after the document. The head rules on it | Commander | Same as pattern 2 |
| 3 and 4, with a manager | A separate agent, reporting to the manager | A separate agent, reporting to the manager | A separate agent, reporting to the manager. Heads rule on their staff's prompts, the manager on the heads' |

The third row is pattern 2 with a longer bench: still one workstream, so no manager. More
staff does not turn these duties into separate agents, because the one head already rules on
everybody. A second workstream does: that is pattern 3, and it brings the manager.

The commander carries continuity and prompts on every shape without a manager, because
it is the one that spawns and replaces agents. On those runs the evals duty is the
record and the trace: add the case to the project's set, and leave comparing prompt
versions to a run that has a separate agent for it.

Put the duty on record at the start, in state `doing`:

```
node bin/army.mjs task --run <run> --id standing-librarian \
  --title "Keep the project folder in order" --owner <carrier> --state doing
```

Use `standing-continuity` and `standing-evals` for the other two. `done` refuses to close a
run while a task is in `doing`, so a duty nobody finished shows up at the close. A task left
in `todo` does not block it.

### When the separate agents are live

- **Prompts and evals:** before each wave spawns, and after a send-back.
- **Continuity:** between waves, and when a session has to be replaced.
- **Librarian:** at the start, to set the folder and the index, and after the last task is
  accepted, before the run closes.

Most of that falls between waves, when the builders are not running. Outside it, file
`status --state idle`. Never park as `waiting`: that counts against the ceiling, and `idle`
does not. If there is no room, the standing role waits for a builder to finish. It never
goes over the ceiling.

The headcounts in the five patterns do not include these three. When Rafiul is asked how
many agents to field, name them separately.

### The closing check for each

Run from the project root. Each line printed is fixed, or explained in the closing report.
On a project that is not this one, give `runs/` its full path.

```
# librarian: every path named in the brief exists (placeholders and globs print too)
grep -oE '`[^` ]+/[^` ]*`' runs/<run>/BRIEF.md | tr -d '`' | sed "s|^~|$HOME|" | sort -u |
  while read -r p; do [ -e "$p" ] || echo "missing: $p"; done

# librarian: every doc is reachable from the index
for f in docs/*.md; do grep -qF "$(basename "$f")" <index file> || echo "not in the index: $f"; done

# continuity: every spawned agent left a checkpoint
for a in <spawned agent ids>; do
  [ -f "runs/<run>/checkpoints/$a.json" ] || echo "no checkpoint: $a"
done

# prompts and evals: every spawned agent has a prompt on record, and a ruling on it
# (the commander and the supervisor always print: nobody files a prompt for them)
node bin/army.mjs prompt:show --run <run> | grep -E "no prompt on record|unruled"
```

---

## The coordination ceiling

**Roughly 8 concurrent agents. Past that, queue instead of widening.**

The CLI holds this at 8 for the whole machine, across every run at once, not per run. It
counts agents in `working`, `verifying`, `blocked` or `waiting`, and that includes the
commander. Agents that are `idle` or `done`, or silent past the staleness window, are not
counted. At 8, `hire` is refused unless you pass `--over-ceiling`.

Why the ceiling is real and not a cautious guess:

- **Verification does not parallelise.** Every staff agent's work is rerun by a human-
  equivalent reviewer. Eight staff feeding two technical heads means each head is
  rerunning four sets of checks serially. The reviewer becomes the bottleneck and the
  extra staff just queue anyway — but now with their state scattered across eight
  places.
- **Shared files collide.** The more agents, the higher the chance two touch the same
  file. Every collision costs a rejected report, a re-run, and a confused state in the
  dashboard that someone has to reconcile.
- **The commander's attention is finite.** It polls gates, routes inbox items, and
  keeps ETAs honest. Past eight agents it spends more time coordinating than the agents
  save by running at once.
- **Failures multiply, not add.** Eight agents each with a small chance of a bad report
  means a bad report is close to certain every run. The chain of command catches them,
  but catching costs the same as doing.

So: when the work needs more than eight, finish a wave and start the next. A second
wave with the first wave's evidence in hand is faster than twelve agents at once, and
it is far easier to explain when something breaks.

**Also keep under the ceiling:**

- One agent per independent problem. Two agents on one problem is one agent and an
  argument.
- Never spawn an agent for work the commander can do in a single tool call.
- An agent with no evidence to produce is an agent with no job. Cut it.
