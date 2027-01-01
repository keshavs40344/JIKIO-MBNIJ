import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { verifyPreview } from './verify-ikio-preview.mjs';
import puppeteer from 'puppeteer';
import { createApp } from '../dist/src/server/app.js';
import { FoundationRepository } from '../dist/src/database/repository.js';

const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH ||
  ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(path => existsSync(path));
if (!executablePath) throw new Error('Install Chrome or set PUPPETEER_EXECUTABLE_PATH.');
const repo = new FoundationRepository(undefined, { seedDemoCatalog: true });
const categories = await repo.listCategories();
const paths = categories.map(item => '/category/' + item.id);
process.env.IKIO_EDITORIAL_YOUTUBE_ID = 'DemoVideo01';
process.env.IKIO_EDITORIAL_VIDEO_TITLE = 'Demo styling video';
process.env.IKIO_EDITORIAL_PICK_SLUGS = 'katan-silk-handloom-sari';
const sari=await repo.findProductById('prod_katan_sari');
await repo.sizeCharts.save(sari.id,sari.sellerId,{revision:0,rows:[{size:'Free Size',length:101.6}]});
process.env.IKIO_PUBLIC_TRANSIT_JSON=JSON.stringify({[sari.sellerId]:{'110001':[2,4]}});
await repo.videos.submit(sari.id,sari.sellerId,{revision:0,videoId:'SampleVid01',rightsConfirmed:true});
await repo.videos.review(sari.id,'fixture-admin',{revision:1,decision:'APPROVED'});
const {TokenService}=await import('../dist/src/auth/token.service.js');
const tokenService=new TokenService(crypto.randomUUID(),'15m');
const identity={userId:'fixture-admin',sessionId:crypto.randomUUID(),email:'owner@example.test',role:'SUPER_ADMIN'};
await repo.createUser({id:identity.userId,email:identity.email,role:identity.role,passwordHash:'unused',isActive:true,
  isMfaEnabled:true,createdAt:new Date(),updatedAt:new Date()});
await repo.createSession({id:identity.sessionId,userId:identity.userId,tokenHash:crypto.randomUUID(),
  createdAt:new Date(),expiresAt:new Date(Date.now()+900000)});
