import {describe,it,expect} from "vitest";
import request from "supertest";
import {createApp} from "../src/server/app.js";
import {FoundationRepository} from "../src/database/repository.js";
import {TokenService} from "../src/auth/token.service.js";
import {UserRole,VerificationStatus,DocumentType} from "../src/types/auth.js";
describe("A6 owner operations",()=>{
 it("restricts seller document inspection, omits storage keys and validates audit filters",async()=>{
  const repo=new FoundationRepository();
  const tokens=new TokenService("a6-test-secret");
  const api=request(createApp({repo,tokenService:tokens}));
  const now=new Date();
  async function login(id:string,role:UserRole){
   await repo.createUser({id,email:id+"@example.test",passwordHash:"fixture",role,isActive:true,isMfaEnabled:false,createdAt:now,updatedAt:now});
   await repo.createSession({id:"s-"+id,userId:id,tokenHash:id,createdAt:now,expiresAt:new Date(Date.now()+900000)});
   return "Bearer "+tokens.signAccessToken({userId:id,email:id+"@example.test",role,sessionId:"s-"+id});
  }
  const owner=await login("owner",UserRole.SUPER_ADMIN),buyer=await login("buyer",UserRole.CUSTOMER);
  await repo.createSellerProfile({id:"seller-a6",userId:"buyer",storeName:"Test seller",verificationStatus:VerificationStatus.SUBMITTED,createdAt:now,updatedAt:now});
  await repo.createSellerDocument({id:"doc-a6",sellerId:"seller-a6",documentType:DocumentType.BUSINESS_PAN,privateStorageKey:"kyc/seller-a6/private.pdf",originalFileName:"test.pdf",mimeType:"application/pdf",fileSizeBytes:12,verificationStatus:VerificationStatus.SUBMITTED,createdAt:now});
  const path="/api/v1/admin/sellers/seller-a6/documents";
  await api.get(path).expect(401);
  await api.get(path).set("Authorization",buyer).expect(403);
  const result=await api.get(path).set("Authorization",owner).expect(200).expect("Cache-Control","private, no-store");
  expect(result.body.data[0].documentId).toBe("doc-a6");
  expect(result.text).not.toContain("privateStorageKey");
  expect(result.text).not.toContain("kyc/seller-a6");
  await api.get("/api/v1/admin/sellers/missing/documents").set("Authorization",owner).expect(404);
  await api.get("/api/v1/admin/audit-logs?action=KYC_DOCUMENT_LIST_VIEWED&limit=5").set("Authorization",owner).expect(200).expect(res=>expect(res.body.data.length).toBe(1));
  for(const query of ["limit=0","limit=101","limit=abc","actorId=a&actorId=b"])await api.get("/api/v1/admin/audit-logs?"+query).set("Authorization",owner).expect(400);
  await api.post("/api/v1/admin/sellers/seller-a6/decision").set("Authorization",owner).send({status:"APPROVED",reason:{bad:true}}).expect(400);
 });
});
