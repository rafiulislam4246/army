// The org chart measured on the real page, headless. Not part of `node --test`: it needs a
// dashboard already running, and it starts none.
//
//   PLAYWRIGHT=<path to a playwright-core folder> node dashboard/test/chart-browser.mjs [baseUrl] [shotDir]
//
// The people are stubbed inside the browser (the event stream and every /api read), so no
// run is created and no write route is ever reached: any request that is not a GET, and
// any unstubbed /api path, is aborted and counted as a failure.
import { createRequire } from 'node:module'
import path from 'node:path'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core')
const BASE = process.argv[2] || 'http://127.0.0.1:7777'
const SHOTS = process.argv[3] || null
const NAV_KEY = 'army.shell.navHidden'

const NAMES = ['Commander', 'Manager', 'Technical head', 'Chart and shell engineer', 'QA analyst', 'Supervisor', 'Catalogue researcher', 'CLI engineer']
const STATES = ['working', 'done', 'waiting', 'verifying', 'blocked', 'idle', 'failed']
/** Commander, manager, heads, and the rest shared among the heads: the shape of a real run. */
function run(n, flat = false) {
  const now = Date.now()
  const heads = n > 30 ? 5 : n > 6 ? 3 : 0
  const agents = Array.from({ length: n }, (_, i) => ({
    id: `p${i}`, name: i < 2 ? NAMES[i] : `${NAMES[2 + (i % 6)]} ${i}`,
    role: i === 0 ? 'commander' : i === 1 ? 'manager' : i < 2 + heads ? 'tech-head' : 'staff',
    model: 'opus', title: 'Keeps the org chart readable', department: 'engineering', designation: null, floor: 7,
    reportsTo: i === 0 ? null : flat || i === 1 ? 'p0' : i < 2 + heads || !heads ? 'p1' : `p${2 + ((i - 2 - heads) % heads)}`,
    assignedBy: null, employeeId: null, roleDocs: [], skills: [], tasks: [], reports: [], counts: { done: 1 },
    tools: i % 3 ? [] : ['bash', 'read', 'edit'], state: STATES[i % STATES.length],
    task: 'Making the org chart fit on one screen', note: null, etaMinutes: 20, etaAt: new Date(now + 9e5).toISOString(),
    startedAt: new Date(now - 6e5).toISOString(), lastBeat: new Date(now + 36e5).toISOString(),
  }))
  const at = new Date(now).toISOString()
  return {
    runId: `stub-${n}`, project: `Stub ${n}`, projectRoot: '/tmp', mode: 'new', phase: 'running', objective: 'stub',
    createdAt: at, updatedAt: at, estimate: {}, ceiling: null, agents, tasks: [], stats: {}, handoffs: [],
    control: { autopilot: false }, approvals: [], approvalsError: null, approvalsOpenAtLeast: 0, messages: [], events: [],
  }
}