const ownerToken=tokenService.signAccessToken(identity);
const app = createApp({ repo,tokenService,allowSimulatedCheckout:true });
let connectionAvailable = true;
const server = createServer((request, response) => {
  if (connectionAvailable) app(request, response);
  else request.socket.destroy();
}).listen(0, '127.0.0.1');
await once(server, 'listening');
let browser;
try {
  browser = await puppeteer.launch({ executablePath, headless: true, pipe: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  await verifyPreview(browser);
  await verifySellerWorkspace(browser);
  await verifyChannelFilters(browser);
  await verifyShopExport(browser);
  const page = await browser.newPage();
  const consoleErrors = [];
  page.on('pageerror', error => consoleErrors.push(error.message));
  page.setDefaultTimeout(12000);
  const origin = 'http://127.0.0.1:' + server.address().port;
  const owner=await browser.newPage();
  owner.setDefaultTimeout(10000);
  owner.on('pageerror',error=>consoleErrors.push(error.message));
  await owner.setViewport({width:375,height:850});
  await owner.goto(origin+'/admin/reviews',{waitUntil:'networkidle0'});
  assert.equal(await owner.$('#buyer-checks'),null);
  await owner.evaluate(async token=>{
    state.adminToken=token;
    await handleRoute('/admin/reviews','');
  },ownerToken);
  await owner.waitForSelector('#buyer-checks summary',{visible:true});
  await owner.click('#buyer-checks summary');
  await owner.click('#check-load');
  await owner.waitForSelector('#check-sku:enabled');
  const chooseSku=async sku=>{
    const choice=await owner.$eval('#check-sku',(el,sku)=>[...el.options].find(o=>o.text.startsWith(sku)).value,sku);
    await owner.select('#check-sku',choice);
    await owner.waitForSelector('#check-fields:enabled');
  };
  await chooseSku('BHS-KATAN-RED-FS');
  assert.match(await owner.$eval('#check-listing',n=>n.textContent),/SampleVid01/);
  await owner.type('#check-cm','101.6');
  assert.match(await owner.$eval('#check-result',n=>n.textContent),/Matches.*40 in/);
  await owner.$eval('#check-cm',n=>{n.value='99';n.dispatchEvent(new Event('input'));});
  assert.match(await owner.$eval('#check-result',n=>n.textContent),/Mismatch/);
  const tryPhoto=async name=>{
    await owner.evaluate(async name=>{
      const file=await (await fetch('/assets/campaigns/campaign-'+name+'.jpg')).blob();
      const transfer=new DataTransfer();
      transfer.items.add(new File([file],'test.jpg',{type:'image/jpeg'}));
      const input=document.getElementById('check-photo');
      input.files=transfer.files;
      await input.onchange();
    },name);
    return owner.$eval('#check-match',n=>n.textContent);
  };
  assert.match(await tryPhoto('sarees'),/Identical/);
  assert.match(await owner.$eval('#check-summary',n=>n.textContent),/No test photos counted/);
  assert.match(await tryPhoto('craft-storytelling'),/first result|comparable covers/);
  assert.match(await tryPhoto('craft-storytelling'),/Already tested/);
  assert.match(await owner.$eval('#check-summary',n=>n.textContent),/Unique test photos: 1/);
  assert.equal(await owner.evaluate(()=>photoOutcome(['a','b'].map(id=>({item:{product:{id}},distance:1})),'b')),'ambiguous');
  await chooseSku('JRW-MOJARI-GOLD-8');
  assert.match(await owner.$eval('#check-listing',n=>n.textContent),/No published video/);
  assert.equal(await owner.$eval('#check-cm',n=>n.disabled),true);
  assert(await owner.$eval('#buyer-checks',el=>el.scrollWidth<=el.clientWidth+1),'owner checks overflow');
  await owner.close();
  console.log('Owner listing checks, duplicate photos, ties and missing evidence verified.');
  const visit = path => page.goto(origin + path, { waitUntil: 'domcontentloaded' });
  const buyer = await browser.newPage();
  buyer.on('pageerror', error => consoleErrors.push(error.message));
  buyer.setDefaultTimeout(10000);
  await buyer.goto(origin+'/search?q='+encodeURIComponent('साड़ी'),{waitUntil:'domcontentloaded'});
  await buyer.waitForSelector('#search-products-grid .product-card');
  await buyer.click('#recent-searches button');
  assert.equal(await buyer.$$eval('#recent-searches a',links=>links.length),0);
  await buyer.evaluate(()=>localStorage.setItem('icm_wishlist',JSON.stringify(['prod_katan_sari','prod_mojaris','prod_chanderi_angrakha','prod_mulberry_lehenga'])));
  await buyer.goto(origin+'/wishlist',{waitUntil:'domcontentloaded'});
  await buyer.waitForSelector('.saved-tools');
  assert.equal(await buyer.$$eval('.saved-tools',nodes=>nodes.length),4);
  await buyer.$$eval('.saved-tools input[type=checkbox]',boxes=>boxes.slice(0,3).forEach(box=>box.click()));
  assert.equal(await buyer.$$eval('#saved-report th[scope=col]',nodes=>nodes.length),3);
  assert.equal(await buyer.$$eval('.saved-tools input:disabled',nodes=>nodes.length),1);
  for(const width of [320,390,768,1024,1440]){
    await buyer.setViewport({width,height:900});
    assert(await buyer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'wishlist overflow '+width);
  }
  await buyer.type('.saved-tools input','<Gold>');
  await buyer.click('.saved-tools button');
  await buyer.reload({waitUntil:'domcontentloaded'});
  await buyer.waitForFunction(()=>document.querySelector('#saved-filter')?.options.length===2);
  await buyer.select('#saved-filter','<Gold>');
  assert.equal(await buyer.$$eval('.saved-tools',nodes=>nodes.length),1);
  assert.equal(await buyer.$$eval('#saved-report table',nodes=>nodes.length),0);
  await buyer.goto(origin+'/',{waitUntil:'domcontentloaded'});
  await buyer.waitForSelector('#style-journal button');
  for(const width of [320,390,768,1024,1440]){
    await buyer.setViewport({width,height:900});
    assert(await buyer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'journal overflow '+width);
  }
  await buyer.click('#style-journal button:nth-child(2)');
  assert.equal(await buyer.$eval('#style-journal h2',node=>node.textContent),'A lighter layer');
  assert.equal(await buyer.$$eval('#style-journal article a',links=>links.length),2);
  await buyer.waitForSelector('#price-edits a');
  await buyer.evaluate(async()=>{
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#8A252C';ctx.fillRect(0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve));
    const transfer=new DataTransfer();
    transfer.items.add(new File([blob],'sample.png',{type:'image/png'}));
    const input=document.querySelector('.colour-finder input');
    input.files=transfer.files;
    input.dispatchEvent(new Event('change'));
  });
  await buyer.waitForSelector('#colour-results a');
  assert.match(await buyer.$eval('#colour-results a',a=>a.textContent),/Crimson Red/);
  assert.equal(await buyer.$eval('.colour-finder input',el=>el.files.length),0);
  await buyer.evaluate(async()=>{
    const blob=await (await fetch('/assets/campaigns/campaign-sarees.jpg')).blob();
    const transfer=new DataTransfer();
    transfer.items.add(new File([blob],'fabric.jpg',{type:'image/jpeg'}));
    document.querySelector('#photo-method').value='whole';
    const input=document.querySelector('.colour-finder input');
    input.files=transfer.files;
    await matchPhoto(input);
  });
  assert.equal(await buyer.$eval('#colour-results a',a=>a.pathname),'/product/katan-silk-handloom-sari');
  assert.match(await buyer.$eval('#colour-status',el=>el.textContent),/Possible category: Banarasi Katan Sarees/);
  await buyer.evaluate(async()=>{
    const img=new Image();
    img.src='/assets/campaigns/campaign-sarees.jpg';
    await img.decode();
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=240;
    const ctx=canvas.getContext('2d');
    ctx.filter='brightness(0.94)';
    ctx.drawImage(img,0,0,240,240);
    const transfer=new DataTransfer();
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.88));
    transfer.items.add(new File([blob],'changed.jpg',{type:'image/jpeg'}));
    const input=document.querySelector('.colour-finder input');
    input.files=transfer.files;
    await matchPhoto(input);
  });
  assert.equal(await buyer.$eval('#colour-results a',a=>a.pathname),'/product/katan-silk-handloom-sari');
  // Re-encoded demo covers test robustness, not generalization to new photos.
  const benchmark=await buyer.evaluate(async()=>{
    const items=state.products.filter(item=>Number.isFinite(listingPrice(item)));
    const counts={matched:0,ambiguous:0,missed:0,unavailable:0,duplicate:0};
    for(const {product} of items){
      const image=new Image();
      image.src=product.images[0];
      await image.decode();
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=240;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.filter='brightness(0.94)';
      ctx.drawImage(image,0,0,240,240);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.88));
      const bitmap=await createImageBitmap(blob,{resizeWidth:48,resizeHeight:48});
      canvas.width=canvas.height=48;
      ctx.drawImage(bitmap,0,0);
      bitmap.close();
      const matches=await rankPhotoPieces(photoFeatures(ctx),()=>true,items);
      const result=photoOutcome(matches,product.id);
      counts[result]++;
      if(result==='ambiguous'&&!matches.some(m=>m.item.product.id===product.id&&m.distance===matches[0].distance))
        throw Error('Expected listing absent from tie');
    }
    return counts;
  });
  console.log('Re-encoded cover results',benchmark);
  assert.ok(benchmark.matched>0&&benchmark.ambiguous>=2);
  assert.equal(benchmark.missed+benchmark.unavailable+benchmark.duplicate,0);
  assert.equal(await buyer.evaluate(()=>{
    const example=categoryId=>({item:{product:{images:['shared.jpg'],categoryId}},distance:0});
    return suggestPhotoCategory([example(state.categories[0].id),example(state.categories[1].id)]);
  }),null);
  assert.deepEqual(await buyer.evaluate(()=>{
    const row={id:'demo',reason:'EXCHANGE',status:'APPROVED',exchangeStage:'INSPECTED'};
    const holder=document.createElement('div');
    holder.innerHTML=exchangeControls(row,true);
    const fields=[...holder.querySelectorAll('input')].map(el=>el.name);
    holder.innerHTML=exchangeControls({...row,exchangeStage:'DISPATCHED',replacementSku:'<img>',exchangeTracking:'TEST-1'},false);
    return [fields,holder.querySelectorAll('form,img').length,holder.textContent.includes('TEST-1')];
  }),[['stage','sku','tracking'],0,true]);
  // Check an actual reload so a deferred bootstrap cannot read an uninitialized session key.
  await buyer.evaluate(async()=>{
    const profile={email:'reload@example.test',password:'Buyer!9'+crypto.randomUUID()};
    const auth=async action=>{
      const res=await fetch('/api/v1/auth/customer/'+action,{method:'POST',
        headers:{'Content-Type':'application/json'},body:JSON.stringify(profile)});
      if(!res.ok)throw Error(action+' returned '+res.status);
      return res.json();
    };
    await auth('register');
    sessionStorage.setItem('icm_patron_token',(await auth('login')).data.accessToken);
  });
  await buyer.goto(origin+'/account',{waitUntil:'domcontentloaded'});
  await buyer.waitForSelector('#saved-account-status');
  buyer.on('dialog', dialog=>dialog.accept());
  await buyer.evaluate(async()=>{
    await savedAccountAction('backup');
    if(document.getElementById('saved-account-status').textContent!=='Done.') throw Error('backup failed');
    state.wishlist=[];
    await savedAccountAction('restore');
    if(state.wishlist.length!==4) throw Error('restore failed');
  });
  await buyer.reload({waitUntil:'domcontentloaded'});
  await buyer.waitForSelector('#saved-account-status');
  await buyer.evaluate(async()=>{
    await setWishlistSync(true);
    if(!syncActive)throw Error('Sync activation failed');
    await editAccountWishlist('prod_katan_sari');
    if(state.wishlist.includes('prod_katan_sari'))throw Error('Account removal failed');
    await setWishlistSync(false);
    if(!state.wishlist.includes('prod_katan_sari'))throw Error('Browser list changed');
  });
  await buyer.goto(origin+'/product/katan-silk-handloom-sari',{waitUntil:'domcontentloaded'});
  await buyer.waitForSelector('#piece-question textarea',{visible:true});
  await buyer.type('#piece-question textarea','What type of weave is used?');
  await buyer.click('#piece-question button');
  await buyer.waitForFunction(()=>document.querySelector('#piece-feedback').textContent.includes('Question received'));
  await buyer.goto(origin+'/account',{waitUntil:'domcontentloaded'});
  await buyer.waitForSelector('#buyer-requests');
  await buyer.evaluate(async()=>{await requestRemoval();});
  assert.match(await buyer.$eval('#buyer-requests',el=>el.textContent),/Account deletion request/);
  await buyer.evaluate(()=>document.querySelector('#buyer-requests button').click());
  await buyer.waitForFunction(()=>document.querySelector('#buyer-requests').textContent.includes('WITHDRAWN'));
  await buyer.goto(origin+'/product/handcrafted-zardozi-leather-mojaris',{waitUntil:'domcontentloaded'});
  await buyer.waitForFunction(()=>state.selectedVariant?.availableStock>0);
  await buyer.click('#pdp-btn-add-bag');
  await buyer.waitForFunction(()=>state.cart.length===1);
  await buyer.goto(origin+'/cart',{waitUntil:'domcontentloaded'});
  await buyer.waitForSelector('#cart-items-container .cart-item-row');
  assert.match(await buyer.$eval('.cart-item-title',el=>el.textContent),/Mojaris/i);
  await buyer.click('#view-cart a[href="/checkout"]');
  await buyer.waitForSelector('#btn-place-order:enabled');
  for(const [key,value] of Object.entries({name:'Sample Buyer',phone:'9999999999',address:'Test Street',city:'Delhi',state:'Delhi',pincode:'110001'})){
    await buyer.type('#chk-'+key,value);
  }
  const submitted=buyer.waitForResponse(r=>r.url().endsWith('/checkout/create-order'));
  await buyer.click('#btn-place-order');
  const placed=await submitted;
  assert.equal(placed.status(),201);
  const {data:order}=await placed.json();
  const part=order.subOrders[0];
  await buyer.waitForSelector('#order-success-screen',{visible:true});
  assert.equal(await buyer.evaluate(()=>state.cart.length),0);
  await repo.updateSubOrderStatus(part.id,'PROCESSING');
  await repo.updateSubOrderStatus(part.id,'DISPATCHED','Test courier','REF-01');
  await buyer.click('#btn-view-confirmed-order');
  await buyer.waitForSelector('.package-progress [aria-current]');
  assert.match(await buyer.$eval('#order-detail-content',el=>el.textContent),/REF-01/);
  assert.match(await buyer.$eval('.package-progress [aria-current]',el=>el.textContent),/dispatched/);
  assert.equal(await buyer.$$eval('.package-progress time',nodes=>nodes.length),1);
  await repo.updateSubOrderStatus(part.id,'IN_TRANSIT');
  await repo.updateSubOrderStatus(part.id,'DELIVERED');
  await buyer.setViewport({width:375,height:812});
  await buyer.reload({waitUntil:'domcontentloaded'});
  await buyer.waitForSelector('.package-progress [aria-current]');
  assert.match(await buyer.$eval('.package-progress [aria-current]',el=>el.textContent),/delivered/);
  assert.equal(await buyer.$$eval('.package-progress time',nodes=>nodes.length),2);
  assert.equal(await buyer.evaluate(()=>packageProgress({status:'CANCELLED'})),'');
  assert(await buyer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'tracking overflow');
  console.log('Product, bag, demo checkout, tracking and delivery passed');
  await buyer.close();
  const noScript = await browser.newPage();
  await noScript.setJavaScriptEnabled(false);
  await noScript.setViewport({width:390,height:844});
  await noScript.goto(origin + '/', {waitUntil:'domcontentloaded'});
  await noScript.click('noscript a[href="/browse"]');
  await noScript.waitForSelector('form[action="/browse"]');
  await noScript.type('input[name="q"]','katan');
  await Promise.all([noScript.waitForNavigation({waitUntil:'domcontentloaded'}),noScript.click('button[type="submit"]')]);
  await noScript.waitForSelector('a.product');
  await Promise.all([noScript.waitForNavigation({waitUntil:'domcontentloaded'}),noScript.click('a.product')]);
  assert.ok(noScript.url().includes('/browse/product/'));
  assert.equal(await noScript.$('script'),null);
  await noScript.close();
  const directory = '#category-discovery-grid .category-discovery-card';
  const fits = async (where) => assert.ok(await page.evaluate(() =>
    document.documentElement.scrollWidth <= innerWidth + 1), where + ': horizontal overflow');
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewport({ width, height: 880 });
    await visit('/');
    await page.waitForSelector(directory, { visible: true });
    assert.equal(await page.$('#view-admin'), null);
    assert.equal(await page.$('#view-shop'), null);
    assert.deepEqual(await page.$$eval(directory, links => links.map(link => link.pathname)), paths);
    await fits('Home at ' + width);
    await page.click(directory + '[href="/category/cat_royal_jewelry"]');
    await page.waitForFunction(() => location.pathname === '/category/cat_royal_jewelry' &&
      document.querySelector('#shop-title')?.textContent.includes('Jewellery'));
    assert.equal(await page.$eval('#filter-category', input => input.value), 'cat_royal_jewelry');
    await fits('Jewellery at ' + width);
  }
  await visit('/');
  await page.waitForFunction(() => document.getElementById('ik-discovery-title')?.textContent === 'Editor’s picks');
  assert.equal(await page.$$eval('#homepage-new-arrivals-grid .product-card', cards => cards.length), 1);
  assert.equal(await page.$eval('#homepage-new-arrivals-grid .product-card', card => card.dataset.productId), 'prod_katan_sari');
  await page.click('#homepage-category-tabs-strip button:nth-child(2)');
  assert.equal(await page.$eval('#ik-discovery-title', heading => heading.textContent), 'Shop the collection');
  await page.evaluate(() => {
    const input = document.getElementById('search-overlay-input');
    input.value = 'katan';
    handleSearchOverlayInput({ target: input });
  });
  await page.waitForFunction(() => document.querySelector('#search-live-results .search-live-item'));
  const searchPath = await page.$eval('#search-live-results .search-live-item', link => link.pathname);
  assert.equal(searchPath, '/product/katan-silk-handloom-sari');
  // Dedicated browser coverage for actual seeded product variants and gallery controls.
  const productPage=await browser.newPage();
  productPage.on('pageerror',error=>consoleErrors.push(error.message));
  const embeds=[];
  await productPage.setRequestInterception(true);
  productPage.on('request',req=>{
    if(req.url().startsWith('https://www.youtube-nocookie.com/')){
      embeds.push(req.url());
      return req.respond({status:200,contentType:'text/html',body:'Fixture playback'});
    }
    return req.continue();
  });
  await productPage.goto(origin+searchPath,{waitUntil:'domcontentloaded'});
  await productPage.waitForFunction(()=>document.querySelector('#pdp-title')?.textContent==='Katan Silk Handloom Sari');
  await productPage.waitForSelector('#piece-video button');
  assert.equal(embeds.length,0);
  await productPage.$eval('#piece-video button',button=>button.click());
  await productPage.waitForFunction(()=>Array.from(document.querySelectorAll('#piece-video iframe')).some(el=>el.src.endsWith('/SampleVid01')));
  await productPage.waitForNetworkIdle();
  assert.deepEqual(embeds,['https://www.youtube-nocookie.com/embed/SampleVid01']);
  assert.equal(await productPage.$eval('#pdp-seller-link',a=>a.pathname),'/shops/banaras-heritage');
  assert.equal(await productPage.$$eval('#pdp-size-list li',rows=>rows.length),2);
  assert.equal(await productPage.$eval('#pdp-fit-chart td',el=>el.textContent),'101.6');
  await productPage.$eval('#pdp-fit-chart button',btn=>btn.click());
  assert.equal(await productPage.$eval('#pdp-fit-chart td',el=>el.textContent),'40');
  const estimate=pin=>productPage.$eval('#pdp-transit',(form,pin)=>{
    form.querySelector('input').value=pin;
    form.requestSubmit();
    return form.querySelector('p').textContent;
  },pin);
  assert.match(await estimate('110001'),/Estimated .* calendar days/);
  assert.match(await estimate('110002'),/No estimate/);
  await productPage.evaluate(()=>{state.pdpQuantity=6;renderPdpVariants();});
  await productPage.click('#pdp-color-swatches button:nth-child(2)');
  assert.equal(await productPage.$eval('#pdp-qty-val',el=>el.textContent),'4');
  assert.equal(await productPage.$eval('#pdp-qty-plus',el=>el.disabled),true);
  await productPage.click('.pdp-thumb:nth-child(2)');
  assert.equal(await productPage.$eval('.pdp-thumb:nth-child(2)',el=>el.getAttribute('aria-pressed')),'true');
  await productPage.evaluate(()=>openQuickView('katan-silk-handloom-sari'));
  await productPage.waitForSelector('#quick-view-title',{visible:true});
  assert.equal(await productPage.$eval('#quick-view-title',el=>el.textContent),'Katan Silk Handloom Sari');
  assert.equal(await productPage.$('#quick-view-content [data-variant-id]'),null);
  await productPage.close();

  assert.equal(await page.evaluate(() => productImage(undefined)), '/assets/product-image-unavailable.svg');
  assert.equal(await page.evaluate(() => productImage('javascript:alert(1)')), '/assets/product-image-unavailable.svg');
  assert.equal(await page.evaluate(() => {
    const card = renderProductCardHtml({ product: { id: 'fixture', slug: 'fixture', title: 'Fixture', images: [] }, variants: [{ id: 'v', availableStock: 0, price: 100 }], sellerStoreName: 'Seller' });
    const node = document.createElement('div'); node.innerHTML = card;
    return node.querySelector('.btn-card-quick-add').disabled && node.querySelector('img').getAttribute('src') === '/assets/product-image-unavailable.svg' && !node.querySelector('.card-badge-top-left');
  }), true);
  await page.waitForSelector('#ik-style-edits .ik-story-card', { visible: true });
  assert.equal(await page.$$eval('.ik-story-card', links => links.length), 3);
  await page.click('[data-look-step="1"]');
  await page.waitForFunction(() => document.querySelector('#look-title')?.textContent === 'The bridal edit');
  assert.equal(await page.$eval('#look-link', link => link.pathname), '/category/cat_wedding');
  assert.equal(await page.$eval('[data-look="1"]', button => button.getAttribute('aria-pressed')), 'true');
  await page.click('[data-look-step="-1"]');
  await page.waitForFunction(() => document.querySelector('#look-title')?.textContent === 'The saree edit');
  await page.click('.ik-story-lead');
  await page.waitForFunction(() => location.pathname === '/category/cat_wedding' && document.querySelector('#view-shop')?.classList.contains('active'));
  await visit('/');
  await page.$eval('#ik-seller-showcase', section => section.scrollIntoView());
  await page.waitForSelector('#ik-seller-grid .ik-store-card', { visible: true });
  const sellerPaths = await page.$$eval('#ik-seller-grid .ik-store-card', links => links.map(link => link.pathname));
  assert.equal(sellerPaths.length, 3);
  assert.ok(sellerPaths.every(path => path.startsWith('/shops/')));
  await page.click('#ik-seller-grid .ik-store-card');
  await page.waitForFunction(() => location.pathname.startsWith('/shops/') && document.querySelector('#seller-products-grid .product-card'));
  await fits('Seller reached from homepage');
  await visit('/');
  await page.waitForSelector('#ikio-watch-play', { visible: true });
  assert.equal(await page.$('#ikio-watch iframe'), null);
  await page.setRequestInterception(true);
  page.on('request', request => request.url().startsWith('https://www.youtube-nocookie.com/')
    ? request.respond({ status: 200, contentType: 'text/html', body: 'Demo video fixture' })
    : request.continue());
  await page.click('#ikio-watch-play');
  assert.equal(await page.$eval('#ikio-watch iframe', frame => new URL(frame.src).hostname), 'www.youtube-nocookie.com');
  await page.click('#ikio-watch-collection');
  await page.waitForFunction(() => location.pathname === '/shop');
  assert.equal(await page.$('#ikio-watch iframe'), null);
  await page.evaluate(() => navigateTo('/'));
  await page.waitForSelector('#ikio-watch-play', { visible: true });
  await page.click('#ikio-watch-play');
  await page.waitForSelector('#ikio-watch iframe');

  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await visit('/');
  await page.waitForSelector(directory, { visible: true });
  assert.ok(await page.$eval(directory, card => getComputedStyle(card).transitionDuration.split(',').every(time => parseFloat(time) <= .001)));
  await visit('/category/cat_royal_jewelry/jadau');
  await page.waitForFunction(() => document.querySelector('#filter-category')?.value === 'cat_royal_jewelry');
  assert.equal(await page.$eval('#mobile-drawer', drawer => drawer.inert), true);
  await page.setViewport({ width: 390, height: 880 });
  await page.click('#mobile-menu-toggle');
  assert.equal(await page.$eval('#mobile-drawer', drawer => drawer.inert), false);
  await page.locator('#btn-close-drawer').click();
  await page.waitForFunction(() => document.getElementById('mobile-drawer')?.inert === true);
  const appPage = await browser.newPage();
  appPage.on('pageerror', error => consoleErrors.push(error.message));
  await appPage.setViewport({ width: 390, height: 844 });
  await appPage.evaluateOnNewDocument(() => {
    Object.defineProperty(window, 'sessionStorage', {
      get() { throw new DOMException('Storage disabled for test', 'SecurityError'); },
    });
  });
  await appPage.goto(origin, { waitUntil: 'domcontentloaded' });
  await appPage.waitForSelector(directory, { visible: true, timeout: 12000 });
  await appPage.waitForFunction(() => navigator.serviceWorker.controller?.scriptURL.endsWith('/ikio-worker.js'));
  assert.equal(await appPage.evaluate(async () => (await navigator.serviceWorker.ready).updateViaCache), 'none');
  const online = await appPage.goto(origin + '/shop', { waitUntil: 'domcontentloaded' });
  assert.equal(online.status(), 200);
  assert.equal(online.fromServiceWorker(), true);
  assert.equal(await appPage.evaluate(async () => {
    const response = await fetch('/api/v1/customer/profile');
    return response.status === 401 && response.headers.get('cache-control') === 'no-store';
  }), true);
  connectionAvailable = false;
  assert.equal(await appPage.evaluate(() => fetch('/api/v1/categories').then(() => false, () => true)), true);
  const offline = await appPage.reload({ waitUntil: 'domcontentloaded' });
  assert.equal(offline.status(), 503);
  assert.equal(await appPage.$eval('h1', heading => heading.textContent), 'Connection unavailable');
  connectionAvailable = true;
  await Promise.all([appPage.waitForNavigation({ waitUntil: 'domcontentloaded' }), appPage.click('main a')]);
  await appPage.waitForSelector(directory, { visible: true, timeout: 12000 });
  await appPage.close();
  assert.deepEqual(consoleErrors, []);
  console.log('All ' + paths.length + ' categories, five widths, collection controls, seller storefront links, reduced motion, drawer, installed app, offline recovery and blocked-storage checks passed.');
} finally {
  await browser?.close();
  server.close();
}

