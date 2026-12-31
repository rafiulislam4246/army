// The office's "Show names for" control measured on the real page, headless. Not part of
// `node --test`: it needs a dashboard already running, and it starts none.
//
//   PLAYWRIGHT=<playwright-core folder> CHROME=<headless shell> node dashboard/test/office-bubbles-browser.mjs [baseUrl] [shotDir]
//
// The people are stubbed inside the browser (the event stream and every /api read), so no
// run is created. Any request that is not a GET, and any unstubbed /api path, is aborted
// and counted as a failure. The page's time is frozen, so the wall clock can be compared.
import { createRequire } from 'node:module'
import path from 'node:path'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core')
const BASE = process.argv[2] || 'http://127.0.0.1:7777'
const SHOTS = process.argv[3] || null
const NOW = new Date('2026-12-30T10:00:00Z')
const ago = (min) => new Date(NOW.getTime() - min * 60_000).toISOString()

const agent = (id, name, role, reportsTo, state, more = {}) => ({
  id, name, role, reportsTo, state, model: 'opus', title: name, department: 'engineering', designation: null, floor: 7,
  assignedBy: null, employeeId: null, roleDocs: [], skills: [], tasks: [], reports: [], counts: {}, tools: [],
  task: 'A stubbed task', note: null, etaMinutes: null, etaAt: null, startedAt: ago(60), lastBeat: ago(1), ...more,
})
const PEOPLE = [
  agent('p0', 'Commander', 'commander', null, 'working'),
  agent('p1', 'Manager', 'manager', 'p0', 'verifying'),
  agent('p2', 'Head', 'tech-head', 'p1', 'working'),
  agent('p3', 'Silent', 'staff', 'p2', 'working', { lastBeat: ago(45) }),
  agent('p4', 'Asker', 'staff', 'p2', 'waiting'),
  agent('p5', 'Visitor', 'staff', 'p2', 'working', { reports: [{ to: 'p2', at: ago(30), taskId: 't', summary: 'Stub', evidence: 'stub', verdict: 'submitted' }] }),
  agent('p6', 'Finished', 'staff', 'p2', 'done'),
  agent('p7', 'Blocked', 'staff', 'p2', 'blocked'),
  agent('p8', 'Caller', 'staff', 'p2', 'working'),
  // On another floor than the head the report is with: the department floor has no head's desk to stand at.
  agent('p9', 'Faraway', 'staff', 'p2', 'working', { department: 'marketing', floor: 9, reports: [{ to: 'p2', at: ago(25), taskId: 't', summary: 'Stub', evidence: 'stub', verdict: 'submitted' }] }),
]
// By hand: working or verifying, not silent, and not waiting on someone. Left out though their state is
// 'working': p5 and p9 have a report with the head, p8 is in the CEO room with an ask.
const WORKING = ['p0', 'p1', 'p2']
const ask = (id, agent, min) => ({ id, agent, kind: 'question', question: 'Stub question', detail: '', options: ['Yes', 'No'], tags: [], risk: 'low', risky: false, state: 'open', createdAt: ago(min), at: ago(min) })
const RUN = {
  runId: 'stub-office', project: 'Stub office', projectRoot: '/tmp', mode: 'new', phase: 'running', objective: 'stub',
  createdAt: ago(90), updatedAt: ago(1), estimate: {}, ceiling: null, agents: PEOPLE, tasks: [], stats: {}, handoffs: [],
  control: { autopilot: false }, approvalsError: null, approvalsOpenAtLeast: 2, messages: [], events: [], meetings: [],
  approvals: [ask('ask-1', 'p4', 20), ask('ask-2', 'p8', 15)],
}

