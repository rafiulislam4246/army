# The role standard

What a researched role doc in `roles/<slug>/ROLE.md` must contain, how its tier is decided,
and the check that tells a researched doc from a guessed one. Written 29 December 2026 for
run 6, which researches every designation to it. Proven on three designations done to it in
full: `executive-secretary` (specialist), `delivery-manager` (top) and `architect` (top).

The check is a script, so nobody has to take this file's word for anything:

```
node scripts/roles-check.mjs                  0 problems, or the exact line that fails
node scripts/roles-check.mjs --about <slug>   the tier, what it sits above, what it verifies
node scripts/roles-check.mjs --list           every designation still awaiting research
node scripts/roles-check.mjs --table          the tier table in section 3, recomputed
```

Rafiul set the bar during the planning of run 5, in two halves:

> *research kore best advance skill experties dibo amra potita role k like oii industry te oii
> best advance updated all knowldge rake also research capability verify rule kono kico guess
> korbe nh*

> *jara topr role like manager researcher department head top role golar kinto sob kico
> somporke jante hbe tader onek dik theke expert hoite hbe*

Every role gets current, industry-grade expertise and the habit of checking instead of
guessing. Roles at the top have to know something about everything beneath them, from
several directions, because they judge work they did not do.

---

## 1. What a role doc is for

An agent hired with `--designation <slug>` gets `roles/<slug>/ROLE.md` and
`roles/<slug>/TRAINING.md` pasted into its prompt, and `roles/<slug>/LESSONS.md` when the role has one. So does an agent planned with a
`designation` in `plan --file`. In `bin/army.mjs`, `roleDocsFor` finds the files,
`normalizeAgent` and `cmds['hire']` attach them, and `cmds['resume']` pastes them. So the doc is what the agent knows about its trade before it reads the brief. A line saying
"you are an expert" gives it nothing. A doc that lists what the trade does today, how
the trade judges good work, and where those facts came from gives it something it can
act on and check.

A role doc is not a job ad and not a brief. The brief says what to do on this run. The
role doc says how this trade does its work anywhere, and how this company's version of the
job differs.

## 2. Two tiers

**Specialist.** Deep in one trade. It knows what that trade does now, the standard the
trade holds itself to, and the checks a practitioner runs before calling work done. Its doc
goes deep and stays narrow.

**Top role.** Broad across everything beneath it, and deep enough in each of those trades
to judge work it did not do. A top role that knows only its own trade cannot verify the
people under it. The rule that a verifier is never weaker than the builder would then mean
nothing. Its doc has everything a specialist doc has, plus a **Breadth** section with one
row for every designation beneath it. Each row says what good work looks like in that trade
and the check the top role runs to tell good from bad, with a source.

Both tiers carry a **Verifies** section when the catalogue names the designation as the
verifier of another one. A specialist that verifies another trade, such as
`qa-analyst-and-tester` verifying `software-developer`, needs depth in the trade it
verifies, though it does not sit above it.

An agent works to the higher of two tiers: the tier of its designation, and the tier of
its CLI role. `commander`, `manager` and `tech-head` are top-tier CLI roles. So is an agent
whose brief names it the run's research lead. The CLI has no `researcher` role, so the
brief must say so in words. If a top-tier agent is hired with a specialist designation, its
brief must name the designations it sits above on that run, and the doc it works from is
not enough on its own. The planner should pick a top-tier designation instead.

## 3. Which tier each designation is

The rule, applied to `bin/catalogue.json`. Anyone can apply it by hand, and
`scripts/roles-check.mjs` applies it on every run and fails if this table disagrees:

- **T1.** The designation is in the Executive department. It is **top**.
- **T2.** Any other designation's *Reports to* cell names it. It is **top**. Brackets are
  dropped, the cell is split on `,` and ` or `, and clauses starting "never" or "not" are
  dropped, so "Delivery Manager, never the Technical Head" names only the Delivery Manager.
- **S.** Everything else is a **specialist**.
- The human Owner (`owner`, row 1) is **excluded**. The Owner is Rafiul, never an agent, and
  `placeAgent` in `bin/army.mjs` refuses to hire anyone as it. So it has no role
  folder and no doc, and the check fails if one appears.

