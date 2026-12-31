// Several open reports of one person, measured on the rendered page, headless. Not part of
// `node --test`: it needs a dashboard already running, and it starts none.
//
//   PLAYWRIGHT=<playwright-core folder> CHROME=<headless shell> node dashboard/test/open-reports-browser.mjs [baseUrl] [shotDir]
//
// The run is stubbed inside the browser. Any request that is not a GET, and any unstubbed
// /api path, is aborted and counted as a failure. s-dash-reports.
import { createRequire } from 'node:module'
import path from 'node:path'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core')
const BASE = process.argv[2] || 'http://127.0.0.1:7777'
const SHOTS = process.argv[3] || null
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString()
const rep = (min, verdict, summary, more = {}) => ({ id: `rep-${min}`, at: ago(min), to: 'h', summary, evidence: 'stub', claimEvidence: 'stub', verdict, round: 0, tasks: ['t1'], ...more })
const agent = (id, name, role, reportsTo, reports = [], more = {}) => ({
  id, name, role, reportsTo, state: 'working', model: 'opus', title: name, department: 'engineering', designation: null, floor: 7,
  assignedBy: null, employeeId: null, roleDocs: [], skills: [], tasks: [], reports, counts: {}, tools: [],
  task: 'A stubbed task', note: null, etaMinutes: null, etaAt: null, startedAt: ago(60), lastBeat: ago(1), ...more,
})
const TWO = ['The order box keeps its warning with its project.', 'The office shows every report that waits.']
const people = () => [
  agent('c', 'Commander', 'commander', null, [rep(41, 'submitted', 'The first half of the run is ready to read.', { to: null }), rep(40, 'accepted', 'The plan is written.', { to: null })]),
  agent('h', 'Head', 'tech-head', 'c'),
  agent('two', 'Twofold', 'staff', 'h', [rep(30, 'submitted', TWO[0]), rep(20, 'submitted', `${TWO[1]} r9-codes, lib/x.ts`)]),
  agent('mix', 'Mixed', 'staff', 'h', [rep(29, 'submitted', 'The older work still waits.'), rep(19, 'accepted', 'The newer work is accepted.')], { state: 'done' }),
  // as written before the new fields, and before a summary had to be plain
  agent('old', 'Oldtimer', 'staff', 'h', [{ at: ago(28), to: 'h', summary: 'An old record without the new fields.', evidence: 'stub' }]),
  agent('code', 'Coder', 'staff', 'h', [rep(27, 'submitted', 'r3-chart: F3 in components/chart/Card.tsx')]),
  agent('none', 'Settled', 'staff', 'h', [rep(26, 'accepted', 'Nothing of this waits.')]),
]
const run = (runId, project, phase) => ({
  runId, project, projectRoot: '/tmp', mode: 'new', phase, objective: 'stub', createdAt: ago(90), updatedAt: ago(1), estimate: {}, ceiling: null,
  agents: people(), tasks: [{ id: 't1', title: 'Cards that fit their text', owner: 'code', state: 'review' }], stats: {}, handoffs: [],
  control: { autopilot: false }, approvals: [], approvalsError: null, approvalsOpenAtLeast: 0, messages: [], events: [], meetings: [],
})
const SNAP = { runs: [run('stub-run', 'Stub project', 'running'), run('ended-run', 'Ended project', 'stopped')], at: ago(0) }
const WAITS = {
  c: ['1 report waits to be checked', 'The first half of the run is ready to read.', 'with you'],
  two: ['2 reports wait to be checked', ...TWO, 'with Head'],
  mix: ['1 report waits to be checked', 'The older work still waits.', 'with Head'],
  old: ['1 report waits to be checked', 'An old record without the new fields.', 'with Head'],
  code: ['1 report waits to be checked', 'Work on: Cards that fit their text', 'with Head'],
}

