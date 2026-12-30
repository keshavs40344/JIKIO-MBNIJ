'use strict';

// Read-only projections. The three lookbooks have no order or inventory ledger.
function operationsPage(){
  const listed=pieces.filter(p=>!isICM(p)||item(p).active);
  const managed=listed.filter(isICM);
  const counts=stores.map(s=>listed.filter(p=>s.ids.includes(p.id)).length);
  const departments=categories.slice(1).map(name=>({
    name,count:listed.filter(p=>p.category===name).length
  })).sort((a,b)=>b.count-a.count);
  const allSizes=icmIds.flatMap(id=>item(pieces[id]).stock);
  const sizes=managed.flatMap(p=>item(p).stock.map((qty,i)=>({qty,id:p.id,i})));
  const alerts=sizes.filter(s=>s.qty<3).sort((a,b)=>a.qty-b.qty);
  const orders=practice.orders;
  const pending=orders.filter(o=>o.stage<3).length;
  const shipped=orders.filter(o=>o.stage===3).length;
  const returning=orders.filter(o=>o.stage===5||o.stage===6).length;
  const delivered=orders.filter(o=>o.stage===4).length;
  const returned=orders.filter(o=>o.stage===7).length;
  const cancelled=orders.filter(o=>o.stage===8).length;
  const gross=orders.reduce((sum,o)=>sum+(o.stage===4?amount(o):0),0);
  const metric=(id,path,label,value)=>routeLink(path,label+'<b id="'+id+'">'+value+'</b>');
  const ratio=(label,count,total,path)=>routeLink(path,
    '<span>'+label+' ↗</span><meter aria-label="'+label+' listings" min="0" max="'+Math.max(1,total)+'" value="'+count+'"></meter><b>'+count+'</b>');
  const issue=(path,label,n)=>routeLink(path,'<span>'+label+' ↗</span><b>'+n+'</b>');
  page('Marketplace overview',`<section class="workspace" id="ik-operations" aria-label="Demo operations">
    <style>
      #ik-operations .ops-body{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(360px,100%),1fr));gap:clamp(20px,4vw,60px)}
      #ik-operations .ops-body>div{min-width:0}
      #ik-operations .ops-body a{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:48px;border-bottom:1px solid #dfd2c4;padding:8px 0}
      #ik-operations .ops-body span{flex:1}
      #ik-operations .ops-body h3{margin-top:22px}
      #ik-operations .ops-body b{color:#194137;min-width:2ch;text-align:right}
      #ik-operations .ops-body meter{width:38%;min-width:0;height:14px;accent-color:#194137}
      #ik-operations .metrics b{font-size:clamp(20px,2.7vw,42px);overflow-wrap:anywhere}
      #ik-operations summary{padding:10px 0}
      #ik-operations p{color:#654b46;font-size:14px}
    </style>
    <div class="kicker">Demo · Read only</div>
    <div class="metrics">
      ${metric('ops-listed','shop','Listed pieces',listed.length)}
      ${metric('ops-stores','stores','Stores',stores.length)}
      ${metric('ops-units','seller/inventory','ICM units in stock',allSizes.reduce((n,qty)=>n+qty,0))}
      ${metric('ops-value','seller/settlements','ICM delivered value',money(gross))}
    </div>
    <p>Catalogue counts include sold-out listings. ICM stock includes paused listings; stock alerts cover active listings only. Only ICM tracks orders. Delivered value excludes returns, before fees.</p>
    <div class="ops-body"><div>
      <h3>Listings by store</h3>
      ${stores.map((s,i)=>ratio(s===icm?'ICM demo':s.name+' (lookbook)',counts[i],listed.length,storePath(s))).join('')}
      <h3>Category coverage</h3>
      ${departments.map(d=>ratio(d.name,d.count,listed.length,categoryPath(d.name))).join('')}
    </div><div>
      <h3>ICM work queue</h3>
      ${issue('seller/orders','Awaiting dispatch',pending)}
      ${issue('seller/orders','In transit',shipped)}
      ${issue('seller/returns','Open returns',returning)}
      ${issue('seller/orders','Delivered orders',delivered)}
      ${issue('seller/returns','Completed returns',returned)}
      ${issue('seller/orders','Cancelled orders',cancelled)}
      ${issue('seller/orders','All demo orders',orders.length)}
      ${issue('seller/catalogue','Paused listings',icmIds.length-managed.length)}
      ${issue('seller/inventory','Sold-out sizes',alerts.filter(s=>s.qty===0).length)}
      <details open><summary>Low or empty sizes (${alerts.length})</summary>
        <p>Active sizes with two units or fewer. Select a size to view it in seller inventory.</p>
        ${alerts.map(s=>issue('seller/inventory&sku='+s.id+'&size='+s.i,
          'ICM-'+(100+s.id)+' · '+pieces[s.id].sizes[s.i],s.qty+' left')).join('')||'<p>All listed sizes have at least three units.</p>'}
      </details>
    </div></div></section>`);
}
