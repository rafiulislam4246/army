// Somebody hired whom nobody has started reads "Hired, not started yet" everywhere a person
// appears, never "Idle" or "Free". Headless. Not part of `node --test`: it needs a dashboard
// already running, and it starts none.
//
//   PLAYWRIGHT=<playwright-core folder> CHROME=<headless shell> node dashboard/test/not-started-browser.mjs [baseUrl] [shotDir]
//   HARNESS=<dir>  serve a bundled copy of the pages instead   CASES=<regex>  only these   WIDTHS=1280
//
// The run is stubbed inside the browser; anything that is not a GET is refused and counted. d-not-started.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core')
const HARNESS = process.env.HARNESS || null
const BASE = HARNESS ? 'http://harness.test' : process.argv[2] || 'http://127.0.0.1:7777'
const SHOTS = process.argv[3] || null
const ONLY = new RegExp(process.env.CASES || '.')
const WIDTHS = (process.env.WIDTHS || '390,1280').split(',').map(Number)
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString()
const person = (id, name, role, reportsTo, more = {}) => ({
  id, name, role, reportsTo, state: 'idle', model: 'opus', title: `Title of ${name}`, department: 'engineering', designation: 'software-developer', floor: 7,
  assignedBy: null, employeeId: null, roleDocs: [], skills: [], tasks: [], reports: [], counts: { done: 0, failed: 0 }, tools: [],
  task: '', note: '', etaMinutes: null, etaAt: null, startedAt: null, lastBeat: null, hiredAt: ago(30), ...more,
})
const REASON = 'The work moved to another team.'
const PEOPLE = [
  person('p0', 'Commander', 'commander', null, { hiredAt: ago(60) }),       // never waited for: reads as today
  person('p1', 'Hana', 'tech-head', 'p0', { state: 'working', startedAt: ago(20), lastBeat: ago(1), task: 'Checking the build' }),
  person('nia', 'Nia', 'staff', 'p1'),                                       // nobody started them
  person('rae', 'Rae', 'staff', 'p1', { task: 'Build the form.', notStarting: { reason: REASON, by: 'p0', at: ago(5) } }),
  person('sol', 'Sol', 'staff', 'p1', { lastBeat: ago(3) }),                 // started, and has nothing in hand
  person('ola', 'Ola', 'staff', 'p1', { hiredAt: undefined }),               // hired before the date was kept
]
const RUN = {
  runId: 'stub-run', project: 'Stub project', projectRoot: '/tmp', mode: 'new', phase: 'running', objective: 'stub', runningAt: ago(50),
  createdAt: ago(90), updatedAt: ago(1), estimate: {}, ceiling: null, agents: PEOPLE, tasks: [], stats: { done: 0, total: 0 }, handoffs: [],
  control: { autopilot: false, paused: false, stopRequested: false }, approvalsError: null, approvalsOpenAtLeast: 0, messages: [], events: [], meetings: [], approvals: [],
}

