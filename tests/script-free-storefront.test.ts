import { describe,it,expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/server/app.js";
import { FoundationRepository } from "../src/database/repository.js";
describe("script-free storefront",()=>{
 const api=request(createApp({repo:new FoundationRepository(undefined,{seedDemoCatalog:true})}));
 it("renders real catalogue and native search without scripts",async()=>{
  const res=await api.get("/browse?q=katan&sort=").expect(200).expect("Content-Type",/html/);
  expect(res.text).toContain("Katan");
  expect(res.text).toContain('method="get"');
  expect(res.text).not.toContain("<script");
  expect(res.headers["content-security-policy"]).toContain("script-src 'none'");
  expect(res.text).not.toContain("costPrice");
 });
 it("renders product detail and handles missing products",async()=>{
  await api.get("/browse/product/katan-silk-handloom-sari").expect(200).expect(res=>{
    expect(res.text).toContain("Available variants");
    expect(res.text).toContain("More product photos");
    expect(res.text).toContain("/images/campaign-hero.jpg");
    expect(res.text).not.toContain("<script");
  });
  await api.get("/api/v1/products/katan-silk-handloom-sari").expect(200).expect(res=>expect(res.body.data.sellerStorefrontPath).toBe("/shops/banaras-heritage"));
  await api.get("/browse/product/not-an-existing-product").expect(404);
 });
 it("preserves seller scope and native price filters",async()=>{
  const scoped=await api.get("/browse?store=banaras-heritage&q=katan").expect(200);
  expect(scoped.text).toContain('name="store" value="banaras-heritage"');
  expect(scoped.text).toContain('store=banaras-heritage');
  await api.get("/browse/product/katan-silk-handloom-sari?store=mithila-weavers").expect(404);
  await api.get("/browse?store=does-not-exist").expect(404).expect("Content-Type",/html/);
  const price=await api.get("/browse?q=katan&maxPrice=100").expect(200);
  expect(price.text).toContain("No matching products.");
  await api.get("/browse?minPrice=1000&maxPrice=100").expect(400);
 });
 it("escapes user-controlled search and rejects invalid query shape",async()=>{
  await api.get("/browse").query({q:'<script>alert(1)</script>'}).expect(200).expect(res=>expect(res.text).not.toContain("<script"));
  await api.get("/browse?offset=-1").expect(400);
 });
});