let failed = 0
const say = (ok, what, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}  ${detail}`) }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined })

async function open(width, height, touch = false) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  const errors = [], banned = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.clock.setFixedTime(NOW)
  const snap = { runs: [RUN], at: NOW.toISOString() }
  await page.route('**/*', (r) => {
    const q = r.request(), p = new URL(q.url()).pathname
    if (q.method() !== 'GET') { banned.push(`${q.method()} ${p}`); return r.abort() }
    if (!p.startsWith('/api/')) return r.continue()
    const json = (body) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(body) })
    if (p === '/api/stream') return r.fulfill({ contentType: 'text/event-stream', body: `retry: 60000\ndata: ${JSON.stringify(snap)}\n\n` })
    if (p === '/api/state') return json(snap)
    if (p === '/api/company') return json({ present: false, company: null })
    if (p === '/api/flags') return json({ present: false, record: null })
    if (p === '/api/capabilities') return json({ present: false, matrix: null })
    if (p === '/api/agent') return json({ events: [], history: [] })
    banned.push(`unstubbed ${p}`)
    return r.abort()
  })
  await page.goto(`${BASE}/office`, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await ready(page)
  return { ctx, page, errors, banned }
}

/** The scene has drawn, and two looks 400 ms apart find every label in the same place. */
async function ready(page) {
  await page.waitForSelector('.ofc-stage canvas', { timeout: 90000 })
  await page.waitForFunction(() => window.__officeCamera?.frames > 0 && document.querySelector('.ofc-clock'), null, { timeout: 90000 })
  await page.evaluate(() => document.fonts.ready)
  let last = ''
  for (let i = 0; i < 40; i++) {
    const now = await page.evaluate(() => [...document.querySelectorAll('[data-lkey]')].map((e) => e.dataset.lkey + e.style.transform).join())
    if (now && now === last) return
    last = now
    await page.waitForTimeout(400)
  }
  throw new Error('the labels never settled')
}

const look = (page) => page.evaluate(() => {
  const vis = (e) => e.dataset.hidden !== 'true' && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 0
  const read = (sel) => [...document.querySelectorAll(sel)].map((e) => {
    const r = e.getBoundingClientRect()
    return { text: e.textContent.trim(), x: Math.round(r.x), y: Math.round(r.y), vis: vis(e) }
  })
  const b = [...document.querySelectorAll('.ofc-bubble')]
  const c = document.querySelector('.ofc-names').getBoundingClientRect()
  const under = [...document.querySelectorAll('[data-lkey]')].filter(vis).filter((e) => {
    const r = e.getBoundingClientRect()
    return Math.min(r.right, c.right) > Math.max(r.left, c.left) && Math.min(r.bottom, c.bottom) > Math.max(r.top, c.top)
  }).map((e) => e.dataset.lkey)
  const s = document.querySelector('.ofc-stage').getBoundingClientRect()
  const covered = (window.__officeCovered = [...document.querySelectorAll('.ofc-hit')].filter((e) => {
    const r = e.getBoundingClientRect()
    return Math.min(r.right, c.right) > Math.max(r.left, c.left) && Math.min(r.bottom, c.bottom) > Math.max(r.top, c.top)
  }).length)
  return {
    on: [...document.querySelectorAll('.ofc-names-btn')].filter((x) => x.getAttribute('aria-pressed') === 'true').map((x) => x.textContent.trim()),
    words: Object.fromEntries(b.map((e) => [e.dataset.agent, e.querySelector('.ofc-bubble-word')?.textContent])),
    ids: b.map((e) => e.dataset.agent).sort(), visible: b.filter(vis).length,
    fixed: { plates: read('.ofc-room'), clock: read('.ofc-clock'), lamp: read('.ofc-lamp') },
    under, covered, right: Math.round(s.right - c.right), box: [c.x, c.y, c.width, c.height].map(Math.round), fs: !!document.fullscreenElement,
  }
})
const press = async (page, id) => { await page.click(`[data-bubbles-choice=${id}]`); await ready(page); return look(page) }
const shot = (page, name) => (SHOTS ? page.screenshot({ path: path.join(SHOTS, `${name}.png`) }) : null)
const quiet = (what, errors, banned) => say(!errors.length && !banned.length, `${what}: no page error, no write`, JSON.stringify([...errors, ...banned]).slice(0, 300))
const ALL = PEOPLE.map((p) => p.id)
const EXPECT = { everyone: ['Everyone', ALL], working: ['Working only', WORKING], nobody: ['Nobody', []] }
const shows = (m, id) => same(m.on, [EXPECT[id][0]]) && same(m.ids, EXPECT[id][1]) && m.visible === EXPECT[id][1].length
const tell = (m) => `on "${m.on}"  bubbles ${m.ids.length} [${m.ids}]  visible ${m.visible}`

async function desktop() {
  const { ctx, page, errors, banned } = await open(1920, 1080)
  const first = await look(page)
  say(shows(first, 'everyone'), '1920 first visit is Everyone', tell(first))
  say(first.right >= 0 && first.right <= 24 && !first.under.length && !first.covered, '1920 the control is at the right of the 3D view and covers no label or button', `${first.right}px from the right edge  box ${first.box}  under it ${first.under.length} labels, ${first.covered} buttons`)
  say(first.words.p5 === 'report with Head, waiting for a ruling' && first.words.p8 === 'waiting for you', '1920 Everyone still shows both people whose state is working but who wait on someone', `p5 "${first.words.p5}"  p8 "${first.words.p8}"`)
  const seen = {}
  for (const id of ['everyone', 'working', 'nobody']) {
    seen[id] = await press(page, id)
    say(shows(seen[id], id), `1920 ${id}`, tell(seen[id]))
    await page.mouse.move(5, 5)
    await shot(page, `1920-${id}`)
  }
  const boxes = ['everyone', 'working', 'nobody'].map((id) => seen[id].box.join())
  say(new Set(boxes).size === 1, '1920 the control keeps its place and size in all three', boxes.join('  '))
  const f = seen.everyone.fixed
  for (const id of ['everyone', 'working', 'nobody']) {
    const g = seen[id].fixed
    say(f.plates.length > 0 && f.clock.length === 1 && f.lamp.length === 1 && same(f, g), `1920 ${id}: plates, clock and lamp unchanged in number, text, place`, `plates ${g.plates.length}  clock "${g.clock[0]?.text}"  lamp "${g.lamp[0]?.text}"`)
  }

  // Against the page without the control at all: it pushed nothing out of its place.
  await press(page, 'everyone')
  const hide = await page.addStyleTag({ content: '.ofc-names{display:none!important}' })
  await page.evaluate(() => window.dispatchEvent(new Event('resize')))
  await page.waitForTimeout(1500); await ready(page)
  const without = await look(page)
  await hide.evaluate((e) => e.remove())
  say(same(without.fixed, f) && without.visible === ALL.length, '1920 plates, clock and lamp sit where they do without the control', `plates ${without.fixed.plates.length}`)

  for (const id of ['nobody', 'working']) {
    await press(page, id)
    await page.reload({ waitUntil: 'domcontentloaded' }); await ready(page)
    const m = await look(page)
    say(shows(m, id), `1920 ${id} survives a reload`, tell(m))
  }

  // Keyboard: Tab from the button before it, a visible ring on each, Enter and Space choose.
  await page.focus('[data-bubbles-choice=everyone]')
  await page.keyboard.press('Shift+Tab')
  for (const [id, key] of [['everyone', 'Enter'], ['working', 'Space'], ['nobody', 'Enter']]) {
    await page.keyboard.press('Tab')
    const at = await page.evaluate(() => { const e = document.activeElement, s = getComputedStyle(e); return { id: e.dataset.bubblesChoice, ring: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}` } })
    if (id === 'working') await shot(page, '1920-focus')
    await page.keyboard.press(key); await ready(page)
    const m = await look(page)
    say(at.id === id && /^solid 2px/.test(at.ring) && shows(m, id), `1920 keyboard: Tab then ${key} chooses ${id}`, `ring ${at.ring}  ${tell(m)}`)
  }

  // Greyscale and a screen reader: the setting that is on is told by a tick, weight and fill, and by "pressed".
  await press(page, 'working')
  const marks = await page.evaluate(() => [...document.querySelectorAll('.ofc-names-btn')].map((b) => {
    const s = getComputedStyle(b)
    return { word: b.textContent.trim(), tick: !!b.querySelector('svg'), weight: s.fontWeight, bg: s.backgroundColor }
  }))
  say(marks.every((m) => m.tick === (m.word === 'Working only') && (m.weight === '600') === m.tick), '1920 greyscale: only the setting that is on has a tick and bold text', JSON.stringify(marks))
  const aria = await page.locator('.ofc-names').ariaSnapshot()
  say(/group "Show names for"/.test(aria) && /button "Working only" \[pressed\]/.test(aria) && (aria.match(/\[pressed\]/g) || []).length === 1, '1920 screen reader', aria.replace(/\n\s*/g, ' | '))
  const cdp = await ctx.newCDPSession(page)
  const tree = (await cdp.send('Accessibility.getFullAXTree')).nodes.filter((n) => !n.ignored && n.role?.value === 'button' && ['Everyone', 'Working only', 'Nobody'].includes(n.name?.value))
    .map((n) => `${n.name.value}=${n.properties.find((p) => p.name === 'pressed')?.value.value}`)
  say(same(tree, ['Everyone=false', 'Working only=true', 'Nobody=false']), "1920 the browser's own accessibility tree", tree.join(' '))
  await page.addStyleTag({ content: 'html{filter:grayscale(1)!important}' })
  await shot(page, '1920-grey')
  quiet('1920', errors, banned)
  await ctx.close()
}

