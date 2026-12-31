import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';

export async function verifyPreview(browser) {
  execFileSync(process.execPath,['--test','scripts/check-storefront.mjs'],{stdio:'inherit'});
  execFileSync('python3',['scripts/replica.py','--ci'],{stdio:'inherit'});
  const types={html:'text/html',js:'text/javascript',css:'text/css',jpg:'image/jpeg',webp:'image/webp',png:'image/png',webmanifest:'application/manifest+json'};
  const server=createServer((req,res)=>{
    const name=req.url.split('?')[0].slice('/JIKIO-MBNIJ/'.length)||'index.html';
    const mime=types[name.split('.').pop()];
    if(req.url.startsWith('/JIKIO-MBNIJ/')&&/^[\w-]+\.[\w]+$/.test(name)&&mime){
      try {
        const bytes=readFileSync('site/'+name);
        res.writeHead(200,{'Content-Type':mime}); res.end(bytes);return;
      } catch {}
    }
    res.writeHead(404);res.end();
  }).listen(0,'127.0.0.1');
  await once(server,'listening');
  const page=await browser.newPage();
  const origin='http://127.0.0.1:'+server.address().port;
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('request',req=>{if(!req.url().startsWith(origin+'/JIKIO-MBNIJ/')||req.method()!=='GET')errors.push(req.url())});
  try {
    await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
    await page.goto(origin+'/JIKIO-MBNIJ/',{waitUntil:'load'});
    for(const width of [320,390,768,1024,1440]){
      await page.setViewport({width,height:880});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'preview overflow '+width);
    }
    assert.equal(await page.$$eval('.piece',els=>els.length),19);
    await page.click('[data-event="0"]');
    await page.select('#colour','Red');
    await page.select('#fabric','Pure silk');
    assert.equal(await page.$$eval('.piece',els=>els.length),1);
    await page.click('[data-compare="0"]');
    assert.match(await page.$eval('.duo',el=>el.textContent),/Madhubani saree/);
    await page.click('.duo button');
    await page.click('#zoom');
    assert.equal(await page.$eval('#zoom',el=>el.getAttribute('aria-pressed')),'true');
    await page.click('#lens-in');
    assert.equal(await page.$eval('#lens-level',el=>el.textContent),'150%');
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>!document.querySelector('#lens-viewer').open && document.activeElement.id==='zoom');
    assert.match(page.url(),/page=product\/katan-silk-saree/);
    await page.reload({waitUntil:'load'});
    assert.equal(await page.$eval('#page-title',e=>e.textContent),'Katan silk saree');
    await page.goBack();
    await page.waitForSelector('#collection:not([hidden])');
    assert.equal(await page.$eval('#colour',el=>el.value),'Red');
    await page.$eval('#reset',el=>el.scrollIntoView({block:'center'}));
    await page.click('#reset');
    assert.equal(await page.$eval('#colour',el=>el.value),'');
    await page.select('#budget','5000');
    assert.equal(await page.$$eval('.piece',els=>els.length),11);
    await page.click('#reset');
    await page.click('#density');
    assert.equal(await page.$eval('#grid',el=>el.classList.contains('large')),true);
    await page.goto(origin+'/JIKIO-MBNIJ/');
    await page.click('#pair-tabs button:nth-child(2)');
    await page.click('#pair-list button');
    await page.waitForSelector('#keep');
    await page.click('#keep');
    await page.click('#add');
    assert.match(await page.$eval('.total',el=>el.textContent),/14,500/);
    assert.match(page.url(),/page=cart/);
    await page.reload({waitUntil:'load'});
    for(const sel of ['#saved span','#bag span']) assert.equal(await page.$eval(sel,e=>e.textContent),'1');
    await page.click('#bag');
    await page.click('[data-delta="0"]');
    assert.equal(await page.$eval('#bag span',e=>e.textContent),'0');
    const base=origin+'/JIKIO-MBNIJ/?page=';
    for(const [path,count] of [['category/sarees',4],['category/men',3],['category/kids',2],['store/icm-madhubani',12],['store/icm-madhubani&dept=kids',2],['store/tana-studio',3],['store/meher-atelier',2],['store/dusk-house',2],['search&query=navy',1]]){
      await page.goto(base+path);
      assert.equal(await page.$$eval('.piece',els=>els.length),count,path);
    }
    for(const path of ['studio','planning','seller','seller/orders','seller/inventory','seller/catalogue','seller/returns','seller/settlements','seller/offers','seller/profile','seller/shop-page','stores','wishlist','account','orders','returns','checkout','product/katan-silk-saree']){
      await page.goto(base+path);
      assert.notEqual(await page.$eval('#page-title',e=>e.textContent),'Page unavailable');
      for(const width of [320,390,768,1024,1440]){
        await page.setViewport({width,height:880});
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path+' overflow '+width);
      }
    }
    const activate=selector=>page.$eval(selector,el=>el.click());
    await page.goto(base+'seller/shop-page');
    await page.$eval('#demo-shop-headline', el=>{el.value='Mithila demo edit';el.dispatchEvent(new Event('input',{bubbles:true}));});
    await page.select('#demo-shop-theme','forest');
    await page.select('#demo-shop-feature','7');
    await page.select('#demo-shop-section1','hero');
    await page.select('#demo-shop-section2','catalogue');
    await page.type('#demo-shop-title','ICM sample');
    await activate('#demo-shop-save');
    assert.match(await page.$eval('#demo-shop-status',e=>e.textContent),/Saved on this browser/);
    await page.reload();
    assert.equal(await page.$eval('#demo-shop-headline',e=>e.value),'Mithila demo edit');
    assert.equal(await page.$eval('#demo-shop-preview header h2',e=>e.textContent),'Mithila demo edit');
    assert.match(await page.$eval('#demo-shop-preview article',e=>e.textContent),/Neer emerald saree/);
    await activate('[data-demo-shop-width="375px"]');
    assert.ok(await page.$eval('#demo-shop-preview',e=>e.getBoundingClientRect().width<=376));
    const exported=await page.evaluate(async()=>{
      let blob,name;const old=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;
      URL.createObjectURL=file=>{blob=file;return 'blob:demo'};
      HTMLAnchorElement.prototype.click=function(){name=this.download};
      try{document.querySelector('#demo-shop-export').click();return {name,html:await blob.text()}}
      finally{URL.createObjectURL=old;HTMLAnchorElement.prototype.click=click}
    });
    assert.equal(exported.name,'ICM-demo-shop.html');
    assert.match(exported.html,/Mithila demo edit/);
    assert.match(exported.html,/<title>ICM sample<\/title>/);
    assert.doesNotMatch(exported.html,/<script/);
    await page.goto(base+'store/icm-madhubani');
    assert.notEqual(await page.$eval('#page-title',e=>e.textContent),'Mithila demo edit');
    console.log('ICM browser-local website draft, preview, export and isolation verified');
    await page.goto(base+'planning');
    const figures=()=>page.$$eval('#plan-summary strong',els=>els.map(e=>Number(e.textContent)));
    assert.deepEqual(await figures(),[12,19,19,0]);
    await page.select('#plan-limit','5');
    assert.deepEqual(await figures(),[12,19,5,14]);
    await page.type('#plan-search','ICM-110');
    assert.equal(await page.$$eval('#plan-lines article',els=>els.length),1);
    await page.goto(base+'studio&occasion=Evening&budget=4000');
    assert.equal(await page.$$eval('#atelier-looks article',els=>els.length),1);
    assert.match(await page.$eval('#atelier-looks',el=>el.textContent),/3,770/);
    await page.select('#atelier-event','Wedding');
    await activate('[data-clear-looks]');
    assert.equal(await page.$$eval('#atelier-looks article',els=>els.length),6);
    await activate('[data-look-save="0"]');
    await page.reload();
    assert.match(await page.$eval('[data-look-save="0"]',el=>el.textContent),/View saved/);
    await page.goto(base+'home');
    await activate('#palette a');
    assert.equal(await page.$eval('#colour',el=>el.value),'Emerald');
    await page.goto(base+'seller/inventory');
    await page.$eval('[data-id="7"] input',input=>input.value='2');
    await activate('[data-edit="7"]');
    await page.goto(base+'seller/offers');
    await activate('#sale');
    await page.goto(base+'product/neer-emerald-saree');
    assert.match(await page.$eval('.info strong',el=>el.textContent),/5,661/);
    await activate('#add');
    await activate('a[href="?page=checkout"]');
    await activate('#simulate');
    assert.match(page.url(),/page=orders/);
    await page.goto(base+'seller/inventory');
    assert.equal(await page.$eval('[data-id="7"] input',el=>el.value),'1');
    await page.goto(base+'seller/orders');
    for(let i=0;i<4;i++)await activate('[data-next="1009"]');
    await page.goto(base+'orders');
    await activate('[data-next="1009"]');
    await page.goto(base+'seller/returns');
    await activate('[data-next="1009"]');
    await activate('[data-next="1009"]');
    await page.goto(base+'seller/inventory');
    assert.equal(await page.$eval('[data-id="7"] input',el=>el.value),'2');
    await page.goto(base+'seller/catalogue');
    await activate('.create summary');
    await page.type('#style-name','Demo weave');
    await page.type('#style-price','2400');
    await Promise.all([page.waitForNavigation(),activate('#create-piece')]);
    assert.equal(await page.$eval('#page-title',e=>e.textContent),'Demo weave');
    await activate('#add');
    await activate('a[href="?page=checkout"]');
    await activate('#simulate');
    await activate('[data-cancel="1010"]');
    await page.goto(base+'seller/inventory');
    assert.equal(await page.$eval('[data-id="19"] input',el=>el.value),'1');
    console.log('ICM seller stock, sale, checkout, dispatch and return verified');
    const textOf=selector=>page.$eval(selector,el=>el.textContent.trim());
    await page.goto(base+'operations');
    assert.equal(await textOf('#ik-operations #ops-listed'),'20'); // includes the listing created above
    assert.equal(await textOf('#ops-stores'),'4');
    const deliveredValue=await textOf('#ops-value');
    await page.goto(base+'seller');
    await page.select('#insight-mode','sales');
    assert.ok((await textOf('#icm-insights [role=status]')).includes(deliveredValue));
    await page.select('#insight-mode','stock');
    await activate('#icm-insights details summary');
    await activate('#icm-insights details[open] a');
    assert.ok(await page.evaluate(()=>document.activeElement.matches('#stock-list input[type=number]')));
    await page.goto(base+'store/icm-madhubani&query='+encodeURIComponent('साड़ी'));
    assert.equal(await page.$$eval('.piece',els=>els.length),3); // Demo weave also uses the saree template
    await page.goto(base+'search');
    await activate('#skip-main');
    assert.equal(await page.evaluate(()=>document.activeElement.tagName),'MAIN');
    await page.focus('#departments a');
    await page.keyboard.press('ArrowRight');
    assert.ok(await page.evaluate(()=>document.activeElement===document.querySelectorAll('#departments a')[1]));
    await page.keyboard.down('Control');
    await page.keyboard.press('k');
    await page.keyboard.up('Control');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'query');
    await page.keyboard.type('emerlad');
    assert.match(await textOf('#ik-suggestions [role=option]'),/Neer emerald saree/);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.match(page.url(),/page=product\/neer-emerald-saree/);
    await page.type('#buyer-pin','12');
    await activate('#buyer-check');
    assert.equal(await page.$eval('#buyer-pin',el=>el.getAttribute('aria-invalid')),'true');
    await page.$eval('#buyer-pin',el=>el.value='');
    await page.type('#buyer-pin','847211');
    await activate('#buyer-check');
    assert.match(await textOf('#buyer-result'),/3–5 days/);
    assert.ok(!page.url().includes('847211'));
    await activate('#add');
    assert.match(await textOf('#bag-cost'),/5,661/);
    await activate('[data-park="7-0"]');
    assert.equal(await textOf('#bag span'),'0');
    await page.reload();
    assert.match(await textOf('#parked'),/Neer emerald saree/);
    await activate('[data-restore="7-0"]');
    assert.equal(await textOf('#bag span'),'1');
    await page.goto(base+'product/neer-emerald-saree');
    await activate('#buy-now');
    await activate('#buy-confirm');
    assert.match(page.url(),/page=orders/);
    assert.equal(await textOf('#bag span'),'1'); // Direct order keeps bag intact.
    await activate('.ik-tracking summary');
    assert.match(await textOf('.ik-tracking[open] [aria-current=step]'),/Order placed/);
    assert.ok(await page.$('.ik-tracking[open] .ik-receipt'));
    await page.goto(base+'seller/inventory');
    assert.equal(await page.$eval('[data-id="7"] input',el=>el.value),'1');
    console.log('IKIO operations, stock insights, keyboard search, PIN estimate, saved bag, direct purchase and tracking verified');
    assert.deepEqual(errors,[]);
    console.log('IKIO preview verified on five widths with local bag, saved looks and filters.');
  } finally {await page.close();server.close()}
}
