// Rafiul's questions and orders that wait too long, measured on the rendered page, headless.
// Not part of `node --test`: it needs a dashboard already running, and it starts none.
//
//   PLAYWRIGHT=<playwright-core folder> CHROME=<headless shell> node dashboard/test/late-browser.mjs [baseUrl] [shotDir]
//   HARNESS=<dir>  serve a bundled copy of the pages (index.html, app.js, app.css) instead; no 3D room there
//
// The runs are stubbed inside the browser, and the page's time is frozen. Any request that is not a GET, and any unstubbed
// /api path, is aborted and counted as a failure. s-dash-ceo.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core')
const HARNESS = process.env.HARNESS || null
const BASE = HARNESS ? 'http://harness.test' : process.argv[2] || 'http://127.0.0.1:7777'
const SHOTS = process.argv[3] || null
const T0 = Date.now()
const ago = (min) => new Date(T0 - min * 60_000).toISOString()
const agent = (id, name, role, reportsTo, state = 'working') => ({
  id, name, role, reportsTo, state, model: 'opus', title: name, department: 'engineering', designation: null, floor: 7,
  assignedBy: null, employeeId: null, roleDocs: [], skills: [], tasks: [], reports: [], counts: {}, tools: [],
  task: 'A stubbed task', note: null, etaMinutes: null, etaAt: null, startedAt: ago(60), lastBeat: ago(1),
})
const msg = (id, min, question, more = {}) => ({ id, at: ago(min), from: 'rafiul', to: 's', kind: 'question', question, answer: null, answeredAt: null, state: 'open', ...more })
const run = (runId, project, messages, more = {}) => ({
  runId, project, projectRoot: '/tmp', mode: 'new', phase: 'running', objective: 'stub', createdAt: ago(90), updatedAt: ago(1), estimate: {}, ceiling: null,
  agents: [agent('c', 'Commander', 'commander', null), agent('s', 'Sam Builder', 'staff', 'c'), agent('d', 'Dee Tester', 'staff', 'c', 'done')],
  tasks: [], stats: {}, handoffs: [], approvals: [], approvalsError: null, approvalsOpenAtLeast: 0, events: [], meetings: [],
  control: { autopilot: false, paused: false, stopRequested: false }, messages, ...more,
})
const paused = { control: { autopilot: false, paused: true, stopRequested: false } }
const filler = Array.from({ length: 14 }, (_, i) => msg(`msg-f${i}`, 3 - i / 10, `An answered question number ${i}`, { state: 'answered', answeredAt: ago(1), answer: 'Done.' }))
const RUNS = [
  run('front', 'Shop website', [msg('msg-four', 4, 'Four minutes only'), msg('msg-six', 6, 'Is the payment page ready to try?'), msg('msg-done', 40, 'Already answered', { state: 'answered', answeredAt: ago(3), answer: 'Yes.' }), ...filler]),
  run('other', 'Clinic phone line', [msg('msg-order', 65, `Send me the list of calls from last week, and say which of them nobody picked up. ${'Then compare it with the week before. '.repeat(8)}`, { kind: 'order', to: 'd' }),
    { id: 'msg-old', at: ago(26 * 60), from: 'rafiul', to: 's', question: 'A record from before the newer fields' }]),
  run('still', 'Paused project', [msg('msg-p', 30, 'Asked before the pause')], paused),
  run('over', 'Ended project', [msg('msg-e', 300, 'Asked before it ended')], { phase: 'stopped' }),
]
const EXPECT = [
  ['msg-old', ['Sam Builder owes you an answer', '1 day 2 hours', 'Your question: A record from before', 'Clinic phone line']],
  ['msg-order', ['Dee Tester owes you an answer', '1 hour 5 minutes', 'Your order: Send me the list of calls', 'Dee Tester has finished, so Commander can answer for them.', 'Clinic phone line']],
  ['msg-six', ['Sam Builder owes you an answer', 'You have waited 6 minutes', 'Your question: Is the payment page ready to try?', 'Shop website']],
]

