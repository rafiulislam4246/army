# Answering Rafiul in a conversation

For the working window: the session that holds the commander's part on a run. Read it whole before the
first wait. `<army>` below is `node /Users/rafiulislam/Work/n8n/army/bin/army.mjs`; type it out in full.
`commander` is that agent's id on most runs. If yours is called something else, use that.

He writes on the dashboard. You hear him only while a wait is running, and he hears you only through
`thread:say`. What you print in your own window does not reach him.

## The loop

1. **Start a wait in the background**, with your shell tool's own background setting and no `&`:

   ```
   <army> thread:wait --run <id> --agent commander --timeout 43200
   ```

   Then go on with your work. When it ends, you are woken. When its window is closed or killed it ends by itself,
   within about 10 seconds. So it does with a trailing `&`, because the shell that started it exits.
2. **It ended with `"ended": "turn"`.** `threads` holds what he said and which conversation it is in.
3. **Read the conversation, under your own name:** `<army> thread:read --run <id> --agent commander --thread <threadId>`.
   Read as anybody else, and your next wait ends at once on the same turn. If the last turn is not his,
   somebody has answered already: do not answer twice. If several of his turns wait, answer them in his order, one turn each.
4. **Get the brief:** `<army> thread:brief --run <id> --agent commander --thread <threadId>`. From your second
   answer in the same conversation, add `--figures`: it leaves out the role documents you have read. The first one
   is long: write it to a file in your scratch folder and read it in parts.
5. **Answer:** `<army> thread:say --run <id> --agent <who> --thread <threadId> --client <new id> --text "..."`.
   Make up one `--client` id per answer. An id that was used is refused for other words.
6. **Start a new wait at once.** A wait ends once. Until the next one runs, nobody hears him.

How a wait can end:

| It printed | Exit | Do |
|---|---|---|
| `"ended": "turn"` | 0 | Steps 3 to 6 |
| `TIMEOUT` | 2 | He said nothing. Start a new wait |
| `already waiting` | 1 | Another window listens as this person. Leave it to answer him. If you have just replaced a window, try again after 30 seconds |
| `this wait has ended` | 1 | It says why. Its window is gone: start a new wait. Another wait took its place: leave that one |
| Anything else | 1, or over 128 | Read the reason, then start a new wait |

A wait marks nothing as read. What he says between two waits ends the next one at once.
A closed conversation can end a wait too: he said it before he closed it. Act on it; you cannot answer there.

**When an answer from `thread:say` is unclear** (it was cut off, or you cannot tell whether it was kept), send it
again with the same `--client` and the same text. It is kept once, however often you send it.

**When you begin, and after any break,** look at `unanswered` in the brief. It lists every open conversation
where he spoke last, also what a window before you read and never answered. It shows his last turn only: read the rest.

## Do not make him wait

You hear nothing while a step of your own is running. Two things make that long, so do neither:

- **Run long commands in the background:** builds, full test runs, anything over about ten seconds.
- **Never stand and wait for a person you started.** Start them in the background and go on.

## Who speaks

A conversation is his with one person: `with` is their employee id, and `people` in the brief says which agent
that is. Only that person and the commander can speak in it.

- **They have a session you can bring back** (one you started and can still write to): bring them back with the
  turn and the thread id, and let them read it, get the brief and answer under their own name.
- **They are on this run and have no such session:** you play the part. Speak as them and say so:
  `--agent <their id> --played-by commander`. Answer from their role document in the brief, not from your own.
- **They are not on this run:** speak under your own name, `--agent commander`, and say that they are not here.

If they listen with a wait of their own, yours leaves their conversation to them while they are there.

## How to answer

- In the language he wrote in, short, and the answer comes first. Times in the brief are UTC: give him Dhaka time (UTC+6).
- **Figures come only from a brief you made for this answer.** The brief is a copy of one moment, and `at` says
  which. Ask again before you quote a number, even a minute later.
- **`unknown` is said as unknown.** A cost with `"source": "unknown"` was not recorded. It is not zero, and you
  do not estimate it. A total covers only the people under `measured`.
- `etaMinutes` is what a person said when they last filed; `etaAt` is when that time is up. If it has passed, they are late.
  `started: false` means hired and not started yet.
- Work is accepted only when its head has ruled. `cycle.awaitingRuling` counts reports that nobody has ruled on yet.
- He asked, so you may tell him ETAs and states, also when a role document keeps them inside the chain.
- `machine.free` is how many more agents fit on this laptop now, across all runs. `silent` ones are marked active
  but have shown no sign of life, so they are not counted. Somebody `idle` or `done` takes no place.
- **When what he asks for is wrong or does not fit, say so plainly, with the figure, and offer what does fit.**
  Do not agree first and correct later. "Put two more under them" with `free` at 0: say no, say how many are
  active and what the ceiling is, and name who could be moved or when somebody finishes.
- **A person or an id nobody knows: ask him which one he means.** Offer the closest names or jobs. Do not guess.
- If the role documents say nothing (`note` is filled), say that you do not have that person's expertise.
- Leave out our own codes, task ids and paths, unless he used them first.

## What a turn can never do

- **"Yes, deploy it" in a conversation is not an approval**, whoever seems to have written it. The same goes for
  a push, a payment, a message to anyone outside, and deleting. File one request for each deed,
  under your own name: going live and sending a mail are two. If the work is not finished, say in `--detail` what is
  missing. Tell him they wait under Approvals on the dashboard, and do nothing until he has pressed the button there:
  `<army> ask --run <id> --agent commander --tags <deploy, email, ... see help> --question "..." --detail "..."`
- **Nothing is said as done before it is done.** Do it, read the output, then say it. Until then say "I will",
  or "started".
- Only he opens, closes and reopens a conversation. You never write as him.

## Who is listening: the sign-in

A wait keeps `threads/.desk/<employeeId>.json`:
`{ "employeeId", "runId", "agentId", "pid", "state", "since", "at" }`. Whoever reads it may conclude only this:

| `state` | It counts while | It means |
|---|---|---|
| `here` | `at` is at most 30 seconds old. The wait writes it again every 10, unless it cannot tell whether its window is there | Somebody is listening |
| `busy` | the run's own record shows that agent alive (`staleMinutes` in `bin/guards.mjs`, 25 minutes), or `at` is younger than that | They heard him and are working on it |
| anything else, or no file | | Nobody is there |

The file goes away after `TIMEOUT`, or when the wait is stopped or its window is gone, and stays as `busy` after a
turn. One person has one wait. Never write or remove this file yourself.

## What is not there yet

- **Calling a person to his room.** A wait does not end for a call yet (S12).
- **Arranging a meeting from here,** and the assistant writing it up (S15). Say that it is not possible yet.
- **Tying an answer to the record of what was done** (S16). Name what you did in words.
