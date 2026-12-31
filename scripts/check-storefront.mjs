// Run with node --test scripts/check-storefront.mjs. No real users, services or writes.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const code = readFileSync('public/app.js','utf8');
function setup() {
  const nodes = {};
  const document = { readyState:'loading', addEventListener(){}, querySelectorAll:()=>[],
    getElementById:id=>nodes[id] || null, createElement:()=>({}), querySelector:()=>null };
  const ctx = vm.createContext({URLSearchParams, URL, document, window:{}, history:{},
    location:{search:'',origin:'https://example.test'}, console});
  vm.runInContext(code,ctx);
  return {ctx,nodes,state:vm.runInContext('state',ctx)};
}
function item(id,price,qty=1,seller='one') {
  return {product:{id,slug:id,title:'Silk & cotton',categoryId:'linen',sellerId:seller,images:['/a.jpg','/b.jpg']},
    variants:[{id:'v'+id,availableStock:qty,price}],sellerStoreName:'Maker'};
}
test('Price uses the cheapest available option and sorting leaves source order intact',()=>{
  const {ctx}=setup(),a=item('a',5000),b=item('b',2000),c=item('c',1,0);
  a.variants.unshift({price:10,availableStock:0});
  const rows=[a,c,b];
  assert.equal(ctx.listingPrice(a),5000);
  assert.deepEqual(ctx.refineSelection(rows,'low',true),[b,a]);
  assert.deepEqual(ctx.refineSelection(rows,'high',false),[a,b,c]);
  assert.deepEqual(rows,[a,c,b]);
});
test('Suggestions respect seller scope, listing channel, duplicates and stock',()=>{
  const {ctx}=setup(),a=item('a',300),b=item('b',500,1,'two'),c=item('c',320),d=item('d',400);
  c.product.marketplaceListed=false;
  d.product.storeListed=false;
  const rows=[a,b,c,d,c,item('empty',110,0)];
  assert.deepEqual(ctx.relatedSelection(rows,'linen','a','one','store',null,300),[c]);
  assert.deepEqual(ctx.relatedSelection(rows,'linen','a','one','',null,300),[d,b]);
});
test('Catalog renders scoped cards and filters against visible pricing',async()=>{
  const {ctx,nodes,state}=setup();
  for(const id of ['shop-title','shop-desc','shop-breadcrumbs','catalog-products-grid']) nodes[id]={};
  vm.runInContext("activeStore='silks'",ctx);
  state.activePrice='under_5000';
  ctx.fetch=async()=>({ok:true,json:async()=>({success:true,data:[item('good',2500),item('dear',7000)]})});
  await ctx.renderCatalogPage();
  const html=nodes['catalog-products-grid'].innerHTML;
  assert.match(html,/good\?store=silks/);
  assert.doesNotMatch(html,/dear/);
  assert.match(html,/Silk &amp; cotton/);
});
test('Slow category request cannot overwrite latest results',async()=>{
  const {ctx,nodes}=setup();
  for(const id of ['shop-title','shop-desc','shop-breadcrumbs','catalog-products-grid']) nodes[id]={};
  const pending=[];
  ctx.fetch=()=>new Promise(resolve=>pending.push(resolve));
  const first=ctx.renderCatalogPage(),second=ctx.renderCatalogPage();
  const result=id=>({ok:true,json:async()=>({success:true,data:[item(id,800)]})});
  pending[1](result('new')); await second;
  pending[0](result('old')); await first;
  assert.match(nodes['catalog-products-grid'].innerHTML,/product\/new/);
});
test('A double tap sends one repricing request and adds one item',async()=>{
  const {ctx,state}=setup();
  let calls=0;
  ctx.fetch=async()=>{calls++;return {json:async()=>({success:true,data:{items:[{variantId:'v'}]}})}};
  const results=await Promise.all([ctx.addVariantToCart('v'),ctx.addVariantToCart('v')]);
  assert.deepEqual(results,[true,false]);
  assert.equal(calls,1);
  assert.equal(state.cart[0].quantity,1);
});
test('Stock rejection rolls back the bag',async()=>{
  const {ctx,state}=setup();
  ctx.fetch=async()=>({json:async()=>({success:true,data:{items:[]}})});
  assert.equal(await ctx.addVariantToCart('gone'),false);
  assert.equal(state.cart.length,0);
});
test('Seller inventory labels the low-stock boundary without writing stock',()=>{
  const {ctx,nodes}=setup();
  vm.runInContext(readFileSync('src/server/views/seller.js','utf8'),ctx);
  ctx.mountWorklist=()=>{};
  const body=nodes['seller-inventory-table-body']={};
  ctx.renderSellerInventory([item('a',100,0),item('b',100,3),item('c',100,4)]);
  for(const key of ['empty','low','available']) assert.ok(body.innerHTML.includes('data-priority="'+key+'"'));
});
test('Discovery combines occasion, fabric and colour with stock and prices without dropping variants',()=>{
  const {ctx}=setup(),a=item('a',100),b=item('b',500),c=item('c',50);
  for(const row of [a,b,c]){
    row.product.occasion='Wedding';
    row.product.fabricMaterial='Silk';
    row.variants[0].colorName='Gold';
  }
  c.product.fabricMaterial='Cotton';
  a.variants.unshift({availableStock:1,colorName:'Blue',price:1});
  const options={occasion:'Wedding',fabric:'Silk',colour:'Gold'};
  assert.deepEqual(Array.from(ctx.homeMatches([a,b,c],options,true,'high')),[b,a]);
  a.variants[1].availableStock=0;
  assert.deepEqual(Array.from(ctx.homeMatches([a,b,c],options,true,'low')),[b]);
  assert.equal(ctx.homeMatches([a,b,c],{...options,occasion:'Party'},false,'edit').length,0);
  assert.equal(a.variants.length,2);
});

