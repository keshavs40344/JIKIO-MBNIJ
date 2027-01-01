import {expect,it,vi,afterEach} from "vitest";
import request from "supertest";
import {createApp} from "../src/server/app.js";
import {FoundationRepository} from "../src/database/repository.js";
import {TokenService} from "../src/auth/token.service.js";
import {UserRole} from "../src/types/auth.js";

afterEach(()=>vi.unstubAllEnvs());
async function setup(){
  const repo=new FoundationRepository(undefined,{seedDemoCatalog:true});
  const tokenService=new TokenService("synthetic-local-inquiry-test-only");
  const api=request(createApp({repo,tokenService}));
  async function session(id:string,role:UserRole){
    const email=id+"@example.test",sessionId="s-"+id,now=new Date();
    await repo.createUser({id,email,passwordHash:"fixture",role,isActive:true,isMfaEnabled:false,createdAt:now,updatedAt:now});
    await repo.createSession({id:sessionId,userId:id,tokenHash:sessionId,createdAt:now,expiresAt:new Date(Date.now()+900000)});
    return "Bearer "+tokenService.signAccessToken({userId:id,email,role,sessionId});
  }
  return {api,repo,a:await session("buyer-a",UserRole.CUSTOMER),b:await session("buyer-b",UserRole.CUSTOMER),owner:await session("owner",UserRole.SUPER_ADMIN)};
}
const product="/api/v1/products/katan-silk-handloom-sari/questions";
const mine="/api/v1/customer/inquiries",queue="/api/v1/admin/inquiries";
const answer={status:"PUBLISHED",publicQuestion:"What is the fabric?",answer:"This is silk."};
it("publishes edited answers only and prevents stale decisions",async()=>{
  const {api,a,b,owner}=await setup();
  const message={message:"Private question contact buyer@example.test"};
  await api.post(product).send(message).expect(401);
  await api.post(product).set("Authorization",a).send({...message,buyerId:"other"}).expect(400);
  await api.post(product).set("Authorization",a).send(message).expect(201);
  await api.post(product).set("Authorization",a).send(message).expect(409);
  await api.get(queue).set("Authorization",b).expect(403);
  expect((await api.get(product)).body.data).toEqual([]);
  expect((await api.get(mine).set("Authorization",b)).body.data).toEqual([]);
  const row=(await api.get(queue).set("Authorization",owner).expect(200)).body.data[0];
  expect(row).not.toHaveProperty("buyerId");
  const decide=(body:object)=>api.patch(queue+"/"+row.id).set("Authorization",owner).send(body);
  await decide({...answer,publicQuestion:message.message}).expect(400);
  await decide({status:"REVIEWING"}).expect(409);
  await decide(answer).expect(200);
  await decide(answer).expect(409);
  const result=await api.get(product).expect(200);
  expect(result.body.data).toEqual([{question:answer.publicQuestion,answer:answer.answer}]);
  expect(result.text).not.toContain("buyer@example.test");
  await decide({status:"DECLINED"}).expect(200);
  expect((await api.get(product)).body.data).toEqual([]);
});
it("limits deletion to a private review request with owner-only review and buyer-only withdrawal",async()=>{
  const {api,a,b,owner}=await setup();
  const url="/api/v1/customer/deletion-request";
  await api.post(url).set("Authorization",a).send({confirm:true,id:"other"}).expect(400);
  await api.post(url).set("Authorization",a).send({confirm:true}).expect(201);
  const row=(await api.get(mine).set("Authorization",a)).body.data[0];
  await api.patch(queue+"/"+row.id).set("Authorization",owner).send(answer).expect(409);
  await api.patch(queue+"/"+row.id).set("Authorization",owner).send({status:"REVIEWING"}).expect(200);
  await api.delete(mine+"/"+row.id).set("Authorization",b).expect(404);
  await api.delete(mine+"/"+row.id).set("Authorization",a).expect(200);
  await api.delete(mine+"/"+row.id).set("Authorization",a).expect(404);
  await api.get("/api/v1/customer/profile").set("Authorization",a).expect(200);
});
it("exposes only configured video IDs for listed products",async()=>{
  const {api}=await setup();
  for(const [value,expected] of [["javascript:bad",null],["DemoVideo01","DemoVideo01"]]){
    vi.stubEnv("IKIO_PRODUCT_VIDEOS_JSON",JSON.stringify({"katan-silk-handloom-sari":value}));
    expect((await api.get(product)).body.videoId).toBe(expected);
  }
  await api.get("/api/v1/products/absent/questions").expect(404);
});

it("applies individual wishlist changes without replacing other items or customer lists",async()=>{
  const {api,a,b}=await setup();
  const path="/api/v1/customer/wishlist";
  const update=(productId:string,saved:boolean)=>api.patch(path).set("Authorization",a).send({productId,saved});
  await update("missing",true).expect(404);
  await update("prod_katan_sari",true).expect(200);
  await update("prod_mojaris",true).expect(200);
  await update("prod_mojaris",true).expect(200);
  await update("prod_katan_sari",false).expect(200);
  await update("prod_katan_sari",false).expect(200);
  expect((await api.get(path).set("Authorization",a)).body.data).toEqual(["prod_mojaris"]);
  expect((await api.get(path).set("Authorization",b)).body.data).toEqual([]);
});
it("requires exchange preferences and rejects unrelated order items",async()=>{
  const {api,a}=await setup();
  const submit=(notes:string)=>api.post("/api/v1/customer/orders/absent/returns").set("Authorization",a)
    .send({reason:"EXCHANGE",orderItemId:"absent",quantity:1,notes});
  await submit("  ").expect(400);
  await submit("Size M").expect(404);
});

