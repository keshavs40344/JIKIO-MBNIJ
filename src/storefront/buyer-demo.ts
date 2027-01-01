import {FoundationRepository} from "../database/repository.js";
import {FulfilmentStatus,OrderPaymentStatus} from "../types/marketplace.js";
import {chartInput} from "./size-chart.js";
import {resolveMarketplaceMode} from "../config/marketplace-mode.js";

function measurements(category:string,size:string,i:number){
  switch(category){
    case "cat_ethnic":return {size,length:550,width:112};
    case "cat_accessories":return {size,length:200,width:65};
    case "cat_footwear":return {size,foot:[26.5,27.5,28.5][i]};
    case "cat_men":return {size,chest:102+i*5,waist:94+i*5,length:74+i};
    case "cat_wedding":return {size,chest:92,waist:76,length:108};
    case "cat_women":return {size,chest:90+i*5,waist:82+i*5,length:114+i};
    default:throw Error("No sample measurement for "+category);
  }
}

export async function populateBuyerDemo(repo:FoundationRepository){
  if(resolveMarketplaceMode(process.env).mode!=="demo"||process.env.IKIO_EXPANDED_DEMO!=="true"||!(repo instanceof FoundationRepository))
    throw Error("Requires isolated memory demo");
  const buyer="user_demo_customer_1";
  if(!(await repo.findUserById(buyer)))throw Error("Missing sample customer");
  const products=await repo.listApprovedProducts({});
  const address={recipientName:"Demo Buyer",street:"Sample Street",city:"Madhubani",state:"Bihar",postalCode:"847211",phone:"9999999999",country:"India"};
  await repo.saveDeliveryAddress(buyer,address);
  const picks=products.filter(row=>row.product.sellerId==="seller_demo_1"&&row.variants[0].availableStock>1).slice(0,4);
  await repo.replaceSavedProducts(buyer,picks.map(row=>row.product.id));
  for(const {product,variants} of products){
    const sizes=[...new Set(variants.map(v=>v.sizeName))];
    const rows=sizes.map((size,index)=>measurements(product.categoryId,size,index));
    if(!await repo.sizeCharts.save(product.id,product.sellerId,chartInput.parse({revision:0,rows})))throw Error("Missing demo chart");
    const q=await repo.inquiries.submit({buyerId:"user_demo_customer_2",productId:product.id,title:product.title,message:"Which material and sizes are shown?"});
    if(q)await repo.inquiries.decide(q.id,"admin_owner_vespera",{status:"PUBLISHED",publicQuestion:"Which material and sizes are shown?",answer:"Demo · "+product.fabricMaterial+" · "+sizes.join(", ")+". See sample measurements in the size guide."});
  }
  const stages=[FulfilmentStatus.PROCESSING,FulfilmentStatus.DISPATCHED,FulfilmentStatus.IN_TRANSIT,FulfilmentStatus.DELIVERED];
  for(const [index,{product,variants}] of picks.entries()){
    const order=await repo.createCustomerOrder(buyer,"customer1@demo.local",[{variantId:variants[0].id,quantity:1}],address,OrderPaymentStatus.PAID,{paymentMethod:"DEMO"});
    const part=order.subOrders[0];
    for(const stage of stages.slice(0,index+1)){
      const ship=stage===FulfilmentStatus.DISPATCHED;
      await repo.updateSubOrderStatus(part.id,stage,ship?"Sample courier":undefined,ship?"DEMO-"+(1001+index):undefined);
    }
    if(index===3){
      const purchase=await repo.findReviewPurchase(product.id,buyer);
      if(!purchase)throw Error("Missing delivered sample order");
      const review=await repo.createProductReview(product.id,buyer,purchase,{rating:4,title:"Demo purchase",body:"Sample review for the delivered piece. The size guide helped with the selection."});
      if(review)await repo.moderateProductReview(review,"APPROVED");
    }
  }
}
