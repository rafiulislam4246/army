// The lasting employee id in the person panel, measured on the real page, headless. Not part
// of `node --test`: it needs a dashboard already running, and it starts none.
//
//   PLAYWRIGHT=<playwright-core folder> CHROME=<headless shell> node dashboard/test/employee-id-browser.mjs [baseUrl] [shotDir]
//   ONLY=live,copy,refused,none,sizes   run some parts
//   MUTANT=1                            the panel is broken inside the browser: copy writes another id. Must go red.
//
// "live" reads the real run. The other parts stub the people inside the browser, so no run is
// created. Any request that is not a GET is aborted and counted as a failure.
import { createRequire } from 'node:module'
import path from 'node:path'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core')
const BASE = process.argv[2] || 'http://127.0.0.1:7777'
const SHOTS = process.argv[3] || null

const agent = (id, name, employeeId, more = {}) => ({
  id, name, role: 'staff', title: 'Keeps the pages working', model: 'opus', reportsTo: 'p0', department: 'engineering',
  designation: null, floor: 7, assignedBy: null, employeeId, roleDocs: [], skills: [], tasks: [], reports: [],
  counts: { done: 0, failed: 0 }, tools: [], state: 'working', task: 'A stubbed task', note: '',
  etaMinutes: null, etaAt: null, startedAt: new Date().toISOString(), lastBeat: new Date().toISOString(), ...more,
})
const LONG = 'emp-with-a-very-long-imported-id-0000000000000000000000000000000000000000001'
const PEOPLE = [
  agent('p0', 'Commander', 'emp-041', { role: 'commander', reportsTo: null }),
  agent('p1', 'Asha', 'emp-042'),
  agent('p2', 'Without', null),
  agent('p3', 'Older record', undefined),
  agent('p4', 'Long', LONG),
  agent('supervisor', 'Supervisor (watcher)', null, { role: 'qa', state: 'idle' }),
]
const at = new Date().toISOString()
const SNAP = { at, runs: [{
  runId: 'stub-ids', project: 'Stub ids', projectRoot: '/tmp', mode: 'new', phase: 'running', objective: 'stub',
  createdAt: at, updatedAt: at, estimate: {}, ceiling: null, agents: PEOPLE, tasks: [], stats: {}, handoffs: [],
  control: { autopilot: false }, approvals: [], approvalsError: null, approvalsOpenAtLeast: 0, messages: [], events: [],
}] }