"Sits above" is the full *Reports to* chain beneath the designation, not only its direct
reports: `delivery-manager` sits above `engineering-manager`, who sits above `architect`,
who sits above `software-developer`, so all of them are in its Breadth. "Verifies" is every
designation whose *Verified by* cell names it. The counts below are those two lists; run
`--about <slug>` for the names.

Measured 30 December 2026: **96 hireable designations, 29 top, 67 specialist, 1 excluded.**

| # | Designation | Department | Tier | Rule | Sits above (Reports to chain) | Verifies |
|---|---|---|---|---|---|---|
| 1 | `owner` | Executive | excluded | human Owner, never hired | - | - |
| 2 | `chief-of-staff` | Executive | top | T1 executive | 15 | 1 |
| 3 | `delivery-manager` | Executive | top | T1 executive | 14 | 7 |
| 4 | `function-head` | Executive | top | T1 executive | - | 3 |
| 5 | `chief-operating-officer` | Executive | top | T1 executive | - | - |
| 6 | `controller` | Finance and Accounting | top | T2 line-manages | 9 | 7 |
| 7 | `project-accountant` | Finance and Accounting | top | T2 line-manages | 1 | 1 |
| 8 | `budget-analyst` | Finance and Accounting | specialist | S | - | 1 |
| 9 | `cost-estimator` | Finance and Accounting | specialist | S | - | - |
| 10 | `financial-analyst` | Finance and Accounting | specialist | S | - | - |
| 11 | `bookkeeping` | Finance and Accounting | specialist | S | - | 1 |
| 12 | `payroll-and-timekeeping-clerk` | Finance and Accounting | specialist | S | - | - |
| 13 | `sales-manager` | Sales | top | T2 line-manages | 6 | 1 |
| 14 | `account-executive` | Sales | specialist | S | - | - |
| 15 | `sales-engineer` | Sales | specialist | S | - | - |
| 16 | `sales-development-rep` | Sales | specialist | S | - | - |
| 17 | `sales-operations` | Sales | top | T2 line-manages | 1 | - |
| 18 | `proposal` | Sales | specialist | S | - | - |
| 19 | `order-clerk` | Sales | specialist | S | - | - |
| 20 | `marketing-manager` | Marketing | top | T2 line-manages | 11 | 3 |
| 21 | `advertising-and-promotions-manager` | Marketing | specialist | S | - | - |
| 22 | `market-research-analyst` | Marketing | specialist | S | - | - |
| 23 | `search-marketing-strategist` | Marketing | specialist | S | - | - |
| 24 | `content-writer` | Marketing | specialist | S | - | - |
| 25 | `editor` | Marketing | top | T2 line-manages | 1 | 4 |
| 26 | `proofreader` | Marketing | specialist | S | - | - |
| 27 | `public-relations-manager` | Marketing | top | T2 line-manages | 1 | 1 |
| 28 | `public-relations-specialist` | Marketing | specialist | S | - | - |
| 29 | `business-development-manager` | Business Development | top | T2 line-manages | 3 | 1 |
| 30 | `partnerships-lead` | Business Development | specialist | S | - | - |
| 31 | `agent` | Business Development | specialist | S | - | - |
| 32 | `market-entry-analyst` | Business Development | specialist | S | - | - |
| 33 | `corporate-strategist` | Business Development | specialist | S | - | - |
| 34 | `head-of-product` | Product | top | T2 line-manages | 5 | - |
| 35 | `product-manager` | Product | top | T2 line-manages | 3 | 1 |
| 36 | `systems-analyst` | Product | specialist | S | - | - |
| 37 | `technical-writer` | Product | specialist | S | - | 1 |
| 38 | `user-researcher` | Product | specialist | S | - | - |
| 39 | `engineering-manager` | Engineering | top | T2 line-manages | 7 | 4 |
| 40 | `architect` | Engineering | top | T2 line-manages | 3 | 2 |
| 41 | `software-developer` | Engineering | specialist | S | - | - |
| 42 | `web-developer` | Engineering | specialist | S | - | - |
| 43 | `database-architect` | Engineering | specialist | S | - | 1 |
| 44 | `systems-administrator` | Engineering | specialist | S | - | - |
| 45 | `qa-analyst-and-tester` | Engineering | specialist | S | - | 3 |
| 46 | `information-security-analyst` | Engineering | top | T2 line-manages | 1 | 1 |
| 47 | `penetration-tester` | Engineering | specialist | S | - | - |
| 48 | `it-project-manager` | Engineering | specialist | S | - | - |
| 49 | `devops-engineer` | Engineering | specialist | S | - | - |
| 50 | `prompt-and-evals-engineer` | Engineering | specialist | S | - | - |
| 51 | `art-director` | Design | top | T2 line-manages | 4 | 3 |
| 52 | `web-and-digital-interface-designer` | Design | specialist | S | - | - |
| 53 | `graphic-designer` | Design | specialist | S | - | - |
| 54 | `motion` | Design | specialist | S | - | - |
| 55 | `design-reviewer` | Design | specialist | S | - | 1 |
| 56 | `analytics-lead` | Data and Analytics | top | T2 line-manages | 6 | 3 |
| 57 | `data-scientist` | Data and Analytics | specialist | S | - | - |
| 58 | `business-intelligence-analyst` | Data and Analytics | specialist | S | - | - |
| 59 | `data-engineer` | Data and Analytics | specialist | S | - | - |
| 60 | `statistician` | Data and Analytics | top | T2 line-manages | 1 | 2 |
| 61 | `operations-research-analyst` | Data and Analytics | specialist | S | - | - |
| 62 | `statistical-assistant` | Data and Analytics | specialist | S | - | 1 |
| 63 | `support-manager` | Customer Success and Support | top | T2 line-manages | 4 | 1 |
| 64 | `customer-success-manager` | Customer Success and Support | specialist | S | - | - |
| 65 | `customer-service-representative` | Customer Success and Support | specialist | S | - | - |
| 66 | `technical-support-specialist` | Customer Success and Support | specialist | S | - | - |
| 67 | `onboarding` | Customer Success and Support | specialist | S | - | - |
| 68 | `general-and-operations-manager` | Operations | top | T2 line-manages | 2 | 2 |
| 69 | `quality-control-systems-manager` | Operations | specialist | S | - | - |
| 70 | `logistician` | Operations | specialist | S | - | - |
| 71 | `purchasing-manager` | Operations | top | T2 line-manages | 1 | 1 |
| 72 | `purchasing-agent` | Operations | specialist | S | - | - |
| 73 | `production-planning-and-expediting-clerk` | Operations | specialist | S | - | - |
| 74 | `management-analyst` | Operations | specialist | S | - | - |
| 75 | `session-continuity-coordinator` | Operations | specialist | S | - | - |
| 76 | `human-resources-manager` | People / HR | top | T2 line-manages | 5 | 4 |
| 77 | `hr-specialist` | People / HR | specialist | S | - | - |
| 78 | `training-and-development-manager` | People / HR | top | T2 line-manages | 1 | 1 |
| 79 | `training-and-development-specialist` | People / HR | specialist | S | - | - |
| 80 | `compensation-benefits-and-job-analysis-specialist` | People / HR | specialist | S | - | - |
| 81 | `human-resources-assistant` | People / HR | specialist | S | - | - |
| 82 | `general-counsel` | Legal and Compliance | top | T2 line-manages | 1 | 5 |
| 83 | `compliance-manager` | Legal and Compliance | top | T2 line-manages | 2 | 2 |
| 84 | `compliance-officer` | Legal and Compliance | specialist | S | - | - |
| 85 | `regulatory-affairs-specialist` | Legal and Compliance | specialist | S | - | - |
| 86 | `internal-auditor` | Legal and Compliance | specialist | S | - | 5 |
| 87 | `financial-risk-specialist` | Legal and Compliance | specialist | S | - | - |
| 88 | `security-management-specialist` | Legal and Compliance | specialist | S | - | - |
| 89 | `paralegal` | Legal and Compliance | specialist | S | - | - |
| 90 | `administrative-services-manager` | Administration / Front office | top | T2 line-manages | 6 | 4 |
| 91 | `executive-secretary` | Administration / Front office | specialist | S | - | - |
| 92 | `receptionist-and-information-clerk` | Administration / Front office | top | T2 line-manages | 1 | 1 |
| 93 | `office-clerk-general` | Administration / Front office | specialist | S | - | - |
| 94 | `document-management-specialist` | Administration / Front office | specialist | S | - | - |
| 95 | `meeting-convention-and-event-planner` | Administration / Front office | specialist | S | - | - |
| 96 | `data-entry-keyer` | Administration / Front office | specialist | S | - | - |
| 97 | `switchboard-operator` | Administration / Front office | specialist | S | - | - |

