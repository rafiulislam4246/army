const { chromium } = require('/Users/rafiulislam/Work/n8n/mahbub1webdev/umnotho/node_modules/playwright');
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport:{width:1920,height:1080} });
  await pg.goto('http://localhost:7777/wall?run=2026-12-28-army-command-center-complete-it', { waitUntil:'load', timeout:120000 });
  await pg.waitForTimeout(9000);
  const r = await pg.evaluate(() => {
    const parse = s => { const m = s.match(/rgba?\(([^)]+)\)/); if(!m) return null; const p=m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return [p[0],p[1],p[2],p[3]===undefined?1:p[3]]; };
    const lin = c => { c/=255; return c<=0.03928?c/12.92:((c+0.055)/1.055)**2.4; };
    const L = c => 0.2126*lin(c[0])+0.7152*lin(c[1])+0.0722*lin(c[2]);
    const out=[]; let n=0;
    for (const t of document.querySelectorAll('svg text')) {
      if (!t.textContent.trim()) continue; n++;
      const cs=getComputedStyle(t); const f=parse(cs.fill); if(!f) continue;
      let op=f[3]; for (let e=t;e&&e.tagName!=='BODY';e=e.parentElement) op*=parseFloat(getComputedStyle(e).opacity);
      const bg=[255,255,255]; const fg=f.slice(0,3).map((v,i)=>v*op+bg[i]*(1-op));
      const ratio=(Math.max(L(fg),L(bg))+0.05)/(Math.min(L(fg),L(bg))+0.05);
      if (ratio<4.5) out.push(ratio.toFixed(2)+' '+t.textContent.trim().slice(0,30)+' op='+op.toFixed(2)+' fs='+cs.fontSize);
    }
    return {n,out};
  });
  console.log('svg texts', r.n, 'below 4.5 (on white, incl. ancestor opacity):', r.out.length); r.out.slice(0,20).forEach(x=>console.log('  ',x));
  await b.close();
})();
