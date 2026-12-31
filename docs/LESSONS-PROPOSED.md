# Lessons proposed from the mistakes log

**For Rafiul to approve. Nothing here is in force, and he has not said any of it.**
Written 30 December 2026 by the quality seat, from the rows of `docs/MISTAKES.md`.
Each lesson names the role it belongs to and the row or rows it comes from. Rows that
taught the same thing share one lesson.

| # | Role (designation) | Lesson | From row |
|---|---|---|---|
| 1 | `software-developer` | Break the behaviour in a scratch copy and watch your new test fail before you report it. If breaking one guard leaves every test green, look for a second guard behind it and test each one. | 12, 13 |
| 2 | `software-developer` | Prove a fix on what will be handed over, not on your working folder. If nobody commits on this run, write "not committed" in the report. | 14 |
| 3 | `software-developer` | When you fix a counter or a limit, replay the exact case that exposed it, up to the point where it should fire. | 15, 26 |
| 4 | `software-developer` | Type every command out in full: zsh does not split a variable that holds two words. | 9 |
| 5 | `software-developer` | Put a guard where every route passes, not in a wrapper people may skip. Then try to get round it by the route the mistake took. | 24, 34, 37 |
| 6 | `architect` | Rule only after reading your inbox, and do not end your turn while a report addressed to you is unruled. | 35, 41 |
| 7 | `architect` | Record every finding you reject or downgrade as a ruling, never only in the text of a report. When you accept work, move its task to done yourself. | 5, 21, 25 |
| 8 | `architect` | Test a safety rule with wordings its writer did not think of, and test the options as well as the question. | 11, 12 |
| 9 | `chief-of-staff` | Read your inbox at the start of every pass and answer each of Rafiul's orders before you choose the next piece of work. | 19, 23, 30, 39 |
| 10 | `chief-of-staff` | Close a question with `--answers`, or it stays on his screen as open. | 32 |
| 11 | `chief-of-staff` | Close a run only with `done --msg`, after every task has left review and every order has a reply. | 6, 23, 24, 25, 39 |
| 12 | `chief-of-staff` | Check that every agent you planned has spoken once before you let another agent wait on it. Give each hold a condition and somebody who checks it. | 38, 41 |
| 13 | `chief-of-staff` | Add people and tasks to a live run with `hire` and `task`, never by loading the plan again. | 31 |
| 14 | `delivery-manager` | Compare the task board with the accepted reports on every pass; if they disagree, correct the board before you report progress. | 6, 21, 25 |
| 15 | `delivery-manager` | Give every shared folder, package file and port one named owner in the plan. An install or a server on shared ground goes through that owner. | 33, 34, 37 |
| 16 | `systems-administrator` | Start a test dashboard only through `dashboard/scripts/scratch-dev.mjs`, and look at what is already running first. | 34, 37 |
| 17 | `systems-administrator` | Name every package the tests load in `package.json` before you install anything, because npm removes what is not named there. | 33 |
| 18 | `systems-administrator` | Something outside the dashboard must check that the dashboard answers. A watcher that nothing starts is the same as no watcher. | 17, 18 |
| 19 | `quality-control-systems-manager` | Before you trust a check, show it failing on the thing it exists to catch, and show it staying quiet on a healthy case. | 5, 22, 36, 40 |
| 20 | `quality-control-systems-manager` | A guard that blocks work must leave a way to ask Rafiul about the guard itself. | 20, 40 |
| 21 | `web-and-digital-interface-designer` | Run the design skills you were given, save what they produce, and build from that file. Read the colours and shadows of the live product before you choose any. | 27, 29 |
| 22 | `web-and-digital-interface-designer` | Look at the finished page with two different people's data. If a line reads the same for everyone, check that it can change. | 1, 16 |
| 23 | `design-reviewer` | Write the look Rafiul wants as something a screenshot can pass or fail, and add it to *done when* before the work starts. | 27 |
| 24 | `qa-analyst-and-tester` | Run the proof command in a brief once yourself before you use it. A command that dies on a wrong path looks like a failing test. | 10 |
| 25 | `database-architect` | When people will ask a question from both ends, store the link in both, and test that the two agree. | 28 |

Rows 2, 3, 4, 7 and 8 have no lesson here: each was a gap in the tool or a misplaced
folder, not a way of working that a role should change.

## How a lesson from this log could reach a role without claiming he said it

`TRAINING.md` is headed "What Rafiul has taught this role". A lesson the log produced does
not belong there unless he chooses to give it as his own. Nothing in this file was sent to
`army train`.

The proposal is a second file per role, `roles/<designation>/LESSONS.md`, headed "What this
system's own mistakes taught this role". Each entry would carry the row it came from and the
date Rafiul approved it. An agent would then read three files, and know who is speaking in each:

- `ROLE.md`: what the trade is accountable for.
- `TRAINING.md`: what Rafiul said, in his name only.
- `LESSONS.md`: what went wrong here, with the row number as its source.

Two small changes would carry it, neither made yet: `roleDocsFor()` in `bin/army.mjs` returns
the third file as well, and one command writes to it only from a numbered lesson in this
file that he has approved. Rafiul can approve by number, for example "1, 2 and 9".

When a test closes the row behind a lesson, the lesson can be dropped: the tool now refuses
the mistake, and a shorter list is more likely to be read.