let failed = 0
const say = (ok, what, detail) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}  ${detail}`) }

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined })

async function open({ n, width, height, nav = 'shown', flat = false, touch = false }) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  const errors = []
  const banned = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  const snap = { runs: [run(n, flat)], at: new Date().toISOString() }
  await page.route('**/*', (r) => {
    const q = r.request()
    const p = new URL(q.url()).pathname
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
  await page.goto(`${BASE}/chart`, { waitUntil: 'domcontentloaded' })
  if (nav === 'hidden') {
    await page.evaluate((k) => localStorage.setItem(k, '1'), NAV_KEY)
    await page.reload({ waitUntil: 'domcontentloaded' })
  }
  await page.waitForFunction((want) => document.querySelectorAll('[data-node]').length === want, n + 1, { timeout: 60000 })
  await settle(page)
  return { ctx, page, errors, banned }
}

/** Until three frames in a row draw the tree at the same place and size. */
const settle = (page) => page.evaluate(async () => {
  await document.fonts.ready
  let last = ''
  for (let same = 0, i = 0; same < 6 && i < 300; i++) {
    await new Promise((r) => requestAnimationFrame(r))
    const b = document.querySelector('[data-testid=oc-tree]')?.getBoundingClientRect()
    const now = b ? [b.x, b.y, b.width, b.height].join() : ''
    same = now && now === last ? same + 1 : 0
    last = now
  }
})

const measure = (page) => page.evaluate(() => {
  const box = document.querySelector('[data-testid=oc-box]')
  const b = box.getBoundingClientRect()
  const doc = document.documentElement
  const cards = [...document.querySelectorAll('[data-node]')]
  const out = cards.filter((c) => {
    const r = c.getBoundingClientRect()
    return r.left < b.left || r.top < b.top || r.right > b.right || r.bottom > b.bottom
      || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight || r.width < 1
  }).length
  // Rendered text size: the computed size times the scale the card is really drawn at.
  let text = Infinity
  for (const c of cards) {
    const k = c.getBoundingClientRect().width / c.offsetWidth
    const walk = document.createTreeWalker(c, NodeFilter.SHOW_TEXT)
    while (walk.nextNode()) {
      const t = walk.currentNode
      if (t.textContent.trim()) text = Math.min(text, parseFloat(getComputedStyle(t.parentElement).fontSize) * k)
    }
  }
  return {
    sw: box.scrollWidth, cw: box.clientWidth, sh: box.scrollHeight, ch: box.clientHeight,
    dsw: doc.scrollWidth, dcw: doc.clientWidth, dsh: doc.scrollHeight, dch: doc.clientHeight,
    side: document.querySelector('#app-side').getBoundingClientRect().width,
    out, cards: cards.length, text: +text.toFixed(2), mode: box.dataset.mode, view: box.dataset.view,
    tree: document.querySelector('[data-testid=oc-tree]').getBoundingClientRect().width,
    zoom: document.querySelector('[data-testid=oc-zoom-now]')?.textContent,
  }
})

const fits = (m) => m.sw === m.cw && m.sh === m.ch && m.dsw === m.dcw && m.dsh === m.dch && m.out === 0
const show = (m) => `box ${m.sw}/${m.cw} x ${m.sh}/${m.ch}  page ${m.dsw}/${m.dcw} x ${m.dsh}/${m.dch}  outside ${m.out} of ${m.cards}  ${m.mode} ${m.zoom} text ${m.text}px`
const shot = (page, name) => (SHOTS ? page.screenshot({ path: path.join(SHOTS, `${name}.png`) }) : null)

const jobs = []
const HEIGHT = { 1280: 800, 1440: 900, 1920: 1080, 390: 844 }
for (const width of [1280, 1440, 1920]) for (const n of [1, 13, 40]) for (const nav of ['shown', 'hidden']) jobs.push({ n, width, height: HEIGHT[width], nav })
for (const n of [1, 13, 40]) jobs.push({ n, width: 390, height: 844, touch: true })
jobs.push({ n: 40, width: 844, height: 390, touch: true }, { n: 40, width: 1280, height: 800, flat: true })

const tasks = jobs.map((j) => async () => {
  const name = `fit ${String(j.n).padStart(2)} people ${j.width}x${j.height} nav ${j.touch ? 'phone' : j.nav ?? 'shown'}${j.flat ? ' flat' : ''}`
  const { ctx, page, errors, banned } = await open(j)
  try {
    const m = await measure(page)
    const nav = j.touch || m.side === (j.nav === 'hidden' ? 0 : 264)
    say(fits(m) && nav && !errors.length && !banned.length, name, `nav ${m.side}px  ${show(m)}` + (errors.length ? `  errors ${errors.join(' | ').slice(0, 300)}` : '') + (banned.length ? `  banned ${banned}` : ''))
    await shot(page, name.replace(/\s+/g, '-'))
  } finally { await ctx.close() }
})

const state = (page) => measure(page)
const click = async (page, id) => { await page.click(`[data-testid=${id}]`); await settle(page); return state(page) }
const press = async (page, k) => { await page.keyboard.press(k); await settle(page); return state(page) }

for (const n of [1, 13, 40]) tasks.push(async () => {
  const { ctx, page, errors, banned } = await open({ n, width: 1280, height: 800 })
  const t = `zoom ${n} people`
  try {
    const fit = await state(page)
    let m = await click(page, 'oc-zoom-in')
    say(m.tree > fit.tree && m.text >= 11 && m.view === 'zoomed', `${t}: button in`, `tree ${fit.tree.toFixed(0)} to ${m.tree.toFixed(0)}  ${m.mode} ${m.zoom} text ${m.text}px`)
    const steps = [m]
    for (let i = 0; i < 10; i++) steps.push(await press(page, '+'))
    const least = Math.min(...steps.map((s) => s.text))
    say(least >= 11 && steps.at(-1).mode === 'full' && steps.at(-1).zoom === '200%', `${t}: plus key to the end`, `smallest text over ${steps.length} steps ${least}px  ${steps.map((s) => `${s.mode[0]}${s.zoom}`).join(' ')}`)
    await shot(page, `zoomed-${n}`)
    const a = await click(page, 'oc-zoom-out')
    const b = await press(page, '-')
    say(a.tree < steps.at(-1).tree && b.tree < a.tree, `${t}: button out, then minus key`, `tree ${steps.at(-1).tree.toFixed(0)} ${a.tree.toFixed(0)} ${b.tree.toFixed(0)}`)
    m = await press(page, '0')
    say(m.view === 'fit' && fits(m) && m.zoom === fit.zoom, `${t}: 0 key goes back to fit`, show(m))
    m = await press(page, '-')
    say(m.tree < fit.tree && fits(m), `${t}: minus from fit goes smaller, his choice`, `text ${fit.text} to ${m.text}px`)
    m = await click(page, 'oc-zoom-fit')
    say(m.view === 'fit' && fits(m), `${t}: Fit button`, show(m))

    // Wheel: plain does nothing, Ctrl and Cmd zoom, and the page itself is not zoomed.
    const p = await page.evaluate(() => { const r = document.querySelector('[data-node=p0]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })
    await page.mouse.move(p.x, p.y)
    await page.mouse.wheel(0, -200); await settle(page)
    m = await state(page)
    say(m.view === 'fit', `${t}: plain wheel does not zoom`, m.view)
    for (const mod of ['Control', 'Meta']) {
      await page.keyboard.down(mod)
      await page.mouse.wheel(0, -200); await page.waitForTimeout(80); await settle(page)
      const inn = await state(page)
      const under = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-node]')?.dataset.node ?? null, p)
      await page.mouse.wheel(0, 200); await page.waitForTimeout(80); await settle(page)
      const outt = await state(page)
      await page.keyboard.up(mod)
      const dpr = await page.evaluate(() => devicePixelRatio)
      say(inn.tree > fit.tree && inn.text >= 11 && outt.tree < inn.tree && dpr === 1, `${t}: ${mod} + wheel`, `tree ${fit.tree.toFixed(0)} in ${inn.tree.toFixed(0)} out ${outt.tree.toFixed(0)}  text ${inn.text}px  under pointer ${under}`)
      await press(page, '0')
    }

    // Keys belong to a field while typing in one.
    const quiet = []
    for (const tag of ['input', 'textarea', 'div']) {
      await page.evaluate((k) => {
        const el = document.createElement(k)
        el.id = 'typing'
        if (k === 'div') { el.contentEditable = 'true'; el.style.minHeight = '20px' }
        el.style.position = 'fixed'; el.style.top = '0'
        document.body.append(el); el.focus()
      }, tag)
      await page.keyboard.type('+-0+')
      await settle(page)
      quiet.push([tag, (await state(page)).view, await page.evaluate(() => { const e = document.getElementById('typing'); const v = e.value ?? e.textContent; e.remove(); return v })])
    }
    await page.focus('[data-testid=run-picker]'); await page.keyboard.press('+'); await settle(page)
    quiet.push(['select', (await state(page)).view, ''])
    say(quiet.every(([k, v, typed]) => v === 'fit' && (k === 'select' || typed === '+-0+')), `${t}: keys do nothing while typing`, JSON.stringify(quiet))
    say(!errors.length && !banned.length, `${t}: no page errors, no write`, JSON.stringify([...errors, ...banned]).slice(0, 300))
  } finally { await ctx.close() }
})

for (const n of [13, 40]) tasks.push(async () => {
  const { ctx, page, errors, banned } = await open({ n, width: 1280, height: 800 })
  try {
    const side = () => page.evaluate(() => document.querySelector('#app-side').getBoundingClientRect().width)
    const before = { ...(await state(page)), side: await side() }
    for (let i = 0; i < 12 && !(await page.evaluate(() => document.activeElement?.dataset?.testid === 'nav-hide')); i++) await page.keyboard.press('Tab')
    await page.keyboard.press('Enter'); await settle(page)
    const hid = { ...(await state(page)), side: await side(), focus: await page.evaluate(() => document.activeElement?.dataset?.testid) }
    // 13 people here are limited by the height, so the width only recentres them; 40 are limited by the width and must grow.
    const grew = n === 40 ? hid.tree > before.tree * 1.2 : hid.tree >= before.tree - 1
    say(before.side === 264 && hid.side === 0 && hid.cw > before.cw && hid.ch === before.ch && grew && fits(hid) && hid.focus === 'nav-show', `nav ${n} people: Tab then Enter hides it and the chart reflows`, `side ${before.side} to ${hid.side}  box ${before.cw} to ${hid.cw}  tree ${before.tree.toFixed(0)} to ${hid.tree.toFixed(0)}  focus ${hid.focus}`)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForFunction((want) => document.querySelectorAll('[data-node]').length === want, n + 1); await settle(page)
    const again = { ...(await state(page)), side: await side() }
    say(again.side === 0 && fits(again), `nav ${n} people: still hidden after a reload`, `side ${again.side}  ${show(again)}`)
    await page.focus('[data-testid=nav-show]'); await page.keyboard.press('Space'); await settle(page)
    const back = { ...(await state(page)), side: await side(), focus: await page.evaluate(() => document.activeElement?.dataset?.testid) }
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForFunction((want) => document.querySelectorAll('[data-node]').length === want, n + 1); await settle(page)
    say(back.side === 264 && back.focus === 'nav-hide' && (await side()) === 264 && fits(back), `nav ${n} people: Space shows it, and a reload keeps it shown`, `side ${back.side} then ${await side()}  focus ${back.focus}`)
    say(!errors.length && !banned.length, `nav ${n} people: no page errors, no write`, JSON.stringify([...errors, ...banned]).slice(0, 300))
  } finally { await ctx.close() }
})

// Escalated in greyscale: the page is drawn with no hue at all, then the two cards must
// still differ by border width and by the word (full) or the label (compact), and the
// border must really be painted: its grey is read from the pixels.
for (const n of [6, 13, 40]) tasks.push(async () => {
  const { ctx, page } = await open({ n, width: 1440, height: 900 })
  try {
    if (n === 6) await page.click('[data-testid=oc-zoom-fit]')
    for (const zoomed of n === 6 ? [false, true] : [false]) {
      if (zoomed) { for (let i = 0; i < 8 && (await state(page)).mode !== 'full'; i++) await press(page, '+') }
      await page.addStyleTag({ content: 'html{filter:grayscale(1)!important}' })
      const look = async (sel) => {
        await page.locator(sel).first().scrollIntoViewIfNeeded()
        const info = await page.evaluate((s) => {
          const e = document.querySelector(s); const r = e.getBoundingClientRect()
          return { x: r.x, y: r.y, w: r.width, h: r.height, k: r.width / e.offsetWidth, border: parseFloat(getComputedStyle(e).borderTopWidth), word: e.querySelector('.ch-pill')?.textContent ?? null, label: e.querySelector('.ch-dot-only')?.getAttribute('aria-label') ?? null }
        }, sel)
        // The darkest grey on a line crossing the left edge, half way down the card.
        const buf = await page.screenshot({ clip: { x: Math.max(0, info.x - 4), y: info.y + info.h / 2, width: 8, height: 1 } })
        const px = await page.evaluate(async (b64) => {
          const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode()
          const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
          const g = c.getContext('2d'); g.drawImage(img, 0, 0)
          const d = g.getImageData(0, 0, img.width, 1).data
          const out = []; for (let i = 0; i < d.length; i += 4) out.push([d[i], d[i + 1], d[i + 2]])
          return out
        }, buf.toString('base64'))
        const grey = px.every(([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b) <= 2)
        return { ...info, grey, dark: px.filter(([r]) => r < 170).length, least: Math.min(...px.map(([r]) => r)) }
      }
      const esc = await look('[data-tone=escalate]')
      const nor = await look('[data-tone=active]')
      const mode = (await state(page)).mode
      const told = mode === 'full' ? esc.word === 'Escalated' && nor.word === 'Active' : esc.label === 'Escalated' && nor.label === 'Active'
      say(esc.grey && nor.grey && esc.border > nor.border && told && esc.dark >= 1 && nor.dark === 0, `greyscale ${n} people, ${mode} card`,
        `border ${esc.border}px against ${nor.border}px  ${mode === 'full' ? `word ${esc.word} / ${nor.word}` : `label ${esc.label} / ${nor.label}`}  dark edge pixels ${esc.dark} against ${nor.dark} (darkest ${esc.least} / ${nor.least})`)
      await shot(page, `grey-${n}-${mode}`)
    }
  } finally { await ctx.close() }
})

const only = process.env.ONLY ? Number(process.env.ONLY) : tasks.length
const queue = tasks.slice(0, only)
await Promise.all([1, 2, 3, 4].map(async () => { while (queue.length) { try { await queue.shift()() } catch (e) { say(false, 'case crashed', String(e).slice(0, 400)) } } }))
await browser.close()
console.log(failed ? `${failed} FAILED` : 'ALL PASS')
process.exit(failed ? 1 : 0)
