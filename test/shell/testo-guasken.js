// Testi i guaskës në app-in e instaluar (lidhet me portin e korrigjimit 9333). Të gjitha të dhënat janë të shpikura.
//   node testo-guasken.js vjeter <dosja OneDrive> <versioni i ri>   përditësimi nga versioni i mëparshëm me "Rihap tani"
//   node testo-guasken.js ri <dosja OneDrive> <main.js>             ruajtja, fshirja, kthimi dhe kopjimi i dosjes te guaska e re
const { chromium } = require('playwright-core');
const fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const [, , mode, od, arg] = process.argv;
const kd = path.join(od, 'KostoImport'), reg = path.join(kd, 'deklarata'), bin = path.join(kd, 'te_fshira');
const PDF = path.join(__dirname, '..', 'ocr', 'fature-e-skanuar-test.pdf'), WIN = process.platform === 'win32';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0;
const ok = (n, c, d) => { if (!c) bad++; console.log((c ? 'OK    ' : 'GABIM ') + n + (c ? '' : '  ' + JSON.stringify(d === undefined ? c : d))); };
const until = async (f, ms = 20000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(250)) { try { const v = await f(); if (v) return v; } catch (e) { /* ende jo */ } } return null; };
const json = k => JSON.parse(fs.readFileSync(path.join(reg, k + '.json'), 'utf8'));
const has = (d, re) => fs.existsSync(d) ? fs.readdirSync(d).filter(f => re.test(f)).length : 0;

