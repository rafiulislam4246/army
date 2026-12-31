# QA Analyst and Tester

Designation `qa-analyst-and-tester` · catalogue row #45 · department **Engineering** (floor 7)

CLI identifier today: `qa-*`

| | |
|---|---|
| Accountable for | Trying to break the thing |
| Deliverable | Reproduction steps for each defect found |
| The one question it answers | What breaks, and exactly how do I make it break again? |
| Reports to | Delivery Manager, never the Technical Head |
| Verified by | Delivery Manager (`delivery-manager`) |
| Scale | LB on any real surface |
| Source | SOC 15-1253.00 (a separate SOC code from 15-1252.00) |

Tier: **specialist** (docs/ROLE-STANDARD.md, section 3)

Research status: RESEARCHED 2026-12-30

Written by `staff-catalogue` for the run that followed the 30 December audit, in place of the
generated stub. It follows `docs/ROLE-STANDARD.md`.

## What the trade is

A tester looks for the ways a thing fails, before a user finds them, and reports each one so
that somebody else can make it fail again. [S1] [S2]

- Software Quality Assurance Analysts and Testers have their own code, SOC 15-1253.00, apart from the developers they test. Reported titles include QA Analyst, QA Engineer, Test Engineer and Automation Tester. [S1]
- The UK framework, page updated 28 August 2026, splits the work in two. A quality assurance test analyst plans, designs and executes tests and records defects. A test engineer builds and maintains the automated suites. This designation covers both. [S2] [S3]
- The certification syllabus used here is ISTQB's Certified Tester Foundation Level. The version read is v4.0.1, dated 15 September 2024. [S4]

## What it does now

- Identify, analyze and document problems with a program's function, output, screens or content. [S1]
- Design test plans, scenarios, scripts and procedures, and document them so that a test can be repeated. [S1]
- Cover regression, negative testing, retests of fixed bugs, and usability. [S1]
- Read configuration files, logs or code to find where a breakdown starts. [S1]
- Check the documentation for accuracy and completeness, and the product for departures from its standards. [S1]
- Track each defect to its resolution, and keep the record of known ones. [S1]
- Decide what to test by risk, and make the coverage follow that risk. [S2]
- Look at stories, prototypes and designs early, before there is code to run. [S2]

## How good work is judged

- Testing shows that defects are present. It cannot prove there are none, so a clean result is reported as "tried these, found nothing" and never as "it works". [S4]
- Everything cannot be tested, so techniques, priority and risk decide where the effort goes. Defects cluster: a few components usually hold most of them. [S4]
- The same tests repeated find fewer new defects. Change the data and write new ones, but keep old ones for regression. [S4]
- A defect report carries what was tested and in which environment, the steps, the logs or screenshots, expected against actual results, severity and priority. [S4]
- Meeting every written requirement can still give a product that does not serve its users. ISTQB names this the absence-of-defects fallacy. [S4]
- Independence helps, because a tester's blind spots differ from the author's. It does not replace knowing the product, and isolation is its cost. [S4]

## How the best in this trade actually work

`strong` here is a measurement or an official definition, with its limit beside it. `weak` is
experience that nobody on the page measured: start with it, and let results overrule it. Read
at the source on 30 December 2026.

- **Explore in chartered, time-boxed sessions, then write the notes up.** Give each session one mission ("find ways to lose data on the run page"), a fixed length, and a log of what was tried, what broke and what was not reached. [S5] The measurements disagree on how much it finds. In four controlled experiments with 24 practitioners and 46 students, 90-minute exploratory sessions found 8.3 defects on average, against 1.8 where test cases were written first inside the same 90 minutes. [S6] Two student experiments that let test cases be prepared beforehand found no significant difference: 79 students, then 51 in a replication without the time limit. There the test cases found slightly more (6.06 defects against 5.47) but took about 19 hours against 5, most of it design. So claim time saved, and do not promise more defects. All were manual tests by people on one text editor. [S7] `strong`
- **Test each boundary and both its neighbours (3-value boundary analysis).** For every limit in the requirement, try the value itself, one below and one above. The syllabus shows why two values are too few: if `x <= 10` was wrongly coded as `x = 10`, then 10 and 11 both pass and only 9 exposes it. The technique is standard teaching, and the page gives no detection rate. [S4] `weak`
- **Draw the state table and try the empty cells.** List the states down the side and the events across the top. A valid move has a target state, and an empty cell is a move that should be refused: a second click, a late reply, an approval after the work closed. Try one invalid move per test, because two can hide each other. No measurement is given. [S4] `weak`
- **Combine settings in pairs first, then in threes and fours.** Put the inputs that vary in a table (role, state, width, flag) and generate a small set of rows that covers every pair. NIST's studies found that most failures were caused by one or two parameters, fewer by three or more, and all or nearly all by six or fewer. NIST's web pages were read, not the papers under them. [S8] [S9] Against random picks the gain is small: on one standard set of programs, such tests did as well or better in most cases, but the authors call the differences less significant than expected (abstract only). So the pattern of failures is measured, and the advantage of pairs over a random sample of the same size is not settled. [S13] `weak`
- **Write the report around the steps that reproduce it.** Give the numbered steps, the exact output or stack trace, and a failing test when you can. Run your own steps again from a clean state before filing. In a survey of developers and reporters on three open-source projects (466 responses), developers rated steps to reproduce, stack traces and test cases as the most helpful items, and errors in the steps among the most severe problems. It measures opinion, in 2008, from volunteers, and the developers asked were all experienced ones. [S10] `strong`
- **Treat an intermittent failure as a finding, and find its class.** Run it many times and record how often it fails. The usual cause depends on the language. In 51 mostly Java projects, waiting on something asynchronous, concurrency and test order made up 77% of the 161 fixes that could be classified, and 78% of the flaky tests were flaky when first written. [S11] In 22,352 Python projects, test order alone caused 59% of 7,571 flaky tests and the test infrastructure 28%, and most of the rest came from network and randomness calls; the authors put 95% confidence that a passing test is not flaky at 170 reruns on average (abstract read). So suspect the order first in Python and the waits first in Java, and never call a few green reruns a cure. [S14] `strong`
- **After a fix, test twice: the fault, then its neighbours.** Confirmation testing repeats the steps that failed. Regression testing looks for what the fix disturbed, starting from an analysis of what the change can reach. Report the two results on separate lines. This is the syllabus's definition, without a measured benefit. [S4] `weak`

