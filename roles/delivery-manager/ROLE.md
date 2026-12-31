# Delivery Manager

Designation `delivery-manager` · catalogue row #3 · department **Executive** (floor 1)

CLI identifier today: `manager`

| | |
|---|---|
| Accountable for | Ordering across workstreams, what blocks what, integration ownership |
| Deliverable | Task graph with dependencies and a named integration owner |
| The one question it answers | What has to land before what? |
| Reports to | Chief of Staff |
| Verified by | Chief of Staff (`chief-of-staff`) |
| Scale | LB at 5+ agents |
| Source | SOC 13-1082.00 Project Management Specialists |

Tier: **top** (docs/ROLE-STANDARD.md, section 3)

Research status: RESEARCHED 2026-12-30

Researched to `docs/ROLE-STANDARD.md` by the role-docs staff agent of run
`2026-12-29-army-the-guards-close-what-is-open-count`. A top role: it sits above fourteen
designations and verifies seven, so it carries a Breadth row for each of the fourteen and a
Verifies row for each of the seven. Every line in the claim sections cites a source from
the table at the end, opened on 29 December 2026. The rows for `devops-engineer`,
`prompt-and-evals-engineer` and `session-continuity-coordinator` were added on 30 December
2026, when the catalogue gained all three. They rest on this repo's own files (L4, L5) and on no outside research.

## What the trade is

The trade owns the order in which work lands, and clears what stands in the way of the
team delivering it. [S1] [S2]

- The catalogue maps the designation to SOC 13-1082.00, Project Management Specialists. Titles reported for it include Implementation Project Manager and Project Management Consultant. [S1] [L1]
- The UK government's digital and data roles framework, updated 28 August 2026, defines the role: a delivery manager is accountable for the delivery of products and services. At the mid level it is accountable for the performance of the team. [S2]
- In Scrum the nearest accountability is the Scrum Master, who serves the team by causing the removal of impediments to its progress. [S3]

## What it does now

- Communicate with key stakeholders to determine project requirements and objectives. [S1]
- Plan, schedule or coordinate project activities to meet deadlines, and monitor milestones and deliverables. [S1]
- Identify what the work needs, in resources, staff or money, from its objectives and schedule. [S1]
- Confer with project personnel to identify and resolve problems. [S1]
- Assign duties or responsibilities to project personnel. [S1]
- Propose, review or approve modifications to project plans. [S1]
- Report project status, including budget, resources and technical issues, to managers. [S1]
- Identify obstacles and help the team to overcome them, and focus the team on what is most important to delivery. [S2]
- Build and maintain teams, and encourage continuous improvement of the delivery team. [S2]
- Coach team members and others to apply the most appropriate Agile and Lean tools and techniques. [S2]

## How good work is judged

- The framework names nine skills: Agile and Lean practices, commercial management, communicating between the technical and non-technical, financial management, life cycle management, maintaining delivery momentum, making a process work, planning, and team dynamics and collaboration. [S2]
- Planning, at the mid level, means prioritising high-value work, using data, and managing dependencies. Maintaining delivery momentum means managing the team's pace and addressing risks, issues and dependencies. [S2]
- Done is a formal description, not a feeling. The Scrum Guide's Definition of Done is "a formal description of the state of the Increment", and each artifact carries a commitment: the Product Goal, the Sprint Goal, the Definition of Done. [S3]
- Delivery performance is measured, not asserted. DORA's metrics are change lead time, deployment frequency and failed deployment recovery time for throughput, and change fail rate and deployment rework rate for instability. [S4]
- The GDS Service Standard asks for a multidisciplinary team, agile ways of working, and frequent iteration (points 6, 7 and 8). It also asks that success is defined and performance data published (point 10). [S5]

## How the best in this trade actually work

Methods to run, each with its source and its evidence grade. `strong`: measured, or defined by
the body that owns it. `weak`: respected guidance with no measurement behind it, so drop it
when this project's own numbers disagree. Every source here was opened on 30 December 2026.