let failed = 0
const say = (ok, what, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}  ${detail}`) }
const flat = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined })

async function open(where, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  const bad = []
  page.on('pageerror', (e) => bad.push(e.message))
  await page.route('**/*', (r) => {
    const q = r.request(), p = new URL(q.url()).pathname
    if (q.method() !== 'GET') { if (!p.startsWith('/__nextjs_')) bad.push(`${q.method()} ${p}`); return r.abort() }
    if (!p.startsWith('/api/')) return r.continue()
    const json = (body) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(body) })
    if (p === '/api/stream') return r.fulfill({ contentType: 'text/event-stream', body: `retry: 60000\ndata: ${JSON.stringify(SNAP)}\n\n` })
    if (p === '/api/state') return json(SNAP)
    if (p === '/api/company') return json({ present: false, company: null })
    if (p === '/api/flags') return json({ present: false, record: null })
    if (p === '/api/capabilities') return json({ present: false, matrix: null })
    if (p === '/api/agent') return json({ events: [], skills: [], training: [], roleDocs: null, roleText: null })
    if (p === '/api/costs') return json({ cost: null })
    bad.push(`unstubbed ${p}`)
    return r.abort()
  })
  await page.goto(BASE + where, { waitUntil: 'domcontentloaded', timeout: 90000 })
  return { ctx, page, bad }
}
const shot = (page, name) => (SHOTS ? page.screenshot({ path: path.join(SHOTS, `${name}.png`) }) : null)
/** Lines inside the window, nothing cut off, 4.5:1 or better, and no sideways scroll. */
const drawn = (at) => at.evaluate((e) => {
  const px = (css) => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.fillStyle = css; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data] }
  const lum = (c) => { const [x, y, z] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * x + 0.7152 * y + 0.0722 * z }
  let b = e; while (b && px(getComputedStyle(b).backgroundColor)[3] < 255) b = b.parentElement
  const lines = [...e.querySelectorAll('.apanel-a, .report-sum, .report-meta')]
  const ratio = Math.min(...lines.map((x) => { const [hi, lo] = [lum(px(getComputedStyle(x).color)), b ? lum(px(getComputedStyle(b).backgroundColor)) : 1].sort((p, q) => q - p); return (hi + 0.05) / (lo + 0.05) }))
  const inside = lines.every((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth && x.scrollWidth <= x.clientWidth + 1 })
  return { ok: inside && ratio >= 4.5 && document.documentElement.scrollWidth <= innerWidth, inside, ratio: Math.round(ratio * 100) / 100, wide: document.documentElement.scrollWidth - innerWidth }
})
const same = (text, words) => words.every((w) => text.includes(w))

async function office(width) {
  const { ctx, page, bad } = await open('/office?run=stub-run', width)
  const list = page.locator('.ofc-people')
  await list.getByText('Twofold').waitFor({ timeout: 90000 })
  for (const [id, words] of Object.entries(WAITS)) {
    const box = list.locator(`[data-testid=waiting-reports][data-agent=${id}]`)
    const text = await box.count() ? flat(await box.innerText()) : ''
    say(same(text, words) && await box.getByRole('listitem').count() === (id === 'two' ? 2 : 1), `office list, ${width}px, ${id}: how many wait and what each is about`, JSON.stringify(text))
    if (!text) continue
    const d = await drawn(box)
    say(d.ok, `office list, ${width}px, ${id}: readable, not cut off, no sideways scroll`, JSON.stringify(d))
  }
  say(await list.locator('[data-agent=none]').count() === 0, `office list, ${width}px: nothing for someone with nothing open`)
  const state = async (name) => flat(await list.locator('li', { has: page.locator('.ofc-person-name', { hasText: name }) }).locator('.ofc-state').first().innerText())
  say(await state('Twofold') === "at the head's desk with reports" && await state('Mixed') === "at the head's desk with a report", `office list, ${width}px: the older report keeps them at the head's desk`, `${await state('Twofold')} / ${await state('Mixed')}`)
  const door = await page.locator('[data-ceo-room]').getAttribute('aria-label', { timeout: 30000 })
  say(door === 'CEO room: 1 waiting for you. Open it.', `office, ${width}px: the CEO room counts the older report that waits for him`, door)
  if (await list.locator('[data-agent=two]').count()) await list.locator('[data-agent=two]').evaluate((e) => e.scrollIntoView({ block: 'center' }))
  await shot(page, `office-${width}`)
  await page.getByTestId('drawer-open').click()
  await page.getByTestId('drawer-tab-reports').click()
  const tab = flat(await page.getByTestId('drawer-tab-reports').innerText())
  say(tab === 'Reports 1' || tab === 'Reports1', `office drawer, ${width}px: the tab counts the same one`, tab)
  say(!bad.length, `office, ${width}px: no page error, no write`, JSON.stringify(bad).slice(0, 300))
  await ctx.close()
}

