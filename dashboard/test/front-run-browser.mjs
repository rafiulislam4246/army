// Every control writes to the project that is in front, while other projects are updated, the one
// in front ends, and a snapshot comes without it. Headless. Not part of `node --test`: it needs a
// dashboard already running, and it starts none.
//
//   PLAYWRIGHT=<playwright-core folder> CHROME=<headless shell> node dashboard/test/front-run-browser.mjs [baseUrl] [shotDir]
//   HARNESS=<dir>  serve a bundled copy of the pages instead   CASES=<regex>  only these   WIDTHS=1280
//
// The runs are stubbed inside the browser and every write is answered there. s-dash-run.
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
const agent = (id, name, role, reportsTo) => ({
  id, name, role, reportsTo, state: 'working', model: 'opus', title: name, department: 'engineering', designation: null, floor: 7,
  assignedBy: null, employeeId: null, roleDocs: [], skills: [], tasks: [], reports: [], counts: {}, tools: [],
  task: 'A stubbed task', note: null, etaMinutes: null, etaAt: null, startedAt: ago(60), lastBeat: ago(1),
})
// Both have the same people, as two real runs often do: only the run id tells the writes apart.
const run = (k, updated, phase) => ({
  runId: `run-${k}`, project: k === 'a' ? 'Shop website' : 'Clinic phone line', projectRoot: '/tmp', mode: 'new', phase, objective: 'stub',
  createdAt: ago(90), updatedAt: ago(updated), estimate: {}, ceiling: null,
  agents: [agent('p0', 'Commander', 'commander', null), agent('p1', 'Builder', 'staff', 'p0')].map((x) => ({ ...x, state: phase === 'design' ? 'idle' : x.state })),
  tasks: [], stats: {}, handoffs: [], control: { autopilot: false, paused: false, stopRequested: false }, approvalsError: null, approvalsOpenAtLeast: 1, messages: [], events: [], meetings: [],
  approvals: [{ id: `ask-${k}`, agent: 'p1', kind: 'question', question: `Which colour for ${k}?`, detail: '', options: ['Blue', 'Green'], tags: [], risk: 'low', risky: false, state: 'open', createdAt: ago(5), at: ago(5) }],
})
const planRow = (key, tier, designation, reportsTo) => ({ key, tier, designation, reportsTo, count: 1, model: 'opus', skills: ['stub'], department: null })
const card = (slug, cliId, reportsTo) => ({ slug, name: slug, department: 'Engineering', question: '', accountableFor: '', deliverable: '', reportsTo, verifiedBy: null, cliId })
const plan = { agents: [], staffing: { savedAt: ago(9), basis: { kind: 'roster' }, rows: [planRow('p0', 'commander', 'chief-of-staff', null), planRow('p1', 'staff', 'software-developer', 'p0')], weakerVerifier: { acknowledged: true, issues: [] } } }
const STAFFING = {
  cards: [card('chief-of-staff', 'commander', 'Owner'), card('software-developer', 'staff-*', 'Chief of Staff'), ...['function-head', 'architect', 'qa-analyst-and-tester'].map((c) => card(c, null, 'Owner'))], departments: ['engineering', 'executive'], figures: [],
  patterns: [{ n: 2, title: 'Stub', headcount: '2', shape: '', fits: '', isDefault: true }], saved: { 'run-a': plan, 'run-b': plan },
}
/** What the machine says, step by step. The one in front at first is A. */
const STAGES = {
  start: (p) => [run('a', 1, p), run('b', 3, p)],
  'another project is updated': (p) => [run('a', 5, p), run('b', 0, p)],
  'the one in front ends': (p) => [run('a', 0, 'done'), run('b', 0, p)],
  'a snapshot comes without it': (p) => [run('b', 0, p)],
  'a snapshot comes without the other one': (p) => [run('a', 0, p)],
}