// Isolated template smoke test. No credentials, network or actual identity files.
async function verifySellerWorkspace(browser) {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.setContent(readFileSync('src/server/views/view-seller.html', 'utf8'));
    await page.evaluate(() => {
      window.state = { sellerRole: 'APPROVED_SELLER', sellerToken: 'fixture' };
      window.formatPrice = value => '₹' + value;
      const docs = [];
      window.fetch = async (url, options) => {
        if (options.headers.Authorization !== 'Bearer fixture') throw Error('Missing seller session');
        if (url.endsWith('/documents/upload')) {
          const file = JSON.parse(options.body);
          if (file.fileName !== 'sample.pdf' || !file.base64Content) throw Error('Missing file');
          docs.push({documentType:file.documentType, originalFileName:file.fileName,
            verificationStatus:'PENDING', documentId:'sample'});
          return Response.json({success:true});
        }
        if (url.startsWith('/api/v1/seller/returns?')) {
          const query=new URLSearchParams(url.split('?')[1]), offset=Number(query.get('offset')), status=query.get('status');
          const data=status==='REJECTED'?[]:[{subOrderNumber:offset?'TEST-21':'TEST-01',orderNumber:'ORDER-1',status:'REQUESTED',reason:'DAMAGED',isDemo:true,items:[{productName:'Silk <sample>',size:'Free size',quantity:1}]}];
          return Response.json({success:true,data,hasMore:offset===0&&data.length>0});
        }
        const payload = { orders:[{status:'PLACED',paymentStatus:'PAID'}],
          products:[{variants:[{availableStock:2}]}], settlements:{currency:'INR', currentBalance:430},
          documents:docs };
        return Response.json({success:true,data:payload[url.split('/').pop()]});
      };
    });
    await page.addScriptTag({path:'src/server/views/seller.js'});
    await page.click('[data-seller-tab="overview"]');
    await page.waitForFunction(() => document.querySelector('#hq-status').textContent.startsWith('Updated'));
    assert.equal(await page.$eval('#hq-orders', e=>e.textContent),'0 storefront · 1 marketplace');
    assert.equal(await page.$eval('#hq-inventory', e=>e.textContent),'1 low · 0 sold out');
    assert.equal(await page.$eval('#hq-settlements', e=>e.textContent),'₹430');
    await page.click('[data-seller-tab="returns"]');
    await page.waitForFunction(()=>document.querySelector('#seller-return-results').textContent.includes('TEST-01'));
    assert.match(await page.$eval('#seller-return-results',e=>e.textContent),/Silk <sample>/);
    assert.ok(!(await page.$('#seller-return-results sample')));
    await page.click('#seller-returns-next');
    await page.waitForFunction(()=>document.querySelector('#seller-return-results').textContent.includes('TEST-21'));
    await page.click('#seller-returns-prev');
    await page.waitForFunction(()=>document.querySelector('#seller-return-results').textContent.includes('TEST-01'));
    await page.select('#seller-return-filter','REJECTED');
    await page.waitForFunction(()=>document.querySelector('#seller-returns-status').textContent==='No return requests found.');
    console.log('Seller returns read-only queue, pagination, status filter and safe text rendering verified.');
    await page.click('[data-seller-tab="documents"]');
    await page.evaluate(() => {
      const transfer = new DataTransfer();
      transfer.items.add(new File(['%PDF-1.4 fixture'], 'sample.pdf', {type:'application/pdf'}));
      document.querySelector('#seller-document-file').files = transfer.files;
      document.querySelector('#seller-document-type').selectedIndex =
        Array.from(document.querySelector('#seller-document-type').options).findIndex(o=>o.value && !o.disabled);
    });
    await page.click('#seller-tab-documents button[type=submit]');
    await page.waitForFunction(() => document.querySelector('#seller-documents-list').textContent.includes('sample.pdf'));
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}

