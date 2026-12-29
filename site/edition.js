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
try {
  const data=JSON.parse(localStorage.getItem(key));
  if(data){
    saved=new Set(data.saved.filter(id=>Number.isInteger(id)&&pieces[id]));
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
  try{localStorage.setItem(key,JSON.stringify({saved:[...saved],bag:[...bag]}))}catch{}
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
  $('progress').textContent='0'+(slide+1)+' / 03';
  animate(img);animate($('copy'));
}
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
function browse(name){
  $('budget').value='0';
  for(const key of facets)$(key).value='';
  category=name;$('query').value='';draw();
  $('collection').scrollIntoView();
  $('tabs').querySelector('[aria-pressed=true]').scrollIntoView({inline:'nearest',block:'nearest'});
}
$('explore').onclick=()=>browse(pieces[covers[slide][0]].category);
$('story').onclick=()=>browse('Accessories');
$('search').onclick=()=>{browse('All');$('query').focus({preventScroll:true})};
for(const name of ['All',...new Set(pieces.map(p=>p.category)),'Jewellery','Kids']){
  const b=document.createElement('button');b.textContent=name;
  b.onclick=()=>browse(name);$('tabs').append(b);
}
function matches(term,category,order,limit=0){
  const words=term.trim().toLowerCase().split(/\s+/);
  return pieces.filter(p=>(!limit||p.price<=limit)&&(category==='All'||category===p.category)&&words.every(w=>
    [p.name,p.detail,p.category,...p.occasion].join(' ').toLowerCase().includes(w)))
    .sort((a,b)=>order*(a.price-b.price));
}

const facets=['occasion','fabric','colour'];
const events=['Wedding','Festive','Evening'];
const styling=[
  [0,1],[1,2],[0,2],[0],[0,1,2],[1,0],[1,2]
];
pieces.forEach((p,i)=>{
  p.occasion=styling[i].map(n=>events[n]);
  p.fabric=p.detail.split(' · ')[1];
  p.colour=['Red','Ivory','Navy','Red','Gold','Red','Ochre'][i];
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
  browse('All');$('occasion').value=events[index];choosePair(index);draw();
  $('occasion').focus({preventScroll:true});
};
function related(p){
  const score=q=>4*(q.category===p.category)+2*(q.fabric===p.fabric)+
    Number(q.colour===p.colour)+q.occasion.filter(x=>p.occasion.includes(x)).length;
  return pieces.filter(q=>q!==p && score(q)>0).sort((a,b)=>score(b)-score(a)||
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
  const filtered=matches($('query').value,category,Number($('sort').value),Number($('budget').value))
    .filter(p=>facets.every(k=>!$(k).value||[p[k]].flat().includes($(k).value)));
  $('selected').replaceChildren();
  for(const k of [...facets,'budget']){
    const field=$(k);
    if(!field.selectedIndex)continue;
    const chip=document.createElement('button');
    chip.textContent=field.selectedOptions[0].text+' ×';
    chip.onclick=()=>{field.selectedIndex=0;draw();field.focus()};
    $('selected').append(chip);
  }
  for(const tab of $('tabs').children)tab.setAttribute('aria-pressed',String(tab.textContent===category));
  $('count').textContent=filtered.length+(filtered.length===1?' piece':' pieces');
  $('grid').innerHTML=filtered.map(p=>`<article>
  <button class="piece" data-open="${p.id}"><span><img src="${p.img}" loading="lazy" decoding="async" alt=""></span><h3>${p.name}</h3><small>${money(p.price)}</small></button>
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
  if(target.dataset.open)return detail(pieces[+target.dataset.open]);
  if('compare' in target.dataset)return compare(pieces[+target.dataset.compare]);
  toggle(+target.dataset.save);
};
function panel(title,html){
  $('heading').textContent=title;$('content').innerHTML=html;
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;$('heading').focus({preventScroll:true});
}
$('close').onclick=()=>modal.close();
function detail(p){
  recentIds=[p.id,...recentIds.filter(id=>id!==p.id)].slice(0,4);
  renderRecent();
  panel(p.name,`<button id="zoom" aria-label="Enlarge photo" aria-pressed="false"><img class="detail" src="${p.img}" alt="${p.name}"></button>
  <p class="occasions">${p.occasion.join(' / ')}</p><p>${p.detail}</p>
  <strong>${money(p.price)}</strong><br><label>Size<select id="size">${p.sizes.map((s,i)=>'<option value="'+i+'">'+s+'</option>').join('')}</select></label>
  <button class="primary" id="add">Add to preview bag</button><button id="keep">${saved.has(p.id)?'Remove from saved':'Save for later'}</button>
  <button class="match" data-compare="${p.id}">Compare similar pieces ↗</button>
  <details><summary>Size & fit</summary><p>${fitNotes[p.id]}</p></details>
  <details><summary>About this preview</summary><p>Sample prices and sizes. The campaign images illustrate the collection. No orders or returns are processed here.</p></details>
  <h3 class="also">Style with</h3>${pairButton(pieces[companions[p.id]])}`);
  $('zoom').onclick=()=>{
    const enlarged=$('zoom').classList.toggle('expanded');
    $('zoom').setAttribute('aria-pressed',String(enlarged));
    $('zoom').setAttribute('aria-label',enlarged?'Reduce photo':'Enlarge photo');
  };
  $('keep').onclick=()=>{toggle(p.id);$('keep').textContent=saved.has(p.id)?'Remove from saved':'Save for later'};
  $('add').onclick=()=>{
    const code=p.id+'-'+$('size').value;
    bag.set(code,Math.min(9,(bag.get(code)||0)+1));save();showBag();
  };
}
function showSaved(){
  panel('Saved pieces',[...saved].map(id=>{
    const p=pieces[id];
    return `<div class="row"><img src="${p.img}" alt=""><div><button data-show="${id}">${p.name}</button><p>${money(p.price)}</p></div><button data-remove="${id}">Remove</button></div>`;
  }).join('')||'<p>Use the heart on a piece to save it here.</p>');
}
function showBag(){
  let total=0;
  const rows=[...bag].map(([code,n])=>{
    const [id,i]=code.split('-'),p=pieces[id];total+=p.price*n;
    return `<div class="row"><img src="${p.img}" alt=""><div>${p.name} · ${p.sizes[i]}<p>${money(p.price*n)}</p>
      <button data-delta="-1" data-code="${code}" aria-label="Decrease quantity">−</button> ${n}
      <button data-delta="1" data-code="${code}" aria-label="Increase quantity" ${n>=9?'disabled':''}>+</button></div>
      <button data-delta="0" data-code="${code}">Remove</button></div>`;
  }).join('');
  panel('Preview bag',(rows?rows+'<p class="total">Sample total &nbsp; '+money(total)+'</p>':'<p>Your preview bag is empty.</p>')+
    '<p>This preview cannot place orders or accept payments.</p><button class="primary" data-browse>Continue exploring</button>');
}
$('saved').onclick=showSaved;$('bag').onclick=showBag;
$('content').addEventListener('click',e=>{
  const el=e.target.closest('button');if(!el)return;
  const d=el.dataset;
  if('browse' in d){modal.close();browse('All')}
  if('compare' in d)compare(pieces[+d.compare]);
  if('show' in d)detail(pieces[+d.show]);
  if('remove' in d){toggle(+d.remove);showSaved()}
  if('code' in d){
    const next=+d.delta?bag.get(d.code)+Number(d.delta):0;
    if(next>0)bag.set(d.code,Math.min(next,9));else bag.delete(d.code);
    save();showBag();
    $('content').querySelector('[data-code="'+d.code+'"][data-delta="'+d.delta+'"]:enabled')?.focus();
  }
});

const fitNotes=[
  'This sample drape has one size. Blouse measurements are unavailable.',
  'Select S, M or L for the sample. Garment measurements are unavailable.',
  'Choose the jacket label 38, 40 or 42. No body measurements are collected.',
  'Only the sample M option is shown. Custom measurements are unavailable.',
  'UK shoe sizing. Choose 8, 9 or 10 in this sample.',
  'One drape size. Blouse measurements are unavailable.',
  'One size. Length and width are unavailable.'
];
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
  $('history').hidden=!recentIds.length;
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
$('reset').onclick=()=>{ $('sort').value='0';browse('All') };
$('clear-local').onclick=()=>{
  if(!confirm('Clear saved items, the preview bag and viewing history on this device?'))return;
  saved.clear(); bag.clear(); recentIds=[];
  try{ localStorage.removeItem(key) }catch{}
  renderRecent();badges();draw();
};
choosePair(0);badges();draw();
