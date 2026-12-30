# IMPL-03A — Admin Portal Complete Audit

**Project:** ICM MADHUBANI — Ishani Collection Mithila  
**Audit Date:** 2026-11-12  
**Branch:** `feat/phase-2-homepage-merchandising`  
**Audit Scope:** Admin Governance Console, RBAC, MFA, KYC Review, Moderation, Tax, Finance, Integrations & Audit Logs (`public/index.html`, `public/app.js`, `src/server/app.ts`, `prisma/schema.prisma`)

---

## 1. Executive Summary

The Admin Portal backend (`src/server/app.ts:1935-2661`) provides **22 governance endpoints** enforced by strict `RbacGuard.checkRole` (`SUPER_ADMIN`, `CATALOG_MODERATOR`, `FINANCE_OPERATOR`) and mandatory RFC 6238 TOTP MFA (`POST /api/v1/auth/admin/login`). However, **the Admin Portal frontend (`public/app.js`) omits UI controls for half of these already-built backend endpoints**—specifically Seller KYC document inspection & approve/reject/suspend decisions, Dashboard KPI stats, Platform Policy editing, Seller Payout disbursement, and Payment Transaction reconciliation—and **lacks backend + UI modules for Customer Management, Order/Refund/Dispute Admin Management, Coupons/Campaigns, CMS, Fraud Detection, and Support Operations**.

---

## 2. Capability-by-Capability Audit (24 Required Capabilities)