// Each person reads the same on every floor they are drawn on, and the three settings hold there too.
async function floors() {
  const { ctx, page, errors, banned } = await open(1920, 1080)
  const run = await look(page)
  say(run.words.p9 === 'report with Head, waiting for a ruling', 'whole run: the person whose head is on another floor', `p9 "${run.words.p9}"`)
  const n = await page.locator('.ofc-floor').count()
  const met = []
  for (let i = 1; i < n; i++) {
    await page.locator('.ofc-floor').nth(i).click(); await ready(page)
    const m = await press(page, 'everyone')
    const label = (await page.locator('.ofc-floor').nth(i).textContent()).trim()
    met.push(...m.ids)
    const differ = m.ids.filter((id) => m.words[id] !== run.words[id]).map((id) => `${id}: "${m.words[id]}" here, "${run.words[id]}" on the run floor`)
    say(m.ids.length > 0 && m.visible === m.ids.length && !differ.length, `${label}: same words as the run floor`, differ.join('; ') || m.ids.map((id) => `${id} "${m.words[id]}"`).join('  '))
    const w = await press(page, 'working'), none = await press(page, 'nobody')
    say(same(w.ids, WORKING.filter((id) => m.ids.includes(id))) && none.ids.length === 0, `${label}: Working only and Nobody`, `${tell(w)}  then ${tell(none)}`)
    await press(page, 'everyone')
    await shot(page, `floor-${i}-everyone`)
  }
  say(same([...met].sort(), ALL), 'the department floors together hold everyone once', met.join())
  quiet('floors', errors, banned)
  await ctx.close()
}

