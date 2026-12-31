// What Rafiul sees when a save is refused, measured on the rendered page, headless. Not
// part of `node --test`: it needs a dashboard already running, and it starts none.
//
//   PLAYWRIGHT=<playwright-core folder> CHROME=<headless shell> node dashboard/test/save-refused-browser.mjs [baseUrl] [shotDir]
//   HARNESS=<dir>  serve a bundled copy of the pages (index.html, app.js, app.css) from
//                  that folder instead, for code that is not live yet; also has /unused.
//
// Every /api call is answered inside the browser, so no write ever reaches a server. A
// write to any route but the four under test, or an unstubbed read, is a failure.
//
// s-dash-503: at every place that shows a refusal, five replies at 390 and 1280 px. A reply
// marked "nothing was saved", one marked "it may have been", an older one with no mark whose
// sentence says "Nothing was saved", a crash page, and no answer.
// Round 1: what is said about a save stays with the run it was about, after he picks another
// one, on /orders, in the office drawer (live page only) and on /staffing.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core')
const HARNESS = process.env.HARNESS || null
const BASE = HARNESS ? 'http://harness.test' : process.argv[2] || 'http://127.0.0.1:7777'
const SHOTS = process.argv[3] || null
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString()

const agent = (id, name, role, reportsTo) => ({
  id, name, role, reportsTo, state: 'working', model: 'opus', title: name, department: 'engineering', designation: null, floor: 7,
  assignedBy: null, employeeId: null, roleDocs: [], skills: [], tasks: [], reports: [], counts: {}, tools: [],
  task: 'A stubbed task', note: null, etaMinutes: null, etaAt: null, startedAt: ago(60), lastBeat: ago(1),
})
const runWith = (autopilot, phase) => ({
  runId: 'stub-run', project: 'Stub project', projectRoot: '/tmp', mode: 'new', phase, objective: 'stub',
  createdAt: ago(90), updatedAt: ago(1), estimate: {}, ceiling: null, agents: [agent('p0', 'Commander', 'commander', null), agent('p1', 'Builder', 'staff', 'p0')].map((a) => ({ ...a, state: phase === 'design' ? 'idle' : a.state })),
  tasks: [], stats: {}, handoffs: [], control: { autopilot, paused: false, stopRequested: false }, approvalsError: null, approvalsOpenAtLeast: 1, messages: [], events: [], meetings: [],
  approvals: [{ id: 'ask-1', agent: 'p1', kind: 'question', question: 'Which colour?', detail: '', options: ['Blue', 'Green'], tags: [], risk: 'low', risky: false, state: 'open', createdAt: ago(5), at: ago(5) }],
})
const json = (status, body, mark) => ({ status, contentType: 'application/json', body: JSON.stringify(body), headers: mark ? { 'x-army-saved': mark } : {} })
const NOTHING = 'Nothing was saved. Something else has been saving this run for 12 seconds. Try again in a moment.'
// The one place that also shows the server's own reason: the plan can be put right.
const PLAN_WHY = 'army plan --file refused it: no such department'
const REFUSED = json(503, { error: NOTHING }, 'no')
const SAVED = json(200, {})
const REPLIES = [
  ['refused', REFUSED, 'refused'],
  ['may be saved', json(503, { error: 'This may not have been saved, because something else took over this run while it was saving.' }, 'maybe'), 'maybe'],
  ['older reply, no mark', json(503, { error: NOTHING }), 'maybe'],
  ['crash page', { status: 500, contentType: 'text/html', body: '<h1>Internal Server Error</h1>' }, 'maybe'],
  ['no answer', 'no answer', 'none'],
]
// The words, written out here on purpose: the page is not asked what it should say.
const SILENT = 'The dashboard did not answer, so this may not have been saved.'
const LOOK_SENT = 'Look for it under Sent on the Orders page before you send it again. Open Orders in a new tab'
const LOOK_PLAN = 'Look at the plan that is saved on the Staffing page before you save again. Open Staffing in a new tab'
const AGAIN = 'Try again in a moment.'
const WORDS = {
  message: { refused: `Not sent. Nothing was saved. ${AGAIN}`, maybe: `This may have been sent. ${LOOK_SENT}`, none: `${SILENT} ${LOOK_SENT}` },
  control: { refused: `Nothing was saved. ${AGAIN}`, maybe: 'This may have been saved. The control here shows what the run has now. Give it a few seconds and look before you change it again.', none: `${SILENT} ${AGAIN}` },
  answer: { refused: `Nothing was saved. ${AGAIN}`, maybe: 'This may have been saved. If it was saved, this question leaves the list in a few seconds. Look for that before you answer again.', none: `${SILENT} ${AGAIN}` },
  plan: { refused: `Nothing was saved. ${PLAN_WHY}`, maybe: `This may have been saved. ${LOOK_PLAN}`, none: `${SILENT} ${LOOK_PLAN}` },
}
const still = (word) => ({ ...WORDS.control, refused: `Nothing was saved. Autopilot is still ${word}. ${AGAIN}` })   // with no answer it may have changed, so nothing says what it still is

