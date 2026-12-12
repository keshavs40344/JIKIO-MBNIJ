import {describe,it,expect} from "vitest";
import request from "supertest";
import {createApp} from "../src/server/app.js";
import {FoundationRepository} from "../src/database/repository.js";
import {availableVariants,sortCatalogue} from "../src/storefront/catalogue-stock.js";
import type {ProductRecord,ProductVariantRecord} from "../src/types/marketplace.js";
const variant=(price:number,availableStock:number)=>({price,availableStock} as ProductVariantRecord);
const row=(id:string,variants:ProductVariantRecord[])=>({product:{id,createdAt:new Date(0)} as ProductRecord,variants});
describe("A7 catalogue discovery",()=>{
 it("matches reordered terms, aliases, occasion and seller across public fields",async()=>{
  const repo=new FoundationRepository(undefined,{seedDemoCatalog:true});
  const api=request(createApp({repo}));
  const ids=async(q:string)=> (await api.get("/api/v1/products").query({q}).expect(200)).body.data.map((x:any)=>x.product.slug);
  expect(await ids("saree KATAN silk")).toContain("katan-silk-handloom-sari");
  expect(await ids("wedding katan")).toContain("katan-silk-handloom-sari");
  expect(await ids("banaras katan")).toContain("katan-silk-handloom-sari");
  expect(await ids("katan nonexistentxyz")).toEqual([]);
  await api.get("/browse").query({q:"saree katan"}).expect(200).expect(res=>expect(res.text).toContain("Katan Silk Handloom Sari"));
  await api.get("/api/v1/products").query({q:"katan",store:"mithila-weavers"}).expect(200).expect(res=>expect(res.body.data).toEqual([]));
 });
 it("does not match unavailable price points",()=>expect(availableVariants([variant(100,0),variant(200,1)],{maxPrice:150})).toEqual([]));
 it("sorts by minimum purchasable price with stable ties",()=>{
 const a=row("a",[variant(1,0),variant(200,1),variant(500,1)]),b=row("b",[variant(300,1)]),c=row("c",[variant(300,1)]);
 expect(sortCatalogue([c,b,a],{sortBy:"price_asc"}).map(x=>x.product.id)).toEqual(["a","b","c"]);
 expect(sortCatalogue([c,b,a],{sortBy:"price_desc"}).map(x=>x.product.id)).toEqual(["b","c","a"]);
 });
});
