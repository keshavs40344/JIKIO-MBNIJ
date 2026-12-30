'use strict';
(()=>{
  // Each line belongs to one current stage. Stock was already reduced at checkout.
  function movements(){
    const rows=icmIds.flatMap(id=>pieces[id].sizes.map((size,i)=>({
      id,i,size,name:pieces[id].name,stock:item(pieces[id]).stock[i],
      active:item(pieces[id]).active,open:0,delivered:0,pending:0,returned:0,cancelled:0,value:0
    })));
    const byKey=new Map(rows.map(r=>[r.id+'-'+r.i,r]));
    for(const order of practice.orders){
      const stage=order.stage;
      if(!Number.isInteger(stage)||stage<0||stage>8)continue;
      const bucket=stage<4?'open':stage===4?'delivered':stage<7?'pending':stage===7?'returned':'cancelled';
      for(const line of order.lines){
        const row=byKey.get(line.id+'-'+line.size);
        if(!row||!Number.isInteger(line.qty)||line.qty<1||!Number.isSafeInteger(line.price)||line.price<1)continue;
        row[bucket]+=line.qty;
        if(stage===4)row.value+=line.qty*line.price;
      }
    }
    return rows;
  }
  function mount(){
    if(route!=='seller'||document.getElementById('icm-insights'))return;
    const metrics=document.querySelector('#body-copy .workspace .metrics');
    if(!metrics)return;
    const section=document.createElement('section');
    section.id='icm-insights';
    section.setAttribute('aria-label','Inventory insights');
    section.innerHTML=`
      <div class="shop-head"><h3>Stock &amp; sales</h3>
        <a href="?page=seller/inventory">Edit inventory ↗</a></div>
      <label>Show <select id="insight-mode">
        <option value="stock">Reorder list</option><option value="sales">Top deliveries</option>
        <option value="all">All sizes</option></select></label>
      <label>Target per size <select id="insight-target">
        <option>2</option><option selected>3</option><option>5</option><option>10</option></select></label>
      <p class="insight-note">Current order stages · Counts are units. Delivered value excludes orders in the return process. Reorders fill listed sizes to the selected target. Pending returns stay out of stock.</p>
      <p role="status"></p><div class="insight-list"></div>`;
    metrics.after(section);
    const mode=section.querySelector('#insight-mode');
    const target=section.querySelector('#insight-target');
    const list=section.querySelector('.insight-list');
    const sum=(arr,key)=>arr.reduce((n,r)=>n+r[key],0);
    function drawRows(){
      const rows=movements();
      const stock=mode.value==='stock',sales=mode.value==='sales';
      target.parentElement.hidden=!stock;
      const selectedTarget=[2,3,5,10].includes(Number(target.value))?Number(target.value):3;
      const shown=rows.map(r=>({...r,need:r.active?Math.max(0,selectedTarget-r.stock):0}))
        .filter(r=>stock?r.need>0:sales?r.delivered>0:true)
        .sort((a,b)=>stock?b.need-a.need||b.open-a.open:b.value-a.value||b.open-a.open);
      section.querySelector('[role=status]').textContent=stock?
        shown.length?sum(shown,'need')+' units to replenish across '+shown.length+' options':'All listed sizes meet the target':
        sales?sum(shown,'delivered')+' delivered · '+money(sum(shown,'value'))+' before fees':
        sum(shown,'open')+' open · '+sum(shown,'pending')+' awaiting return · '+sum(shown,'returned')+' returned · '+sum(shown,'cancelled')+' cancelled';
      list.innerHTML=shown.map(r=>`<details>
        <summary><span>${r.name} · ${r.size} ${r.active?'':'(paused)'}</span>
        <b>${stock?'Add '+r.need:sales?money(r.value):r.stock+' left'}</b></summary>
        <p>ICM-${100+r.id} · In stock ${r.stock} · Open ${r.open} · Delivered ${r.delivered} · Awaiting return ${r.pending} · Returned ${r.returned} · Cancelled ${r.cancelled}</p>
        <a href="?page=seller/inventory&sku=${r.id}&size=${r.i}">Review this size ↗</a></details>`).join('');
      list.scrollTop=0;
    }
    section.onchange=drawRows;
    drawRows();
  }
  function update(){
    mount();
    if(route!=='seller/inventory')return;
    const params=new URLSearchParams(location.search);
    if(!params.has('sku')||!params.has('size'))return;
    const id=Number(params.get('sku')),i=Number(params.get('size'));
    if(!/^\d+$/.test(params.get('sku'))||!/^\d+$/.test(params.get('size'))||!icmIds.includes(id)||!Number.isInteger(i)||i<0||i>=pieces[id].sizes.length)return;
    const field=document.querySelectorAll('#stock-list [data-id="'+id+'"] input[type=number]')[i];
    if(field){field.focus({preventScroll:true});field.scrollIntoView({block:'center',behavior:'instant'})}
  }
  const styles=document.createElement('style');
  styles.textContent=`
    #icm-insights{border:1px solid #d5c6b8;padding:clamp(14px,2vw,28px);margin-bottom:32px;background:#fffcf8}
    #icm-insights h3{margin:0}
    #icm-insights .insight-note{font-size:13px;color:#664f48}
    #icm-insights [role=status]{font-weight:600;margin:16px 0;color:#194137}
    #icm-insights .insight-list{max-height:300px;overflow:auto;overscroll-behavior:contain}
    #icm-insights summary{overflow-wrap:anywhere}
    #icm-insights summary b{display:inline-block;margin-left:12px;color:#194137}
    #icm-insights details a{display:inline-block;padding:12px 0;text-decoration:underline}
    #stock-list input:focus{outline:3px solid #194137;outline-offset:2px}`;
  document.head.append(styles);
  new MutationObserver(update).observe(document.getElementById('body-copy'),{childList:true});
  update();
})();