const said = []; let br = null;
async function connect() {
  const pg = await until(async () => {
    br = await chromium.connectOverCDP('http://127.0.0.1:9333', { timeout: 5000 });
    for (const c of br.contexts()) for (const p of c.pages()) if (p.url().startsWith('file:') && await p.evaluate(() => typeof S === 'object' && !!document.getElementById('verInfo').textContent)) return p;
    await br.close(); return null;
  }, 60000);
  if (!pg) throw new Error('app-i nuk u gjet te porti 9333');
  pg.on('dialog', d => { said.push(d.message()); d.accept(); }); pg.on('pageerror', e => ok('gabim skripti', false, e.message)); pg.setDefaultTimeout(15000);
  return pg;
}
// deklaratë e shpikur me dy fatura
const make = (pg, key, nr) => pg.evaluate(([key, nr]) => {
  S = Object.assign(blank(), { key, kursi: 100, decl: { header: { id: '26AL0' + nr, nr, data: '05/12/2026', monedha: 'EUR', totalFature: 300, kursi: 100, detajeVlere: 1000, eksportuesit: ['PROVA UNO SRL'] }, items: [], totals: {}, paid: { rreshta: [] } },
    groups: [{ name: 'PROVA UNO SRL', inv: '10', lines: [{ prod: 'P-10001 PLLAKE PROVE', qty: 10, price: 20, um: 'M2' }, { prod: 'P-10002 LAVAMAN PROVE', qty: 1, price: 100, um: 'COPË' }] }] });
  save(); renderAll();
}, [key, nr]);
const open = async (pg, act, k) => { await pg.click('[data-t=tReg]'); await sleep(600); for (const g of await pg.$$eval('tr.mgrp', a => a.filter(e => /▸/.test(e.textContent)).map(e => e.dataset.mg))) { await pg.click(`tr.mgrp[data-mg="${g}"]`); await sleep(400); } await pg.click(act === 'del' ? `[data-rdel="${k}"]` : `[data-act="${act}"][data-k="${k}"]`); await sleep(1200); };
// mban një skedar të zënë, si OneDrive ose antivirusi (vetëm në Windows)
async function lock(file) {
  const p = spawn('powershell', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${file}','Open','Read','None');Write-Output 'zene';[Console]::In.ReadLine()|Out-Null;$f.Close()`]);
  await new Promise((r, x) => { p.stdout.once('data', r); p.once('exit', () => x(new Error('skedari nuk u bllokua'))); });
  return () => new Promise(r => { p.removeAllListeners('exit'); p.once('exit', r); p.stdin.write('\n'); p.stdin.end(); });
}

async function vjeter() {
  let pg = await connect(); const v0 = await pg.textContent('#verInfo'); console.log('       versioni i mëparshëm: ' + v0);
  await make(pg, 'Dprova1', '7001'); ok('versioni i mëparshëm e ruajti deklaratën', await until(() => fs.existsSync(path.join(reg, 'Dprova1.json'))));
  if (v0 === 'v' + arg) { console.log('       lidhja publike ka të njëjtin version, nuk ka çfarë të përditësohet'); return; }
  const before = await pg.evaluate(() => JSON.stringify(compute().lines));
  ok('njoftimi i përditësimit', await until(async () => (await pg.textContent('#updBar')).includes('v' + arg), 90000), await pg.textContent('#updBar')); console.log('       ' + (await pg.innerText('#updBar')).replace(/\s*\n\s*/g, ' | '));
  await pg.click('#bRel').catch(() => {}); await br.close().catch(() => {}); await sleep(5000);
  pg = await connect(); ok('"Rihap tani" hapi versionin e ri', await pg.textContent('#verInfo') === 'v' + arg, await pg.textContent('#verInfo'));
  await open(pg, 'edit', 'Dprova1'); ok('shifrat e deklaratës mbetën njësoj', await pg.evaluate(() => JSON.stringify(compute().lines)) === before);
  ok('del njoftimi për instaluesin', await until(async () => /Instalo një herë/.test(await pg.textContent('#updBar')), 8000), await pg.textContent('#updBar'));
}

async function ri() {
  const pg = await connect(); const inf = await pg.evaluate(() => window.kosto.info()); console.log('       ' + JSON.stringify(inf));
  ok('dosja e të dhënave te OneDrive', path.resolve(inf.dataDir) === path.resolve(kd), inf.dataDir); ok('nuk del njoftimi për instaluesin', !/Instalo një herë/.test(await pg.textContent('#updBar')));
  if (fs.existsSync(path.join(reg, 'Dprova1.json'))) { await open(pg, 'edit', 'Dprova1'); ok('deklarata e versionit të mëparshëm hapet', await pg.evaluate(() => S.key + ' ' + compute().lines.length) === 'Dprova1 2'); }
  // ruajtja dhe PDF-ja origjinale
  await make(pg, 'Dprova2', '7002'); await pg.evaluate(async b => { await window.kosto.savePdf(S.key, Uint8Array.from(atob(b), c => c.charCodeAt(0))); S.hasPdf = true; save(); }, fs.readFileSync(PDF).toString('base64'));
  ok('deklarata dhe PDF-ja u ruajtën', await until(() => json('Dprova2').hasPdf && fs.existsSync(path.join(reg, 'pdf', 'Dprova2.pdf'))));
  if (WIN) {
    let free = await lock(path.join(reg, 'Dprova2.json')); await pg.evaluate(() => { S.groups[0].lines[0].price = 21; save(); });
    ok('skedar i zënë: del shiriti i kuq', await until(() => pg.isVisible('#saveBar'), 12000)); console.log('       ' + (await pg.innerText('#saveBar')).replace(/\s*\n\s*/g, ' | ')); ok('skedar i zënë: versioni i ruajtur nuk prishet', await (async () => { await free(); return json('Dprova2').groups[0].lines[0].price; })() === 20);
    ok('ruhet vetë sapo lirohet', await until(async () => json('Dprova2').groups[0].lines[0].price === 21 && !await pg.isVisible('#saveBar'), 12000));
    free = await lock(path.join(reg, 'pdf', 'Dprova2.pdf')); await open(pg, 'del', 'Dprova2'); await free(); const m = said[said.length - 1] || ''; console.log('       ' + m);
    ok('PDF e zënë: asgjë nuk fshihet', /nuk u fshi dot/.test(m) && fs.existsSync(path.join(reg, 'Dprova2.json')) && fs.existsSync(path.join(reg, 'pdf', 'Dprova2.pdf')) && has(bin, /^Dprova2/) === 0, [m, has(bin, /./)]);
  }
  await open(pg, 'del', 'Dprova2'); ok('fshirja i çon të dyja te te_fshira', !fs.existsSync(path.join(reg, 'Dprova2.json')) && !fs.existsSync(path.join(reg, 'pdf', 'Dprova2.pdf')) && has(bin, /^Dprova2_\d+\.(json|pdf)$/) === 2, fs.existsSync(bin) && fs.readdirSync(bin));
  await pg.click('#bTrash'); await pg.click('[data-tr^="Dprova2_"]'); ok('kthimi i sjell të dyja', await until(() => json('Dprova2').groups.length === 1 && fs.readFileSync(path.join(reg, 'pdf', 'Dprova2.pdf')).equals(fs.readFileSync(PDF)) && has(bin, /^Dprova2/) === 0), fs.readdirSync(bin));
  await open(pg, 'orig', 'Dprova2'); ok('PDF-ja origjinale hapet pas kthimit', await until(() => pg.isVisible('.ovp'))); await pg.click('#ovX');
  const u = await pg.evaluate(() => window.kosto.checkUpdate()); ok('kontrolli i përditësimit kthen përgjigje', u && ['latest', 'ready'].includes(u.status), u);
  // ndryshimi i dosjes: kodi i kopjimit nga main.js i instaluar
  const src = fs.readFileSync(arg, 'utf8').match(/async function copyData[\s\S]*?\n}\r?\n/)[0]; const copyData = new Function('fs', 'path', src + 'return copyData;')(fs, path);
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'kosto-')), A = path.join(t, 'a'), B = path.join(t, 'b'); const put = (d, f, x, dt = 0) => { const p = path.join(d, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, x); const s = Date.now() / 1000 + dt; fs.utimesSync(p, s, s); }; const get = (d, f) => fs.readFileSync(path.join(d, f), 'utf8');
  put(A, 'deklarata/x.json', 'x-A'); put(A, 'deklarata/pdf/x.pdf', 'pdf'); put(A, 'te_fshira/z_1700000000000.json', 'z'); put(A, 'deklarata/y.json', 'y-A'); put(B, 'deklarata/x.json', 'x-B', -3600); put(B, 'deklarata/y.json', 'y-B', 3600);
  const seen = new Map(); await copyData(A, B, seen); await copyData(A, B, seen); const old = fs.readdirSync(path.join(B, 'te_fshira')).filter(f => /^[xy]_/.test(f)).map(f => get(B, 'te_fshira/' + f)).sort();
  ok('dosja e re: PDF-të kopjohen, mbetet versioni më i ri, tjetri ruhet', [get(B, 'deklarata/x.json'), get(B, 'deklarata/y.json'), get(B, 'deklarata/pdf/x.pdf'), get(B, 'te_fshira/z_1700000000000.json'), old].join() === 'x-A,y-B,pdf,z,x-B,y-A', old); fs.rmSync(t, { recursive: true });
}

({ vjeter, ri })[mode]().catch(e => ok('testi u ndërpre', false, String(e.stack).slice(0, 500))).finally(async () => { if (br) await br.close().catch(() => {}); process.exit(bad ? 1 : 0); });
