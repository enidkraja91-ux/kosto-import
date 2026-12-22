// Kosto Importi – guaska e app-it për PC (Electron)
const { app, BrowserWindow, ipcMain, shell, dialog, Menu, net } = require('electron');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const SHELL_VERSION = '1.1.0';
const UPDATE_URL = process.env.KOSTO_UPDATE_URL || 'https://raw.githubusercontent.com/enidkraja91-ux/kosto-import/main/update';

if (!app.requestSingleInstanceLock()) { app.quit(); }
let win = null;
const userData = () => app.getPath('userData');
const cfgPath = () => path.join(userData(), 'config.json');
function readJSON(p, d) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return d; } }
function writeAtomic(p, data) { fs.mkdirSync(path.dirname(p), { recursive: true }); const t = p + '.tmp'; fs.writeFileSync(t, data); fs.renameSync(t, p); }
function cmpVer(a, b) { const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const x = pa[i] || 0, y = pb[i] || 0; if (x !== y) return x - y; } return 0; }

// ---- dosja e të dhënave: OneDrive\KostoImport (ose dosja e zgjedhur) ----
function defaultDataDir() {
  const od = process.env.OneDrive || process.env.OneDriveConsumer || process.env.OneDriveCommercial;
  if (od && fs.existsSync(od)) return path.join(od, 'KostoImport');
  return path.join(app.getPath('documents'), 'KostoImport');
}
function dataDir() { const c = readJSON(cfgPath(), {}); return c.dataDir || defaultDataDir(); }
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
app.whenReady().then(() => { createWindow(); setInterval(checkUpdate, 2 * 3600 * 1000); });
app.on('window-all-closed', () => app.quit());

// ---- regjistri i deklaratave ----
ipcMain.handle('reg:list', () => {
  const d = regDir(); if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter(f => f.endsWith('.json')).map(f => {
    const p = path.join(d, f); try { return { key: f.slice(0, -5), mtime: fs.statSync(p).mtimeMs, data: JSON.parse(fs.readFileSync(p, 'utf8')) }; } catch (e) { return null; }
  }).filter(Boolean);
});
ipcMain.handle('reg:load', (e, k) => { if (!okKey(k)) return null; return readJSON(path.join(regDir(), k + '.json'), null); });
ipcMain.handle('reg:save', (e, k, json) => { if (!okKey(k) || typeof json !== 'string') return false; JSON.parse(json); writeAtomic(path.join(regDir(), k + '.json'), json); return true; });
ipcMain.handle('reg:del', (e, k) => { if (!okKey(k)) return false; const p = path.join(regDir(), k + '.json'); if (!fs.existsSync(p)) return false;
  const bin = path.join(dataDir(), 'te_fshira'); fs.mkdirSync(bin, { recursive: true }); fs.renameSync(p, path.join(bin, k + '_' + Date.now() + '.json')); return true; });
// ---- PDF-ja origjinale e deklaratës (dosja deklarata\pdf) ----
const pdfPath = k => path.join(regDir(), 'pdf', k + '.pdf');
ipcMain.handle('pdf:save', (e, k, bytes) => { if (!okKey(k) || !bytes) return false; writeAtomic(pdfPath(k), Buffer.from(bytes)); return true; });
ipcMain.handle('pdf:load', (e, k) => { if (!okKey(k) || !fs.existsSync(pdfPath(k))) return null; return new Uint8Array(fs.readFileSync(pdfPath(k))); });
ipcMain.handle('pdf:has', (e, k) => okKey(k) && fs.existsSync(pdfPath(k)));
// ---- OCR (lexim i faturave të skanuara), skedarët brenda app-it ----
const OCR_FILES = ['worker.min.js', 'tesseract-core-simd-lstm.wasm.js', 'eng.traineddata.gz', 'ita.traineddata.gz'];
ipcMain.handle('ocr:asset', (e, n) => { if (!OCR_FILES.includes(n)) return null; return new Uint8Array(fs.readFileSync(path.join(__dirname, 'ocr', n))); });
ipcMain.handle('app:info', () => ({ version: loaded ? loaded.version : '?', shell: SHELL_VERSION, dataDir: dataDir() }));
ipcMain.handle('app:relaunch', () => { app.relaunch(); app.exit(0); });
ipcMain.handle('app:openData', () => { fs.mkdirSync(regDir(), { recursive: true }); return shell.openPath(dataDir()); });
ipcMain.handle('app:chooseData', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Zgjidh dosjen ku ruhen deklaratat', properties: ['openDirectory', 'createDirectory'], defaultPath: dataDir() });
  if (r.canceled || !r.filePaths[0]) return null;
  const nd = r.filePaths[0]; const old = regDir();
  if (fs.existsSync(old)) { const nr = path.join(nd, 'deklarata'); fs.mkdirSync(nr, { recursive: true });
    for (const f of fs.readdirSync(old)) { const t = path.join(nr, f); if (!fs.existsSync(t)) fs.copyFileSync(path.join(old, f), t); } }
  const c = readJSON(cfgPath(), {}); c.dataDir = nd; writeAtomic(cfgPath(), JSON.stringify(c, null, 1)); return nd;
});

// ---- përditësimet: shkarkon vetëm faqen e re të app-it, pa zip ----
let checking = false, ready = null;
async function getBuf(url) { const r = await net.fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return Buffer.from(await r.arrayBuffer()); }
async function checkUpdate() {
  if (checking || !win) return; checking = true;
  try {
    const meta = JSON.parse((await getBuf(UPDATE_URL + '/version.json?t=' + Date.now())).toString('utf8'));
    if (!meta.version || cmpVer(meta.version, loaded.version) <= 0) return;
    if (meta.minShell && cmpVer(meta.minShell, SHELL_VERSION) > 0) { win.webContents.send('update-shell', { version: meta.version, notes: meta.notes || '' }); return; }
    if (ready === meta.version) { win.webContents.send('update-ready', { version: meta.version, notes: meta.notes || '' }); return; }
    const html = await getBuf(UPDATE_URL + '/' + (meta.file || 'index.html') + '?v=' + encodeURIComponent(meta.version));
    const sha = crypto.createHash('sha256').update(html).digest('hex');
    if (meta.sha256 && sha !== meta.sha256) throw new Error('sha256 nuk përputhet');
    writeAtomic(path.join(uiDir(), 'index.html'), html);
    writeAtomic(path.join(uiDir(), 'version.json'), JSON.stringify({ version: meta.version, minShell: meta.minShell || '0.0.0', notes: meta.notes || '' }));
    ready = meta.version;
    win.webContents.send('update-ready', { version: meta.version, notes: meta.notes || '' });
  } catch (e) { console.log('update check:', e.message); }
  finally { checking = false; }
}
ipcMain.handle('app:checkUpdate', () => checkUpdate());
