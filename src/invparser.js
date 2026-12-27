// Lexues i përgjithshëm i faturave PDF (me tekst): gjen rreshtat ku sasia × çmimi ≈ totali
function invNum(s){s=String(s).trim().replace(/[€\s]/g,'');if(!/^-?[\d.,]+$/.test(s)||!/\d/.test(s))return null;
  const c=s.lastIndexOf(','),d=s.lastIndexOf('.');
  if(c>=0&&d>=0){s=c>d?s.replace(/\./g,'').replace(',','.'):s.replace(/,/g,'');}
  else if(c>=0){s=(s.match(/,/g).length>1)?s.replace(/,/g,''):s.replace(',','.');}
  else if(d>=0&&(s.match(/\./g).length>1))s=s.replace(/\./g,'');
  const v=parseFloat(s);return isNaN(v)?null:v;}
function invLines(pages){const out=[];pages.forEach((p,pi)=>{const ts=p.filter(t=>t.s.trim()).map(t=>({s:t.s.trim(),x:t.x,y:t.y}));
  ts.sort((a,b)=>b.y-a.y||a.x-b.x);let cur=null;
  for(const t of ts){if(!cur||Math.abs(cur.y-t.y)>2.5){cur={y:t.y,p:pi,t:[]};out.push(cur);}cur.t.push(t);}
  out.forEach(l=>l.t.sort((a,b)=>a.x-b.x));});return out;}
const invText=pages=>invLines(pages).map(l=>l.t.map(t=>t.s).join(' ')).join('\n');
const invNorm=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const invWords=e=>e.toUpperCase().split(/[\s.,]+/).filter(w=>w.length>2&&!/^(SPA|SRL|IND|S\.P\.A)$/.test(w));
// numri pranë fjalës "faturë": duhet të ketë shifër dhe të mos jetë datë ose numri i një dokumenti tjetër
const INV_DOC='(?:fattura|invoice|rechnung|factura|fatura)\\b',INV_NR='((?:[A-Z]{1,4}[\\-\\/]?|(?:FT|FV|FA|FE|INV) )?\\d[A-Z0-9\\/\\-.]{0,20})';
const INV_RE=[[new RegExp(INV_DOC+'[^\\n\\d]{0,40}?(?:\\b(?:num(?:ero|ber|mer)?|nr|no)\\b|\\bn(?=[\\s°º.:]))[\\s°º.:#]*'+INV_NR,'gi'),1],[new RegExp(INV_DOC+'[ \\t]*[:.]?[ \\t]*'+INV_NR,'gi'),3]];
function invDocNr(t){for(const [re,min] of INV_RE)for(const m of t.matchAll(re)){const n=m[1].replace(/[.\/-]+$/,'');
    if(invNorm(n).length<min||/(^|\D)\d{1,2}[\/.\-]\d{1,2}[\/.\-](\d{2}|\d{4})$/.test(n)||/(?:rif|ref|proforma|pro-forma|storno|acconto)\W*$/i.test(t.slice(Math.max(0,m.index-14),m.index))||/\b(?:rif|ref|acconto|anticip|advance|deposit|pro-?forma|storno|credit|ordin|order)/i.test(m[0].slice(0,m[0].length-m[1].length)))continue;return n;}
  return '';}
// eksportuesi i një faqeje, vetëm kur emri i tij është i plotë dhe s'ka tjetër
function invPageSup(t,exporters){const full=invNorm(t),up=t.toUpperCase();let h=(exporters||[]).filter(e=>invNorm(e)&&full.includes(invNorm(e)));
  if(!h.length)h=(exporters||[]).filter(e=>{const w=invWords(e);return w.length&&w.every(x=>up.includes(x));});
  h=h.filter(e=>!h.some(o=>o!==e&&invNorm(o)!==invNorm(e)&&invNorm(o).includes(invNorm(e))));return h.length===1?h[0]:'';}
// ndan faqet sipas faturave (si te të skanuarat): faturë e re kur ndryshon eksportuesi ose numri; kthen listat e indekseve
function splitInvoicePages(pages,exporters){const out=[];let c=null;const eq=(a,b)=>{a=invNorm(a);b=invNorm(b);return a===b||(Math.min(a.length,b.length)>2&&(a.startsWith(b)||b.startsWith(a)));};
  pages.forEach((p,i)=>{const t=invText([p]),s=invPageSup(t,exporters),n=invDocNr(t);
    if(!c||(s&&c.s&&s!==c.s)||(n&&c.n&&!eq(n,c.n))||(s&&n&&!c.s&&!c.n)){c={s:'',n:'',ix:[]};out.push(c);}
    c.s=c.s||s;c.n=c.n||n;c.ix.push(i);});
  return out.map(x=>x.ix);}