function overviewFixture() {
  const {ctx,nodes,state}=setup();
  ctx.AbortSignal=AbortSignal;
  vm.runInContext(readFileSync('src/server/views/seller.js','utf8'),ctx);
  for(const key of ['orders','inventory','settlements','status']) nodes['hq-'+key]={};
  state.sellerToken='synthetic';
  state.sellerRole='APPROVED_SELLER';
  return {ctx,nodes,state};
}
test('Seller HQ separates paid work by channel and preserves partial results',async()=>{
  const {ctx,nodes}=overviewFixture();
  const calls=[];
  ctx.fetch=async(url,options)=>{
    calls.push([url,options.headers.Authorization,options.cache]);
    const data=url.endsWith('/orders') ? [
      {status:'PLACED',paymentStatus:'PAID',storeSellerId:'one'},
      {status:'PROCESSING',paymentStatus:'PAID'},
      {status:'DELIVERED',paymentStatus:'PAID'},
      {status:'PLACED',paymentStatus:'PENDING'}
    ] : [item('one',1,3),item('two',1,4),item('three',1,0)];
    return {ok:!url.endsWith('/settlements'),json:async()=>({success:true,data})};
  };
  await ctx.loadSellerOverview();
  assert.equal(calls.length,3);
  assert.ok(calls.every(([url,auth,cache])=>url.startsWith('/api/v1/seller/')&&auth==='Bearer synthetic'&&cache==='no-store'));
  assert.equal(nodes['hq-orders'].textContent,'1 storefront · 1 marketplace');
  assert.equal(nodes['hq-inventory'].textContent,'1 low · 1 sold out');
  assert.equal(nodes['hq-settlements'].textContent,'Unavailable');
  assert.match(nodes['hq-status'].textContent,/retry/);
});
test('Seller HQ denies applicants and ignores stale session responses',async()=>{
  const {ctx,nodes,state}=overviewFixture();
  let calls=0,release;
  const pending=new Promise(resolve=>{release=resolve});
  ctx.fetch=async url=>{
    calls++;
    await pending;
    return {ok:true,json:async()=>({success:true,data:url.endsWith('settlements')?{currency:'INR',currentBalance:1200}:[]})};
  };
  state.sellerRole='SELLER_APPLICANT';
  await ctx.loadSellerOverview();
  assert.equal(calls,0);
  state.sellerRole='APPROVED_SELLER';
  const old=ctx.loadSellerOverview();
  state.sellerToken='another-session';
  release();
  await old;
  assert.equal(nodes['hq-settlements'].textContent,'—');
  await ctx.loadSellerOverview();
  assert.equal(nodes['hq-settlements'].textContent,'₹1,200');
  assert.match(nodes['hq-status'].textContent,/Updated/);
});

