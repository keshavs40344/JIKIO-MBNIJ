'use strict';
// Allocate one unit at a time to the shallowest listed sizes before filling deeper stock.
function allocateRestock(rows,target,limit){
  const plan=rows.filter(r=>r.stock<target)
    .map(r=>({...r,need:target-r.stock,add:0}))
    .sort((a,b)=>a.stock-b.stock||a.id-b.id||a.i-b.i);
  for(let level=0;level<target && limit>0;level++){
    for(const r of plan){
      if(limit<=0||r.stock>level)break;
      r.add++;
      limit--;
    }
  }
  return plan;
}

function renderPlanning(){
  const rows=icmIds.flatMap(id=>{
    const p=pieces[id],a=item(p);
    return a.active?p.sizes.map((size,i)=>({
      id,i,sku:'ICM-'+(100+id),name:p.name,category:p.category,size,stock:a.stock[i],img:p.img
    })):[];
  });
  const categories=[...new Set(rows.map(r=>r.category))];
  page('Restock planner',`<section class="icm-plan" aria-label="ICM Madhubani demo">
    <div class="plan-tools"><a href="?page=seller">← Seller workspace</a><span>ICM Madhubani · Demo</span></div>
    <p>Plan a delivery for listed sizes. Empty sizes get a unit first, then the lowest stock gets the next round. Ties follow catalogue order. Filters recalculate the plan.</p>
    <div class="plan-filters">
      <label>Find a piece<input type="search" placeholder="Name or SKU" id="plan-search"></label>
      <label>Department<select id="plan-category"><option value="">All departments</option>${categories.map(c=>`<option>${c}</option>`).join('')}</select></label>
      <label>Target per size<select id="plan-target"><option>2</option><option selected>3</option><option>5</option><option>10</option></select></label>
      <label>Delivery limit<select id="plan-limit"><option value="">No limit</option>${[5,10,20,50,100].map(n=>`<option value="${n}">${n} units</option>`).join('')}</select></label>
    </div>
    <div id="plan-summary" role="status" aria-atomic="true"></div>
    <div class="plan-tools"><p>Only sizes below target appear. Exporting leaves stock unchanged and places no orders.</p>
      <button type="button" id="plan-export">Download plan CSV ↓</button></div>
    <div id="plan-lines"></div>
  </section>`);
  const search=$('plan-search'),department=$('plan-category'),target=$('plan-target'),limit=$('plan-limit'),download=$('plan-export');
  const filters={department,target,limit};
  const params=new URLSearchParams(location.search);
  for(const [name,control] of Object.entries(filters)){
    if([...control.options].some(o=>o.value===params.get(name)))control.value=params.get(name);
  }
  function refresh(){
    const state=new URLSearchParams({page:'planning'});
    for(const [name,control] of Object.entries(filters)){
      if(control.value)state.set(name,control.value);
    }
    if(location.search!=='?'+state)history.replaceState(history.state,'','?'+state);
    const query=search.value.trim().toLowerCase();
    const matching=rows.filter(r=>(!department.value||r.category===department.value)&&
      (r.sku+' '+r.name).toLowerCase().includes(query));
    const goal=Number(target.value);
    const plan=allocateRestock(matching,goal,Number(limit.value)||Infinity);
    const total=key=>plan.reduce((n,r)=>n+r[key],0);
    const need=total('need'),add=total('add');
    $('plan-summary').innerHTML=[['Sizes below target',plan.length],['Units needed',need],['Planned units',add],['Still short',need-add]]
      .map(([label,n])=>`<div>${label}<strong>${n}</strong></div>`).join('');
    $('plan-lines').innerHTML=plan.length?plan.map(r=>`<article>
        <img width="56" height="72" src="${r.img}" loading="lazy" alt="">
        <div><strong>${r.name}</strong><small>${r.sku} · ${r.size}</small></div>
        <div>${r.stock?'In stock '+r.stock:'Sold out'}<small>Need ${r.need}</small></div>
        <div><b>Plan +${r.add}</b><small>After delivery ${r.stock+r.add}</small></div>
        <a href="?page=seller/inventory&amp;sku=${r.id}&amp;size=${r.i}" aria-label="Review ${r.name} size ${r.size} in inventory">Inventory ↗</a>
      </article>`).join(''):matching.length?'All matching sizes meet the target.':'No listed sizes match your filters.';
    download.disabled=!plan.length;
    download.onclick=()=>{
      const cells=[['SKU','Demo item','Category','Size','On hand','Target','Need','Planned','Still short'],
        ...plan.map(r=>[r.sku,r.name,r.category,r.size,r.stock,goal,r.need,r.add,r.need-r.add])];
      const csv=cells.map(line=>line.map(cell=>'"'+String(cell).replace(/^([\s]*[=+@-])/,"'$1").replaceAll('"','""')+'"').join(',')).join('\r\n');
      const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
      const a=document.createElement('a');
      a.href=url;
      a.download='icm-demo-restock.csv';
      a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
  }
  search.oninput=refresh;
  department.onchange=target.onchange=limit.onchange=refresh;
  refresh();
}