let failed = 0
const say = (ok, what, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}  ${detail}`) }
const flat = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined })
const shot = (page, name) => (SHOTS ? page.screenshot({ path: path.join(SHOTS, `${name}.png`) }) : null)

async function open(where, width, runs = RUNS) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  await page.clock.setFixedTime(new Date(T0))   // the page's time stands still, so a slow load makes nothing later
  const bad = []
  const snap = { runs, at: ago(0) }
  page.on('pageerror', (e) => bad.push(e.message))
  await page.route('**/*', (r) => {
    const q = r.request(), p = new URL(q.url()).pathname
    if (q.method() !== 'GET') { if (!p.startsWith('/__nextjs_')) bad.push(`${q.method()} ${p}`); return r.abort() }
    if (!p.startsWith('/api/')) {
      if (!HARNESS) return r.continue()
      const f = path.join(HARNESS, path.basename(p))
      return path.extname(p) ? (fs.existsSync(f) ? r.fulfill({ path: f }) : r.fulfill({ status: 404 })) : r.fulfill({ path: path.join(HARNESS, 'index.html') })
    }
    const json = (body) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(body) })
    if (p === '/api/stream') return r.fulfill({ contentType: 'text/event-stream', body: `retry: 60000\ndata: ${JSON.stringify(snap)}\n\n` })
    if (p === '/api/state') return json(snap)
    if (p === '/api/company') return json({ present: false, company: null })
    if (p === '/api/flags') return json({ present: false, record: null })
    if (p === '/api/capabilities') return json({ present: false, matrix: null })
    if (p === '/api/agent') return json({ events: [], skills: [], training: [], roleDocs: null, roleText: null })
    bad.push(`unstubbed ${p}`)
    return r.abort()
  })
  await page.goto(BASE + where, { waitUntil: 'domcontentloaded', timeout: 90000 })
  return { ctx, page, bad }
}

/** Every line and link: inside the window, not cut, nothing drawn over it, 4.5:1 or better, and links tall enough on a phone. */
const drawn = (box) => box.evaluate(async (e) => {
  const px = (css) => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.fillStyle = css; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data] }
  const lum = (c) => { const [x, y, z] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * x + 0.7152 * y + 0.0722 * z }
  const ground = lum(px(getComputedStyle(e).backgroundColor))
  const out = { lines: 0, covered: [], cut: [], ratio: 99, short: [], wide: document.documentElement.scrollWidth - innerWidth }
  for (const x of e.querySelectorAll('h2, p, a, strong, .late-kind, .late-note')) {
    x.scrollIntoView({ block: 'center' })
    const r = x.getBoundingClientRect(), t = x.textContent.trim().slice(0, 30)
    out.lines++
    if (r.width <= 0 || r.left < 0 || r.right > innerWidth + 0.5 || x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== 'inline') out.cut.push(t)
    for (const [l, m] of [[r.left + 2, r.top + r.height / 2], [r.left + r.width / 2, r.top + 4], [r.right - 3, r.bottom - 4]]) {
      const top = document.elementFromPoint(l, m)
      if (top && !e.contains(top)) { out.covered.push(`${t} by ${top.className || top.tagName}`); break }
    }
    const [hi, lo] = [lum(px(getComputedStyle(x).color)), ground].sort((p, q) => q - p)
    out.ratio = Math.min(out.ratio, Math.round((hi + 0.05) / (lo + 0.05) * 100) / 100)
    if (x.tagName === 'A' && innerWidth < 640 && r.height < 44 && !x.closest('.late-paused')) out.short.push(t)
  }
  return { ok: out.lines > 8 && !out.covered.length && !out.cut.length && !out.short.length && out.ratio >= 4.5 && out.wide <= 0, ...out }
})

/** The list as a person reads it: which items, in which order, with which words. */
async function check(page, box, what) {
  const there = await box.first().waitFor({ timeout: 20000 }).then(() => true, () => false)
  say(there, `${what}: the list is there`)
  if (!there) return false
  const ids = await box.locator('[data-late-item]').evaluateAll((l) => l.map((x) => x.dataset.lateItem))
  say(ids.join() === EXPECT.map((x) => x[0]).join(), `${what}: the three that wait too long, the oldest first`, ids.join())
  for (const [id, words] of EXPECT) {
    const text = flat(await box.locator(`[data-late-item=${id}]`).innerText().catch(() => ''))
    say(words.every((w) => text.includes(w)), `${what}, ${id}: who, how long, what he asked, which project`, text.slice(0, 260))
  }
  const all = flat(await box.innerText())
  say(!/Four minutes only|Already answered|before it ended|Asked before the pause/.test(all), `${what}: nothing at 4 minutes, answered, ended or paused is listed`)
  say(all.includes('Paused project is paused. One message of yours waits there until it goes on.'), `${what}: the paused project says it is paused`)
  const d = await drawn(box)
  say(d.ok, `${what}: every line in view, nothing over it, readable`, JSON.stringify(d))
  return true
}

async function office(width) {
  const { ctx, page, bad } = await open('/office?run=front', width)
  await page.locator('.ofc-people').getByText('Sam Builder').waitFor({ timeout: 90000 })
  if (!HARNESS) await page.waitForSelector('.ofc-stage canvas', { timeout: 90000 })
  const box = page.locator('.ofc > [data-testid=late-answers]')
  const there = await check(page, box, `office, ${width}px`)
  if (there) {
    const [b, s] = await Promise.all([box.boundingBox(), page.locator('.ofc-stage').boundingBox()])
    say(b.y + b.height <= s.y, `office, ${width}px: it ends above the 3D room`, `${Math.round(b.y + b.height)} ${Math.round(s.y)}`)
  }
  await page.evaluate(() => scrollTo(0, 0))
  await shot(page, `office-${width}`)
  await page.getByTestId('drawer-open').click()
  await page.getByTestId('drawer-tab-approvals').click()
  await page.waitForTimeout(600)
  await check(page, page.getByTestId('office-drawer').getByTestId('late-answers'), `office drawer, ${width}px`)
  await page.getByTestId('office-drawer').evaluate((e) => { e.scrollTop = 0 })
  await shot(page, `drawer-${width}`)
  await page.getByTestId('drawer-close').click()
  if (!HARNESS && there) {
    await page.evaluate(() => { Element.prototype.requestFullscreen = undefined })   // headless: the page's own full-screen layer
    await page.getByRole('button', { name: /full screen/i }).first().click()
    await page.locator('.ofc[data-fullscreen=layer]').waitFor({ timeout: 10000 })
    await page.waitForTimeout(800)
    const [b, s, f] = await Promise.all([box.boundingBox(), page.locator('.ofc-stage').boundingBox(), page.locator('.ofc-fsbar').boundingBox()])
    const h = await page.evaluate(() => innerHeight)
    say(b.y >= 0 && b.y + b.height <= s.y + 1 && f.y >= b.y + b.height - 1 && s.y + s.height <= h + 1 && s.height > h / 2, `office, full screen, ${width}px: the list is above the room, the room and its controls fit under it`, JSON.stringify([b, s, f].map((x) => [Math.round(x.y), Math.round(x.y + x.height)])))
    await box.evaluate((e) => { e.scrollTop = 0 })
    await shot(page, `office-full-${width}`)
  }
  say(!bad.length, `office, ${width}px: no page error, no write`, JSON.stringify(bad).slice(0, 300))
  await ctx.close()
}

async function approvals(width) {
  const { ctx, page, bad } = await open('/approvals', width)
  await page.getByText('CEO chamber').first().waitFor({ timeout: 90000 })
  const box = page.locator('.ap [data-testid=late-answers]')
  if (await check(page, box, `approvals, ${width}px`)) {
    await page.evaluate(() => scrollTo(0, 0))
    await shot(page, `approvals-${width}`)
    // From one project to a message of another one: the page must bring that project in front, and that line in view.
    const link = box.locator('[data-late-item=msg-six]').getByRole('link')
    say(await link.getAttribute('href') === '/orders?run=front#sent-msg-six', `approvals, ${width}px: the link names the project and the message`, await link.getAttribute('href'))
    await link.click()
    const line = page.locator('#sent-msg-six')
    await line.waitFor({ timeout: 60000 })
    await page.waitForTimeout(800)
    const at = await line.boundingBox()
    say(at.y >= 0 && at.y + at.height <= 900 && /not answered yet/.test(await line.innerText()) && await line.evaluate((e) => document.activeElement === e), `orders, ${width}px: the link lands on that message, in view, where the answer will appear`, `${Math.round(at.y)} ${flat(await line.innerText())}`)
    await shot(page, `orders-${width}`)
  }
  say(!bad.length, `approvals, ${width}px: no page error, no write`, JSON.stringify(bad).slice(0, 300))
  await ctx.close()
}

async function quiet(width) {
  const { ctx, page, bad } = await open('/office?run=front', width, [run('front', 'Shop website', [msg('msg-four', 4, 'Four minutes only')]), RUNS[3]])
  await page.locator('.ofc-people').getByText('Sam Builder').waitFor({ timeout: 90000 })
  await page.waitForTimeout(1500)
  say(await page.getByTestId('late-answers').count() === 0 && !bad.length, `office, ${width}px: nothing late, so no list and no empty box`, JSON.stringify(bad))
  await ctx.close()
}

async function many(width) {
  const { ctx, page } = await open('/office?run=front', width, [run('front', 'Shop website', Array.from({ length: 8 }, (_, i) => msg(`msg-m${i}`, 10 + i, `Question ${i}`)))])
  const box = page.locator('.ofc > [data-testid=late-answers]')
  if (await box.waitFor({ timeout: 90000 }).then(() => true, () => false)) {
    const visible = () => box.locator('[data-late-item]:visible').count()
    const before = await visible()
    const head = flat(await box.getByRole('heading').innerText())
    await box.getByText('Show 3 more').click()
    say(before === 5 && await visible() === 8 && head === '8 of your messages have no answer yet', `office, ${width}px: five show, the count says eight, one press shows the rest`, `${before} "${head}"`)
  } else say(false, `office, ${width}px: eight late, the list is there`)
  await ctx.close()
}

for (const w of [390, 1280]) {
  for (const e of await Promise.allSettled([office(w), approvals(w), quiet(w), many(w)])) if (e.status === 'rejected') say(false, `${w}px: the check itself stopped`, String(e.reason?.message).slice(0, 400))
}
await browser.close()
console.log(failed ? `${failed} FAILED` : 'ALL PASS')
process.exit(failed ? 1 : 0)