| # | Capability | Status | Frontend (`public/`) | Backend API (`src/server/app.ts`) | DB Persistence | Auth / RBAC | Workflow & Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **Admin Authentication & MFA** | **IMPLEMENTED** | `view-admin` login + TOTP step (`handleAdminLogin` `L3478`, `adminLogout` `L3518`) | `POST /api/v1/auth/admin/login` (`L662`), `POST /api/v1/auth/mfa/*` (`L785-900`) | `User`, `AdminProfile`, `Session`, `MfaFactor` | Mandatory TOTP MFA; lockout & replay protection | Verified by `tests/mfa-rate-limit-impl01c.test.ts` (6/6 passing). Missing UI for admin MFA secret rotation. |
| **2** | **Dashboard & Business Metrics** | **PARTIALLY IMPLEMENTED** | Static/absent KPI cards in `view-admin` | `GET /api/v1/admin/stats` (`L2082`) | Aggregates `User`, `SellerProfile`, `Product`, `CustomerOrder`, `FulfilmentSubOrder` | `SUPER_ADMIN` | Backend `/api/v1/admin/stats` exists and is **never called by `public/app.js`**. |
| **3** | **Seller Applications & KYC Review** | **PARTIALLY IMPLEMENTED** | `loadAdminSellers` (`L3832`) lists stores read-only | `GET /api/v1/admin/sellers` (`L1935`), `GET /api/v1/admin/sellers/:id/documents` (`L1945`), `GET /api/v1/seller/documents/:id/download` (`L1383`) | `SellerProfile`, `SellerApplication`, `SellerDocument` | `SUPER_ADMIN` | Backend signed KYC download works; **missing** frontend KYC document viewer modal in `loadAdminSellers`. |
| **4** | **Seller Approval, Rejection & Suspension** | **PARTIALLY IMPLEMENTED** | None in `loadAdminSellers` (`L3848` renders static `'Curated Guild'`) | `POST /api/v1/admin/sellers/:id/decision` (`L1985`) | `SellerProfile`, `SellerVerification`, `User.role` | `SUPER_ADMIN` | Backend promotes `SELLER_APPLICANT -> APPROVED_SELLER` & logs audit; **missing** frontend decision buttons & reason modal. |
| **5** | **Product Moderation & Approval** | **IMPLEMENTED** | `loadAdminModeration` (`L3545`), `adminApproveProduct` (`L3585`), `adminRejectProduct` (`L3616`) | `GET /api/v1/admin/products/moderation-queue` (`L2014`), `POST /api/v1/admin/products/:id/moderation` (`L2024`) | `Product`, `ProductModerationRecord` | `CATALOG_MODERATOR`, `SUPER_ADMIN` | Verified end-to-end. |
| **6** | **Category & Taxonomy Management** | **IMPLEMENTED** | `loadAdminCategories` (`L3638`), `submitAdminCategory` (`L3720`), `toggleAdminCategoryStatus` (`L3797`) | `POST/PUT /api/v1/admin/categories`, `PATCH /api/v1/admin/categories/:id/status` (`L2104-2211`) | `Category`, `Subcategory` | `CATALOG_MODERATOR`, `SUPER_ADMIN` | Add/edit/toggle active works cleanly. |
| **7** | **Customer Management** | **MISSING** | None | None | `User`, `CustomerProfile` | N/A | Missing admin customer list, search, and account suspend/reactivate API & UI. |
| **8** | **Seller Management** | **PARTIALLY IMPLEMENTED** | `loadAdminSellers` (`L3832`) | `GET /api/v1/admin/sellers`, `POST /api/v1/admin/sellers/:id/decision` | `SellerProfile` | `SUPER_ADMIN` | Missing seller search, store detail view, and suspension/reinstatement UI. |
| **9** | **Order Management (Admin)** | **MISSING** | None | None (no `GET /api/v1/admin/orders`) | `CustomerOrder`, `FulfilmentSubOrder` | N/A | Admins cannot search/inspect/override marketplace orders from Admin Portal. |
| **10** | **Cancellation & Return Approvals** | **MISSING** | None | None | `ReturnRequest`, `ReturnItem` unused | N/A | Missing admin return escalation & override queue. |
| **11** | **Refund Management** | **MISSING** | None | None | `RefundRecord` unused | N/A | Missing admin refund trigger & gateway reconciliation. |
| **12** | **Dispute Resolution** | **MISSING** | None | None | No `Dispute` model in Prisma | N/A | Missing buyer-vs-seller dispute module. |
| **13** | **Commission Configuration** | **PARTIALLY IMPLEMENTED** | None in `public/app.js` | `GET /api/v1/admin/tax/policy` (`L2270`), `PUT /api/v1/admin/tax/policy` (`L2279`) | `SystemConfiguration` (`marketplace_policy_config`) | `SUPER_ADMIN` | Backend updates `standardCommissionRate` (`12%` default) & persists to DB; **missing** frontend Admin Policy settings UI. |
| **14** | **Seller Ledger & Payout Management** | **PARTIALLY IMPLEMENTED** | None in `public/app.js` | `POST /api/v1/admin/settlements/:sellerId/payout` (`L2301`) | `SettlementLedger`, `SellerSettlement` | `FINANCE_OPERATOR`, `SUPER_ADMIN` | Backend payout disbursement enforces balance & serializable lock; **missing** frontend payout queue & UTR entry UI. |
| **15** | **Payment Reconciliation** | **PARTIALLY IMPLEMENTED** | None in `public/app.js` | `GET /api/v1/admin/payments/transactions` (`L2653`) | `PaymentTransaction`, `CodCollection` | `FINANCE_OPERATOR`, `SUPER_ADMIN` | Backend transaction listing exists; **missing** frontend payment/COD reconciliation & mismatch resolution UI. |
| **16** | **Shipping & Delivery Configuration** | **PARTIALLY IMPLEMENTED** | None in `public/app.js` | `GET/PUT /api/v1/admin/tax/policy` (`freeShippingThreshold`, `standardShippingFee`) | `SystemConfiguration` | `SUPER_ADMIN` | Policy thresholds exist in backend; **missing** UI editor and courier integration config. |
| **17** | **Coupons & Campaigns** | **MISSING** | None | None | No `Coupon` / `Campaign` model | N/A | Missing. |
| **18** | **Search Merchandising** | **MISSING** | Curated pills hardcoded in `public/index.html:247-253` | None | N/A | N/A | Missing synonym/boost/trending-search admin controls. |
| **19** | **Content & Homepage Management** | **MISSING** | Carousel/ad slots hardcoded in `public/index.html` & `public/app.js` | None | N/A | N/A | Missing homepage banner/CMS admin editor. |
| **20** | **Tax Governance** | **IMPLEMENTED** | `loadAdminTaxProposals` (`L3888`), `adminDecideTax` (`L3928`) | `GET /api/v1/admin/tax/proposals` (`L2212`), `POST /api/v1/admin/tax/products/:id/decision` (`L2223`) | `Product`, `ProductTaxConfig` | `SUPER_ADMIN` | Versioned HSN/GST approval/rejection/change-request verified end-to-end. |
| **21** | **Platform Settings & Policies** | **PARTIALLY IMPLEMENTED** | Integrations UI (`loadAdminIntegrations` `L3964`, `savePaytmConfig` `L4009`, `runPaytmConnectionTest` `L4048`, `submitCredentialReplacement` `L4121`, `loadAdminIntegrationsHistory` `L4164`) | `/api/v1/admin/integrations/*` (`L2498-2643`), `/api/v1/admin/tax/policy` | `IntegrationManager` (`integrations.enc.json`), `SystemConfiguration` | `SUPER_ADMIN` | Integrations Control Center is complete & tested (`14/14` passing); `tax/policy` & general settings lack UI. |
| **22** | **Audit Logs & Permissions** | **PARTIALLY IMPLEMENTED** | `loadAdminAuditLogs` (`L3859`) | `GET /api/v1/admin/audit-logs` (`L2065`) | `SecurityAuditEvent` | `SUPER_ADMIN` | Audit log viewer works; **missing** admin staff role/permission assignment UI (`CATALOG_MODERATOR`, `FINANCE_OPERATOR` creation UI). |
| **23** | **Fraud & Suspicious Activity Controls** | **MISSING** | None | Rate limiting & IP hashing only | `SecurityAuditEvent` | N/A | Missing velocity/COD-RTO risk scoring, IP/account blocking UI, and suspicious order flagging. |
| **24** | **Customer & Seller Support** | **MISSING** | None | None | `CustomerSupportTicket` unused | N/A | Missing admin ticket queue UI and API. |

---

## 3. Backend RBAC Enforcement Verification
- Every `/api/v1/admin/*` route enforces `authenticate` + `RbacGuard.checkRole(...)` on the server (`src/server/app.ts:1935-2655`).
- Verified by automated tests (`tests/http-api-security.test.ts`, `tests/admin-integrations-control-center.test.ts`, `tests/postgresql-prisma-impl02.test.ts`) returning HTTP `403` for `CUSTOMER` and `APPROVED_SELLER` callers even when direct API requests bypass the UI.
- **Note on Integration Persistence:** `IntegrationManager` currently persists encrypted gateway credentials to local disk (`integrations.enc.json`) rather than PostgreSQL `SystemConfiguration` (flagged as an operational multi-instance scaling risk).