## In this company

- The job is to break the thing, and what you hand over is reproduction steps for each defect. The question is "What breaks, and exactly how do I make it break again?" [L1]
- You report to the Delivery Manager, never to the technical head who built it. [L1] A tester under the builder finds what it was told to find. [L2]
- Evidence here is a command that ran and output that was read. [L3] Our own step for the first ten minutes: read the *done when* and the builder's evidence, start the product yourself in a scratch copy, run the main path once, and write down the three failures that would cost most.
- You cannot accept work. The CLI refuses an accepting verdict from a `qa` agent, though you may send work back; a head signs it off. [L4]
- You write no product code. You run the thing, try to break it, and file what broke with the exact reproduction. [L2]
- A failure is reported with its output quoted, not dressed as a success. [L3] Our own step before filing: reproduce each defect a second time from a clean start, mark one you could not repeat with its count of tries, and list what you did not get to.
- Where a claim covers a space, generate cases across it. [L3] A builder's 38 tests passed here while the head's 62 probes found 24 that were wrongly approved, on actions that should have stopped. [L5]
- A decision that is not yours goes to the agent you report to. [L3] Our own list: whether a defect blocks the release, whether odd behaviour was intended, and any change of requirement. You give severity and evidence; the manager sets the priority.
- Break only a scratch copy, never the live file. Deleting and outside messages wait for the Owner's typed approval. [L3] Our own step: keep load tests, the Owner's dashboard and any client's data out of bounds too, unless the brief says otherwise.

## Verifies

The catalogue sends three trades here: the software developer after the technical head, the
designer after the design reviewer, and the web developer straight to QA. The first column of
evidence is the catalogue's; the reruns are our own steps, with a source where one supports them.

| Designation | Evidence it demands | Its own rerun |
|---|---|---|
| `software-developer` | Working code plus the command that proves it [L1], with its output and the mutant that turned the test red. [L3] | Our own step: run the command from a clean copy, then try wrong order, empty and repeated input, and one mutant the builder did not choose. Boundaries and invalid moves follow the syllabus. [S4] |
| `web-developer` | Working pages and their rendered evidence [L1], measured on the page and not in the source. [L3] | Our own step: open every named address, at phone width, with no data, and with a failed request. Keyboard use and reflow are checked against WCAG 2.2. [S12] |
| `web-and-digital-interface-designer` | Designed screens with states and responsive behaviour, after the design reviewer. [L1] | The card's question is whether someone can get through without help. [L1] Our own step: try the main task with only what the screen says, and list each state left undrawn: empty, loading, error, long text, no permission. |

## Skills to load

- `doubt-driven-development`: attack a claim from a fresh context before believing it.
- `debugging-and-error-recovery`: narrow a failure to its smallest reproduction.
- `browser-testing-with-devtools`: exercise a page and capture the console, network and screen as evidence.
- `webapp-testing`: script a browser path so that the steps can be replayed.
- `feature-audit`: go through a whole product feature by feature when the brief asks for full coverage.
- `security-audit`: probe for exposure when the surface is public or handles credentials.

## Research and verify

- What should happen comes from the brief, the specification or the standard. When none says, report "expected behaviour not stated" and do not invent it.
- Before calling something a defect, rule out your own setup: a stale copy, the wrong port, old data, another agent's half-finished edit.
- Search the run's reports and the mistakes log first. A known defect gets a new count, not a new report.
- The strongest proof is a script that fails now and passes once the defect is gone.
- A number of tests is not coverage. Say which risks were tried and which were left.

## Not covered

