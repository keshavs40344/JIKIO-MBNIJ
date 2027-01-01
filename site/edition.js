'use strict';
const pieces = [
  ['Katan silk saree','Sarees',14500,'sarees-896.webp','Crimson red · Pure silk',['Free size']],
  ['Chanderi angrakha','Women',8900,'campaign-womens-couture.jpg','Warm ivory · Chanderi silk',['S','M','L']],
  ['Silk bandhgala','Men',19500,'menswear-896.webp','Midnight navy · Tussar silk',['38','40','42']],
  ['Bridal lehenga','Bridal',34000,'bridal-896.webp','Ruby red · Mulberry silk',['Custom fit M']],
  ['Zardozi mojaris','Footwear',3400,'campaign-accessories.jpg','Antique gold · Leather and silk',['UK 8','UK 9','UK 10']],
  ['Madhubani saree','Sarees',15200,'campaign-main-hero.jpg','Madder red · Tussar silk',['Free size']],
  ['Painted silk stole','Accessories',5800,'campaign-accessories.jpg','Ochre · Pure silk',['Free size']]
].map(([name,category,price,img,detail,sizes],id)=>({name,category,price,img,detail,sizes,id}));
icmRows.forEach(([name,category,price,detail,sizes],i)=>{
  pieces.push({name,category,price,detail,sizes,id:i+7,img:'icm-'+(i<baseCount?i:practice.items[i].template)+'.webp'});
});
applyICM();
const covers = [
  [0,'The silk','edit','Crimson silk, gold motifs and a border that catches the light.','#451726'],
  [3,'The bridal','edit','A ruby lehenga framed by the warm glow of a palace courtyard.','#5e271d'],
  [2,'Tailored','evenings','A midnight bandhgala with a high collar and a clean, structured line.','#203b35']
];
const $=id=>document.getElementById(id);
const money=n=>'₹'+n.toLocaleString('en-IN');
const modal=document.querySelector('dialog');
let slide=0,category='All',saved=new Set(),bag=new Map();
const key='ikio.pages.preview.v1';
const savedGroups=new Map();
try {
  const data=JSON.parse(localStorage.getItem(key));
  if(data){
    saved=new Set(data.saved.filter(id=>Number.isInteger(id)&&pieces[id]));
    if(Array.isArray(data.groups))for(const pair of data.groups){
      if(Array.isArray(pair)&&saved.has(pair[0])&&typeof pair[1]==='string'&&pair[1].length<=40)savedGroups.set(...pair.slice(0,2));
    }
    for(const [code,n] of data.bag) {
      if(pieces.some(p=>p.sizes.some((_,i)=>code===p.id+'-'+i))&&Number.isInteger(n)&&n>=1&&n<=9)bag.set(code,n);
    }
  }
} catch { /* Private browsing can still use memory. */ }
function badges(){
  $('saved').querySelector('span').textContent=saved.size;
  $('bag').querySelector('span').textContent=[...bag.values()].reduce((n,v)=>n+v,0);
}
function save(){
  badges();
  for(const id of savedGroups.keys())if(!saved.has(id))savedGroups.delete(id);
  try{localStorage.setItem(key,JSON.stringify({groups:[...savedGroups],saved:[...saved],bag:[...bag]}))}catch{}
}
function animate(el){el.classList.remove('enter');void el.offsetWidth;el.classList.add('enter')}
function change(step){
  slide=(slide+step+covers.length)%covers.length;
  const [id,first,last,caption,colour]=covers[slide],p=pieces[id];
  $('cover').style.setProperty('--wine',colour);
  $('copy').innerHTML='<h1>'+first+'<br><i>'+last+'</i></h1><p>'+caption+'</p>';
  $('explore').innerHTML='Explore '+p.category.toLowerCase()+' <span>↗</span>';
  const img=$('photo').querySelector('img');
  img.src=p.img;img.alt=p.name;
  $('progress').textContent=String(slide+1).padStart(2,'0')+' / '+String(covers.length).padStart(2,'0');
  for(const b of $('campaign-index').querySelectorAll('button'))b.setAttribute('aria-pressed',String(Number(b.dataset.look)===slide));
  animate(img);animate($('copy'));
}
$('campaign-index').addEventListener('click',e=>{const b=e.target.closest('button[data-look]');if(!b)return;const n=Number(b.dataset.look);if(Number.isInteger(n)&&n>=0&&n<covers.length&&n!==slide)change(n-slide);});
$('prev').onclick=()=>change(-1);
$('next').onclick=()=>change(1);
$('photo').onclick=()=>detail(pieces[covers[slide][0]]);
let start;
$('photo').addEventListener('touchstart',e=>{start=e.touches.length===1?e.touches[0]:null},{passive:true});
$('photo').addEventListener('touchend',e=>{
  if(!start||!e.cancelable)return;
  const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY;
  if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.6){e.preventDefault();change(dx<0?1:-1)}
  start=null;
},{passive:false});
const slug=name=>name.toLowerCase().replaceAll(' ','-');
const stores=[icm,
  {name:'Tana Studio',ids:[0,5,6],line:'Silk drapes and painted accents'},
  {name:'Meher Atelier',ids:[1,3],line:'Occasionwear in ivory and ruby'},
  {name:'Dusk House',ids:[2,4],line:'Tailoring and finishing touches'}
];
const categories=['All',...new Set(pieces.map(p=>p.category))];
const categoryPath=name=>name==='All'?'shop':'category/'+slug(name);
const productPath=p=>'product/'+(p.id>=7+baseCount?'icm-custom-'+(p.id-6):slug(p.name));
const storePath=store=>'store/'+slug(store.name);
const storeFor=p=>stores.find(store=>store.ids.includes(p.id));
const routeLink=(path,title)=>`<a href="?page=${path}">${title}</a>`;
let route='home',shop=null;
function browse(name){go(categoryPath(name))}
function detail(p){go(productPath(p))}
$('explore').onclick=()=>browse(pieces[covers[slide][0]].category);
$('story').onclick=()=>browse('Accessories');
$('search').onclick=()=>go('search');
$('departments').innerHTML=routeLink(icmRoute,'ICM Madhubani')+routeLink('studio','Style studio')+routeLink('shop','Shop all')+
  categories.slice(1).map(name=>routeLink(categoryPath(name),name)).join('')+
  routeLink('stores','Stores')+routeLink('account','My space');
