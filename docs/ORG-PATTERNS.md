# Org patterns

Five team shapes. Pick the smallest one that fits the work. The number of agents is
an output of the work, never an input — do not pick a headcount and then invent roles
to fill it.

Every shape has the commander at the top: the main session, Rafiul's single point of
contact. The commander is not a spawned agent and does not count toward the headcount.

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

**Headcount: 4–6** (3–5 researchers + 1 writer)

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

## The coordination ceiling

**Roughly 8 concurrent agents. Past that, queue instead of widening.**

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