const card = (slug, cliId, reportsTo) => ({ slug, name: slug, department: 'Engineering', question: '', accountableFor: '', deliverable: '', reportsTo, verifiedBy: null, cliId })
const planRow = (key, tier, designation, reportsTo) => ({ key, tier, designation, reportsTo, count: 1, model: 'opus', skills: ['stub'], department: null })
const STAFFING = {
  cards: [card('chief-of-staff', 'commander', 'Owner'), card('software-developer', 'staff-*', 'Chief of Staff'), ...['function-head', 'architect', 'qa-analyst-and-tester'].map((c) => card(c, null, 'Owner'))], departments: ['engineering', 'executive'], figures: [],
  patterns: [{ n: 2, title: 'Stub', headcount: '2', shape: '', fits: '', isDefault: true }],
  saved: { 'stub-run': { agents: [], staffing: { savedAt: ago(9), basis: { kind: 'roster' }, rows: [planRow('p0', 'commander', 'chief-of-staff', null), planRow('p1', 'staff', 'software-developer', 'p0')], weakerVerifier: { acknowledged: true, issues: [] } } } },
}

let failed = 0
const say = (ok, what, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}  ${detail}`) }
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined })

async function open(where, { autopilot = false, width = 1280, phase = 'running' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  const it = { ctx, page, reply: REFUSED, hold: null, writes: [], bad: [] }
  page.on('pageerror', (e) => it.bad.push(e.message))
  await page.route('**/*', async (r) => {
    const q = r.request(), p = new URL(q.url()).pathname
    if (q.method() !== 'GET') {
      if (p.startsWith('/__nextjs_')) return r.abort()   // the development server asking itself about a console message, not a save
      if (!['/api/control', '/api/msg', '/api/answer', '/api/staffing'].includes(p)) { it.bad.push(`${q.method()} ${p}`); return r.abort() }
      it.writes.push([p, q.postDataJSON()])
      const { reply } = it
      await it.hold
      return reply === 'no answer' ? r.abort() : r.fulfill(reply)
    }
    const send = (body) => r.fulfill(json(200, body))
    // The second run has the same people, as two real runs often do.
    const snap = { runs: [runWith(autopilot, phase), { ...runWith(false, phase), runId: 'other-run', project: 'Other project', updatedAt: ago(2), approvals: [] }], at: new Date().toISOString() }
    if (p === '/api/stream') return r.fulfill({ contentType: 'text/event-stream', body: `retry: 60000\ndata: ${JSON.stringify(snap)}\n\n` })
    if (p === '/api/state') return send(snap)
    if (p === '/api/company') return send({ present: false, company: null })
    if (p === '/api/flags') return send({ present: false, record: null })
    if (p === '/api/capabilities') return send({ present: false, matrix: null })
    if (p === '/api/costs') return r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"stubbed"}' })
    if (p === '/api/staffing') return send(STAFFING)
    if (p === '/api/agent') return send({ events: [], history: [] })
    if (p.startsWith('/api/')) { it.bad.push(`unstubbed ${p}`); return r.abort() }
    if (!HARNESS) return r.continue()
    const f = path.join(HARNESS, path.basename(p))
    return fs.existsSync(f) && path.extname(p) ? r.fulfill({ path: f }) : path.extname(p) ? r.fulfill({ status: 404 }) : r.fulfill({ path: path.join(HARNESS, 'index.html') })
  })
  await page.goto(BASE + where, { waitUntil: 'domcontentloaded', timeout: 90000 })
  return it
}

const flat = (t) => t.replace(/\s+/g, ' ').trim()
/** Waits for exactly these words in this place, and gives back what is there if they never come. */
const saying = async (at, words) => {
  let got = ''
  for (const end = Date.now() + 4000; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) {
    got = flat((await at.allInnerTexts()).join(' '))
    if (got === words) return { ok: true, got }
  }
  return { ok: false, got }
}
/** Drawn inside the window, and its text and link colours against the colour behind them. */
const drawn = (at) => at.evaluate((e) => {
  const px = (css) => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.fillStyle = css; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data] }
  let b = e; while (b && px(getComputedStyle(b).backgroundColor)[3] < 255) b = b.parentElement
  const lum = (c) => { const [x, y, z] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * x + 0.7152 * y + 0.0722 * z }
  const against = (x) => { const [hi, lo] = [lum(px(getComputedStyle(x).color)), b ? lum(px(getComputedStyle(b).backgroundColor)) : 1].sort((p, q) => q - p); return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100 }
  const ratio = Math.min(...[e, ...e.querySelectorAll('a')].map(against))
  const r = e.getBoundingClientRect()
  const inside = r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight
  return { ok: inside && ratio >= 4.5 && document.documentElement.scrollWidth <= innerWidth, ratio, box: [r.x, r.y, r.width, r.height].map(Math.round), wide: document.documentElement.scrollWidth - innerWidth }
})
const shot = (page, name) => (SHOTS ? page.screenshot({ path: path.join(SHOTS, `${name}.png`) }) : null)
const close = async (it, what, writes) => {
  say(!it.bad.length && it.writes.length === writes, `${what}: ${writes} stubbed write(s), nothing else sent, no page error`, JSON.stringify(it.bad).slice(0, 300))
  await it.ctx.close()
}

/**
 * One place that shows a refusal, taken through every reply and then a save that works.
 * press sends it, note is where the words appear, kept says what he typed or set is still there.
 */
async function place(name, width, { it, press, note, words, kept, savedWords = '', scroll = true, laidOut = true, refusal = REFUSED }) {
  const { page } = it
  for (const [reply, stub, want] of REPLIES) {
    it.reply = stub === REFUSED ? refusal : stub
    await press()
    const what = `${name}, ${width}px, ${reply}`
    const { ok, got } = await saying(note, words[want])
    say(ok, `${what}: says so`, JSON.stringify(got))
    if (kept) say(await kept(), `${what}: what he typed or set is still there`)
    if (!got) continue
    if (scroll) await note.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    if (laidOut) {
      const d = await drawn(note)
      say(d.ok, `${what}: on screen, readable, no sideways scroll`, JSON.stringify(d))
    }
    const link = note.getByRole('link')
    const href = await link.count() ? await link.getAttribute('href') : null
    const wantHref = words[want].includes('Open Orders') ? '/orders?run=stub-run' : words[want].includes('Open Staffing') ? '/staffing?run=stub-run' : null
    say(href === wantHref && (!href || await link.getAttribute('target') === '_blank'), `${what}: the link is ${wantHref ?? 'not needed'}`, String(href))
    if (['refused', 'may be saved', 'no answer'].includes(reply)) await shot(page, `${name}-${width}-${reply}`.replace(/\W+/g, '-'))
  }
  it.reply = SAVED
  await press()
  const after = await saying(note, savedWords)
  say(savedWords ? after.got.startsWith(savedWords) : after.ok, `${name}, ${width}px, saved: the refusal is gone`, JSON.stringify(after.got))
  await close(it, `${name}, ${width}px`, REPLIES.length + 1)
}

async function autopilot(on, width) {
  const word = on ? 'on' : 'off'
  const it = await open('/overview', { autopilot: on, width })
  const { page } = it
  // Enabled only once the page is live and has a run; a Menu press before that does nothing.
  await page.waitForSelector('#side-autopilot:not([disabled])', { state: 'attached', timeout: 60000 })
  if (width < 900) await page.getByTestId('menu').click()
  await page.getByText(`Autopilot ${word}`, { exact: true }).waitFor({ timeout: 60000 })
  await place(`autopilot ${word}`, width, {
    it, words: still(word), note: page.locator('.side-foot').getByRole('alert'), scroll: false,
    press: async () => { await page.locator('.side-autopilot').click(); await page.waitForFunction(() => !document.querySelector('#side-autopilot').disabled) },
    kept: async () => (await page.locator('#side-autopilot').isChecked()) === on && await page.getByText(`Autopilot ${word}`, { exact: true }).isVisible(),
  })
  say(it.writes.every(([p, b]) => p === '/api/control' && b.runId === 'stub-run' && b.autopilot === !on), `autopilot ${word}, ${width}px: each press asked for ${on ? 'off' : 'on'}`)
}

async function orderBox(name, where, width) {
  const it = await open(where, { width })
  const box = it.page.getByTestId('order-text')
  await box.fill('Keep my words', { timeout: 60000 })
  await place(name, width, {
    it, words: WORDS.message, note: it.page.locator('.order-state'), savedWords: 'Sent to',
    press: async () => {
      if (it.reply === SAVED) await box.fill('Keep my words')
      await it.page.locator('.order-send').click()
    },
    kept: async () => await box.inputValue() === 'Keep my words' && await it.page.locator('.order-send').isEnabled(),
  })
}

async function others(width) {
  await orderBox('order box', '/orders', width)
  await orderBox('order box in the person panel', '/board/engineering/stub-run?agent=p1', width)

  let it = await open('/board/engineering/stub-run?agent=p1', { width })
  await it.page.getByTestId('ask-report').waitFor({ timeout: 60000 })
  await place('report asked in the person panel', width, {
    it, words: WORDS.message, note: it.page.locator('.adetail-ask-state'), savedWords: 'asked at',
    press: () => it.page.getByTestId('ask-report').click(),
  })

  it = await open('/board/engineering/stub-run', { width })
  await it.page.getByTestId('card-ask-report').first().waitFor({ timeout: 60000 })
  await place('report asked on a card', width, {
    it, words: WORDS.message, note: it.page.locator('.bcard-wrap').getByRole('alert'),
    press: () => it.page.getByTestId('card-ask-report').first().click(),
  })

  it = await open('/approvals', { width })
  await it.page.getByRole('button', { name: 'Blue' }).first().waitFor({ timeout: 60000 })
  await place('approvals', width, {
    it, words: WORDS.answer, note: it.page.locator('.ask').getByRole('alert'),
    press: () => it.page.getByRole('button', { name: 'Blue' }).first().click(),
    kept: async () => await it.page.getByRole('button', { name: 'Green' }).first().isEnabled(),
  })

  it = await open('/staffing?run=stub-run', { width, phase: 'design' })
  await it.page.getByTestId('st-plus-p1').click({ timeout: 60000 })
  await place('staffing', width, {
    it, words: WORDS.plan, note: it.page.getByTestId('st-save-result'), savedWords: 'Saved.', refusal: json(422, { error: PLAN_WHY }, 'no'),
    press: () => it.page.getByTestId('st-save-btn').click(),
    kept: async () => await it.page.getByTestId('st-count-p1').innerText() === '2',
  })
}

/** He sends on one run and then picks another: what is said about the first must not move to the second. */
async function switched(name, width, { it, box, send, note, pick, look = true }) {
  const { page } = it
  const at = `${name}, ${width}px`
  const link = async () => (await note.getByRole('link').count()) ? note.getByRole('link').getAttribute('href') : null
  const nothing = async (what) => {
    // Looked at for a while, because the wrong words could also come late.
    let got = ''
    for (let i = 0; i < 6 && !got; i++) { await new Promise((r) => setTimeout(r, 100)); got = flat((await note.allInnerTexts()).join(' ')) }
    say(!got && !(await link()), `${at}: ${what}`, JSON.stringify(got))
  }
  const back = async (words, href, what) => {
    await pick('stub-run')
    const { got } = await saying(note, words)
    say(got.startsWith(words) && await link() === href, `${at}: ${what}`, `${JSON.stringify(got)} ${await link()}`)
  }
  for (const [reply, stub, want] of REPLIES.filter(([r]) => ['refused', 'may be saved', 'no answer'].includes(r))) {
    it.reply = stub
    await box.fill('Keep my words'); await send()
    await saying(note, WORDS.message[want])
    await pick('other-run')
    await nothing(`${reply}, then another run: nothing is said about that one`)
    say(await box.inputValue() === '', `${at}: ${reply}, then another run: what he typed does not stand under somebody else`, await box.inputValue())
    if (look && want === 'maybe') await shot(page, `${name}-${width}-other-run`.replace(/\W+/g, '-'))
    await back(WORDS.message[want], want === 'refused' ? null : '/orders?run=stub-run', `${reply}, back on the first run: the warning and its link are there again`)
    say(await box.inputValue() === 'Keep my words', `${at}: ${reply}, back on the first run: and so is what he typed`, await box.inputValue())
    if (look && want === 'maybe') await shot(page, `${name}-${width}-back-again`.replace(/\W+/g, '-'))
  }
  // The answer comes after he has already picked the other run.
  let go
  it.reply = REPLIES[1][1]; it.hold = new Promise((r) => { go = r })
  await box.fill('Keep my words'); await send()
  await pick('other-run'); go(); it.hold = null
  await nothing('an answer that comes after the switch is not said about the other run')
  await box.fill('A new message for the other run')
  await back(WORDS.message.maybe, '/orders?run=stub-run', 'and it is there on the run it was about, also after he typed on the other one')
  say(it.writes.length === 4 && it.writes.every(([, b]) => b.runId === 'stub-run'), `${at}: every message went to the first run`, JSON.stringify(it.writes.map(([, b]) => b.runId)))
  // Sent: the name stays the one it went to.
  it.reply = SAVED
  const to = page.getByTestId('order-to').last()
  await to.selectOption('p1'); await box.fill('Keep my words'); await send()
  await saying(note, 'Sent to Builder. They see it the next time they check their messages.')
  await to.selectOption('p0')
  say(flat(await note.innerText()).startsWith('Sent to Builder.'), `${at}: sent, then another person picked: it still names who it went to`, await note.innerText())
  await pick('other-run'); await nothing('sent, then another run: nothing is said about that one')
  await close(it, `${at}, switching run`, 5)
}

async function switching(width) {
  let it = await open('/orders', { width })
  const { page } = it
  await page.locator('.order-text textarea').waitFor({ timeout: 60000 })
  const pick = async (id) => {
    // On a phone the picker is behind Menu, and the menu covers the page while it is open.
    if (width < 900) await page.getByTestId('menu').click()
    await page.getByTestId('run-picker').selectOption(id)
    if (width < 900) await page.keyboard.press('Escape')
  }
  await switched('orders page', width, { it, box: page.getByTestId('order-text'), note: page.locator('.order-state'), send: () => page.locator('.order-send').click(), pick })

  // The plan: its answer comes after he picked another project.
  it = await open('/staffing?run=stub-run', { width, phase: 'design' })
  const result = it.page.getByTestId('st-save-result'), project = it.page.locator('select:has(option[value="other-run"]):not([data-testid="run-picker"])').first()
  await it.page.getByTestId('st-plus-p1').click({ timeout: 60000 })
  let go
  it.reply = REPLIES[1][1]; it.hold = new Promise((r) => { go = r })
  await it.page.getByTestId('st-save-btn').click()
  if (!HARNESS) {
    await project.selectOption('other-run')
    await it.page.getByTestId('st-count-p0').waitFor()
    await it.page.waitForFunction(() => location.search.includes('other-run'))
    go()
    await new Promise((r) => setTimeout(r, 700))
    say(flat(await result.innerText()) === '', `staffing, ${width}px: an answer that comes after the switch is not said about the other project`, await result.innerText())
    await project.selectOption('stub-run')
    const { ok, got } = await saying(result, WORDS.plan.maybe)
    say(ok && await result.getByRole('link').getAttribute('href') === '/staffing?run=stub-run', `staffing, ${width}px: and it is there on the project it was about`, got)
  } else go()
  await close(it, `staffing, ${width}px, switching project`, 1)
  if (HARNESS) return   // the harness has no office
  it = await open('/office?run=stub-run', { width })
  await it.page.getByTestId('drawer-open').click({ timeout: 60000 })
  await it.page.getByTestId('drawer-tab-orders').click()
  const d = it.page.getByTestId('office-drawer')
  await switched('office drawer', width, {
    it, box: d.getByTestId('order-text'), note: d.locator('.order-state'), send: () => d.locator('.order-send').click(),
    pick: (id) => d.getByTestId('drawer-filter').selectOption(id === 'stub-run' ? '__picked' : id),
  })
}

// Three components no page uses today (TopBar, Dispatch, AgentDrawer), harness only. The
// page they sit on here is made up, so their words are checked and their layout is not.
async function unused(width) {
  const at = async () => { const it = await open('/unused', { width }); await it.page.locator('.topbar').waitFor({ timeout: 60000 }); return it }
  const click = (l) => l.evaluate((b) => b.click())
  let it = await at()
  await place('unused top bar', width, {
    it, laidOut: false, words: WORDS.control, note: it.page.locator('.topbar').getByRole('alert'), press: () => click(it.page.locator('.topbar').getByRole('button', { name: 'Pause' })),
  })
  it = await at()
  await place('unused dispatch list', width, {
    it, laidOut: false, words: WORDS.answer, note: it.page.locator('.dispatch-item').getByRole('alert'), press: () => click(it.page.locator('.dispatch-item').getByRole('button', { name: 'Blue' })),
  })
  it = await at()
  await it.page.locator('#askInput').fill('Keep my words')
  await place('unused agent drawer', width, {
    it, laidOut: false, words: WORDS.message, note: it.page.locator('.drawer').getByRole('alert'), press: () => click(it.page.locator('.drawer').getByRole('button', { name: 'Send' })),
    kept: async () => await it.page.locator('#askInput').inputValue() === 'Keep my words',
  })
}

try {
  // Side by side, so the whole check stays near a minute. One that stops does not hide the rest.
  const jobs = [() => autopilot(false, 1280), () => autopilot(true, 1280), () => autopilot(false, 390)]
  for (const w of [390, 1280]) jobs.push(() => switching(w), () => others(w), ...(HARNESS ? [() => unused(w)] : []))
  if (process.env.ONLY) jobs.splice(0, jobs.length, () => switching(390), () => switching(1280))
  const ends = []
  for (let i = 0; i < jobs.length; i += 3) ends.push(...await Promise.allSettled(jobs.slice(i, i + 3).map((job) => job())))
  for (const e of ends) if (e.status === 'rejected') say(false, 'the check itself stopped', e.reason?.message)
} catch (e) { say(false, 'the check itself stopped', e.message) } finally { await browser.close() }
console.log(failed ? `${failed} FAILED` : 'ALL PASS')
process.exit(failed ? 1 : 0)