test('Seller inventory assigns each SKU exactly one channel without duplicating shared stock',()=>{
  const {ctx,nodes}=overviewFixture();
  ctx.mountWorklist=()=>{};
  const body=nodes['seller-inventory-table-body']={};
  const shared=item('s',100,2), direct=item('d',100,0), market=item('m',100,4);
  direct.product.marketplaceListed=false;
  market.product.storeListed=false;
  ctx.renderSellerInventory([shared,direct,market]);
  assert.deepEqual([...body.innerHTML.matchAll(/data-channel="(\w+)" data-priority="(\w+)"/g)]
    .map(match=>match.slice(1)),[['both','low'],['store','empty'],['marketplace','available']]);
  assert.equal((body.innerHTML.match(/Update Stock/g)||[]).length,3);
});

test('Seller orders classify sales origin independently of payment and fulfillment',async()=>{
  const {ctx,nodes}=overviewFixture();
  ctx.mountWorklist=()=>{};
  const body=nodes['seller-orders-table-body']={};
  const order={id:'a',status:'PLACED',paymentStatus:'PAID',netSellerAmount:100,parentOrderNumber:'P',subOrderNumber:'S'};
  ctx.fetch=async()=>({ok:true,json:async()=>({success:true,data:[
    {...order,storeSellerId:'icm',cancellationAllowed:true}, {...order,id:'b',paymentStatus:'PENDING',cancellationAllowed:false}
  ]})});
  await ctx.loadSellerOrders();
  assert.match(body.innerHTML,/data-channel="store" data-priority="action"/);
  assert.match(body.innerHTML,/data-channel="marketplace" data-priority="payment"/);
  assert.equal((body.innerHTML.match(/Start processing/g)||[]).length,1);
  assert.equal((body.innerHTML.match(/Confirm demo cancellation/g)||[]).length,1);
  assert.match(body.innerHTML,/No real refund/);
});

test('Stock edits submit the displayed quantity, dedupe in flight and ignore old session replies',async()=>{
  const {ctx,state}=overviewFixture();
  state.currentPath='/seller'; let resolve, writes=0, reads=0; const messages=[];
  ctx.prompt=()=> '8'; ctx.showToast=m=>messages.push(m); ctx.loadSellerListings=async()=>{reads++};
  ctx.fetch=async(url,options)=>{
    writes++;
    assert.deepEqual(JSON.parse(options.body),{availableStock:8,expectedAvailableStock:5});
    assert.equal(options.headers.Authorization,'Bearer synthetic');
    return new Promise(r=>{resolve=r});
  };
  const first=ctx.promptUpdateStock('variant',5);
  await ctx.promptUpdateStock('variant',5);
  assert.equal(writes,1);
  state.sellerToken='new-session';
  resolve({ok:false,status:409,json:async()=>({success:false,error:{message:'Stock changed'}})});
  await first;
  assert.equal(reads,0); assert.deepEqual(messages,[]);
  state.sellerToken='synthetic';
  ctx.fetch=async()=>({ok:false,status:409,json:async()=>({success:false,error:{message:'Stock changed'}})});
  await ctx.promptUpdateStock('variant',5);
  assert.equal(reads,1); assert.deepEqual(messages,['Stock changed']);
});

