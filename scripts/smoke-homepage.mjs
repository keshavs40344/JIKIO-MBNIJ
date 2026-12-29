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
  const links=await page.$eval('#price-edit a:not([hidden]),#curated-grid a,#fabric-grid a,#designer-grid a',as=>as.map(a=>({url:a.href,count:Number(a.textContent.match(/(\d+) sample pieces/)?.[1])})));
  assert(links.length>=6,'homepage collections missing');
  for(const {url,count} of links){
    await page.goto(url,{waitUntil:'domcontentloaded'});
    assert(await page.$eval('#cover',e=>e.hidden),'hero leaked onto collection');
    assert(await page.$eval('#collection',e=>!e.hidden),'collection missing: '+url);
    const actual=await page.$eval('#grid article',a=>a.length);
    assert(actual>0,'empty collection: '+url);
    assert.equal(actual,count,'collection count mismatch: '+url);
    for(const key of ['fabric','occasion','budget']){const value=new URL(url).searchParams.get(key);if(value)assert.equal(await page.$eval('#'+key,e=>e.value),value,'filter mismatch: '+url);}
    for(const id of ['price-edit','curated-edit','fabric-edit','designer-edit'])assert(await page.$eval('#'+id,e=>e.hidden),'homepage section leaked: '+id);
  }
  await page.goto(base,{waitUntil:'domcontentloaded'});
  await page.click('#market-menu summary');assert(await page.$eval('#market-menu',e=>e.open));
  await page.keyboard.press('Escape');assert(await page.$eval('#market-menu',e=>!e.open));
  assert(await page.$eval('#market-menu summary',e=>document.activeElement===e));
  assert.deepEqual(errors,[]);
  console.log('Homepage smoke checks passed');
}finally{try{await browser?.close();}finally{await new Promise(r=>server.close(r));}}
