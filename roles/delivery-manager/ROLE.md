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

Research status: RESEARCHED 2026-12-29

Researched to `docs/ROLE-STANDARD.md` by the role-docs staff agent of run
`2026-12-29-army-the-guards-close-what-is-open-count`. A top role: it sits above eleven
designations and verifies five, so it carries a Breadth row for each of the eleven and a
Verifies row for each of the five. Every line in the claim sections cites a source from
the table at the end, opened on 29 December 2026.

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

## Verifies

The catalogue names this role as the verifier of five designations. For each, the
evidence it demands and the rerun it does, under the protocol's verdict rules: the
verdict's `--evidence` is this role's own rerun, and `--by` is this role's id. [L2]

| Designation | Evidence it demands | Its own rerun |
|---|---|---|
| `function-head` | An accepted workstream plus a verdict with the head's own evidence. [L1] | Rerun one of the head's checks and compare its output with the head's evidence. [L2] |
| `engineering-manager` | A delivered, verified increment plus verdicts with evidence. [L1] | Rerun the increment's test command, and read the verdict ledger for accepted reports with no evidence. [L2] |
| `qa-analyst-and-tester` | Reproduction steps for each defect found. [L1] | Follow one reproduction step by step and see the defect. [L1] [S13] |
| `information-security-analyst` | Security findings with severity and reproduction. [L1] | Reproduce the highest-severity finding. [L1] |
| `it-project-manager` | A schedule with a critical path. [L1] | Walk the critical path against the task graph and check that no dependency is missing. [L1] [S12] |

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
| L1 | docs/ROLE-CATALOGUE.md | rows 3, 4, 38-47; sections 19 (span of control), 21 (who verifies whom), 25 (what Rafiul gets) | opened 2026-12-29 | this repo |
| L2 | docs/PROTOCOL.md | sections 3 (evidence), 6 (hard gates), 7 (inbox), 9 (verdicts) | opened 2026-12-29 | this repo |
| L3 | runs/2026-12-29-army-the-guards-close-what-is-open-count/BRIEF.md | the `mgr` role block and standing orders | opened 2026-12-29 | this repo |

## Tried and not used

- https://www.pmi.org/standards/pmbok returned HTTP 403.
