// ASYCUDA World DPD (Shqipëri) – lexues i deklaratës doganore nga tokenat e PDF-së
// Kutia 2 pa viza para emrave: disa firma, ose një firmë e vetme me adresën e saj
const FIRM_RE=/(^|[^A-Z])(S\.?\s?P\.?\s?A|S\.?\s?R\.?\s?L\.?\s?S?|S\.?\s?N\.?\s?C|S\.?\s?A\.?\s?S|SH\.?\s?P\.?\s?K|SH\.?\s?A|S\.?\s?L\.?\s?U?|S\.?\s?A|SARL|GMBH|D\.?O\.?O|LTD|LLC|INC|A\.?\s?[GS])\.?$/i;
const ADDR_RE=/\b(VIA|VIALE|V\.LE|STRADA|PIAZZA|P\.ZZA|CORSO|LOCALIT|LOC\.|ZONA|FRAZ|RRUGA|RR\.|RUGA|CALLE|CTRA|AVDA|RUE|STREET|STR\.|CAP)\b|\b\d{4,5}\b|^(ITALY|ITALIA|ITALI|SPAIN|ESPANA|SPANJE|GREECE|GREQI|TURKEY|TURQI|GERMANY|GJERMANI|FRANCE|FRANCA|KINE|CHINA|POLAND|POLONI|SLOVENIA|SLLOVENI)\b|\(\w{2}\)\s*$/i;
function exporterNames(ls){const P=ls.flatMap(s=>s.split(',')).map(s=>{const m=s.match(/^(.*?)\s+(?:VIA|VIALE|STRADA|PIAZZA|CORSO|RRUGA|CALLE|CTRA)\b/i);return (m&&FIRM_RE.test(m[1])?m[1]:s).trim();}).filter(s=>/[A-Z]{3}/i.test(s));const firms=P.filter(s=>FIRM_RE.test(s));
  if(firms.length>1||!P.some(s=>ADDR_RE.test(s)))return [...new Set(firms.length>1?firms:P)];
  // një firmë me adresë: emri mund të jetë në dy rreshta (CERAMICHE ROSSI / GROUP SPA)
  const i=P.indexOf(firms[0]);return i>0&&!P.slice(0,i).some(s=>ADDR_RE.test(s))?[P.slice(0,i+1).join(' ')]:P.slice(0,1);}
