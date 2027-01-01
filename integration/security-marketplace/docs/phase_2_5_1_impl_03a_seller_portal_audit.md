# IMPL-03A — Seller Portal Complete Audit

**Project:** ICM MADHUBANI — Ishani Collection Mithila  
**Audit Date:** 2026-11-12  
**Branch:** `feat/phase-2-homepage-merchandising`  
**Audit Scope:** Seller Onboarding, KYC, Catalog, Tax/Pricing, Inventory, Fulfilment, Settlements & Analytics (`public/index.html`, `public/app.js`, `src/server/app.ts`, `prisma/schema.prisma`)

---

## 1. Executive Summary

The Seller Portal backend (`src/server/app.ts:1124-1934`) has **17 implemented API endpoints** covering seller onboarding, private KYC upload/listing/signed download, product creation/editing, pricing preview, variant stock updates, sub-order fulfilment/cancellation, and settlement ledger retrieval—all protected by RBAC and `OwnershipGuard`. However, **the Seller Portal frontend (`public/app.js` & `public/index.html`) fails to route `/seller/dashboard` cleanly (404s into public storefront!)**, **lacks UI for seller registration/onboarding, KYC document upload/viewing, editing existing products, sub-order cancellation, and payout requests**, and **missing backend capabilities include bulk upload, product image file upload, analytics/reports, returns/disputes handling, notifications, and seller staff roles**.

---

## 2. Critical Routing & UX Findings

1. **P0 Routing Bug on `/seller/dashboard` & `/seller` (`public/app.js:416-433`):**
   - Puppeteer verification confirmed navigating to `/seller/dashboard` hits `pathname.startsWith('/seller/')`, checks `['onboarding', 'verification', 'catalogue', 'inventory', 'orders', 'dispatch', 'settlements', 'login'].includes(slug)` (`false` for `'dashboard'`), activates **`view-seller-store`** (public customer storefront!), and fires **`GET /api/v1/sellers/dashboard` -> HTTP 404**.
   - Navigating to `/seller` (no trailing slash) falls through to the 404 shop fallback (`L523`).

---

## 3. Capability-by-Capability Audit (24 Required Capabilities)

