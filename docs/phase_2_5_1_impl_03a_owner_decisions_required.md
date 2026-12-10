# IMPL-03A — Owner Decisions Required Before Implementation

**Project:** ICM MADHUBANI — Ishani Collection Mithila  
**Audit Date:** 2026-11-12  
**Purpose:** Document policy, provider, and operational decisions that require explicit Owner sign-off before coding `IMPL-03E`–`IMPL-03G` (preserving existing `12%` commission, admin approvals, English initial language, and current COD/Paytm architecture until approved).

---

## 1. Payment Provider & Live Activation
- **Current State:** Paytm official gateway integration (`PaytmPaymentProvider`) is implemented with HMAC-SHA256 verification and Admin Integrations Control Center configuration, **not activated live**.
- **Owner Decision Needed:**
  1. Confirm whether **Paytm** remains the primary online gateway for launch (or if Razorpay/PhonePe/Stripe should be added as secondary options).
  2. Confirm whether `IMPL-03B` should wire the frontend checkout redirect against **Paytm Staging** only until final UAT sign-off.

## 2. COD Business Rules & Ledger Accrual Timing
- **Current State:** `src/server/app.ts:1037` marks non-Paytm orders (including `COD`) as `OrderPaymentStatus.PAID` at placement and accrues `SALE_CREDIT` immediately; meanwhile `PrismaMarketplaceRepository` already includes `CodCollection` (`PENDING_COLLECTION -> COLLECTED_BY_COURIER -> REMITTED_TO_PLATFORM -> FAILED_RTO`).
- **Owner Decision Needed:**
  1. Should `COD` orders remain `PAID` at placement (existing rule), **OR** transition to `PENDING` until courier delivery/remittance confirmation (`REMITTED_TO_PLATFORM`) before crediting seller ledger?
  2. What are the COD eligibility rules (maximum COD order value cap, PIN-code restrictions, or high-RTO buyer restrictions)?

## 3. Shipping & Logistics Provider Integration
- **Current State:** Manual carrier name & tracking number entry by sellers; platform shipping fee is `₹250` under `₹2,999` (`0` at/above `₹2,999`) or seller-managed flat charge.
- **Owner Decision Needed:**
  1. Which shipping aggregator/courier API will be used (e.g., Shiprocket, Delhivery, BlueDart, India Post), or will sellers continue manual courier entry at launch?
  2. Confirm whether `₹250` / `₹2,999` thresholds and `SELLER_MANAGED` shipping reimbursement rules remain unchanged for launch.

## 4. Return, Exchange & Cancellation Window Policy
- **Current State:** Seller can cancel pre-dispatch sub-orders via API; Customer return page (`view-account-returns`) is a placeholder; `ReturnRequest` & `RefundRecord` models exist in Prisma.
- **Owner Decision Needed:**
  1. **Return Window:** Number of days after `DELIVERED` during which returns/exchanges are permitted (e.g., `7 days` vs `14 days`)?
  2. **Non-Returnable Categories:** Are bespoke/customized garments or framed Madhubani paintings final-sale (non-returnable except damaged-in-transit)?
  3. **Return Approval Authority:** Does Seller approve returns first with Admin escalation, or does Admin review all returns?
  4. **Customer Cancellation Cutoff:** Can customers self-cancel until `PROCESSING` or only while `PLACED`?

## 5. Refund & Seller Settlement Policy
- **Current State:** `12%` platform commission; Admin records bank UTR payouts via `POST /api/v1/admin/settlements/:sellerId/payout`; `RefundRecord` model exists without API.
- **Owner Decision Needed:**
  1. **Refund Method for COD Orders:** Bank/UPI transfer vs. store credit wallet?
  2. **Return Shipping Cost:** Borne by Seller, Platform, or Customer (depending on damage/defect vs preference return)?
  3. **Settlement Hold Period:** Minimum cooling-off days after delivery before a seller's `ACCRUED` balance becomes eligible for payout (e.g., matching return window)?
  4. **Payout Frequency:** On-demand seller request vs. scheduled weekly/bi-weekly settlement cycle, and manual UTR vs. automated payout API?

## 6. Transactional Notifications (Email / SMS) & Media Storage
- **Current State:** `.env.example` contains placeholder SMTP & S3-compatible storage settings; local protected disk storage is active for KYC.
- **Owner Decision Needed:**
  1. Which Email (e.g., Resend, SES, Postmark, SMTP) and SMS/OTP provider (e.g., MSG91, Twilio) will be provisioned for order updates and password resets?
  2. Which cloud object storage (e.g., Cloudflare R2, AWS S3, Backblaze B2) will store public product images and private KYC documents in production?

## 7. Coupons, Promotions & Tax Accounting
- **Owner Decision Needed:**
  1. When a platform coupon is applied, is the `12%` commission calculated on pre-discount item price or post-discount net price, and who absorbs the discount cost (Platform vs. Seller)?
