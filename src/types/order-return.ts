import type { ReturnRequestStatus } from "@prisma/client";
import type { SecurityAuditEventRecord } from "./auth.js";

export const returnReasons = ["DAMAGED", "WRONG_ITEM", "FIT", "NOT_AS_DESCRIBED", "OTHER"] as const;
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

export interface OrderReturn {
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

export type ReturnFilter = { customerId: string } | { status?: ReturnRequestStatus };
export type ReturnSubmissionResult = "CREATED" | "NOT_FOUND" | "NOT_DELIVERED" | "QUANTITY_UNAVAILABLE";

export interface OrderReturnRepository {
  listRequestedReturnQuantities(orderId: string): Promise<Record<string, number>>;
  requestOrderReturn(customerId: string, orderId: string, input: ReturnSubmission): Promise<ReturnSubmissionResult>;
  listOrderReturns(filter: ReturnFilter, offset: number): Promise<OrderReturn[]>;
  resolveOrderReturn(id: string, input: ReturnDecision, audit: SecurityAuditEventRecord): Promise<boolean>;
}
