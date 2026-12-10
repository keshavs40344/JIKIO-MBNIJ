# ICM Madhubani — IMPL-01D: KYC Private Storage & Secure Document Download

**Project Root:** `C:\taecjlicmmadhubani`  
**Branch:** `feat/phase-2-homepage-merchandising`  
**Completion Date:** November 12, 2026  
**Scope:** Strictly IMPL-01D — Private KYC document storage hardening, authenticated & ownership-checked document download/streaming endpoints, traversal/symlink protection, safe response headers, audit redaction, and regression testing while preserving IMPL-01A, IMPL-01B, IMPL-01C, Phase 2.4 storefront work, and all financial/COD/commission/shipping/payment logic.

---

## 1. Initial Audit Findings (Pre-Remediation)

Inspection across [`src/storage/storage.service.ts`](file:///c:/taecjlicmmadhubani/src/storage/storage.service.ts), [`src/storage/storage.interface.ts`](file:///c:/taecjlicmmadhubani/src/storage/storage.interface.ts), [`src/server/app.ts`](file:///c:/taecjlicmmadhubani/src/server/app.ts), [`src/database/repository.ts`](file:///c:/taecjlicmmadhubani/src/database/repository.ts), and [`src/audit/audit-logger.ts`](file:///c:/taecjlicmmadhubani/src/audit/audit-logger.ts) identified the following broken or missing behaviors:

1. **Missing Download Route:**
   - `GET /api/v1/seller/documents/:id` returned a signed URL pointing to `/api/v1/private-storage/download?key=...&expires=...&sig=...`, **but no route handler existed** for `/api/v1/private-storage/download` or `/api/v1/seller/documents/:id/download`. Requests fell through to SPA routing.
2. **Missing Document Read & Traversal/Symlink Protections (`LocalProtectedStorageProvider`):**
   - `LocalProtectedStorageProvider` had `upload`, `delete`, `generateSignedDownloadUrl`, and `verifySignature`, but lacked any `read()` method and did not enforce path containment (`path.resolve(basePath, key)` without prefix or `realpath`/`lstat` symlink checks).
   - `verifySignature()` called `crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))` without checking buffer byte length equality or `Number.isInteger(expiresAt) && expiresAt > 0` (meaning malformed signatures threw `RangeError` and `NaN` expiry slipped past `Date.now()/1000 > NaN`).
   - `LocalProtectedStorageProvider` did not verify its configured root remained outside `public/`.
3. **Client Filename Extension Injection (`SafeStorageService.uploadPrivateKycDocument`):**
   - Used `path.extname(originalFileName)` from untrusted client input, allowing a caller supplying valid `%PDF` bytes with `fileName: "payload.html"` to persist a `.html` object key despite PDF MIME validation.
4. **Inconsistent Server-Side Seller Profile Lookup & Missing Listing Routes:**
   - `GET /api/v1/seller/documents/:id` checked `req.user.sellerId` from token claims alone instead of also resolving the seller profile server-side via `repo.findSellerProfileByUserId`, and no endpoint existed for sellers or `SUPER_ADMIN` reviewers to list uploaded KYC documents cleanly without exposing `privateStorageKey`.
5. **Audit Log Sanitization Coverage:**
   - `AuditLogger.SENSITIVE_PATTERNS` lacked explicit patterns for `signedUrl`, `downloadUrl`, `storageKey`, `accessKey`, `secretKey`, `filePath`, and `sig`.

---

## 2. Files Changed & Created

- **Modified [`src/storage/storage.interface.ts`](file:///c:/taecjlicmmadhubani/src/storage/storage.interface.ts):** Added optional `read(key)` and `verifySignature(key, expiresAt, signature)` contract methods on `IStorageProvider`.
- **Modified [`src/storage/storage.service.ts`](file:///c:/taecjlicmmadhubani/src/storage/storage.service.ts):**
  - Enforced non-public storage directory assertion in `LocalProtectedStorageProvider`.
  - Added strict key syntax validation (`validateStorageKeySyntax`), realpath containment verification (`assertContainment`), and symbolic-link escape checks (`lstat` + `realpath`) across `upload`, `read`, and `delete`.
  - Hardened `verifySignature()` with hex regex check, `Number.isInteger(expiresAt) && expiresAt > 0`, and length-safe `crypto.timingSafeEqual`.
  - Bounded signed URL TTL (`10..300s`).
  - Derived stored file extension strictly from verified MIME magic-bytes (`MIME_TO_SAFE_EXT`), sanitized `originalFileName` via `sanitizeDownloadFilename`, and added `getSafeContentType`, `verifySignedDownloadParams`, and `readPrivateKycDocument`.
- **Modified [`src/database/repository.ts`](file:///c:/taecjlicmmadhubani/src/database/repository.ts):** Added `findSellerDocumentByStorageKey(storageKey)` for server-side signed-download ownership & metadata lookup.
- **Modified [`src/audit/audit-logger.ts`](file:///c:/taecjlicmmadhubani/src/audit/audit-logger.ts):** Added `/signedurl/i`, `/downloadurl/i`, `/storagekey/i`, `/privatekey/i`, `/accesskey/i`, `/secretkey/i`, `/filepath/i`, `/^sig$/i` redaction patterns.
- **Modified [`src/server/app.ts`](file:///c:/taecjlicmmadhubani/src/server/app.ts):** Implemented strict input validation on upload, sanitized document listing routes, direct authenticated streaming download (`GET /api/v1/seller/documents/:id/download`), authenticated & ownership-checked signed-URL download (`GET /api/v1/private-storage/download`), safe download response headers, and non-leaking audit logs.
- **Created [`tests/kyc-private-storage-impl01d.test.ts`](file:///c:/taecjlicmmadhubani/tests/kyc-private-storage-impl01d.test.ts):** 7 automated integration & security regression tests covering all IMPL-01D scenarios.

---

## 3. Endpoint Behaviour

| Endpoint | Method | Behaviour |
| :--- | :---: | :--- |
| `/api/v1/seller/documents/upload` | `POST` | Validates authenticated Seller (`SELLER_APPLICANT` / `APPROVED_SELLER`), `DocumentType` enum, max 5MB file size, MIME allowlist (`PDF`, `JPEG`, `PNG`, `WEBP`), and binary magic bytes; saves to private non-public path with MIME-derived extension (`kyc/<sellerId>/<uuid>.<ext>`). Returns `{ documentId, verificationStatus }`. |
| `/api/v1/seller/documents` | `GET` | Returns caller seller's own KYC document metadata array (`documentId`, `documentType`, `originalFileName`, `mimeType`, `fileSizeBytes`, `verificationStatus`, `createdAt`) — omits internal `privateStorageKey`. |
| `/api/v1/admin/sellers/:id/documents` | `GET` | `SUPER_ADMIN` only (`403` for `CUSTOMER`, `SELLER_*`, `CATALOG_MODERATOR`, `FINANCE_OPERATOR`); validates `:id`, returns seller's KYC document metadata without `privateStorageKey`, and audits access. |
| `/api/v1/seller/documents/:id` | `GET` | Authenticates user, validates `:id` (`/^[a-zA-Z0-9_-]{3,128}$/` -> `400`), resolves DB record (`404` if absent) and server-side ownership (`404` if another seller), issues 60s signed URL + direct authenticated download path, and audits `KYC_DOCUMENT_LINK_ISSUED`. |
| `/api/v1/seller/documents/:id/download` | `GET` | Authenticates user, checks role & server-side ownership (`401` unauthenticated, `403` wrong role, `400` invalid ID, `404` missing/unauthorized), reads securely via `SafeStorageService`, streams bytes with `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, and `Content-Security-Policy: sandbox`, and audits `KYC_DOCUMENT_DOWNLOAD_SUCCESS` / `DENIED`. |
| `/api/v1/private-storage/download` | `GET` | Requires valid `authenticate` Bearer session (`401` if missing) + authorized role (`403`) + valid non-expired HMAC signature (`403 SIGNED_URL_INVALID_OR_EXPIRED`) + server-side DB record lookup by `key` + ownership verification (`404` if another seller's document) before streaming with identical security headers and audit logging. |

---

## 4. Authorization Matrix

| Role / Actor | Own Seller Docs (List / Link / Download) | Other Seller Docs | Signed URL (`private-storage/download`) | Admin Seller KYC List |
| :--- | :---: | :---: | :---: | :---: |
| **Anonymous (No Token)** | `401 AUTHENTICATION_REQUIRED` | `401` | `401` | `401` |
| **`CUSTOMER`** | `403 FORBIDDEN` | `403 FORBIDDEN` | `403 FORBIDDEN` | `403 FORBIDDEN` |
| **`SELLER_APPLICANT` / `APPROVED_SELLER` (Owner)** | **`200 OK`** | `404 NOT_FOUND` | **`200 OK`** (only if signature valid AND owner matches) | `403 FORBIDDEN` |
| **`SELLER_APPLICANT` / `APPROVED_SELLER` (Non-Owner)** | `N/A` | `404 NOT_FOUND` | `404 NOT_FOUND` (even with owner's valid signed URL) | `403 FORBIDDEN` |
| **`CATALOG_MODERATOR` / `FINANCE_OPERATOR`** | `403 FORBIDDEN` | `403 FORBIDDEN` | `403 FORBIDDEN` | `403 FORBIDDEN` |
| **`SUPER_ADMIN`** | **`200 OK`** | **`200 OK`** | **`200 OK`** (valid non-expired signature required) | **`200 OK`** |

---

## 5. Storage Security Details

- **Private Location:** Default `LocalProtectedStorageProvider` directory resolves to `storage/private/kyc` (outside `public/`); constructor rejects any base path inside `public/`.
- **Opaque Key Structure & Extension Safety:** Keys follow `kyc/<validatedSellerId>/<uuid>.<safeExt>` where `<safeExt>` comes strictly from verified MIME magic-bytes (never untrusted client filenames).
- **Traversal & Symlink Resistance:** Rejects `..`, `\`, `\0`, leading slashes, non-`kyc/` keys, and any resolved realpath or `lstat` symbolic link escaping the storage root.
- **Anti-XSS / Safe Delivery Headers:** Every download enforces `Content-Type` from MIME allowlist (`application/pdf`, `image/jpeg`, `image/png`, `image/webp`; fallback `application/octet-stream`), `Content-Disposition: attachment; filename="<sanitized>"`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`, and `Cache-Control: no-store, no-cache, must-revalidate, private`.
- **Log Redaction:** Audit logs capture event types, actor IDs, document IDs, MIME types, and byte counts while omitting filesystem paths, internal keys, HMAC signatures, signed URLs, and file bytes.

---

## 6. Verification & Automated Test Results

Executed sequentially after final code edits:
- **`npm run typecheck` (`tsc --noEmit`):** **Passed** (exit code `0`).
- **`npm run build` (`tsc`):** **Passed** (exit code `0`).
- **`npx vitest run --pool=threads --maxConcurrency=1`:** **12 test files passed, 95 tests passed (0 failed, 0 skipped)** (exit code `0`), including all 7 tests in [`tests/kyc-private-storage-impl01d.test.ts`](file:///c:/taecjlicmmadhubani/tests/kyc-private-storage-impl01d.test.ts):
  1. Unauthenticated (`401`) and `CUSTOMER` (`403`) access rejected across list, metadata link, direct download, and signed URL routes.
  2. Owner seller lists and downloads own KYC document cleanly via both direct streaming and short-lived signed URL with MIME normalization (`.html` -> `.pdf`), `Content-Disposition: attachment`, `nosniff`, `sandbox`, and `no-store`.
  3. Cross-seller access denied (`404 NOT_FOUND`) across metadata, direct download, and even an owner's valid signed URL.
  4. `SUPER_ADMIN` review/download succeeds (`200`), while granular non-KYC administrative roles (`CATALOG_MODERATOR`, `FINANCE_OPERATOR`) receive `403 FORBIDDEN`.
  5. Missing documents (`404`), malformed/traversal document IDs (`400`), and expired/tampered HMAC signed URLs (`403`) rejected cleanly.
  6. Path traversal (`..`, backslashes, URL-encoded traversal), public web-root placement, and symbolic-link escape rejected via `StorageValidationError`.
  7. Audit events `KYC_DOCUMENT_DOWNLOAD_SUCCESS` and `KYC_DOCUMENT_ACCESS_DENIED` recorded cleanly with zero leakage of `privateStorageKey`, host paths, signed URLs, or PDF bytes; `AuditLogger.sanitizePayload` redacts storage/signing keys.

---

## 7. Remaining Risks & Limitations

1. **`S3StorageProvider` Adapter Stub:** When external object storage (`S3StorageProvider`) is configured in future cloud deployments, real pre-signed S3/R2 SDK calls must replace the mock/placeholder return string while retaining pre-signing server-side authorization checks.
2. **In-Memory Metadata Persistence:** Document records in `FoundationRepository` remain in-memory until **IMPL-02** (PostgreSQL + Prisma migration), which will persist `SellerDocument` rows durably alongside the existing Prisma schema.
3. **Antivirus / Malware Scanning:** Binary magic-byte validation verifies format fidelity (PDF/JPEG/PNG/WEBP), but content-level AV scanning (e.g., ClamAV async queue) is not yet integrated.

---

## 8. Financial, Payment & Policy Preservation Confirmation

Confirmed via `git diff --stat src/payments/ public/ prisma/` that **zero changes** were made to COD eligibility/limits, commission rates (`12%`), shipping fee rules (`₹250` / free above `₹2,999`), GST calculations, seller settlement ledger logic, Paytm gateway integration, Prisma schema, or Phase 2.4 storefront files during IMPL-01D.
