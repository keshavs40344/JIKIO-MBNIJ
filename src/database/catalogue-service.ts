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
}