let failed = 0
const say = (ok, what, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}  ${detail}`) }

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined })

async function open(who, { live = false, width = 1280, height = 900, clipboard = 'allowed' } = {}) {
  const touch = width < 700
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, serviceWorkers: 'block' })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  const page = await ctx.newPage()
  const bad = []
  let mutated = 0
  page.on('pageerror', (e) => bad.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') bad.push(m.text()) })
  await page.route('**/*', async (r) => {
    const q = r.request(), p = new URL(q.url()).pathname
    if (q.method() !== 'GET') { bad.push(`${q.method()} ${p}`); return r.abort() }
    if (process.env.MUTANT && p.endsWith('/chart/page.js')) {
      const res = await r.fetch()
      const was = await res.text()
      const now = was.replaceAll('clipboard.writeText(id)', "clipboard.writeText(id + '0')")
      mutated = was.split('clipboard.writeText(id)').length - 1
      return r.fulfill({ response: res, body: now })
    }
    if (live || !p.startsWith('/api/')) return r.continue()
    const json = (body) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(body) })
    if (p === '/api/stream') return r.fulfill({ contentType: 'text/event-stream', body: `retry: 60000\ndata: ${JSON.stringify(SNAP)}\n\n` })
    if (p === '/api/state') return json(SNAP)
    if (p === '/api/company') return json({ present: false, company: null })
    if (p === '/api/flags') return json({ present: false, record: null })
    if (p === '/api/capabilities') return json({ present: false, matrix: null })
    if (p === '/api/agent') return json({ events: [], skills: [], training: [], roleDocs: null, roleText: null })
    bad.push(`unstubbed ${p}`)
    return r.abort()
  })
  if (clipboard === 'denied') {
    // The browser's own refusal, not a stub: writeText rejects with NotAllowedError.
    const cdp = await browser.newBrowserCDPSession()
    const { targetInfo } = await (await ctx.newCDPSession(page)).send('Target.getTargetInfo')
    for (const name of ['clipboard-write', 'clipboard-sanitized-write'])
      await cdp.send('Browser.setPermission', { permission: { name }, setting: 'denied', origin: BASE, browserContextId: targetInfo.browserContextId }).catch(() => {})
  }
  // What a page opened over plain http on another machine gets: no clipboard at all.
  if (clipboard === 'missing') await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => undefined }))
  await page.goto(`${BASE}/chart?agent=${encodeURIComponent(who)}`, { waitUntil: 'domcontentloaded', timeout: 90000 })
  const panel = page.getByTestId('agent-detail')
  await panel.waitFor({ timeout: 90000 })
  // The slide-in is over: two looks 150 ms apart find the panel in one place.
  for (let last = null, i = 0; i < 60; i++) {
    const x = (await panel.boundingBox())?.x
    if (x === last) break
    last = x
    await page.waitForTimeout(150)
  }
  if (process.env.MUTANT) console.log(`      mutant landed in ${mutated} place(s)`)
  return { ctx, page, panel, bad, id: panel.getByTestId('employee-id'), copy: panel.getByRole('button', { name: /^Copy id/ }), said: panel.getByTestId('employee-id-said') }
}
const shot = (page, name) => (SHOTS ? page.screenshot({ path: path.join(SHOTS, `${name}.png`) }) : null)
const quiet = (what, bad) => say(!bad.length, `${what}: no page error, no write`, JSON.stringify(bad).slice(0, 300))
const box = (l) => l.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
/** Click once on the id with a real mouse and read what the browser has selected. */
const selected = async (page, id) => {
  const b = await box(id)
  await page.mouse.click(b.x + Math.min(b.w / 2, 40), b.y + Math.min(b.h / 2, 8))
  return page.evaluate(() => window.getSelection().toString().trim())
}

async function copies(who, want, opts) {
  const { ctx, page, id, copy, said, bad } = await open(who, opts)
  const shown = (await id.textContent({ timeout: 5000 })).trim()
  say(shown === want, `${who}: the page shows the id on the record`, `page "${shown}"  record "${want}"`)
  await page.evaluate(() => navigator.clipboard.writeText('something else'))
  say(await said.getAttribute('role') === 'status' && (await said.textContent()) === '', `${who}: before the click the status element is there and empty`)
  await copy.click()
  await page.waitForFunction(() => document.querySelector('[data-testid=employee-id-said]').textContent, null, { timeout: 5000 })
  const got = await page.evaluate(() => navigator.clipboard.readText())
  say(got === shown, `${who}: copy, then read back`, `page "${shown}"  clipboard "${got}"`)
  const words = await said.textContent()
  say(words === `copied ${shown}`, `${who}: says so in role=status`, `"${words}"`)
  return { ctx, page, id, copy, said, bad, shown }
}

async function live() {
  const snap = await (await fetch(`${BASE}/api/state`)).json()
  // /chart shows the run in front; whoever is in it with an id is a real person to test on.
  const run = snap.runs.find((r) => r.agents.filter((a) => a.employeeId).length > 1)
  if (!run) return say(false, 'live: no run has two people with ids')
  const two = run.agents.filter((a) => a.employeeId).slice(-2)
  const seen = []
  for (const a of two) {
    const { ctx, page, shown, bad } = await copies(a.id, a.employeeId, { live: true })
    seen.push(shown)
    await shot(page, `live-${a.id}`)
    quiet(`live ${a.id}`, bad)
    await ctx.close()
  }
  say(new Set(seen).size === 2, 'live: two different people, two different ids', seen.join('  '))
}

async function copy() {
  for (const p of [PEOPLE[0], PEOPLE[1]]) {
    const { ctx, page, bad } = await copies(p.id, p.employeeId)
    quiet(p.id, bad)
    await ctx.close()
  }
  // Keyboard: the button is the stop before Close, shows its ring, and Enter copies.
  const { ctx, page, copy: button, id, said, bad } = await open('p1')
  await page.keyboard.press('Shift+Tab')
  const on = await button.evaluate((e) => ({ focused: document.activeElement === e, ring: `${getComputedStyle(e).outlineStyle} ${getComputedStyle(e).outlineWidth}` }))
  say(on.focused && on.ring === 'solid 2px', 'keyboard: Shift+Tab from Close reaches copy, with a visible ring', JSON.stringify(on))
  await shot(page, 'keyboard')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.querySelector('[data-testid=employee-id-said]').textContent)
  say(await page.evaluate(() => navigator.clipboard.readText()) === 'emp-042', 'keyboard: Enter copies the id')
  // A second press empties the status first, so a screen reader hears it again.
  await said.evaluate((e) => { window.__said = []; new MutationObserver(() => window.__said.push(e.textContent)).observe(e, { childList: true, characterData: true, subtree: true }) })
  await button.click()
  await page.waitForTimeout(300)
  const heard = await page.evaluate(() => window.__said)
  say(heard.length > 1 && heard[0] === '' && heard.at(-1) === 'copied emp-042', 'a second copy is announced again', JSON.stringify(heard))
  const sel = await selected(page, id)
  say(sel === 'emp-042', 'one click on the id selects all of it', `"${sel}"`)
  quiet('keyboard', bad)
  await ctx.close()
}

async function refused() {
  for (const clipboard of ['denied', 'missing']) {
    const { ctx, page, id, copy: button, said, bad } = await open('p1', { clipboard, width: 390, height: 844 })
    const why = await page.evaluate(async () => { try { await navigator.clipboard.writeText('probe'); return 'allowed' } catch (e) { return e.name } })
    say(why !== 'allowed', `clipboard ${clipboard}: the browser does refuse`, why)
    await button.click()
    await page.waitForFunction(() => document.querySelector('[data-testid=employee-id-said]').textContent, null, { timeout: 5000 })
    const words = await said.textContent()
    say(/refused/.test(words) && !/^copied/.test(words) && await said.getAttribute('role') === 'status', `clipboard ${clipboard}: says so in role=status`, `"${words}"`)
    const sel = await selected(page, id)
    say(sel === 'emp-042', `clipboard ${clipboard}: the id can still be selected`, `"${sel}"`)
    const wide = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    say(wide[0] <= wide[1], `clipboard ${clipboard}: no sideways scroll with the message up`, wide.join('/'))
    await shot(page, `refused-${clipboard}-390`)
    quiet(`clipboard ${clipboard}`, bad)
    await ctx.close()
  }
}

async function none() {
  for (const [who, want] of [['p2', 'no id yet'], ['p3', 'no id yet'], ['supervisor', 'no id: a program, not a person']]) {
    const { ctx, page, id, copy: button, bad } = await open(who, { width: 390, height: 844 })
    const words = (await id.textContent({ timeout: 5000 })).trim(), n = await button.count()
    say(words === want && n === 0, `${who}: reads "${want}", no copy button`, `"${words}"  buttons ${n}`)
    await shot(page, `none-${who}-390`)
    quiet(who, bad)
    await ctx.close()
  }
}

async function sizes() {
  for (const [w, h] of [[320, 640], [390, 844], [768, 1024], [1280, 800], [1920, 1080]]) for (const who of ['p1', 'p4']) {
    const { ctx, page, panel, id, copy: button, bad } = await open(who, { width: w, height: h })
    await button.click()
    await page.waitForFunction(() => document.querySelector('[data-testid=employee-id-said]').textContent)
    const b = await box(button), i = await box(id), name = await box(panel.locator('.drawer-name'))
    const m = await page.evaluate(() => {
      const p = document.querySelector('[data-testid=agent-detail]')
      return { page: [document.documentElement.scrollWidth, innerWidth], panel: [p.scrollWidth, p.clientWidth] }
    })
    say(m.page[0] <= m.page[1] && m.panel[0] <= m.panel[1], `${w} ${who}: no sideways scroll, page or panel`, `page ${m.page.join('/')}  panel ${m.panel.join('/')}`)
    say(b.w >= 44 && b.h >= 44, `${w} ${who}: copy is at least 44 by 44`, `${b.w.toFixed(1)} x ${b.h.toFixed(1)}`)
    say(i.y >= name.y + name.h - 1 && i.y - (name.y + name.h) <= 60 && b.x >= 0 && b.x + b.w <= w, `${w} ${who}: the id is right under the name, copy is on screen`, `${Math.round(i.y - name.y - name.h)}px under`)
    // Contrast of what is drawn, over the panel's own ground.
    const c = await page.evaluate(() => {
      const rgb = (s) => s.match(/[\d.]+/g).map(Number)
      const lum = (v) => v.slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }).reduce((t, x, k) => t + x * [0.2126, 0.7152, 0.0722][k], 0)
      const bg = rgb(getComputedStyle(document.querySelector('[data-testid=agent-detail]')).backgroundColor)
      return ['employee-id', 'employee-id-said'].map((t) => {
        const f = rgb(getComputedStyle(document.querySelector(`[data-testid=${t}]`)).color), al = f[3] ?? 1
        const a = lum(f.slice(0, 3).map((x, k) => x * al + bg[k] * (1 - al))), z = lum(bg)
        return +((Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05)).toFixed(2)
      })
    })
    say(c.every((x) => x >= 4.5), `${w} ${who}: text contrast on the page`, `id ${c[0]}  status ${c[1]}`)
    await shot(page, `size-${w}-${who}`)
    quiet(`${w} ${who}`, bad)
    await ctx.close()
  }
}

const parts = { live, copy, refused, none, sizes }
for (const name of (process.env.ONLY || Object.keys(parts).join()).split(',')) {
  try { await parts[name]() } catch (e) { say(false, `${name} crashed`, String(e).slice(0, 400)) }
}
await browser.close()
console.log(failed ? `${failed} FAILED` : 'ALL PASS')
process.exit(failed ? 1 : 0)