function listingFixture() {
  const fixture=overviewFixture();
  const {ctx,nodes}=fixture;
  ctx.mountWorklist=()=>{};
  ctx.showToast=()=>{};
  fixture.catalog=nodes['seller-catalog-table-body']={};
  fixture.inventory=nodes['seller-inventory-table-body']={};
  fixture.response=(storeOnly=false)=>{
    const listing=item('s',100,2);
    listing.product.marketplaceListed=!storeOnly;
    return {ok:true,json:async()=>({success:true,data:[listing]})};
  };
  return fixture;
}

test('Switching to inventory during a channel save cannot restore stale shared stock',async()=>{
  const {ctx,inventory,catalog,response}=listingFixture();
  let finishSave,finishOldRead,reads=0;
  ctx.fetch=async(url,options)=>{
    if(options.method==='PATCH') return new Promise(resolve=>{finishSave=resolve});
    if(++reads===1) return new Promise(resolve=>{finishOldRead=resolve});
    return response(true);
  };
  const select={dataset:{saved:'both',listingChannel:'s'},value:'store'};
  const save=ctx.updateListingChannel(select);
  const stale=ctx.loadSellerListings();
  finishSave({ok:true});
  await save;
  finishOldRead(response());
  await stale;
  assert.match(inventory.innerHTML,/data-channel="store"/);
  assert.match(catalog.innerHTML,/data-saved="store"/);
  assert.equal(select.disabled,false);
});

test('Late seller listing successes and errors cannot overwrite a new session',async()=>{
  for(const fails of [false,true]){
    const {ctx,state,inventory,catalog,response}=listingFixture();
    ctx.fetch=async()=>{if(fails) throw new Error('old session');return response()};
    const request=ctx.loadSellerListings();
    state.sellerToken='second';
    await request;
    assert.equal(inventory.innerHTML,undefined);
    assert.equal(catalog.innerHTML,undefined);
  }
});

test('Rejected channel update restores the selection without reloading stock',async()=>{
  const {ctx}=listingFixture();
  let calls=0;
  ctx.fetch=async()=>{calls++;return {ok:false}};
  const select={dataset:{saved:'both',listingChannel:'s'},value:'store'};
  await ctx.updateListingChannel(select);
  assert.equal(calls,1);
  assert.equal(select.value,'both');
  assert.equal(select.disabled,false);
});

test('A remounted channel control cannot start another save for the same listing',async()=>{
  const {ctx,catalog,response}=listingFixture();
  let release;
  const patches=[];
  ctx.fetch=async(url,options)=>{
    if(options.method!=='PATCH') return response();
    patches.push(url);
    if(url.includes('/s/channel')) return new Promise(resolve=>{release=resolve});
    return {ok:true};
  };
  const first={dataset:{saved:'both',listingChannel:'s'},value:'store'};
  const save=ctx.updateListingChannel(first);
  await ctx.loadSellerListings();
  assert.match(catalog.innerHTML,/data-listing-channel="s" data-saved="both" disabled/);
  const remounted={dataset:{saved:'both',listingChannel:'s'},value:'marketplace'};
  ctx.document.querySelectorAll=()=>[remounted];
  await ctx.updateListingChannel(remounted);
  assert.deepEqual(patches,['/api/v1/seller/products/s/channel']);
  assert.equal(remounted.value,'store');
  assert.equal(remounted.disabled,true);
  await ctx.updateListingChannel({dataset:{saved:'both',listingChannel:'other'},value:'marketplace'});
  assert.equal(patches.length,2);
  release({ok:false});
  await save;
  assert.equal(remounted.disabled,false);
  assert.equal(remounted.value,'both');
  assert.equal(first.value,'both');
  ctx.fetch=async(url,options)=>{
    if(options.method==='PATCH') patches.push(url);
    return {ok:true};
  };
  remounted.value='marketplace';
  await ctx.updateListingChannel(remounted);
  assert.equal(patches.length,3);
  assert.equal(remounted.dataset.saved,'marketplace');
});