let failed = 0
const say = (ok, what, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}  ${detail}`) }
const flat = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined })
const shot = (page, name) => (SHOTS ? page.screenshot({ path: path.join(SHOTS, `${name}.png`) }) : null)

async function open(where, width, run = RUN) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  const it = { page, ctx, bad: [] }
  page.on('pageerror', (e) => it.bad.push(e.message))
  const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) })
  await page.route('**/*', async (r) => {
    const q = r.request(), p = new URL(q.url()).pathname
    if (q.method() !== 'GET') { if (!p.startsWith('/__nextjs_')) it.bad.push(`${q.method()} ${p}`); return r.abort() }
    const snap = { runs: [run], at: new Date().toISOString() }
    if (p === '/api/stream') return r.fulfill({ contentType: 'text/event-stream', body: `retry: 60000\ndata: ${JSON.stringify(snap)}\n\n` })
    if (p === '/api/state') return r.fulfill(json(snap))
    if (p === '/api/agent') return r.fulfill(json({ events: [], history: [], skills: [], training: [], roleDocs: null, roleText: null }))
    if (p === '/api/costs') return r.fulfill(json({ error: 'stubbed' }, 500))
    if (p === '/api/company') return r.fulfill(json({ present: true, company: { departments: [{ id: 'engineering', name: 'Engineering', floor: 7 }], employees: [] } }))
    if (p.startsWith('/api/')) return r.fulfill(json({ present: false, record: null, matrix: null }))
    if (!HARNESS) return r.continue()
    const f = path.join(HARNESS, path.basename(p))
    return path.extname(p) ? (fs.existsSync(f) ? r.fulfill({ path: f }) : r.fulfill({ status: 404 })) : r.fulfill({ path: path.join(HARNESS, 'index.html') })
  })
  await page.goto(BASE + where, { waitUntil: 'domcontentloaded', timeout: 90000 })
  return it
}

/** All that is said there: the text, and what a screen reader or a tooltip adds. */
const said = async (at) => { await at.waitFor({ timeout: 60000 }); return flat(await at.evaluate((e) => [e.innerText, ...[e, ...e.querySelectorAll('*')].flatMap((x) => [x.getAttribute('aria-label'), x.getAttribute('title')])].filter(Boolean).join(' | '))) }
const WORDS = 'Hired, not started yet', OLD = /\b(idle|free)\b/i
/** One place: Nia and Rae read the words, Rae's reason is there, and Sol and Ola read as today. */
async function reads(what, at, today, { reason = true } = {}) {
  const [nia, rae, sol, ola] = [await said(at('nia')), await said(at('rae')), await said(at('sol')), await said(at('ola'))]
  say(nia.includes(WORDS) && !OLD.test(nia) && !/Reason given/.test(nia), `${what}: hired and not started reads "${WORDS}", never idle or free`, nia.slice(0, 260))
  say(rae.includes(WORDS) && !OLD.test(rae) && (!reason || rae.includes(`Reason given: ${REASON}`)), `${what}: with a written reason, ${reason ? 'the reason is there too' : 'it reads the same'}`, rae.slice(0, 300))
  for (const [n, t] of [['started, with nothing in hand', sol], ['hired before the date was kept', ola]]) say(t.includes(today) && !t.includes(WORDS), `${what}: ${n} reads as today, "${today}"`, t.slice(0, 200))
}
/** Every one of them shows all of its text, inside the screen. */
const fits = async (page, sel, what) => {
  const cut = await page.locator(sel).evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1 || e.getBoundingClientRect().right > innerWidth + 0.5).map((e) => e.innerText.slice(0, 80)))
  say(!cut.length, `${what}: ${sel} is not cut off`, cut.join(' | '))
}
const COUNT = '2 hired, not started yet (1 with a written reason)'
const NO_REASON = { ...RUN, agents: PEOPLE.filter((p) => p.id !== 'rae') }
const noSideways = async (page, what) => say(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${what}: nothing scrolls sideways`)