$('tabs').innerHTML=categories.map(name=>routeLink(categoryPath(name),name)).join('');
function matches(term,category,order,limit=0){
  const words=term.trim().toLowerCase().split(/\s+/);
  return pieces.filter(p=>(!isICM(p)||item(p).active)&&(!limit||p.price<=limit)&&(category==='All'||category===p.category)&&words.every(w=>
    [p.name,p.detail,p.category,storeFor(p).name,...p.occasion].join(' ').toLowerCase().includes(w)))
    .sort((a,b)=>order*(a.price-b.price));
}

const facets=['occasion','fabric','colour'];
const events=['Wedding','Festive','Evening'];
const styling=[
  [0,1],[1,2],[0,2],[0],[0,1,2],[1,0],[1,2]
];
pieces.forEach((p,i)=>{
  p.occasion=(styling[i]||icmRows[i-7][6]).map(n=>events[n]);
  p.fabric=p.detail.split(' · ')[1];
  p.colour=['Red','Ivory','Navy','Red','Gold','Red','Ochre'][i]||p.detail.split(' · ')[0];
});
for(const key of facets){
  const values=[...new Set(pieces.flatMap(p=>p[key]))];
  $(key).add(new Option('All',''));
  for(const value of values)$(key).add(new Option(value,value));
  $(key).onchange=draw;
}
const edits=[3,1,2];
$('campaigns').innerHTML=events.map((name,i)=>`<button data-event="${i}">
  <img loading="lazy" alt="" src="${pieces[edits[i]].img}">
  <span>${name} <i aria-hidden="true">↗</i></span></button>`).join('');
