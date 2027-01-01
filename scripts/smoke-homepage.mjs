import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import puppeteer from 'puppeteer';
const root=resolve('site');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.json':'application/json','.webmanifest':'application/manifest+json'};
const server=createServer(async(req,res)=>{
  try{
    const path=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/\/$/,'/index.html'));
    if(!path.startsWith(root+sep))throw Error('Invalid path');
    const data=await readFile(path);res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream'});res.end(data);
  }catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
  browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const base='http://127.0.0.1:'+server.address().port+'/';
  for(const width of [320,375,768,1024,1440]){
    await page.setViewport({width,height:900});await page.goto(base,{waitUntil:'networkidle0'});
    assert(await page.$eval('#cover',e=>!e.hidden),'hero visible');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow at '+width);
  }
  const links=await page.$$eval('#price-edit a:not([hidden]),#curated-grid a,#fabric-grid a,#designer-grid a',as=>as.map(a=>({url:a.href,count:Number(a.textContent.match(/(\d+) sample pieces/)?.[1])})));
  assert(links.length>=6,'homepage collections missing');
  for(const {url,count} of links){
    await page.goto(url,{waitUntil:'domcontentloaded'});
    assert(await page.$eval('#cover',e=>e.hidden),'hero leaked onto collection');
    assert(await page.$eval('#collection',e=>!e.hidden),'collection missing: '+url);
    const actual=await page.$$eval('#grid article',a=>a.length);
    assert(actual>0,'empty collection: '+url);
    assert.equal(actual,count,'collection count mismatch: '+url);
    for(const key of ['fabric','occasion','budget']){const value=new URL(url).searchParams.get(key);if(value)assert.equal(await page.$eval('#'+key,e=>e.value),value,'filter mismatch: '+url);}
    for(const id of ['price-edit','curated-edit','fabric-edit','designer-edit'])assert(await page.$eval('#'+id,e=>e.hidden),'homepage section leaked: '+id);
  }
  await page.goto(base,{waitUntil:'domcontentloaded'});
  await page.click('#market-menu summary');assert(await page.$eval('#market-menu',e=>e.open));
  await page.keyboard.press('Escape');assert(await page.$eval('#market-menu',e=>!e.open));
  assert(await page.$eval('#market-menu summary',e=>document.activeElement===e));
  // Search regression: compare actual product routes, not just result counts.
  const search=async(term)=>{
    await page.goto(base+'?page=search&query='+encodeURIComponent(term),{waitUntil:'domcontentloaded'});
    return page.$$eval('#grid a.piece',as=>as.map(a=>a.getAttribute('href')).sort());
  };
  const sarees=await search('saree');
  assert(sarees.length>0,'English saree search empty');
  assert.deepEqual(await search('साड़ी'),sarees,'Hindi saree alias mismatch');
  assert.deepEqual(await search('saaree'),sarees,'fuzzy saree mismatch');
  const blue=await search('blue');
  assert(blue.length>0,'blue search empty');
  assert.deepEqual(await search('नीला'),blue,'Hindi blue alias mismatch');
  await page.goto(base+'?page=shop&query=kurta&fabric=Cotton&budget=5000',{waitUntil:'domcontentloaded'});
  assert.equal(await page.$eval('#fabric',e=>e.value),'Cotton');
  assert.equal(await page.$eval('#budget',e=>e.value),'5000');
  const scoped=await page.$$eval('#grid a.piece',as=>as.map(a=>a.textContent));
  assert(scoped.length>0&&scoped.every(t=>/kurta/i.test(t)),'combined search scope mismatch');
  await page.goto(base+'?page=search',{waitUntil:'domcontentloaded'});
  await page.click('#query');await page.type('#query','saree');
  await page.waitForSelector('#ik-suggestions [role=option]',{visible:true});
  await page.keyboard.press('ArrowDown');
  assert(await page.$eval('#query',e=>!!e.getAttribute('aria-activedescendant')));
  await page.keyboard.press('Escape');
  assert(await page.$eval('#ik-suggestions',e=>e.hidden));
  await search('zzzzzzzzzzzzzzzz');
  assert.equal(await page.$$eval('#grid a.piece',as=>as.length),0,'unmatched query returned products');
  // Demo persistence regression, using an isolated browser profile.
  await page.goto(base,{waitUntil:'domcontentloaded'});
  page.on('dialog',d=>d.accept());
  const persistence=await page.evaluate(()=>{
    const key='ikio.icm.practice.v1';
    const original=localStorage.getItem(key);
    const initial=structuredClone(practice);
    const first=persistICM();
    const fresh=currentICM();
    const next=nextDemoOrderId();
    const max=Math.max(...practice.orders.map(o=>o.id));
    localStorage.setItem(key,JSON.stringify({...initial,dispatch:initial.dispatch===1?2:1}));
    const stale=currentICM();
    if(original===null)localStorage.removeItem(key);else localStorage.setItem(key,original);
    return {first,fresh,next,max,stale};
  });
  assert.equal(persistence.first,true,'initial storage write failed');
  assert.equal(persistence.fresh,true,'fresh state rejected');
  assert.equal(persistence.next,persistence.max+1,'order identifier mismatch');
  assert.equal(persistence.stale,false,'stale state accepted');
  await page.reload({waitUntil:'domcontentloaded'});
  await page.evaluate(()=>{saved.add(0);saved.add(1);save();showSaved()});
  await page.type('#body-copy .row input','Festive');
  await page.click('#body-copy .row div button:last-child');
  await page.reload({waitUntil:'domcontentloaded'});
  await page.evaluate(()=>showSaved());
  await page.select('#body-copy select','Festive');
  assert.equal(await page.$$eval('#body-copy .row',rows=>rows.length),1);
  assert.deepEqual(errors,[]);
  console.log('Homepage smoke checks passed');
}finally{try{await browser?.close();}finally{await new Promise(r=>server.close(r));}}
