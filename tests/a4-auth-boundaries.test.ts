import {describe,it,expect} from "vitest";
import request from "supertest";
import {createApp} from "../src/server/app.js";
import {FoundationRepository} from "../src/database/repository.js";
import {TokenService} from "../src/auth/token.service.js";
import {PasswordService} from "../src/auth/password.service.js";
import {UserRole} from "../src/types/auth.js";
import {AuthAttemptBudget} from "../src/middleware/auth-attempt-guard.js";

describe("A4 authentication boundaries",()=>{
  it("rejects mismatched session owners and stale roles, and revokes every session",async()=>{
    const repo = new FoundationRepository();
    const tokenService = new TokenService("test-a4-session-secret");
    const api = request(createApp({repo,tokenService}));
    const a = await repo.createUser({id:"a4-a",email:"a@example.test",passwordHash:"fixture",role:UserRole.CUSTOMER,isActive:true,isMfaEnabled:false,createdAt:new Date(),updatedAt:new Date()});
    const b = await repo.createUser({...a,id:"a4-b",email:"b@example.test"});
    for(const [id,userId] of [["s1",a.id],["s2",a.id],["s3",b.id]]) await repo.createSession({id,userId,tokenHash:id,expiresAt:new Date(Date.now()+900000),createdAt:new Date()});
    const sign=(id:string)=>tokenService.signAccessToken({userId:a.id,email:a.email,role:a.role,sessionId:id});
    const header=(id:string)=>"Bearer "+sign(id);
    await api.get("/api/v1/customer/profile").set("Authorization",header("s1")).expect(200);
    await api.get("/api/v1/customer/profile").set("Authorization",header("s3")).expect(401);
    await api.post("/api/v1/auth/logout-all").set("Authorization",header("s1")).expect(200);
    await api.get("/api/v1/customer/profile").set("Authorization",header("s2")).expect(401);
    await repo.createSession({id:"s4",userId:a.id,tokenHash:"s4",expiresAt:new Date(Date.now()+900000),createdAt:new Date()});
    await repo.updateUserRole(a.id,UserRole.SELLER_APPLICANT);
    await api.get("/api/v1/ui/views/view-account").set("Authorization",header("s4")).expect(401);
  });
  it("validates auth payloads, caps repeated attempts and rejects bcrypt truncation at registration",async()=>{
    const api=request(createApp({repo:new FoundationRepository()}));
    await api.post("/api/v1/auth/customer/register").send({email:123,password:[]}).expect(400);
    expect(PasswordService.validateComplexity("é".repeat(37)).valid).toBe(false);
    for(let i=0;i<8;i++) await api.post("/api/v1/auth/customer/login").send({email:"missing@example.test",password:"invalid"}).expect(401);
    const res=await api.post("/api/v1/auth/customer/login").send({email:"missing@example.test",password:"invalid"}).expect(429);
    expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
  });
  it("expires budgets and bounds memory without silently permitting excess keys",()=>{
    let time=100000;
    const limit=new AuthAttemptBudget(1,()=>time);
    expect(limit.consume("a",1,1000)).toBe(0);
    expect(limit.consume("a",1,1000)).toBe(1);
    expect(limit.consume("b",1,1000)).toBe(60);
    time+=1001;
    expect(limit.consume("b",1,1000)).toBe(0);
  });
});