$('campaigns').onclick=e=>{
  const button=e.target.closest('[data-event]');
  if(!button)return;
  const index=Number(button.dataset.event);
  choosePair(index);go('shop&occasion='+events[index]);
  $('occasion').focus({preventScroll:true});
};
function related(p){
  const score=q=>4*(q.category===p.category)+2*(q.fabric===p.fabric)+
    Number(q.colour===p.colour)+q.occasion.filter(x=>p.occasion.includes(x)).length;
  return pieces.filter(q=>q!==p && (!isICM(q)||item(q).active) && score(q)>0).sort((a,b)=>score(b)-score(a)||
    Math.abs(a.price-p.price)-Math.abs(b.price-p.price)).slice(0,3);
}
function compare(p){
  const choices=related(p);
  panel('Compare pieces',`<div class="duo">${[p,...choices.slice(0,1)].map(compareColumn).join('')}</div>
  <label>Compare with <select id="alternative">${choices.map(q=>`<option value="${q.id}">${q.name}</option>`).join('')}</select></label>
  <p>Matched by category, material, colour or occasion. Prices are illustrative.</p>`);
  $('alternative').onchange=()=>{
    document.querySelector('.duo').lastElementChild.outerHTML=compareColumn(pieces[+$('alternative').value]);
  };
}
function compareColumn(p){
  return `<div><button data-show="${p.id}"><img src="${p.img}" alt=""><b>${p.name} ↗</b></button>
    <strong>${money(p.price)}</strong><p>${p.detail}</p><p>${p.sizes.join(' / ')}</p><p>${p.occasion.join(' · ')}</p></div>`;
}
function draw(){
  syncFilters();
  const filtered=matches($('query').value,category,Number($('sort').value),Number($('budget').value))
    .filter(p=>(!shop||shop.ids.includes(p.id))&&facets.every(k=>!$(k).value||[p[k]].flat().includes($(k).value)));
  $('selected').replaceChildren();
  for(const k of [...facets,'budget']){
    const field=$(k);
    if(!field.selectedIndex)continue;
    const chip=document.createElement('button');
    chip.textContent=field.selectedOptions[0].text+' ×';
    chip.onclick=()=>{field.selectedIndex=0;draw();field.focus()};
    $('selected').append(chip);
  }
  for(const tab of $('tabs').children)tab.setAttribute('aria-current',tab.textContent===category?'page':'false');
  $('count').textContent=filtered.length+(filtered.length===1?' piece':' pieces');
  $('grid').innerHTML=filtered.map(p=>`<article>
  <a class="piece" href="?page=${productPath(p)}"><span><img src="${p.img}" loading="lazy" decoding="async" alt=""></span><h3>${p.name}</h3><small>${money(p.price)}</small>
  ${isICM(p)?`<small class="seller-label">ICM Madhubani · ${!totalStock(p)?'Sold out':practice.sale?'10% off':totalStock(p)+' in stock'}</small>`:''}</a>
  <button class="match" data-compare="${p.id}" aria-label="View similar pieces to ${p.name}">View similar ↗</button>
  <button class="heart" data-save="${p.id}" aria-pressed="${saved.has(p.id)}" aria-label="Save ${p.name}">${saved.has(p.id)?'♥':'♡'}</button></article>`).join('')||
  '<div style="grid-column:1/-1">No sample pieces here yet. <button data-reset>View all pieces ↗</button></div>';
}
$('query').oninput=draw;$('sort').onchange=draw;
function toggle(id){
  if(saved.has(id))saved.delete(id);else saved.add(id);
  save();
  const btn=$('grid').querySelector('[data-save="'+id+'"]');
  if(btn){btn.textContent=saved.has(id)?'♥':'♡';btn.setAttribute('aria-pressed',String(saved.has(id)))}
}
$('grid').onclick=e=>{
  const target=e.target.closest('button');if(!target)return;
  if(target.hasAttribute('data-reset'))return browse('All');

  if('compare' in target.dataset)return compare(pieces[+target.dataset.compare]);
  toggle(+target.dataset.save);
};
function panel(title,html){
  $('heading').textContent=title;$('content').innerHTML=html;
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;$('heading').focus({preventScroll:true});
}
$('close').onclick=()=>modal.close();
function renderProduct(p){
  recentIds=[p.id,...recentIds.filter(id=>id!==p.id)].slice(0,4);
  renderRecent();
  page(p.name,`<div class="product-layout"><button id="zoom" aria-label="Enlarge photo" aria-pressed="false"><img class="detail" src="${p.img}" alt="${p.name}"></button>
  <div class="info">${routeLink(storePath(storeFor(p)),storeFor(p).name+' ↗ · Sample store')}
  <p class="occasions">${p.occasion.join(' / ')}</p><p>${p.detail}</p>
  <strong>${money(p.price)}</strong><br><label>Size<select id="size">${p.sizes.map((s,i)=>'<option value="'+i+'">'+s+'</option>').join('')}</select></label>
  <button class="primary" id="add">Add to preview bag</button><button id="keep">${saved.has(p.id)?'Remove from saved':'Save for later'}</button>
  <button class="match" data-compare="${p.id}">Compare similar pieces ↗</button>
  <div id="piece-lookbook"></div>
  <details><summary>Size & fit</summary><p>Illustrative demo measurements only.</p>
  <button id="sample-unit" type="button"></button><table class="sample-fit" id="sample-fit" aria-label="Sample dimensions"></table></details>
  <details><summary>Product questions</summary><p><b>Which finish is shown?</b><br>${p.detail}</p><p><b>Which sizes are listed?</b><br>${p.sizes.join(' · ')}. Select a size to see availability.</p></details>
  <details><summary>About this preview</summary><p>Sample prices and sizes. The campaign images illustrate the collection. No orders or returns are processed here.</p></details>
  ${isICM(p)?`<p>Sample dispatch in ${practice.dispatch} day(s) · ${practice.returns}-day return window</p>`:''}
  <h3 class="also">Style with</h3>${pairButton(pieces[companions[p.id]??icmRows[p.id-7][7]])}</div></div>`);
  if(isICM(p)){
    const size=$('size');
    for(const opt of size.options){
      const qty=available(p,+opt.value);
      opt.textContent+=qty?' · '+qty+' left':' · Sold out';
      opt.disabled=!qty;
    }
    size.onchange=()=>$('add').textContent='Add to preview bag';
    size.selectedIndex=p.sizes.findIndex((_,i)=>available(p,i)>0);
    $('add').disabled=size.selectedIndex<0;
    if($('add').disabled)$('add').textContent='Unavailable';
  }
  mountLens(p);
  mountSampleFit(p);
  $('keep').onclick=()=>{toggle(p.id);$('keep').textContent=saved.has(p.id)?'Remove from saved':'Save for later'};
  $('add').onclick=()=>{
    const code=p.id+'-'+$('size').value;
    if((bag.get(code)||0)>=Math.min(9,available(p,+$('size').value))){
      $('add').textContent='Limit reached · See bag';return;
    }
    bag.set(code,Math.min(9,(bag.get(code)||0)+1));save();go('cart');
  };
}
function showSaved(group=''){
  const names=[...new Set([...saved].map(id=>savedGroups.get(id)).filter(Boolean))].sort();
  if(!names.includes(group))group='';
  const ids=[...saved].filter(id=>!group||savedGroups.get(id)===group);
  page('Saved pieces',ids.map(id=>{
    const p=pieces[id];
    return `<div class="row"><img src="${p.img}" alt=""><div><button data-show="${id}">${p.name}</button><p>${money(p.price)}</p>${isICM(p)&&!item(p).active?'<small>Listing paused</small>':isICM(p)&&!totalStock(p)?'<small>Sold out</small>':''}</div><button data-remove="${id}">Remove</button></div>`;
  }).join('')||'<p>Use the heart on a piece to save it here.</p>');
  if(!saved.size)return;
  const select=document.createElement('select');
  select.setAttribute('aria-label','Filter saved collection');
  select.add(new Option('All saved pieces',''));
  for(const name of names)select.add(new Option(name,name));
  select.value=group;
  select.onchange=()=>showSaved(select.value);
  $('body-copy').prepend(select);
  $('body-copy').querySelectorAll('.row').forEach((row,i)=>{
    const input=document.createElement('input'),button=document.createElement('button');
    input.value=savedGroups.get(ids[i])||'';
    input.maxLength=40;
    input.placeholder='Collection';
    input.setAttribute('aria-label','Collection for '+pieces[ids[i]].name);
    input.style.width='100%';
    button.textContent='Apply collection';
    button.onclick=()=>{
      const name=input.value.trim().slice(0,40);
      if(name)savedGroups.set(ids[i],name);else savedGroups.delete(ids[i]);
      save();showSaved(group);
    };
    row.querySelector('div').append(input,button);
  });
}
function showBag(){
  let total=0;
  const rows=[...bag].map(([code,n])=>{
    const [id,i]=code.split('-'),p=pieces[id];total+=p.price*n;
    return `<div class="row"><img src="${p.img}" alt=""><div>${routeLink(productPath(p),p.name)} · ${p.sizes[i]}<p>${money(p.price*n)}</p>
      <button data-delta="-1" data-code="${code}" aria-label="Decrease quantity">−</button> ${n}
      <button data-delta="1" data-code="${code}" aria-label="Increase quantity" ${n>=Math.min(9,available(p,+i))?'disabled':''}>+</button></div>
      <button data-delta="0" data-code="${code}">Remove</button></div>`;
  }).join('');
  page('Preview bag',(rows?rows+'<p class="total">Sample total &nbsp; '+money(total)+'</p>':'<p>Your preview bag is empty.</p>')+
    (rows?routeLink('checkout','Demo checkout ↗'):'')+
    '<p>Only ICM pieces support simulated orders. No real payments.</p><button class="primary" data-browse>Continue exploring</button>');
}
$('saved').onclick=()=>go('wishlist');$('bag').onclick=()=>go('cart');
$('body-copy').addEventListener('click',handleAction);
$('content').addEventListener('click',handleAction);
function handleAction(e){
  const el=e.target.closest('button');if(!el)return;
  const d=el.dataset;
  if('browse' in d){modal.close();browse('All')}
  if('compare' in d)compare(pieces[+d.compare]);
  if('show' in d)detail(pieces[+d.show]);
  if('remove' in d){saved.delete(+d.remove);save();showSaved()}
  if('code' in d){
    const current=bag.get(d.code);
    if(!Number.isInteger(current))return;
    const [id,size]=d.code.split('-').map(Number),p=pieces[id],delta=Number(d.delta);
    if(!p||!p.sizes[size]||![-1,0,1].includes(delta))return;
    if(delta===1&&current>=Math.min(9,available(p,size)))return;
    const next=delta?current+delta:0;
    if(next>0)bag.set(d.code,next);else bag.delete(d.code);
    save();showBag();
    $('body-copy').querySelector('[data-code="'+d.code+'"][data-delta="'+d.delta+'"]:enabled')?.focus();
  }
}

