// Leximi i faturave të skanuara: tekst nga OCR (rresht pas rreshti) -> rreshta produktesh
// Rregulli bazë: në një rresht kërkohen tre numra në rend: sasi × çmim = total (lejohet zbritje % ndërmjet).
const OCR_STOP = new Set(['SRL', 'SPA', 'S.P.A', 'S.R.L', 'CERAMICHE', 'CERAMICA', 'CERA', 'CERAMIC', 'GROUP', 'IND', 'INDUSTRIE', 'NUOVA', 'ITALI', 'ITALIA', 'ITALY', 'TILES', 'SHPK', 'THE', 'AND', 'DIV', 'DIVISIONE']);
const UM_RE = { M2: /^(M2|MQ|MO|M²|SQM|MTQ)$/i, KG: /^KG$/i, COPE: /^(NR|PC|PZ|PCS|PEZZI|NUM|CP|COPE|COPË|ST|STK|UN|PIECES?)$/i };

function ocrNum(t) {
  t = String(t).replace(/^[^\d-]+/, '').replace(/[^\d]+$/, '');
  if (!/^-?[\d.,]+$/.test(t) || !/\d/.test(t)) return null;
  if (t.includes(',')) { t = t.replace(/\./g, '').replace(',', '.'); if ((t.match(/\./g) || []).length > 1) return null; }
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  else if ((t.match(/\./g) || []).length > 1) return null;
  const v = parseFloat(t); return isNaN(v) ? null : v;
}
function ocrNorm(line) {
  return String(line)
    .replace(/(\d)[,.]\s(\d{2,3})(?!\d)/g, '$1,$2')         // "1890, 00" -> "1890,00"
    .replace(/(\d)(M2|MQ|NR|PC|PZ|KG)\b/gi, '$1 $2')      // "20,52M2" -> "20,52 M2"
    .replace(/[|\[\]{}()“”‘’"~_]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
const hasDec = s => /\d[,.]\d+[^\d]*$/.test(s);

function ocrLineItem(line) {
  const s = ocrNorm(line); if (!s) return null;
  const toks = s.split(' ');
  const nums = []; toks.forEach((t, i) => { if (/^\d/.test(t) || /^[^\w]\d/.test(t)) { const v = ocrNum(t); if (v != null && !/[a-wyz]/i.test(t.replace(/[^\w]+$/, ''))) nums.push({ i, v, t }); } });
  if (nums.length < 3) return null;
  let best = null;
  for (let k = nums.length - 1; k >= 2; k--) {
    const a = nums[k].v; if (!(a > 0) || !hasDec(nums[k].t)) continue;
    for (let j = k - 1; j >= 1; j--) for (let i = j - 1; i >= 0; i--) {
      const qv = [nums[i].v]; if (!hasDec(nums[i].t) && nums[i].v >= 100) qv.push(nums[i].v / 100, nums[i].v / 1000);
      for (const q of qv) {
        const p = nums[j].v; if (!(q > 0 && p > 0)) continue;
        const tol = Math.max(0.02, a * 0.004);
        let disc = 0, err = Math.abs(q * p - a);
        if (err > tol) { // zbritje % ndërmjet çmimit dhe totalit
          for (let d = j + 1; d < k; d++) { const dv = nums[d].v; if (dv > 0 && dv < 100) { const e2 = Math.abs(q * p * (1 - dv / 100) - a); if (e2 < err) { err = e2; disc = dv; } } }
        }
        if (err <= tol) {
          const score = err + (k === nums.length - 1 ? 0 : 0.001) - i * 1e-6 + (q !== nums[i].v ? 0.01 : 0);
          if (!best || score < best.score) best = { score, i, j, k, q, p, a, disc };
        }
      }
    }
    if (best) break;
  }
  if (!best) return null;
  const qi = nums[best.i].i;
  // njësia: shiko fjalët pranë sasisë, pastaj gjithë rreshtin
  let um = '';
  const near = toks.slice(Math.max(0, qi - 2), nums[best.k].i + 1);
  const pick = arr => { for (const t of arr) { const c = t.replace(/[^\wÀ-ž²]/g, ''); if (UM_RE.M2.test(c)) return 'M2'; } for (const t of arr) { const c = t.replace(/[^\wÀ-ž²]/g, ''); if (UM_RE.KG.test(c)) return 'KG'; if (UM_RE.COPE.test(c)) return 'COPË'; } return ''; };
  um = pick(near) || pick(toks);
  // emri i produktit: fjalët para sasisë, pa kode porosie, njësi dhe numra të vegjël në fund
  let nm = toks.slice(0, qi);
  const codeLike = t => t && /\d/.test(t) && /[A-Z\/.]/i.test(t) && !/^\d{2,4}[xX×]\d{2,4}$/.test(t);
  while (nm.length && ((/^\d{4,}$/.test(nm[0]) && codeLike(nm[1])) || /^\d{1,2}$/.test(nm[0]) || /^[^\w]+$/.test(nm[0]))) nm.shift();
  const junkEnd = t => { const c = t.replace(/[^\wÀ-ž²]/g, ''); return !c || /^\d+([.,]\d+)?$/.test(c) || UM_RE.M2.test(c) || UM_RE.KG.test(c) || UM_RE.COPE.test(c) || c.length <= 3 || /^[A-Z]{1,3}\d{1,3}[A-Z]?$/i.test(c) || /^[=\/*.\-]+$/.test(t); };
  while (nm.length && junkEnd(nm[nm.length - 1])) nm.pop();
  return { prod: nm.join(' ').trim(), qty: +best.q.toFixed(3), price: +best.p.toFixed(4), total: +best.a.toFixed(2), disc: best.disc, um: um || 'M2' };
}

function ocrKeywords(name) {
  return String(name).toUpperCase().split(/[^A-Z0-9À-Ž]+/).filter(w => w.length >= 3 && !OCR_STOP.has(w));
}
function ocrSupplier(text, exporters) {
  const T = String(text).toUpperCase().replace(/[^A-Z0-9À-Ž]+/g, ' ');
  let best = null;
  for (const ex of exporters || []) {
    let sc = 0;
    for (const w of ocrKeywords(ex)) {
      if (new RegExp('\\b' + w).test(T) || T.includes(' ' + w)) sc += w.length;
      else if (w.length >= 5 && (T.includes(w.slice(1)) || T.includes(w.slice(0, -1)))) sc += w.length - 1;
    }
    if (sc > 0 && (!best || sc > best.sc)) best = { ex, sc };
  }
  return best ? best.ex : '';
}
function ocrInvNr(text) {
  const t = String(text);
  const res = [
    /\bNumber\s+(\d{2}\/\d{6,})/i,
    /\b(FT\s?\d{4,})/,
    /\b(\d{2}FE\d{5,})\b/,
    /\b(\d{3,6}\/VE)\b/,
    /Document Number[^\n]*\n[^\n]*?\d{2}\/\d{2}\/\d{4}\s+(\d{1,7})\b/i,
    /INVOICE[\s\S]{0,400}?\n\s*(\d{5,7})\b/i,
    /(?:Invoice|Fattura|Numero)\s*(?:n[°o.]?|nr\.?|number)?\s*[:.]?\s*([A-Z]{0,3}\d{3,}[\w\/-]*)/i,
  ];
  for (const re of res) { const m = t.match(re); if (m) return m[1].replace(/\s+/g, ' ').trim(); }
  return '';
}

// detajet e furnitorit: P.IVA/VAT dhe adresa
function ocrVat(text) {
  const t = String(text).replace(/[|]/g, ' '); const cnt = {};
  const re = /(?:P\.?\s?I\.?\s?V\.?\s?A|PIVA|Partita\s*Iva|VAT(?:\s*(?:nr|number|code|no))?|C\.\s?F\.|Cod(?:ice)?\.?\s*Fisc(?:ale)?|CEE)[^\n\d]{0,40}?((?:IT\s?)?\d{11})\b/gi;
  let m; while ((m = re.exec(t))) { const v = m[1].replace(/\D/g, ''); cnt[v] = (cnt[v] || 0) + 1; }
  const k = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
  return k.length ? 'IT' + k[0] : '';
}
function ocrAddress(text) {
  const L = String(text).split('\n').flatMap(l => l.split(/\s{3,}|\|/)).map(l => ocrNorm(l));
  let first = '';
  for (const l of L) {
    const m = l.match(/\b(?:Via|Viale|Strada|Piazza|Str\.)\s[^\n]{3,90}/i); if (!m) continue;
    let a = m[0].replace(/\s+-\s+(?:Italy|ITALIA)$/i, '').replace(/[\s\-–.]+$/, '').trim();
    if (/\b\d{5}\b/.test(a)) return a.slice(0, 90);
    if (!first) first = a.slice(0, 90);
  }
  return first;
}
// ndan emrin e artikullit: kodi, përshkrimi, formati
function splitProd(prod) {
  let t = String(prod || '').trim().split(/\s+/).filter(Boolean);
  let kod = '', fmt = '';
  if (t.length > 1 && /\d/.test(t[0]) && (/[A-Z]/i.test(t[0]) || /[\/.]/.test(t[0]) || t[0].length >= 5) && !/^\d{2,4}[xX×]\d{2,4}/.test(t[0])) kod = t.shift();
  const fi = t.findIndex(x => /^R?\d{2,4}(?:[.,]\d)?[xX×*]\d{2,4}(?:[.,]\d)?(?:[xX×]\d+)?$/i.test(x.replace(/[^\w.,×*]/g, '')));
  if (fi >= 0) { fmt = t[fi].replace(/^R/i, '').replace(/[^\dxX×.,]/g, '').replace(/[×*]/g, 'X').toUpperCase(); t = t.filter((x, i) => i !== fi && x.replace(/^R/i, '').toUpperCase() !== t[fi].replace(/^R/i, '').toUpperCase()); }
  return { kod, desc: t.join(' ').replace(/(\s+\.+){2,}.*$/, '').replace(/[\s.]+$/, m => m.includes('.') && m.trim().length > 1 ? '' : m).trim(), fmt };
}
function ocrSimilar(a, b) { a = String(a).replace(/\s/g, ''); b = String(b).replace(/\s/g, ''); if (a === b) return true; if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++; return d <= 1; }
function ocrDate(text) { const m = String(text).match(/\b(\d{1,2})[\/.](\d{1,2})[\/.](20\d{2}|\d{2})\b/); return m ? m[0] : ''; }
function ocrDiscount(text) {
  const t = String(text);
  const m = t.match(/(\d{1,2}(?:[.,]\d+)?)\s*%\s*DISCOUNT/i) || t.match(/DISCOUNT\s*-?\s*(\d{1,2}(?:[.,]\d+)?)\s*%/i) || t.match(/SCONTO\s*-?\s*(\d{1,2}(?:[.,]\d+)?)\s*%/i);
  return m ? parseFloat(m[1].replace(',', '.')) : 0;
}
function ocrTotalCands(text) {
  const L = String(text).split('\n'); const out = [];
  L.forEach((l, i) => {
    if (/TOTAL|NET\s*TO\s*PAY|Netto a pagare|Document total|Invoice total|Amount due|EUR\b|DISCOUNT/i.test(l)) {
      for (const s of [l, L[i + 1] || '']) for (const t of ocrNorm(s).split(' ')) { if (/\d[.,]\d{2}$/.test(t.replace(/[^\d.,]+$/, ''))) { const v = ocrNum(t); if (v) out.push(v); } }
    }
  });
  return out;
}

// pages: [{page, text}] -> faturat (faqet e njëpasnjëshme të të njëjtit furnitor bashkohen)
function parseOcrInvoices(pages, exporters) {
  const invs = []; let cur = null;
  for (const pg of pages) {
    const text = pg.text || '';
    const sup = ocrSupplier(text, exporters);
    const nr = ocrInvNr(text);
    const lines = []; const L = text.split('\n');
    L.forEach((l, i) => {
      const it = ocrLineItem(l); if (!it) return;
      if ((it.prod.match(/[A-Za-zÀ-ž]{3,}/g) || []).length < 2) {
        const nx = ocrNorm(L[i + 1] || '').replace(/Customs\s*(tariff\s*)?code.*$/i, '').replace(/Codice doganale.*$/i, '').replace(/Made in Italy/i, '').trim();
        if (nx && !ocrLineItem(L[i + 1]) && /[A-Za-z]{3,}/.test(nx)) it.prod = (it.prod ? it.prod + ' ' : '') + nx;
      }
      it.ok = true; it.page = pg.page; lines.push(it);
    });
    const newDoc = !cur || (sup && cur.supplier && sup !== cur.supplier) || (nr && cur.nr && !ocrSimilar(nr, cur.nr)) || (sup && !cur.supplier && cur.lines.length);
    if (newDoc) { cur = { supplier: sup, nr, data: ocrDate(text), lines: [], pages: [], disc: 0, totals: [], ocr: true, vat: '', adresa: '' }; invs.push(cur); }
    if (!cur.supplier && sup) cur.supplier = sup;
    if (!cur.nr && nr) cur.nr = nr;
    if (!cur.vat) cur.vat = ocrVat(text);
    if (!cur.adresa) cur.adresa = ocrAddress(text);
    cur.pages.push(pg.page); cur.lines.push(...lines);
    // shtesa energjie (p.sh. Flaviker): një rresht më vete, një herë për faturë
    const es = !cur.surch && text.match(/Energy[\s-]*Surcharge[^\n\d]{0,30}?(\d{1,3}(?:\.\d{3})*,\d{2})/i);
    if (es) { const v = ocrNum(es[1]); if (v) { cur.surch = true; cur.lines.push({ prod: 'Energy surcharge', qty: 1, price: v, total: v, disc: 0, um: 'COPË', ok: true, page: pg.page }); } }
    cur.disc = cur.disc || ocrDiscount(text);
    cur.totals.push(...ocrTotalCands(text));
  }
  for (const r of invs) {
    const sum = r.lines.reduce((s, l) => s + l.total, 0);
    const net = sum * (1 - (r.disc || 0) / 100);
    const c = r.totals.filter(v => v >= sum * 0.85 && v <= sum * 1.15);
    const cnt = {}; c.forEach(v => { cnt[v] = (cnt[v] || 0) + 1; });
    const u = Object.keys(cnt).map(Number).sort((a, b) => (cnt[b] - cnt[a]) || (a - b));
    r.total = u.length ? u[0] : null;
    r.sum = +sum.toFixed(2);
    // rregullimi: zbritje (+) ose shtesë (−) në % që i çon rreshtat te totali i faturës
    r.adj = r.total && Math.abs(r.total - sum) > 0.01 ? +((1 - r.total / sum) * 100).toFixed(4) : (r.total ? 0 : (r.disc || 0));
    delete r.totals; delete r.surch;
    for (const l of r.lines) Object.assign(l, splitProd(l.prod));
  }
  return invs.filter(r => r.lines.length || r.supplier);
}
if (typeof module !== 'undefined') module.exports = { parseOcrInvoices, splitProd, ocrVat, ocrAddress, ocrLineItem, ocrSupplier, ocrInvNr };
