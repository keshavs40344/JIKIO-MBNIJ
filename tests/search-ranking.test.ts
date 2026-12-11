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
  const spy=vi.spyOn(globalThis,"fetch").mockResolvedValue(new Response(JSON.stringify({ids:["exact","unknown","desc"]})));
  try { expect((await rankCatalogue("silk",rows,"http://127.0.0.1:38181/rank")).map(x=>x.product.id)).toEqual(["exact","title","desc"]); }
  finally {spy.mockRestore();}
 });
 it("uses only the original candidate objects for valid worker responses",async()=>{
  const spy=vi.spyOn(globalThis,"fetch").mockResolvedValue(new Response(JSON.stringify({ids:["exact","title","desc"]})));
  try { expect((await rankCatalogue("silk",rows,"http://127.0.0.1:38181/rank"))[0]).toBe(rows[1]); }
  finally {spy.mockRestore();}
 });
});
