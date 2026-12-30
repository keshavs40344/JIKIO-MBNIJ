'use strict';

// Curated, fixed catalogue IDs. Availability and prices follow this browser's demo.
function renderAtelier(){
  const looks=[
    ['Emerald hour','Wedding',[7,16,15],'Let the sari take the lead. Keep the neckline bare and carry the olive potli low.'],
    ['Indigo at dusk','Evening',[8,18,15],'Float the peach dupatta over one shoulder to soften the block print.'],
    ['The ivory edit','Festive',[10,12],'Keep the kurta tonal with cream mojaris and a neat turn at the cuff.'],
    ['Vermilion light','Festive',[17,16],'Pin the pleats close and pull your hair back to frame the jhumkas.'],
    ['A forest layer','Evening',[11,10,12],'Wear the jacket open to draw a line of ivory down the centre.'],
    ['Velvet vows','Wedding',[9,15,16],'Set a touch of olive against deep wine and echo the gold in the earrings.']
  ].map(([title,occasion,ids,note],index)=>{
    const items=ids.map(id=>pieces[id]);
    return {title,occasion,items,note,index,total:items.reduce((sum,p)=>sum+p.price,0)};
  }).filter(look=>look.items.every(p=>item(p).active&&totalStock(p)>0));
  const params=new URLSearchParams(location.search);
  page('Style studio',`<div class="atelier">
    <div class="atelier-controls">
      <div><div class="kicker">ICM Madhubani · Demo</div>
      <p>Choose a look, then save its pieces together.</p></div>
      <label>Occasion<select id="atelier-event"><option value="">All occasions</option>
        ${events.map(name=>`<option>${name}</option>`).join('')}</select></label>
      <label>Look budget<select id="atelier-budget"><option value="0">Any budget</option>
        ${[4000,8000,12000].map(n=>`<option value="${n}">Up to ${money(n)}</option>`).join('')}</select></label>
    </div>
    <div class="atelier-meta"><span id="atelier-count" role="status"></span>${routeLink('wishlist','Saved pieces ↗')}</div>
    <div id="atelier-looks"></div>
  </div>`);
  const eventFilter=$('atelier-event'),budget=$('atelier-budget'),grid=$('atelier-looks');
  for(const [field,key] of [[eventFilter,'occasion'],[budget,'budget']]){
    if([...field.options].some(o=>o.value===params.get(key)))field.value=params.get(key);
    field.onchange=update;
  }
  const complete=look=>look.items.every(p=>saved.has(p.id));
  function update(){
    const occasion=eventFilter.value,limit=Number(budget.value);
    const url=new URLSearchParams({page:'studio'});
    if(occasion)url.set('occasion',occasion);
    if(limit)url.set('budget',limit);
    history.replaceState(history.state,'','?'+url);
    const visible=looks.filter(l=>(!occasion||l.occasion===occasion)&&(!limit||l.total<=limit));
    $('atelier-count').textContent=visible.length+' '+(visible.length===1?'look':'looks')+' available';
    grid.innerHTML=visible.map(({title,occasion,items,note,index,total},i)=>`
      <article aria-labelledby="atelier-name-${index}">
        <div class="atelier-photos">
          ${items.map((p,k)=>routeLink(productPath(p),`<img src="${p.img}" alt="${p.name}" loading="${i===0&&k===0?'eager':'lazy'}">`)).join('')}
        </div>
        <div class="atelier-caption">
          <div class="kicker">Nº 0${index+1} · ${occasion}</div>
          <h2 id="atelier-name-${index}">${title}</h2><p>${note}</p>
          <div class="atelier-items">${items.map(p=>routeLink(productPath(p),`<span>${p.name} ↗</span> <span>${money(p.price)}</span>`)).join('')}</div>
          <div class="atelier-total"><span>${items.length} pieces <strong>${money(total)}</strong></span>
            <button data-look-save="${index}" aria-describedby="atelier-name-${index}"></button></div>
        </div>
      </article>`).join('')||(looks.length?
        '<div>No complete look fits these filters. <button data-clear-looks>Clear filters ↗</button></div>':
        '<p>No complete looks are in stock. '+routeLink('shop','Browse individual pieces ↗')+'</p>');
    sync();
  }
  function sync(){
    for(const btn of grid.querySelectorAll('[data-look-save]')){
      const done=complete(looks.find(l=>l.index===+btn.dataset.lookSave));
      btn.textContent=done?'✓ View saved':'♡ Save look';
    }
  }
  grid.onclick=e=>{
    const btn=e.target.closest('button');
    if(!btn)return;
    if(btn.hasAttribute('data-clear-looks')){
      eventFilter.value='';budget.value='0';update();eventFilter.focus();return;
    }
    const look=looks.find(l=>l.index===+btn.dataset.lookSave);
    if(!look)return;
    if(complete(look))return go('wishlist');
    for(const p of look.items)saved.add(p.id);
    save();sync();
    $('atelier-count').textContent=look.title+' saved · '+saved.size+' saved pieces';
  };
  update();
}
