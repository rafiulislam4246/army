// What Rafiul typed to somebody and has not sent stays with that person on that project: after the
// office drawer is closed, a tab is changed, a save fails or a refresh finds nothing. It is never
// shown under anybody else, and it goes when it is sent. Headless. Not part of `node --test`: it
// needs a dashboard already running, and it starts none.
//
//   PLAYWRIGHT=<playwright-core folder> CHROME=<headless shell> node dashboard/test/words-kept-browser.mjs [baseUrl] [shotDir]
//   HARNESS=<dir>  serve a bundled copy of the pages instead   CASES=<regex>  only these   WIDTHS=1280
//
// The runs are stubbed inside the browser and every write is answered there. d-words-kept.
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
  nothing: () => [],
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
      if (it.hold) await it.hold
      return it.reply === 'lost' ? r.abort() : r.fulfill(it.reply ?? json({}))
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


const REFUSED = { status: 409, headers: { 'content-type': 'application/json', 'x-army-saved': 'no' }, body: '{"error":"stubbed"}' }
const HALF = { status: 500, contentType: 'application/json', body: '{"error":"stubbed"}' }

/** The order box, wherever it stands: what is in it, for whom, and as what. */
const reads = async (at) => ({ text: await at.getByTestId('order-text').inputValue(), to: await at.getByTestId('order-to').inputValue(), kind: await at.locator('.order-kind input:checked').inputValue() })
const same = (a, text, to, kind = 'order') => a.text === text && a.to === to && a.kind === kind
async function drawer(w, where = '/office?run=run-a') {
  const it = await open(where, w), { page } = it
  it.at = page.getByTestId('office-drawer')
  it.openIt = async () => { await page.getByTestId('drawer-open').click({ timeout: 60000 }); await it.at.getByTestId('drawer-tab-orders').click(); await it.at.getByTestId('order-text').waitFor() }
  it.closeIt = async () => { await page.getByTestId('drawer-close').click(); await it.at.waitFor({ state: 'detached' }) }
  it.send = () => it.at.locator('.order-send').click()
  it.type = async (to, text, kind = 'order') => { await it.at.getByTestId('order-to').selectOption(to); await it.at.locator('.order-kind-item', { hasText: kind === 'question' ? 'Question' : 'Order' }).click(); await it.at.getByTestId('order-text').fill(text) }
  await it.openIt()
  return it
}
const still = async (it, what, text = WORDS, to = 'p1', kind = 'question') => { const r = await reads(it.at); say(same(r, text, to, kind), `${what}: his words are there, for the same person`, JSON.stringify(r)) }

const WAITING = 'Still kept under their name: what you wrote to Builder.'
const LOOK = 'Look for it under Sent on the Orders page before you send it again. Open Orders in a new tab'
const MAYBE = `This may have been sent. ${LOOK}`, SILENT = `The dashboard did not answer, so this may not have been saved. ${LOOK}`

