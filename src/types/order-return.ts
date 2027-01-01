import type { ReturnRequestStatus } from "@prisma/client";
import type { SecurityAuditEventRecord } from "./auth.js";

export const returnReasons = ["DAMAGED", "WRONG_ITEM", "FIT", "NOT_AS_DESCRIBED", "EXCHANGE", "OTHER"] as const;
export const returnDecisions = ["APPROVED", "REJECTED"] as const;
export const returnPageSize = 20;

export interface ReturnSubmission {
  orderItemId: string;
  quantity: number;
  reason: typeof returnReasons[number];
  notes?: string;
}

export interface ReturnDecision {
  decision: typeof returnDecisions[number];
  response?: string;
}

export type ExchangeStep =
  | {stage:"INSPECTED"|"DELIVERED"}
  | {stage:"FAILED";response:string}
  | {stage:"DISPATCHED";sku:string;tracking:string};

export function priorStage(step:ExchangeStep){
  if(step.stage==="DELIVERED")return "DISPATCHED";
  if(step.stage==="DISPATCHED")return "INSPECTED";
  return null;
}

export interface OrderReturn {
  exchangeStage?:string|null;
  replacementSku?:string|null;
  exchangeTracking?:string|null;
  id: string;
  orderId: string;
  orderNumber: string;
  sellerStoreName: string;
  status: ReturnRequestStatus;
  reason: string;
  response: string | null;
  isDemo: boolean;
  items: { orderItemId: string; quantity: number; productName: string; size: string; notes: string | null }[];
  createdAt: Date;
  updatedAt: Date;
}

export const sellerReturnStatuses = ["REQUESTED", "APPROVED", "PICKUP_SCHEDULED", "RECEIVED_QC_PENDING", "QC_PASSED", "QC_FAILED", "REJECTED", "REFUNDED"] as const;
export type SellerOrderReturn = {
  id: string;
  orderNumber: string;
  subOrderNumber: string;
  status: ReturnRequestStatus;
  reason: string;
  isDemo: boolean;
  items: { productName: string; size: string; quantity: number }[];
  createdAt: Date;
  updatedAt: Date;
};

export type ReturnFilter = { customerId: string } | { status?: ReturnRequestStatus };
export type ReturnSubmissionResult = "CREATED" | "NOT_FOUND" | "NOT_DELIVERED" | "QUANTITY_UNAVAILABLE";

export interface OrderReturnRepository {
  listRequestedReturnQuantities(orderId: string): Promise<Record<string, number>>;
  requestOrderReturn(customerId: string, orderId: string, input: ReturnSubmission): Promise<ReturnSubmissionResult>;
  listOrderReturns(filter: ReturnFilter, offset: number): Promise<OrderReturn[]>;
  listSellerOrderReturns(sellerId: string, status: ReturnRequestStatus | undefined, offset: number): Promise<SellerOrderReturn[]>;
  advanceExchange(id:string,step:ExchangeStep,audit:SecurityAuditEventRecord,demoOnly:boolean):Promise<boolean>;
  resolveOrderReturn(id: string, input: ReturnDecision, audit: SecurityAuditEventRecord): Promise<boolean>;
}