async function fullscreen() {
  const { ctx, page, errors, banned } = await open(1920, 1080)
  await page.click('[data-office-fs]')
  await page.waitForFunction(() => document.fullscreenElement, null, { timeout: 15000 })
  await ready(page)
  for (const id of ['nobody', 'working', 'everyone']) {
    // a real mouse click at the button's centre, and the browser must agree that is what is there
    const b = await page.locator(`[data-bubbles-choice=${id}]`).boundingBox()
    const x = b.x + b.width / 2, y = b.y + b.height / 2
    const hit = await page.evaluate(([x, y]) => ({
      top: document.elementFromPoint(x, y)?.closest('[data-bubbles-choice]')?.dataset.bubblesChoice ?? null,
      inside: !!document.fullscreenElement?.contains(document.querySelector('.ofc-names')),
    }), [x, y])
    await page.mouse.click(x, y); await ready(page)
    const m = await look(page)
    say(m.fs && hit.inside && hit.top === id && shows(m, id) && !m.under.length, `full screen: a click on ${id}`, `fullscreenElement ${m.fs}  inside it ${hit.inside}  on top "${hit.top}"  ${tell(m)}  under it ${m.under.length} labels, ${m.covered} buttons`)
    await shot(page, `fullscreen-${id}`)
  }
  const hits = await clash(page)
  say(!hits.length, 'full screen: clear of the pause, leave and drawer buttons', JSON.stringify(hits))
  await page.keyboard.press('f')
  await page.waitForFunction(() => !document.fullscreenElement, null, { timeout: 15000 })
  say(true, 'full screen: the f key still leaves it right after a click on the control')
  quiet('full screen', errors, banned)
  await ctx.close()
}