function parseInvoiceTokens(pages,exporters){
  const L=invLines(pages);const full=L.map(l=>l.t.map(t=>t.s).join(' ')).join('\n');
  const R={nr:'',data:'',supplier:'',lines:[],total:null};
  const up=full.toUpperCase();
  const norm=invNorm;
  let best=null,bs=0;for(const e of exporters||[]){const words=invWords(e);
    const hit=words.filter(w=>up.includes(w)).length;const sc=words.length?hit/words.length:0;if(sc>bs){bs=sc;best=e;}}
  if(bs>=0.5)R.supplier=best;
  for(const e of exporters||[])if(norm(full).includes(norm(e))){R.supplier=e;break;}
  return Object.assign(R,_rest());
  function _rest(){
    const m=full.match(/(?:fattura|invoice|rechnung|factura|fatura)[^\n]{0,40}?(?:n[°º.ro]*|no\.?|nr\.?|num(?:ero)?\.?)\s*[:.]?\s*([A-Z0-9][A-Z0-9\/\-.]{0,20})/i)||full.match(/\b(?:n[°º]|nr\.|no\.)\s*([A-Z0-9][A-Z0-9\/\-]{0,20})/i);
    R.nr=invDocNr(full)||(m&&/\d/.test(m[1])?m[1].replace(/[.]$/,''):'');
    const dd=full.match(/\b(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4})\b/);if(dd)R.data=dd[1];
    const unitRe=/^(M2|MQ|M²|MTQ|PZ|PZ\.|PCS|PC|NR|N\.|KG|ML|MT|LT|CT|CF|SET|ST)$/i;
    for(const l of L){const toks=l.t.flatMap(t=>t.s.split(/\s+/));
      const nums=[];toks.forEach((s,i)=>{if(/^\d{5,}$/.test(s))return;const v=invNum(s);if(v!=null)nums.push({i,v,s});});
      if(nums.length<3)continue;
      let hit=null;
      for(let a=0;a<nums.length&&!hit;a++)for(let b=a+1;b<nums.length&&!hit;b++)for(let c=b+1;c<nums.length;c++){
        const q=nums[a].v,p=nums[b].v,t=nums[c].v;if(q<=0||p<=0||t<=0)continue;
        const tol=Math.max(0.02,t*0.002);
        if(Math.abs(q*p-t)<=tol){hit={q,p,t,a,b,c};break;}
        // zbritje: t < q*p dhe ka përqindje mes tyre
        const mid=nums.slice(b+1,c).map(n=>n.v);
        if(mid.length&&t<q*p){let f=1;for(const d of mid)if(d>0&&d<100)f*=1-d/100;if(Math.abs(q*p*f-t)<=tol){hit={q,p:t/q,t,a,b,c,disc:mid};break;}}
      }
      if(!hit)continue;
      const firstNumIdx=nums[hit.a].i;
      let desc=toks.slice(0,firstNumIdx).filter(s=>!unitRe.test(s)).join(' ').trim();
      if(!desc){const after=toks.slice(nums[hit.c].i+1).filter(s=>invNum(s)==null&&!unitRe.test(s));desc=after.join(' ');}
      const unit=(toks.find(s=>unitRe.test(s))||'').toUpperCase().replace('MQ','m²').replace('M2','m²');
      if(!desc||/^(tot|totale|total|imponibile|iva|subtotal)/i.test(desc))continue;
      R.lines.push({prod:desc,qty:hit.q,unit,price:+hit.p.toFixed(4),total:hit.t,ok:true});
    }
    const tm=[...full.matchAll(/(?:totale\s*(?:merce|imponibile|documento|fattura)?|total(?:e)?\s*(?:eur|€)?|imponibile)[^\d\n]{0,25}([\d.,]+)/gi)].map(m=>invNum(m[1])).filter(v=>v);
    if(tm.length)R.total=Math.max(...tm);
    return {};
  }
}
if(typeof module!=='undefined')module.exports={parseInvoiceTokens,splitInvoicePages,invDocNr,invNum};