## 4. What a researched doc contains

Sections in this order, each heading spelled exactly as here, because the check finds them
by name. The header block at the top stays as the catalogue generates it: the `# Name`
heading, the `Designation \`slug\`` line with `department **Name** (floor N)`, and the card
table with *Accountable for*, *Deliverable*, *The one question it answers*, *Reports to*,
*Verified by* and *Scale*. The dashboard's `/roles` cards and `readRoleText` read those
cells (`dashboard/components/sections/roles/parse.ts`, `dashboard/lib/skills.ts`), and
`test/roles-cards.test.js` fails if one is missing. The generator marker comment on line 1
is removed, so that `node bin/catalogue-check.mjs --write` keeps the file as hand-written
and does not overwrite it.

| Section | What it is for | Where its sources come from |
|---|---|---|
| `Tier:` and `Research status:` lines | The tier from section 3, and the date the research was done | Section 3 of this file; the date you did the work |
| `## What the trade is` | One short paragraph and the official titles, so the agent knows which trade it is in | The national occupational standard for the SOC code in the catalogue's *Source* column: the O*NET OnLine summary page, the BLS Occupational Outlook Handbook, and, for digital roles, the UK government's digital and data roles framework |
| `## What it does now` | The trade's real tasks today, as bullets | The same occupational standard's task list. O*NET marks every page with the year it was updated. Use the current one |
| `## How good work is judged` | The standard the trade holds itself to, and the checks a practitioner runs before calling work done | The trade's own standards body or certification body, read on that body's own page or PDF, and frameworks published by the people who own them (the Scrum Guide by its authors, DORA by DORA, the Well-Architected Framework by AWS) |
| `## How the best in this trade actually work` | **Required on every doc. Section 11 is the whole rule.** The named methods the best practitioners run, each with its primary source, its number where one exists, and its evidence grade. Methods somebody can run on Monday, not principles | The primary source for each method, per section 11 and its department table |
| `## In this company` | What is different here: the deliverable, who verifies it, the CLI verbs and the hard gates that bind it, what the catalogue says does not carry over | Local files, cited as `L` sources: `docs/ROLE-CATALOGUE.md`, `docs/PROTOCOL.md`, `bin/*.mjs` by function name (line numbers move), run records |
| `## Breadth: what it sits above` | **Top tier only.** One table row per designation beneath it: what good work looks like there, and the check this role runs to judge it | The occupational standard for that designation, plus that trade's own standard |
| `## Verifies` | Only when the catalogue names this role as a verifier. One row per designation it verifies: the evidence it demands and the rerun it does | The catalogue's *Verified by* and *Deliverable* cells, plus the trade standard of the work being verified |
| `## Skills to load` | Skill names, one per bullet, each with what it is for in this trade | Only names that resolve on this laptop (section 6) |
| `## Research and verify` | How this role checks a fact before it states it: where it looks first, what counts as proof in this trade, and what it says when it cannot verify something | The sources above, applied to this trade |
| `## Not covered` | What the research did not establish, so nobody reads silence as coverage | Your own notes |
| `## Sources` | One table row per source: id, URL or path, what it is, opened date, the page's own date | Everything cited above |
| `## Tried and not used` | Pages you tried and could not read (403, 404, paywall, PDF that would not parse), so the next researcher does not retry them blindly. Never cited | Your own notes |

