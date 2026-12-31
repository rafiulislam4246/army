// The Conversation tab of the office drawer (c-thread-tab, step S10 of docs/PLAN-CONVERSATION.md), tried
// by real clicks at 390 and 1280 px. Headless. Not part of `node --test`: it needs a dashboard already
// running, and it starts none.
//
//   PLAYWRIGHT=<playwright-core folder> CHROME=<headless shell> node dashboard/test/conversation-browser.mjs [baseUrl] [shotDir]
//   HARNESS=<dir>  serve a bundled copy of the pages instead   CASES=<regex>  only these   WIDTHS=1280
//
// The projects, the conversations and every write are answered inside the browser, by a small copy of
// /api/thread's rules (thread-route.test.ts holds the real ones). Nothing reaches the server.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core')
const HARNESS = process.env.HARNESS || null
const BASE = HARNESS ? 'http://harness.test' : process.argv[2] || 'http://127.0.0.1:7777'
const SHOTS = process.argv[3] || null
const ONLY = new RegExp(process.env.CASES || '.')
const WIDTHS = (process.env.WIDTHS || '390,1280').split(',').map(Number)
const WORDS = 'Is the clinic page ready?'
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString()
const agent = (id, name, role, employeeId) => ({
  id, name, role, employeeId, reportsTo: id === 'commander' ? null : 'commander', state: 'working', model: 'opus', title: name, department: 'engineering', designation: null, floor: 7,
  assignedBy: null, roleDocs: [], skills: [], tasks: [], reports: [], counts: {}, tools: [], task: 'A stubbed task', note: null, etaMinutes: null, etaAt: null, startedAt: ago(60), lastBeat: ago(1),
})
const project = (k, name, agents) => ({
  runId: `run-${k}`, project: name, projectRoot: '/tmp', mode: 'new', phase: 'running', objective: 'stub', createdAt: ago(90), updatedAt: ago(k === 'a' ? 1 : 2), estimate: {}, ceiling: null, agents,
  tasks: [], stats: {}, handoffs: [], control: { autopilot: false, paused: false, stopRequested: false }, approvalsError: null, approvalsOpenAtLeast: 0, messages: [], events: [], meetings: [], approvals: [],
})
const RUNS = () => [
  project('a', 'Shop website', [agent('commander', 'Commander', 'commander', 'emp-1'), agent('mgr', 'Manager', 'manager', 'emp-2'), agent('ana', 'Ana', 'staff', 'emp-3'), agent('old', 'Olga', 'staff', null), agent('supervisor', 'Supervisor', 'staff', null)]),
  project('b', 'Clinic phone line', [agent('commander', 'Commander', 'commander', 'emp-1'), agent('bo', 'Bo', 'staff', 'emp-4')]),
]
const COMPANY = { departments: [], employees: [['emp-1', 'Commander'], ['emp-2', 'Manager'], ['emp-3', 'Ana'], ['emp-4', 'Bo'], ['emp-5', 'Farid from an older project']].map(([id, name]) => ({ id, name, department: 'engineering', designation: null, floor: 7, createdAt: ago(999) })) }
const his = (text, more = {}) => ({ clientId: null, kind: 'say', by: { person: 'rafiul' }, text, ...more })
const theirs = (text, who = ['emp-3', 'ana'], more = {}) => ({ clientId: null, kind: 'say', by: { person: 'agent', employeeId: who[0], runId: 'run-a', agentId: who[1], ...more }, text })
const talk = (id, withWhom, turns = [], more = {}) => ({ id, with: withWhom, title: `Conversation with ${COMPANY.employees.find((e) => e.id === withWhom)?.name}`, state: 'open', torn: 0, turns: turns.map((t, i) => ({ seq: i + 1, at: ago(60 - i / 10), ...t })), ...more })

let failed = 0
const say = (ok, what, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}  ${ok ? '' : detail}`) }
const same = (got, want, what) => say(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, not ${JSON.stringify(want)}`)
const flat = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined })
const json = (body, status = 200, headers = {}) => ({ status, contentType: 'application/json', headers, body: JSON.stringify(body) })
const refusal = (error, status = 409) => json({ error }, status, { 'x-army-saved': 'no' })

