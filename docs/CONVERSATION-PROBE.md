# How quickly a Claude session hears you: the measurement

## For Rafiul

**Your messages can be heard within a second or two, unless the person is in the middle of a step.** Then they are heard when that step ends, not when the whole job ends.

- **The working window is free:** it acted 1.1 to 1.8 seconds after a message arrived.
- **The working window is running a long command:** nothing reaches it until that command ends. It then acted within 1.0 to 1.5 seconds, before the rest of its job.
- **The working window has people working for it:** it stays free and answered in 1.0 to 1.3 seconds. If it chooses to stand and wait for a person, it hears nothing until that person finishes.
- **A person who is working:** they hear at the end of the step they are on.
- **A person who has finished:** the window that started them can bring them back in about two seconds, and they still remember what they knew.
- **The small notice in your settings:** it works, it reaches the right person, and it adds about a twentieth of a second to each step.

These are times on a small, fast model with a short history. Your real window has a longer history and a larger model, so expect the same order of events but slower answers. That difference was not measured.

If the laptop lid is closed, nobody hears anything until it opens. This happened during the test.

---

## How it was measured

30 December 2026, by `staff-scope` for `c-probe` (step S0 of `docs/PLAN-CONVERSATION.md`). Claude Code 2.1.358, model `claude-haiku-5-5`, `claude -p` with streaming input, in a scratch project outside every repository.

- Each test command writes its own time to a log, to the millisecond. Times below are UTC on 30 December; add 6 hours for Dhaka.
- A driver script sends the messages, and creates the file that ends a background wait. "Acted" means the session's or subagent's own next command ran. It is not the time a full written answer would take.
- In the commands, `<base>` stands for these flags, the same in every session: `-p --input-format stream-json --output-format stream-json --verbose --setting-sources project --strict-mcp-config --permission-prompts none --model haiku --max-budget-usd 0.50`.

## Results

| Row | Command | First timestamp | Second timestamp | Output, three repeats | Does having no window matter? |
|---|---|---|---|---|---|
| M1 | `claude <base> --tools Bash --allowedTools 'Bash(bash wait.sh *),Bash(bash act.sh *)'` | wait ended `11:41:08.116Z` | acted `11:41:09.940Z` | **1.82 s, 1.09 s, 1.20 s** from the wait ending to the session acting | Order: not expected to. Speed: yes, a longer history and larger model will be slower |
| M2 | Long command: `claude <base> --tools Bash --allowedTools 'Bash(bash wait.sh *),Bash(bash act.sh *),Bash(bash step.sh *)'`. Subagent: the same with `--tools Bash,Agent` and `Agent` allowed | wait ended `11:42:16.258Z` | acted `11:42:32.728Z` | **At the next step, not the end of the job.** Long command: 16.47, 16.06, 15.97 s, which is 1.48, 1.18, 1.00 s after the command ended. Subagent in the background: 1.08, 1.11, 1.31 s. Subagent the session waits for: 26.98, 26.12, 26.64 s | Yes, for the last case: see below |
| M3 | `claude <base> --tools Bash,Agent,SendMessage --allowedTools 'Agent,SendMessage,Bash(bash act.sh *),Bash(bash step.sh *)'` | message sent `11:54:19.534Z` | subagent acted `11:54:27.515Z` | **When the subagent's current step ends.** 7.98, 7.98, 8.28 s after sending, which is 1.55, 1.43, 1.68 s after its 8-second step ended | Order: not expected to. The window must itself be free to send |
| M4 | `claude <base> --tools Bash,Agent,SendMessage --allowedTools 'Agent,SendMessage,Bash(bash act.sh *),Bash(bash secret.sh *)'` | message sent `11:53:02.810Z` | subagent acted `11:53:04.547Z` | **It comes back with its memory.** 1.74, 1.44, 1.74 s. All three gave back a random word only they had seen | Not expected to, while the same window stays open |
| M5 | `claude <base> --include-hook-events --tools Bash,Agent --allowedTools 'Agent,Bash(bash act.sh *),Bash(bash step.sh *)'` with the hook below | hook spoke `13:08:29.214Z` | subagent acted `13:08:30.904Z` | **It fires inside a subagent, and the subagent obeys at its next step.** 1.69, 1.85, 1.41 s after the hook spoke. `agent_id` identifies the subagent. The hook takes about 45 ms a step when silent | The hook itself: not expected to. His own settings already hold other hooks, which were kept out of this test |

"Not expected to" is a judgement from the documentation. No open window was tested.

### M1: free session, background wait ends

```
11:41:08.116Z wait_ended 1    11:41:09.940Z acted 1
11:41:18.481Z wait_ended 2    11:41:19.566Z acted 2
11:41:28.466Z wait_ended 3    11:41:29.667Z acted 3
```

The session had ended its turn at least 6 seconds before each wait ended. The program queued the notice 3 to 5 ms after the wait ended, so nearly all of the delay is the model starting its turn. A wait ends once: each repeat needed a new one.