**Source table format**, one row each, ids `S1`, `S2`... for the web and `L1`, `L2`... for
local files:

```
| S1 | https://www.onetonline.org/link/summary/43-6011.00 | O*NET OnLine 43-6011.00 summary | opened 2026-12-29 | "Updated 2026"; site updated 15 Dec 2026 |
| L1 | docs/ROLE-CATALOGUE.md | row 91 and section 25 | opened 2026-12-29 | this repo |
```

**Not a source:** a blog post, a Q&A answer, an exam-prep site, a vendor's marketing page
about someone else's standard, a search-result snippet, an AI summary, or anything
remembered. The one exception is an `unverified` line in *How the best in this trade
actually work*: it cites the secondary page it came from, and section 11 says what else it
must carry. If the standards body's own page refuses you, list it under *Tried and not
used* and find the fact somewhere primary, or leave it out. The CAP domains in
`roles/executive-secretary/ROLE.md` came from IAAP's own handbook PDF for this reason.
IAAP's web page returned 403, and the exam-prep sites that did answer gave domain names
that disagreed with each other.

## 5. The no-guess rule, as a check someone else can apply

A doc passes when every item below holds. R1 to R9 are mechanical, and
`scripts/roles-check.mjs` runs all of them on every doc marked RESEARCHED. M1 to M4 need a
person, because no script can read a web page and judge whether it says what the doc
claims.