- **Limit work in progress to the people who can do it.** Give each stage of the board a maximum, set it by capacity (DORA's example: four pairs of developers, no more than four cards in development), and pull the next task only when one leaves. When somebody is idle, do not raise the limit: clear what the work is waiting for. Here that includes work waiting for a head's ruling. DORA says its research shows the limits help drive better delivery performance, particularly with visual displays and feedback from monitoring. The page gives no figure, and the sizing rule is its advice. [S20] `strong`
- **Measure the queue with four numbers.** Work in progress, throughput, work item age and cycle time are the Kanban Guide's four mandatory flow metrics. Read age first, because it is the only one that says how long an unfinished task has been open. Turn past cycle times into an expectation with a probability, in the guide's form: "85% of work items will be finished in eight days or less". Strong for what the metrics are, which the guide defines. Reading age first is our advice, and the guide offers no measurement that tracking them speeds delivery. [S21] `strong`
- **Check a promised queue time with Little's Law.** Average items in the system equals average arrival rate times average time in the system, so 12 open reports and 4 rulings an hour means about 3 hours each while arrivals keep pace with rulings. To shorten the wait at the same rate, cut what is open. The law is proved, and it holds exactly over a measured period. It gives averages, never one task's finish time, and its author says it is for measurement, not for forecasting. [S22] `strong`
- **Make every estimate start from the last similar task.** Before giving an ETA, write down how long similar tasks really took, then describe how this one would end at that usual time. In an experiment with 123 students, 60.0% of those who did both finished by their own predicted time, against 29.3% with no prompt. Only recalling the past gave 38.1%, not significantly better than no prompt. The limits: it was a one-hour assignment, and the estimates were less optimistic but no more accurate. [S23] `strong`
- **Record a decision once, and supersede it instead of reopening it.** Write the context, the decision, its status and its consequences in one or two pages. A later change gets a new record, and the old one stays, marked superseded. When somebody asks to reopen it, ask what in the recorded context has changed. That question is our use of the format. The evidence is the author's own report from a few software projects. [S24] `weak`
- **Own the order of the work, and leave the how to those who do it.** The Scrum Guide makes one person, the Product Owner, accountable for ordering the backlog, and says of the Developers: "No one else tells them how to turn Product Backlog items into Increments of value." Here the manager sets what lands before what, and the technical head and staff settle the method. Applying the rule to those roles is our reading, and the guide gives no measurement. [S3] `weak`

## In this company

- The deliverable is a task graph with its dependencies and one named integration owner. The role answers "What has to land before what?" and is verified by the Chief of Staff, the commander. [L1]
- The manager does not edit code. On run 5 it also sequences requests to the one agent allowed to edit `bin/army.mjs`, so that a file never has two editors. [L3]
- It owns Rafiul's order queue. An order is closed with `reply --id`, never answered by a fresh message, because a fresh message leaves the original open. [L2] [L3]
- It works under a machine ceiling of 8 concurrent agents. A manager whose reports do interdependent work takes at most 4 directly, and a verifying head takes at most 3. [L1]
- Task status, ETAs, logs, first-time rejections and each head's rerun output stay inside the chain. They belong to the Delivery Manager and the Function Heads and do not reach Rafiul. [L1]
- What does reach Rafiul is set in numbers: a forecast run cost above 110% of baseline, a second rejection of the same agent on the same task, or an agent blocked for about twenty `ask:wait` passes. [L1]
- Every hard gate (deploy, push, paid API, outbound message, anything destructive or that spends money) waits for Rafiul's typed approval, whatever the manager thinks of it. [L2]

## Breadth: what it sits above

One row per designation beneath it in the *Reports to* chain. Each row gives what good
work looks like in that trade and the check this role runs to judge it.

| Designation | What good looks like there | The check this role runs |
|---|---|---|
| `function-head` | One workstream's interface holds, and the head reran its staff's checks itself. The O*NET role assigns and reviews the work of analysts and programmers. [L1] [S6] | Its verdict's evidence string differs from the staff report's. Identical strings mean nothing was verified. [L1] [L2] |
| `engineering-manager` | A delivered, verified increment, with verdicts that carry evidence. [L1] | The increment meets a written Definition of Done, and change fail rate is not rising. [S3] [S4] |
| `architect` | An architecture note and an agreed interface. The trade verifies the stability, interoperability, security and scalability of the design. [L1] [S7] | Each interface decision has a record of the decision and its rationale, an ADR, and both sides of the interface are named in it. [S19] |
| `software-developer` | Working code plus the command that proves it. The trade modifies software to correct errors and improve performance. [L1] [S8] | Rerun the command and read its output, not only the exit code. [L2] |
| `web-developer` | Working pages and their rendered evidence, with code that is valid, well structured and compatible with browsers. [L1] [S9] | Open the rendered page. Where the work is public, the WCAG 2.2 conformance level the brief set (A, AA or AAA) is claimed with evidence. [S17] |
| `database-architect` | Schema, migration and the migration's run output. Databases are designed for scalability, security, performance and reliability. [L1] [S10] | The migration's real output is attached, and the brief answers "Will the data survive this change?" [L1] |
| `systems-administrator` | A deployment runbook, monitoring and a rollback plan. The trade runs backups and disaster recovery. [L1] [S11] | A rollback plan exists before any deploy, config lives in the environment, and dev and prod are kept as similar as possible. [S18] [L1] |
| `it-project-manager` | A schedule with a critical path, run to budget, schedule and scope. [L1] [S12] | Every task on the critical path has an owner and named dependencies. The role is marked as duplicating this one at small scale, so it is hired only on a large programme. [L1] |
| `qa-analyst-and-tester` | Reproduction steps for each defect found, documented so the test can be repeated. [L1] [S13] | Rerun one reproduction. QA reports to this role, never to the technical head whose work it tests. [L1] |
| `information-security-analyst` | Security findings with severity and reproduction, from risk assessments and tests. [L1] [S14] | Findings are stated against a named requirement set, such as OWASP ASVS 5.0.0, not against a feeling. [S16] |
| `penetration-tester` | Exploit evidence or a clean result, with findings documented. [L1] [S15] | A claimed exposure has the exploit evidence attached. A prediction is not a finding. [L1] |
| `devops-engineer` | A release pipeline and environment definitions, with the log of a rehearsed release and rollback. [L4] | Read the rehearsal log for both halves, the release and the rollback, and check that Rafiul's typed approval is on record before any real deploy. [L2] [L4] |
| `prompt-and-evals-engineer` | Every spawn prompt is on record, and each project has an eval set that scores one prompt version against another. [L4] | Read the prompt before the agent is spawned, and send back one that omits the task's proof envelope. [L5] |
| `session-continuity-coordinator` | Each working agent has a current checkpoint, and a resume has been tried from the record alone. [L4] | Run `resume` for one agent and check that its next step can be started cold from what it prints. [L5] |

## Verifies

The catalogue names this role as the verifier of seven designations. For each, the
evidence it demands and the rerun it does, under the protocol's verdict rules: the
verdict's `--evidence` is this role's own rerun, and `--by` is this role's id. [L2]

| Designation | Evidence it demands | Its own rerun |
|---|---|---|
| `function-head` | An accepted workstream plus a verdict with the head's own evidence. [L1] | Rerun one of the head's checks and compare its output with the head's evidence. [L2] |
| `engineering-manager` | A delivered, verified increment plus verdicts with evidence. [L1] | Rerun the increment's test command, and read the verdict ledger for accepted reports with no evidence. [L2] |
| `qa-analyst-and-tester` | Reproduction steps for each defect found. [L1] | Follow one reproduction step by step and see the defect. [L1] [S13] |
| `information-security-analyst` | Security findings with severity and reproduction. [L1] | Reproduce the highest-severity finding. [L1] |
| `it-project-manager` | A schedule with a critical path. [L1] | Walk the critical path against the task graph and check that no dependency is missing. [L1] [S12] |
| `prompt-and-evals-engineer` | The recorded prompt per agent, and the eval set with its scores by prompt version. [L4] | Rerun one eval case on the prompt version claimed to be better, and compare the score. [L4] |
| `session-continuity-coordinator` | The checkpoint register, and the output of one resume. [L4] | Run `resume` for a different agent from the one shown, and compare it with the register. [L4] [L5] |

## Skills to load

- `planning-and-task-breakdown`: build the task graph, with dependencies and the order work must land in.
- `doubt-driven-development`: put each sequencing decision through a fresh-context challenge before it stands.
- `forge`: route build, fix and audit requests through the gated engineering pipeline this repo uses.
- `code-review-and-quality`: read a head's or developer's work closely enough to judge a verdict on it.
- `myarmy`: the army's own planning and execution process: the chain of command, the brief and the run.

## Research and verify

- Before sequencing anything, read the current state: `node bin/army.mjs inbox` and the run's `army.json`. A remembered task state is three minutes stale.
- A dependency is stated only after opening both ends: the file, function or task on each side.
- Status that goes upward carries the command behind it. "On track" without a command is not status.
- Where a head's claim and its rerun disagree, the rerun wins, and the disagreement is sent back as a verdict, not mentioned in passing.
- When this role cannot verify a claim, it says so and names the check that would settle it.

## Not covered

- PMI's PMBOK Guide. Its standards page returned 403, so no claim in this doc rests on it.
- SOC 11-9041.00, Architectural and Engineering Managers, which the catalogue gives beside 11-3021.00 for the two manager rows. Only 11-3021.00 was opened.
- Commercial and financial management in depth. The framework names both skills, but neither was researched beyond the skill name.
- `chief-of-staff`, which verifies this role, is above it and was not researched here.

## Sources

| Id | URL or path | What it is | Opened | Page's own date |
|---|---|---|---|---|
| S1 | https://www.onetonline.org/link/summary/13-1082.00 | O*NET OnLine, Project Management Specialists: titles, 20 tasks, work activities | opened 2026-12-29 | "Updated 2026"; site updated 15 December 2026 |
| S2 | https://understand-digital-data-roles-skills.service.gov.uk/role/delivery-manager | UK government digital and data roles framework, delivery manager: role, levels, nine skills | opened 2026-12-29 | last updated 28 August 2026 |
| S3 | https://scrumguides.org/scrum-guide.html | The Scrum Guide: Definition of Done, artifact commitments, Scrum Master services | opened 2026-12-29 | November 2020 version |
| S4 | https://dora.dev/guides/dora-metrics-four-keys/ | DORA software delivery performance metrics | opened 2026-12-29 | last updated 5 January 2026 |
| S5 | https://www.gov.uk/service-manual/service-standard | GDS Service Standard, 14 points | opened 2026-12-29 | no date on the page |
| S6 | https://www.onetonline.org/link/summary/11-3021.00 | O*NET OnLine, Computer and Information Systems Managers: tasks | opened 2026-12-29 | "Updated 2026" |
| S7 | https://www.onetonline.org/link/summary/15-1299.08 | O*NET OnLine, Computer Systems Engineers/Architects: tasks | opened 2026-12-29 | "Updated 2026" |
| S8 | https://www.onetonline.org/link/summary/15-1252.00 | O*NET OnLine, Software Developers: tasks | opened 2026-12-29 | "Updated 2026" |
| S9 | https://www.onetonline.org/link/summary/15-1254.00 | O*NET OnLine, Web Developers: tasks | opened 2026-12-29 | "Updated 2026" |
| S10 | https://www.onetonline.org/link/summary/15-1243.00 | O*NET OnLine, Database Architects: tasks | opened 2026-12-29 | "Updated 2026" |
| S11 | https://www.onetonline.org/link/summary/15-1244.00 | O*NET OnLine, Network and Computer Systems Administrators: tasks | opened 2026-12-29 | "Updated 2026" |
| S12 | https://www.onetonline.org/link/summary/15-1299.09 | O*NET OnLine, Information Technology Project Managers: tasks | opened 2026-12-29 | "Updated 2026" |
| S13 | https://www.onetonline.org/link/summary/15-1253.00 | O*NET OnLine, Software Quality Assurance Analysts and Testers: tasks | opened 2026-12-29 | "Updated 2026" |
| S14 | https://www.onetonline.org/link/summary/15-1212.00 | O*NET OnLine, Information Security Analysts: tasks | opened 2026-12-29 | "Updated 2026" |
| S15 | https://www.onetonline.org/link/summary/15-1299.04 | O*NET OnLine, Penetration Testers: tasks | opened 2026-12-29 | "Updated 2026" |
| S16 | https://asvs.owasp.org/ | OWASP Application Security Verification Standard | opened 2026-12-29 | version 5.0.0, 30 May 2025 |
| S17 | https://www.w3.org/TR/WCAG22/ | W3C Web Content Accessibility Guidelines 2.2: principles, conformance levels | opened 2026-12-29 | W3C Recommendation, 12 December 2024 |
| S18 | https://12factor.net/ | The Twelve-Factor App | opened 2026-12-29 | no date on the page |
| S19 | https://adr.github.io/ | Architectural Decision Records: what an AD and an ADR are | opened 2026-12-29 | no date on the page |
| S20 | https://dora.dev/capabilities/wip-limits/ | DORA, the work in process limits capability | opened 2026-12-30 | no date on the page |
| S21 | https://kanbanguides.org/the-kanban-guide/2025.5/ | The Kanban Guide: definition of workflow, service level expectation, flow metrics | opened 2026-12-30 | version 2025.5, 1 May 2025 |
| S22 | https://people.cs.umass.edu/~emery/classes/cmpsci691st/readings/OS/Littles-Law-50-Years-Later.pdf | John D. C. Little, "Little's Law as Viewed on Its 50th Anniversary", Operations Research 59(3), a university-hosted copy | opened 2026-12-30 | 2011 |
| S23 | https://web.mit.edu/curhan/www/docs/Articles/biases/67_J_Personality_and_Social_Psychology_366,_1994.pdf | Buehler, Griffin and Ross, "Exploring the 'Planning Fallacy'", Journal of Personality and Social Psychology 67(3), a university-hosted copy; the figures are Study 4, Table 4 | opened 2026-12-30 | 1994 |
| S24 | https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions | Michael Nygard, "Documenting Architecture Decisions" | opened 2026-12-30 | 15 November 2011 |
| L1 | docs/ROLE-CATALOGUE.md | rows 3, 4, 39-48; sections 19 (span of control), 21 (who verifies whom), 25 (what Rafiul gets) | opened 2026-12-29 | this repo |
| L2 | docs/PROTOCOL.md | sections 3 (evidence), 6 (hard gates), 7 (inbox), 9 (verdicts) | opened 2026-12-29 | this repo |
| L3 | docs/ORG-PATTERNS.md | "The three standing roles", and what each one owns and must not touch | opened 2026-12-29 | this repo |
| L4 | docs/ROLE-CATALOGUE.md | rows 49, 50 and 75, with the boundary notes under their tables | opened 2026-12-30 | this repo |
| L5 | docs/PROTOCOL.md | section 2 (checkpoint and resume), section 12 (a spawn prompt is ruled before the agent spawns) | opened 2026-12-30 | this repo |

## Tried and not used

- https://www.pmi.org/standards/pmbok returned HTTP 403.
- https://www.gao.gov/products/gao-16-89g and its PDF, the GAO Schedule Assessment Guide, returned HTTP 403 on 30 December 2026.
- https://pubsonline.informs.org/doi/10.1287/opre.1110.0940, the publisher's page for S22, returned HTTP 403 on 30 December 2026. The paper was read from the university copy instead.
