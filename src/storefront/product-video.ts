import type {PrismaClient,ProductVideo} from "@prisma/client";
import {z} from "zod";

const revision=z.number().int().min(0).max(2147483646);
export const videoSubmission=z.union([
  z.strictObject({revision,videoId:z.string().trim().regex(/^[A-Za-z0-9_-]{11}$/),rightsConfirmed:z.literal(true)}),
  z.strictObject({revision,withdraw:z.literal(true)}),
]);
export const videoDecision=z.strictObject({revision,decision:z.enum(["APPROVED","DECLINED"])});
export const videoQueue=z.strictObject({status:z.enum(["PENDING","APPROVED"]).default("PENDING"),
  offset:z.coerce.number().int().min(0).max(100000).default(0)});

export class ProductVideos {
  private rows=new Map<string,ProductVideo>();
  constructor(private db?:()=>PrismaClient){}
  async read(productId:string){
    return this.db?this.db().productVideo.findUnique({where:{productId}}):this.rows.get(productId);
  }
  async list(status:string,skip:number){
    if(this.db)return this.db().productVideo.findMany({where:{status},skip,take:21,
      orderBy:[{updatedAt:"asc"},{productId:"asc"}]});
    return [...this.rows.values()].filter(row=>row.status===status)
      .sort((a,b)=>a.updatedAt.getTime()-b.updatedAt.getTime()||a.productId.localeCompare(b.productId))
      .slice(skip,skip+21);
  }
  async submit(productId:string,sellerId:string,input:z.infer<typeof videoSubmission>){
    const previous=await this.read(productId);
    if((previous?.revision??0)!==input.revision || previous&&previous.sellerId!==sellerId)return false;
    if("withdraw" in input&&(!previous||previous.status==="WITHDRAWN"))return false;
    return this.write({productId,sellerId,revision:input.revision+1,updatedAt:new Date(),reviewerId:null,
      videoId:"videoId" in input?input.videoId:previous!.videoId,status:"videoId" in input?"PENDING":"WITHDRAWN"});
  }
  async review(productId:string,reviewerId:string,input:z.infer<typeof videoDecision>){
    const previous=await this.read(productId);
    if(!previous||previous.revision!==input.revision)return false;
    if(previous.status!=="PENDING"&&!(previous.status==="APPROVED"&&input.decision==="DECLINED"))return false;
    return this.write({...previous,revision:previous.revision+1,status:input.decision,reviewerId,updatedAt:new Date()});
  }
  private async write(row:ProductVideo){
    const {productId,sellerId,revision,...changes}=row;
    if(!this.db){
      if((this.rows.get(productId)?.revision??0)!==revision-1)return false;
      this.rows.set(productId,row);
      return true;
    }
    if(revision===1){
      try{await this.db().productVideo.create({data:row});return true;}
      catch(e){if((e as {code?:string}).code==="P2002")return false;throw e;}
    }
    const result=await this.db().productVideo.updateMany({where:{productId,sellerId,revision:revision-1,
      product:{sellerId}},data:{...changes,revision}});
    return result.count===1;
  }
}
