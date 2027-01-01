import { z } from "zod";

const dimension=z.number().positive().max(2000).multipleOf(0.1).optional();
const row=z.strictObject({
  size:z.string().trim().min(1).max(100),
  chest:dimension,waist:dimension,hip:dimension,length:dimension,width:dimension,foot:dimension,
}).refine(value=>Object.values(value).some(n=>typeof n==="number"));
export const chartInput=z.strictObject({
  revision:z.number().int().min(0).max(2147483646),
  rows:z.array(row).max(60),
}).refine(({rows})=>new Set(rows.map(r=>r.size)).size===rows.length);
export type SizeChart=z.infer<typeof chartInput>;

export class SizeCharts {
  private readonly memory=new Map<string,string>();
  private readonly attributeKey="ikio.seller.measurements.cm.v1";
  constructor(private readonly db?:()=>import("@prisma/client").PrismaClient) {}
  async read(productId:string):Promise<SizeChart>{
    const productId_attributeKey={productId,attributeKey:this.attributeKey};
    const value=this.db?(await this.db().productAttribute.findUnique({where:{productId_attributeKey}}))?.attributeValue:this.memory.get(productId);
    return value ? chartInput.parse(JSON.parse(value)) : {revision:0,rows:[]};
  }
  async save(productId:string,sellerId:string,chart:SizeChart):Promise<SizeChart|null>{
    const previous=await this.read(productId);
    if(previous.revision!==chart.revision||chart.revision>=2147483646)return null;
    const next={revision:chart.revision+1,rows:chart.rows};
    const key={productId,attributeKey:this.attributeKey};
    const attributeValue=JSON.stringify(next);
    if(!this.db){
      const current=this.memory.get(productId);
      if((current?JSON.parse(current).revision:0)!==chart.revision)return null;
      this.memory.set(productId,attributeValue);
      return next;
    }
    try{
      return await this.db().$transaction(async tx=>{
        if(!await tx.product.findFirst({where:{id:productId,sellerId},select:{id:true}}))return null;
        if(!chart.revision)await tx.productAttribute.create({data:{...key,attributeValue}});
        else {
          const updated=await tx.productAttribute.updateMany({where:{...key,attributeValue:JSON.stringify(previous)},data:{attributeValue}});
          if(!updated.count)return null;
        }
        return next;
      });
    }catch(error){
      if((error as {code?:string}).code==="P2002")return null;
      throw error;
    }
  }
}
