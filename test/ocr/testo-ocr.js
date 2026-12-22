// Testi i leximit të faturave të skanuara në app-in e instaluar (lidhet me portin e korrigjimit 9333)
const { chromium } = require('playwright-core');
const path = require('path');
(async () => {
  const shot = process.argv[2] || 'ocr.png';
  const b = await chromium.connectOverCDP('http://127.0.0.1:9333');
  let pg; for (let i = 0; i < 60 && !pg; i++) { for (const c of b.contexts()) for (const p of c.pages()) if (p.url().startsWith('file:')) pg = p; if (!pg) await new Promise(r => setTimeout(r, 500)); }
  pg.on('dialog', d => d.accept()); pg.on('pageerror', e => console.log('ERR', e.message));
  await pg.waitForTimeout(1500);
  await pg.click('#bNew2'); await pg.click('[data-t=tFat]');
  await pg.setInputFiles('#fInv', path.join(__dirname, 'fature-e-skanuar-test.pdf'));
  let ok = false;
  for (let i = 0; i < 180; i++) { await pg.waitForTimeout(1000); if (await pg.$('#invPrev [data-pa]')) { ok = true; break; } const e = await pg.$('#invPrev .msg.e'); if (e) { console.log('MESAZH:', await e.textContent()); break; } }
  await pg.screenshot({ path: shot });
  if (!ok) { console.log('GABIM: nuk u lexua asnjë rresht'); process.exit(1); }
  const rows = await pg.$$eval('#invPrev tbody tr', trs => trs.map(tr => [...tr.querySelectorAll('input.w,input.n,select')].map(i => i.value).join(' | ')));
  rows.forEach(r => console.log('RRESHT', r));
  const nr = await pg.$eval('[data-pn]', i => i.value);
  console.log('NR', nr);
  const exp = [['20.52', '5', 'M2'], ['129.6', '8.5', 'M2'], ['2', '150', 'COPË'], ['4', '69.99', 'COPË']];
  const good = exp.filter(([q, p, u]) => rows.some(r => r.includes('| ' + q + ' | ' + u + ' | ' + p)));
  console.log('Rreshta të sakta:', good.length, 'nga', exp.length);
  await b.close();
  process.exit(good.length === exp.length ? 0 : 1);
})();
