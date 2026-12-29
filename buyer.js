'use strict';
// Product actions for the ICM practice store. PIN examples stay in the current view.
(() => {
  const style = document.createElement('style');
  style.textContent = `
    .buyer-panel{padding:18px 0;border-block:1px solid #d5c7b9;margin:12px 0;line-height:1.55}
    .buyer-panel label{display:block;font-weight:600;margin-bottom:8px}
    .buyer-panel small,.buyer-review small{display:block;color:#644038}
    .buyer-inputs{display:flex;max-width:380px;border:1px solid #a6927d;margin-bottom:7px}
    .buyer-inputs input{width:100%;min-width:0;flex:1;padding:8px 12px;font-size:16px;background:#fff}
    #buyer-check{color:#fff9e8;background:#194137;padding:8px 18px;font-weight:600}
    #buyer-result{font-size:14px;color:#194137}
    #buyer-result:not(:empty){margin-top:12px}
    .buyer-panel [aria-invalid=true]{outline:2px solid #8e2846;outline-offset:-2px}
    .buyer-benefits{display:flex;flex-wrap:wrap;gap:8px 16px;padding:12px 0 0;font-size:13px;color:#194137}
    .buyer-buy{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:18px 0 8px}
    #body-copy .buyer-buy .primary,#buy-now{margin:0;padding:10px 12px;justify-content:center;text-align:center;line-height:1.35}
    #buy-now{background:#efdaab;color:#321c22;border:1px solid #dabc7c;font-weight:600}
    .buyer-review .line{margin:16px 0;padding:16px 0;border-block:1px solid #d5c7b9;overflow-wrap:anywhere}
    .buyer-review .line img{width:84px;height:100px}
    .buyer-review h3{margin:0 0 6px;font-size:23px}
    .buyer-review .primary{margin:18px 0}
    .buyer-review>p{margin:12px 0}
    .buyer-sale{color:#194137;font-size:14px}
    .buyer-sale s{color:#644038;margin-right:8px}
    @media(prefers-reduced-motion:no-preference){#buy-now{transition:background .2s ease}#buy-now:hover{background:#e8c479}}
  `;
  document.head.append(style);

  function estimate(pin){
    if(!/^[1-9]\d{5}$/.test(pin))return '';
    const transit = pin==='847211' ? 1 : /^8[0-5]/.test(pin) ? 2 : 4;
    const days = practice.dispatch + transit;
    return 'Demo arrival in '+days+'–'+(days+2)+' days, including dispatch. Serviceability is simulated.';
  }

  function review(p,size,eta){
    const price=p.price;
    const line={id:p.id,size,qty:1,price};
    panel('Review one piece',`<section class="buyer-review">
      <small>ICM MADHUBANI &nbsp; / &nbsp; PRACTICE CHECKOUT</small>
      <div class="line"><img alt="" src="${p.img}"><div><h3>${p.name}</h3>${p.sizes[size]} · 1 piece</div></div>
      <p>${eta||'Sample dispatch in '+practice.dispatch+' day(s).'}</p>
      <p class="total">Demo total &nbsp; ${money(price)}</p>
      <p>No payment or shipment. Only this piece will be ordered in the demo. Your bag stays unchanged.</p>
      <button class="primary" id="buy-confirm">Simulate order →</button>
      <button id="buy-edit">Back to product</button>
      <p role="status" id="buy-status"></p></section>`);
    $('buy-edit').onclick=()=>modal.close();
    $('buy-confirm').onclick=()=>{
      if(!modal.open||!$('buy-confirm')||$('buy-confirm').disabled||route!==productPath(p))return;
      if(!currentICM())return;
      $('buy-confirm').disabled=true;
      if(p.price!==price||!Number.isSafeInteger(price)||price<=0||available(p,size)<1){
        $('buy-status').textContent='Price or availability changed. Recheck the product.';
        return;
      }
      const id=nextDemoOrderId();
      if(id===null){$('buy-status').textContent='Demo order limit reached. Clear demo data before placing more orders.';return;}
      item(p).stock[size]--;
      practice.orders.unshift({id,stage:0,lines:[line]});
      if(!persistICM()){
        practice.orders.shift();item(p).stock[size]++;
        $('buy-confirm').disabled=false;
        $('buy-status').textContent='Order not saved. Inventory restored. Try again.';return;
      }
      go('orders');
    };
  }

  function enhance(){
    const layout=$('body-copy').querySelector('.product-layout');
    if(!layout||layout.querySelector('.buyer-buy'))return;
    const p=pieces.find(q=>productPath(q)===route);
    if(!p||!isICM(p))return;
    const add=$('add'),size=$('size');
    const price=layout.querySelector('.info strong');
    if(practice.sale&&item(p).price>p.price){
      price.insertAdjacentHTML('afterend',`<span class="buyer-sale"><s>${money(item(p).price)}</s>Save ${money(item(p).price-p.price)} on this piece</span>`);
    }
    const actions=document.createElement('div');
    actions.className='buyer-buy';
    add.before(actions);
    actions.append(add);
    actions.insertAdjacentHTML('beforeend','<button id="buy-now" type="button">Buy now · Demo</button>');
    const buy=$('buy-now');
    buy.disabled=add.disabled;
    const policy=layout.querySelector('.info details:last-of-type + p');
    if(policy&&policy.textContent.startsWith('Sample dispatch'))policy.remove();
    layout.querySelector('.info details').insertAdjacentHTML('beforebegin',`
      <section class="buyer-panel" aria-label="Delivery preview">
        <label for="buyer-pin">Delivery estimate</label>
        <div class="buyer-inputs">
          <input id="buyer-pin" inputmode="numeric" autocomplete="off" maxlength="6" placeholder="6-digit PIN" aria-describedby="buyer-hint buyer-result">
          <button type="button" id="buyer-check">Check</button>
        </div>
        <small id="buyer-hint">Try 847211 for Madhubani or 110001 for Delhi. Sample estimates only.</small>
        <p role="status" id="buyer-result"></p>
        <div class="buyer-benefits"><span>Dispatch in ${practice.dispatch} day(s)</span><span>${practice.returns}-day demo returns</span><span>Size-wise stock</span></div>
      </section>`);
    const field=$('buyer-pin'),result=$('buyer-result');
    const check=()=>{
      const eta=estimate(field.value.trim());
      field.setAttribute('aria-invalid',String(!eta));
      result.textContent=eta||'Use six digits starting with 1–9.';
      if(!eta)field.focus();
    };
    field.oninput=()=>{field.removeAttribute('aria-invalid');result.textContent=''};
    field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();check()}};
    $('buyer-check').onclick=check;
    buy.onclick=()=>{
      const selected=size.selectedIndex;
      if(selected<0||!available(p,selected))return;
      review(p,selected,estimate(field.value.trim()));
    };
  }
  new MutationObserver(enhance).observe($('body-copy'),{childList:true});
  enhance();
})();
