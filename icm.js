'use strict';
// Fictional fittings and transactions for the isolated Pages demo only.
const icmKey='ikio.icm.practice.v1';
const icmRows=[
 ['Neer emerald saree','Sarees',6290,'Emerald · Silk blend',['Free size'],[8],[0,1],16],
 ['Indigo block kurta','Women',1890,'Indigo · Cotton',['S','M','L','XL'],[4,6,2,1],[1,2],15],
 ['Gul bridal lehenga','Bridal',28900,'Wine · Velvet',['S','M','L'],[1,2,1],[0],16],
 ['Aarav embroidered kurta','Men',2690,'Ivory · Cotton silk',['38','40','42','44'],[3,5,4,0],[0,1],11],
 ['Aranya Nehru jacket','Men',3990,'Forest · Linen blend',['38','40','42'],[2,3,2],[0,2],10],
 ['Zari heritage mojaris','Footwear',1790,'Cream · Embroidered leather',['UK 6','UK 7','UK 8','UK 9'],[2,4,4,1],[0,1],10],
 ['Marigold junior kurta set','Kids',1290,'Yellow · Cotton',['3–4 Y','5–6 Y','7–8 Y'],[4,3,2],[1],15],
 ['Petal festive dress','Kids',1590,'Pink · Cotton satin',['3–4 Y','5–6 Y','7–8 Y'],[3,1,3],[1,2],15],
 ['Olive embroidered potli','Accessories',890,'Olive · Brocade',['One size'],[12],[0,1,2],7],
 ['Jharokha jhumkas','Jewellery',1190,'Gold · Brass',['One size'],[9],[0,1,2],9],
 ['Sindoor printed saree','Sarees',4490,'Vermilion · Printed silk',['Free size'],[5],[0,1],16],
 ['Gulabi dupatta','Accessories',990,'Peach · Chiffon',['One size'],[10],[1,2],8]
];
const baseCount=icmRows.length;
const validTitle=t=>typeof t==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9 -]{2,44}$/.test(t);
const icmIds=icmRows.map((_,i)=>7+i);
const icm={name:'ICM Madhubani',ids:icmIds,line:'Ishani Collection Mithila'};
const isICM=p=>icmIds.includes(p.id);
const stages=['New','Accepted','Packed','Shipped','Delivered','Return requested','Return approved','Returned','Cancelled'];
function seedICM(){
  return {
    items:icmRows.map(row=>({price:row[2],stock:[...row[5]],active:true})),
    sale:false,dispatch:2,returns:7,
    orders:[0,1,2,3,4,5,7,4].map((stage,i)=>({
      id:1008-i,stage,lines:[{id:7+i,size:0,qty:1,price:icmRows[i][2]}]
    }))
  };
}
function readICM(){
  try{
    const raw=localStorage.getItem(icmKey);
    if(!raw||raw.length>2000000)return seedICM();
    const v=JSON.parse(raw);
    const valid=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max;
    if(!v||!Array.isArray(v.items)||v.items.length<baseCount||v.items.length>baseCount+30)return seedICM();
    const rows=icmRows.slice();
    for(const a of v.items.slice(baseCount)){
      if(!validTitle(a.name)||!valid(a.template,baseCount-1))return seedICM();
      rows.push([a.name,...icmRows[a.template].slice(1)]);
    }
    if(v&&typeof v.sale==='boolean'&&[1,2,3,5].includes(v.dispatch)&&[3,7,10,14].includes(v.returns)&&
      Array.isArray(v.items)&&v.items.length===rows.length&&v.items.every((a,i)=>typeof a.active==='boolean'&&valid(a.price,999999)&&a.price>0&&
      Array.isArray(a.stock)&&a.stock.length===rows[i][5].length&&a.stock.every(n=>valid(n,999999)))&&
      Array.isArray(v.orders)&&v.orders.length&&v.orders.length<=5000&&new Set(v.orders.map(o=>o.id)).size===v.orders.length&&v.orders.every(o=>valid(o.id,99999999)&&valid(o.stage,8)&&Array.isArray(o.lines)&&o.lines.length&&o.lines.length<=200&&new Set(o.lines.map(l=>l.id+'-'+l.size)).size===o.lines.length&&
        o.lines.every(l=>valid(l.id,rows.length+6)&&l.id>=7&&valid(l.size,rows[l.id-7][4].length-1)&&valid(l.qty,9)&&l.qty>0&&valid(l.price,999999)&&l.price>0))){
      icmRows.push(...rows.slice(baseCount));
      icmIds.push(...rows.slice(baseCount).map((_,i)=>7+baseCount+i));
      return {items:v.items.map((a,i)=>({price:a.price,stock:[...a.stock],active:a.active,...(i>=baseCount?{name:a.name,template:a.template}:{})})),sale:v.sale,dispatch:v.dispatch,returns:v.returns,orders:v.orders.map(o=>({id:o.id,stage:o.stage,lines:o.lines.map(l=>({id:l.id,size:l.size,qty:l.qty,price:l.price}))}))};
    }
  }catch{}
  return seedICM();
}
let practice=readICM();
let lastICMRaw=null;
try{lastICMRaw=localStorage.getItem(icmKey)}catch{}
function currentICM(){
  try{if(localStorage.getItem(icmKey)===lastICMRaw)return true;}catch{}
  alert('Demo data changed in another tab or storage is unavailable. Reload before continuing.');
  return false;
}
const item=p=>practice.items[p.id-7];
const available=(p,i)=>isICM(p)?(item(p).active?item(p).stock[i]:0):9;
const totalStock=p=>item(p).stock.reduce((a,b)=>a+b,0);
const amount=o=>o.lines.reduce((a,l)=>a+l.qty*l.price,0);
const icmRoute='store/icm-madhubani';
function nextDemoOrderId(){
  const max=practice.orders.reduce((n,o)=>Math.max(n,o.id),0);
  return practice.orders.length<5000&&max<99999999?max+1:null;
}
function persistICM(){
  try{const raw=JSON.stringify(practice);if(raw.length>2000000)throw new Error('Demo storage limit');localStorage.setItem(icmKey,raw);lastICMRaw=raw;return true;}catch{alert('Demo storage could not be saved. Changes last until reload.');return false;}
}
function applyICM(){
  for(const id of icmIds){
    const p=pieces[id],a=item(p);
    p.price=practice.sale?Math.max(1,Math.round(a.price*.9)):a.price;
  }
}
function icmBanner(){
  return `<div class="icm-banner"><div><div class="kicker">Registered seller · Demo</div>
    <h2>ICM <i>Madhubani</i></h2><p>Ishani Collection Mithila &nbsp; / &nbsp; Bihar</p>
    <p>${practice.sale?'10% off all active pieces · ':''}Dispatch in ${practice.dispatch} day(s) · ${practice.returns}-day return window</p>
    ${routeLink(icmRoute,'Shop the store ↗')}${routeLink('seller','Seller workspace →')}</div>
    <img alt="Emerald festive drape" src="icm-0.webp"></div>`;
}
// Public Pages rehearsal only: synthetic text and existing sample inventory, no accounts or network writes.
const demoShopDraftKey='ikio.icm.builder.v1';
const demoShopDefault=()=>({headline:'Ishani Collection Mithila',intro:'',theme:'wine',feature:null,sections:[],seoTitle:'',seoDescription:''});
function parseDemoShopDraft(raw){
  try{
    if(!raw||raw.length>4096)return demoShopDefault();
    const d=JSON.parse(raw);
    const text=(v,n)=>typeof v==='string'&&v.length<=n;
    if(!d||!text(d.headline,80)||!d.headline.trim()||!text(d.intro,240)||!['wine','forest','ink'].includes(d.theme)||
      !(d.feature===null||(Number.isInteger(d.feature)&&icmIds.includes(d.feature)))||
      !Array.isArray(d.sections)||d.sections.length>3||new Set(d.sections).size!==d.sections.length||!d.sections.every(x=>['hero','catalogue','about'].includes(x))||
      !text(d.seoTitle,80)||!text(d.seoDescription,160))return demoShopDefault();
    return {headline:d.headline,intro:d.intro,theme:d.theme,feature:d.feature,sections:d.sections,seoTitle:d.seoTitle,seoDescription:d.seoDescription};
  }catch{return demoShopDefault()}
}
function demoShopEditor(){
  const sectionOptions='<option value="">None / default</option><option value="hero">Hero</option><option value="catalogue">Catalogue</option><option value="about">About</option>';
  return `<section class="demo-shop-builder" aria-label="Demo website builder">
    <p>Practice with sample content only. Drafts stay on this browser; nothing is published or sent to a server.</p>
    <div class="demo-shop-grid"><div class="demo-shop-fields">
      <label>Headline <input id="demo-shop-headline" maxlength="80"></label>
      <label>Introduction <textarea id="demo-shop-intro" maxlength="240" rows="3"></textarea></label>
      <label>Palette <select id="demo-shop-theme"><option value="wine">Wine</option><option value="forest">Forest</option><option value="ink">Ink</option></select></label>
      <label>First piece <select id="demo-shop-feature"><option value="">Catalogue order</option></select></label>
      ${[1,2,3].map(n=>`<label>Page section ${n} <select id="demo-shop-section${n}">${sectionOptions}</select></label>`).join('')}
      <label>Export title <input id="demo-shop-title" maxlength="80"></label>
      <label>Export description <textarea id="demo-shop-description" maxlength="160" rows="2"></textarea></label>
      <div class="demo-shop-actions"><button id="demo-shop-save">Save on this browser</button><button id="demo-shop-reload">Load saved draft</button><button id="demo-shop-export">Download HTML</button></div>
      <p role="status" id="demo-shop-status"></p>
    </div><div class="demo-shop-stage"><div class="demo-shop-actions" aria-label="Preview width">
      ${[['100%','Fit'],['768px','Tablet'],['375px','Phone']].map(([width,label],i)=>`<button data-demo-shop-width="${width}" aria-pressed="${i===0}">${label}</button>`).join('')}
    </div><div class="demo-shop-preview" id="demo-shop-preview" inert></div></div></div>
  </section>`;
}
function mountDemoShopEditor(){
  const fields=['headline','intro','theme','feature','section1','section2','section3','title','description'];
  const field=name=>$('demo-shop-'+name);
  const preview=field('preview'),status=field('status');
  let raw=null, storageOK=true;
  const readStored=()=>{try{return localStorage.getItem(demoShopDraftKey)}catch{storageOK=false;return null}};
  raw=readStored();
  const listings=()=>icmIds.map(id=>pieces[id]).filter(p=>p&&item(p).active);
  const fill=d=>{
    field('feature').replaceChildren(new Option('Catalogue order',''));
    for(const p of listings())field('feature').add(new Option(p.name,String(p.id)));
    if(d.feature!==null&&!listings().some(p=>p.id===d.feature))field('feature').add(new Option('Unavailable piece — choose another',String(d.feature)));
    field('headline').value=d.headline;field('intro').value=d.intro;field('theme').value=d.theme;field('feature').value=d.feature??'';
    for(let i=1;i<=3;i++)field('section'+i).value=d.sections[i-1]||'';
    field('title').value=d.seoTitle;field('description').value=d.seoDescription;
  };
  const draft=()=>({headline:field('headline').value.trim(),intro:field('intro').value.trim(),theme:field('theme').value,
    feature:field('feature').value===''?null:Number(field('feature').value),sections:[1,2,3].map(n=>field('section'+n).value).filter(Boolean),
    seoTitle:field('title').value.trim(),seoDescription:field('description').value.trim()});
  const issue=d=>!d.headline?'Enter a headline.':new Set(d.sections).size!==d.sections.length?'Choose each section once.':d.feature!==null&&!listings().some(p=>p.id===d.feature)?'Featured piece is unavailable. Choose another.':'';
  const create=(tag,content)=>{const el=document.createElement(tag);if(content!==undefined)el.textContent=content;return el};
  const paint=d=>{
    preview.replaceChildren();preview.dataset.theme=d.theme;
    const sections=d.sections.length?d.sections:['hero','catalogue'];
    for(const id of [...new Set(sections)]){
      if(id==='hero'){
        const head=create('header');head.append(create('small','ICM Madhubani'),create('h2',d.headline||'Ishani Collection Mithila'));
        if(!sections.includes('about'))head.append(create('p',d.intro));preview.append(head);
      }else if(id==='about'){
        const about=create('section');about.append(create('h3','About the shop'),create('p',d.intro));preview.append(about);
      }else{
        const grid=create('div');grid.className='demo-shop-pieces';
        const list=listings(),featured=list.find(p=>p.id===d.feature);
        const ordered=featured?[featured,...list.filter(p=>p!==featured)]:list;
        for(const p of ordered.slice(0,12)){
          const card=create('article'),img=create('img');img.src=p.img;img.alt='';img.loading='lazy';
          card.append(img,create('p',p.name));grid.append(card);
        }
        if(!ordered.length)grid.append(create('p','No listed demo pieces.'));preview.append(grid);
      }
    }
  };
  const refresh=()=>{
    const d=draft(),problem=issue(d);paint(d);
    field('save').disabled=!storageOK||!!problem;
    field('export').disabled=!!problem;
    status.textContent=problem||(!storageOK?'Browser storage unavailable. Preview remains usable.':JSON.stringify(d)===JSON.stringify(parseDemoShopDraft(raw))?'Saved/default draft.':'Unsaved sample changes.');
  };
  fill(parseDemoShopDraft(raw));refresh();
  for(const name of fields)field(name).addEventListener('input',refresh);
  field('save').onclick=()=>{
    const d=draft();if(issue(d))return;
    if(readStored()!==raw||!storageOK){status.textContent='Saved draft changed in another tab or storage is unavailable. Load saved draft before retrying.';return}
    try{const next=JSON.stringify(d);localStorage.setItem(demoShopDraftKey,next);raw=next;status.textContent='Saved on this browser. Published shop unchanged.'}
    catch{status.textContent='Storage failed. Your edits are still in the preview.'}
  };
  field('reload').onclick=()=>{raw=readStored();fill(parseDemoShopDraft(raw));refresh()};
  for(const button of document.querySelectorAll('[data-demo-shop-width]'))button.onclick=()=>{
    preview.style.width=button.dataset.demoShopWidth;
    for(const other of document.querySelectorAll('[data-demo-shop-width]'))other.setAttribute('aria-pressed',String(other===button));
  };
  field('export').onclick=()=>{
    const d=draft();if(issue(d))return;
    const doc=document.implementation.createHTMLDocument(d.seoTitle||'ICM sample shop');
    const charset=doc.createElement('meta');charset.setAttribute('charset','utf-8');doc.head.prepend(charset);
    const referrer=doc.createElement('meta');referrer.name='referrer';referrer.content='no-referrer';doc.head.append(referrer);
    const meta=doc.createElement('meta');meta.name='description';meta.content=d.seoDescription;doc.head.append(meta);
    const viewport=doc.createElement('meta');viewport.name='viewport';viewport.content='width=device-width,initial-scale=1';doc.head.append(viewport);
    const CSP=doc.createElement('meta');CSP.httpEquiv='Content-Security-Policy';CSP.content="default-src 'none'; img-src "+location.origin+"; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";doc.head.prepend(CSP);
    const style=doc.createElement('style');style.textContent='body{margin:0;font:16px/1.5 Georgia,serif;background:#faf6ee;color:#28232c}header,section{padding:7%;text-align:center}header{color:#fffaf0;background:'+({wine:'#65223b',forest:'#163f38',ink:'#28232c'})[d.theme]+'}h2{font-size:clamp(2rem,6vw,4rem)}.demo-shop-pieces{padding:5%;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:20px}img{width:100%;aspect-ratio:4/5;object-fit:cover}';doc.head.append(style);
    const clone=preview.cloneNode(true);clone.removeAttribute('inert');clone.removeAttribute('style');
    for(const img of clone.querySelectorAll('img'))img.src=new URL(img.getAttribute('src'),location.href).href;
    doc.body.append(doc.importNode(clone,true));const notice=doc.createElement('p');notice.textContent='DEMO · Sample collection, no checkout or real orders.';doc.body.append(notice);
    const link=document.createElement('a');const url=URL.createObjectURL(new Blob(['<!doctype html>'+doc.documentElement.outerHTML],{type:'text/html;charset=utf-8'}));link.href=url;link.download='ICM-demo-shop.html';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
}
const sellerSections=['Overview','Catalogue','Inventory','Orders','Returns','Settlements','Offers','Profile','Shop page'];
const sellerPath=i=>i?'seller/'+slug(sellerSections[i]):'seller';
function sellerPage(){
  const index=sellerSections.findIndex((_,i)=>route===sellerPath(i));
  if(index<0)return false;
  const list=icmIds.map(i=>pieces[i]),orders=practice.orders;
  const open=orders.filter(o=>o.stage<4),returns=orders.filter(o=>[5,6,7].includes(o.stage));
  const delivered=orders.filter(o=>o.stage===4);
  const gross=delivered.reduce((s,o)=>s+amount(o),0);
  const low=list.flatMap(p=>p.sizes.map((size,i)=>({p,size,n:item(p).stock[i]}))).filter(v=>v.n<=2&&item(v.p).active);
  const metrics=[['To fulfil',open.length,3],['Low stock sizes',low.length,2],['Return requests',returns.filter(o=>o.stage!==7).length,4],['Delivered value',money(gross),5]];
  const title=sellerSections[index];
  let body='';
  if(index===0)body=`<div class="metrics">${metrics.map(([label,value,i])=>routeLink(sellerPath(i),label+'<b>'+value+'</b>')).join('')}</div>
    <div class="work-columns"><div><h3>Next dispatches</h3>${open.slice(0,4).map(o=>orderCard(o,'seller')).join('')||'Queue clear'}</div>
    <div><h3>Stock alerts</h3>${low.map(({p,size,n})=>routeLink('seller/inventory',p.name+' · '+size+' · '+n+' left')).join('')||'All sizes above threshold'}</div></div>`;
  if(index===1||index===2)body=`<p>${index===1?'Edit base prices and listing visibility.':'Edit available quantities per size. Stock at two units or fewer triggers an alert.'} Changes apply to this browser.</p>
    <label>Find a piece <input id="stock-search" type="search" placeholder="Product or SKU"></label>
    <div id="stock-list">${list.map(p=>`<article class="stock-row" data-id="${p.id}"><img src="${p.img}" loading="lazy" alt="">
    <div><small>ICM-${100+p.id} / ${p.category}</small><h3>${routeLink(productPath(p),p.name)}</h3>
    ${index===1?`<label>Base ₹ <input type="number" min="1" max="999999" value="${item(p).price}"></label>
      <label><input type="checkbox" ${item(p).active?'checked':''}> Listed</label>`:
      p.sizes.map((s,i)=>`<label>${s} <input type="number" min="0" max="999999" value="${item(p).stock[i]}"></label>`).join('')}
    </div><button data-edit="${p.id}">Save</button></article>`).join('')}</div>`;
  if(index===1&&list.length<baseCount+30)body=`<details class="create"><summary>＋ Create a listing</summary>
   <p>Use a sample photo, material and size set. Add up to 30 pieces on this browser.</p>
   <label>Style <select id="style-source">${icmRows.slice(0,baseCount).map((r,i)=>`<option value="${i}">${r[0]}</option>`).join('')}</select></label>
   <label>Item name <input id="style-name" maxlength="45" placeholder="Mithila festive saree"></label>
   <label>Price ₹ <input id="style-price" type="number" min="1" max="999999" required></label>
   <label>Stock per size <input id="style-stock" type="number" min="0" max="999999" value="1" required></label>
   <button id="create-piece">List in demo</button></details>`+body;
  if(index===3||index===4)body=`<label>Order status <select id="order-status"><option value="">All</option>${stages.map((s,i)=>`<option value="${i}">${s}</option>`).join('')}</select></label>
    <div class="tickets">${(index===4?returns:orders).map(o=>orderCard(o,'seller')).join('')||'No returns'}</div>`;
  if(index===5)body=`<h3>Provisional statement</h3><p>Delivered orders only. Simulated 10% marketplace fee, before taxes and shipping. No funds move.</p>
    <div class="row">Delivered <b>${money(gross)}</b> Fee <b>${money(Math.round(gross*.1))}</b> Estimate <b>${money(gross-Math.round(gross*.1))}</b></div>
    ${delivered.map(o=>`<p>#ICM-${o.id} · ${money(amount(o))}</p>`).join('')}<button id="statement">Download statement ↓</button>`;
  if(index===6)body=`<h3>The Mithila edit</h3><p>10% off every listed ICM piece, rounded to the nearest rupee. Existing orders keep their price.</p><button id="sale">${practice.sale?'End':'Start'} 10% offer</button>`;
  if(index===7)body=`<h3>Ishani Collection Mithila</h3><p>ICM Madhubani · Bihar · DEMO-ICM-001</p><p>Registration is simulated. No identity, tax or banking documents are collected.</p>
    ${[['dispatch',[1,2,3,5]],['returns',[3,7,10,14]]].map(([k,opts])=>`<label>${k==='dispatch'?'Dispatch time':'Return window'} <select id="${k}">${opts.map(n=>`<option value="${n}" ${n===practice[k]?'selected':''}>${n} days</option>`).join('')}</select></label>`).join('')}<button id="policies">Save policies</button>`;
  if(index===8)body=demoShopEditor();
  page(title,`<div class="workspace"><div class="shop-head"><div class="kicker">ICM Madhubani · Seller demo</div>${routeLink(icmRoute,'View store ↗')}</div>
    <nav aria-label="Seller tools">${sellerSections.map((s,i)=>`<a href="?page=${sellerPath(i)}" aria-current="${index===i?'page':'false'}">${s}</a>`).join('')}</nav>
    ${index===0||index===2?'<a class="planning-entry" href="?page=planning">Plan stock by size &nbsp; ↗</a>':''}
    <div id="feedback" role="status"></div>${body}</div>`);
  if(index===8)mountDemoShopEditor();
  if($('stock-search'))$('stock-search').oninput=e=>document.querySelectorAll('.stock-row').forEach(row=>row.hidden=!row.textContent.toLowerCase().includes(e.target.value.toLowerCase()));
  if($('order-status'))$('order-status').onchange=e=>document.querySelectorAll('.ticket').forEach(row=>row.hidden=!!e.target.value&&row.dataset.stage!==e.target.value);
  if($('statement'))$('statement').onclick=()=>{
    const link=document.createElement('a');
    link.download='ICM-demo-deliveries.csv';
    link.href='data:text/csv;charset=utf-8,'+encodeURIComponent('Demo order,Delivered INR\n'+delivered.map(o=>o.id+','+amount(o)).join('\n'));
    link.click();
  };
  return true;
}
const stepNames=['Accept','Pack','Ship','Mark delivered','Request return','Approve return','Receive & restock'];
function orderCard(o,role){
  const seller=role==='seller',next=stepNames[o.stage];
  return `<article class="ticket" data-stage="${o.stage}"><div class="shop-head"><b>#ICM-${o.id}</b><span>${stages[o.stage]}</span></div>
    ${o.lines.map(l=>`<div class="line"><img alt="" src="${pieces[l.id].img}"><div>${pieces[l.id].name}<br><small>${pieces[l.id].sizes[l.size]} × ${l.qty} · ${money(l.price)} each</small></div></div>`).join('')}
    <strong>${money(amount(o))}</strong>
    ${next&&(seller?o.stage!==4:o.stage===4)?`<button data-next="${o.id}">${next}</button>`:''}
    ${o.stage<3?`<button data-cancel="${o.id}">Cancel</button>`:''}</article>`;
}
function demoReview(){
  const lines=[...bag].map(([code,qty])=>{
    const [id,size]=code.split('-').map(Number);
    return {id,size,qty,price:pieces[id].price};
  });
  const eligible=lines.filter(l=>isICM(pieces[l.id]));
  const valid=eligible.length>0&&eligible.every(l=>Number.isInteger(l.qty)&&l.qty>=1&&l.qty<=9&&Number.isSafeInteger(l.price)&&l.price>0&&available(pieces[l.id],l.size)>=l.qty);
  const total=amount({lines:eligible});
  return {eligible,valid,html:lines.map(l=>{
    const p=pieces[l.id];
    return `<div class="row"><img alt="" src="${p.img}"><div>${p.name} · ${p.sizes[l.size]} × ${l.qty}<p>${!isICM(p)?'Other store · stays in bag':available(p,l.size)<l.qty?'Stock changed · edit quantity':'ICM Madhubani'}</p></div><b>${money(l.price*l.qty)}</b></div>`;
  }).join('')+`<p class="total">ICM demo total ${money(total)}</p>
    <p>Practice checkout · Fictional delivery in Madhubani, Bihar. No payment, shipment or personal details.</p>
    ${eligible.length?`<button class="primary" id="simulate" ${valid?'':'disabled'}>Simulate ICM order →</button>`:routeLink(icmRoute,'Add a piece from ICM Madhubani ↗')}
    ${routeLink('cart','Edit bag ↗')}`};
}
function practiceClick(e){
  const b=e.target.closest('button');
  if(!b)return;
  const d=b.dataset;
  if(b.id==='create-piece'){
    if(!currentICM())return;
    if(route!=='seller/catalogue'||!b.isConnected||practice.items.length>=baseCount+30)return;
    const name=$('style-name').value.trim(),template=+$('style-source').value;
    if(!Number.isInteger(template)||template<0||template>=baseCount)return;
    if(!validTitle(name)||pieces.some(p=>slug(p.name)===slug(name))){
      $('feedback').textContent='Use a unique name with 3–45 letters, spaces, digits or hyphens.';return;
    }
    if(!$('style-price').reportValidity()||!$('style-stock').reportValidity())return;
    const stock=icmRows[template][4].map(()=>+$('style-stock').value);
    practice.items.push({name,template,price:+$('style-price').value,stock,active:true});
    if(!persistICM()){practice.items.pop();$('feedback').textContent='Product not saved. Try again.';return;}
    location.assign('?page=product/icm-custom-'+practice.items.length);
    return;
  }
  if(b.id==='simulate'){
    if(route!=='checkout'||b.disabled||!b.isConnected)return;
    if(!currentICM())return;
    const {eligible,valid}=demoReview();
    if(!valid){renderRoute();return;}
    const id=nextDemoOrderId();
    if(id===null||eligible.length>200){alert('Demo order limit reached. Clear demo data before placing more orders.');return;}
    b.disabled=true;
    for(const l of eligible){
      item(pieces[l.id]).stock[l.size]-=l.qty;
    }
    practice.orders.unshift({id,stage:0,lines:eligible});
    if(!persistICM()){
      practice.orders.shift();
      for(const l of eligible)item(pieces[l.id]).stock[l.size]+=l.qty;
      b.disabled=false;return;
    }
    for(const l of eligible)bag.delete(l.id+'-'+l.size);
    save();go('orders');return;
  }
  if(d.next||d.cancel){
    if(!currentICM())return;
    const o=practice.orders.find(o=>o.id===Number(d.next||d.cancel));
    const card=b.closest('.ticket');
    const seller=route==='seller'||route.startsWith('seller/');
    const buyer=route==='orders'||route==='returns';
    if(!o||!card||!b.isConnected||b.disabled||(!seller&&!buyer)||o.stage>=7||Number(card.dataset.stage)!==o.stage)return;
    if(d.cancel&&o.stage>=3)return;
    if(!d.cancel&&(!stepNames[o.stage]||(seller?o.stage===4:o.stage!==4)))return;
    const previous=o.stage;
    const next=d.cancel?8:o.stage+1;
    if(next===7||next===8){
      const restore=new Map();
      for(const l of o.lines){const code=l.id+'-'+l.size;restore.set(code,(restore.get(code)||0)+l.qty);}
      for(const [code,qty] of restore){const [id,size]=code.split('-').map(Number);if(item(pieces[id]).stock[size]+qty>999999){alert('Stock limit exceeded. Adjust inventory before completing this action.');return;}}
      for(const [code,qty] of restore){const [id,size]=code.split('-').map(Number);item(pieces[id]).stock[size]+=qty;}
    }
    b.disabled=true;o.stage=next;
    if(!persistICM()){
      o.stage=previous;
      if(next===7||next===8)for(const l of o.lines)item(pieces[l.id]).stock[l.size]-=l.qty;
      b.disabled=false;return;
    }
    if(route==='seller')renderRoute();
    else {
      card.outerHTML=orderCard(o,route.startsWith('seller/')?'seller':'buyer');
      if($('order-status'))$('order-status').onchange({target:$('order-status')});
    }
    return;
  }
  if(d.edit){
    if(!currentICM())return;
    if(!['seller/catalogue','seller/inventory'].includes(route)||!b.isConnected)return;
    const p=pieces[Number(d.edit)],row=b.closest('article');
    if(!p||!isICM(p)||!row||Number(row.dataset.id)!==p.id)return;
    const inputs=[...row.querySelectorAll('input[type=number]')];
    if(inputs.length!==(route==='seller/catalogue'?1:p.sizes.length))return;
    const invalid=inputs.find(el=>!el.value||!el.checkValidity()||!Number.isInteger(Number(el.value))||Number(el.value)>999999||Number(el.value)<(route==='seller/catalogue'?1:0));
    if(invalid){invalid.required=true;invalid.reportValidity();return}
    const previous={...item(p),stock:[...item(p).stock]};
    if(route==='seller/catalogue'){
      item(p).price=+inputs[0].value;
      item(p).active=row.querySelector('input[type=checkbox]').checked;
    }else item(p).stock=inputs.map(el=>Number(el.value));
    if(!persistICM()){Object.assign(item(p),previous);b.textContent='Retry save';return;}
    applyICM();b.textContent='Saved ✓';
    row.oninput=()=>b.textContent='Save';
    return;
  }
  if(['sale','policies'].includes(b.id)&&!currentICM())return;
  const previous={sale:practice.sale,dispatch:practice.dispatch,returns:practice.returns};
  if(b.id==='sale'&&route==='seller/offers')practice.sale=!practice.sale;
  else if(b.id==='policies'&&route==='seller/profile'){
    const dispatch=+$('dispatch').value,returns=+$('returns').value;
    if(![1,2,3,5].includes(dispatch)||![3,7,10,14].includes(returns))return;
    practice.dispatch=dispatch;
    practice.returns=returns;
  }else return;
  if(!persistICM()){Object.assign(practice,previous);return;}
  applyICM();renderRoute();$('feedback').textContent='Updated in this browser.';
}
function buyerOrders(){
  const orders=practice.orders.filter(o=>route==='orders'||[5,6,7].includes(o.stage));
  page(route==='orders'?'My demo orders':'My demo returns',`<p>Fictional order history · ICM Madhubani · This browser only</p>
  ${routeLink(route==='orders'?'seller/orders':'seller/returns','Switch to seller view ↗')}
  <div class="tickets">${orders.map(o=>orderCard(o,'buyer')).join('')||'No return requests.'}</div>`);
}
