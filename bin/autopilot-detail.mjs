// The detail of an ask autopilot may answer. Owner: staff-mcp (r2-qafix-cli, qa-r2 F3 F4
// F5 F6 F7 F23).
//
// Rafiul limited autopilot to test, lint and typecheck reruns (29 Dec). The question
// and options already had to match the `test` row's safe vocabulary, but the detail
// was read only by the denylist matcher, so "Rerun the tests?" auto-answered over a
// detail that said "then git p-u-s-h -f", "scp build.tgz web@box:", "kubectl apply" or
// "echo ... | base64 -d | sh".
//
// This is an allowlist, and it fails closed. A detail passes only if it is empty, or
// if it is plain ASCII test-rerun talk:
//   - no shell metacharacter at all: | & ; $ ` > < \ @ # ! ~ { } [ ] % + ^ ? and so on
//   - every word is in WORDS below (test words, the allowlisted test/lint/typecheck
//     tools, and small connecting words), or a number, or test/*.test.js-style globs
//     and test files that exist under test/ or dashboard/test/
// Anything else (a command not on the list, a host, a word this file does not know)
// sends the ask to Rafiul. A false hold costs him one click; a false pass is a gate
// that did not hold.

const MAX = 600

// Kept deliberately small. Adding a word here widens autopilot: it needs Rafiul's word.
const WORDS = new Set(`
  rerun reran rerunning re run runs running ran retry retried retrying again once more now
  the a an this that these those it its they them there here i me my we our you
  test tests testing tested suite suites unit integration e2e smoke spec specs case cases
  assertion assertions assert expected got actual error errors line lines file files project
  node npm pnpm tsc noemit eslint lint linter linting typecheck type types check checks checked checking
  prettier formatter vitest jest mocha js ts mjs cjs tsx jsx
  failed failing fail fails failure failures flaky flake flakes flakiness intermittent transient random randomly
  passed pass passes passing green red ok timing timeout timeouts timed out slow
  after before since because due when while seems looks like just only same still
  fix fixed fixes fixing change changes changed of on in at to from for with and or but not no
  is was were are be been has have had do does did will can should could
  one two three four five some all last previous first second local locally exit code s
  gave gives give shows showed show reported reports says said
  dashboard
`.split(/\s+/).filter(Boolean))

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// A test file path: the glob, or a test file that really exists in this repo. A name
// is not free text, so "test/p-u-s-h.test.js" passes only if someone committed it.
const TEST_PATH = /^(?:\.\/)?((?:dashboard\/)?test\/)(\*|[a-z0-9_-]+)\.test\.(js|ts|mjs)$/
function isTestPath(tk) {
  const m = TEST_PATH.exec(tk)
  if (!m) return false
  if (m[2] === '*') return true
  try { return fs.readdirSync(path.join(ROOT, m[1])).some(f => f.toLowerCase() === `${m[2]}.test.${m[3]}`) } catch { return false }
}
// Characters a detail may hold. Everything else is a shell metacharacter or noise.
const PLAIN = /^[a-z0-9 \t\r\n.,:'"()\/*_=-]*$/

export function detailIsRoutine(detail) {
  const raw = String(detail ?? '')
  if (!raw.trim()) return { ok: true }
  if (raw.length > MAX) return { ok: false, why: `it is longer than ${MAX} characters` }
  // NFKC first, so a full-width or compatibility form is judged as what it renders as.
  let t = raw.normalize('NFKC').toLowerCase()
  if (/[^\x00-\x7f]/.test(t)) return { ok: false, why: 'it holds characters outside plain ASCII' }
  t = t.replace(/->|=>/g, ' to ')
  if (!PLAIN.test(t)) {
    const ch = [...t].find(c => !PLAIN.test(c))
    return { ok: false, why: `it holds ${JSON.stringify(ch)}, which is not part of a test rerun` }
  }
  for (const token of t.split(/\s+/).filter(Boolean)) {
    const tk = token.replace(/^[.,:'"()]+|[.,:'"()]+$/g, '')
    if (!tk || /^[0-9.,:\/-]+$/.test(tk)) continue          // numbers, counts, ratios
    if (isTestPath(tk)) continue
    for (const sub of tk.split(/[^a-z0-9]+/).filter(Boolean)) {
      if (/^[0-9]+$/.test(sub) || WORDS.has(sub)) continue
      return { ok: false, why: `"${sub}" is not test-rerun wording` }
    }
  }
  return { ok: true }
}
