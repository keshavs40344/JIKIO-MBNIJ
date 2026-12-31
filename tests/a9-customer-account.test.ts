import {describe,it,expect} from "vitest";
import request from "supertest";
import {createApp} from "../src/server/app.js";
import {FoundationRepository} from "../src/database/repository.js";
import {TokenService} from "../src/auth/token.service.js";
import {UserRole} from "../src/types/auth.js";
describe("A9 customer account persistence and privacy",()=>{
 it("persists validated own-profile changes, merges preference fields and rejects unsafe updates",async()=>{
  const repo=new FoundationRepository(undefined,{seedDemoCatalog:true});
  const tokenService=new TokenService("a9-test-secret");
  const api=request(createApp({repo,tokenService}));
  async function session(id:string){
   const email=id+"@example.test",sessionId="s-"+id,now=new Date();
   await repo.createUser({id,email,passwordHash:"fixture",role:UserRole.CUSTOMER,isActive:true,isMfaEnabled:false,createdAt:now,updatedAt:now});
   await repo.createSession({id:sessionId,userId:id,tokenHash:sessionId,createdAt:now,expiresAt:new Date(Date.now()+900000)});
   return "Bearer "+tokenService.signAccessToken({userId:id,email,role:UserRole.CUSTOMER,sessionId});
  }
  const a=await session("profile-a"),b=await session("profile-b"),url="/api/v1/customer/profile";
  const saved="/api/v1/customer/saved";
  const address={recipientName:"Sample",street:"Sample street",city:"Delhi",state:"Delhi",country:"India",postalCode:"110001",phone:"1111111111"};
  const put=(data:object)=>api.put(saved).set("Authorization",a).send(data);
  await api.get(saved).expect(401);
  await put({address:{...address,customerId:"other"}}).expect(400);
  await put({address:{...address,postalCode:"000000"}}).expect(400);
  await put({address}).expect(200);
  await put({products:["prod_katan_sari","prod_katan_sari"]}).expect(200);
  await put({products:["missing"]}).expect(409);
  await api.get(saved).set("Authorization",a).expect("Cache-Control","private, no-store").expect(200)
   .expect(res=>expect(res.body.data).toEqual({address,products:["prod_katan_sari"]}));
  await api.get(saved).set("Authorization",b).expect(200).expect(res=>expect(res.body.data).toEqual({address:null,products:[]}));
  await put({address:null}).expect(200);
  await put({products:[]}).expect(200);
  await api.get(saved).set("Authorization",a).expect(200).expect(res=>expect(res.body.data).toEqual({address:null,products:[]}));
  await api.put(url).send({displayName:"Anonymous"}).expect(401);
  await api.put(url).set("Authorization",a).send({displayName:"  A Buyer  ",phone:"+919876543210",preferences:{receiveEmailAlerts:false}}).expect(200);
  await api.put(url).set("Authorization",a).send({preferences:{receiveTransactionalSms:true}}).expect(200);
  const profile=await api.get(url).set("Authorization",a).expect(200);
  expect(profile.body.data).toMatchObject({displayName:"A Buyer",phone:"+919876543210",preferences:{receiveEmailAlerts:false,receiveTransactionalSms:true}});
  expect(profile.body.data).not.toHaveProperty("passwordHash");
  expect(profile.body.data).not.toHaveProperty("mfaSecret");
  const other=await api.get(url).set("Authorization",b).expect(200);
  expect(other.body.data.displayName).toBeNull();
  await api.put(url).set("Authorization",b).send({phone:"+919876543210"}).expect(409);
  for(const payload of [{role:"SUPER_ADMIN"},{displayName:"   "},{phone:"invalid"},{preferences:{unknown:true}},{userId:"profile-b"}])
    await api.put(url).set("Authorization",a).send(payload).expect(400);
  await api.put(url).set("Authorization",a).send({displayName:null,phone:null}).expect(200);
  await api.get(url).set("Authorization",a).expect(200).expect(res=>expect(res.body.data).toMatchObject({displayName:null,phone:null}));
  await api.get("/api/v1/customer/orders?limit=1").set("Authorization",a).expect(200).expect(res=>expect(res.body).toMatchObject({data:[],hasMore:false}));
  for(const query of ["limit=0","limit=51","offset=-1","offset=abc"])await api.get("/api/v1/customer/orders?"+query).set("Authorization",a).expect(400);
 });
});
