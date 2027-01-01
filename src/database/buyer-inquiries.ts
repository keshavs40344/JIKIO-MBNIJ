import type { BuyerInquiry, PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";

type Create = Pick<BuyerInquiry,"buyerId"|"productId"|"title"|"message">;
type Filter = {buyerId?:string; productId?:string; status?:string};
type Review = {status:"PUBLISHED"; publicQuestion:string; answer:string} | {status:"DECLINED"|"REVIEWING"};

// One open question per buyer and listing. Null product identifies an account request.
export class BuyerInquiries {
  private readonly rows = new Map<string,BuyerInquiry>();
  constructor(private readonly client?:()=>PrismaClient) {}

  async submit(input:Create) {
    const openKey = JSON.stringify([input.buyerId,input.productId]);
    const data = {...input,openKey,id:randomUUID(),status:"OPEN"};
    if(this.client) {
      try { return await this.client().buyerInquiry.create({data}); }
      catch(error) {
        if((error as {code?:string}).code==="P2002") return null;
        throw error;
      }
    }
    if([...this.rows.values()].some(row=>row.openKey===openKey)) return null;
    const row = {...data,createdAt:new Date(),updatedAt:new Date(),publicQuestion:null,answer:null,reviewedBy:null};
    this.rows.set(row.id,row);
    return row;
  }

  async list(where:Filter,skip=0) {
    if(this.client) return this.client().buyerInquiry.findMany({where,skip,take:21,orderBy:[{createdAt:"desc"},{id:"asc"}]});
    return [...this.rows.values()].filter(row=>Object.entries(where).every(([k,v])=>row[k as keyof Filter]===v))
      .sort((a,b)=>b.createdAt.getTime()-a.createdAt.getTime()||a.id.localeCompare(b.id)).slice(skip,skip+21);
  }

  async decide(id:string,actor:string,decision:Review|{status:"WITHDRAWN"}) {
    const withdraw=decision.status==="WITHDRAWN";
    const allowed=withdraw ? ["OPEN","REVIEWING"] : decision.status==="DECLINED" ? ["OPEN","PUBLISHED","REVIEWING"] : ["OPEN"];
    const where={id,status:{in:allowed},...(withdraw?{buyerId:actor}:{}),
      ...(decision.status==="PUBLISHED"?{productId:{not:null}}:decision.status==="REVIEWING"?{productId:null}:{})};
    const data={...decision,reviewedBy:actor,...(decision.status==="REVIEWING"?{}:{openKey:null})};
    if(this.client) return (await this.client().buyerInquiry.updateMany({where,data})).count===1;
    const row=this.rows.get(id);
    if(!row||!allowed.includes(row.status)||(withdraw&&actor!==row.buyerId)||
      (decision.status==="PUBLISHED"&&!row.productId)||(decision.status==="REVIEWING"&&row.productId)) return false;
    Object.assign(row,data,{updatedAt:new Date()});
    return true;
  }
}