const CASES = {
  async overview(w) {
    const it = await open('/overview', w), { page } = it, what = `overview, ${w}px`
    await reads(what, (id) => page.locator('table.roster tbody tr', { hasText: `Title of ${PEOPLE.find((p) => p.id === id).name}` }), 'Waiting for an assignment')
    const tile = page.locator('.ov-tile', { hasText: WORDS })
    say(await tile.count() === 1 && flat(await tile.locator('.ov-tile-value').innerText()) === '1', `${what}: the figure is 1, without the one who has a reason`, flat(await tile.innerText().catch(() => 'no tile')))
    await noSideways(page, what)
    if (await tile.count()) await tile.scrollIntoViewIfNeeded(); await shot(page, `overview-${w}`)
    await page.locator('table.roster').scrollIntoViewIfNeeded(); await shot(page, `overview-people-${w}`)
    await it.ctx.close()
    const before = await open('/overview', w, { ...RUN, phase: 'design', runningAt: undefined })
    await before.page.locator('table.roster').waitFor({ timeout: 60000 })
    say(await before.page.locator('.ov-tile', { hasText: WORDS }).count() === 0, `${what}: no figure before the run has begun`)
    const undated = await open('/overview', w, { ...RUN, agents: PEOPLE.filter((p) => p.id !== 'nia' && p.id !== 'rae') })
    const alone = undated.page.locator('.ov-tile', { hasText: WORDS }); await alone.waitFor({ timeout: 60000 })
    const t = flat(await alone.innerText())
    say(/ 0 nobody is known to be waiting; 1 person has no hire date/.test(t) && !/everybody/.test(t), `${what}: somebody without a hire date is never said to have started`, t)
    await fits(undated.page, '.ov-tile', what); await alone.scrollIntoViewIfNeeded(); await shot(undated.page, `overview-undated-${w}`)
    before.bad.push(...undated.bad); await undated.ctx.close()
    say((await said(before.page.locator('table.roster tbody tr', { hasText: 'Title of Nia' }))).includes(WORDS), `${what}: but the words are there before it has begun`)
    return before
  },
  async departments(w) {
    const it = await open('/departments', w), { page } = it, what = `departments, ${w}px`
    await reads(what, (id) => page.locator('.bcard-wrap', { has: page.locator(`[data-agent=${id}]`) }), 'Idle')
    await page.locator('[data-agent=rae]').first().scrollIntoViewIfNeeded(); await shot(page, `departments-${w}`)
    await noSideways(page, what)
    return it
  },
  async department(w) {
    const it = await open('/board/engineering', w), what = `one department, ${w}px`
    const t = await said(it.page.locator('.pcard-people'))
    say(t.endsWith(`1 working · 3 idle · ${COUNT}`), `${what}: counted apart from the idle, and those with a reason are named`, t)
    await fits(it.page, '.pcard-people', what); await noSideways(it.page, what)
    await it.page.locator('.pcard-people').scrollIntoViewIfNeeded(); await shot(it.page, `department-${w}`)
    const two = await open('/board/engineering', w, NO_REASON), u = await said(two.page.locator('.pcard-people'))
    say(u.endsWith('· 1 hired, not started yet'), `${what}: no brackets when nobody has a reason`, u)
    it.bad.push(...two.bad); await two.ctx.close()
    return it
  },
  async project(w) {
    const it = await open('/board/engineering/stub-run', w), { page } = it, what = `project page, ${w}px`
    await reads(what, (id) => page.locator('.bcard-wrap', { has: page.locator(`[data-agent=${id}]`) }), 'Idle')
    const t = flat(await page.locator('.drill-head-meta').last().innerText())
    say(t.includes(`1 working · 3 idle · ${COUNT} · `), `${what}: counted apart from the idle, and those with a reason are named`, t)
    await fits(page, '.drill-head-meta', what); await noSideways(page, what); await shot(page, `project-head-${w}`)
    await page.locator('[data-agent=rae]').scrollIntoViewIfNeeded(); await shot(page, `project-${w}`)
    return it
  },
  async chart(w) {
    const it = await open('/chart', w), { page } = it, what = `org chart, ${w}px`
    const card = (id) => page.locator(`[data-testid=oc-card][data-agent=${id}]`)
    await reads(`${what}, fitted`, card, 'Idle', { reason: false })
    const bar = flat(await page.locator('.ch-summary').innerText())
    say(bar.endsWith(`· ${COUNT}`), `${what}: the line above it says how many, and how many of them have a reason`, bar)
    await fits(page, '.ch-summary', what); await noSideways(page, what)
    const two = await open('/chart', w, NO_REASON); await two.page.locator('.ch-summary').waitFor({ timeout: 60000 })
    const u = flat(await two.page.locator('.ch-summary').innerText())
    say(u.endsWith('· 1 hired, not started yet'), `${what}: no brackets when nobody has a reason`, u)
    it.bad.push(...two.bad); await two.ctx.close()
    await shot(page, `chart-${w}`)
    for (let i = 0; i < 20 && await card('nia').getAttribute('data-mode') !== 'full'; i++) { await page.getByTestId('oc-zoom-in').click(); await page.waitForTimeout(80) }
    say(await card('nia').getAttribute('data-mode') === 'full', `${what}: zoomed in, the cards are whole`)
    await reads(`${what}, zoomed in`, card, 'Idle')
    await page.waitForTimeout(400)
    const out = await page.evaluate(() => [...document.querySelectorAll('[data-testid=oc-card] .ch-pill')].filter((e) => { const p = e.getBoundingClientRect(), c = e.parentElement.getBoundingClientRect(); return p.right > c.right + 0.5 || p.left < c.left - 0.5 || e.scrollWidth > e.clientWidth }).length)
    say(out === 0, `${what}: the words fit in the card`, `${out} outside`)
    await card('rae').scrollIntoViewIfNeeded(); await shot(page, `chart-zoomed-${w}`)
    return it
  },
  async panel(w) {
    const what = `person panel, ${w}px`, its = {}
    for (const id of ['nia', 'rae', 'sol', 'ola']) its[id] = await open(`/chart?agent=${id}`, w)
    await reads(what, (id) => its[id].page.getByTestId('agent-detail'), 'free right now')
    say(flat(await its.rae.page.getByTestId('agent-plain-doing').innerText()) === `${WORDS}. Written down for them: Build the form.`, `${what}: what is written down for them is not said to be under way`)
    for (const id of ['nia', 'sol']) {
      const t = await its[id].page.getByTestId('agent-detail').locator('.dl').first().innerText()
      say(flat(t).includes(id === 'nia' ? `State ${WORDS}` : 'State idle'), `${what}: the State line of ${id}`)
    }
    await shot(its.rae.page, `panel-${w}`)
    for (const id of ['rae', 'sol', 'ola']) { its.nia.bad.push(...its[id].bad); await its[id].ctx.close() }
    return its.nia
  },
  async office(w) {
    const it = await open('/office', w), { page } = it, what = `office, ${w}px`
    const name = (id) => PEOPLE.find((p) => p.id === id).name
    await reads(`${what}, the list`, (id) => page.locator('.ofc-people > li', { has: page.locator('.ofc-person-name', { hasText: name(id) }) }), 'free')
    await reads(`${what}, the rooms`, (id) => page.locator('.ofc-roomrow-who > li', { has: page.locator('.ofc-roomrow-name', { hasText: name(id) }) }).first(), 'free', { reason: false })
    const stage = await page.locator('.ofc-stage').getAttribute('aria-label')
    say(stage.includes(`Nia ${WORDS}, Rae ${WORDS}`) && stage.includes('Sol free') && stage.includes('Ola free'), `${what}: the floor, read out`, stage)
    if (w >= 900) {
      // Bubbles over the desks are drawn only where the floor is wide enough (OfficeView `compact`).
      const wide = await open('/office', 1680), at = wide.page
      await at.locator('[data-bubbles-choice=everyone]').click({ timeout: 60000 })
      await reads(`${what}, the bubbles, on a wider screen`, (id) => at.locator(`.ofc-bubble[data-agent=${id}]`), 'free', { reason: false })
      await at.waitForTimeout(800); await shot(at, 'office-1680')
      it.bad.push(...wide.bad); await wide.ctx.close()
    }
    await page.waitForTimeout(800); await shot(page, `office-${w}`)
    await page.locator('.ofc-people').scrollIntoViewIfNeeded(); await shot(page, `office-list-${w}`)
    return it
  },
}

for (const w of WIDTHS) {
  const jobs = Object.entries(CASES).filter(([name]) => ONLY.test(name))
  while (jobs.length) {
    await Promise.all(jobs.splice(0, 3).map(async ([name, f]) => {
      try {
        const it = await f(w)
        say(!it.bad.length, `${name}, ${w}px: no page error, nothing written`, JSON.stringify(it.bad).slice(0, 300)); await it.ctx.close()
      } catch (e) { say(false, `${name}, ${w}px: the check itself stopped`, String(e.message).slice(0, 300)) }
    }))
  }
}
await browser.close()
console.log(failed ? `${failed} FAILED` : 'ALL PASS')
process.exit(failed ? 1 : 0)