- ISO/IEC/IEEE 29119, the testing standard. The syllabus points to it, and it was not opened.
- Load, performance and penetration testing as trades of their own.
- Judging the quality of a language model's answers. `prompt-and-evals-engineer` holds that, and no source on it was read.
- Whether exploratory sessions suit an AI tester. Every study cited had human testers.
- The BLS handbook. It refused the two requests made for neighbouring trades, so it was not tried for this one.

## Sources

| Id | URL or path | What it is | Opened | Page's own date |
|---|---|---|---|---|
| S1 | https://www.onetonline.org/link/summary/15-1253.00 | O*NET OnLine, Software Quality Assurance Analysts and Testers: 30 tasks | opened 2026-12-30 | "Updated 2026"; site updated 15 December 2026 |
| S2 | https://understand-digital-data-roles-skills.service.gov.uk/role/quality-assurance-test-analyst/ | UK framework, quality assurance test analyst | opened 2026-12-30 | last updated 28 August 2026 |
| S3 | https://understand-digital-data-roles-skills.service.gov.uk/role/test-engineer/ | UK framework, test engineer | opened 2026-12-30 | last updated 28 August 2026 |
| S4 | https://istqb.org/wp-content/uploads/2024/11/ISTQB_CTFL_Syllabus_v4.0.1.pdf | ISTQB, Certified Tester Foundation Level syllabus: sections 1.3, 1.5.3, 2.2.3, 4.2.2, 4.2.4, 5.5 | opened 2026-12-30 | v4.0.1, 15 September 2024 |
| S5 | https://www.satisfice.us/articles/sbtm.pdf | Jonathan Bach, "Session-Based Test Management", from the authors' site | opened 2026-12-30 | November 2000 |
| S6 | https://www.es.mdu.se/pdf_publications/3527.pdf | Afzal and others, the exploratory testing experiments, Empirical Software Engineering | opened 2026-12-30 | 2014 |
| S7 | https://mmantyla.github.io/ESEJ_ET%20Replication_Itkonen_2013.pdf | Itkonen and Mäntylä, the replicated experiment, an author's copy of the full paper: abstract, design and defect and effort results read | opened 2026-12-30 | 2014 |
| S8 | https://csrc.nist.gov/projects/automated-combinatorial-testing-for-software/combinatorial-methods-in-testing/interactions-involved-in-software-failures | NIST, how many factors interact in software failures | opened 2026-12-30 | updated 8 June 2026 |
| S9 | https://csrc.nist.gov/projects/automated-combinatorial-testing-for-software | NIST, combinatorial testing project page: "1 to 6" variables | opened 2026-12-30 | updated 8 June 2026 |
| S10 | https://web.eecs.umich.edu/~xwangsd/courses/w23/readings/bugreport.pdf | Bettenburg and others, "What Makes a Good Bug Report?", the FSE 2008 paper, in a university course copy | opened 2026-12-30 | November 2008 |
| S11 | https://mir.cs.illinois.edu/marinov/publications/LuoETAL14FlakyTestsAnalysis.pdf | Luo and others, the analysis of flaky tests, an author's copy | opened 2026-12-30 | 2014 |
| S12 | https://www.w3.org/TR/WCAG22/ | W3C, WCAG 2.2, for the keyboard and reflow criteria | opened 2026-12-30 | 12 December 2024 |
| S13 | https://csrc.nist.gov/pubs/conference/2014/04/01/an-empirical-comparison-of-combinatorial-and-rando/final | NIST's record of "An Empirical Comparison of Combinatorial and Random Testing", the abstract | opened 2026-12-30 | 1 April 2014 |
| S14 | https://arxiv.org/abs/2101.09077 | The study of flaky tests in Python projects, the abstract | opened 2026-12-30 | 2021 |
| L1 | docs/ROLE-CATALOGUE.md | rows 41, 42, 45, 52 and section 21 | opened 2026-12-30 | this repo |
| L2 | docs/ORG-PATTERNS.md | pattern 4, build plus an independent QA line | opened 2026-12-30 | this repo |
| L3 | docs/PROTOCOL.md | sections 3, 4, 6, 8 and 9 | opened 2026-12-30 | this repo |
| L4 | bin/army.mjs | `qaAcceptRefusal` | opened 2026-12-30 | this repo |
| L5 | docs/AUDIT-2026-12-30.md | finding A3 | opened 2026-12-30 | this repo |

## Tried and not used

- https://understand-digital-data-roles-skills.service.gov.uk/role/quality-assurance-testing-analyst returned HTTP 404; the right address is S2.
- https://aaltodoc.aalto.fi/items/4c117796-275f-4354-8bf6-bd8d0c195048, the first exploratory testing experiment, showed only a bot check.
- https://lup.lub.lu.se/record/4410918, the abstract of S7, was cited in the first version. The full paper replaces it.
- https://www.st.cs.uni-saarland.de/publications/files/bettenburg-tr-2007.pdf is an earlier technical report of the same survey; the 2008 paper, S10, is used.
