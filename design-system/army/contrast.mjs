const hex = h => { h=h.replace('#',''); if(h.length===3) h=[...h].map(c=>c+c).join(''); return [0,2,4].map(i=>parseInt(h.slice(i,i+2),16)); };
const lin = c => { c/=255; return c<=0.03928? c/12.92 : ((c+0.055)/1.055)**2.4; };
const L = rgb => 0.2126*lin(rgb[0])+0.7152*lin(rgb[1])+0.0722*lin(rgb[2]);
const blend = (rgba, bg) => rgba.slice(0,3).map((c,i)=>Math.round(c*rgba[3]+bg[i]*(1-rgba[3])));
const ratio = (a,b) => { const x=L(a), y=L(b); return ((Math.max(x,y)+0.05)/(Math.min(x,y)+0.05)).toFixed(2); };
const grounds = { paper:'#ffffff', tint:'#f6f3ff', warm:'#efe9fd', dark:'#101010' };
const fgs = { ink:'#110229', muted:'#52525b', brand:'#5b0dd5', 'brand-deep':'#3d0a8f', 'brand-bright':'#b69cff', ok:'#047857', 'warn(proposed b45309)':'#b45309', 'fail(proposed b91c1c)':'#b91c1c', 'dark-fg':'#eceff3' };
const rgbaF = { 'ink-80':[20,20,22,.8], 'ink-70':[20,20,22,.7], 'ink-45':[20,20,22,.62] };
for (const [gn,g] of Object.entries(grounds)) {
  const row=[];
  for (const [fn,f] of Object.entries(fgs)) row.push(`${fn} ${ratio(hex(f),hex(g))}`);
  for (const [fn,f] of Object.entries(rgbaF)) row.push(`${fn} ${ratio(blend(f,hex(g)),hex(g))}`);
  console.log(gn.padEnd(6), row.join(' | '));
}
console.log('paper on ink (dark CTA):', ratio(hex('#ffffff'),hex('#110229')));
