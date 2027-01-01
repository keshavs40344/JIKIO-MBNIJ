import crypto from "node:crypto";
import { FulfilmentStatus, OrderPaymentStatus } from "../types/marketplace.js";

/**
 * Shared contract types published by Agent 1 (Commerce) for:
 * - Agent 2 (Discovery): availability & price semantics
 * - Agent 3 (Service): eligible actions & reason codes
 * - Agent 4 (Finance): immutable financial events
 * - Agent 5 (Quality): deterministic multi-seller fixtures
 */

export type SalesChannel = "MARKETPLACE" | "STOREFRONT";

export type EligibilityReasonCode =
  | "OK"
  | "EMPTY_CART"
  | "INVALID_ITEM"
  | "NOT_FOUND"
  | "CHANNEL_UNLISTED"
  | "UNPUBLISHED"
  | "TAX_NOT_APPROVED"
  | "OUT_OF_STOCK"
  | "INSUFFICIENT_STOCK"
  | "PRICE_CHANGED"
  | "DUPLICATE_VARIANT_CONSOLIDATED";

export interface IdempotencyRecord<T> {
  scopeKey: string;
  principalId: string;
  operation: string;
  idempotencyKey: string;
  fingerprint: string;
  result: T;
  createdAt: Date;
}

export type IdempotencyLookupResult<T> =
  | { kind: "MISS" }
  | { kind: "REPLAY"; record: IdempotencyRecord<T> }
  | { kind: "CONFLICT"; reason: "FINGERPRINT_MISMATCH" };

export function buildIdempotencyScopeKey(
  principalId: string,
  operation: string,
  idempotencyKey: string
): string {
  const cleanPrincipal = principalId.trim();
  const cleanOp = operation.trim();
  const cleanKey = idempotencyKey.trim();
  if (!cleanPrincipal || !cleanOp || !cleanKey) {
    throw new Error("principalId, operation, and idempotencyKey are required.");
  }
  if (cleanKey.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(cleanKey)) {
    throw new Error("idempotencyKey must be 1-128 chars using [A-Za-z0-9._:-].");
  }
  return `${cleanPrincipal}::${cleanOp}::${cleanKey}`;
}

function stableSortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableSortValue);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = stableSortValue((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

export function canonicalRequestFingerprint(payload: unknown): string {
  const normalized = JSON.stringify(stableSortValue(payload));
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

/**
 * In-memory idempotency store implementing the exact contract expected from
 * a PostgreSQL unique-constraint table (principalId, operation, idempotencyKey).
 */
export class IdempotencyStore<T> {
  private readonly records = new Map<string, IdempotencyRecord<T>>();

  lookup(
    principalId: string,
    operation: string,
    idempotencyKey: string,
    fingerprint: string
  ): IdempotencyLookupResult<T> {
    const scopeKey = buildIdempotencyScopeKey(principalId, operation, idempotencyKey);
    const existing = this.records.get(scopeKey);
    if (!existing) return { kind: "MISS" };
    if (existing.fingerprint !== fingerprint) {
      return { kind: "CONFLICT", reason: "FINGERPRINT_MISMATCH" };
    }
    return { kind: "REPLAY", record: existing };
  }

  save(
    principalId: string,
    operation: string,
    idempotencyKey: string,
    fingerprint: string,
    result: T
  ): IdempotencyRecord<T> {
    const scopeKey = buildIdempotencyScopeKey(principalId, operation, idempotencyKey);
    const existing = this.records.get(scopeKey);
    if (existing) {
      if (existing.fingerprint !== fingerprint) {
        throw new Error("Idempotency conflict: key already used with a different request payload.");
      }
      return existing;
    }
    const record: IdempotencyRecord<T> = {
      scopeKey,
      principalId,
      operation,
      idempotencyKey,
      fingerprint,
      result,
      createdAt: new Date(),
    };
    this.records.set(scopeKey, record);
    return record;
  }
}

export interface ConsolidatedCartLine {
  variantId: string;
  quantity: number;
}

export interface CartValidationOutcome {
  ok: boolean;
  items: ConsolidatedCartLine[];
  errors: { code: EligibilityReasonCode; message: string; variantId?: string }[];
}

export function validateAndConsolidateCart(
  rawItems: unknown,
  maxLines = 100,
  maxQtyPerLine = 50
): CartValidationOutcome {
  if (!Array.isArray(rawItems)) {
    return { ok: false, items: [], errors: [{ code: "INVALID_ITEM", message: "Cart items must be an array." }] };
  }
  if (rawItems.length === 0) {
    return { ok: true, items: [], errors: [] };
  }
  if (rawItems.length > maxLines) {
    return { ok: false, items: [], errors: [{ code: "INVALID_ITEM", message: `Cart exceeds maximum of ${maxLines} lines.` }] };
  }

  const errors: CartValidationOutcome["errors"] = [];
  const merged = new Map<string, number>();

  for (const entry of rawItems) {
    if (!entry || typeof entry !== "object") {
      errors.push({ code: "INVALID_ITEM", message: "Each cart line must be an object." });
      continue;
    }
    const { variantId, quantity } = entry as { variantId?: unknown; quantity?: unknown };
    if (typeof variantId !== "string" || !variantId.trim() || variantId.length > 120) {
      errors.push({ code: "INVALID_ITEM", message: "Each item requires a valid variantId." });
      continue;
    }
    if (typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity <= 0) {
      errors.push({ code: "INVALID_ITEM", message: "Quantity must be a positive whole integer.", variantId });
      continue;
    }
    const nextQty = (merged.get(variantId) ?? 0) + quantity;
    if (nextQty > maxQtyPerLine) {
      errors.push({
        code: "INSUFFICIENT_STOCK",
        message: `Quantity for variant '${variantId}' exceeds maximum ${maxQtyPerLine} per line.`,
        variantId,
      });
      continue;
    }
    merged.set(variantId, nextQty);
  }

  // Deterministic ordering prevents deadlocks across concurrent multi-item transactions.
  const items = [...merged.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([variantId, quantity]) => ({ variantId, quantity }));

  return { ok: errors.length === 0, items, errors };
}

export type StockReleaseCause = "CANCELLED" | "RESERVATION_EXPIRED" | "PAYMENT_FAILED";

export interface StockReleaseResult {
  released: boolean;
  alreadyReleased: boolean;
  cause: StockReleaseCause;
  restoredUnits: number;
}

export type LatePaymentOutcome =
  | { action: "CONFIRM_NORMAL" }
  | { action: "ALREADY_CONFIRMED" }
  | { action: "LATE_SUCCESS_RECONCILIATION"; reason: string };

/**
 * Guarantees that any (orderId, subOrderId, variantId) reservation can restore
 * physical stock at most ONCE, regardless of repeated cancel, expiry, or failure events.
 */
export class StockReleaseGuard {
  private readonly releasedKeys = new Map<string, StockReleaseCause>();

  private key(scopeId: string, variantId: string): string {
    return `${scopeId}::${variantId}`;
  }

  tryRelease(
    scopeId: string,
    variantId: string,
    quantity: number,
    cause: StockReleaseCause
  ): StockReleaseResult {
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      throw new Error("Release quantity must be a positive whole integer.");
    }
    const k = this.key(scopeId, variantId);
    if (this.releasedKeys.has(k)) {
      return { released: false, alreadyReleased: true, cause: this.releasedKeys.get(k)!, restoredUnits: 0 };
    }
    this.releasedKeys.set(k, cause);
    return { released: true, alreadyReleased: false, cause, restoredUnits: quantity };
  }

  hasReleased(scopeId: string, variantId: string): boolean {
    return this.releasedKeys.has(this.key(scopeId, variantId));
  }

  evaluatePaymentSuccess(
    orderStatus: OrderPaymentStatus,
    fulfilmentStatus: FulfilmentStatus
  ): LatePaymentOutcome {
    if (orderStatus === OrderPaymentStatus.PAID) {
      return { action: "ALREADY_CONFIRMED" };
    }
    if (
      fulfilmentStatus === FulfilmentStatus.CANCELLED ||
      orderStatus === OrderPaymentStatus.FAILED ||
      orderStatus === OrderPaymentStatus.REFUNDED
    ) {
      return {
        action: "LATE_SUCCESS_RECONCILIATION",
        reason: "Payment succeeded after order cancellation/failure; route to manual reconciliation without consuming stock.",
      };
    }
    return { action: "CONFIRM_NORMAL" };
  }
}

export interface ImmutableCommerceEvent {
  eventId: string;
  eventType:
    | "ORDER_CREATED"
    | "STOCK_RESERVED"
    | "PAYMENT_CONFIRMED"
    | "PAYMENT_FAILED"
    | "STOCK_RELEASED"
    | "SUBORDER_CANCELLED"
    | "LATE_PAYMENT_FLAGGED";
  orderId: string;
  subOrderId?: string;
  sellerId?: string;
  amountPaise: number;
  currency: "INR";
  occurredAt: string;
  reference: string;
}

export interface StockLedgerSnapshotRow {
  variantId: string;
  sku: string;
  sellerId: string;
  availableStock: number;
  reservedStock: number;
  expectedAvailableStock: number;
  expectedReservedStock: number;
}

export interface StockDiscrepancyItem {
  variantId: string;
  sku: string;
  sellerId: string;
  availableDelta: number;
  reservedDelta: number;
  negativeDetected: boolean;
}

export function buildStockDiscrepancyReport(rows: StockLedgerSnapshotRow[]): StockDiscrepancyItem[] {
  const discrepancies: StockDiscrepancyItem[] = [];
  for (const row of rows) {
    const availableDelta = row.availableStock - row.expectedAvailableStock;
    const reservedDelta = row.reservedStock - row.expectedReservedStock;
    const negativeDetected = row.availableStock < 0 || row.reservedStock < 0;
    if (availableDelta !== 0 || reservedDelta !== 0 || negativeDetected) {
      discrepancies.push({
        variantId: row.variantId,
        sku: row.sku,
        sellerId: row.sellerId,
        availableDelta,
        reservedDelta,
        negativeDetected,
      });
    }
  }
  return discrepancies;
}

export interface SyntheticFixtureVariant {
  id: string;
  productId: string;
  sellerId: string;
  sku: string;
  pricePaise: number;
  availableStock: number;
  marketplaceListed: boolean;
  storeListed: boolean;
  published: boolean;
  title: string;
}

/**
 * Reproducible multi-seller fixture for Commerce & Quality testing:
 * - Identical display name across two distinct sellers ("Handpainted Mithila Tussar Saree")
 * - Final-unit shared-channel variant (availableStock = 1)
 * - Marketplace-only, shop-only, and unpublished variants
 */
export function buildCommerceFixture() {
  const sellerA = { id: "seller_icm_madhubani", name: "ICM Madhubani Atelier" };
  const sellerB = { id: "seller_second_atelier", name: "Kashi Heritage Looms" };

  const variants: SyntheticFixtureVariant[] = [
    {
      id: "var_icm_last_unit",
      productId: "prod_icm_tussar_01",
      sellerId: sellerA.id,
      sku: "ICM-MITHILA-LAST-1",
      pricePaise: 1250000, // ₹12,500.00
      availableStock: 1,
      marketplaceListed: true,
      storeListed: true,
      published: true,
      title: "Handpainted Mithila Tussar Saree",
    },
    {
      id: "var_icm_marketplace_only",
      productId: "prod_icm_mkt_02",
      sellerId: sellerA.id,
      sku: "ICM-MKT-ONLY-02",
      pricePaise: 890000,
      availableStock: 3,
      marketplaceListed: true,
      storeListed: false,
      published: true,
      title: "Mithila Silk Dupatta",
    },
    {
      id: "var_icm_shop_only",
      productId: "prod_icm_shop_03",
      sellerId: sellerA.id,
      sku: "ICM-SHOP-ONLY-03",
      pricePaise: 640000,
      availableStock: 2,
      marketplaceListed: false,
      storeListed: true,
      published: true,
      title: "Atelier Exclusive Madhubani Stole",
    },
    {
      id: "var_icm_unpublished",
      productId: "prod_icm_draft_04",
      sellerId: sellerA.id,
      sku: "ICM-DRAFT-04",
      pricePaise: 1500000,
      availableStock: 5,
      marketplaceListed: true,
      storeListed: true,
      published: false,
      title: "Upcoming Bridal Mithila Saree",
    },
    {
      id: "var_second_seller_same_title",
      productId: "prod_kashi_tussar_01",
      sellerId: sellerB.id,
      sku: "KASHI-MITHILA-01",
      pricePaise: 1190000, // ₹11,900.00
      availableStock: 4,
      marketplaceListed: true,
      storeListed: true,
      published: true,
      title: "Handpainted Mithila Tussar Saree",
    },
  ];

  return { sellerA, sellerB, variants };
}

export function isVisibleOnChannel(
  variant: Pick<SyntheticFixtureVariant, "sellerId" | "marketplaceListed" | "storeListed" | "published">,
  channel: SalesChannel,
  storefrontSellerId?: string
): boolean {
  if (!variant.published) return false;
  if (channel === "STOREFRONT") {
    return Boolean(storefrontSellerId) && variant.sellerId === storefrontSellerId && variant.storeListed;
  }
  return variant.marketplaceListed;
}

// ----------------------------------------------------------------------------
// Agent 1 (Next Addition): Checkout recovery diff & reservation expiry guard
// ----------------------------------------------------------------------------

export interface SubmittedCartLine {
  variantId: string;
  quantity: number;
  expectedUnitPricePaise?: number;
}

export interface AuthoritativeVariantState {
  variantId: string;
  productTitle: string;
  unitPricePaise: number;
  availableStock: number;
  purchasable: boolean;
}

export type RecoveryDiffReason =
  | "UNAVAILABLE"
  | "OUT_OF_STOCK"
  | "INSUFFICIENT_STOCK"
  | "PRICE_CHANGED";

export interface CheckoutRecoveryLineDiff {
  variantId: string;
  productTitle: string;
  reason: RecoveryDiffReason;
  requestedQty: number;
  availableQty: number;
  oldUnitPricePaise: number | null;
  newUnitPricePaise: number;
  message: string;
}

export interface CheckoutRecoverySummary {
  canResubmitAsIs: boolean;
  requiresCustomerReview: boolean;
  changedLines: CheckoutRecoveryLineDiff[];
  preservedCartLines: SubmittedCartLine[];
  adjustedTotalPaise: number;
}

export function buildCheckoutRecoveryDiff(
  submitted: SubmittedCartLine[],
  authoritative: AuthoritativeVariantState[]
): CheckoutRecoverySummary {
  const byId = new Map(authoritative.map((a) => [a.variantId, a]));
  const changedLines: CheckoutRecoveryLineDiff[] = [];
  let adjustedTotalPaise = 0;

  for (const line of submitted) {
    const auth = byId.get(line.variantId);
    if (!auth || !auth.purchasable) {
      changedLines.push({
        variantId: line.variantId,
        productTitle: auth?.productTitle ?? line.variantId,
        reason: "UNAVAILABLE",
        requestedQty: line.quantity,
        availableQty: 0,
        oldUnitPricePaise: line.expectedUnitPricePaise ?? null,
        newUnitPricePaise: auth?.unitPricePaise ?? 0,
        message: "This item is no longer available for checkout on this channel.",
      });
      continue;
    }

    if (auth.availableStock <= 0) {
      changedLines.push({
        variantId: line.variantId,
        productTitle: auth.productTitle,
        reason: "OUT_OF_STOCK",
        requestedQty: line.quantity,
        availableQty: 0,
        oldUnitPricePaise: line.expectedUnitPricePaise ?? auth.unitPricePaise,
        newUnitPricePaise: auth.unitPricePaise,
        message: `'${auth.productTitle}' is now out of stock.`,
      });
      continue;
    }

    if (line.quantity > auth.availableStock) {
      changedLines.push({
        variantId: line.variantId,
        productTitle: auth.productTitle,
        reason: "INSUFFICIENT_STOCK",
        requestedQty: line.quantity,
        availableQty: auth.availableStock,
        oldUnitPricePaise: line.expectedUnitPricePaise ?? auth.unitPricePaise,
        newUnitPricePaise: auth.unitPricePaise,
        message: `Only ${auth.availableStock} unit(s) available for '${auth.productTitle}'.`,
      });
    }

    if (
      line.expectedUnitPricePaise !== undefined &&
      line.expectedUnitPricePaise !== auth.unitPricePaise
    ) {
      changedLines.push({
        variantId: line.variantId,
        productTitle: auth.productTitle,
        reason: "PRICE_CHANGED",
        requestedQty: line.quantity,
        availableQty: auth.availableStock,
        oldUnitPricePaise: line.expectedUnitPricePaise,
        newUnitPricePaise: auth.unitPricePaise,
        message: `Price updated for '${auth.productTitle}'. Review the new total before resubmitting.`,
      });
    }

    const effectiveQty = Math.min(line.quantity, auth.availableStock);
    adjustedTotalPaise += effectiveQty * auth.unitPricePaise;
  }

  return {
    canResubmitAsIs: changedLines.length === 0 && submitted.length > 0,
    requiresCustomerReview: changedLines.length > 0,
    changedLines,
    preservedCartLines: submitted.map((l) => ({ ...l })),
    adjustedTotalPaise,
  };
}

export function isReservationExpired(expiresAt: Date, now: Date = new Date()): boolean {
  return now.getTime() >= expiresAt.getTime();
}