### M2: busy session

Long command. The wait ended 5 seconds into a 20-second command, with three more steps to do:

```
11:42:16.258Z wait_ended 1
11:42:31.245Z step_end 1-long
11:42:32.728Z acted 1
11:42:33.826Z step_start 1-b      (then 1-c and 1-d)

11:43:00.165Z wait_ended 2    11:43:15.043Z step_end 2-long    11:43:16.222Z acted 2    11:43:17.538Z step_start 2-b
11:43:43.360Z wait_ended 3    11:43:58.334Z step_end 3-long    11:43:59.334Z acted 3    11:44:00.273Z step_start 3-b
```

Subagent in the background, so the session's own turn has ended. The subagent kept working throughout:

```
11:46:48.972Z wait_ended    11:46:50.047Z acted    11:46:51.944Z step_end 4-sub1
11:47:27.392Z wait_ended    11:47:28.505Z acted    11:47:30.401Z step_end 5-sub1
11:57:05.069Z wait_ended    11:57:06.374Z acted    11:57:07.980Z step_end 1-sub1
11:57:40.304Z wait_ended    11:57:41.335Z acted    11:57:43.296Z step_end 2-sub1     (a fourth: 1.03 s)
```

Subagent the session waits for (`run_in_background: false`). The whole subagent is one step of the session:

```
11:44:53.238Z wait_ended 1    11:45:17.757Z step_end 1-sub4 (its last)    11:45:20.221Z acted 1
11:45:32.073Z wait_ended 2    11:45:56.230Z step_end 2-sub4               11:45:58.188Z acted 2
11:46:10.128Z wait_ended 3    11:46:34.788Z step_end 3-sub4               11:46:36.770Z acted 3
```

Documented: in a window, subagents go to the background unless a setting called fork mode is turned off. So the slow case should not arise in his window by default.

### M3: messaging a running subagent

```
11:54:19.534Z SendMessage    11:54:25.969Z step_end 1-sub1    11:54:27.515Z acted heard-1    11:54:28.497Z step_start 1-sub2
11:55:04.507Z SendMessage    11:55:11.059Z step_end 2-sub1    11:55:12.491Z acted heard-2    11:55:13.554Z step_start 2-sub2
11:55:50.075Z SendMessage    11:55:56.678Z step_end 3-sub1    11:55:58.356Z acted heard-3    11:55:59.249Z step_start 3-sub2
```

The tool's own answer: `Message queued for delivery to <id> at its next tool round. If it finishes first, it is resumed with the message`. The session took about 1 second from being told to send until it sent.

### M4: messaging a subagent whose turn has ended

```
11:52:53.448Z secret_made 1 qesxlulh    11:53:02.810Z SendMessage    11:53:04.547Z acted back-qesxlulh
11:53:12.860Z secret_made 2 vyvwwdzd    11:53:21.835Z SendMessage    11:53:23.278Z acted back-vyvwwdzd
11:53:31.596Z secret_made 3 lejgyuhy    11:53:40.719Z SendMessage    11:53:42.458Z acted back-lejgyuhy
```

A script gave the word to the subagent, which was told to leave it out of its report. The message did not contain it. Each subagent had been finished for about 8 seconds. **Could not measure:** one finished for hours, one with a long history, or one whose window was closed and reopened. This test did not cover them.

### M5: the after-every-step hook

The test project's `.claude/settings.json`:

```json
{"hooks":{"PostToolUse":[{"matcher":"*","hooks":[{"type":"command","command":"bash \"$CLAUDE_PROJECT_DIR/hook.sh\""}]}]}}
```

- **Does it fire inside a subagent?** Yes: after all 15 subagent commands, and after the 3 commands of the main session.
- **What identifies the subagent?** `agent_id` and `agent_type`. Example: `a8ed12c7819e68781`, `general-purpose`. The main session's input has neither. `session_id` and `transcript_path` are the main session's in both cases, so they do not tell people apart. The `agent_id` is the same id the main session was given when it started that subagent, in all 3 cases.
- **Does its text reach the subagent at the next step?** Yes, 3 of 3. It is returned as `hookSpecificOutput.additionalContext`.

```
13:08:25.128Z call_placed 1    13:08:29.116Z step_end 1-sub2    13:08:29.214Z hook_spoke 1    13:08:30.904Z acted heard-1
13:08:57.475Z call_placed 2    13:09:01.511Z step_end 2-sub2    13:09:01.654Z hook_spoke 2    13:09:03.500Z acted heard-2
13:09:29.781Z call_placed 3    13:09:33.807Z step_end 3-sub2    13:09:33.942Z hook_spoke 3    13:09:35.356Z acted heard-3
```

- **How much time does it add?** From the program's own hook start and finish events: silent 27 to 97 ms, middle value 45 ms (15 runs); speaking 95, 132 and 127 ms. This test hook also writes logs, so a real one could differ. A session without the hook showed no visible difference: the middle gap between steps was 1,005 ms with it and 1,114 ms without it (6 gaps each). The model's own variation is larger than the hook.