/** Which of the other controls over the 3D view the names control touches, and whether it is cut off. */
const clash = (page) => page.evaluate(() => {
  const c = document.querySelector('.ofc-names').getBoundingClientRect()
  const out = ['.ofc-fsbar', '.drw-open', '.ofc-camback'].filter((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && Math.min(r.right, c.right) > Math.max(r.left, c.left) && Math.min(r.bottom, c.bottom) > Math.max(r.top, c.top) })
  if (c.left < 0 || c.top < 0 || c.right > innerWidth || c.bottom > innerHeight) out.push('cut off')
  return out
})

async function sizes() {
  for (const [w, h] of [[320, 640], [390, 844], [844, 390], [768, 1024], [1280, 800]]) {
    const { ctx, page, errors, banned } = await open(w, h, Math.min(w, h) < 700)
    const m = await press(page, 'nobody')
    const p = await page.evaluate(() => ({ rows: new Set([...document.querySelectorAll('.ofc-names-btn')].map((b) => Math.round(b.getBoundingClientRect().y))).size, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, least: Math.min(...[...document.querySelectorAll('.ofc-names-btn')].map((b) => b.getBoundingClientRect().height)) }))
    say(m.ids.length === 0 && same(m.on, ['Nobody']) && p.sw === p.cw && p.least >= (w < 700 ? 44 : 36) && p.rows === (w < 700 ? 1 : 3) && !m.under.length, `${w}x${h}`, `rows ${p.rows}  page ${p.sw}/${p.cw}  smallest button ${p.least}px  ${tell(m)}  under it ${m.under.length} labels`)
    await page.locator('.ofc-names').scrollIntoViewIfNeeded()
    await shot(page, `size-${w}`)
    if (Math.min(w, h) < 700) {
      await page.click('[data-office-fs]')
      await page.waitForFunction(() => document.fullscreenElement, null, { timeout: 15000 }); await ready(page)
      const n = await press(page, 'working'), hits = await clash(page)
      say(n.fs && same(n.on, ['Working only']) && !hits.length, `${w}x${h} full screen: a click changes it, clear of the other buttons`, `${tell(n)}  touching ${JSON.stringify(hits)}`)
      await shot(page, `size-${w}-fullscreen`)
    }
    quiet(`${w}x${h}`, errors, banned)
    await ctx.close()
  }
}

const parts = { desktop, floors, fullscreen, sizes }
for (const name of (process.env.ONLY || 'desktop,floors,fullscreen,sizes').split(',')) {
  try { await parts[name]() } catch (e) { say(false, `${name} crashed`, String(e).slice(0, 500)) }
}
await browser.close()
console.log(failed ? `${failed} FAILED` : 'ALL PASS')
process.exit(failed ? 1 : 0)
