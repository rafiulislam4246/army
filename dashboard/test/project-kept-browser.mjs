// A project's own page keeps its open panel and his words when a snapshot comes without that
// project, and says that it could not refresh. Headless. Not part of `node --test`: it needs a
// dashboard already running, and it starts none.
//
//   PLAYWRIGHT=<playwright-core folder> CHROME=<headless shell> node dashboard/test/project-kept-browser.mjs [baseUrl] [shotDir]
//   HARNESS=<dir>  serve a bundled copy of the pages instead   CASES=<regex>  only these   WIDTHS=1280
//
// The runs are stubbed inside the browser and every write is answered there. d-page-kept.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core')
const HARNESS = process.env.HARNESS || null
const BASE = HARNESS ? 'http://harness.test' : process.argv[2] || 'http://127.0.0.1:7777'
const SHOTS = process.argv[3] || null
const ONLY = new RegExp(process.env.CASES || '.')
const WIDTHS = (process.env.WIDTHS || '390,1280').split(',').map(Number)
const A = 'Shop website', B = 'Clinic phone line', WORDS = 'Stop the build and delete the draft.'
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString()
const agent = (id, name, role, reportsTo, task) => ({
  id, name, role, reportsTo, state: 'working', model: 'opus', title: name, department: 'engineering', designation: null, floor: 7,
  assignedBy: null, employeeId: null, roleDocs: [], skills: [], tasks: [], reports: [], counts: {}, tools: [],
  task, note: null, etaMinutes: null, etaAt: null, startedAt: ago(60), lastBeat: ago(1),
})
// Sixteen people, so the page is longer than the screen. Both projects have the same person p1.
const run = (k, task = 'A stubbed task') => ({
  runId: `run-${k}`, project: k === 'a' ? A : B, projectRoot: '/tmp', mode: 'new', phase: 'running', objective: 'stub',
  createdAt: ago(90), updatedAt: ago(1), estimate: {}, ceiling: null,
  agents: [agent('p0', 'Commander', 'commander', null, task), ...Array.from({ length: 15 }, (_, i) => agent(`p${i + 1}`, i ? `Helper ${i}` : 'Builder', 'staff', 'p0', task))],
  tasks: [], stats: {}, handoffs: [], control: { autopilot: false, paused: false, stopRequested: false }, approvalsError: null, approvalsOpenAtLeast: 0, messages: [], events: [], meetings: [], approvals: [],
})
const STAGES = {
  both: () => [run('a'), run('b')],
  'without it': () => [run('b')],
  back: () => [run('a', 'A newer task'), run('b')],
}

