import {z} from "zod";

const policy=z.strictObject({
  code:z.string().regex(/^[A-Z0-9_-]{3,32}$/).refine(value=>value!=="IKIODEMO"),
  from:z.iso.datetime(),
  until:z.iso.datetime(),
}).refine(p=>Date.parse(p.from)<Date.parse(p.until));

export function shippingOffer(raw=process.env.IKIO_PUBLIC_SHIPPING_OFFER_JSON){
  if(!raw)return ()=>undefined;
  try{
    const offer=policy.parse(JSON.parse(raw));
    const from=Date.parse(offer.from),until=Date.parse(offer.until);
    return (now=Date.now())=>now>=from&&now<until?offer.code:undefined;
  }catch{
    console.warn("Invalid IKIO_PUBLIC_SHIPPING_OFFER_JSON. Public offer disabled.");
    return ()=>undefined;
  }
}