| | The check | How it is applied |
|---|---|---|
| R1 | Every required section from section 4 is present, by its exact heading, *How the best in this trade actually work* included. A top-tier doc has Breadth; a doc whose designation verifies others has Verifies | Script |
| R2 | Every bullet and every table body row in *What the trade is*, *What it does now*, *How good work is judged*, *How the best in this trade actually work*, *In this company*, *Breadth* and *Verifies* carries at least one `[S#]` or `[L#]` citation. An uncited line fails, however obvious it seems | Script |
| R3 | Every cited id is defined in *Sources*. Every `S` row has an `https://` URL and an opened date no later than the doc's research date and no more than 365 days old. Every `L` row names a file that exists | Script |
| R4 | A top-tier doc's Breadth names, in backticks, every designation beneath it (section 3) | Script |
| R5 | Verifies names, in backticks, every designation whose *Verified by* names this one | Script |
| R6 | Every skill in *Skills to load* resolves under `~/.claude/skills-library/<name>/SKILL.md`, `~/.claude/skills/<name>/SKILL.md` or a plugin's `skills/<name>/`. These are the same roots `hire` uses to refuse a skill (`resolveSkill` in `bin/army.mjs`) | Script |
| R7 | A RESEARCHED doc does not carry the generator marker | Script |
| R8 | Nothing listed under *Tried and not used* is cited | Script |
| R9 | *How the best in this trade actually work* names at least one method. Every list item in it is a `- ` bullet, not `*`, `+` or a number, and ends in its grade in backticks: `strong`, `weak` or `unverified`, with nothing after it | Script |
| M1 | **Spot check.** The reviewer picks three cited lines at random, at least one from Breadth if the doc has it, opens the source, and finds the claim there. The doc may summarise in its own words, but the fact must be on the page. One miss fails the doc | Reviewer, by hand |
| M2 | **Primary.** Every `S` source is the body that owns the fact (section 4 "Where its sources come from"), not a page about it. A source cited only by `unverified` lines is exempt | Reviewer, by hand |
| M3 | **Current.** Where the trade has a dated standard (a guide version, a "last updated" line), the doc names it, and nothing in the doc contradicts the current version | Reviewer, by hand |
| M4 | **Practice.** In *How the best in this trade actually work*, every method is a method and not a principle, its source is the primary one, and its grade is the one section 11 allows for that evidence. One wrong grade fails the doc | Reviewer, by hand |

**M4 starts where R9 stops.** The script proves the section is there, that every method cites
a source and that every method ends in a grade. It cannot tell a method from a principle, or
a grade that was earned from one that was typed. So `0 problems` means the section is
complete in form, and M4 is still needed.

A claim that cannot be sourced does not go in. If it matters, it goes under *Not covered*
as a question, not in the doc as an answer.

## 6. Skills