let failed = 0
const say = (ok, what, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}  ${detail}`) }
const flat = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined })
const shot = (page, name) => (SHOTS ? page.screenshot({ path: path.join(SHOTS, `${name}.png`) }) : null)

async function open(where, width, phase = 'running') {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  const it = { page, ctx, writes: [], bad: [], stage: 'start', served: 0 }
  page.on('pageerror', (e) => it.bad.push(e.message))
  const snap = () => { it.served++; return { runs: STAGES[it.stage](phase), at: new Date().toISOString() } }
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
    if (p === '/api/staffing') return r.fulfill(json(STAFFING))
    if (p === '/api/agent') return r.fulfill(json({ events: [], history: [] }))
    if (p === '/api/costs') return r.fulfill(json({ error: 'stubbed' }, 500))
    if (p.startsWith('/api/')) return r.fulfill(json({ present: false, company: null, record: null, matrix: null }))
    if (!HARNESS) return r.continue()
    const f = path.join(HARNESS, path.basename(p))
    return path.extname(p) ? (fs.existsSync(f) ? r.fulfill({ path: f }) : r.fulfill({ status: 404 })) : r.fulfill({ path: path.join(HARNESS, 'index.html') })
  })
  /** The machine moves on, and the page has drawn it: two snapshots later, and a moment. */
  it.go = async (stage) => {
    it.stage = stage
    const from = it.served
    for (const end = Date.now() + 20000; it.served < from + 3 && Date.now() < end;) await page.waitForTimeout(50)
    await page.waitForTimeout(400)
  }
  await page.goto(BASE + where, { waitUntil: 'domcontentloaded', timeout: 90000 })
  return it
}

const A = 'Shop website', B = 'Clinic phone line'
/** One press, one write, to this run and this person. */
async function wrote(it, what, route, want) {
  for (const end = Date.now() + 5000; !it.writes.length && Date.now() < end;) await it.page.waitForTimeout(50)
  await it.page.waitForTimeout(200)
  const [first] = it.writes
  const ok = it.writes.length === 1 && first[0] === route && Object.entries(want).every(([k, v]) => first[1][k] === v)
  say(ok, `${what}: it is written to the project that was in front`, JSON.stringify(it.writes.map(([p, b]) => [p, b.runId, b.to ?? b.id ?? ''])))
  it.writes.length = 0
}
const THREE = ['another project is updated', 'the one in front ends', 'a snapshot comes without it']
/** At each step the place where he presses names the same project, and what he typed is there. */
async function stays(it, what, names, box, steps = THREE) {
  for (const step of ['start', ...steps]) {
    if (step !== 'start') await it.go(step)
    const name = flat(await names.innerText().catch((e) => `not there: ${e.message.slice(0, 60)}`))
    const text = box ? await box.inputValue().catch(() => null) : 'x'
    say(name.includes(A) && !name.includes(B) && !!text, `${what}, ${step}: it still names ${A}${box ? ', and his words are there' : ''}`, `${JSON.stringify(name)} ${box ? JSON.stringify(text) : ''}`)
  }
}

const CASES = {
  async orders(w) {
    const it = await open('/orders', w), what = `order box, ${w}px`
    const box = it.page.getByTestId('order-text')
    await box.waitFor({ timeout: 60000 }); await box.fill('Stop the build and delete the draft.')
    await stays(it, what, it.page.locator('.order-run'), box, THREE.slice(0, 2))
    say(/This project has ended/.test(await it.page.locator('form.order').innerText()), `${what}: it says the project has ended`)
    const note = it.page.getByTestId('front-ended')
    say(/Shop website has ended/.test(flat(await note.innerText().catch(() => ''))) && await note.getByRole('button', { name: `Show ${B} instead` }).count() === 1, `${what}: the page says it has ended and offers the running one`, flat(await note.innerText().catch(() => '')))
    await shot(it.page, `orders-ended-${w}`)
    await it.go(THREE[2])
    say(flat(await it.page.locator('.order-run').innerText()) === A, `${what}, ${THREE[2]}: it still names ${A}`)
    await it.page.locator('.order-send').click()
    await wrote(it, what, '/api/msg', { runId: 'run-a', to: 'p0' })
    return it
  },
  async offered(w) {
    const it = await open('/orders', w), what = `the offer, ${w}px`
    await it.page.getByTestId('order-text').waitFor({ timeout: 60000 })
    await it.go(THREE[1])
    await it.page.getByTestId('front-ended').getByRole('button').click()
    await it.page.waitForTimeout(400)
    say(flat(await it.page.locator('.order-run').innerText()) === B && await it.page.getByTestId('front-ended').count() === 0, `${what}: a press on it moves the page, and the notice goes`)
    await it.go('start')
    say(flat(await it.page.locator('.order-run').innerText()) === B, `${what}: and there it stays`)
    return it
  },
  async drawer(w) {
    const it = await open('/office', w), what = `office drawer, ${w}px`
    await it.page.getByTestId('drawer-open').click({ timeout: 60000 }); await it.page.getByTestId('drawer-tab-orders').click()
    const at = it.page.getByTestId('office-drawer'), box = at.getByTestId('order-text')
    await box.fill('Stop the build and delete the draft.')
    await stays(it, what, at.locator('.order-run'), box)
    await shot(it.page, `drawer-${w}`)
    await at.locator('.order-send').click()
    await wrote(it, what, '/api/msg', { runId: 'run-a', to: 'p0' })
    return it
  },
  async drawerOther(w) {
    const it = await open('/office', w), what = `office drawer on another project, ${w}px`
    await it.page.getByTestId('drawer-open').click({ timeout: 60000 }); await it.page.getByTestId('drawer-tab-orders').click()
    const at = it.page.getByTestId('office-drawer'), box = at.getByTestId('order-text')
    await at.getByTestId('drawer-filter').selectOption('run-b')
    await box.fill('Call them back today.')
    await it.go('a snapshot comes without the other one')
    say(flat(await at.locator('.order-run').innerText()) === B && await box.inputValue() === 'Call them back today.', `${what}, a snapshot comes without it: it still names ${B}`, flat(await at.locator('.order-run').innerText()))
    await at.locator('.order-send').click()
    await wrote(it, what, '/api/msg', { runId: 'run-b', to: 'p0' })
    return it
  },
  async drawerEvery(w) {
    const it = await open('/office', w), what = `office drawer on every project, ${w}px`
    await it.page.getByTestId('drawer-open').click({ timeout: 60000 }); await it.page.getByTestId('drawer-tab-orders').click()
    const at = it.page.getByTestId('office-drawer'), box = at.getByTestId('order-text')
    await at.getByTestId('drawer-filter').selectOption({ label: 'Every run on this machine' })
    await box.fill('Hold the launch.')
    await stays(it, what, at.locator('.order-run'), box)
    await at.locator('.order-send').click()
    await wrote(it, what, '/api/msg', { runId: 'run-a', to: 'p0' })
    return it
  },
  async panel(w) {
    const it = await open(HARNESS ? '/office?agent=p1' : '/chart?agent=p1', w), what = `person panel, ${w}px`
    const at = it.page.getByTestId('agent-detail'), box = at.getByTestId('order-text')
    await box.waitFor({ timeout: 60000 }); await box.fill('Stop the build and delete the draft.')
    await stays(it, what, at.getByTestId('order-on'), box)
    await box.scrollIntoViewIfNeeded(); await shot(it.page, `panel-${w}`)
    await at.locator('.order-send').click()
    await wrote(it, what, '/api/msg', { runId: 'run-a', to: 'p1' })
    await stays(it, `report request, ${w}px`, at.locator('.adetail-ask'), null, [])
    await at.getByTestId('ask-report').click()
    await wrote(it, `report request, ${w}px`, '/api/msg', { runId: 'run-a', to: 'p1' })
    return it
  },
  async card(w) {
    const it = await open('/board/engineering/run-a', w), what = `report request on a card, ${w}px`
    const page = it.page.locator('.drill-main'), ask = page.getByTestId('card-ask-report').first()
    await ask.waitFor({ timeout: 60000 })
    // Not the snapshot without it: this page then says the run is gone and has no button to press.
    await stays(it, what, it.page.locator('.drill-page'), null, THREE.slice(0, 2))
    await ask.click()
    await wrote(it, what, '/api/msg', { runId: 'run-a' })
    return it
  },
  async autopilot(w) {
    const it = await open('/overview', w), what = `autopilot, ${w}px`
    const at = it.page.locator('.side-autopilot')
    await it.page.getByTestId('run-picker').waitFor({ state: 'attached', timeout: 60000 })
    // The switch is only on once the page is running: a press on Menu before that does nothing.
    await it.page.locator('.side-autopilot input:enabled').waitFor({ state: 'attached', timeout: 60000 })
    if (w < 900) await it.page.getByTestId('menu').click()
    await stays(it, what, at, null)
    const picker = it.page.getByTestId('run-picker')
    say(flat(await picker.evaluate((e) => e.selectedOptions[0]?.textContent)).startsWith(A), `${what}: the picker names it too, when it could not be read`, await picker.evaluate((e) => e.selectedOptions[0]?.textContent))
    await at.scrollIntoViewIfNeeded(); await shot(it.page, `autopilot-${w}`)
    await at.locator('.track').click()
    await wrote(it, what, '/api/control', { runId: 'run-a', autopilot: true })
    return it
  },
  async approvals(w) {
    const it = await open('/approvals', w), what = `approvals, ${w}px`
    const ask = it.page.locator('[data-ask=ask-a]')
    await ask.waitFor({ timeout: 60000 })
    await stays(it, what, ask, null, THREE.slice(0, 1))
    await ask.getByRole('button', { name: 'Blue' }).click()
    await wrote(it, what, '/api/answer', { runId: 'run-a', id: 'ask-a' })
    return it
  },
  async staffing(w) {
    const it = await open('/staffing?run=run-a', w, 'design'), what = `staffing save, ${w}px`
    const save = it.page.getByTestId('st-save-btn'), at = it.page.locator('section', { has: it.page.locator('#st-save') }).last()
    const skills = it.page.getByTestId('st-skills-p1')
    await skills.waitFor({ timeout: 60000 }); await skills.fill('welding')
    await stays(it, what, at, skills, [THREE[0], THREE[2]])
    await save.click()
    await wrote(it, what, '/api/staffing', { runId: 'run-a' })
    // He picks another project in the sidebar: the page and the save go with him.
    if (w < 900) await it.page.getByTestId('menu').click()
    await it.page.getByTestId('run-picker').selectOption('run-b')
    if (w < 900) await it.page.getByTestId('menu').click()
    await it.page.waitForTimeout(600)
    say(flat(await at.innerText()).includes(B) && await it.page.getByTestId('st-project').inputValue() === 'run-b', `${what}: after his own pick in the sidebar it names that project`, flat(await at.innerText()).slice(0, 120))
    await save.click()
    await wrote(it, `${what}, after his own pick`, '/api/staffing', { runId: 'run-b' })
    return it
  },
  async pause(w) {
    if (!HARNESS) return null   // the bar with Pause is on no page today; the bundle mounts it
    const it = await open('/unused', w), what = `pause, ${w}px`
    await it.page.locator('.topbar').waitFor({ timeout: 60000 })
    await stays(it, what, it.page.locator('.topbar h1'), null)
    await it.page.locator('.topbar').getByRole('button', { name: 'Pause' }).evaluate((e) => e.click())
    await wrote(it, what, '/api/control', { runId: 'run-a', paused: true })
    return it
  },
  async reload(w) {
    const it = await open('/orders', w), what = `a tab in which he never picked, ${w}px`
    const at = it.page.locator('.order-run')
    await at.waitFor({ timeout: 60000 })
    await it.go(THREE[0])
    await it.page.reload({ waitUntil: 'domcontentloaded' })
    await at.waitFor({ timeout: 60000 })
    await it.go(THREE[0])
    say(flat(await at.innerText()) === A, `${what}: after a reload it shows the same project, though another was updated`, flat(await at.innerText()))
    return it
  },
  async first(w) {
    const it = await open('/orders?run=run-b', w), what = `an address that names a project, ${w}px`
    const seen = new Set()
    for (const end = Date.now() + 60000; Date.now() < end && !(seen.size && await it.page.locator('.order-run').count());) {
      const v = await it.page.getByTestId('run-picker').evaluate((e) => e.selectedOptions[0]?.textContent).catch(() => '')
      if (/website|phone/.test(v)) seen.add(v.split(' · ')[0])
    }
    await it.go(THREE[0])
    await it.page.reload({ waitUntil: 'domcontentloaded' })
    await it.page.locator('.order-run').waitFor({ timeout: 60000 })
    say([...seen].join() === B && flat(await it.page.locator('.order-run').innerText()) === B, `${what}: that one is in front from the first moment, and after a reload`, [...seen].join())
    it.stage = 'start'   // where a fresh tab would start on the other project
    await it.page.goto(`${BASE}/orders`, { waitUntil: 'domcontentloaded', timeout: 90000 })
    await it.page.locator('.order-run').waitFor({ timeout: 60000 })
    await it.go('start')
    say(flat(await it.page.locator('.order-run').innerText()) === B, `${what}: and on a page opened later in the same tab, whose address names none`, flat(await it.page.locator('.order-run').innerText()))
    return it
  },
}

for (const w of WIDTHS) {
  const jobs = Object.entries(CASES).filter(([name]) => ONLY.test(name))
  while (jobs.length) {
    await Promise.all(jobs.splice(0, 4).map(async ([name, f]) => {
      try {
        const it = await f(w)
        if (it) { say(!it.bad.length && !it.writes.length, `${name}, ${w}px: no page error, nothing else written`, JSON.stringify(it.bad).slice(0, 300)); await it.ctx.close() }
      } catch (e) { say(false, `${name}, ${w}px: the check itself stopped`, String(e.message).slice(0, 300)) }
    }))
  }
}
await browser.close()
console.log(failed ? `${failed} FAILED` : 'ALL PASS')
process.exit(failed ? 1 : 0)
