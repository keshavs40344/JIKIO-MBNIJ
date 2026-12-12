import type {ProductRecord,ProductVariantRecord} from "../types/marketplace.js";
type Row={product:ProductRecord;variants:ProductVariantRecord[]};
type Range={minPrice?:number;maxPrice?:number;sortBy?:"price_asc"|"price_desc"|"newest"};
export function availableVariants(variants:ProductVariantRecord[],filter?:Range){
 return variants.filter(v=>v.availableStock>0 && (filter?.minPrice===undefined||v.price>=filter.minPrice) && (filter?.maxPrice===undefined||v.price<=filter.maxPrice));
}
export function sortCatalogue<T extends Row>(rows:T[],filter?:Range):T[]{
 const keyed=rows.map(row=>({row,price:Math.min(...availableVariants(row.variants,filter).map(v=>v.price)),date:row.product.createdAt.getTime()}));
 keyed.sort((a,b)=>{
  const delta=filter?.sortBy==="price_asc"?a.price-b.price:filter?.sortBy==="price_desc"?b.price-a.price:b.date-a.date;
  return delta || b.date-a.date || (a.row.product.id<b.row.product.id?-1:a.row.product.id>b.row.product.id?1:0);
 });
 return keyed.map(x=>x.row);
}
