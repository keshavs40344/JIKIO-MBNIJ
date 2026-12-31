import {readFileSync} from "node:fs";
import {lexicalScore,queryWords} from "../src/storefront/search-lexical.js";
import { describe, expect, it, vi } from "vitest";
import { rankCatalogue } from "../src/storefront/search-ranking.js";
const rows = [
 {product:{id:"desc",title:"Sari",description:"silk",fabricMaterial:""},sellerStoreName:"Shop"},
 {product:{id:"exact",title:"Silk",description:"",fabricMaterial:""},sellerStoreName:"Shop"},
 {product:{id:"title",title:"Silk sari",description:"",fabricMaterial:""},sellerStoreName:"Shop"},
];
describe("catalogue relevance", () => {
 it("ranks title matches first with no external worker", async () => {
  expect((await rankCatalogue("silk",rows,"")).map(x=>x.product.id)).toEqual(["exact","title","desc"]);
 });
 it("does not send catalogue to an external host",async()=>{
  const spy=vi.spyOn(globalThis,"fetch");
  try { expect((await rankCatalogue("silk",rows,"https://example.com/rank"))[0]).toBe(rows[1]); expect(spy).not.toHaveBeenCalled(); }
  finally {spy.mockRestore();}
 });
 it("falls back on invalid worker output",async()=>{
  const spy=vi.spyOn(globalThis,"fetch").mockResolvedValue(new Response(JSON.stringify({version:2,ids:["exact","unknown","desc"]})));
  try { expect((await rankCatalogue("silk",rows,"http://127.0.0.1:38181/rank")).map(x=>x.product.id)).toEqual(["exact","title","desc"]); }
  finally {spy.mockRestore();}
 });
 it("uses only the original candidate objects for valid worker responses",async()=>{
  const spy=vi.spyOn(globalThis,"fetch").mockResolvedValue(new Response(JSON.stringify({version:2,ids:["exact","title","desc"]})));
  try { expect((await rankCatalogue("silk",rows,"http://127.0.0.1:38181/rank"))[0]).toBe(rows[1]); }
  finally {spy.mockRestore();}
 });
});

it("shares multi-word, alias and exact relevance expectations with Go",async()=>{
 const fixture=JSON.parse(readFileSync(new URL("../services/search-ranker/testdata/relevance.json",import.meta.url),"utf8"));
 const candidates: {product:{id:string;title:string;description:string;fabricMaterial:string;occasion?:string};sellerStoreName:string}[]=fixture.candidates.map((c:any)=>({product:{id:c.id,title:c.title,description:c.description,fabricMaterial:c.fabric,occasion:c.occasion},sellerStoreName:c.seller}));
 expect((await rankCatalogue(fixture.query,candidates,"")).map(x=>x.product.id)).toEqual(fixture.expected);
 expect(lexicalScore(queryWords(fixture.query),fixture.candidates[3])).toBe(-1);
});

it("rejects old Go worker protocol and retains local relevance",async()=>{
 const spy=vi.spyOn(globalThis,"fetch").mockResolvedValue(new Response(JSON.stringify({ids:["desc","title","exact"]})));
 try{expect((await rankCatalogue("silk",rows,"http://127.0.0.1:38181/rank")).map(x=>x.product.id)).toEqual(["exact","title","desc"]);}
 finally{spy.mockRestore();}
});

it.each(["रेशम साड़ी","सिल्क साडी","silk sareee","silks saari"])("handles %s like silk sari",async query=>{
 expect(queryWords(query)).toEqual(["silk","sari"]);
 expect((await rankCatalogue(query,rows,""))[0]).toBe(rows[2]);
});