test('Conflicting channel update reloads the current listing before retry',async()=>{
  const {ctx,inventory,catalog,response}=listingFixture();
  let calls=0;
  ctx.fetch=async(url,options)=>{
    calls++;
    return options.method==='PATCH'?{ok:false,status:409}:response(true);
  };
  const select={dataset:{saved:'both',listingChannel:'s'},value:'marketplace'};
  await ctx.updateListingChannel(select);
  assert.equal(calls,2);
  assert.match(inventory.innerHTML,/data-channel="store"/);
  assert.match(catalog.innerHTML,/data-saved="store"/);
  assert.equal(select.disabled,false);
});

test('Shop export limits public listings, escapes text and preserves channel links',()=>{
  const {ctx}=overviewFixture();
  const seller={id:'one',storeName:'A & B',storeSlug:'loom'};
  const products=Array.from({length:14},(_,i)=>item('sku'+i,500));
  products[0].product.storeListed=false;
  products[1].product.images=['https://example.org/tracker.jpg'];
  products[13].product.images=['/assets/weave.webp'];
  products.unshift(item('foreign',100,2,'other'));
  const draft={title:'</title><script>alert(1)</script>',intro:'Cotton & silk',theme:'forest',feature:'sku13'};
  const html=ctx.sellerPageMarkup({seller,products},draft);
  assert.match(html,/Cotton &amp; silk/);
  assert.match(html,/A &amp; B/);
  assert.match(html,/https:\/\/example.test\/assets\/weave.webp/);
  assert.match(html,/#163f38/);
  assert.doesNotMatch(html,/<script|sku0\?|foreign|tracker|synthetic|Bearer/);
  assert.equal((html.match(/\?store=loom/g)||[]).length,12);
  assert.ok(html.indexOf('sku13?')<html.indexOf('sku1?'));
  const empty=ctx.sellerPageMarkup({seller,products:[]},{...draft,title:'',theme:'invalid'});
  assert.match(empty,/<h1>A &amp; B<\/h1>/);
  assert.match(empty,/shops\/loom/);
  assert.doesNotMatch(empty,/\/product\//);
});

test('budget edits split boundary prices exactly once and omit unavailable lines',()=>{
  const {ctx}=setup();
  assert.deepEqual([4999,5000,14999,15000,29999,30000,Infinity].map(ctx.priceBand),
    ['under_5000','5000_15000','5000_15000','15000_30000','15000_30000','above_30000','']);
});
test('photo swatches and recent suggestions skip unavailable inventory',()=>{
  const {ctx}=setup(),a=item('a',20),b=item('b',30),c=item('c',40,0);
  a.variants[0].colorHex='#ffffff';b.variants[0].colorHex='#a00000';c.variants[0].colorHex='#990000';
  assert.deepEqual(Array.from(ctx.colourMatches([a,b,c],[153,0,0]),x=>x.row.product.id),['b','a']);
  assert.deepEqual(Array.from(ctx.suggestFromViews([a,b,c],[a]),x=>x.product.id),['b']);
});
test('journal includes only two available marketplace pieces from paired categories',()=>{
  const {ctx}=setup(),a=item('a',2500),b=item('b',800),c=item('c',10,0);
  a.product.categoryId='cat_ethnic';b.product.categoryId=c.product.categoryId='cat_footwear';
  assert.equal(ctx.styleStories([a,c]).length,0);
  assert.equal(ctx.styleStories([a,c,b])[0].accent.product.id,'b');
  b.product.marketplaceListed=false;
  assert.equal(ctx.styleStories([a,b]).length,0);
});