const CASES = {
  // A second order is not harmless, so words that may have gone never look like words that have not.
  async 'maybe sent'(w) {
    for (const [name, reply, warning] of [['an unclear answer', HALF, MAYBE], ['no answer', 'lost', SILENT]]) {
      const it = await drawer(w), what = `${name}, ${w}px`, { page } = it
      const state = async () => flat(await it.at.locator('.order-state').innerText())
      const waiting = async () => flat(await it.at.getByTestId('order-waiting').innerText({ timeout: 2000 }).catch(() => ''))
      const warned = async (when, want = warning) => { const s = await state(); say(s === want, `${what}, ${when}`, s) }
      const pick = (id) => it.at.getByTestId('order-to').selectOption(id)
      const click = async (answer) => { it.reply = answer; const n = it.writes.length; await it.send(); for (let i = 0; i < 60 && (it.writes.length === n || /Sending/.test(await it.at.locator('.order-send').innerText())); i++) await page.waitForTimeout(50) }

      await it.type('p1', WORDS, 'question')
      let go; it.hold = new Promise((r) => { go = r }); it.reply = reply
      await it.send(); await pick('p2')
      say(await waiting() === WAITING, `${what}, on its way: the line about another person does not say "not sent"`, await waiting())
      await pick('p1'); await warned('on its way: no warning yet', '')
      await it.closeIt(); go(); it.hold = null; await page.waitForTimeout(500); await it.openIt()
      await still(it, what); await warned('it came while the drawer was closed: the warning is there')
      say(await it.at.locator('.order-state a').getAttribute('href').catch(() => '') === '/orders?run=run-a', `${what}: with its link`)
      await pick('p2'); say(await waiting() === WAITING, `${what}: the line about another person stays neutral`, await waiting())
      await warned('nobody else gets the warning', '')
      await it.at.getByTestId('order-text').fill('For the helper'); await pick('p1'); await warned('back to the person')
      await shot(page, `maybe-${reply === HALF ? 'unclear' : 'silent'}-${w}`)
      await it.at.locator('.order-kind-item', { hasText: 'Order' }).click(); await warned('order instead of question: they are the same words'); await it.at.locator('.order-kind-item', { hasText: 'Question' }).click()
      for (const t of ['reports', 'approvals']) { await it.at.getByTestId(`drawer-tab-${t}`).click(); await it.at.getByTestId('drawer-tab-orders').click(); await warned(`after the ${t} tab`) }
      await it.at.getByTestId('drawer-filter').selectOption('run-b'); await pick('p1'); await warned('not on another project', '')
      await it.at.getByTestId('order-text').fill(WORDS); await warned('not for the same words there', ''); await it.at.getByTestId('order-text').fill('')
      await it.at.getByTestId('drawer-filter').selectOption('__picked'); await warned('back to the project')
      await page.reload({ waitUntil: 'domcontentloaded' }); await it.openIt(); await still(it, `${what}, the page loaded again`); await warned('the page loaded again')

      await click(REFUSED); await warned('a later refusal does not clear it', `The last try was not saved. The try before it had no clear answer. ${warning}`)
      await shot(page, `maybe-refused-${reply === HALF ? 'unclear' : 'silent'}-${w}`)
      await it.closeIt(); await it.openIt(); await warned('refused later, closed and opened again')
      await it.at.getByTestId('order-text').fill(`${WORDS} Now.`); await warned('other words: it goes', '')
      await it.closeIt(); await it.openIt(); await warned('other words, closed and opened again', '')
      await click(HALF); await warned('they may have gone too', MAYBE)
      await pick('p2'); await warned('at once, and nobody else gets the warning', ''); await pick('p1')
      await click(undefined); await warned('a later send is saved', 'Sent to Builder. They see it the next time they check their messages.')
      say((await reads(it.at)).text === '', `${what}: and the box is empty`)
      await it.closeIt(); await it.openIt(); await warned('saved, closed and opened again', '')
      if (reply === 'lost') return it
      say(!it.bad.length, `${what}: no page error`, it.bad.join()); await it.ctx.close()
    }
  },
  // The page goes away in the middle of a send: nobody will ever read that answer.
  async 'loaded again on its way'(w) {
    const it = await drawer(w), what = `the page is loaded again while a message is on its way, ${w}px`
    await it.type('p1', WORDS, 'question'); it.hold = new Promise(() => {}); await it.send(); await it.page.waitForTimeout(200)
    say(await it.page.evaluate(() => Object.values(sessionStorage).some((v) => v.includes('"unclear":"unknown"'))), `${what}: that it may have gone is kept before any answer`)
    await it.page.reload({ waitUntil: 'domcontentloaded' }); await it.openIt(); await still(it, what)
    const s = flat(await it.at.locator('.order-state').innerText()); say(s === SILENT, `${what}: he is told that it may have gone`, s)
    it.writes.length = 0
    return it
  },
  async 'refused only'(w) {
    const it = await drawer(w), what = `a plain refusal, ${w}px`
    await it.type('p1', WORDS, 'question'); it.reply = REFUSED; await it.send(); await it.page.waitForTimeout(400)
    let s = flat(await it.at.locator('.order-state').innerText()); say(s === 'Not sent. Nothing was saved. Try again in a moment.', `${what}: as before`, s)
    await it.closeIt(); await it.openIt(); await still(it, what)
    s = flat(await it.at.locator('.order-state').innerText()); say(s === '', `${what}: it never says that they may have been sent`, s)
    it.writes.length = 0
    return it
  },
  async closing(w) {
    const it = await drawer(w), what = `office drawer, ${w}px`
    await it.type('p1', WORDS, 'question')
    await it.closeIt(); await it.openIt()
    await still(it, `${what}, closed and opened again`)
    await shot(it.page, `drawer-again-${w}`)
    await it.page.keyboard.press('Escape'); await it.at.waitFor({ state: 'detached' }); await it.openIt()
    await still(it, `${what}, closed with Escape`)
    for (const t of ['reports', 'approvals']) { await it.at.getByTestId(`drawer-tab-${t}`).click(); await it.at.getByTestId('drawer-tab-orders').click(); await still(it, `${what}, after the ${t} tab`) }
    await it.go('nothing'); await still(it, `${what}, a refresh that finds nothing`)
    await it.closeIt(); await it.go('nothing'); await it.go('both'); await it.openIt()
    await still(it, `${what}, closed while a refresh found nothing`)
    await it.page.reload({ waitUntil: 'domcontentloaded' }); await it.openIt()
    await still(it, `${what}, the page loaded again`)
    return it
  },
  async failing(w) {
    const it = await drawer(w), what = `a save that fails in the drawer, ${w}px`
    await it.type('p1', WORDS, 'question')
    for (const [name, reply] of [['refused', REFUSED], ['may be saved', HALF]]) {
      it.reply = reply; await it.send(); await it.at.locator('.order-state a, .order-state :text("Nothing was saved")').first().waitFor().catch(() => {})
      await still(it, `${what}, ${name}`)
      await it.closeIt(); await it.openIt()
      await still(it, `${what}, ${name}, closed and opened again`)
    }
    it.writes.length = 0
    return it
  },
  async 'somebody else'(w) {
    const it = await drawer(w), what = `other people and projects, ${w}px`
    await it.type('p1', WORDS, 'question')
    await it.at.getByTestId('order-to').selectOption('p2')
    let r = await reads(it.at); say(r.text === '' && r.to === 'p2', `${what}: nothing of it stands under another person`, JSON.stringify(r))
    const note = flat(await it.at.getByTestId('order-waiting').innerText({ timeout: 2000 }).catch(() => ''))
    say(note === WAITING, `${what}: it says where his words are`, note)
    say(await it.page.evaluate(() => { const d = document.querySelector('[data-testid=office-drawer]'); return document.documentElement.scrollWidth <= innerWidth && [...d.querySelectorAll('.order *')].every((e) => e.getBoundingClientRect().right <= innerWidth + 0.5) }), `${what}: nothing is cut off or scrolls sideways`)
    await it.at.getByTestId('order-text').scrollIntoViewIfNeeded(); await shot(it.page, `drawer-other-${w}`)
    await it.at.getByTestId('order-text').fill('For the helper')
    await it.at.getByTestId('order-to').selectOption('p1'); await still(it, `${what}, back to the first person`)
    await it.at.getByTestId('drawer-filter').selectOption('run-b')
    r = await reads(it.at); say(r.text === '', `${what}: nothing of it stands on another project, which has a person with the same id`, JSON.stringify(r))
    await it.at.getByTestId('order-to').selectOption('p1')
    r = await reads(it.at); say(r.text === '' && r.to === 'p1', `${what}: also when that person is picked there`, JSON.stringify(r))
    await it.at.getByTestId('order-text').fill('For the clinic')
    await it.at.getByTestId('drawer-filter').selectOption('__picked'); await still(it, `${what}, back to the first project`)
    // Sent to one: the others keep theirs.
    await it.send(); await it.page.waitForTimeout(400)
    say(it.writes.length === 1 && it.writes[0][1].runId === 'run-a' && it.writes[0][1].to === 'p1' && it.writes[0][1].question === WORDS && it.writes[0][1].kind === 'question', `${what}: it is sent to the person it was written to`, JSON.stringify(it.writes))
    r = await reads(it.at); say(r.text === '', `${what}: sent, and the box is empty`, JSON.stringify(r))
    await it.closeIt(); await it.openIt()
    r = await reads(it.at); say(r.text === '', `${what}: sent, closed and opened again: it does not come back`, JSON.stringify(r))
    await it.at.getByTestId('order-to').selectOption('p2'); say((await reads(it.at)).text === 'For the helper', `${what}: the words for the other person are still there`)
    await it.at.getByTestId('drawer-filter').selectOption('run-b'); await it.at.getByTestId('order-to').selectOption('p1'); say((await reads(it.at)).text === 'For the clinic', `${what}: and those on the other project`)
    it.writes.length = 0
    return it
  },
  async 'sent while closed'(w) {
    const it = await drawer(w), what = `the answer comes after the drawer was closed, ${w}px`
    await it.type('p1', WORDS)
    let go; it.hold = new Promise((r) => { go = r })
    await it.send(); await it.closeIt(); await it.openIt()
    say(same(await reads(it.at), WORDS, 'p1') && await it.at.locator('.order-send').isDisabled(), `${what}: opened again before it, his words are there, and he cannot send them twice`, flat(await it.at.locator('.order-send').innerText()))
    await it.closeIt(); go(); await it.page.waitForTimeout(500); await it.openIt()
    say((await reads(it.at)).text === '' && it.writes.length === 1, `${what}: they were sent once, and are gone`, JSON.stringify(await reads(it.at)))
    it.writes.length = 0
    return it
  },
  async 'other boxes'(w) {
    const it = await open('/orders?run=run-a', w), what = `the Orders page and a person's panel, ${w}px`, { page } = it
    const form = page.locator('form.order')
    await form.waitFor({ timeout: 60000 })
    await form.getByTestId('order-to').selectOption('p1'); await form.getByTestId('order-text').fill(WORDS)
    const panel = async (who) => { await page.goto(`${BASE}/board/engineering/run-a?agent=${who}`, { waitUntil: 'domcontentloaded' }); const b = page.getByTestId('agent-detail').getByTestId('order-text'); await b.waitFor({ timeout: 60000 }); return b.inputValue() }
    const [mine, theirs] = [await panel('p1'), await panel('p2')]
    say(mine === WORDS && theirs === '', `${what}: the panel of the same person has them, and nobody else's`, JSON.stringify([mine, theirs]))
    await page.goto(`${BASE}/orders?run=run-a&to=p2&kind=question`, { waitUntil: 'domcontentloaded' }); await form.waitFor({ timeout: 60000 })
    const r = await reads(form); say(same(r, '', 'p2', 'question'), `${what}: a link that names a person opens on that person`, JSON.stringify(r))
    return it
  },
}

for (const w of WIDTHS) for (const [name, f] of Object.entries(CASES)) {
  if (!ONLY.test(name)) continue
  try {
    const it = await f(w)
    if (name === 'maybe sent') it.writes.length = 0
    say(!it.bad.length && !it.writes.length, `${name}, ${w}px: no page error, nothing else written`, JSON.stringify([it.bad, it.writes]).slice(0, 300)); await it.ctx.close()
  } catch (e) { say(false, `${name}, ${w}px: the check itself stopped`, String(e.message).slice(0, 300)) }
}
await browser.close()
console.log(failed ? `${failed} FAILED` : 'ALL PASS')
process.exit(failed ? 1 : 0)
