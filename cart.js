'use strict';
(()=>{
  const storage='ikio.parked.v1';
  const parked=new Map();
  const describe=code=>{
    if(typeof code!=='string'||! /^(0|[1-9]\d*)-(0|[1-9]\d*)$/.test(code))return;
    const [id,size]=code.split('-').map(Number),p=pieces[id];
    if(p?.sizes[size])return {p,size};
  };
  try{
    const lines=JSON.parse(localStorage.getItem(storage));
    if(Array.isArray(lines))for(const line of lines){
      if(Array.isArray(line)&&describe(line[0])&&Number.isInteger(line[1])&&line[1]>0&&line[1]<=9)parked.set(line[0],line[1]);
    }
  }catch{}
  window.clearParked=()=>{
    parked.clear();
    try{localStorage.removeItem(storage)}catch{}
  };
  const style=document.createElement('style');
  style.textContent=`
    #bag-cost{background:#f0e9df;padding:18px 22px;margin:24px 0;color:#381a21}
    #bag-cost h3,#parked h3{font-size:26px;margin:6px 0 14px}
    #bag-cost p{display:flex;gap:8px;justify-content:space-between;margin:6px 0;flex-wrap:wrap;font-variant-numeric:tabular-nums}
    #bag-cost p:last-of-type{border-top:1px solid #d2beaf;padding-top:12px}
    #parked{margin:32px 0 0}
    #parked .row{flex-wrap:wrap}
    #parked .row>div{overflow-wrap:anywhere;min-width:min(150px,100%)}
    [data-park],[data-restore],[data-discard]{font-size:14px;color:#672b39;text-decoration:underline;text-underline-offset:4px;margin-right:10px}
    .bag-stock{display:block;color:#8a311b;font-size:14px}
    #bag-feedback:empty{display:none}
    #bag-feedback{padding:12px 0;color:#194137}
  `;
  document.head.append(style);
  const host=$('body-copy');
  function render(){
    if(!['cart','checkout'].includes(route)||$('bag-feedback'))return;
    let base=0,sale=0,other=0,count=0,short=false;
    for(const [code,qty] of bag){
      const {p,size}=describe(code);
      const room=available(p,size);
      if(isICM(p)){
        base+=item(p).price*qty;
        sale+=p.price*qty;
        count+=qty;
        if(room<qty)short=true;
      }else other+=p.price*qty;
      if(route==='cart'){
        const row=host.querySelector('[data-code="'+code+'"]')?.closest('.row');
        if(!row)continue;
        row.querySelector('div').insertAdjacentHTML('beforeend',`
          <button data-park="${code}" aria-label="Save ${p.name} size ${p.sizes[size]} for later">Save for later</button>
          ${room<qty?'<span class="bag-stock">'+(room?'Only '+room+' available. Reduce quantity.':'Unavailable. Remove or save for later.')+'</span>':''}`);
      }
    }
    const total=host.querySelector('.total');
    if(total&&bag.size){
      total.insertAdjacentHTML('afterend',`<section id="bag-cost" aria-label="Price breakdown">
        <h3>Price details</h3>
        <p>ICM subtotal (${count}) <b>${money(base)}</b></p>
        ${base>sale?`<p>Offer savings <b>−${money(base-sale)}</b></p>`:''}
        ${other?`<p>Other stores · stays in bag <b>${money(other)}</b></p>`:''}
        <p>ICM demo checkout <b>${money(sale)}</b></p>
        ${short?'<small class="bag-stock">Resolve stock changes before checkout.</small>':''}
      </section>`);
    }
    host.insertAdjacentHTML('beforeend','<div id="bag-feedback" tabindex="-1" role="status"></div>');
    if(route!=='cart'||!parked.size)return;
    host.insertAdjacentHTML('beforeend',`<section id="parked"><h3>Saved for later</h3><small>On this browser · Current prices · Stock is not reserved</small>
      ${[...parked].map(([code,n])=>{
        const {p,size}=describe(code);
        const room=Math.min(9,available(p,size))-(bag.get(code)||0);
        return `<div class="row"><img src="${p.img}" alt=""><div>${routeLink(productPath(p),p.name)}
          <p>${p.sizes[size]} × ${n} · ${money(p.price*n)}</p>
          <button data-restore="${code}" ${room<=0?'disabled':''}>${room<=0?'Unavailable':room<n?'Move '+room+' to bag':'Move to bag'}</button>
          <button data-discard="${code}">Delete</button></div></div>`;
      }).join('')}</section>`);
  }
  host.addEventListener('click',e=>{
    const button=e.target.closest('[data-park],[data-restore],[data-discard]');
    if(!button||route!=='cart')return;
    const {park,restore,discard}=button.dataset,code=park||restore||discard;
    const {p,size}=describe(code);
    const n=bag.get(code)||0,m=parked.get(code)||0;
    let message;
    if(park){
      const move=Math.min(9-m,n);
      if(!move){$('bag-feedback').textContent='Already saved the maximum of 9 in this size.';$('bag-feedback').focus();return}
      parked.set(code,m+move);
      if(n===move)bag.delete(code);else bag.set(code,n-move);
      message='Saved '+move+' for later.';
    }else if(restore){
      const move=Math.min(9-n,available(p,size)-n,m);
      if(move<=0)return;
      bag.set(code,n+move);
      if(m===move)parked.delete(code);else parked.set(code,m-move);
      message='Moved '+move+' to the bag.';
    }else{parked.delete(code);message='Removed from saved items.'}
    try{localStorage.setItem(storage,JSON.stringify([...parked]))}catch{message+=' Storage unavailable until reload.'}
    save();showBag();render();
    $('bag-feedback').textContent=message;
    $('bag-feedback').focus();
  });
  new MutationObserver(render).observe(host,{childList:true});
  render();
})();
