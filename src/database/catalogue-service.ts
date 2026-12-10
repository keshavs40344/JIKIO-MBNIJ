import type { SqlExecutor } from "./stock-service.js";
export interface CatalogueFilters {
 query?: string; category?: string; brand?: string;
 minPaise?: number; maxPaise?: number; limit?: number; offset?: number;
}
export class CatalogueService {
 constructor(private readonly db: SqlExecutor) {}
 async search(filters: CatalogueFilters = {}) {
  const {query="",category,brand,minPaise,maxPaise,limit=30,offset=0}=filters;
  for(const n of [minPaise,maxPaise,limit,offset]) {
   if(n!==undefined && (!Number.isSafeInteger(n)||n<0)) throw new Error("Invalid catalogue filter");
  }
  if(limit<1||limit>100||query.length>500||(minPaise!==undefined&&maxPaise!==undefined&&minPaise>maxPaise)) throw new Error("Invalid catalogue filter");
  return (await this.db.query("SELECT * FROM jikio_search_catalogue($1,$2,$3,$4::bigint,$5::bigint,$6::integer,$7::integer)",[query,category??null,brand??null,minPaise??null,maxPaise??null,limit,offset])).rows;
 }
 async detail(productId: string) {
  if (typeof productId !== "string" || !productId.trim() || productId.length > 200) throw new Error("Invalid product ID");
  const products = await this.db.query("SELECT product_id,seller_id,title,description,price_paise FROM public.jikio_marketplace_catalogue WHERE product_id=$1",[productId]);
  if (!products.rows.length) return null;
  const variants = await this.db.query("SELECT * FROM public.jikio_marketplace_variants WHERE product_id=$1 ORDER BY sku",[productId]);
  const images = await this.db.query("SELECT i.position,i.storage_key,i.alt_text FROM public.jikio_product_images i JOIN public.jikio_marketplace_catalogue p ON p.product_id=i.product_id WHERE i.product_id=$1 ORDER BY i.position",[productId]);
  return {...products.rows[0],variants:variants.rows,images:images.rows};
 }
 async saveProduct(sellerId:string, productId:string, title:string, description:string, pricePaise:number, publication:string) {
  if (![sellerId,productId,title].every(v=>typeof v==="string"&&v.trim()&&v.length<=200) || typeof description!=="string" || description.length>10000 || !Number.isSafeInteger(pricePaise) || pricePaise<0 || !["draft","marketplace","store","both"].includes(publication)) throw new Error("Invalid product");
  const result=await this.db.query("SELECT public.jikio_save_product($1,$2,$3,$4,$5::bigint,$6) AS saved",[productId,sellerId,title,description,pricePaise,publication]);
  return result.rows[0]?.saved===true;
 }
 async sellerProducts(sellerId:string) {
  return (await this.db.query("SELECT product_id,title,description,price_paise,publication,moderation FROM public.jikio_products WHERE seller_id=$1 ORDER BY created_at DESC,product_id LIMIT 100",[sellerId])).rows;
 }
 async moderationQueue() {
  return (await this.db.query("SELECT product_id,seller_id,title,description,price_paise,publication FROM public.jikio_products WHERE moderation='pending' ORDER BY created_at,product_id LIMIT 100",[])).rows;
 }
 async moderate(productId:string, decision:string) {
  if (!productId.trim() || productId.length>200 || !["approved","rejected"].includes(decision)) throw new Error("Invalid moderation");
  const result=await this.db.query("SELECT public.jikio_moderate_product($1,$2) AS updated",[productId,decision]);
  return result.rows[0]?.updated===true;
 }
 async sellerInventory(sellerId:string) {
  return (await this.db.query("SELECT i.sku,i.available FROM public.jikio_inventory i JOIN public.jikio_sellers s ON s.seller_id=i.seller_id WHERE i.seller_id=$1 AND s.status='approved' ORDER BY i.sku LIMIT 100", [sellerId])).rows;
 }
 async adjustStock(sellerId:string,sku:string,adjustmentId:string,delta:number) {
  if (![sellerId,sku,adjustmentId].every(v=>typeof v==="string"&&v.trim()&&v.length<=200) || !Number.isSafeInteger(delta) || delta===0) throw new Error("Invalid stock adjustment");
  const result=await this.db.query("SELECT public.jikio_adjust_stock($1,$2,$3,$4::bigint) AS updated",[adjustmentId,sellerId,sku,delta]);
  return result.rows[0]?.updated===true;
 }
}