A skill name goes in only if it resolves on this laptop (R6). Check it before you write it.
`hire --skills` refuses a name that does not resolve, and an agent told to load a skill
that is not there works from memory without saying so. `~/.claude/skills-library/INDEX.md`
describes the library, but not every folder in it is listed there, so check the folder.
`~/.claude/skills/` holds the rest. A skill is listed for
what it does in this trade, in one line, and no skill is listed only because it exists.

## 7. The research status marker

Every `ROLE.md` carries exactly one of these two lines, on its own:

```
Research status: NOT YET RESEARCHED
Research status: RESEARCHED 2026-12-29
```

The first exact string, `Research status: NOT YET RESEARCHED`, marks every doc that is
still the catalogue row and nothing more. `grep -rl "Research status: NOT YET RESEARCHED"
roles/` is run 6's worklist. All 92 docs started with that line on 29 December 2026:
the 50 created that day, and the 42 that already existed, because those 42 were never
anything more than generated text. Nothing generated passes as researched. A doc moves to
RESEARCHED only when it passes R1 to R9 and a second person has applied M1 to M4.

**Forty-seven docs are RESEARCHED today:** `executive-secretary`, `delivery-manager`, `architect`,
`software-developer`, `web-developer`, `qa-analyst-and-tester`,
`web-and-digital-interface-designer`, `chief-of-staff`, `systems-analyst`,
`document-management-specialist`, `quality-control-systems-manager`, `editor`,
`content-writer`, `design-reviewer`, `systems-administrator`, `engineering-manager`,
`information-security-analyst`, `motion`, `switchboard-operator`, `prompt-and-evals-engineer`,
`devops-engineer`, `database-architect`, `graphic-designer`, `marketing-manager`,
`search-marketing-strategist`, `technical-writer`, `proofreader`, `session-continuity-coordinator`,
`sales-development-rep`, `proposal`, `advertising-and-promotions-manager`, `sales-manager`,
`account-executive`, `customer-success-manager`, `market-research-analyst`, `controller`,
`general-counsel`, `support-manager`, `product-manager`, `bookkeeping`,
`customer-service-representative`, `onboarding`, `user-researcher`, `project-accountant`,
`financial-analyst`, `sales-operations` and `technical-support-specialist`. The first three were
written before section 11 existed and gained *How the best in this trade actually work* on
30 December 2026. `scripts/roles-check.mjs` now refuses a RESEARCHED
doc without that section, and prints `47 researched`, each `(passes R1-R9)`, and
`49 awaiting research`. So the count today is **47 of 96**.

Each doc also carries one `Tier: **top**` or `Tier: **specialist**` line, which the
check compares with section 3.

Every doc awaiting research is generated. `node bin/catalogue-check.mjs --write` rewrites
it from `roleMarkdown()` in `bin/catalogue.mjs`, which writes the status line and takes the
tier from section 3's table. A researched doc has no generator marker, so `--write` leaves
it alone.

## 8. TRAINING.md

Every role folder has a `TRAINING.md`: a `# Training — <slug>` header, two lines on what the
file is, one line saying that only `node bin/army.mjs train <slug> --note "<lesson>"` writes
to it, and an empty body. `train` appends each lesson as `## <n>. <date>` (`cmds['train']` in
`bin/army.mjs`) and `train --forget <n>` removes one by splitting on `## `. That is why the
header carries no `## ` line: a header with one would be counted as lesson 1. `hire` lists
the file in `paste into the prompt:` whenever it exists, through `roleDocsFor`, and
`resume` pastes its text under "What Rafiul has taught this role". Lessons are Rafiul's
words. No agent writes there on its own account, and `catalogue-check --write` never opens
the file (`bin/catalogue-check.mjs` header).

