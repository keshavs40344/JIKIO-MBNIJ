import type { SqlExecutor } from "./stock-service.js";
import { UserRole, type UserRecord, type SessionRecord } from "../types/auth.js";

export class IdentityRepository {
 constructor(private readonly db: SqlExecutor) {}
 async createUser(user: UserRecord): Promise<UserRecord> {
  if (user.role !== UserRole.CUSTOMER || user.isMfaEnabled || user.mfaSecret) throw new Error("Only customer registration is supported");
  await this.db.query("INSERT INTO public.jikio_users(id,email,phone,password_hash,role,is_active,created_at,updated_at) VALUES($1,$2,$3,$4,'CUSTOMER',$5,$6,$7)",[user.id,user.email.trim().toLowerCase(),user.phone??null,user.passwordHash,user.isActive,user.createdAt,user.updatedAt]);
  return user;
 }
 private async find(where: "id=$1" | "lower(email)=lower($1)", value:string): Promise<UserRecord|null> {
  const result=await this.db.query("SELECT id,email,phone,password_hash,role,is_active,is_mfa_enabled,created_at,updated_at FROM public.jikio_users WHERE "+where,[value]);
  const r=result.rows[0];
  if (!r) return null;
  return {id:String(r.id),email:String(r.email),phone:r.phone==null?null:String(r.phone),passwordHash:String(r.password_hash),role:r.role as UserRole,isActive:r.is_active===true,isMfaEnabled:r.is_mfa_enabled===true,mfaSecret:null,createdAt:new Date(String(r.created_at)),updatedAt:new Date(String(r.updated_at))};
 }
 findUserById(id:string){return this.find("id=$1",id);}
 findUserByEmail(email:string){return this.find("lower(email)=lower($1)",email.trim());}
 async createSession(s:SessionRecord):Promise<void>{
  await this.db.query("INSERT INTO public.jikio_sessions(id,user_id,token_hash,expires_at,revoked_at,ip_hash,user_agent,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",[s.id,s.userId,s.tokenHash,s.expiresAt,s.revokedAt??null,s.ipHash??null,s.userAgent??null,s.createdAt]);
 }
 async findSessionById(id:string):Promise<SessionRecord|null>{
  const r=(await this.db.query("SELECT s.* FROM public.jikio_sessions s JOIN public.jikio_users u ON u.id=s.user_id WHERE s.id=$1 AND u.is_active",[id])).rows[0];
  if(!r)return null;
  return {id:String(r.id),userId:String(r.user_id),tokenHash:String(r.token_hash),expiresAt:new Date(String(r.expires_at)),revokedAt:r.revoked_at==null?null:new Date(String(r.revoked_at)),ipHash:r.ip_hash==null?null:String(r.ip_hash),userAgent:r.user_agent==null?null:String(r.user_agent),createdAt:new Date(String(r.created_at))};
 }
 async revokeSession(id:string):Promise<void>{await this.db.query("UPDATE public.jikio_sessions SET revoked_at=now() WHERE id=$1 AND revoked_at IS NULL",[id]);}
 async revokeAllUserSessions(userId:string):Promise<void>{await this.db.query("UPDATE public.jikio_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL",[userId]);}
}
