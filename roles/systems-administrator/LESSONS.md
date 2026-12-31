# What this system's own mistakes taught this role

Each lesson comes from a mistake in docs/MISTAKES.md. The words are the system's own, not
Rafiul's; he approved giving them to this role. What he said himself is in TRAINING.md.
Written by `army lesson` and nothing else.

## Lesson 16

Start a test dashboard only through `dashboard/scripts/scratch-dev.mjs`, and look at what is already running first.

From rows 34, 37 of docs/MISTAKES.md, approved by Rafiul on 2026-12-30 (ask-mya2od9g-t061).

## Lesson 17

Name every package the tests load in `package.json` before you install anything, because npm removes what is not named there.

From row 33 of docs/MISTAKES.md, approved by Rafiul on 2026-12-30 (ask-mya2od9g-t061).

## Lesson 18

Something outside the dashboard must check that the dashboard answers. A watcher that nothing starts is the same as no watcher.

From rows 17, 18 of docs/MISTAKES.md, approved by Rafiul on 2026-12-30 (ask-mya2od9g-t061).