function parseDeclTokens(pages){
  const num=s=>{if(s==null)return null;const t=String(s).replace(/\s/g,'').replace(/,/g,'');const v=parseFloat(t);return isNaN(v)?null:v;};
  const isNum=s=>/^-?[\d,]+(\.\d+)?$/.test(String(s).trim());
  const all=[];pages.forEach((p,pi)=>p.forEach(t=>{if(t.s.trim())all.push({s:t.s.trim(),x:t.x,y:t.y,p:pi})}));
  const find=(re,p)=>all.filter(t=>(p==null||t.p===p)&&re.test(t.s));
  const below=(lab,{dx0=-6,dx1=60,dy0=3,dy1=20}={})=>all.filter(t=>t.p===lab.p&&t!==lab&&t.x>=lab.x+dx0&&t.x<=lab.x+dx1&&t.y<lab.y-dy0+0.01&&t.y>=lab.y-dy1).sort((a,b)=>b.y-a.y||a.x-b.x);
  const firstBelow=(re,opt)=>{const l=find(re)[0];if(!l)return [];const b=below(l,opt);if(!b.length)return [];const y=b[0].y;return b.filter(t=>Math.abs(t.y-y)<3).sort((a,b)=>a.x-b.x);};
  const D={header:{},items:[],totals:{},paid:{},warnings:[]};
  const h=D.header;
  const idTok=all.find(t=>/^\d{2}AL\d{6}\d+[A-Z]\d$/.test(t.s));h.id=idTok?idTok.s:'';
  // Referenca R 3405 21/11/2026
  const r=all.find(t=>t.p===0&&t.s==='R'&&all.some(u=>u.p===0&&Math.abs(u.y-t.y)<3&&/^\d+$/.test(u.s)&&u.x>t.x));
  if(r){const row=all.filter(u=>u.p===0&&Math.abs(u.y-r.y)<3&&u.x>r.x).sort((a,b)=>a.x-b.x);h.serie='R';h.nr=(row.find(u=>/^\d+$/.test(u.s))||{}).s||'';h.data=(row.find(u=>/^\d{2}\/\d{2}\/\d{4}$/.test(u.s))||{}).s||'';}
  const c22=firstBelow(/^22 Mon/,{dx1:110});h.monedha=(c22.find(t=>/^[A-Z]{3}$/.test(t.s))||{}).s||'';h.totalFature=num((c22.find(t=>isNum(t.s))||{}).s);
  const c23=firstBelow(/^23 Kursi/,{dx1:50});h.kursi=num((c23.find(t=>isNum(t.s))||{}).s);
  const c12=firstBelow(/^12 Detajet/,{dx1:100});h.detajeVlere=num((c12.find(t=>isNum(t.s))||{}).s)||0;
  const c20=firstBelow(/^20 Kushtet/,{dx1:100});h.incoterm=c20.map(t=>t.s).join(' ');
  const c5=firstBelow(/^5 Artikuj/,{dx1:30});h.nrArtikujsh=num((c5[0]||{}).s);
  const ex=find(/^2 Eksportuesi/,0)[0];if(ex){const ls=below(ex,{dx1:230,dy1:60}).filter(t=>t.x<280&&t.s!=='Nr').map(t=>t.s);h.eksportuesi=ls.join(' | ');
    const dash=ls.filter(s=>/^-/.test(s));
    h.eksportuesit=dash.length?[...new Set(dash.flatMap(s=>s.replace(/^[-\s]+/,'').split(',')).map(s=>s.trim()).filter(Boolean))]:exporterNames(ls);}
  const mr=find(/^8 Marresi/,0)[0];if(mr){const b=below(mr,{dx1:230,dy1:50});h.marresi=b.filter(t=>t.x<160).map(t=>t.s).join(' ');const n=b.find(t=>/^[A-Z]\d{8}[A-Z]$/.test(t.s))||all.find(t=>t.p===0&&Math.abs(t.y-mr.y)<4&&/^[A-Z]\d{8}[A-Z]$/.test(t.s));h.nipt=n?n.s:'';}
  const de=find(/^Emri i deklaruesit/)[0];if(de){const b=below(de,{dx1:150,dy1:20});h.deklaruesi=b.map(t=>t.s).join(' ');}
  // Artikujt
  const labs32=find(/^32 Artikull/);
  for(const lab of labs32){
    const p=lab.p;const it={};
    const nxt=labs32.filter(l=>l.p===p&&l.y<lab.y-5).sort((a,b)=>b.y-a.y)[0];const yMin=nxt?nxt.y+3:-1e9;
    const nrT=below(lab,{dx0:-4,dx1:25,dy1:16}).find(t=>/^\d+$/.test(t.s));it.nr=nrT?+nrT.s:null;
    const near=(re)=>all.filter(t=>t.p===p&&re.test(t.s)&&t.y<lab.y+3&&t.y>yMin).sort((a,b)=>b.y-a.y)[0];
    const val=(re,opt)=>{const l=near(re);if(!l)return [];const b=below(l,opt);if(!b.length)return[];const y=b[0].y;return b.filter(t=>Math.abs(t.y-y)<3).sort((a,b)=>a.x-b.x)};
    const hs=val(/^33 Kodi tarifor/,{dx1:90,dy1:16});it.hs=(hs[0]||{}).s||'';it.hsExt=(hs[1]||{}).s||'';
    const g=val(/^35 Pesha bruto/,{dx1:60,dy1:16});it.peshaBruto=num((g.find(t=>isNum(t.s))||{}).s);
    const n=val(/^38 Pesha Neto/,{dx1:60,dy1:16});it.peshaNeto=num((n.find(t=>isNum(t.s))||{}).s);
    const pr=val(/^36 Prefer/,{dx1:40,dy1:16});it.preferenca=(pr[0]||{}).s||'';
    const o=val(/^34 Kodi V\.O/,{dx1:50,dy1:16});it.origjina=(o.find(t=>/^[A-Z]{2}$/.test(t.s))||{}).s||'';
    const rg=val(/^37 REGJIMI/,{dx1:50,dy1:16});it.regjimi=rg.filter(t=>t.x<lab.x+100).map(t=>t.s).join(' ');
    const l41=near(/^41 Sasia/);if(l41){const b=all.filter(t=>t.p===p&&t.y<l41.y-3&&t.y>l41.y-16&&t.x>=l41.x-4&&t.x<l41.x+75);it.njesia=(b.find(t=>/^[A-Z]{2,4}$/.test(t.s))||{}).s||'';it.sasia=num((b.find(t=>isNum(t.s))||{}).s);}
    const v42=val(/^42 Vlera e artikullit/,{dx1:60,dy1:16});it.vlera=num((v42.find(t=>isNum(t.s))||{}).s);
    const v46=val(/^46 Vlera Statistikore/,{dx1:70,dy1:16});it.vleraStat=num((v46.find(t=>isNum(t.s))||{}).s);
    const v45=val(/^45 Rregullimi/,{dx1:50,dy1:14});it.rregullimi=num((v45[0]||{}).s);
    const nd=all.filter(t=>t.p===p&&/^(Numri dhe|Nr\. dhe)/.test(t.s)&&t.y<lab.y&&t.y>lab.y-60).sort((a,b)=>b.y-a.y)[0];
    const l44=all.filter(t=>t.p===p&&/^Licensa Nr/.test(t.s)&&t.y<lab.y&&t.y>lab.y-150).sort((a,b)=>b.y-a.y)[0];
    if(nd){const row=all.filter(t=>t.p===p&&Math.abs(t.y-nd.y)<3&&t.x>nd.x+20&&t.x<lab.x-10).sort((a,b)=>a.x-b.x);it.kolite=num((row[0]||{}).s);
      const kind=all.find(t=>t.p===p&&t.y<nd.y-3&&t.y>nd.y-16&&t.x>120&&t.x<200&&/^[A-Za-zë]+$/.test(t.s));it.llojiKolive=kind?kind.s:'';}
    if(nd&&l44){it.pershkrimi=all.filter(t=>t.p===p&&t.x>40&&t.x<lab.x-5&&t.y<nd.y-14&&t.y>l44.y+8).sort((a,b)=>b.y-a.y).map(t=>t.s).join(' / ');}
    it.taksa=[];D.items.push(it);
  }
  D.items.sort((a,b)=>a.nr-b.nr);
  // Taksat: rreshta  KOD baza perqindja shuma M
  const tl=[];
  for(const t of all){ if(!/^[A-Z]{3}$/.test(t.s)) continue;
    const row=all.filter(u=>u.p===t.p&&Math.abs(u.y-t.y)<2.5&&u.x>t.x&&u.x<t.x+245).sort((a,b)=>a.x-b.x);
    const nums=row.filter(u=>isNum(u.s)).map(u=>u.s);
    if(nums.length>=4&&/^\d\.\d{3}$/.test(nums[1])) tl.push({p:t.p,x:t.x,y:t.y,kodi:t.s,baza:num(nums[0]),norma:num(nums[1]),shuma:num(nums[2]),m:nums[3]});
    else if(nums.length===1&&row.every(u=>isNum(u.s))&&t.x>300) D.totals[t.s]=num(nums[0]);
  }
  // grupim në blloqe (faqe + kolonë + y afër)
  const blocks=[];
  for(const l of tl.sort((a,b)=>a.p-b.p||a.x-b.x||b.y-a.y)){
    let bl=blocks.find(b=>b.p===l.p&&Math.abs(b.x-l.x)<10&&Math.abs(b.lastY-l.y)<16);
    if(!bl){bl={p:l.p,x:l.x,lastY:l.y,lines:[]};blocks.push(bl);} bl.lines.push(l);bl.lastY=l.y;}
  const free=new Set(D.items);
  for(const bl of blocks){const base=Math.min(...bl.lines.map(l=>l.baza));
    let best=null,bd=Infinity;for(const it of free){const d=Math.abs((it.vleraStat||0)-base);if(d<bd){bd=d;best=it;}}
    if(best&&bd<=Math.max(2,0.001*base)){best.taksa=bl.lines.map(({kodi,baza,norma,shuma,m})=>({kodi,baza,norma,shuma,m}));free.delete(best);}
    else D.warnings.push('Bllok taksash pa artikull (baza '+base+')');}
  for(const it of D.items) if(!it.taksa.length) D.warnings.push('Artikulli '+it.nr+': nuk u gjetën taksat');
  // Pagesa (kutia B)
  const tot=all.filter(t=>t.p===0&&/^Totali i$/.test(t.s)).sort((a,b)=>b.y-a.y);
  D.paid.rreshta=tot.map(l=>{const v=all.find(u=>u.p===0&&Math.abs(u.y-l.y)<3&&u.x>l.x+40&&isNum(u.s));return v?num(v.s):null}).filter(v=>v!=null);
  if(!Object.keys(D.totals).length){for(const it of D.items)for(const t of it.taksa)D.totals[t.kodi]=(D.totals[t.kodi]||0)+t.shuma;}
  // kontrolle
  const sumV=D.items.reduce((s,i)=>s+(i.vlera||0),0);
  if(h.totalFature&&Math.abs(sumV-h.totalFature)>2) D.warnings.push('Shuma e kutisë 42 ('+sumV+') ≠ totali i faturës kutia 22 ('+h.totalFature+')');
  if(h.nrArtikujsh&&h.nrArtikujsh!==D.items.length) D.warnings.push('Kutia 5 thotë '+h.nrArtikujsh+' artikuj, u lexuan '+D.items.length);
  return D;
}
if(typeof module!=='undefined')module.exports={parseDeclTokens,exporterNames};
