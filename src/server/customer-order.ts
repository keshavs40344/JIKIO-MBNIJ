import type {CustomerOrderRecord} from "../types/marketplace.js";
// Customer-visible financial totals only. Internal seller settlements remain available to authorised staff.
export function customerOrder(order:CustomerOrderRecord){
 const {subOrders,...base}=order;
 return {...base,subOrders:subOrders.map(({commissionRate,commissionAmount,netSellerAmount,items,...part})=>({...part,items:items.map(({approvedTaxConfigId,...item})=>item)}))};
}
