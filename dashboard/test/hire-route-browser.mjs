// "Add someone under this person", pressed in a real browser. Headless. Not part of `node --test`:
// it needs a dashboard already running, and it starts none.
//
//   PLAYWRIGHT=<playwright-core folder> CHROME=<headless shell> node dashboard/test/hire-route-browser.mjs [baseUrl] [shotDir]
//   HARNESS=<dir>  serve a bundled copy of the pages instead   CASES=<regex>  only these   WIDTHS=1280
//
// Nothing here can reach the real company. The page's data comes from a sandbox, and every press is
// answered by the route code of this folder, run on that sandbox. No request that is not a GET ever
// leaves the browser. d-add-under.
import { createRequire, registerHooks } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { REPO, sandbox } from '../../test/helpers.mjs'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core')
const HARNESS = process.env.HARNESS || null
const BASE = HARNESS ? 'http://harness.test' : process.argv[2] || 'http://127.0.0.1:7777'
const SHOTS = process.argv[3] || null
const ONLY = new RegExp(process.env.CASES || '.')
const WIDTHS = (process.env.WIDTHS || '390,1280').split(',').map(Number)
const DASH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const COMPANY = path.join(REPO, 'company.json'), companyBefore = fs.readFileSync(COMPANY, 'utf8')

process.env.ARMY_SUPERVISOR = 'off'
const box = sandbox()
process.on('exit', () => box.cleanup())
fs.cpSync(path.join(REPO, 'roles'), path.join(box.root, 'roles'), { recursive: true })
process.env.ARMY_RUNS = path.join(box.root, 'runs')
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === 'next/server') return next('next/server.js', ctx)
    const base = spec.startsWith('@/') ? path.join(DASH, spec.slice(2)) : /^\.\.?\//.test(spec) && ctx.parentURL?.startsWith('file:') ? fileURLToPath(new URL(spec, ctx.parentURL)) : null
    if (base && !fs.existsSync(base)) for (const ext of ['.ts', '.tsx']) if (fs.existsSync(base + ext)) return next(pathToFileURL(base + ext).href, ctx)
    return next(spec, ctx)
  },
})
const load = (p) => import(pathToFileURL(path.join(DASH, p)).href)
const hire = await load('app/api/hire/route.ts')
const { snapshot, RUNS } = await load('lib/state.ts')
if (RUNS !== path.join(box.root, 'runs')) throw new Error('not on the sandbox')

const person = (id, name, role, reportsTo, designation, more = {}) => ({ id, name, role, title: `Title of ${name}`, model: 'opus', reportsTo, designation, department: undefined, skills: role === 'commander' ? [] : ['test-driven-development'], ...more })
const TEAM = [
  person('commander', 'Cora', 'commander', null, 'chief-of-staff'), person('mgr', 'Mila', 'manager', 'commander', 'delivery-manager'),
  person('th-one', 'Hana', 'tech-head', 'mgr', 'architect'), person('staff-one', 'Sam', 'staff', 'th-one', 'web-developer'), person('qa-one', 'Quinn', 'qa', 'mgr', 'qa-analyst-and-tester'),
]
const armyOf = (runId) => box.readRun(runId, 'army.json')
function patch(runId, f) { const a = armyOf(runId); f(a); fs.writeFileSync(path.join(box.root, 'runs', runId, 'army.json'), JSON.stringify(a, null, 2)) }
function newRun(project, { more = [], ...fields } = {}) {
  const runId = box.newRun({ agents: [...TEAM, ...more] })
  patch(runId, (a) => Object.assign(a, { project, phase: 'running', runningAt: new Date().toISOString(), ...fields }))
  return runId
}

