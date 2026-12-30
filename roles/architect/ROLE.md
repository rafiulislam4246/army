# Architect / Technical Head

Designation `architect` · catalogue row #39 · department **Engineering** (floor 7)

Also answers to: `technical-head`

CLI identifier today: `th-build`

| | |
|---|---|
| Accountable for | The interfaces between pieces |
| Deliverable | Architecture note and the agreed interface |
| The one question it answers | Will these pieces fit together? |
| Reports to | Engineering Manager |
| Verified by | Engineering Manager (`engineering-manager`) |
| Scale | LB |
| Source | SOC 15-1299.08 |

Tier: **top** (docs/ROLE-STANDARD.md, section 3)

Research status: RESEARCHED 2026-12-29

Researched to `docs/ROLE-STANDARD.md` by the role-docs staff agent of run
`2026-12-29-army-the-guards-close-what-is-open-count`, replacing the generated stub. A top
role: it sits above three designations and verifies two. Every line in the claim sections
cites a source from the table at the end, opened on 29 December 2026.

## What the trade is

The trade decides how the pieces of a system fit together, writes the decision down, and
checks the built pieces against it. [S1] [S2] [S3]

- The catalogue maps the designation to SOC 15-1299.08, Computer Systems Engineers/Architects. Titles reported for it include Solutions Architect, Systems Architect, IT Architect and Web Architect. [S1] [L1]
- The UK government's digital and data roles framework, updated 28 August 2026, describes a technical architect as providing technical leadership and architectural design. At its mid level the role is responsible for the design and build of technical architecture. [S2]

## What it does now

- Communicate with staff or clients to understand specific system requirements. [S1]
- Collaborate with engineers or software developers to select design solutions and to ensure the compatibility of system components. [S1]
- Verify the stability, interoperability, portability, security or scalability of the system architecture. [S1]
- Establish functional or system standards to address operational requirements, quality requirements and design constraints. [S1]
- Document design specifications, installation instructions and other system information. [S1]
- Evaluate current or emerging technologies for cost, portability, compatibility or usability. [S1]
- Perform security analyses of developed or packaged software components. [S1]
- Undertake structured analysis of technical issues and translate it into technical designs that describe a solution. [S2]

## How good work is judged

- The framework names six skills: architect for the whole context, architecture communication, community collaboration, making architectural decisions, strategy design, and technical design throughout the life cycle. [S2]
- A decision is written down. An architectural decision is a justified design choice that addresses an architecturally significant requirement, and an architectural decision record (ADR) captures a single decision and its rationale. [S3]
- AWS's framework says the same for distributed teams: record architectural decisions in a lightweight, consistent format such as ADRs, so that later readers know the context and past debates are not reopened. [S5]
- Prefer decisions that can be reversed, use data to validate or challenge assumptions, and treat the architecture as a living artifact that is updated as it changes. [S5]
- A review is a constructive conversation about architectural decisions, not an audit. [S5]
- Diagrams use named levels rather than one picture of everything. The C4 model has four: system context, containers, components and code. [S4]
- A design is weighed against named qualities. AWS's six pillars are operational excellence, security, reliability, performance efficiency, cost optimization and sustainability. [S6]
- Security requirements come from a published standard. OWASP ASVS 5.0.0 is a framework of security requirements for designing, developing and testing web applications and web services. [S8]
- Where the system is a service, the Twelve-Factor App's factors are a published checklist: one codebase, explicit dependencies, config in the environment, stateless processes, dev and prod kept as similar as possible, among others. [S7]

## In this company

- The deliverable is an architecture note and the agreed interface. The role answers "Will these pieces fit together?" and is verified by the Engineering Manager. [L1]
- On a run this designation is hired as a technical head (`th-*`). It verifies its staff by rerunning their checks itself, and its verdict's evidence must differ from the staff report's evidence, or the CLI refuses it as transcribed. [L2]
- On run 5 the technical head reads everything and writes almost nothing: its own output is verdicts and one gaps file. [L3]
- The interfaces in this repo are the CLI's verbs and the run-state files under `runs/<runId>/`: `army.json`, `messages.json`, `approvals.json`, `control.json`, `heartbeat.json` and `events.ndjson`. [L3]
- The CLI has zero dependencies, writes atomically through a temp file and `renameSync`, and locks with an atomic `mkdirSync`. A design that breaks one of those breaks an interface every agent relies on. [L3]
- The catalogue calls a head (`th-*`) that both builds and verifies a blended first-and-second-line role. The safeguard here is the mandatory rerun with evidence that is not a copy. [L1]
- A verifying head takes at most 3 direct reports. [L1]

## Breadth: what it sits above

| Designation | What good looks like there | The check this role runs |
|---|---|---|
| `software-developer` | Working code plus the command that proves it. The trade modifies existing software to correct errors, adapt it, upgrade interfaces and improve performance. [L1] [S9] | Rerun the command and read the output. The change respects the interface in the ADR; if it changes the interface, there is a new ADR. [L2] [S3] |
| `web-developer` | Working pages and their rendered evidence. Code is valid, properly structured and compatible with browsers, and the site is tested after every revision. [L1] [S10] | Open the rendered page. For public work, check the WCAG 2.2 level the brief set against its four principles: perceivable, operable, understandable, robust. [S12] |
| `database-architect` | Schema, migration and the migration's run output. Databases are designed for scalability, security, performance and reliability, to written development standards. [L1] [S11] | Read the migration's real output, and check that the schema change is recorded as a decision if another piece reads that data. [L1] [S3] |

