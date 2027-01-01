/**
 * Agent 4: JIKIO Integrated Marketing Agency Platform (Phase 11).
 * - Campaign management (draft -> approved -> scheduled) with integer paise budgets
 * - Consent-aware CRM eligibility & suppression enforcement
 * - Coupon & discount rules (exact integer paise, min order, expiry, usage cap)
 * - Honest marketing analytics (returns null when required spend/traffic data is absent)
 * Never sends real marketing messages without explicit consent and activation.
 */

export type CampaignStatus = "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "SCHEDULED" | "PAUSED";

export interface MarketingCampaign {
  id: string;
  title: string;
  scope: "MARKETPLACE" | "SELLER";
  sellerId: string | null;
  objective: "AWARENESS" | "CONVERSION" | "RETENTION" | "FESTIVAL";
  status: CampaignStatus;
  budgetPaise: number;
  startAt: string;
  endAt: string;
  createdBy: string;
  approvedBy: string | null;
  simulationOnly: true;
}

export class CampaignStore {
  private readonly campaigns = new Map<string, MarketingCampaign>();

  createDraft(input: {
    id: string;
    title: string;
    scope: "MARKETPLACE" | "SELLER";
    sellerId?: string | null;
    objective: MarketingCampaign["objective"];
    budgetPaise: number;
    startAt: string;
    endAt: string;
    createdBy: string;
  }): MarketingCampaign {
    if (!input.title.trim() || input.title.length > 120) throw new Error("Campaign title must be 1-120 chars.");
    if (!Number.isSafeInteger(input.budgetPaise) || input.budgetPaise < 0) throw new Error("budgetPaise must be a non-negative integer.");
    if (Date.parse(input.endAt) <= Date.parse(input.startAt)) throw new Error("Campaign endAt must be after startAt.");
    if (input.scope === "SELLER" && !input.sellerId) throw new Error("sellerId is required for seller-scoped campaigns.");

    const record: MarketingCampaign = {
      id: input.id,
      title: input.title.trim(),
      scope: input.scope,
      sellerId: input.scope === "SELLER" ? input.sellerId! : null,
      objective: input.objective,
      status: "DRAFT",
      budgetPaise: input.budgetPaise,
      startAt: input.startAt,
      endAt: input.endAt,
      createdBy: input.createdBy,
      approvedBy: null,
      simulationOnly: true,
    };
    this.campaigns.set(record.id, record);
    return structuredClone(record);
  }

  approve(campaignId: string, approverId: string): MarketingCampaign {
    const c = this.campaigns.get(campaignId);
    if (!c) throw new Error("Campaign not found.");
    if (c.status !== "DRAFT" && c.status !== "PENDING_APPROVAL") {
      throw new Error("Only draft or pending campaigns can be approved.");
    }
    c.status = "APPROVED";
    c.approvedBy = approverId;
    return structuredClone(c);
  }

  listForActor(role: "OWNER" | "SELLER", sellerId?: string): MarketingCampaign[] {
    return [...this.campaigns.values()]
      .filter((c) => role === "OWNER" || (c.scope === "SELLER" && c.sellerId === sellerId))
      .map((c) => structuredClone(c));
  }
}

export interface CrmProfileInput {
  customerId: string;
  marketingConsent: boolean;
  suppressed: boolean;
  unsubscribed: boolean;
}

export function evaluateCrmEligibility(profile: CrmProfileInput): { eligible: boolean; reason: string } {
  if (profile.unsubscribed) return { eligible: false, reason: "UNSUBSCRIBED" };
  if (profile.suppressed) return { eligible: false, reason: "SUPPRESSED" };
  if (!profile.marketingConsent) return { eligible: false, reason: "MISSING_CONSENT" };
  return { eligible: true, reason: "CONSENTED" };
}

export interface CouponRule {
  code: string;
  kind: "PERCENT" | "FLAT_PAISE";
  value: number; // percent (1..50) or flat paise
  minOrderPaise: number;
  maxDiscountPaise?: number;
  usageLimit: number;
  usedCount: number;
  sellerId?: string | null;
  expiresAt: Date;
}

export function evaluateCouponDiscountPaise(
  coupon: CouponRule,
  orderSubtotalPaise: number,
  options?: { sellerId?: string | null; now?: Date }
): { valid: boolean; discountPaise: number; reason?: string } {
  const now = options?.now ?? new Date();
  if (!Number.isSafeInteger(orderSubtotalPaise) || orderSubtotalPaise < 0) {
    return { valid: false, discountPaise: 0, reason: "INVALID_SUBTOTAL" };
  }
  if (now.getTime() > coupon.expiresAt.getTime()) {
    return { valid: false, discountPaise: 0, reason: "EXPIRED" };
  }
  if (coupon.usedCount >= coupon.usageLimit) {
    return { valid: false, discountPaise: 0, reason: "USAGE_LIMIT_REACHED" };
  }
  if (coupon.sellerId && options?.sellerId !== coupon.sellerId) {
    return { valid: false, discountPaise: 0, reason: "SELLER_MISMATCH" };
  }
  if (orderSubtotalPaise < coupon.minOrderPaise) {
    return { valid: false, discountPaise: 0, reason: "BELOW_MINIMUM_ORDER" };
  }

  let discountPaise =
    coupon.kind === "FLAT_PAISE"
      ? coupon.value
      : Math.round((orderSubtotalPaise * coupon.value) / 100);
  if (coupon.maxDiscountPaise !== undefined) {
    discountPaise = Math.min(discountPaise, coupon.maxDiscountPaise);
  }
  discountPaise = Math.max(0, Math.min(discountPaise, orderSubtotalPaise));
  return { valid: true, discountPaise };
}

export interface MarketingAnalyticsInput {
  attributedRevenuePaise?: number | null;
  adSpendPaise?: number | null;
  impressions?: number | null;
  conversions?: number | null;
  newCustomers?: number | null;
}

/**
 * Returns null for any metric whose underlying input data is missing or zero.
 * Never fabricates conversions, impressions, CAC, or ROAS.
 */
export function computeMarketingMetrics(input: MarketingAnalyticsInput) {
  const conversionRate =
    typeof input.conversions === "number" && typeof input.impressions === "number" && input.impressions > 0
      ? Math.round((input.conversions / input.impressions) * 10000) / 100
      : null;
  const roas =
    typeof input.attributedRevenuePaise === "number" && typeof input.adSpendPaise === "number" && input.adSpendPaise > 0
      ? Math.round((input.attributedRevenuePaise / input.adSpendPaise) * 100) / 100
      : null;
  const cacPaise =
    typeof input.adSpendPaise === "number" && typeof input.newCustomers === "number" && input.newCustomers > 0
      ? Math.round(input.adSpendPaise / input.newCustomers)
      : null;

  return {
    attributedRevenuePaise: input.attributedRevenuePaise ?? null,
    adSpendPaise: input.adSpendPaise ?? null,
    conversionRatePct: conversionRate,
    roas,
    cacPaise,
    insufficientData: conversionRate === null || roas === null || cacPaise === null,
  };
}
