// Kosto Importi – guaska e app-it për PC (Electron)
const { app, BrowserWindow, ipcMain, shell, dialog, Menu, net } = require('electron');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const SHELL_VERSION = '1.2.8';
const UPDATE_URL = process.env.KOSTO_UPDATE_URL || 'https://raw.githubusercontent.com/enidkraja91-ux/kosto-import/main/update';

const FIRST = app.requestSingleInstanceLock(); // vetëm një dritare e app-it njëkohësisht
if (!FIRST) app.quit();
let win = null;
const userData = () => app.getPath('userData');
const cfgPath = () => path.join(userData(), 'config.json');
function readJSON(p, d) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return d; } }
function writeAtomic(p, data) { fs.mkdirSync(path.dirname(p), { recursive: true }); const t = p + '.tmp'; fs.writeFileSync(t, data); fs.renameSync(t, p); }
function cmpVer(a, b) { const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const x = pa[i] || 0, y = pb[i] || 0; if (x !== y) return x - y; } return 0; }

// ---- dosja e të dhënave: OneDrive\KostoImport (ose dosja e zgjedhur) ----
function oneDrive() { return [process.env.OneDrive, process.env.OneDriveConsumer, process.env.OneDriveCommercial].find(d => d && fs.existsSync(d)) || null; }
let DIR = null;
const dataDir = () => DIR;
function setDir(d, chosen) { const c = readJSON(cfgPath(), {}); if (chosen || c.lastDir !== d) { if (chosen) c.dataDir = d; c.lastDir = d; writeAtomic(cfgPath(), JSON.stringify(c, null, 1)); } DIR = d; }
function needDir() { if (!fs.existsSync(dataDir())) throw new Error('dosja e të dhënave nuk gjendet (' + dataDir() + ')'); }
async function pickFolder(def) {
  const r = await dialog.showOpenDialog(...[win, { title: 'Zgjidh dosjen ku ruhen deklaratat', properties: ['openDirectory', 'createDirectory'], defaultPath: def }].filter(Boolean));
  if (r.canceled || !r.filePaths[0]) return null;
  const d = r.filePaths[0]; return path.basename(d).toLowerCase() === 'deklarata' ? path.dirname(d) : d; // u zgjodh nëndosja e deklaratave
}
// Te nisja: dosja e përdorur herën e fundit. Kur ajo ose OneDrive mungon, pyetet përdoruesi; app-i nuk kalon kurrë vetë te një dosje tjetër.
async function openDataDir() {
  for (;;) {
    const c = readJSON(cfgPath(), {}), last = c.dataDir || c.lastDir, od = oneDrive(), docs = path.join(app.getPath('documents'), 'KostoImport');
    if (last && fs.existsSync(last)) { setDir(last); return true; }
    if (!last && od) { const d = path.join(od, 'KostoImport'); fs.mkdirSync(d, { recursive: true }); setDir(d); return true; }
    const btn = last ? ['Provo përsëri', 'Zgjidh dosjen…', 'Mbyll app-in'] : ['Provo përsëri', 'Zgjidh dosjen…', 'Përdor Documents', 'Mbyll app-in'];
    const { response } = await dialog.showMessageBox({ type: 'warning', title: 'Kosto Importi', noLink: true, defaultId: 0, cancelId: btn.length - 1, buttons: btn,
      message: od ? 'Dosja e deklaratave nuk gjendet' : 'OneDrive nuk gjendet',
      detail: (last ? 'Deklaratat ruhen te:\n' + last + '\n\n' : '') + (od ? 'Dosja mund të jetë zhvendosur ose fshirë.' : 'OneDrive nuk është i hapur ose nuk është lidhur në këtë kompjuter.') + (last ? ' Deklaratat nuk janë prekur nga app-i.' : ' Zgjidh ku të ruhen deklaratat.') });
    if (btn[response] === 'Mbyll app-in') return false;
    if (btn[response] === 'Përdor Documents') { fs.mkdirSync(docs, { recursive: true }); setDir(docs); return true; }
    if (btn[response] === 'Zgjidh dosjen…') { const d = await pickFolder(od || app.getPath('documents')); if (d) { setDir(d, true); return true; } }
  }
}
const regDir = () => path.join(dataDir(), 'deklarata');
const okKey = k => /^[A-Za-z0-9_-]{1,64}$/.test(k);

