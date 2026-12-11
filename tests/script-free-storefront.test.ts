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
  await api.get("/browse/product/katan-silk-handloom-sari").expect(200).expect(res=>expect(res.text).toContain("Available variants"));
  await api.get("/browse/product/not-an-existing-product").expect(404);
 });
 it("escapes user-controlled search and rejects invalid query shape",async()=>{
  await api.get("/browse").query({q:'<script>alert(1)</script>'}).expect(200).expect(res=>expect(res.text).not.toContain("<script"));
  await api.get("/browse?offset=-1").expect(400);
 });
});