function mountSampleFit(p){
  const table=$('sample-fit'),unit=$('sample-unit'),selector=$('size');
  let inches=false;
  const measurements=(size,i)=>{
    switch(p.category){
      case 'Sarees':return {Length:550,Width:112};
      case 'Men':return {Chest:102+5*i,Waist:94+5*i,Length:74+i};
      case 'Women':return {Chest:90+5*i,Waist:82+5*i,Length:114+i};
      case 'Kids':return {Chest:60+5*i,Length:52+6*i};
      case 'Bridal':return {Chest:87+5*(p.id===3?1:i),Waist:71+5*(p.id===3?1:i),Length:108};
      case 'Footwear':return {Foot:18.5+Number(size.replace(/\D/g,''))};
      case 'Jewellery':return {Length:5.5,Width:2.5};
      default:return /potli/i.test(p.name)?{Length:22,Width:18}:{Length:200,Width:65};
    }
  };
  const rows=p.sizes.map(measurements),keys=Object.keys(rows[0]);
  const draw=()=>{
    table.replaceChildren();
    const header=table.createTHead().insertRow();
    for(const label of ['Size',...keys]){
      const th=document.createElement('th');th.scope='col';th.textContent=label;header.append(th);
    }
    const body=table.createTBody();
    rows.forEach((row,i)=>{
      const tr=body.insertRow();
      if(i===selector.selectedIndex)tr.setAttribute('aria-current','true');
      tr.insertCell().textContent=p.sizes[i];
      for(const key of keys)tr.insertCell().textContent=inches?Math.round(row[key]/2.54*100)/100:row[key];
    });
    unit.textContent=inches?'Showing inches · Switch to cm':'Showing cm · Switch to inches';
  };
  unit.onclick=()=>{inches=!inches;draw();};
  selector.addEventListener('change',draw);draw();
  const paired=pieces[companions[p.id]??icmRows[p.id-7][7]];
  mountSampleReel($('piece-lookbook'),[p.img,'campaign-craft-storytelling.jpg',paired.img],[p.name,p.detail,'Style with '+paired.name]);
}
const companions=[6,4,4,4,1,6,5];
const pairings=[[3,4],[0,6],[1,4]];
function pairButton(p){
  return `<button class="pair" data-show="${p.id}"><img src="${p.img}" alt="" loading="lazy"><span>${p.name}<small>${money(p.price)}</small></span><span aria-hidden="true">↗</span></button>`;
}
function choosePair(index){
  const items=pairings[index].map(id=>pieces[id]);
  $('pair-img').src=items[0].img;
  $('pair-img').alt=items[0].name;
  $('pair-list').innerHTML=items.map(pairButton).join('')+'<p class="sum">Look total · '+money(items.reduce((n,p)=>n+p.price,0))+'</p>';
  Array.from($('pair-tabs').children).forEach((el,i)=>el.setAttribute('aria-pressed',String(i===index)));
  animate($('pair-img'));
}
Array.from($('pair-tabs').children).forEach((el,i)=>el.onclick=()=>choosePair(i));
let recentIds=[];
function renderRecent(){
  $('history').hidden=route!=='home'||!recentIds.length;
  $('recent').innerHTML=recentIds.map(id=>pairButton(pieces[id])).join('');
}
for(const id of ['pair-list','recent'])$(id).onclick=e=>{
  const button=e.target.closest('[data-show]');
  if(button) detail(pieces[Number(button.dataset.show)]);
};
$('forget').onclick=()=>{ recentIds=[];renderRecent();$('story').focus() };
$('budget').onchange=draw;
$('density').onclick=()=>{
  const large=$('grid').classList.toggle('large');
  $('density').setAttribute('aria-pressed',String(large));
};
$('reset').onclick=()=>go(shop?storePath(shop):'shop');
$('clear-local').onclick=()=>{
  if(!confirm('Reset all demo orders, stock, prices, saved pieces, bag and history here?'))return;
  window.clearParked?.();
  const cleaned=new URL(location.href);
  cleaned.searchParams.delete('query');
  history.replaceState(null,'',cleaned);
  savedGroups.clear(); saved.clear(); bag.clear(); recentIds=[];icmRows.length=baseCount;icmIds.length=baseCount;pieces.length=7+baseCount;practice=seedICM();persistICM();applyICM();
  try{ localStorage.removeItem(key);localStorage.removeItem(demoShopDraftKey) }catch{}
  renderRecent();badges();renderRoute();
};