// ---- UI: versioni i përditësuar (userData\ui) ose ai brenda app-it ----
const uiDir = () => path.join(userData(), 'ui');
function bundledUi() { return { file: path.join(__dirname, 'ui', 'index.html'), version: readJSON(path.join(__dirname, 'ui', 'version.json'), { version: '0.0.0' }).version }; }
function currentUi() {
  const b = bundledUi(); const v = readJSON(path.join(uiDir(), 'version.json'), null);
  if (v && fs.existsSync(path.join(uiDir(), 'index.html')) && cmpVer(v.version, b.version) > 0 && cmpVer(v.minShell || '0.0.0', SHELL_VERSION) <= 0)
    return { file: path.join(uiDir(), 'index.html'), version: v.version };
  return b;
}
let loaded = null;

function createWindow() {
  loaded = currentUi();
  win = new BrowserWindow({ width: 1500, height: 950, show: false, title: 'Kosto Importi', autoHideMenuBar: true, icon: path.join(__dirname, 'kosto.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) e.preventDefault(); });
  win.loadFile(loaded.file);
  win.webContents.on('did-finish-load', () => setTimeout(checkUpdate, 3000));
}
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(async () => { if (!FIRST) return; if (!await openDataDir()) { app.quit(); return; } createWindow(); setInterval(checkUpdate, 2 * 3600 * 1000); });
app.on('window-all-closed', () => app.quit());

// ---- regjistri i deklaratave ----
ipcMain.handle('reg:list', () => {
  needDir(); const d = regDir(); if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter(f => f.endsWith('.json')).map(f => {
    const p = path.join(d, f); try { return { key: f.slice(0, -5), mtime: fs.statSync(p).mtimeMs, data: JSON.parse(fs.readFileSync(p, 'utf8')) }; } catch (e) { return null; }
  }).filter(Boolean);
});
ipcMain.handle('reg:load', (e, k) => { if (!okKey(k)) return null; return readJSON(path.join(regDir(), k + '.json'), null); });
ipcMain.handle('reg:save', (e, k, json) => { if (!okKey(k) || typeof json !== 'string') return false; needDir(); JSON.parse(json); writeAtomic(path.join(regDir(), k + '.json'), json); return true; });
// ---- PDF-ja origjinale e deklaratës (dosja deklarata\pdf) ----
const pdfPath = k => path.join(regDir(), 'pdf', k + '.pdf');
// ---- të fshirat: te_fshira\<key>_<koha>.json bashkë me PDF-në origjinale; mund të kthehen ----
const binDir = () => path.join(dataDir(), 'te_fshira');
function moveAll(pairs) { const done = []; // JSON dhe PDF lëvizin bashkë, ose asnjëri
  try { for (const [x, y] of pairs) if (fs.existsSync(x)) { fs.mkdirSync(path.dirname(y), { recursive: true }); fs.renameSync(x, y); done.push([x, y]); } }
  catch (e) { for (const [x, y] of done) try { fs.renameSync(y, x); } catch (e2) { console.log(e2.message); } throw e; } }
ipcMain.handle('reg:del', (e, k) => { if (!okKey(k)) return false; const p = path.join(regDir(), k + '.json'); if (!fs.existsSync(p)) return false;
  const t = path.join(binDir(), k + '_' + Date.now()); moveAll([[pdfPath(k), t + '.pdf'], [p, t + '.json']]); return true; });
const TRASH_RE = /^([A-Za-z0-9][A-Za-z0-9_-]{0,63})_(\d{12,})$/;
ipcMain.handle('trash:list', () => { const d = binDir(); if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter(f => f.endsWith('.json')).map(f => { const m = f.slice(0, -5).match(TRASH_RE); const x = m && readJSON(path.join(d, f), null);
    return x && Array.isArray(x.groups) ? { file: f.slice(0, -5), t: +m[2], data: x, old: fs.existsSync(path.join(regDir(), m[1] + '.json')) } : null; }).filter(Boolean); });
ipcMain.handle('trash:restore', (e, f) => { const m = String(f).match(TRASH_RE); if (!m) return null; const t = path.join(binDir(), f); const x = JSON.parse(fs.readFileSync(t + '.json', 'utf8'));
  // kur deklarata është edhe te regjistri, e kthyera merr çelës të ri (kopje më vete)
  const p = k => path.join(regDir(), k + '.json'); const k = fs.existsSync(p(m[1])) ? 'D' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex') : m[1];
  moveAll([[t + '.pdf', pdfPath(k)]]); x.key = k; x.hasPdf = fs.existsSync(pdfPath(k));
  try { writeAtomic(p(k), JSON.stringify(x)); } catch (err) { moveAll([[pdfPath(k), t + '.pdf']]); throw err; }
  try { fs.unlinkSync(t + '.json'); } catch (err) { console.log(err.message); } return k; }); // deklarata u kthye edhe kur kopja te te_fshira është e zënë
// kopjon versionin e tanishëm te te_fshira para se të zëvendësohet (PDF-ja mbetet te regjistri)
ipcMain.handle('trash:copy', (e, k) => { if (!okKey(k)) return false; const p = path.join(regDir(), k + '.json'); if (!fs.existsSync(p)) return false;
  fs.mkdirSync(binDir(), { recursive: true }); fs.copyFileSync(p, path.join(binDir(), k + '_' + Date.now() + '.json')); return true; });
ipcMain.handle('pdf:save', (e, k, bytes) => { if (!okKey(k) || !bytes) return false; needDir(); writeAtomic(pdfPath(k), Buffer.from(bytes)); return true; });
ipcMain.handle('pdf:load', (e, k) => { if (!okKey(k) || !fs.existsSync(pdfPath(k))) return null; return new Uint8Array(fs.readFileSync(pdfPath(k))); });
ipcMain.handle('pdf:has', (e, k) => okKey(k) && fs.existsSync(pdfPath(k)));
// ---- OCR (lexim i faturave të skanuara), skedarët brenda app-it ----
const OCR_FILES = ['worker.min.js', 'tesseract-core-simd-lstm.wasm.js', 'eng.traineddata.gz', 'ita.traineddata.gz'];
ipcMain.handle('ocr:asset', (e, n) => { if (!OCR_FILES.includes(n)) return null; return new Uint8Array(fs.readFileSync(path.join(__dirname, 'ocr', n))); });
ipcMain.handle('app:info', () => ({ version: loaded ? loaded.version : '?', shell: SHELL_VERSION, dataDir: dataDir() }));
ipcMain.handle('app:relaunch', () => { app.relaunch(); app.exit(0); });
ipcMain.handle('app:openData', () => { fs.mkdirSync(regDir(), { recursive: true }); return shell.openPath(dataDir()); });
ipcMain.handle('app:chooseData', async () => {
  const nd = await pickFolder(dataDir()), od = dataDir(); if (!nd || path.resolve(nd) === path.resolve(od)) return null;
  if (path.resolve(nd).startsWith(path.resolve(od) + path.sep)) throw new Error('zgjidh një dosje jashtë dosjes së tanishme');
  const seen = new Map(); await copyData(od, nd, seen); await copyData(od, nd, seen); // kalimi i dytë merr vetëm çfarë ndryshoi gjatë kopjimit
  setDir(nd, true); return nd; // dosja ndërrohet vetëm kur kopjimi ka mbaruar pa gabim
});
// kopjon deklaratat, PDF-të dhe të fshirat; kur skedari është në të dyja dosjet me përmbajtje tjetër, mbetet më i riu dhe tjetri kalon te te_fshira
async function copyData(od, nd, seen) {
  const F = fs.promises, files = [];
  const walk = async rel => { const d = path.join(od, rel); if (!fs.existsSync(d)) return;
    for (const x of await F.readdir(d, { withFileTypes: true })) { const r = path.join(rel, x.name); if (x.isDirectory()) await walk(r); else if (x.isFile() && !x.name.endsWith('.tmp')) files.push(r); } };
  await walk('deklarata'); await walk('te_fshira');
  const copy = async (a, b) => { const st = await F.stat(a), t = b + '.tmp'; await F.mkdir(path.dirname(b), { recursive: true }); await F.copyFile(a, t); await F.utimes(t, st.atime, st.mtime);
    if ((await F.stat(t)).size !== st.size) throw new Error(path.basename(a) + ': kopje e paplotë'); await F.rename(t, b); };
  for (const r of files) { const a = path.join(od, r), b = path.join(nd, r), sa = await F.stat(a);
    if (seen.get(r) === sa.mtimeMs) continue; seen.set(r, sa.mtimeMs);
    if (fs.existsSync(b)) { const sb = await F.stat(b);
      if (sa.size === sb.size && (await F.readFile(a)).equals(await F.readFile(b))) continue;
      const e = path.extname(r), bin = path.join(nd, 'te_fshira', path.basename(r, e) + '_' + Date.now() + e);
      if (sa.mtimeMs <= sb.mtimeMs) { if (!r.startsWith('te_fshira')) await copy(a, bin); continue; }
      await copy(b, bin); }
    await copy(a, b); }
}

// ---- përditësimet: shkarkon vetëm faqen e re të app-it, pa zip ----
let checking = null, ready = null;
async function getBuf(url, ms) { let r; try { r = await net.fetch(url, { cache: 'no-store', signal: ms ? AbortSignal.timeout(ms) : undefined }); } catch (e) { e.offline = true; throw e; } if (!r.ok) throw new Error('HTTP ' + r.status); return Buffer.from(await r.arrayBuffer()); }
// kthen { status: 'latest' | 'ready' | 'shell' | 'offline' | 'error' }
function checkUpdate() { return checking || (checking = doCheck().finally(() => { checking = null; })); }
async function doCheck() {
  if (!win) return { status: 'error' };
  try {
    const meta = JSON.parse((await getBuf(UPDATE_URL + '/version.json?t=' + Date.now(), 20000)).toString('utf8'));
    if (!meta.version || cmpVer(meta.version, loaded.version) <= 0) return { status: 'latest' };
    if (meta.minShell && cmpVer(meta.minShell, SHELL_VERSION) > 0) { win.webContents.send('update-shell', { version: meta.version, notes: meta.notes || '' }); return { status: 'shell' }; }
    if (ready === meta.version) { win.webContents.send('update-ready', { version: meta.version, notes: meta.notes || '' }); return { status: 'ready' }; }
    const html = await getBuf(UPDATE_URL + '/' + (meta.file || 'index.html') + '?v=' + encodeURIComponent(meta.version), 600000);
    const sha = crypto.createHash('sha256').update(html).digest('hex');
    if (meta.sha256 && sha !== meta.sha256) throw new Error('sha256 nuk përputhet');
    writeAtomic(path.join(uiDir(), 'index.html'), html);
    writeAtomic(path.join(uiDir(), 'version.json'), JSON.stringify({ version: meta.version, minShell: meta.minShell || '0.0.0', notes: meta.notes || '' }));
    ready = meta.version;
    win.webContents.send('update-ready', { version: meta.version, notes: meta.notes || '' }); return { status: 'ready' };
  } catch (e) { console.log('update check:', e.message); return { status: e.offline ? 'offline' : 'error' }; }
}
ipcMain.handle('app:checkUpdate', () => checkUpdate());