let failed = 0
const say = (ok, what, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}  ${detail}`) }
const flat = (t) => (t ?? '').replace(/\s+/g, ' ').trim()
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined })
const shot = async (page, at, name) => { if (SHOTS) { await at.scrollIntoViewIfNeeded(); await page.waitForTimeout(350); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }) } }

/** `answer` changes what the page hears about its press; the press itself always reaches the route. */
async function open(where, width, { answer = (r, res) => r.fulfill(res), runs = null, before = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  // `still`: while it is set, the page is told of the machine as it was then.
  const it = { page, ctx, bad: [], posts: [], answer, still: before ? snapshot() : null }
  page.on('pageerror', (e) => it.bad.push(e.message))
  const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) })
  await page.route('**/*', async (r) => {
    const q = r.request(), url = new URL(q.url()), p = url.pathname
    const said = async (res) => ({ status: res.status, headers: { 'content-type': 'application/json', ...(res.headers.get('x-army-saved') ? { 'x-army-saved': res.headers.get('x-army-saved') } : {}) }, body: await res.text() })
    if (p === '/api/hire' && q.method() === 'GET') return r.fulfill(await said(await hire.GET(new Request(q.url()))))
    if (p === '/api/hire' && q.method() === 'POST') {
      it.posts.push(q.postDataJSON())
      const res = await said(await hire.POST(new Request('http://localhost:7777/api/hire', { method: 'POST', headers: { 'content-type': 'application/json', host: 'localhost:7777', origin: 'http://localhost:7777' }, body: q.postData() })))
      return it.answer(r, res)
    }
    if (q.method() !== 'GET') { if (!p.startsWith('/__nextjs_')) it.bad.push(`${q.method()} ${p}`); return r.abort() }
    const snap = structuredClone(it.still ?? snapshot())
    if (runs) snap.runs = snap.runs.filter((x) => runs.includes(x.runId)).sort((a, b) => runs.indexOf(a.runId) - runs.indexOf(b.runId))
    if (p === '/api/stream') return r.fulfill({ contentType: 'text/event-stream', body: `retry: 1000\ndata: ${JSON.stringify(snap)}\n\n` })
    if (p === '/api/state') return r.fulfill(json(snap))
    if (p === '/api/agent') return r.fulfill(json({ events: [], history: [], skills: [], training: [], roleDocs: null, roleText: null }))
    if (p === '/api/costs') return r.fulfill(json({ error: 'stubbed' }, 500))
    if (p === '/api/company') return r.fulfill(json({ present: true, company: JSON.parse(fs.readFileSync(path.join(box.root, 'company.json'), 'utf8')) }))
    if (p.startsWith('/api/')) return r.fulfill(json({ present: false, record: null, matrix: null }))
    if (!HARNESS) return r.continue()
    const f = path.join(HARNESS, path.basename(p))
    return path.extname(p) ? (fs.existsSync(f) ? r.fulfill({ path: f }) : r.fulfill({ status: 404 })) : r.fulfill({ path: path.join(HARNESS, 'index.html') })
  })
  await page.goto(BASE + where, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await page.getByTestId('agent-detail').waitFor({ timeout: 60000 })
  it.panel = page.getByTestId('agent-detail')
  it.opener = page.getByTestId('add-under-open')
  it.f = (id) => page.getByTestId(`add-under-${id}`)
  return it
}
const NOT_ADDED = /Nobody was added|Nothing was saved/
const at = (runId, agent) => `/departments?agent=${encodeURIComponent(`${runId}:${agent}`)}`
const form = async (it) => { await it.opener.click(); await it.f('go').waitFor() }

/** Text and field edges against what is really behind them, sizes to touch, and nothing cut off. */
const measure = (loc) => loc.evaluate((root) => {
  const rgb = (c) => { const m = c.match(/[\d.]+/g).map(Number); return m.length < 4 ? [...m, 1] : m }
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3]))
  const behind = (e) => { const up = []; for (let x = e; x; x = x.parentElement) up.unshift(rgb(getComputedStyle(x).backgroundColor)); return up.reduce((b, c) => over(c, b), [255, 255, 255]) }
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
  const low = [], edges = [], small = []
  for (const e of root.querySelectorAll('*')) {
    const cs = getComputedStyle(e), box = e.getBoundingClientRect()
    if (!box.width || e.closest('option,optgroup,svg')) continue
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || e.matches('input,select,textarea')) { const v = ratio(over(rgb(cs.color), behind(e)), behind(e)); if (v < 4.5) low.push(`${e.textContent.slice(0, 30)} ${v.toFixed(2)}`) }
    if (e.matches('input,select,textarea')) { const v = ratio(over(rgb(cs.borderTopColor), behind(e.parentElement)), behind(e.parentElement)); if (v < 3) edges.push(v.toFixed(2)) }
    if (e.matches('button,input,select,textarea') && (box.width < 44 || box.height < 43.99)) small.push(`${e.textContent.slice(0, 20)} ${Math.round(box.width)}x${Math.round(box.height)}`)
  }
  const wide = [...root.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > root.getBoundingClientRect().right + 0.5 && !e.closest('option')).length
  return { low, edges, small, wide, page: document.documentElement.scrollWidth <= innerWidth && root.scrollWidth <= root.clientWidth }
})
async function looks(what, loc) {
  const m = await measure(loc)
  say(!m.low.length, `${what}: text is 4.5 to 1 or better`, m.low.join('; '))
  say(!m.edges.length, `${what}: the edge of every field is 3 to 1 or better`, m.edges.join('; '))
  say(!m.small.length, `${what}: everything to press is at least 44 by 44`, m.small.join('; '))
  say(!m.wide && m.page, `${what}: nothing is cut off or scrolls sideways`, JSON.stringify(m))
}

const CASES = {
  async 'not in front'(w) {
    const front = newRun('Front project', { updatedAt: new Date(Date.now() + 3_600_000).toISOString() }), back = newRun('Back project')
    const rows = armyOf(back).agents, frontBefore = JSON.stringify(armyOf(front))
    const it = await open(at(back, 'th-one'), w, { runs: [front, back] }), { page } = it, what = `a project that is not in front, ${w}px`
    const inFront = await page.getByTestId('run-picker').count() ? await page.getByTestId('run-picker').inputValue() : null   // on a phone it is behind the menu
    say(w < 860 ? inFront === null || inFront === front : inFront === front, `${what}: another project is in front`, String(inFront))
    say(flat(await it.opener.innerText()) === 'Add someone under this person', `${what}: the button is in the panel`)
    await looks(`${what}, closed`, page.locator('.addu'))
    await form(it)
    say(flat(await it.f('go').innerText()) === 'Add this person to Back project', `${what}: the button names the project`, await it.f('go').innerText())
    const v = Object.fromEntries(await Promise.all(['role', 'boss', 'job', 'model', 'skills', 'name', 'title'].map(async (k) => [k, await it.f(k).inputValue()])))
    say(v.role === 'staff' && v.boss === 'th-one' && v.job === 'web-developer' && v.model === 'sonnet' && v.skills && v.name && v.title, `${what}: all of it is filled in`, JSON.stringify(v))
    const whys = await it.f('form').locator('.addu-field .addu-why').allInnerTexts()
    say(whys.length === 7 && whys.every((t) => /^Suggested: .{8,}\.$/.test(flat(t))), `${what}: a reason under each`, whys.join(' | '))
    const named = await it.f('form').evaluate((f) => [...f.querySelectorAll('input,select,textarea')].every((e) => e.labels.length === 1 && document.getElementById(e.getAttribute('aria-describedby'))))
    say(named, `${what}: each field has its label and its reason for a screen reader`)
    await looks(`${what}, open`, it.f('form'))
    await shot(page, it.f('role'), `form-${w}`); await shot(page, it.f('go'), `form-foot-${w}`)
    await it.f('go').dblclick()
    await it.f('done').waitFor()
    await page.waitForTimeout(500)
    const now = armyOf(back).agents
    say(it.posts.length === 1 && now.length === rows.length + 1, `${what}: two clicks in a row hire one person`, `${it.posts.length} sent, ${now.length - rows.length} hired`)
    say(now.at(-1).reportsTo === 'th-one' && JSON.stringify(now.slice(0, -1)) === JSON.stringify(rows), `${what}: they are there, under Hana, and nobody else changed`)
    say(JSON.stringify(armyOf(front)) === frontBefore, `${what}: the project in front is as it was`)
    const done = flat(await it.f('done').innerText())
    say(/is on Back project now Nobody is working yet\. The commander has to start them.*command line keeps listing them/.test(done) && done.includes(now.at(-1).employeeId), `${what}: it says that nobody is working yet`, done)
    await looks(`${what}, done`, it.f('done')); await shot(page, it.f('done'), `done-${w}`)
    // The next person gets the next id, not the same one.
    await page.getByRole('button', { name: 'Add another person' }).click(); await it.f('go').waitFor(); await it.f('go').click(); await it.f('done').waitFor()
    say(armyOf(back).agents.length === rows.length + 2 && it.posts[1].id !== it.posts[0].id, `${what}: another person can be added after that`, it.posts.map((p) => p.id).join(' '))
    return it
  },
  async 'every field'(w) {
    const run = newRun('Edited project'), it = await open(at(run, 'mgr'), w), what = `every field changed, ${w}px`
    await form(it)
    await it.f('role').selectOption('qa'); await it.f('boss').selectOption('commander'); await it.f('job').selectOption('penetration-tester'); await it.f('model').selectOption('fable')
    await it.f('skills').fill('security-audit, doubt-driven-development'); await it.f('name').fill('Noor'); await it.f('title').fill('Breaking the sign in')
    const whys = await it.f('form').locator('.addu-field .addu-why').allInnerTexts()
    say(whys.every((t) => /^Your choice\./.test(t)), `${what}: each says it is his choice, and what was suggested`, whys.join(' | '))
    say(/not ranked/.test(await it.f('pairs').innerText()), `${what}: a model that is not ranked is a note`, flat(await it.f('pairs').innerText()))
    await looks(what, it.f('form')); await shot(it.page, it.f('go'), `edited-${w}`)
    await it.f('go').click(); await it.f('done').waitFor()
    const n = armyOf(run).agents.at(-1)
    say(JSON.stringify([n.name, n.title, n.role, n.designation, n.model, n.reportsTo, n.skills]) === JSON.stringify(['Noor', 'Breaking the sign in', 'qa', 'penetration-tester', 'fable', 'commander', ['security-audit', 'doubt-driven-development']]), `${what}: and that is who was hired`, JSON.stringify(n).slice(0, 300))
    return it
  },
  async 'beside'(w) {
    const run = newRun('Team project'), it = await open(at(run, 'staff-one'), w), what = `opened on a staff agent, ${w}px`
    await form(it)
    say(await it.f('boss').inputValue() === 'th-one', `${what}: beside them, under the same head`)
    const t = flat(await it.f('form').innerText())
    say(/beside Sam and not under them, because only a head can check work/.test(t), `${what}: and it says why`, t.slice(0, 300))
    say(!(await it.f('boss').locator('option').allInnerTexts()).some((x) => /Sam|Quinn/.test(x)), `${what}: nobody can be put under somebody who cannot check`)
    await it.page.getByRole('button', { name: 'Cancel' }).click()
    say(await it.opener.evaluate((e) => e === document.activeElement), `${what}: after Cancel the keyboard is back on the button`)
    say(it.posts.length === 0, `${what}: nothing was sent`)
    return it
  },
  async 'no button'(w) {
    const what = `where nobody can be added, ${w}px`
    const run = newRun('Watched project'); patch(run, (a) => { a.agents.push({ ...a.agents.at(-1), id: 'supervisor', name: 'Supervisor', employeeId: null, designation: null }) })
    const sup = await open(at(run, 'supervisor'), w)
    say(await sup.page.locator('.addu').count() === 0, `${what}: no button on the supervisor`)
    for (const phase of ['done', 'stopped']) {
      const over = newRun('Ended project', { phase }), it = await open(at(over, 'th-one'), w)
      say(await it.opener.count() === 0 && /this project has ended/.test(await it.f('ended').innerText()), `${what}: ${phase}, no button, and it says why`)
      if (phase === 'done') await shot(it.page, it.f('ended'), `ended-${w}`)
      sup.bad.push(...it.bad); await it.ctx.close()
    }
    return sup
  },
  async 'refusals'(w) {
    const run = newRun('Refused project'), rows = JSON.stringify(armyOf(run).agents)
    const it = await open(at(run, 'th-one'), w), what = `refused, ${w}px`
    await form(it)
    const press = async () => { await it.f('go').click(); await it.f('error').waitFor(); return flat(await it.f('result').innerText()) }
    await it.f('name').fill('Noor'); await it.f('skills').fill('no-such-skill')
    let t = await press()
    say(/Nobody was added\. Nothing was saved\..*no skill on this laptop named "no-such-skill"/.test(t), `${what}: a skill that does not exist, in the CLI's words`, t)
    say(await it.f('name').inputValue() === 'Noor' && await it.f('skills').inputValue() === 'no-such-skill', `${what}: what he typed is still there`)
    await it.f('skills').fill('test-driven-development'); await it.f('title').fill('--over-ceiling')
    t = await press()
    say(/title is refused: it begins with --/.test(t), `${what}: a value that begins with --`, t)
    await it.f('title').fill('The form')
    const busy = newRun('Busy project', { more: Array.from({ length: 8 }, (_, i) => person(`busy-${i}`, `Busy ${i}`, 'staff', 'th-one', 'web-developer')) })
    patch(busy, (a) => { for (const x of a.agents) if (/^busy/.test(x.id)) Object.assign(x, { state: 'working', lastBeat: new Date().toISOString() }) })
    t = await press()
    say(/8 agents are active now across 1 run; the machine ceiling is 8/.test(t), `${what}: the ceiling of the real command`, t)
    await looks(what, it.f('form')); await shot(it.page, it.f('result'), `ceiling-${w}`)
    patch(busy, (a) => { a.phase = 'stopped' })
    say(JSON.stringify(armyOf(run).agents) === rows, `${what}: nobody was hired by any of them`)
    return it
  },
  async 'weaker'(w) {
    const run = newRun('Weak project', { more: [person('th-weak', 'Wim', 'tech-head', 'mgr', 'architect', { model: 'haiku' })] })
    const it = await open(at(run, 'th-weak'), w), what = `a head on a weaker model, ${w}px`
    await form(it)
    say(await it.f('model').inputValue() === 'haiku' && await it.f('pairs').count() === 0, `${what}: a model that head may check is suggested`, await it.f('model').inputValue())
    await it.f('model').selectOption('opus')
    say(/Wim would check the work of the new person, on Haiku against Opus/.test(flat(await it.f('pairs').innerText())), `${what}: a stronger one is warned about before the press`, flat(await it.f('pairs').innerText()))
    await it.f('go').click(); await it.f('error').waitFor()
    say(/Wim is on haiku/.test(await it.f('error').innerText()), `${what}: and refused after it`, await it.f('error').innerText())
    await shot(it.page, it.f('result'), `weaker-${w}`)
    return it
  },
  async 'no answer'(w) {
    const run = newRun('Quiet project'), n = armyOf(run).agents.length, what = `the answer is lost, ${w}px`
    const it = await open(at(run, 'th-one'), w, { answer: (r) => r.abort() })
    await form(it); await it.f('go').click()
    await it.f('done').waitFor()   // the next snapshot carries the person
    say(armyOf(run).agents.length === n + 1 && /Nobody is working yet/.test(await it.f('done').innerText()), `${what}: the page finds them on the project and says so`)
    return it
  },
  // The first press hires, and he is not told. The page has not been refreshed when he presses again,
  // so the second press is refused. Nothing may then say that nobody was added.
  async 'second press'(w) {
    const lost = (r) => r.abort()
    // What the route answers when the command stopped half way: a 500 without the mark.
    const half = (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'This may have been saved. The disk is full' }) })
    const its = []
    for (const [first, answer] of [['the answer was lost', lost], ['the first answer was "this may have been saved"', half]]) {
      const run = newRun('Quiet project'), n = armyOf(run).agents.length, what = `${first}, then a second press, ${w}px`
      const it = await open(at(run, 'th-one'), w, { answer, before: true }); its.push(it)
      await form(it); await it.f('go').click()
      await it.page.getByText('cannot say whether').waitFor()
      const one = flat(await it.f('result').innerText())
      say(!NOT_ADDED.test(one) && (answer === lost || /What came back: This may have been saved/.test(one)), `${what}: after the first it does not claim to know`, one)
      await shot(it.page, it.f('result'), `unknown-${answer === lost ? 'lost' : 'half'}-${w}`)
      it.answer = (r, res) => r.fulfill(res)
      await it.f('go').click()
      await it.page.getByText('is already on this run').waitFor()
      const two = flat(await it.f('result').innerText())
      say(!NOT_ADDED.test(two) && /earlier press may already have added Web Developer.*page is looking/.test(two), `${what}: before the page is refreshed, it says that the earlier press may have added them`, two)
      await looks(what, it.f('form')); await shot(it.page, it.f('result'), `second-${answer === lost ? 'lost' : 'half'}-${w}`)
      await it.f('name').fill('Web Developer again')
      say(/earlier press may already have added Web Developer\./.test(flat(await it.f('result').innerText())), `${what}: it does not forget that when he changes a field`)
      it.still = null
      await it.f('done').waitFor()
      const done = flat(await it.f('done').innerText())
      say(/^Web Developer is on Quiet project now/.test(done) && !NOT_ADDED.test(done), `${what}: after it is refreshed, it says they are on the project`, done)
      say(it.posts.length === 2 && it.posts[0].id === it.posts[1].id && armyOf(run).agents.length === n + 1, `${what}: and there is one new person`, `${it.posts.map((p) => p.id)} ${armyOf(run).agents.length - n}`)
    }
    its[1].bad.push(...its[0].bad); await its[0].ctx.close()
    return its[1]
  },
  async 'found without a second press'(w) {
    const run = newRun('Half project'), what = `"this may have been saved" on a hire that landed, ${w}px`
    const it = await open(at(run, 'th-one'), w, { before: true, answer: (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'This may have been saved. The disk is full' }) }) })
    await form(it); await it.f('go').click(); await it.page.getByText('cannot say whether').waitFor()
    it.still = null
    await it.f('done').waitFor()
    say(/^Web Developer is on Half project now/.test(flat(await it.f('done').innerText())) && it.posts.length === 1, `${what}: the next refresh finds them`)
    return it
  },
  // Somebody else put a person on the project under the id this form was given. That is not his hire.
  async 'somebody else'(w) {
    const run = newRun('Shared project'), what = `the id was taken by somebody else, ${w}px`
    const it = await open(at(run, 'th-one'), w)
    await form(it)
    const hired = box.run('hire', '--run', run, '--id', 'person-1', '--name', 'Omar', '--role', 'staff', '--designation', 'web-developer', '--reports-to', 'th-one')
    if (hired.code) throw new Error(hired.err)
    await it.f('go').click(); await it.f('error').waitFor()
    const t = async () => flat(await it.f('result').innerText())
    say(/^Nobody was added\. Nothing was saved\..*already on this run/.test(await t()), `${what}: a refusal with no unclear press before it says that nobody was added`, await t())
    await it.page.waitForTimeout(2500)
    say(await it.f('done').count() === 0 && NOT_ADDED.test(await t()), `${what}: and Omar is never shown as the one he added`)
    return it
  },
}

for (const w of WIDTHS) for (const [name, f] of Object.entries(CASES)) {
  if (!ONLY.test(name)) continue
  try {
    const it = await f(w)
    say(!it.bad.length, `${name}, ${w}px: no page error, and nothing else written`, JSON.stringify(it.bad).slice(0, 300)); await it.ctx.close()
  } catch (e) { say(false, `${name}, ${w}px: the check itself stopped`, String(e.message).slice(0, 300)) }
}
await browser.close()
say(fs.readFileSync(COMPANY, 'utf8') === companyBefore, 'the real company.json is byte for byte what it was')
console.log(failed ? `${failed} FAILED` : 'ALL PASS')
process.exit(failed ? 1 : 0)