// Use real table renderers with synthetic rows, without starting the storefront.
async function verifyChannelFilters(browser) {
  const page = await browser.newPage();
  try {
    await page.setContent(`<!doctype html><main class="portal-view active">
      <div class="table-responsive"><table class="data-table"><tbody id="seller-inventory-table-body"></tbody></table></div>
      </main><script>${readFileSync('public/app.js','utf8')}
      document.removeEventListener('DOMContentLoaded', initApp);
      </script>`);
    for (const path of ['public/app.css','public/storefront.css']) await page.addStyleTag({path});
    await page.addScriptTag({path:'src/server/views/seller.js'});
    const draw = () => page.evaluate(() => renderSellerInventory(['both','store','marketplace'].map((channel,i)=>({
      product:{title:'Shirt '+i, marketplaceListed:channel!=='store', storeListed:channel!=='marketplace'},
      variants:[{id:'v'+i, sku:'SKU'+i, colorName:'Ink', sizeName:'S', price:500, availableStock:i+1}]
    }))));
    const channel = '.ik-worklist [name="sales-channel"]';
    await draw();
    for (const width of [320,390,768,1024,1440]) {
      await page.setViewport({width,height:880});
      assert.ok(await page.$eval('.ik-worklist', el=>el.clientWidth>0 && el.scrollWidth<=el.clientWidth+1), 'Filter overflow at '+width);
      await page.select('.ik-worklist select:first-of-type','low');
      await page.select(channel,'store');
      await page.type('.ik-worklist input','SKU1');
      await page.$eval('.ik-worklist input', el=>el.setSelectionRange(1,3));
      await draw();
      assert.deepEqual(await page.$eval('.ik-worklist input', el=>[
        document.activeElement===el,el.selectionStart,el.selectionEnd
      ]),[true,1,3]);
      await page.focus(channel);
      await draw();
      assert.equal(await page.$eval(".ik-worklist input",el=>el.value),"SKU1");
      assert.equal(await page.$eval(channel,el=>el.value),'store');
      assert.ok(await page.$(channel+':focus'));
      await page.focus('.ik-worklist input');
      await page.keyboard.press('End');
      assert.equal(await page.$eval('.ik-worklist output',el=>el.textContent),'1 of 3 shown');
      assert.match(await page.$eval('tbody tr:not([hidden])',el=>el.textContent),/SKU1/);
      await page.type('.ik-worklist input','x');
      assert.equal(await page.$eval('.ik-worklist output',el=>el.textContent),'0 of 3 shown');
      assert.ok(await page.$('.ik-worklist-hint:not([hidden])'));
      await page.focus('.ik-worklist button');
      await draw();
      assert.ok(await page.$('.ik-worklist button:focus'));
      await page.keyboard.press('Enter');
      assert.ok(await page.$('.ik-worklist input:focus'));
      assert.ok(await page.$('.ik-worklist-hint[hidden]'));
      assert.equal(await page.$$eval('tbody tr:not([hidden])',rows=>rows.length),3);
    }
    console.log('Seller inventory channel filters passed at five widths.');
    await page.evaluate(() => {
      document.querySelector('.table-responsive').innerHTML = '<table class="data-table"><tbody id="seller-orders-table-body"></tbody></table>';
      state.sellerRole='APPROVED_SELLER'; state.sellerToken='fixture-cancel';
      window.cancelFixture={writes:0,done:false,fail:true};
      const packageRow={status:'PLACED',paymentStatus:'PAID',netSellerAmount:430,parentOrderNumber:'ORDER-1',subOrderNumber:'DEMO-1'};
      window.fetch=async(url,options)=>{
        if(options.headers.Authorization!=='Bearer fixture-cancel') throw Error('Wrong seller session');
        if(url==='/api/v1/seller/orders') return Response.json({success:true,data:[
          {...packageRow,id:'demo',status:cancelFixture.done?'CANCELLED':'PLACED',cancellationAllowed:!cancelFixture.done},
          {...packageRow,id:'live',subOrderNumber:'LIVE-1',cancellationAllowed:false},
        ]});
        if(url==='/api/v1/seller/sub-orders/demo/cancel'&&options.method==='POST') {
          if(JSON.parse(options.body).reason!=='Stock unavailable') throw Error('Wrong cancellation reason');
          cancelFixture.writes++;
          if(cancelFixture.fail) return Response.json({success:false,error:{message:'Retry cancellation'}},{status:409});
          cancelFixture.done=true;
          return Response.json({success:true});
        }
        throw Error('Unexpected request '+url);
      };
      return loadSellerOrders();
    });
    assert.equal(await page.$$eval('.seller-demo-cancellation',els=>els.length),1);
    await page.click('.seller-demo-cancellation summary');
    await page.select('.seller-demo-cancellation select','Stock unavailable');
    await page.click('.seller-demo-cancellation button');
    await page.waitForFunction(()=>cancelFixture.writes===1 && !document.querySelector('.seller-demo-cancellation button').disabled);
    await page.evaluate(()=>{cancelFixture.fail=false;});
    await page.click('.seller-demo-cancellation button');
    await page.waitForFunction(()=>cancelFixture.done&&!document.querySelector('.seller-demo-cancellation'));
    assert.equal(await page.evaluate(()=>cancelFixture.writes),2);
    assert.match(await page.$eval('#seller-orders-table-body',el=>el.textContent),/Cancelled/i);
    assert.match(await page.$eval('#seller-orders-table-body',el=>el.textContent),/LIVE-1/);
    console.log('Seller demo cancellation visibility, rejected request retry and refresh verified in Chromium.');
  } finally { await page.close(); }
}