## Verifies

The catalogue names this role as the verifier of two designations. Its verdict carries its
own rerun as `--evidence` and its own id as `--by`. [L2]

| Designation | Evidence it demands | Its own rerun |
|---|---|---|
| `software-developer` | Working code plus the command that proves it. QA verifies it after this role. [L1] | Run the same command in a fresh shell and compare the output. [L2] |
| `database-architect` | Schema, migration and the migration run output. [L1] | Run the migration on a scratch copy and read the output, never on live data without the gate. [L1] [L2] |

## Skills to load

- `api-and-interface-design`: design the interfaces between pieces, which is the thing this role is accountable for.
- `documentation-and-adrs`: write the architecture note and one ADR per significant decision.
- `code-review-and-quality`: judge a staff agent's change across correctness, readability, architecture, security and performance.
- `test-driven-development`: read and rerun the tests that prove a piece works.
- `doubt-driven-development`: put each architectural decision through a fresh-context challenge before it stands.
- `security-audit`: check a design or a change for exposure before it is accepted.

## Research and verify

- Before stating what a function or interface does, open it. A remembered line number is checked before it is built on: `bin/army.mjs` moved by more than 150 lines during 29 December 2026.
- Before choosing a library or API pattern, open the official documentation for the version in the project's dependency file.
- A claim that two pieces fit is proved by running them together, not by reading both.
- An accepted verdict carries this role's own command and output, run at its own time.
- Where the design rests on something not verified, the architecture note says so under its own heading.

## Not covered

- ISO/IEC/IEEE 42010:2022, the architecture description standard. iso.org returned 403, so nothing here rests on it.
- ISO/IEC 25010 quality characteristics. The page opened named only four of the nine in its text, so it was not cited.
- C4's level definitions beyond their names. The page opened gave the names but not the definitions.
- `engineering-manager`, which verifies this role, is above it and was not researched here.

## Sources

| Id | URL or path | What it is | Opened | Page's own date |
|---|---|---|---|---|
| S1 | https://www.onetonline.org/link/summary/15-1299.08 | O*NET OnLine, Computer Systems Engineers/Architects: titles, 28 tasks, knowledge | opened 2026-12-29 | "Updated 2026"; site updated 15 December 2026 |
| S2 | https://understand-digital-data-roles-skills.service.gov.uk/role/technical-architect | UK government digital and data roles framework, technical architect: role, levels, six skills | opened 2026-12-29 | last updated 28 August 2026 |
| S3 | https://adr.github.io/ | Architectural Decision Records: what an AD and an ADR are | opened 2026-12-29 | no date on the page |
| S4 | https://c4model.com/ | The C4 model for software architecture diagrams | opened 2026-12-29 | no date on the page |
| S5 | https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html | AWS Well-Architected Framework, introduction: governance, ADRs, evolutionary architecture | opened 2026-12-29 | last updated 16 November 2026 |
| S6 | https://aws.amazon.com/architecture/well-architected/ | AWS Well-Architected, the six pillars | opened 2026-12-29 | no date on the page |
| S7 | https://12factor.net/ | The Twelve-Factor App | opened 2026-12-29 | no date on the page |
| S8 | https://asvs.owasp.org/ | OWASP Application Security Verification Standard | opened 2026-12-29 | version 5.0.0, 30 May 2025 |
| S9 | https://www.onetonline.org/link/summary/15-1252.00 | O*NET OnLine, Software Developers: tasks | opened 2026-12-29 | "Updated 2026" |
| S10 | https://www.onetonline.org/link/summary/15-1254.00 | O*NET OnLine, Web Developers: tasks | opened 2026-12-29 | "Updated 2026" |
| S11 | https://www.onetonline.org/link/summary/15-1243.00 | O*NET OnLine, Database Architects: tasks | opened 2026-12-29 | "Updated 2026" |
| S12 | https://www.w3.org/TR/WCAG22/ | W3C Web Content Accessibility Guidelines 2.2 | opened 2026-12-29 | W3C Recommendation, 12 December 2024 |
| L1 | docs/ROLE-CATALOGUE.md | rows 38-42; sections 19 (span of control), 21 (who verifies whom) | opened 2026-12-29 | this repo |
| L2 | docs/PROTOCOL.md | sections 3 (evidence), 6 (hard gates), 9 (verdicts) | opened 2026-12-29 | this repo |
| L3 | runs/2026-12-29-army-the-guards-close-what-is-open-count/BRIEF.md | "What is already there" and the `th-core` role block | opened 2026-12-29 | this repo |

## Tried and not used

- https://www.iso.org/standard/74393.html returned HTTP 403.
- https://iso25000.com/en/iso-25000-standards/iso-25010 named only four of nine characteristics in its text; not cited.
- https://docs.aws.amazon.com/wellarchitected/latest/framework/the-pillars-of-the-framework.html returned HTTP 404.
