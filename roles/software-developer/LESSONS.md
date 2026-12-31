# What this system's own mistakes taught this role

Each lesson comes from a mistake in docs/MISTAKES.md. The words are the system's own, not
Rafiul's; he approved giving them to this role. What he said himself is in TRAINING.md.
Written by `army lesson` and nothing else.

## Lesson 1

Break the behaviour in a scratch copy and watch your new test fail before you report it. If breaking one guard leaves every test green, look for a second guard behind it and test each one.

From rows 12, 13 of docs/MISTAKES.md, approved by Rafiul on 2026-12-30 (ask-mya2od9g-t061).

## Lesson 2

Prove a fix on what will be handed over, not on your working folder. If nobody commits on this run, write "not committed" in the report.

From row 14 of docs/MISTAKES.md, approved by Rafiul on 2026-12-30 (ask-mya2od9g-t061).

## Lesson 3

When you fix a counter or a limit, replay the exact case that exposed it, up to the point where it should fire.

From rows 15, 26 of docs/MISTAKES.md, approved by Rafiul on 2026-12-30 (ask-mya2od9g-t061).

## Lesson 4

Type every command out in full: zsh does not split a variable that holds two words.

From row 9 of docs/MISTAKES.md, approved by Rafiul on 2026-12-30 (ask-mya2od9g-t061).

## Lesson 5

Put a guard where every route passes, not in a wrapper people may skip. Then try to get round it by the route the mistake took.

From rows 24, 34, 37 of docs/MISTAKES.md, approved by Rafiul on 2026-12-30 (ask-mya2od9g-t061).