| # | Capability | Status | Frontend (`public/`) | Backend API (`src/server/app.ts`) | DB Persistence (`prisma/schema.prisma`) | Auth / RBAC | Workflow & Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **Seller Registration & Onboarding** | **PARTIALLY IMPLEMENTED** | `view-seller` login gate only (`handleSellerLogin` `L2897`); no seller registration/onboarding form wired | `POST /api/v1/seller/onboard` (`L1124`) | `SellerProfile`, `SellerApplication` | Authenticated `CUSTOMER` / `SELLER_APPLICANT` | Backend onboarding works (`tests/marketplace-lifecycle.test.ts`); **missing** frontend registration + onboarding wizard calling `/api/v1/seller/onboard`. |
| **2** | **Seller KYC Submission** | **PARTIALLY IMPLEMENTED** | Static placeholder or absent in `view-seller` | `POST /api/v1/seller/documents/upload` (`L1240`) | `SellerDocument`, `LocalProtectedStorageProvider` | `SELLER_APPLICANT` / `APPROVED_SELLER` | Backend validates MIME (`pdf/jpg/png/webp`), <=5 MB, private path traversal; **zero frontend UI** calls `/api/v1/seller/documents/upload`. |
| **3** | **KYC Document Management** | **PARTIALLY IMPLEMENTED** | None in `public/app.js` | `GET /api/v1/seller/documents` (`L1297`), `GET /api/v1/seller/documents/:id` (`L1323`), `GET /api/v1/seller/documents/:id/download` (`L1383`) | `SellerDocument` | Seller owner (`OwnershipGuard`) / `SUPER_ADMIN` | Backend thoroughly tested (`tests/kyc-private-storage-impl01d.test.ts`, 5/5 passing); **missing** frontend seller document status/download UI. |
| **4** | **Seller Approval Status** | **PARTIALLY IMPLEMENTED** | None | `GET /api/v1/seller/profile` (`L1166`) | `SellerProfile.verificationStatus`, `SellerVerification` | `SELLER_APPLICANT` / `APPROVED_SELLER` | `GET /api/v1/seller/profile` is never called by `public/app.js`; pending sellers cannot view rejection reasons or re-submit info in UI. |
| **5** | **Seller Profile & Storefront** | **PARTIALLY IMPLEMENTED** | `view-seller-store` (`renderSellerStorefrontPage` `L2182`) | `GET /api/v1/sellers`, `GET /api/v1/sellers/:id` (`L355-401`) | `SellerProfile` | Public | Public storefront works; **missing** seller self-service `PUT /api/v1/seller/profile` for updating store description, logo, banner, or bank details. |
| **6** | **Product Creation & Editing** | **PARTIALLY IMPLEMENTED** | `openAddProductModal` (`L3124`), `submitSellerProduct` (`L3167`) | `POST /api/v1/seller/products` (`L1517`), `PUT /api/v1/seller/products/:id` (`L1622`), `PATCH /api/v1/seller/products/:id/status` (`L1772`) | `Product`, `ProductVariant`, `Inventory` | `APPROVED_SELLER` + `OwnershipGuard` | Creating & toggling active status work in UI; **missing** UI to edit an existing product (`PUT /api/v1/seller/products/:id` never called by `public/app.js`). |
| **7** | **Product Variants & SKU Management** | **PARTIALLY IMPLEMENTED** | Single-variant fields in Add Product modal | `POST /api/v1/seller/products`, `PUT /api/v1/seller/products/:id` | `ProductVariant` (unique `sku`) | `APPROVED_SELLER` + `OwnershipGuard` | Backend supports multi-variant array + SKU uniqueness; **modal UI only captures 1 size/color/SKU** per product creation. |
| **8** | **Product Image Uploads** | **MISSING (File Upload)** | Text input for image URL only | None (only KYC private upload exists) | `Product.images[]`, `ProductImage` | N/A | **Missing:** Public media upload endpoint (`POST /api/v1/seller/media/upload`) and multi-image gallery uploader. |
| **9** | **Pricing & Discount Management** | **PARTIALLY IMPLEMENTED** | MRP, Selling Price, Cost Price + live commission preview (`updateSellerPricingPreview` `L3287`) | `GET /api/v1/seller/pricing-preview` (`L1731` unused by UI; UI calculates locally) | `ProductVariant.mrp/price/costPrice`, `Product.discountConfigJson` | `APPROVED_SELLER` | MRP >= price & private cost price protection verified (`tests/seller-pricing-tax-workflow.test.ts`); **missing** scheduled sale/discount campaigns UI. |
| **10** | **GST & HSN Configuration** | **IMPLEMENTED** | HSN, proposed GST rate (`0/5/12/18/28%`), tax category in Add Product modal | `POST /api/v1/seller/products`, `PUT /api/v1/seller/products/:id` | `Product.proposedHsn/GstRate`, `ProductTaxConfig` | `APPROVED_SELLER` | HSN chapter validation, checkout lockout before Admin tax approval, and re-approval reset on edits verified in tests. |
| **11** | **Inventory Management** | **IMPLEMENTED** | `loadSellerInventory` (`L3078`), `promptUpdateStock` (`L3356`) | `PATCH /api/v1/seller/variants/:id/stock` (`L1803`) | `Inventory`, `InventoryMovement`, `StockReservation` | `APPROVED_SELLER` + `OwnershipGuard` | Stock adjustments & atomic reservation movements work. |
| **12** | **Bulk Product Upload** | **MISSING** | None | None | N/A | N/A | Missing CSV/Excel bulk import & validation report. |
| **13** | **Product Approval Workflow** | **IMPLEMENTED** | Displays `moderationStatus` & `taxVerificationStatus` in seller catalog | `GET /api/v1/seller/products` (`L1715`) | `Product.moderationStatus`, `ProductModerationRecord` | `APPROVED_SELLER` | Verified end-to-end. |
| **14** | **Order Management** | **IMPLEMENTED** | `loadSellerOrders` (`L2957`) | `GET /api/v1/seller/orders` (`L1835`) | `FulfilmentSubOrder`, `OrderItem` | `APPROVED_SELLER` + tenant-filtered `sellerId` | Sub-orders filtered strictly to seller's `sellerId`. |
| **15** | **Order Fulfilment & Shipping** | **PARTIALLY IMPLEMENTED** | `fulfillOrder` (`L3002`) | `PUT /api/v1/seller/orders/:id/fulfill` (`L1851`) | `FulfilmentSubOrder`, `OrderStatusHistory`, `Shipment` | `APPROVED_SELLER` + `OwnershipGuard` | Dispatch with carrier/tracking works; **missing** packing slip / GST tax invoice generation & multi-step `PROCESSING -> DISPATCHED -> IN_TRANSIT -> DELIVERED` UI controls. |
| **16** | **Shipment Tracking** | **PARTIALLY IMPLEMENTED** | Tracking number input at dispatch | `PUT /api/v1/seller/orders/:id/fulfill` | `Shipment`, `ShipmentTrackingEvent` | `APPROVED_SELLER` + `OwnershipGuard` | `Shipment` created on dispatch, but `ShipmentTrackingEvent` timeline & courier webhook/sync are unimplemented. |
| **17** | **Cancellation & Return Handling** | **PARTIALLY IMPLEMENTED** | None in `public/app.js` | `POST /api/v1/seller/sub-orders/:id/cancel` (`L1874`); no seller return endpoints | `FulfilmentSubOrder`, `ReturnRequest`, `ReturnItem` | `APPROVED_SELLER` + `OwnershipGuard` | Backend seller cancel restores stock & reverses `SALE_CREDIT`; **missing** frontend cancel button and all return-review/QC endpoints. |
| **18** | **Seller Settlement & Ledger** | **IMPLEMENTED** | `loadSellerSettlements` (`L3403`) | `GET /api/v1/seller/settlements` (`L1907`) | `SettlementLedger`, `CommissionRecord` | `APPROVED_SELLER` | Displays balance & ledger entries; **missing** CSV/GST statement export. |
| **19** | **Payout History** | **PARTIALLY IMPLEMENTED** | Listed inside `SettlementLedger` table | `GET /api/v1/seller/settlements` | `SellerSettlement`, `SettlementLedger` | `APPROVED_SELLER` | **Missing** seller payout request workflow & dedicated payout UTR/bank-account summary view. |
| **20** | **Seller Analytics & Reports** | **MISSING** | None | None | N/A | N/A | Missing sales/GMV/conversion/return-rate/low-stock dashboards and downloadable reports. |
| **21** | **Promotions & Advertising Readiness** | **MISSING** | None | None | No schema support | N/A | Missing seller-funded coupons/flash deals. |
| **22** | **Seller Notifications** | **MISSING** | None | None | `Notification` model unused | N/A | Missing new-order/low-stock/KYC/moderation notifications. |
| **23** | **Seller Support & Dispute Management** | **MISSING** | None | None | `CustomerSupportTicket` unused; no `Dispute` model | N/A | Missing. |
| **24** | **Seller Staff & Permissions** | **MISSING** | None | None | Single `userId` per `SellerProfile` | N/A | Missing multi-user seller staff/manager sub-accounts. |

---

## 4. Seller-to-Seller Data Isolation Verification
- **API & DB Level (`src/server/app.ts`, `src/guards/ownership.guard.ts`, `src/database/prisma-repository.ts`):**
  - `GET /api/v1/seller/products`, `orders`, `settlements`, `documents` derive `sellerId` strictly from `repo.findSellerProfileByUserId(req.user!.userId)` (never trusting client `sellerId`).
  - `PUT /api/v1/seller/products/:id`, `PATCH /status`, `PATCH /variants/:id/stock`, `PUT /orders/:id/fulfill`, `POST /sub-orders/:id/cancel`, `GET /documents/:id/download` all enforce `OwnershipGuard.assertSellerOwnership` returning anti-enumeration `404`. Verified by `tests/postgresql-prisma-impl02.test.ts` & `tests/production-security-audit-impl01e.test.ts`.
