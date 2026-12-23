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
    const a0 = nums[k].v; if (!(a0 > 0)) continue;
    const aDec = hasDec(nums[k].t); const aDig = nums[k].t.replace(/\D/g, '');
    const aVals = aDec ? [a0] : (a0 >= 1000 ? [a0 / 100, a0 / 1000] : []);
    if (!aDec && aDig.length < 5) continue;
    for (let j = k - 1; j >= 1; j--) for (let i = j - 1; i >= 0; i--) {
      const qv = [nums[i].v]; if (!hasDec(nums[i].t) && nums[i].v >= 100) qv.push(nums[i].v / 100, nums[i].v / 1000);
      for (const q of qv) for (const a1 of aVals.concat(['sim'])) {
        const p = nums[j].v; if (!(q > 0 && p > 0)) continue;
        let a = a1, pen = 0;
        if (a1 === 'sim') { // shifrat e totalit të lexuara keq: pranohet sasi × çmim kur ndryshon vetëm 1 shifër
          if (!hasDec(nums[i].t) || !hasDec(nums[j].t)) continue;
          const c = (q * p).toFixed(2).replace('.', ''); const d = aDig.replace(/0+$/, ''), c2 = c.replace(/0+$/, '');
          if (!(ocrSimilar(d, c2) && c2.length >= 3)) continue; a = Math.round(q * p * 100) / 100; pen = 0.05;
        } else if (a1 !== a0) pen = 0.02;
        const tol = Math.max(0.02, a * 0.004);
        let disc = 0, err = Math.abs(q * p - a);
        if (err > tol) { // zbritje % ndërmjet çmimit dhe totalit
          for (let d = j + 1; d < k; d++) { const dv = nums[d].v; if (dv > 0 && dv < 100) { const e2 = Math.abs(q * p * (1 - dv / 100) - a); if (e2 < err) { err = e2; disc = dv; } } }
        }
        if (err <= tol) {
          const score = err + pen + (k === nums.length - 1 ? 0 : 0.001) - i * 1e-6 + (q !== nums[i].v ? 0.01 : 0);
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
    /(?:Accounting\s*doc|DOC\.?\s*CONTABILE)[^\n]*\n\s*(\d{6,12})\b/i,
    /Document Number[^\n]*\n[^\n]*?\d{2}\/\d{2}\/\d{4}\s+(\d{1,7})\b/i,
    /^\s*(\d{8,12})\s+\d{2}[.\/]\d{2}[.\/]\d{4}\b/m,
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
      let it = ocrLineItem(l);
      const ctx = (L[i - 1] || '') + ' ' + l;
      if (!it && /PALL?ET|PALETT|EPAL|IMBALL|BANCAL/i.test(ctx) && !/TOT\.?\s*PALLET|ADDEBITO PAL\s*-|Pallet charge|Weight|Total\s*MQ|Pallets\s*N|Total\s*Pallets|Peso/i.test(ctx)) {
        const m = ocrNorm(l).match(/(\d[\d.,]*[.,]\d{2,3})\s*$/); const v = m ? ocrNum(m[1]) : null;
        if (v > 0) it = { prod: (ocrNorm(ctx).match(/[A-Z][A-Z ]*PALL?ET[\w *.-]*|[A-Z][A-Z ]*(?:EPAL|IMBALL\w*|BANCAL\w*)[\w *.-]*/i) || ['PALLET'])[0].trim().replace(/(\s+\S)+$/, ''), qty: 1, price: v, total: v, disc: 0, um: 'COPË' };
      }
      if (!it) return;
      if (/IMPORTO MERCE|TOT\.?\s*COLLI|PESO\s*(NETTO|LORDO)|IMPONIBILE|Total\s*Packages/i.test(ctx)) return;
      if ((it.prod.match(/[A-Za-zÀ-ž]{3,}/g) || []).length < 2) {
        const nx = ocrNorm(L[i + 1] || '').replace(/Customs\s*(tariff\s*)?code.*$/i, '').replace(/Codice doganale.*$/i, '').replace(/Made in Italy/i, '').trim();
        if (nx && !ocrLineItem(L[i + 1]) && /[A-Za-z]{3,}/.test(nx)) it.prod = (it.prod ? it.prod + ' ' : '') + nx;
      }
      if (/IMPORTO MERCE|TOT\.?\s*COLLI|PESO\s*(NETTO|LORDO)|IMPONIBILE|Total\s*Packages|Kolli\s*summe/i.test(it.prod + ' ' + (L[i - 2] || ''))) return;
      it.prod = it.prod.replace(/^((?:\S+\s+){2,}?\S+)\s+\d[°:.,]?\s+.*?(?:\/M2|\d\s*M2|\s[A-Z]\d{2}[A-Z]\b|\S{2,6}\s+N\b|\b\w{2,4}\dP\b|\b\w{3,5}P\b).*$/i, '$1');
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

// ---- Deklarata doganore ASYCUDA e skanuar (OCR) ----
function isOcrDecl(t) {
  let n = 0;
  for (const re of [/ASYCUDA/i, /DEKLARAT/i, /Eksportuesi/i, /Marresi/i, /Kursi\s*k[eë]mbimit/i, /Kodi\s*tarifor/i, /Statistikore/i, /Referenc/i])
    if (re.test(t)) n++;
  return n >= 3;
}
function parseOcrDecl(pages) {
  const N = s => { const v = parseFloat(String(s).replace(/[^\d.,-]/g, '').replace(/,/g, '')); return isNaN(v) ? null : v; };
  const txt = pages.map(p => p.text || '').join('\n');
  const L = txt.split('\n');
  const t0 = (pages[0] && pages[0].text) || '';
  const L0 = t0.split('\n');
  const seg = l => l.split(/\s{3,}|\|/).map(x => x.replace(/^[\[\]|{}_.\-—~:;,\s]+|[\[\]|{}_~\s]+$/g, '').trim()).filter(Boolean);
  const after = (re, lines, n = 3) => { const i = lines.findIndex(l => re.test(l)); return i < 0 ? [] : lines.slice(i + 1, i + 1 + n); };
  const D = { header: {}, items: [], totals: {}, paid: { rreshta: [] }, warnings: [], ocr: true };
  const h = D.header;
  let m = t0.match(/\b(\d{2})\s?AL\s?(\d{6,})\s?R\s?(\d)\b/); h.id = m ? m[1] + 'AL' + m[2] + 'R' + m[3] : '';
  m = t0.match(/\bR\s{0,3}(\d{1,6})\s+(\d{2}[\/.]\d{2}[\/.]\d{4})/); h.serie = 'R'; h.nr = m ? m[1] : ''; h.data = m ? m[2].replace(/\./g, '/') : '';
  if (!h.id && h.nr && h.data) h.id = 'R' + h.nr + '-' + h.data.slice(-4);
  // 22 monedha + totali, 23 kursi
  let kurs = null;
  for (const l of L0) {
    m = l.match(/\b(EUR|USD|CHF|GBP)\b[\s\[|]*([\d][\d.,]*\d)\s*[\[|]?\s*([\d]{1,4}[.,]\d{2,4})?/);
    if (m && !h.monedha) { h.monedha = m[1]; h.totalFature = N(m[2]); if (m[3]) kurs = m[3]; }
  }
  if (!h.monedha) h.monedha = 'EUR';
  // 12 detajet e vlerës: "173,448+0+0+0-0" (k.44) ose rreshti pas "Detajet"
  m = txt.match(/([\d][\d,.]*)\s*\+\s*[\d,.]+\s*\+\s*[\d,.]+/); h.detajeVlere = m ? N(m[1]) : 0;
  if (!h.detajeVlere) { const a = after(/Detajet/i, L0, 2).join(' ').match(/([\d]{1,3}(?:,\d{3})+)/); h.detajeVlere = a ? N(a[1]) : 0; }
  // vlera statistikore (k.46) – për çdo artikull
  let stat = 0; L.forEach((l, i) => { if (/Statistikore/i.test(l)) { const a = L.slice(i, i + 3).join(' ').replace(/.*Statistikore/i, '').match(/(\d{1,3}(?:[,.]\d{3})+|\d{4,})/); if (a) stat += N(a[1]); } });
  // taksat k.47: KOD baza norma shuma
  const tax = {}; let statFromTax = 0; const seenBase = {};
  for (const l of L) {
    m = l.match(/^\W{0,6}(?:taksa\s+)?([A-Z]{3})\s+([\d][\d,.]*\d)\s+(\d{1,3}[.,]\d{1,3})\s+([\d][\d,.]*)/);
    if (!m || /^(EUR|USD|ALL|MTQ|KGM)$/.test(m[1])) continue;
    const base = N(m[2]), rate = N(m[3].replace(',', '.')); let amt = N(m[4]);
    const calc = Math.round(base * rate);
    if (rate != null && (amt == null || Math.abs(amt - calc) > Math.max(2, calc * 0.01))) amt = calc;
    const k = m[1] === 'TVS' ? 'TVS' : m[1]; tax[k] = (tax[k] || 0) + amt;
    if (!seenBase[k]) seenBase[k] = 0; seenBase[k] += base;
  }
  D.totals = tax; statFromTax = seenBase.DOG || seenBase.TVS || 0;
  if (!stat || (statFromTax && Math.abs(stat - statFromTax) > 2)) stat = statFromTax || stat;
  // kursi: verifikim me vlerën statistikore = fatura × kurs + transport
  const kOk = k => k > 0 && (!stat || !h.totalFature || Math.abs((h.totalFature * k + (h.detajeVlere || 0)) - stat) / stat < 0.01);
  let k1 = kurs ? N(kurs.replace(',', '.')) : null;
  if (!kOk(k1)) {
    const cands = [];
    const kl = after(/Kursi/i, L0, 1).concat(L0.filter(l => /Kursi/i.test(l)));
    for (const l of kl) for (const x of l.match(/\d{1,4}[.,]\d{3}\b/g) || []) { const v = N(x.replace(',', '.')); cands.push(v); if (v >= 100) cands.push(N(x.slice(1).replace(',', '.'))); }
    const ok = cands.find(kOk);
    if (ok) k1 = ok; else if (stat && h.totalFature) { k1 = Math.round((stat - (h.detajeVlere || 0)) / h.totalFature * 1000) / 1000; D.warnings.push('Kursi u llogarit nga vlera statistikore'); }
  }
  h.kursi = k1 || 0;
  // kutia B: Totali i (tarifa) ... Totali (gjithsej)
  const tl = L.filter(l => /\bTotali\b/i.test(l) && /ALL/.test(l));
  D.paid.rreshta = tl.map(l => { const a = l.replace(/^.*Total\w*\s*i?\b/i, '').match(/([\d][\d,.]*)\s*ALL/); return a ? N(a[1]) : null; }).filter(v => v != null);
  // eksportuesit k.2
  const ei = L0.findIndex(l => /Eksportues/i.test(l));
  if (ei >= 0) {
    const ls = [];
    for (let i = ei + 1; i < Math.min(L0.length, ei + 7); i++) { if (/Marresi|^\s*8\b/i.test(L0[i])) break; const s = seg(L0[i])[0]; if (s && !/^Referenc|^Nr$|^\d/.test(s)) ls.push(s); }
    h.eksportuesi = ls.join(' | ');
    const dash = ls.filter(s => /^-/.test(s));
    h.eksportuesit = dash.length ? [...new Set(dash.flatMap(s => s.replace(/^-\s*/, '').split(',')).map(s => s.trim()).filter(Boolean))] : ls.slice(0, 1);
  } else h.eksportuesit = [];
  // marrësi k.8 dhe NIPT
  const mi = L0.findIndex(l => /Marresi/i.test(l));
  if (mi >= 0) { m = L0[mi].match(/\b([A-Z][0O0-9]{8}[A-Z])\b/); h.nipt = m ? m[1].replace(/^([A-Z])O/, '$10') : '';
    if (!h.nipt) { const m2 = L0[mi].match(/\bNr\s+([A-Z0-9]{10})\b/); if (m2 && /^.\d{8}.$/.test(m2[1])) { const F = { 1: 'L', 2: 'Z', 5: 'S', 8: 'B', 0: 'D', 6: 'G', 4: 'A', 7: 'T' }; let v = m2[1]; if (/\d/.test(v[0])) v = (F[v[0]] || v[0]) + v.slice(1); if (/\d/.test(v[9])) v = v.slice(0, 9) + (F[v[9]] || v[9]); h.nipt = v; } } h.marresi = seg(L0[mi + 1] || '')[0] || ''; }
  m = txt.match(/\b(EXW|FCA|FOB|CPT|CIP|DAP|DPU|DDP|CFR|CIF|FAS)\b/); h.incoterm = m ? m[1] : '';
  const di = L.findIndex(l => /deklaruesit/i.test(l)); h.deklaruesi = '';
  if (di < 0) { const mm = txt.match(/\d{2}AL\d{8,}P\d+\s+([A-ZËÇ][a-zëç]+(?:\s[A-ZËÇ][a-zëç]+)+)/); if (mm) h.deklaruesi = mm[1]; }
  if (di >= 0) for (const l of L.slice(di + 1, di + 4)) { const mm = l.match(/([A-ZËÇ][a-zëç]+(?:\s[A-ZËÇ][a-zëç]+)+)\s*$/); if (mm) { h.deklaruesi = mm[1]; break; } }
  D.manual = { stat: stat || 0, duty: Object.entries(tax).filter(([k]) => k !== 'TVS').reduce((a, [, v]) => a + v, 0), tvsh: tax.TVS || 0 };
  return D;
}
if (typeof module !== 'undefined') module.exports = { isOcrDecl, parseOcrDecl, parseOcrInvoices, splitProd, ocrVat, ocrAddress, ocrLineItem, ocrSupplier, ocrInvNr };
