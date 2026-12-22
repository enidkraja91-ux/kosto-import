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
function parseInvoiceTokens(pages,exporters){
  const L=invLines(pages);const full=L.map(l=>l.t.map(t=>t.s).join(' ')).join('\n');
  const R={nr:'',data:'',supplier:'',lines:[],total:null};
  const up=full.toUpperCase();
  const norm=s=>s.toUpperCase().replace(/[^A-Z0-9]/g,'');
  let best=null,bs=0;for(const e of exporters||[]){const words=e.toUpperCase().split(/[\s.,]+/).filter(w=>w.length>2&&!/^(SPA|SRL|IND|S\.P\.A)$/.test(w));
    const hit=words.filter(w=>up.includes(w)).length;const sc=words.length?hit/words.length:0;if(sc>bs){bs=sc;best=e;}}
  if(bs>=0.5)R.supplier=best;
  for(const e of exporters||[])if(norm(full).includes(norm(e))){R.supplier=e;break;}
  return Object.assign(R,_rest());
  function _rest(){
    const m=full.match(/(?:fattura|invoice|rechnung|factura|fatura)[^\n]{0,40}?(?:n[°º.ro]*|no\.?|nr\.?|num(?:ero)?\.?)\s*[:.]?\s*([A-Z0-9][A-Z0-9\/\-.]{0,20})/i)||full.match(/\b(?:n[°º]|nr\.|no\.)\s*([A-Z0-9][A-Z0-9\/\-]{0,20})/i);
    if(m)R.nr=m[1].replace(/[.]$/,'');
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
if(typeof module!=='undefined')module.exports={parseInvoiceTokens,invNum};