Some roles also have a `LESSONS.md`: lessons from this system's own mistakes in
`docs/MISTAKES.md`, in the system's words. Only `node bin/army.mjs lesson <number> --run <id>
--approval <askId>` writes to it, and only for lessons Rafiul approved. `resume` pastes it under
its own heading, apart from what Rafiul has taught. No researcher edits it.

## 9. Doing one, cold

For a researcher who has read nothing but this file:

1. `node scripts/roles-check.mjs --about <slug>` gives the tier, what it sits above and what
   it verifies.
2. Read the catalogue row in `docs/ROLE-CATALOGUE.md` for the slug, and any section the
   row points to. Its *Source* column names the SOC code.
3. Open the O*NET summary for that code (`https://www.onetonline.org/link/summary/<code>`),
   and the BLS handbook page or the UK digital roles framework page where one exists. Note
   the page's own date.
4. Find the trade's own standard or certification body and open its page or PDF. If it
   refuses, record that under *Tried and not used* and look for the same fact elsewhere
   from a primary source.
5. Top tier: for every designation beneath it, open that designation's O*NET page and one
   trade standard, and write its Breadth row: what good looks like and the check you run.
6. Write the doc in section 4's order. Every line in a claim section ends in a citation.
7. Name skills only after checking each one resolves.
8. Run `node scripts/roles-check.mjs` until it prints `0 problems`. Then hand it to a second
   person for M1 to M4.

## 10. The three proof docs

| Designation | Tier | Sits above | Verifies | Web sources opened |
|---|---|---|---|---|
| `executive-secretary` | specialist | - | - | O*NET 43-6011.00, the BLS Occupational Outlook Handbook, the IAAP CAP handbook PDF |
| `delivery-manager` | top | 14 | 7 | O*NET 13-1082.00, the UK digital roles framework delivery manager page, the Scrum Guide 2020, DORA, the GDS Service Standard, plus one O*NET page per trade beneath it |
| `architect` | top | 3 | 2 | O*NET 15-1299.08, the UK digital roles framework technical architect page, adr.github.io, the C4 model, the AWS Well-Architected Framework, the Twelve-Factor App, OWASP ASVS, WCAG 2.2, plus O*NET for the three trades beneath it |

Each is checked by `node scripts/roles-check.mjs` and carries its own Sources table with the
opened date. The last column lists the sources of the first version. The section added on
30 December 2026 brought more, and they are in each doc's own table.

## 11. How the best in this trade actually work

Every role doc must say how the best people in that trade do the work, not only what the
job is accountable for. The audit calls it the third required section; it was added 30 December 2026. No
role doc counts as researched without it, however good the rest of it is.

Rafiul, 30 December 2026:

> "joto gola role tader edvance upgraded knowldge thakbe like manager, dev akjon senior
> manager dev head kivabe kaj kore proven advance method"

> "marketer best marketing strategy jana thakbe"

> "sales person best sales knowldge thakbe real world"

**The gap was real, and it was in the docs already called researched.** Until 30 December
2026, `architect/ROLE.md` and `delivery-manager/ROLE.md` rested on sources such as SOC
15-1299.08 and the UK government digital and data roles framework. Those sources say what the job is *accountable for*. They do not say how
the best people in it *work*. A senior engineering manager does not need telling that
they are accountable for delivery. They need the practices that make delivery happen.

### What goes in the section

Named, current, proven methods. For each one: what it is, the primary source, the number
where a number exists, and the limit of the evidence. Something an agent can run on
Monday morning. Not principles, not values, not a restatement of the accountability
already in *What the trade is*.

Each method is one bullet in this shape:

```
- **<The method, named.>** <What it is and how it is run.> <The number, if the source gives one.> <The limit of the evidence.> [S#] `strong`
```

Keep each bullet on one line of the file, however long. The check reads line by line, so a
citation on a wrapped second line counts as missing. The last word is the grade: `strong`,
`weak` or `unverified`.

### Two rules, and they live in the section's own text

**1. Every method carries its evidence grade**, on the same line, the way section 4 of
`AUDIT-2026-12-30.md` does it, so a reader never has to guess how much weight it carries.

| Grade | Means | What an agent may do with it |
|---|---|---|
| `strong` | Somebody measured it, and you opened the study or the measuring body's own page. Say on the line if it is a survey or a correlation and not an experiment. Or: the body that owns a standard or metric says what it is | Act on it, inside the limit stated |
| `weak` | Respected practitioners' own guidance, read at its source, with no measurement behind it. A famous company's name does not raise it to `strong` | Use it as a default. Drop it when this project's own numbers disagree |
| `unverified` | Found only in a secondary page. The line says so and says what would confirm it | Do not act on it. Confirm it first |