it("waives only simulated platform delivery and reconciles the order split on retry",async()=>{
  const {api,a,repo}=await setup();
  repo.updatePolicyConfig({freeShippingThreshold:50000,standardShippingFee:250});
  const items=(await Promise.all(["katan-silk-handloom-sari","handcrafted-zardozi-leather-mojaris"]
    .map(slug=>repo.findProductBySlug(slug)))).map(row=>({variantId:row!.variants[0].id,quantity:1}));
  const price="/api/v1/cart/reprice";
  const noDemo=request(createApp({repo,allowSimulatedCheckout:false}));
  await noDemo.post(price).send({items,coupon:"IKIODEMO"}).expect(400);
  await api.post(price).send({items,coupon:"fake"}).expect(400);
  const original=(await api.post(price).send({items}).expect(200)).body.data;
  const applied=(await api.post(price).send({items,coupon:"IKIODEMO"}).expect(200)).body.data;
  expect(applied.shippingSaved).toBe(250);
  expect(applied.totalAmount).toBeCloseTo(original.totalAmount-250);
  const order=(coupon?:string)=>api.post("/api/v1/checkout/create-order").set("Authorization",a)
    .set("Idempotency-Key","a7fe0123-8e90-41eb-aefe-475ac1d20331")
    .send({items,coupon,paymentMethod:"DEMO",shippingAddress:{recipientName:"Test Buyer",phone:"1111111111",
      street:"Sample Road",postalCode:"110001",city:"Delhi",state:"Delhi",country:"India"}});
  await order("fake").expect(400);
  const result=(await order("IKIODEMO").expect(201)).body.data;
  expect(result.totalAmount).toBe(applied.totalAmount);
  expect(result.subOrders).toHaveLength(2);
  expect(result.subOrders.every((part:{shippingFee:number})=>part.shippingFee===0)).toBe(true);
  await order("IKIODEMO").expect(200);
  await order().expect(409);
});

it("enforces the public delivery offer window and binds retries to the saved code",async()=>{
  const {shippingOffer}=await import("../src/storefront/shipping-offer.js");
  const from=Date.now()-60000,until=Date.now()+600000;
  const config=JSON.stringify({code:"SHIPTEST",from:new Date(from).toISOString(),until:new Date(until).toISOString()});
  const offer=shippingOffer(config);
  expect(offer(from-1)).toBeUndefined();
  expect(offer(from)).toBe("SHIPTEST");
  expect(offer(until)).toBeUndefined();
  vi.stubEnv("IKIO_PUBLIC_SHIPPING_OFFER_JSON",config);
  const {api,a,repo}=await setup();
  repo.updatePolicyConfig({freeShippingThreshold:50000,standardShippingFee:250});
  const items=[{variantId:(await repo.findProductBySlug("katan-silk-handloom-sari"))!.variants[0].id,quantity:1}];
  const price="/api/v1/cart/reprice";
  const quote=(await api.post(price).send({items,coupon:"SHIPTEST"}).expect(200)).body.data;
  expect(quote.shippingSaved).toBe(250);
  const order=(coupon:string)=>api.post("/api/v1/checkout/create-order").set("Authorization",a)
    .set("Idempotency-Key","a7fe0123-8e90-41eb-aefe-475ac1d20331")
    .send({items,coupon,paymentMethod:"DEMO",shippingAddress:{recipientName:"Test Buyer",phone:"1111111111",
      street:"Sample Road",postalCode:"110001",city:"Delhi",state:"Delhi",country:"India"}});
  await order("FAKE").expect(400);
  expect((await order("SHIPTEST").expect(201)).body.data).toMatchObject({shippingOffer:"SHIPTEST",totalAmount:quote.totalAmount});
  await order("SHIPTEST").expect(200);
  await order("IKIODEMO").expect(409);
});

it("requires owner clearance, buyer consent and a fresh password for empty account removal",async()=>{
  vi.stubEnv("IKIO_EMPTY_ACCOUNT_ERASURE","enabled");
  const {api,owner,repo}=await setup();
  const email="empty@example.test",password="Example!123456";
  await api.post("/api/v1/auth/customer/register").send({email,password}).expect(201);
  const auth="Bearer "+(await api.post("/api/v1/auth/customer/login").send({email,password}).expect(200)).body.data.accessToken;
  const buyer=await repo.findUserByEmail(email);
  vi.useFakeTimers({toFake:["Date"]});
  try{
    vi.setSystemTime(Date.now()-31*86400000);
    await repo.inquiries.submit({buyerId:buyer!.id,productId:null,title:"Account removal",message:"Test request"});
  }finally{vi.useRealTimers();}
  const id=(await api.get(mine).set("Authorization",auth)).body.data[0].id;
  const approve=(status:string)=>api.patch(queue+"/"+id).set("Authorization",owner).send({status});
  const erase=(value:string)=>api.post(mine+"/"+id+"/erase").set("Authorization",auth).send({confirm:"DELETE",password:value});
  await approve("CLEAR_ERASURE").expect(409);
  await approve("REVIEWING").expect(200);
  await erase(password).expect(409);
  await approve("CLEAR_ERASURE").expect(200);
  await erase("incorrect").expect(403);
  await erase(password).expect(200);
  await api.get(mine).set("Authorization",auth).expect(401);
});