The subagents had been told in advance that such a notice might come. Whether one that was not told obeys as reliably was not measured.

## Limits, money and settings

| Check | Result |
|---|---|
| Sessions started | 10 of 20 |
| Sign-in | `authMethod: claude.ai`, `apiProvider: firstParty`. No API key, token, Bedrock or Vertex switch set |
| Plan bars | This week, all models: 60% before, 60% after session 5, 60% after 8, 61% after 10. Fable: 2% throughout. Other work on this laptop shares these bars |
| Rate limit events | Every one `allowed`. The program reports extra usage as `rejected`, `org_level_disabled`, so these sessions could not spend past the plan |
| His three settings files | SHA-256 the same at 17:39:45 and 19:12:53, Dhaka time |
| Processes left | None |

```
ec25acbf17be83a04e1853061cc7f4bd8da95403cd1c3f57551114344cea6d5b  ~/.claude/settings.json
e191fa1e60da6c16546eabbcac6694f101b5cc3127cd562d3c0737550995a3d9  /Users/rafiulislam/Work/n8n/.claude/settings.json
935574e337612139b7bf595528d9dd6fdc905dfc0baec2b2831dc5302d1e5787  /Users/rafiulislam/Work/n8n/.claude/settings.local.json
```

**What went wrong**

- **Two sessions overlapped for about 35 seconds.** Session 4 started before session 3 had ended, which breaks the one-at-a-time rule. The driver now refuses that. All of session 4 (M3) was thrown away and measured again as session 7. The last repeat of session 3 was also thrown away.
- **The laptop slept.** The lid was closed at 17:58:12 Dhaka time, during the third repeat of session 8. A 6-second step took 2 minutes 27 seconds, and the session was stopped at its time limit. That repeat is not used.
- **Session 5 stopped after one repeat.** The driver was looking for the wrong text. Its one result agrees with M4 (2.15 s, word correct), and session 6 replaced it.
- **The sign-in is due to end by 1 January 2027.** The program warns that renewing the token does not move that date; signing in again does. After that date no session answers until he signs in.

## What this changes in the plan

He decided that the working window answers him. The plan was not edited.

**S11, the wait and the brief**

1. The wait works as designed, in the working window. No second window is needed for speed.
2. A wait ends once. The window must start a new one after every turn it answers, or the next message goes unheard. Add to the test: two turns, one after the other, each end a wait.
3. The wait must also end for a call, not only for a turn in a thread, because only this window can bring back a finished person (S12).
4. While busy, the screen can say "Your message will be seen when the current step ends". It must not promise a time, since a step can last many minutes.
5. The standing instructions should tell the working window to run long commands in the background, and never to stand and wait for a person. Those are the two cases where he waits.
6. No time limit on the wait is needed in an open window. Documented: only unattended sessions have one, 30 minutes by default.
7. The plan's brief was for a separate conversation window. It now belongs to the working window, whose history is long, so each answer uses more of the plan allowance.

**S12, calls**

1. "They finish the step they are on" is right, and is now measured.
2. A finished person can be brought back by the window that started them, with their memory. "Being brought back" is an honest thing to show while that window is open. If it is closed, a new person must start from `army resume`.
3. To do that, the window needs each person's Claude id. The run's record does not hold it today. Save it when they are started. The hook in S18 needs the same link.
4. Two routes exist. A message from the window needs the window to be free first, then the person's step to end. The hook needs only the person's step to end.
5. The rule "his page has been gone for two minutes" must allow for a sleeping laptop. On waking, the clock has jumped, and a page that is still open can look gone. Check twice, some seconds apart, while awake.

**S18, the notice in his settings**

1. The condition he set, that it be measured first, is met. It works inside subagents and costs about 45 ms a step.
2. The open question in section 6, how to match the hook's id to ours, has an answer: `agent_id` is the id given when the person was started. A second way needs no change at the start: the hook sees each command, and our commands carry `--agent <name>`. The second way was not tested.
3. Read one small file and exit at once when there is no call. Starting Node alone takes about 30 ms, which is acceptable.
4. Repeat the notice after every step until `army call:here` is filed. The test hook spoke once, so a person who ignored it would never hear again.
5. Tell people in their standing orders that this notice may come, as the test did.
6. Put it in this project's settings, not in his personal settings, or it will run after every step in all his projects. He should be told which file changes.
7. It does not reach a person whose turn has ended, because they take no steps. S12 covers them.
8. Still to check in S18: whether an open window picks up the new hook without a restart. Documented as normally yes; not measured.

Sources: [hooks](https://code.claude.com/docs/en/hooks), [subagents](https://code.claude.com/docs/en/sub-agents), [background time limits](https://code.claude.com/docs/en/tools-reference#time-limit-for-background-commands), [headless](https://code.claude.com/docs/en/headless).
