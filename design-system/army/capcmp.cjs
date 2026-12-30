const { chromium } = require('/Users/rafiulislam/Work/n8n/mahbub1webdev/umnotho/node_modules/playwright');
const { execSync } = require('child_process');
const W = { allowed:'Allowed', approval:'Approval', refused:'Refused', 'n/a':'n/a' };
(async () => {
  const b = await chromium.launch({ headless: true });
  const pg = await b.newPage({ viewport:{width:1920,height:1080} });
  let total=0, bad=0;
  for (const role of [null,'commander','manager','tech-head','staff','qa']) for (const ceil of ['none','read-only']) {
    const cli = JSON.parse(execSync(`node /Users/rafiulislam/Work/n8n/army/bin/army.mjs matrix ${role?'--role '+role:''} --ceiling ${ceil}`).toString());
    const q = new URLSearchParams(); if (role) q.set('role',role); q.set('ceiling',ceil);
    await pg.goto('http://localhost:7777/capabilities?'+q, { waitUntil:'domcontentloaded', timeout:180000 });
    await pg.waitForSelector('[data-testid^="cap-cell-"]', { timeout:120000 });
    const page = await pg.$$eval('[data-testid^="cap-cell-"]', els => els.map(e => [e.dataset.testid, e.textContent.trim()]));
    const map = Object.fromEntries(page);
    let n=0, d=[];
    for (const [cap, v] of Object.entries(cli.capabilities)) for (const [sc, cell] of Object.entries(v.cells)) {
      n++; const got = map[`cap-cell-${cap}-${sc}`];
      if (!got || !got.startsWith(W[cell])) d.push(`${cap}/${sc}: cli=${cell} page=${got}`);
    }
    total+=n; bad+=d.length;
    console.log(`${role||'base'} x ${ceil}: ${n} cells, page cells ${page.length}, mismatch ${d.length}`); d.slice(0,4).forEach(x=>console.log('   ',x));
  }
  console.log('TOTAL', total, 'mismatch', bad);
  await b.close();
})();
