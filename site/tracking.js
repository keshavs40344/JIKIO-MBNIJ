'use strict';
(() => {
  const css=document.createElement('style');
  css.textContent=`
    .ik-tracking{padding:0;margin-top:12px;border-top:1px solid #cfbfae}
    .ik-tracking summary{padding-block:13px;color:#194137;font-weight:600;font-size:14px}
    .ik-tracking summary:focus-visible{outline:2px solid #194137;outline-offset:-2px}
    .ik-tracking ol{margin:6px 0 14px;padding:0;list-style:none;font-size:14px}
    .ik-tracking li{position:relative;padding:0 0 11px 24px;color:#66544f}
    .ik-tracking li:not(:last-child)::before{content:'';position:absolute;left:5px;top:12px;height:100%;width:1px;background:#a59588}
    .ik-tracking li::after{content:'';position:absolute;left:0;top:5px;border-radius:50%;background:#f2ece3;border:1px solid #806b61;width:9px;height:9px}
    .ik-tracking li.done::after,.ik-tracking li[aria-current]::after{background:#194137;border-color:#194137}
    .ik-tracking li[aria-current]{font-weight:700;color:#194137}
    .ik-tracking li[aria-current]::after{box-shadow:0 0 0 3px #19413726}
    .ik-tracking .ik-receipt{background:transparent;color:#451726;padding:8px 0;text-decoration:underline;text-underline-offset:4px}
    .ik-lines>div{display:flex;justify-content:space-between;align-items:baseline;gap:8px;padding:9px 0;border-top:1px solid #cfbfae;font-size:14px;overflow-wrap:anywhere}
    .ik-lines small{display:block}
    .ik-lines b{font-variant-numeric:tabular-nums}
    .ik-printout{display:none}
    @media print{
      body.ik-printing> :not(.ik-printout){display:none!important}
      body.ik-printing{background:#fff;color:#111}
      body.ik-printing .ik-printout{display:block;margin:1cm}
      .ik-printout h2{font-size:24pt}
      .ik-printout p{margin:1em 0}
      .ik-printout .ik-lines>div{break-inside:avoid}
    }`;
  document.head.append(css);

  // Cancellation can happen before acceptance or packing. Never invent prior milestones.
  function progress(stage){
    const path=stage===8?[0,8]:stage>=5?[0,1,2,3,4,5,6,7]:[0,1,2,3,4];
    return path.map(n=>`<li ${n===stage?'aria-current="step"':n<stage?'class="done"':''}>${n===0?'Order placed':stages[n]}${n===stage?' · Current':''}</li>`).join('');
  }
  function charges(order){
    const box=document.createElement('div');
    box.className='ik-lines';
    for(const line of order.lines){
      const p=pieces[line.id],row=document.createElement('div');
      const label=document.createElement('span'),meta=document.createElement('small');
      label.textContent=p.name;
      meta.textContent=p.sizes[line.size]+' · '+line.qty+' × '+money(line.price);
      label.append(meta);
      const subtotal=document.createElement('b');
      subtotal.textContent=money(line.qty*line.price);
      row.append(label,subtotal);box.append(row);
    }
    box.insertAdjacentHTML('beforeend','<div>Original order total <b>'+money(amount(order))+'</b></div>');
    return box;
  }
  function printReceipt(order){
    const sheet=document.createElement('section');
    sheet.className='ik-printout';
    sheet.innerHTML=`<h2>IKIO · Demo receipt</h2><p>ICM Madhubani · #ICM-${order.id} · ${stages[order.stage]}</p>`;
    sheet.append(charges(order));
    sheet.insertAdjacentHTML('beforeend','<p>Simulation only. No payment or refund was processed. This document has no tax or payment validity.</p>');
    document.body.append(sheet);
    document.body.classList.add('ik-printing');
    try{window.print()}finally{document.body.classList.remove('ik-printing');sheet.remove()}
  }
  function enhance(){
    if(route!=='orders'&&route!=='returns')return;
    const byId=new Map(practice.orders.map(o=>['#ICM-'+o.id,o]));
    for(const card of $('body-copy').querySelectorAll('.tickets .ticket:not(:has(.ik-tracking))')){
      const o=byId.get(card.querySelector('.shop-head b')?.textContent);
      if(!o)continue;
      const details=document.createElement('details');
      details.className='ik-tracking';
      details.innerHTML=`<summary>Track & review order #${o.id}</summary><ol aria-label="Demo order progress">${progress(o.stage)}</ol>`;
      details.append(charges(o));
      const print=document.createElement('button');
      print.type='button';print.className='ik-receipt';print.textContent='Print demo receipt';
      print.onclick=()=>printReceipt(o);
      details.append(print);
      card.append(details);
    }
  }
  // A buyer action replaces just one ticket. Skip mutations caused by our own additions.
  new MutationObserver(records=>{
    if(records.some(r=>r.target===$('body-copy')||r.target.classList.contains('tickets')))enhance();
  }).observe($('body-copy'),{childList:true,subtree:true});
  enhance();
})();