**2. A role doc that states a blog number as fact is worse than a role doc that says
nothing, because an agent will act on it.** Silence costs an agent one lookup. A
confident wrong number costs a wave of work built on it. Where the research turned up
only practitioner opinion, the line says so.

### Worked example: engineering manager and dev head

From `AUDIT-2026-12-30.md` Wave 2b, with every source opened again on 30 December 2026.
Two of the audit's lines changed when the primary page was read: which guide gives which
size, and what rework rate counts. Start from these for this role.

- **Small changelists.** Send one small change for review, then start the next on top of it. Google's review guide says *"100 lines is usually a reasonable size for a CL, and 1000 lines is usually too large"*; *Software Engineering at Google* says about 200 lines. Both are Google's judgement, and neither page gives a measurement for the limit. [S1] [S2] `weak`
- **Read the delivery metrics as one set.** Do not trade speed for stability: DORA reports that top performers do well on all five of its metrics and low performers do poorly. The page says the metrics are correlated for most teams; it is not an experiment. [S3] `strong`
- **Track deployment rework rate.** It is DORA's fifth metric: the share of deployments that are unplanned and happen because of an incident in production. It is close to the audit's send-back rate but not the same: ours counts work returned before release. Strong for what the metric is, which DORA owns; the page gives no target number. [S3] `strong`
- **Put testing and fast feedback in place before adding AI volume.** DORA calls AI an amplifier of an organisation's strengths and dysfunctions, and associates higher AI adoption with more throughput and more instability. The association is DORA's finding; the advice to build the tests first is our reading of it. [S4] `weak`

| | Source | What it is | Opened | The page's own date |
|---|---|---|---|---|
| S1 | https://google.github.io/eng-practices/review/developer/small-cls.html | Google engineering practices, "Small CLs" | opened 2026-12-30 | none shown |
| S2 | https://abseil.io/resources/swe-book/html/ch09.html | *Software Engineering at Google*, chapter 9, code review | opened 2026-12-30 | none noted |
| S3 | https://dora.dev/guides/dora-metrics-four-keys/ | DORA, software delivery performance metrics | opened 2026-12-30 | 5 January 2026 |
| S4 | https://dora.dev/insights/balancing-ai-tensions/ | DORA, on its 2025 report's AI findings | opened 2026-12-30 | 10 March 2026 |

### Worked example: delivery manager and senior manager

The same treatment, on four things: work-in-progress limits and how they are set, what a
manager owns against what a technical head owns, how a decision is recorded so it is not
reopened (`DECISION-MODEL.md` is the local half of this), and how a queue is measured
rather than felt. Each with its primary source and its grade.

### What the section must hold, per department

From `AUDIT-2026-12-30.md` Wave 2e. The requirement is the same on all 96 docs; the
research is targeted per department.

| Department | What the third section must hold |
|---|---|
| **Engineering** | How a dev head actually runs the work: changelist size and why, how review time is bought, which delivery numbers move together, how AI changes the volume. Primary sources, not blogs |
| **Executive / management** | How a senior manager orders work, limits work-in-progress, records a decision so it is not reopened, and measures a queue instead of feeling it |
| **Marketing** | The current strategy, by channel, with what is measured. Start inside the house: the audit counted 39 marketing, SEO, ads, copy, brand, launch or growth skills in our library. Point at the ones that fit first, then research the gaps |
| **Sales** | Real-world practice: how a pipeline is actually qualified, what moves a named opportunity, what a proposal must contain, where deals die. Evidence-graded like the rest |
| **Design, data, legal, finance, ops, HR, support, admin** | The same treatment, each against its own trade's primary source |

The honesty rule stands for all of them. A sales role doc that says "always do X" because
a blog said so is worse than one that says nothing, because the agent will do X.

**Measure:** a role doc is researched only when it has every section that section 4 requires,
this one included, and every method here names a source and carries a grade. Today, counted on
31 December 2026: **47 of 96.**