async function open(width, talks = [], where = '/office?run=run-a', height = 900) {
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(8000)
  // answer: what the next writes get: null the real thing, 'half' kept nothing and unclear, 'kept' kept and the answer lost, or a reply.
  const it = { page, ctx, talks, desk: undefined, damaged: undefined, runs: RUNS(), writes: [], reads: [], bad: [], served: 0, answer: null, get: null, dead: false }
  page.on('pageerror', (e) => it.bad.push(e.message))
  const last = (t) => t.turns.reduce((top, x) => (x.seq > (top?.seq ?? 0) ? x : top), null)
  const snap = () => {
    it.served++
    return { runs: it.runs, at: ago(0), threads: it.talks.filter((t) => !t.hidden).map((t) => ({ id: t.id, with: t.with, title: t.title, state: t.state, lastSeq: last(t)?.seq ?? 0, lastAt: last(t)?.at ?? null })), ...(it.damaged ? { threadsDamaged: it.damaged } : {}), ...(it.desk ? { desk: it.desk } : {}) }
  }
  const record = (t) => ({ id: t.id, with: t.with, title: t.title, state: t.state, openedAt: ago(90), closedAt: null, runId: null, seen: {} })
  const write = (b) => {
    if (b.do === 'open') {
      const found = it.talks.find((t) => t.with === b.with && t.state === 'open')
      if (found) return json({ thread: record(found), created: false })
      const t = talk(`th-new-${it.talks.length}`, b.with); it.talks.push(t)
      return json({ thread: record(t), created: true })
    }
    const t = it.talks.find((x) => x.id === b.thread)
    if (b.do !== 'say') { t.state = b.do === 'close' ? 'closed' : 'open'; return json({ thread: record(t) }) }
    const first = t.turns.find((x) => x.clientId && x.clientId === b.clientId)
    if (first && first.text !== b.text) return refusal('This was not saved, because other words were already sent under the same clientId.')
    if (first) return json({ thread: record(t), turn: first })
    if (t.state !== 'open') return refusal('This conversation is closed, so nothing was saved. Open it again to go on.')
    const turn = { seq: (last(t)?.seq ?? 0) + 1, at: ago(0), ...his(b.text, { clientId: b.clientId }) }
    t.turns.push(turn)
    return json({ thread: record(t), turn })
  }
  await page.route('**/*', async (r) => {
    const q = r.request(), u = new URL(q.url()), p = u.pathname
    if (q.method() !== 'GET') {
      if (p.startsWith('/__nextjs_')) return r.abort()
      const b = q.postDataJSON()
      it.writes.push(p === '/api/thread' ? b : [p, b])
      if (it.hold) await it.hold
      if (it.answer === 'half') return r.fulfill(json({ error: 'stubbed' }, 500))
      if (it.answer === 'silent') return r.abort()
      if (it.answer === 'kept') { write(b); return r.abort() }
      return r.fulfill(it.answer ?? (p === '/api/thread' ? write(b) : json({})))
    }
    if (it.dead && p.startsWith('/api/')) return r.abort()
    if (p === '/api/thread') {
      const id = u.searchParams.get('thread'); it.reads.push([id, Date.now()])
      const t = it.talks.find((x) => x.id === id)
      const reply = it.get?.(id) ?? (t ? json({ thread: record(t), turns: t.turns, torn: t.torn }) : json({ error: `There is no conversation ${id}.` }, 404))
      if (it.slow?.[id]) await it.slow[id]
      return r.fulfill(reply).catch(() => {})
    }
    if (p === '/api/stream') return r.fulfill({ contentType: 'text/event-stream', body: `retry: 250\ndata: ${JSON.stringify(snap())}\n\n` })
    if (p === '/api/state') return r.fulfill(json(snap()))
    if (p === '/api/agent') return r.fulfill(json({ events: [], history: [] }))
    if (p === '/api/company') return r.fulfill(json({ present: true, company: COMPANY }))
    if (p === '/api/costs') return r.fulfill(json({ error: 'stubbed' }, 500))
    if (p.startsWith('/api/')) return r.fulfill(json({ present: false, company: null, record: null, matrix: null }))
    if (!HARNESS) return r.continue()
    const f = path.join(HARNESS, path.basename(p))
    return path.extname(p) ? (fs.existsSync(f) ? r.fulfill({ path: f }) : r.fulfill({ status: 404 })) : r.fulfill({ path: path.join(HARNESS, 'index.html') })
  })
  /** The page has drawn what the machine is now. */
  it.fresh = async (n = 3) => { const from = it.served; for (const end = Date.now() + 20000; it.served < from + n && Date.now() < end;) await page.waitForTimeout(40); await page.waitForTimeout(250) }
  it.at = page.getByTestId('office-drawer')
  it.has = (id) => it.at.getByTestId(id).count().then(Boolean)
  it.text = async (id) => ((await it.has(id)) ? flat(await it.at.getByTestId(id).innerText()) : null)
  it.openIt = async () => { await page.getByTestId('drawer-open').click({ timeout: 60000 }); await it.at.getByTestId('drawer-tab-conversation').click(); await it.at.getByTestId('conversation').waitFor() }
  it.closeIt = async () => { await page.getByTestId('drawer-close').click(); await it.at.waitFor({ state: 'detached' }) }
  it.row = async (id) => { await it.at.locator(`[data-thread="${id}"][data-testid=talk-row]`).click(); await it.at.getByTestId('talk-one').waitFor() }
  it.back = async () => { await it.at.getByTestId('talk-back').click(); await it.at.getByTestId('talk-to').waitFor() }
  it.go = async (id) => { if (await it.has('talk-back')) await it.back(); await it.row(id); await it.at.getByTestId('talk-turn').first().or(it.at.getByTestId('talk-empty')).waitFor() }
  it.said = () => it.at.getByTestId('talk-turn').locator('p').allInnerTexts()
  it.box = () => it.at.getByTestId('talk-text').inputValue()
  it.type = (t) => it.at.getByTestId('talk-text').fill(t)
  it.press = async () => { const n = it.writes.length; await it.at.getByTestId('talk-send').click(); for (let i = 0; i < 80 && (it.writes.length === n || /Sending/.test(await it.at.getByTestId('talk-send').innerText())); i++) await page.waitForTimeout(30); await page.waitForTimeout(60) }
  await page.goto(BASE + where, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await it.openIt()
  await it.fresh(2)
  return it
}
const shot = (it, name) => (SHOTS ? it.page.screenshot({ path: path.join(SHOTS, `${name}.png`) }) : null)

/** What a person sees at this width: nothing cut off, buttons a finger can hit, text that can be read. */
async function looks(it, what, w) {
  await it.page.mouse.move(2, 2); await it.page.waitForTimeout(250)   // a button under the mouse moves 3 px
  const r = await it.page.evaluate(() => {
    const d = document.querySelector('[data-testid=office-drawer]')
    const all = [...d.querySelectorAll('.drw-tabs, .drw-tab, .talk, .talk *')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden')
    const lum = ([r, g, b]) => { const f = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
    const rgba = (s) => { const m = s.match(/[\d.]+/g).map(Number); return m.length < 4 ? [...m, 1] : m }
    const ground = (e) => { for (let x = e; x; x = x.parentElement) { const c = rgba(getComputedStyle(x).backgroundColor); if (c[3] === 1) return c } return [255, 255, 255, 1] }
    const poor = []
    for (const e of all) {
      if (![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || e.closest(':disabled') || e.tagName === 'OPTION') continue
      const g = ground(e), c = rgba(getComputedStyle(e).color), mix = c.slice(0, 3).map((v, i) => v * c[3] + g[i] * (1 - c[3]))
      const [a, b] = [lum(mix), lum(g)].sort((x, y) => y - x), ratio = (a + 0.05) / (b + 0.05)
      if (ratio < 4.5) poor.push(`${e.className || e.tagName} ${ratio.toFixed(2)}`)
    }
    const name = (e) => `${e.dataset.testid || e.className || e.tagName}`
    return {
      sideways: [document.documentElement, d, ...d.querySelectorAll('*')].filter((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && !/^(SELECT|svg|TEXTAREA)$/i.test(e.tagName) && getComputedStyle(e).display !== 'inline' && !e.closest('.sr-only')).map(name),
      cut: all.filter((e) => { const b = e.getBoundingClientRect(); return b.right > innerWidth + 0.5 || b.left < -0.5 }).map(name),
      small: [...d.querySelectorAll('.drw-tab, .talk button, .talk select, .talk textarea')].filter((e) => { const b = e.getBoundingClientRect(); return b.height < 43.9 || b.width < 43.9 }).map((e) => `${name(e)} ${e.getBoundingClientRect().height}`),
      poor,
      tabLines: new Set([...d.querySelectorAll('.drw-tab')].map((e) => Math.round(e.getBoundingClientRect().top))).size,
    }
  })
  same(r, { sideways: [], cut: [], small: [], poor: [], tabLines: 1 }, `${what}, ${w}px: nothing cut off or sideways, buttons 44 px, text 4.5:1, tabs on one line`)
}

const MAYBE = 'This may have been sent. Look at the conversation above before you send it again. Sending the same words again adds no second turn.'
const SILENT = MAYBE.replace('This may have been sent.', 'The dashboard did not answer, so this may not have been saved.')
const LATE = 'This conversation could not be read again, so what you see may be old.'

const CASES = {
  async opening(w) {
    const it = await open(w, [talk('th-far', 'emp-5', [theirs('From before', ['emp-5', 'farid'])])]), what = `opening, ${w}px`
    const options = await it.at.getByTestId('talk-to').locator('option').evaluateAll((all) => all.map((o) => [o.textContent, o.disabled]))
    same(options, [['Pick a person', false], ['Commander', false], ['Manager', false], ['Ana', false], ['Farid from an older project', false], ['Olga (no employee id)', true]], `${what}: he can pick these people`)
    same(await it.text('talk-without'), 'Olga cannot be picked. A conversation is kept under a person’s employee id, and this person has none yet.', `${what}: and it says why not`)
    await it.at.getByTestId('drawer-filter').selectOption('__every')
    same((await it.at.getByTestId('talk-to').locator('option').allTextContents()).filter((t) => /Commander|Bo/.test(t)), ['Commander', 'Bo'], `${what}: every project in view, each person once`)
    await it.at.getByTestId('drawer-filter').selectOption('__picked')
    await looks(it, 'the list', w); await shot(it, `list-${w}`)
    say(await it.at.getByTestId('talk-open').isDisabled(), `${what}: nobody picked, nothing to open`)

    await it.at.getByTestId('talk-to').selectOption('emp-3')
    it.answer = refusal('The list of employees cannot be read, so no conversation was opened.', 500); await it.at.getByTestId('talk-open').click(); await it.at.getByTestId('talk-open-state').waitFor()
    same(await it.text('talk-open-state'), 'Nothing was saved. The list of employees cannot be read, so no conversation was opened.', `${what}: a refusal in the server's words`)
    it.answer = null; await it.at.getByTestId('talk-open').click(); await it.at.getByTestId('talk-text').waitFor()
    same(it.writes.at(-1), { do: 'open', with: 'emp-3', runId: 'run-a' }, `${what}: it asks for that person, on the project in view`)
    same([await it.text('talk-name'), await it.text('talk-empty'), await it.text('talk-there')], ['Ana', 'Nothing has been said here yet.', 'This page cannot show yet who is here.'], `${what}: an empty conversation, and who is there is not known`)
    say(!/coming|on (his|her|their) way|calling/i.test(await it.at.innerText()), `${what}: it does not say that somebody is coming`)
    same(await it.text('talk-approvals'), 'A yes written here approves nothing. Approvals are given in the Approvals tab.', `${what}: where approvals are given`)
    await looks(it, 'an empty conversation', w); await shot(it, `empty-${w}`)

    await it.type(`  ${WORDS} `); await it.press()
    const { clientId, ...body } = it.writes.at(-1)
    same(body, { do: 'say', thread: 'th-new-1', text: WORDS }, `${what}: his words are sent`); say(/^[0-9a-f]{32}$/.test(clientId), `${what}: with an id`, clientId)
    same([await it.said(), await it.box(), await it.text('talk-there')], [[WORDS], '', 'Saved. This page cannot show yet who is here.'], `${what}: the turn is there, the box is empty, and it says so`)
    await it.page.keyboard.type('And '); same(await it.box(), 'And ', `${what}: he can go on typing at once`); await it.type('')
    await it.fresh(); same(await it.said(), [WORDS], `${what}: once, also after it is read back`)
    await it.type(WORDS); await it.press(); await it.fresh()
    say(it.writes.at(-1).clientId !== clientId && (await it.said()).length === 2, `${what}: the same words after a clear yes are a new turn`)
    const inside = () => it.page.evaluate(() => !!document.activeElement?.closest('[data-testid=office-drawer]'))
    await it.back(); say(await inside(), `${what}: going back keeps the keyboard in the drawer`)
    await it.row('th-new-1'); say(await inside(), `${what}: and so does opening one`)
    await it.page.keyboard.press('Escape'); await it.at.waitFor({ state: 'detached', timeout: 3000 }).catch(() => {}); say(!(await it.at.count()), `${what}: Escape closes it`)
    return it
  },

  async unclear(w) {
    for (const [answer, warning] of [['half', MAYBE], ['silent', SILENT]]) {
      const it = await open(w, [talk('th-1', 'emp-3', [theirs('Hello')]), talk('th-2', 'emp-2')]), what = `an unclear answer (${answer}), ${w}px`
      await it.go('th-1'); await it.type(WORDS); it.answer = answer; await it.press()
      const id = it.writes.at(-1).clientId
      const stands = async (when) => same([await it.box(), await it.text('talk-state')], [WORDS, warning], `${what}, ${when}: his words and the warning are there`)
      await stands('at once'); await looks(it, what, w); await shot(it, `unclear-${answer}-${w}`)
      await it.press(); say(it.writes.at(-1).clientId === id, `${what}: the same words, the same id`)
      await it.closeIt(); await it.openIt(); await it.at.getByTestId('talk-text').waitFor(); await stands('the drawer closed and opened')
      await it.at.getByTestId('drawer-tab-orders').click()
      same(await it.at.getByTestId('order-text').inputValue(), '', `${what}: nothing of it in the order box`)
      await it.at.getByTestId('drawer-tab-conversation').click(); await stands('another tab and back')
      await it.back(); say(/What you typed here is still kept/.test(await it.at.locator('[data-thread=th-1]').innerText()), `${what}: the list says where his words are`)
      await it.go('th-2'); same([await it.box(), await it.text('talk-state')], ['', ''], `${what}: nothing of it with somebody else`)
      await it.type(WORDS); await it.press(); say(it.writes.at(-1).clientId !== id, `${what}: the same words to somebody else have their own id`); await it.type('')
      await it.go('th-1'); await stands('somebody else and back')
      await it.page.reload({ waitUntil: 'domcontentloaded' }); await it.openIt(); await it.at.getByTestId('talk-text').waitFor(); await stands('the page loaded again')
      await it.press(); say(it.writes.at(-1).clientId === id, `${what}: still the same id`)
      it.answer = refusal('Something else is saving.', 503); await it.press()
      same(await it.text('talk-state'), `The last try was not saved. Something else is saving. The try before it had no clear answer. ${warning}`, `${what}: a later refusal does not clear it`)
      it.answer = 'half'; await it.type(`${WORDS} Now.`); same(await it.text('talk-state'), '', `${what}: other words, no warning`)
      await it.press(); const other = it.writes.at(-1).clientId; say(other !== id, `${what}: other words, another id`)
      await it.type(WORDS); await stands('the first words again'); it.answer = null; await it.press()
      same([it.writes.at(-1).clientId, await it.box(), await it.said()], [id, '', ['Hello', WORDS]], `${what}: under the first id again, saved once, and the box is empty`)
      say(!it.bad.length, `${what}: no page error`, it.bad.join())
      if (answer === 'silent') return it
      await it.ctx.close()
    }
  },

  async 'turns up by itself'(w) {
    const it = await open(w, [talk('th-1', 'emp-3', [theirs('Hello')])]), what = `kept, but the answer was lost, ${w}px`
    await it.go('th-1'); await it.type(WORDS)
    it.get = () => json({ error: 'not yet' }, 500); it.answer = 'kept'; await it.press()
    same(await it.text('talk-state'), SILENT, `${what}: at first nobody knows`)
    const n = it.writes.length
    it.get = null; await it.at.getByTestId('talk-turn').nth(1).waitFor({ timeout: 12000 }); await it.page.waitForTimeout(100)
    same([await it.said(), await it.box(), await it.text('talk-state'), it.writes.length - n], [['Hello', WORDS], '', '', 0], `${what}: it is there, so the words and the warning go with no press`)
    // The same while he has typed something else, and while the drawer was closed.
    it.get = () => json({ error: 'not yet' }, 500); await it.type('Second'); await it.press(); await it.type('Something newer'); it.get = null
    await it.at.getByTestId('talk-turn').nth(2).waitFor({ timeout: 12000 }); same(await it.box(), 'Something newer', `${what}: what he typed since stays`)
    it.get = () => json({ error: 'not yet' }, 500); await it.type('Third'); await it.press(); await it.closeIt(); it.get = null; await it.openIt()
    await it.at.getByTestId('talk-turn').nth(3).waitFor({ timeout: 12000 }); await it.page.waitForTimeout(100); same([await it.box(), await it.text('talk-state')], ['', ''], `${what}: also when he comes back later`)
    // Somebody else's turn with the same id proves nothing.
    it.answer = 'half'; await it.type('Fourth'); await it.press()
    it.talks[0].turns.push({ seq: 9, at: ago(0), ...theirs('Mine', undefined), clientId: it.writes.at(-1).clientId }); await it.fresh(4)
    same([await it.box(), await it.text('talk-state')], ['Fourth', MAYBE], `${what}: an agent's turn under that id is not his`)
    return it
  },

  async refused(w) {
    const it = await open(w, [talk('th-1', 'emp-3')]), what = `a refusal, ${w}px`
    await it.go('th-1'); await it.type(WORDS)
    it.answer = refusal('This is too long to send: 20001 characters, and the most is 20000. Nothing was cut and nothing was saved. Send it in parts.', 400); await it.press()
    same([await it.box(), await it.text('talk-state')], [WORDS, 'Not sent. Nothing was saved. This is too long to send: 20001 characters, and the most is 20000. Nothing was cut and nothing was saved. Send it in parts.'], `${what}: the server's own sentence, and his words stay`)
    await looks(it, what, w); await shot(it, `refused-${w}`)
    await it.closeIt(); await it.openIt(); await it.at.getByTestId('talk-text').waitFor()
    same([await it.box(), await it.text('talk-state')], [WORDS, ''], `${what}: later it does not say that they may have gone`)
    let go; it.hold = new Promise((r) => { go = r }); it.answer = null; await it.at.getByTestId('talk-send').click(); await it.page.waitForTimeout(100)
    say(await it.at.getByTestId('talk-send').isDisabled() && await it.text('talk-state') === '', `${what}: on its way he cannot send it twice, and is not warned yet`)
    await it.closeIt(); await it.openIt(); say(await it.at.getByTestId('talk-send').isDisabled(), `${what}: nor after closing the drawer`)
    go(); await it.page.waitForTimeout(400); await it.fresh(); same([await it.box(), await it.said()], ['', [WORDS]], `${what}: sent once, and gone from the box`)
    return it
  },

  async 'closing and reopening'(w) {
    const it = await open(w, [talk('th-1', 'emp-3', [his('One'), theirs('Two')])]), what = `closing and opening again, ${w}px`
    await it.go('th-1'); await it.type(WORDS)
    it.answer = refusal('Something else is saving.', 503); await it.at.getByTestId('talk-move').click(); await it.at.getByTestId('talk-move-state').waitFor()
    same(await it.text('talk-move-state'), 'Nothing was saved. Something else is saving.', `${what}: a refusal is shown`)
    it.answer = null; await it.at.getByTestId('talk-move').click(); await it.at.getByTestId('talk-closed').waitFor()
    same(it.writes.at(-1), { do: 'close', thread: 'th-1' }, `${what}: closed`)
    same([await it.said(), await it.text('talk-closed'), await it.has('talk-text'), await it.has('talk-there')], [['One', 'Two'], 'This conversation is closed. Open it again to write. What you had typed is kept, and is there when you do.', false, false], `${what}: it can be read, says that it is closed, and takes no words`)
    await looks(it, 'a closed conversation', w); await shot(it, `closed-${w}`)
    await it.back(); await it.fresh(); say(/Closed/.test(await it.at.locator('[data-thread=th-1]').innerText()), `${what}: the list says closed`)
    await it.row('th-1'); await it.at.getByTestId('talk-move').click(); await it.at.getByTestId('talk-text').waitFor()
    same([it.writes.at(-1), await it.box()], [{ do: 'reopen', thread: 'th-1' }, WORDS], `${what}: open again, and his words are there`)
    // Closed from somewhere else while he types: the page follows the feed.
    it.talks[0].state = 'closed'; await it.at.getByTestId('talk-closed').waitFor(); it.talks[0].state = 'open'; await it.at.getByTestId('talk-text').waitFor()
    same(await it.box(), WORDS, `${what}: closed and opened from another window, his words are still there`)
    return it
  },

  async 'two with one person'(w) {
    const it = await open(w, [talk('th-old', 'emp-3', [{ ...his('In the old one'), at: ago(500) }], { title: 'The old building' }), talk('th-newer', 'emp-3', [{ ...his('In the newer one'), at: ago(20) }]), talk('th-mgr', 'emp-2', [{ ...his('To the manager'), at: ago(100) }])]), what = `two conversations with one person, ${w}px`
    const order = () => it.at.getByTestId('talk-row').evaluateAll((all) => all.map((e) => e.dataset.thread))
    same(await order(), ['th-newer', 'th-mgr', 'th-old'], `${what}: each is listed, the one last spoken in on top`)
    say(/The old building/.test(await it.at.locator('[data-thread=th-old]').innerText()), `${what}: with its own title`)
    await it.go('th-old'); same(await it.said(), ['In the old one'], `${what}: each has its own turns`); await it.type('Only here')
    await it.go('th-newer'); same([await it.said(), await it.box()], [['In the newer one'], ''], `${what}: and its own words`)
    await it.go('th-old'); await it.press(); await it.back(); await it.fresh(); same(await order(), ['th-old', 'th-newer', 'th-mgr'], `${what}: he writes in the old one, and it comes to the top`)
    // The page goes where the reply says, whichever that is.
    it.answer = json({ thread: { id: 'th-newer', with: 'emp-3', state: 'open' }, created: false }); await it.at.getByTestId('talk-to').selectOption('emp-3'); await it.at.getByTestId('talk-open').click(); await it.at.getByTestId('talk-turn').first().waitFor()
    same(await it.said(), ['In the newer one'], `${what}: opening again goes to the one in the reply`)
    return it
  },

  async 'who speaks'(w) {
    const it = await open(w, [talk('th-1', 'emp-2', [his('Who is late?'), theirs('Ana is.', ['emp-2', 'mgr'], { playedBy: 'commander' }), theirs('This is me.', ['emp-1', 'commander']), theirs('And me.', ['emp-2', 'mgr'])])]), what = `who said it, ${w}px`
    await it.go('th-1')
    const heads = (await it.at.getByTestId('talk-turn').locator('header').evaluateAll((all) => all.map((h) => [h.querySelector('strong').textContent, h.querySelector('span')?.textContent ?? '', !!h.querySelector('time')?.textContent])))
    same(heads, [['You', '', true], ['Manager', 'answered by the commander’s session, as manager', true], ['Commander', '', true], ['Manager', '', true]], `${what}: each speaker by name, with the time, and who played a part`)
    await looks(it, what, w); await shot(it, `speakers-${w}`)
    return it
  },

  async 'who is there'(w) {
    const it = await open(w, [talk('th-1', 'emp-3', [theirs('Hello')])]), what = `who is there, ${w}px`
    // The feed does not say it yet. Should it begin to, this page still claims nothing.
    it.desk = [{ employeeId: 'emp-3', runId: 'run-a', agentId: 'ana', state: 'here', commander: false }, { employeeId: 'emp-1', runId: 'run-a', agentId: 'commander', state: 'busy', commander: true }]
    await it.fresh(); await it.go('th-1')
    const claims = async (when) => { const t = await it.at.innerText(); say(!/(Ana|Commander|commander|Nobody) is (here|busy)/i.test(t), `${what}, ${when}: neither that somebody is here nor that nobody is`, t) }
    same(await it.text('talk-there'), 'This page cannot show yet who is here.', `${what}: before he writes`); await claims('before')
    await it.type(WORDS); await it.press(); same(await it.text('talk-there'), 'Saved. This page cannot show yet who is here.', `${what}: after`); await claims('after')
    return it
  },

  async damaged(w) {
    const it = await open(w, [talk('th-1', 'emp-3', [theirs('Still readable')], { torn: 1 })]), what = `a damaged one, ${w}px`
    it.damaged = [{ file: 'threads/th-broken', why: 'The record of this conversation is damaged: threads/th-broken/thread.json (Unexpected end of JSON input). Nothing was written over it. It has to be repaired by hand.' }]
    await it.fresh()
    const t = await it.text('talk-damaged'); say(/^One conversation cannot be read\. threads\/th-broken: .*repaired by hand\.$/.test(t), `${what}: named with its file and the reason`, t)
    await looks(it, what, w); await shot(it, `damaged-${w}`)
    await it.go('th-1'); same([await it.said(), await it.text('talk-torn'), await it.has('talk-text')], [['Still readable'], 'One turn was only half written and cannot be shown.', true], `${what}: the others are read as before, and a half written turn is told`)
    return it
  },

  async reading(w) {
    const it = await open(w, [talk('th-1', 'emp-3', [theirs('From Ana')]), talk('th-2', 'emp-2', [theirs('From the manager', ['emp-2', 'mgr'])])]), what = `reading, ${w}px`
    let go; it.slow = { 'th-1': new Promise((r) => { go = r }) }
    await it.row('th-1'); await it.page.waitForTimeout(150); await it.go('th-2'); go(); await it.page.waitForTimeout(500)
    same([await it.said(), await it.text('talk-name')], [['From the manager'], 'Manager'], `${what}: a late answer for the one he left is not shown`)
    it.slow = null
    const count = () => it.reads.filter(([id]) => id === 'th-2').length
    const n = count(); await it.fresh(8); same(count(), n, `${what}: nothing changed, so it is not asked for again`)
    it.desk = [{ employeeId: 'emp-2', runId: 'run-a', agentId: 'mgr', state: 'here', commander: false }]; await it.fresh(4); same(count(), n, `${what}: nor when somebody comes`)
    it.talks[1].turns.push({ seq: 2, at: ago(0), ...theirs('More', ['emp-2', 'mgr']) }); await it.fresh(4); same([count(), await it.said()], [n + 1, ['From the manager', 'More']], `${what}: a new turn is asked for once`)

    // It fails, while turns keep coming: what he reads stays, and it is not asked every second.
    it.get = () => json({ error: 'threads/th-2 cannot be read just now.' }, 500)
    const from = it.reads.length
    for (let i = 3; i < 12; i++) { it.talks[1].turns.push({ seq: i, at: ago(0), ...theirs(`Turn ${i}`, ['emp-2', 'mgr']) }); await it.page.waitForTimeout(900) }
    const gaps = it.reads.slice(from).map(([, t], i, all) => (i ? t - all[i - 1][1] : Infinity))
    say(gaps.length >= 2 && gaps.length <= 3 && gaps.every((g) => g >= 4000), `${what}: after a failure it asks again by itself, some seconds apart`, JSON.stringify(gaps))
    same([await it.said(), await it.text('talk-failed')], [['From the manager', 'More'], `${LATE} threads/th-2 cannot be read just now. This page tries again by itself.`], `${what}: what he was reading stays, and he is told`)
    await looks(it, 'a failed read', w); await shot(it, `failed-${w}`)
    it.get = null; await it.at.getByTestId('talk-failed').waitFor({ state: 'detached', timeout: 12000 }); same((await it.said()).length, 11, `${what}: and then it is all there`)
    return it
  },

  async 'a long one'(w) {
    const word = 'x'.repeat(300), bangla = 'ক্লিনিকের পেজটা কি রেডি? ফোনের লাইনটা কালকে থেকে কন্টিনিউ রান হচ্ছে, কিন্তু একটা সমস্যা আছে।'
    const many = Array.from({ length: 200 }, (_, i) => (i % 2 ? theirs(`Answer ${i + 1}`) : his(`Question ${i + 1}`)))
    many[195] = theirs(word); many[196] = his(bangla); many[197] = theirs(`https://example.com/${word}\n\n  two spaces, a new line`)
    const it = await open(w, [talk('th-1', 'emp-3', many, { title: `The ${word.slice(0, 110)}` })]), what = `200 turns, ${w}px`
    it.runs[0].approvals = Array.from({ length: 12 }, (_, i) => ({ id: `q${i}`, at: ago(5), agent: 'ana', question: 'Stubbed?', detail: '', options: ['No', 'Yes'], tags: '', risky: false, state: 'open', answer: null, answeredBy: null, answeredAt: null }))
    it.runs[0].agents[2].reports = Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, at: ago(5 + i), to: null, summary: 'Stubbed', evidence: '', verdict: 'submitted' }))
    await it.fresh(); await looks(it, `${what}, the list`, w)
    await it.go('th-1'); const turns = it.at.getByTestId('talk-turns')
    const place = () => turns.evaluate((e) => ({ top: Math.round(e.scrollTop), end: e.scrollHeight - e.scrollTop - e.clientHeight < 2 }))
    same([(await it.said()).length, (await place()).end], [200, true], `${what}: all there, and he is at the end`)
    same((await it.said())[196], bangla, `${what}: Bangla as he wrote it`)
    await looks(it, what, w); await shot(it, `long-${w}`)
    const add = async (seq) => { it.talks[0].turns.push({ seq, at: ago(0), ...theirs(`New ${seq}`) }); await it.at.getByTestId('talk-turn').nth(seq - 1).waitFor({ state: 'attached' }); await it.page.waitForTimeout(100) }
    await add(201); same((await place()).end, true, `${what}: a new turn keeps him at the end`)
    await turns.evaluate((e) => { e.scrollTop = 1500 }); await it.page.waitForTimeout(100); const was = await place()
    await add(202); same(await place(), was, `${what}: further up, nothing moves`)
    await shot(it, `long-up-${w}`); await looks(it, `${what}, further up`, w)
    await it.at.getByTestId('talk-newest').click(); await it.page.waitForTimeout(100); same([(await place()).end, await it.has('talk-newest')], [true, false], `${what}: one press takes him to the newest`)
    await add(203); same((await place()).end, true, `${what}: and he stays there`)
    return it
  },
}

for (const w of WIDTHS) for (const [name, f] of Object.entries(CASES)) {
  if (!ONLY.test(name)) continue
  try {
    const it = await f(w)
    say(!it.bad.length && it.writes.every((b) => !Array.isArray(b)), `${name}, ${w}px: no page error, nothing else written`, JSON.stringify([it.bad, it.writes]).slice(0, 300)); await it.ctx.close()
  } catch (e) { say(false, `${name}, ${w}px: the check itself stopped`, String(e.stack).slice(0, 700)) }
}
await browser.close()
console.log(failed ? `${failed} FAILED` : 'ALL PASS')
process.exit(failed ? 1 : 0)