// Query routes survive refreshes on project Pages without server rewrites.
const controls=['query','occasion','fabric','colour','budget','sort'];
const homeTitle=document.title;
function syncFilters(){
  if($('collection').hidden)return;
  const url=new URL(location.href);
  for(const key of controls){
    const value=$(key).value;
    if(value&&value!=='0')url.searchParams.set(key,value);
    else url.searchParams.delete(key);
  }
  if(url.href!==location.href)history.replaceState(null,'',url);
}
function go(path){
  history.pushState(null,'','?page='+path);
  renderRoute();
  window.scrollTo({top:0,behavior:'instant'});
}
document.addEventListener('click',e=>{
  const link=e.target.closest('a[href^="?page="]');
  if(!link||e.defaultPrevented||e.button||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
  e.preventDefault();
  go(link.getAttribute('href').slice(6));
});
function page(name,html){
  $('screen').hidden=false;
  $('page-title').textContent=name;
  document.title=name+' — IKIO';
  $('body-copy').innerHTML=html;
  $('page-title').focus({preventScroll:true});
}
let editorialLook=0;
function renderEditorial(){
  const [id,first,last,caption]=covers[editorialLook];
  const p=pieces[id], accessory=pieces[editorialLook===2?4:6];
  const root=$('lookbook-content');root.replaceChildren();
  const image=document.createElement('img');image.src=p.img;image.alt=p.name;image.loading='lazy';image.decoding='async';
  const copy=document.createElement('div');copy.className='lookbook-copy';
  const heading=document.createElement('h3');heading.textContent=first+' '+last;
  const description=document.createElement('p');description.textContent=caption;
  copy.append(heading,description);
  for(const piece of [p,accessory]){
    const a=document.createElement('a');a.href='?page='+productPath(piece);a.className='lookbook-piece';
    const thumb=document.createElement('img');thumb.src=piece.img;thumb.alt='';thumb.loading='lazy';
    const label=document.createElement('span');label.textContent=piece.name+' · '+money(piece.price)+' ↗';
    a.append(thumb,label);copy.append(a);
  }
  root.append(image,copy);
  for(const b of $('lookbook-tabs').querySelectorAll('button'))b.setAttribute('aria-pressed',String(Number(b.dataset.editorial)===editorialLook));
}
$('lookbook-tabs').addEventListener('click',e=>{const b=e.target.closest('button[data-editorial]');if(!b)return;const n=Number(b.dataset.editorial);if(!Number.isInteger(n)||n<0||n>=covers.length)return;editorialLook=n;renderEditorial();});
function renderRoute(){
  if(modal.open)modal.close();
  const params=new URLSearchParams(location.search);
  route=params.get('page')||'home';
  const home=route==='home';
  const menu=$('market-menu');menu.open=false;
  if(home){for(const a of $('price-edit').querySelectorAll('a')){const limit=Number(new URL(a.href).searchParams.get('budget'));const count=pieces.filter(p=>(!isICM(p)||item(p).active)&&p.price<=limit).length;a.hidden=!count;a.querySelector('span').textContent=count+' sample pieces · Explore collection ↗';}}
  $('menu-categories').innerHTML=categories.slice(1).map(name=>routeLink(categoryPath(name),name)).join('');
  const lookGrid=$('menu-looks');lookGrid.replaceChildren();
  for(const [id,first,last] of covers){
    const p=pieces[id];if(!p)continue;
    const a=document.createElement('a');a.href='?page='+categoryPath(p.category);
    const img=new Image();img.src=p.img;img.alt='';img.loading='lazy';img.decoding='async';
    const label=document.createElement('span');label.textContent=first+' '+last+' ↗';
    a.append(img,label);lookGrid.append(a);
  }
  $('quick-picks').hidden=!home;
  if(home){
    const tones={Emerald:'#135845',Wine:'#6f1733',Indigo:'#404777',Ivory:'#f8efd9',Gold:'#bf8b38',Peach:'#f1b18d',Olive:'#71713d',Vermilion:'#c33927',Pink:'#d88596',Forest:'#334d38',Navy:'#202c46',Red:'#98142b',Cream:'#f7e9c6',Yellow:'#f1bd2b',Ochre:'#af6e19'};
    const swatches=Object.entries(tones).filter(([tone])=>pieces.some(p=>p.colour===tone&&(!isICM(p)||item(p).active)));
    $('palette').innerHTML='<div class="kicker">Shop by colour</div><nav aria-label="Colour collection">'+swatches.map(([tone,hex])=>routeLink('shop&colour='+tone,'<span style="--tone:'+hex+'"></span>'+tone)).join('')+'</nav>';
    const links=categories.slice(1).map(c=>{
      const p=pieces.find(p=>p.category===c&&isICM(p)&&item(p).active)||pieces.find(p=>p.category===c&&!isICM(p));
      return routeLink(categoryPath(c),(p?'<img alt="" loading="lazy" src="'+p.img+'">':'<span>◇</span>')+c);
    });
    $('quick-picks').innerHTML='<div class="kicker">Shop by department</div><nav aria-label="Category shortcuts">'+links.join('')+'</nav>';
  }
  $('curated-edit').hidden=!home;
  if(home){
    const grid=$('curated-grid');grid.replaceChildren();
    const active=pieces.filter(p=>!isICM(p)||item(p).active);
    const edits=[['The pure silk selection','fabric','Pure silk'],['Everyday cotton','fabric','Cotton'],['The finishing touches','category','Accessories']];
    for(const [title,key,value] of edits){const items=active.filter(p=>[p[key]].flat().includes(value));if(!items.length)continue;
      const a=document.createElement('a');a.href=key==='category'?'?page='+categoryPath(value):'?page=shop&'+key+'='+encodeURIComponent(value);
      const img=new Image();img.src=items[0].img;img.alt='';img.loading='lazy';img.decoding='async';
      const copy=document.createElement('span');const name=document.createElement('strong');name.textContent=title;const info=document.createElement('small');info.textContent=items.length+' sample pieces · Explore collection ↗';copy.append(name,info);a.append(img,copy);grid.append(a);
    }
    $('curated-edit').hidden=!grid.children.length;
  }
  $('fabric-edit').hidden=!home;
  if(home){
    const grid=$('fabric-grid');grid.replaceChildren();
    const groups=new Map();
    for(const p of pieces){if(isICM(p)&&!item(p).active)continue;for(const fabric of [p.fabric].flat()){if(typeof fabric!=='string'||!fabric.trim())continue;if(!groups.has(fabric))groups.set(fabric,[]);groups.get(fabric).push(p);}}
    for(const [fabric,items] of [...groups].sort((a,b)=>b[1].length-a[1].length).slice(0,6)){
      const a=document.createElement('a');a.href='?page=shop&fabric='+encodeURIComponent(fabric);
      const img=new Image();img.src=items[0].img;img.alt='';img.loading='lazy';img.decoding='async';
      const label=document.createElement('span');label.textContent=fabric;const count=document.createElement('small');count.textContent=items.length+' sample pieces · Explore ↗';label.append(count);a.append(img,label);grid.append(a);
    }
    $('fabric-edit').hidden=!grid.children.length;
  }
  $('lookbook-edit').hidden=!home;
  if(home)renderEditorial();
  $('signature-edit').hidden=!home;
  $('studio-services').hidden=!home;
  if(home){
    const grid=$('signature-grid');grid.replaceChildren();
    const selected=new Set();
    for(const p of pieces){
      if(selected.has(p.category)||(isICM(p)&&!item(p).active))continue;
      selected.add(p.category);
      const a=document.createElement('a');a.href='?page='+productPath(p);
      const img=new Image();img.src=p.img;img.alt='';img.loading='lazy';img.decoding='async';
      const title=document.createElement('strong');title.textContent=p.name;
      const meta=document.createElement('small');meta.textContent=p.category+' · '+money(p.price);
      a.append(img,title,meta);grid.append(a);
      if(grid.children.length===8)break;
    }
    $('signature-edit').hidden=!grid.children.length;
  }
  $('designer-edit').hidden=!home;
  if(home){
    const grid=$('designer-grid');grid.replaceChildren();
    for(const store of stores){
      const active=pieces.filter(p=>store.ids.includes(p.id)&&(!isICM(p)||item(p).active));
      if(!active.length)continue;
      const link=document.createElement('a');link.href='?page='+storePath(store);
      const img=new Image();img.src=active[0].img;img.alt='';img.loading='lazy';img.decoding='async';
      const copy=document.createElement('span');copy.className='designer-copy';
      const title=document.createElement('strong');title.textContent=store.name;
      const desc=document.createElement('small');desc.textContent=store.line||'Sample independent store';
      const count=document.createElement('small');count.textContent=active.length+' sample pieces · Explore store ↗';
      const categoriesLabel=document.createElement('small');categoriesLabel.className='designer-categories';categoriesLabel.textContent=[...new Set(active.map(p=>p.category))].join(' · ');
      const media=document.createElement('span');media.className='designer-media';media.append(img);
      if(active.length>1){
        const second=new Image();second.src=active[1].img;second.alt='';second.loading='lazy';second.decoding='async';media.append(second);
      }
      copy.append(title,desc,categoriesLabel,count);link.append(media,copy);grid.append(link);
    }
    $('designer-edit').hidden=!grid.children.length;
  }
  shop=stores.find(s=>storePath(s)===route);
  const piece=pieces.find(p=>productPath(p)===route);
  const department=categories.find(c=>categoryPath(c)===route);
  $('spotlight').hidden=!(home||shop===icm);
  $('spotlight').innerHTML=$('spotlight').hidden?'':icmBanner();
  $('store-filter').hidden=shop!==icm;
  if(shop===icm)$('store-filter').innerHTML=categories.map(c=>routeLink(icmRoute+'&dept='+slug(c),c)).join('');
  const listing=home||department||shop||route==='search';
  for(const id of ['cover','studio-strip','price-edit','palette','edits','outfit','journal'])$(id).hidden=!home;
  $('history').hidden=!home||!recentIds.length;
  $('collection').hidden=!listing;
  $('screen').hidden=true;
  $('body-copy').replaceChildren();
  $('crumbs').innerHTML=routeLink('home','Home')+' / '+routeLink('shop','Collection')+
    (piece?' / '+routeLink(categoryPath(piece.category),piece.category):'');
  for(const link of $('departments').children)
    link.setAttribute('aria-current',link.getAttribute('href')==='?page='+route?'page':'false');
  if(listing){
    category=department||(shop===icm&&categories.find(c=>slug(c)===params.get('dept')))||'All';
    if(shop===icm)for(const a of $('store-filter').children)a.setAttribute('aria-current',a.textContent===category?'page':'false');
    $('tabs').hidden=!!shop;
    const name=shop===icm?(category==='All'?'The collection':category):shop?shop.name:route==='search'?'Search':category==='All'?'Collection':category;
    $('listing-title').textContent=name;
    document.title=home?homeTitle:(shop===icm?'ICM Madhubani · ':'')+name+' — IKIO';
    $('collection').querySelector('.kicker').textContent=shop?'Sample store · '+shop.line:'01 / The selection';
    for(const key of controls){
      const field=$(key);
      field.value=params.get(key)||'';
      if(key!=='query'&&field.selectedIndex<0)field.selectedIndex=0;
    }
    draw();
    if(!home){
      $(route==='search'?'query':'listing-title').focus({preventScroll:true});
      const active=$('tabs').querySelector('[aria-current=page]');
      if(active)$('tabs').scrollLeft=active.offsetLeft-$('tabs').offsetLeft;
    }
  }else if(piece&&isICM(piece)&&!item(piece).active)page('Listing paused',routeLink(icmRoute,'Back to ICM Madhubani'));
  else if(piece)renderProduct(piece);
  else if(route==='studio')renderAtelier();
  else if(route==='planning')renderPlanning();
  else if(route==='operations')operationsPage();
  else if(sellerPage())return;
  else if(route==='wishlist')showSaved();
  else if(route==='cart')showBag();
  else if(route==='stores')page('The stores',`<p>Four sample stores from the IKIO lookbook.</p>
    <div class="houses">${stores.map(s=>`<a href="?page=${storePath(s)}"><img src="${pieces[s.ids[0]].img}" alt=""><h3>${s.name} ↗</h3>${s.line} · ${s.ids.filter(id=>!isICM(pieces[id])||item(pieces[id]).active).length} pieces</a>`).join('')}</div>`);
  else if(route==='account')page('My space','<p>Guest preview · Saved pieces and bag stay in this browser.</p>'+
    ['wishlist','cart','orders','returns','seller','operations','studio','planning'].map((path,i)=>routeLink(path,['Saved pieces','Preview bag','Orders','Returns','Seller workspace','Marketplace overview','Style studio','Stock planner'][i]+' ↗')).join(''));
  else if(route==='orders'||route==='returns')buyerOrders();
  else if(route==='checkout')page('Bag review',demoReview().html);
  else page('Page unavailable',routeLink('shop','Explore all pieces ↗'));
}
$('market-menu').addEventListener('keydown',e=>{if(e.key==='Escape'&&$('market-menu').open){e.preventDefault();$('market-menu').open=false;$('market-menu').querySelector('summary').focus();}});
window.addEventListener('popstate',renderRoute);
$('body-copy').addEventListener('click',practiceClick);
choosePair(0);badges();renderRoute();

/* Progressive editorial motion: content remains visible without animation support. */
if('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches){
  const editorialObserver=new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(!entry.isIntersecting||entry.target.hidden)continue;
      entry.target.classList.add('editorial-arrival');
      editorialObserver.unobserve(entry.target);
    }
  },{threshold:0.12});
  for(const id of ['price-edit','curated-edit','fabric-edit','signature-edit','studio-services','designer-edit','journal']){
    const section=$(id);if(section)editorialObserver.observe(section);
  }
}