async function verifyShopExport(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    page.setDefaultTimeout(10000);
    await page.setContent(`<!doctype html><div id="seller-store-address" class="seller-store-address"></div>
      <script>${readFileSync('public/app.js','utf8')}
      document.removeEventListener('DOMContentLoaded', initApp);
      </script>`);
    for (const path of ['public/app.css','public/storefront.css']) await page.addStyleTag({path});
    await page.addScriptTag({path:'src/server/views/seller.js'});
    await page.evaluate(() => {
      state.sellerToken = 'fixture-seller-one'; state.sellerRole = 'APPROVED_SELLER';
      window.builderMock = {draft:null,failLoad:true,failSave:false,puts:0,products:[{product:{sellerId:'one',slug:'silk',title:'Silk'}},{product:{sellerId:'other',slug:'foreign',title:'Foreign'}}]};
      const response = (data,status=200) => ({ok:status===200,status,json:async()=>({data})});
      window.fetch = async (url, init={}) => {
        if (url === '/api/v1/sellers/loom' && init.credentials === 'omit' && !init.headers) return response({
          seller:{storeSlug:'loom',storeName:'ICM',id:'one'},
          products:window.builderMock.products
        });
        if (init.headers?.Authorization !== 'Bearer '+state.sellerToken) throw Error('Invalid authenticated draft scope');
        if (url === '/api/v1/seller/storefront') return response({storefrontPath:'/shops/loom',storeSlug:'loom',subdomain:null,customDomains:[],requestedStoreDomain:null});
        if (url !== '/api/v1/seller/storefront/draft') throw Error('Unexpected request');
        const fixture = window.builderMock;
        if (state.sellerToken !== 'fixture-seller-one') return response(null);
        if (init.method === 'PUT') {
          fixture.puts++;
          if (fixture.failSave) {fixture.failSave=false;return response(null,503);}
          const {expectedRevision,config}=JSON.parse(init.body);
          if (expectedRevision !== (fixture.draft?.revision ?? 0)) return response(null,409);
          fixture.draft={...config,revision:expectedRevision+1,updatedAt:new Date().toISOString()};
          return response(fixture.draft);
        }
        if (fixture.failLoad) {fixture.failLoad=false;return response(null,503);}
        return response(fixture.draft);
      };
      return loadSellerStoreAddress();
    });
    await page.click('details summary');
    await page.waitForFunction(()=>document.querySelector('details button')?.textContent==='Retry loading shop');
    await page.click('details button');
    await page.waitForSelector('[name="headline"]');
    assert.equal(await page.$eval('[name="feature"]',e=>[...e.options].some(o=>o.value==='foreign')),false);
    await page.type('[name="intro"]','Mithila silk');
    await page.select('[name="theme"]','forest');
    await page.select('[name="feature"]','silk');
    await page.type('[name="seoTitle"]','ICM edit');
    await page.type('[name="seoDescription"]','Handloom & craft');
    await page.select('[name="section1"]','hero');
    await page.select('[name="section2"]','catalogue');
    await page.select('[name="section3"]','about');
    await page.evaluate(()=>loadSellerStoreAddress());
    assert.equal(await page.$eval('[name="intro"]',el=>el.value),'Mithila silk','domain/address refresh preserved edits');
    await page.evaluate(()=>{window.builderMock.products.push({product:{sellerId:'one',slug:'new-silk',title:'New Silk'}});});
    await page.click('[data-builder-refresh]');
    await page.waitForFunction(()=>document.querySelector('[data-builder-status]').textContent.includes('Collection refreshed'));
    assert.equal(await page.$eval('[name="feature"]',e=>[...e.options].some(o=>o.value==='new-silk')),true);
    assert.equal(await page.$eval('[name="intro"]',el=>el.value),'Mithila silk');
    await page.select('[name="section3"]','hero');
    assert.equal(await page.$eval('.ik-builder-form button[type=submit]',el=>el.disabled),true);
    await page.select('[name="section3"]','about');
    await page.evaluate(()=>{window.builderMock.failSave=true;});
    await page.click('.ik-builder-form button[type=submit]');
    await page.waitForFunction(()=>document.querySelector('[data-builder-status]').textContent.includes('preserved'));
    assert.equal(await page.$eval('[name="intro"]',el=>el.value),'Mithila silk');
    await page.click('.ik-builder-form button[type=submit]');
    await page.waitForFunction(()=>document.querySelector('[data-builder-status]').textContent.includes('revision 1'));
    const first = await page.evaluate(()=>window.builderMock.draft);
    assert.deepEqual(first.featuredSections,['hero','catalogue','about']);
    assert.equal(first.seoTitle,'ICM edit');
    // Simulate another tab saving while the seller is editing this tab.
    await page.evaluate(()=>{
      window.builderMock.draft={...window.builderMock.draft,revision:2,headline:'Other tab'};
      const input=document.querySelector('[name="headline"]'); input.value='My edit'; input.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await page.click('.ik-builder-form button[type=submit]');
    await page.waitForFunction(()=>document.querySelector('[data-builder-status]').textContent.includes('Another save'));
    assert.equal(await page.$eval('[name="headline"]',el=>el.value),'My edit');
    await page.click('[data-builder-reload]');
    await page.waitForFunction(()=>!document.querySelector('[data-builder-compare]').hidden);
    assert.match(await page.$eval('[data-builder-latest]',el=>el.textContent),/Other tab/);
    await page.click('[data-builder-keep]');
    assert.equal(await page.$eval('[name="headline"]',el=>el.value),'My edit');
    assert.equal(await page.evaluate(()=>window.builderMock.draft.revision),2,'reconciliation does not silently save');
    await page.click('.ik-builder-form button[type=submit]');
    await page.waitForFunction(()=>document.querySelector('[data-builder-status]').textContent.includes('revision 3'));
    await page.click('[data-preview-width="375px"]');
    for (const width of [320,390,768,1024,1440]) {
      await page.setViewport({width,height:880});
      assert.ok(await page.$eval('details', el=>el.clientWidth>0 && el.scrollWidth<=el.clientWidth+1),
        'Shop builder overflow at '+width);
      assert.ok(await page.$eval('.ik-builder-preview', el=>el.getBoundingClientRect().width<=376),
        'Phone preview exceeds its selected width at '+width);
    }
    const output = await page.evaluate(async () => {
      const shadow = document.querySelector('details [inert]').shadowRoot;
      let resolveFile;
      const fileReady = new Promise((resolve,reject)=>{resolveFile=resolve;setTimeout(()=>reject(new Error('Export did not run')),3000);});
      URL.createObjectURL = file => { resolveFile(file); return 'blob:test'; };
      let name;
      HTMLAnchorElement.prototype.click = function () { name=this.download; };
      document.querySelector('[data-builder-export]').click();
      const blob=await fileReady;
      return {name, intro:shadow.querySelector('section p').textContent, html:await blob.text()};
    });
    assert.equal(output.name,'shop.html');
    assert.equal(output.intro,'Mithila silk');
    assert.match(output.html,/Mithila silk/);
    assert.match(output.html,/#163f38/);
    assert.match(output.html,/silk\?store=loom/);
    assert.match(output.html,/<title>ICM edit<\/title>/);
    assert.match(output.html,/Handloom &amp; craft/);
    assert.doesNotMatch(output.html,/<script|foreign|Bearer/i);
    await page.evaluate(()=>{resetSellerPageBuilder();return loadSellerStoreAddress();});
    await page.click('details summary');
    await page.waitForSelector('[name="headline"]');
    assert.equal(await page.$eval('[name="headline"]',el=>el.value),'My edit');
    // A changed identity cannot inherit the prior seller's DOM or saved configuration.
    await page.evaluate(()=>{state.sellerToken='fixture-seller-two';return loadSellerStoreAddress();});
    await page.click('details summary');
    await page.waitForSelector('[name="headline"]');
    assert.equal(await page.$eval('[name="headline"]',el=>el.value),'ICM');
    assert.equal(await page.$eval('[name="intro"]',el=>el.value),'');
    assert.deepEqual(errors,[]);
    console.log('Shop builder save, retry, conflict, remount, identity isolation, preview and export passed at five widths.');
  } finally { await page.close(); }
}