/** The bubbles over the floor. OfficeView draws none while the floor is under 640 px wide, which it is at 1280. */
async function bubbles(width) {
  const { ctx, page, bad } = await open('/office?run=stub-run', width)
  const word = async (id) => flat(await page.locator(`.ofc-bubble[data-agent=${id}] .ofc-bubble-word`).first().textContent({ timeout: 60000 }))
  const w = { two: await word('two'), mix: await word('mix') }
  say(w.two === '2 reports with Head, waiting for a ruling' && w.mix === 'report with Head, waiting for a ruling', `office floor, ${width}px: the bubbles`, JSON.stringify(w))
  await page.waitForTimeout(1500)   // the labels find their places
  await shot(page, `bubbles-${width}`)
  say(!bad.length, `office floor, ${width}px: no page error, no write`, JSON.stringify(bad).slice(0, 300))
  await ctx.close()
}

async function panel(width) {
  const { ctx, page, bad } = await open('/chart?run=stub-run&agent=two', width)
  const at = page.getByTestId('agent-detail')
  await at.waitFor({ timeout: 90000 })
  const box = at.getByTestId('waiting-reports')
  const text = await box.count() ? flat(await box.innerText()) : ''
  say(same(text, WAITS.two), `person panel, ${width}px: both reports`, JSON.stringify(text))
  if (text) {
    await page.waitForTimeout(500)   // the panel slides in
    const d = await drawn(box)
    say(d.ok, `person panel, ${width}px: readable, not cut off, no sideways scroll`, JSON.stringify(d))
  }
  await shot(page, `panel-${width}`)
  say(!bad.length, `person panel, ${width}px: no page error, no write`, JSON.stringify(bad).slice(0, 300))
  await ctx.close()
}

async function rest(width) {
  let { ctx, page, bad } = await open('/overview?run=stub-run', width)
  const tile = async () => flat(await page.locator('.ov-tile', { hasText: 'Work waiting to be checked' }).locator('.ov-tile-value').innerText({ timeout: 60000 }))
  say(await tile() === '6', `overview, ${width}px: all six that wait, the old record too`, await tile())
  say(!bad.length, `overview, ${width}px: no page error, no write`, JSON.stringify(bad).slice(0, 300))
  await ctx.close()

  // A run that ended: nobody will rule on anything there, so nothing reads as waiting.
  ;({ ctx, page, bad } = await open('/reports?run=ended-run', width))
  await page.getByTestId('reports').waitFor({ timeout: 60000 })
  // The page shows the first run for a moment before the one in the address. The next line names the run it read.
  await page.getByTestId('reports').getByText('on Ended project').first().waitFor({ timeout: 20000 }).catch(() => {})
  const page1 = flat(await page.getByTestId('reports').innerText())
  say(/ 0 waiting to be checked/.test(page1) && page1.includes('6 never checked before the run ended') && !/not checked yet|nobody has checked it yet/i.test(page1), `reports page of an ended run, ${width}px: nothing waits`, page1.slice(0, 260))
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  say(wide <= 0, `reports page of an ended run, ${width}px: no sideways scroll`, String(wide))
  await shot(page, `ended-reports-${width}`)
  await page.goto(`${BASE}/office?run=ended-run`, { waitUntil: 'domcontentloaded' })
  await page.locator('.ofc-people').getByText('Twofold').waitFor({ timeout: 90000 })
  // The page shows the first run for a moment before the one in the address: give it time to settle.
  const NONE = 'CEO room: nothing waiting. Open approvals.'
  await page.locator(`[data-ceo-room][aria-label="${NONE}"]`).waitFor({ timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(1000)
  const door = await page.locator('[data-ceo-room]').getAttribute('aria-label', { timeout: 30000 })
  say(await page.getByTestId('waiting-reports').count() === 0 && door === NONE, `office of an ended run, ${width}px: nothing waits`, door)
  say(!bad.length, `ended run, ${width}px: no page error, no write`, JSON.stringify(bad).slice(0, 300))
  await ctx.close()
}

for (const [w, checks] of [[390, [office, panel, rest]], [1280, [office, panel, rest]], [1920, [bubbles]]]) {
  for (const e of await Promise.allSettled(checks.map((f) => f(w)))) if (e.status === 'rejected') say(false, `${w}px: the check itself stopped`, String(e.reason?.message).slice(0, 400))
}
await browser.close()
console.log(failed ? `${failed} FAILED` : 'ALL PASS')
process.exit(failed ? 1 : 0)