let failed = 0
const say = (ok, what, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}  ${detail}`) }
const flat = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined })
const shot = (page, name) => (SHOTS ? page.screenshot({ path: path.join(SHOTS, `${name}.png`) }) : null)

async function open(where, width, stage = 'both') {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(8000)
  const it = { page, ctx, writes: [], bad: [], stage, served: 0, skipOnce: false, old: 0 }   // old: minutes since the machine was read
  page.on('pageerror', (e) => it.bad.push(e.message))
  const snap = () => {
    it.served++
    const runs = STAGES[it.skipOnce ? 'without it' : it.stage]()
    it.skipOnce = false
    return { runs, at: ago(it.old) }
  }
  const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) })
  await page.route('**/*', async (r) => {
    const q = r.request(), p = new URL(q.url()).pathname
    if (q.method() !== 'GET') {
      if (p.startsWith('/__nextjs_')) return r.abort()
      it.writes.push([p, q.postDataJSON()])
      return r.fulfill(json({}))
    }
    if (p === '/api/stream') return r.fulfill({ contentType: 'text/event-stream', body: `retry: 250\ndata: ${JSON.stringify(snap())}\n\n` })
    if (p === '/api/state') return r.fulfill(json(snap()))
    if (p === '/api/agent') return r.fulfill(json({ events: [], history: [] }))
    if (p === '/api/costs') return r.fulfill(json({ error: 'stubbed' }, 500))
    if (p.startsWith('/api/')) return r.fulfill(json({ present: false, company: null, record: null, matrix: null }))
    if (!HARNESS) return r.continue()
    const f = path.join(HARNESS, path.basename(p))
    return path.extname(p) ? (fs.existsSync(f) ? r.fulfill({ path: f }) : r.fulfill({ status: 404 })) : r.fulfill({ path: path.join(HARNESS, 'index.html') })
  })
  /** The machine moves on, and the page has drawn it. */
  it.go = async (next) => {
    it.stage = next
    const from = it.served
    for (const end = Date.now() + 20000; it.served < from + 3 && Date.now() < end;) await page.waitForTimeout(50)
    await page.waitForTimeout(400)
  }
  await page.goto(BASE + where, { waitUntil: 'domcontentloaded', timeout: 90000 })
  return it
}

async function wrote(it, what, to) {
  for (const end = Date.now() + 5000; !it.writes.length && Date.now() < end;) await it.page.waitForTimeout(50)
  await it.page.waitForTimeout(200)
  const [first] = it.writes
  say(it.writes.length === 1 && first[0] === '/api/msg' && first[1].runId === 'run-a' && first[1].to === to, what, JSON.stringify(it.writes.map(([p, b]) => [p, b.runId, b.to])))
  it.writes.length = 0
}

/** Every notice he can really see: on the screen, and with nothing drawn over it. */
const seen = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid=not-refreshed]')].flatMap((e) => {
  const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2
  const top = document.elementFromPoint(x, y)
  if (b.width < 100 || b.left < 0 || b.right > innerWidth || b.top < 0 || b.bottom > innerHeight || !top || !e.contains(top)) return []
  // Colours are painted on a canvas and read back, so any way of writing them is measured alike.
  const c = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
  const behind = []
  for (let n = e; n; n = n.parentElement) behind.unshift(getComputedStyle(n).backgroundColor)
  const lum = (colours) => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, 1, 1)
    for (const k of colours) { c.fillStyle = k; c.fillRect(0, 0, 1, 1) }
    const [r, g, bl] = [...c.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [hi, lo] = [lum(behind), lum([...behind, getComputedStyle(e).color])].sort((p, q) => q - p)
  return [{ text: e.innerText.replace(/\s+/g, ' ').trim(), contrast: (hi + 0.05) / (lo + 0.05), size: parseFloat(getComputedStyle(e).fontSize) }]
}))
const SENTENCE = /^Shop website could not be refreshed just now\. You are seeing it as it was at \d\d:\d\d:\d\d\. The page keeps trying\.$/
async function told(it, what) {
  const n = await seen(it.page)
  say(n.length === 1 && SENTENCE.test(n[0].text), `${what}: he can see one plain sentence that it could not refresh`, JSON.stringify(n))
  say(n.length === 1 && n[0].contrast >= 4.5 && n[0].size >= 14, `${what}: and it is readable`, n[0] ? `${n[0].contrast.toFixed(2)}:1, ${n[0].size}px` : '')
  // The time in it is when the project was last read. It stands still while nothing is read.
  await it.page.waitForTimeout(1200); await it.go(it.stage)
  const later = await seen(it.page)
  say(later[0]?.text === n[0]?.text, `${what}: some snapshots later it is still the same time`, `${n[0]?.text} | ${later[0]?.text}`)
  say(await it.page.getByRole('status').filter({ hasText: 'could not be refreshed' }).count() === 1, `${what}: a screen reader is told once`)
}
const quiet = async (it, what) => say(await it.page.getByTestId('not-refreshed').count() === 0, `${what}: no such sentence`)

const CASES = {
  async panel(w) {
    const it = await open('/board/engineering/run-a?agent=p1', w), what = `open panel, ${w}px`, { page } = it
    const at = page.getByTestId('agent-detail'), box = at.getByTestId('order-text')
    await box.waitFor({ timeout: 60000 }); await box.fill(WORDS)
    await box.evaluate((e) => { e.scrollIntoView({ block: 'center' }); e.dataset.same = 'yes'; e.setSelectionRange(4, 4) })
    await it.go('both')
    await quiet(it, `${what}, before`)
    const y = await box.evaluate((e) => e.getBoundingClientRect().top)
    await it.go('without it')
    const now = await box.evaluate((e) => ({ words: e.value, same: e.dataset.same, focus: document.activeElement === e, caret: e.selectionStart, y: e.getBoundingClientRect().top }), null, { timeout: 2000 }).catch(() => null)
    say(now?.words === WORDS && now.same === 'yes', `${what}, without it: the panel is still open with his words in it`, JSON.stringify(now))
    say(!!now && now.focus && now.caret === 4 && Math.abs(now.y - y) < 1, `${what}, without it: he can go on typing, and the box has not moved`, JSON.stringify(now && [now.focus, now.caret, now.y - y]))
    await told(it, `${what}, without it`)
    await shot(page, `panel-without-${w}`)
    say(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${what}: nothing scrolls sideways`)
    if (now) {
      await at.locator('.order-send').click()
      await wrote(it, `${what}, without it: the order goes to that project and that person`, 'p1')
      say(/^Sent to Builder/.test(flat(await at.locator('.order-state').innerText())), `${what}, without it: and the page says it was sent`)
      await at.getByTestId('ask-report').click()
      await wrote(it, `${what}, without it: so does a request for a report`, 'p1')
      await box.fill('And one more thing')
    }
    await it.go('back')
    await quiet(it, `${what}, back`)
    say(await box.inputValue({ timeout: 2000 }).catch(() => null) === 'And one more thing' && /A newer task/.test(await at.getByTestId('agent-plain-doing').innerText({ timeout: 2000 }).catch(() => '')), `${what}, back: the panel is still open, his words are there, and the news has arrived`)
    return it
  },
  async once(w) {
    const it = await open('/board/engineering/run-a?agent=p1', w), what = `exactly one snapshot without it, ${w}px`
    const box = it.page.getByTestId('agent-detail').getByTestId('order-text')
    await box.waitFor({ timeout: 60000 }); await box.fill(WORDS)
    it.skipOnce = true
    await it.go('both')
    say(!it.skipOnce && await box.inputValue({ timeout: 2000 }).catch(() => null) === WORDS, `${what}: his words are there`)
    await quiet(it, what)
    return it
  },
  async page(w) {
    const it = await open('/board/engineering/run-a', w), what = `the page with no panel, ${w}px`, { page } = it
    const view = page.getByTestId('drill-project-view')
    await view.waitFor({ timeout: 60000 })
    await it.go('both')
    const y = await view.evaluate((e) => e.getBoundingClientRect().top)
    await it.go('without it')
    const top = await view.evaluate((e) => e.getBoundingClientRect().top, null, { timeout: 2000 }).catch(() => null)
    say(top === y && flat(await page.locator('#drill-title').innerText({ timeout: 2000 }).catch(() => '')) === A, `${what}, without it: the project is still shown, and nothing moved`, `${y} ${top}`)
    await told(it, `${what}, at the top`)
    await shot(page, `page-without-${w}`)
    await page.evaluate(() => scrollTo(0, 700)); await page.waitForTimeout(200)
    say(await page.evaluate(() => scrollY) > 300, `${what}: the page is long enough to scroll`)
    await told(it, `${what}, half way down`)
    // His pick in the sidebar is for the other pages: this address names its project.
    if (w < 900) await page.getByTestId('menu').click()
    await page.getByTestId('run-picker').selectOption('run-b')
    if (w < 900) await page.getByTestId('menu').click()
    await it.go('without it')
    say(await view.getAttribute('data-run', { timeout: 2000 }).catch(() => null) === 'run-a', `${what}: another project picked in the sidebar does not change it`)
    const ask = view.getByTestId('card-ask-report').first()
    if (await ask.count()) { await ask.click(); await wrote(it, `${what}: a press on a card goes to that project`, 'p0') } else say(false, `${what}: a press on a card goes to that project`, 'no card')
    await it.go('back')
    await quiet(it, `${what}, back`)
    return it
  },
  // Five minutes without it: the sentence says how long, and that it may be gone for good.
  async long(w) {
    const LONG = /^Shop website has not been found for (\d+) minutes, so it may have been removed\. You are seeing it as it was at \d\d:\d\d:\d\d on \d{1,2} [A-Z][a-z]+\. The page keeps trying\.$/
    for (const [where, name] of [['/board/engineering/run-a?agent=p1', 'with a panel'], ['/board/engineering/run-a', 'with no panel']]) {
      for (const min of [4, 6]) {
        const it = await open(where, w), what = `not read for ${min} minutes, ${name}, ${w}px`, { page } = it
        it.old = min
        await page.getByTestId('drill-project-view').waitFor({ timeout: 60000 }); await it.go('both')
        await it.go('without it')
        const n = await seen(page), t = n[0]?.text ?? ''
        say(n.length === 1 && (min < 5 ? SENTENCE.test(t) : LONG.exec(t)?.[1] === String(min)), `${what}: ${min < 5 ? 'it reads as before' : 'it says how long, and that it may have been removed'}`, t)
        say(n.length === 1 && n[0].contrast >= 4.5 && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${what}: readable, and nothing scrolls sideways`)
        if (min > 5) await shot(page, `long-${name.replace(/ /g, '-')}-${w}`)
        it.old = 0; await it.go('back'); await quiet(it, `${what}, back`)
        say(!it.bad.length && !it.writes.length, `${what}: no page error, nothing written`, JSON.stringify(it.bad)); await it.ctx.close()
      }
    }
    return open('/board/engineering/run-a', w)
  },
  async never(w) {
    const it = await open('/board/engineering/run-a?agent=p1', w, 'without it'), what = `never seen since the page was opened, ${w}px`, { page } = it
    const gone = page.locator('.drill-missing')
    await gone.waitFor({ timeout: 60000 }); await it.go('without it')
    say(/^No run with this id is on this machine any more\./.test(flat(await gone.innerText())), `${what}: it says it is not there`, flat(await gone.innerText()))
    await quiet(it, what)
    say(await page.getByTestId('agent-detail').count() === 0, `${what}: and no panel is open`)
    await shot(page, `never-${w}`)
    await it.go('both')
    await page.getByTestId('agent-detail').getByTestId('order-text').fill(WORDS)
    await it.go('without it')
    say(await page.getByTestId('agent-detail').getByTestId('order-text').inputValue({ timeout: 2000 }).catch(() => null) === WORDS, `${what}: once it has been seen, it is kept`)
    return it
  },
}

for (const w of WIDTHS) {
  await Promise.all(Object.entries(CASES).filter(([name]) => ONLY.test(name)).map(async ([name, f]) => {
    try {
      const it = await f(w)
      say(!it.bad.length && !it.writes.length, `${name}, ${w}px: no page error, nothing else written`, JSON.stringify(it.bad).slice(0, 300)); await it.ctx.close()
    } catch (e) { say(false, `${name}, ${w}px: the check itself stopped`, String(e.message).slice(0, 300)) }
  }))
}
await browser.close()
console.log(failed ? `${failed} FAILED` : 'ALL PASS')
process.exit(failed ? 1 : 0)
