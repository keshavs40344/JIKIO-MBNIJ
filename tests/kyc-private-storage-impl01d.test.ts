import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import { createApp } from "../src/server/app.js";
import { FoundationRepository } from "../src/database/repository.js";
import { TokenService } from "../src/auth/token.service.js";
import { SessionManager } from "../src/auth/session-manager.js";
import { PasswordService } from "../src/auth/password.service.js";
import { MfaChallengeGuard, MfaService } from "../src/auth/mfa.service.js";
import {
  LocalProtectedStorageProvider,
  SafeStorageService,
  StorageValidationError,
} from "../src/storage/storage.service.js";
import { AuditLogger } from "../src/audit/audit-logger.js";
import { InMemoryRateLimitStore } from "../src/middleware/rate-limiter.js";
import { DocumentType, UserRole, VerificationStatus } from "../src/types/auth.js";

describe("IMPL-01D KYC Private Storage & Secure Document Download", () => {
  let tempRoot: string;
  let kycStorageDir: string;
  let repo: FoundationRepository;
  let tokenService: TokenService;
  let sessionManager: SessionManager;
  let localProvider: LocalProtectedStorageProvider;
  let storageService: SafeStorageService;
  let auditLogger: AuditLogger;
  let app: any;

  let customerToken: string;
  let sellerAToken: string;
  let sellerAProfileId: string;
  let sellerBToken: string;
  let sellerBProfileId: string;
  let adminToken: string;
  let moderatorToken: string;
  let financeToken: string;

  const samplePdfBytes = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF", "utf8");

  beforeEach(async () => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "impl01d-kyc-"));
    kycStorageDir = path.join(tempRoot, "private-kyc");

    repo = new FoundationRepository();
    tokenService = new TokenService("test-jwt-secret-min-32-chars-impl01d-kyc-storage", "15m");
    sessionManager = new SessionManager(repo);
    localProvider = new LocalProtectedStorageProvider(
      kycStorageDir,
      "test-storage-signing-secret-min-32-chars-impl01d"
    );
    storageService = new SafeStorageService(localProvider);
    auditLogger = new AuditLogger(repo);

    app = createApp({
      repo,
      tokenService,
      sessionManager,
      storageService,
      auditLogger,
      rateLimitStore: new InMemoryRateLimitStore(),
      mfaGuard: new MfaChallengeGuard(),
    });

    const pwdHash = await PasswordService.hash("KycSecurePass2026!");

    async function seedAuthUser(params: {
      id: string;
      email: string;
      role: UserRole;
      sellerId?: string;
    }): Promise<string> {
      await repo.createUser({
        id: params.id,
        email: params.email,
        passwordHash: pwdHash,
        role: params.role,
        isActive: true,
        isMfaEnabled: params.role === UserRole.SUPER_ADMIN,
        mfaSecret: params.role === UserRole.SUPER_ADMIN ? MfaService.generateTotpSecret() : null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const sessionId = `sess_${params.id}`;
      await repo.createSession({
        id: sessionId,
        userId: params.id,
        tokenHash: `hash_${sessionId}`,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        createdAt: new Date(),
      });
      return tokenService.signAccessToken({
        userId: params.id,
        email: params.email,
        role: params.role,
        sessionId,
        sellerId: params.sellerId || null,
      });
    }

    customerToken = await seedAuthUser({
      id: "kyc_cust_1",
      email: "customer@example.com",
      role: UserRole.CUSTOMER,
    });

    const profA = await repo.createSellerProfile({
      id: "kyc_seller_prof_A",
      userId: "kyc_seller_user_A",
      storeName: "Mithila Weaves A",
      verificationStatus: VerificationStatus.SUBMITTED,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    sellerAProfileId = profA.id;
    sellerAToken = await seedAuthUser({
      id: "kyc_seller_user_A",
      email: "sellera@example.com",
      role: UserRole.SELLER_APPLICANT,
      sellerId: profA.id,
    });

    const profB = await repo.createSellerProfile({
      id: "kyc_seller_prof_B",
      userId: "kyc_seller_user_B",
      storeName: "Banaras Looms B",
      verificationStatus: VerificationStatus.APPROVED,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    sellerBProfileId = profB.id;
    sellerBToken = await seedAuthUser({
      id: "kyc_seller_user_B",
      email: "sellerb@example.com",
      role: UserRole.APPROVED_SELLER,
      sellerId: profB.id,
    });

    adminToken = await seedAuthUser({
      id: "kyc_super_admin",
      email: "admin@example.com",
      role: UserRole.SUPER_ADMIN,
    });
    moderatorToken = await seedAuthUser({
      id: "kyc_catalog_mod",
      email: "moderator@example.com",
      role: UserRole.CATALOG_MODERATOR,
    });
    financeToken = await seedAuthUser({
      id: "kyc_finance_op",
      email: "finance@example.com",
      role: UserRole.FINANCE_OPERATOR,
    });
  });

  afterEach(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  async function uploadSampleKycDoc(token: string, fileName: string = "gst_certificate.pdf"): Promise<string> {
    const uploadRes = await request(app)
      .post("/api/v1/seller/documents/upload")
      .set("Authorization", `Bearer ${token}`)
      .send({
        documentType: DocumentType.GST_CERTIFICATE,
        base64Content: samplePdfBytes.toString("base64"),
        fileName,
        declaredMimeType: "application/pdf",
      });
    expect(uploadRes.status).toBe(201);
    return uploadRes.body.data.documentId;
  }

  // --------------------------------------------------------------------------
  // 1. UNAUTHENTICATED & CUSTOMER ACCESS DENIED
  // --------------------------------------------------------------------------
  it("rejects unauthenticated requests with 401 and customer access with 403", async () => {
    const docId = await uploadSampleKycDoc(sellerAToken);
    const metaRes = await request(app)
      .get(`/api/v1/seller/documents/${docId}`)
      .set("Authorization", `Bearer ${sellerAToken}`);
    expect(metaRes.status).toBe(200);
    const signedUrl = metaRes.body.data.downloadUrl as string;

    // Unauthenticated -> 401 across all KYC endpoints
    expect((await request(app).get("/api/v1/seller/documents")).status).toBe(401);
    expect((await request(app).get(`/api/v1/seller/documents/${docId}`)).status).toBe(401);
    expect((await request(app).get(`/api/v1/seller/documents/${docId}/download`)).status).toBe(401);
    expect((await request(app).get(signedUrl)).status).toBe(401);

    // Customer -> 403 across all KYC endpoints
    expect((await request(app).get("/api/v1/seller/documents").set("Authorization", `Bearer ${customerToken}`)).status).toBe(403);
    expect((await request(app).get(`/api/v1/seller/documents/${docId}`).set("Authorization", `Bearer ${customerToken}`)).status).toBe(403);
    expect((await request(app).get(`/api/v1/seller/documents/${docId}/download`).set("Authorization", `Bearer ${customerToken}`)).status).toBe(403);
    expect((await request(app).get(signedUrl).set("Authorization", `Bearer ${customerToken}`)).status).toBe(403);
  });

  // --------------------------------------------------------------------------
  // 2. OWNER SELLER STREAMING, SIGNED DOWNLOAD & SAFE HEADERS
  // --------------------------------------------------------------------------
  it("allows owner seller to list and securely download own KYC document with safe headers", async () => {
    // Disguised .html filename with valid PDF bytes must normalize cleanly to .pdf attachment
    const docId = await uploadSampleKycDoc(sellerAToken, "malicious_name.html");

    const listRes = await request(app)
      .get("/api/v1/seller/documents")
      .set("Authorization", `Bearer ${sellerAToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].privateStorageKey).toBeUndefined();
    expect(listRes.body.data[0].originalFileName).toBe("malicious_name.pdf");

    // 1. Direct authenticated download
    const directRes = await request(app)
      .get(`/api/v1/seller/documents/${docId}/download`)
      .set("Authorization", `Bearer ${sellerAToken}`);
    expect(directRes.status).toBe(200);
    expect(directRes.headers["content-type"]).toContain("application/pdf");
    expect(directRes.headers["content-disposition"]).toBe('attachment; filename="malicious_name.pdf"');
    expect(directRes.headers["x-content-type-options"]).toBe("nosniff");
    expect(directRes.headers["cache-control"]).toContain("no-store");
    expect(directRes.headers["content-security-policy"]).toBe("sandbox");
    expect(Buffer.compare(Buffer.from(directRes.body), samplePdfBytes)).toBe(0);

    // 2. Short-lived signed URL download (still requires valid owner auth!)
    const metaRes = await request(app)
      .get(`/api/v1/seller/documents/${docId}`)
      .set("Authorization", `Bearer ${sellerAToken}`);
    const signedRes = await request(app)
      .get(metaRes.body.data.downloadUrl)
      .set("Authorization", `Bearer ${sellerAToken}`);
    expect(signedRes.status).toBe(200);
    expect(Buffer.compare(Buffer.from(signedRes.body), samplePdfBytes)).toBe(0);
  });

  // --------------------------------------------------------------------------
  // 3. CROSS-SELLER TENANT ISOLATION (EVEN WITH SIGNED URL)
  // --------------------------------------------------------------------------
  it("denies Seller B from accessing Seller A's KYC document via direct route or valid signed URL", async () => {
    const docAId = await uploadSampleKycDoc(sellerAToken, "seller_a_pan.pdf");
    const metaA = await request(app)
      .get(`/api/v1/seller/documents/${docAId}`)
      .set("Authorization", `Bearer ${sellerAToken}`);

    // Seller B attempts direct metadata, direct download, AND Seller A's valid signed URL
    const bMeta = await request(app)
      .get(`/api/v1/seller/documents/${docAId}`)
      .set("Authorization", `Bearer ${sellerBToken}`);
    expect(bMeta.status).toBe(404);

    const bDirect = await request(app)
      .get(`/api/v1/seller/documents/${docAId}/download`)
      .set("Authorization", `Bearer ${sellerBToken}`);
    expect(bDirect.status).toBe(404);

    const bSigned = await request(app)
      .get(metaA.body.data.downloadUrl)
      .set("Authorization", `Bearer ${sellerBToken}`);
    expect(bSigned.status).toBe(404);
  });

  // --------------------------------------------------------------------------
  // 4. AUTHORIZED ADMIN VS GRANULAR NON-KYC ADMIN ROLES
  // --------------------------------------------------------------------------
  it("permits SUPER_ADMIN KYC review and denies CATALOG_MODERATOR and FINANCE_OPERATOR", async () => {
    const docId = await uploadSampleKycDoc(sellerAToken, "seller_gst.pdf");

    const adminList = await request(app)
      .get(`/api/v1/admin/sellers/${sellerAProfileId}/documents`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminList.status).toBe(200);
    expect(adminList.body.data).toHaveLength(1);
    expect(adminList.body.data[0].privateStorageKey).toBeUndefined();

    const adminDownload = await request(app)
      .get(`/api/v1/seller/documents/${docId}/download`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminDownload.status).toBe(200);
    expect(Buffer.compare(Buffer.from(adminDownload.body), samplePdfBytes)).toBe(0);

    // Non-KYC privileged roles (CATALOG_MODERATOR & FINANCE_OPERATOR) must receive 403
    expect(
      (await request(app).get(`/api/v1/admin/sellers/${sellerAProfileId}/documents`).set("Authorization", `Bearer ${moderatorToken}`)).status
    ).toBe(403);
    expect(
      (await request(app).get(`/api/v1/seller/documents/${docId}/download`).set("Authorization", `Bearer ${moderatorToken}`)).status
    ).toBe(403);
    expect(
      (await request(app).get(`/api/v1/seller/documents/${docId}/download`).set("Authorization", `Bearer ${financeToken}`)).status
    ).toBe(403);
    expect(
      (await request(app).get(`/api/v1/admin/sellers/${sellerBProfileId}/documents`).set("Authorization", `Bearer ${financeToken}`)).status
    ).toBe(403);
  });

  // --------------------------------------------------------------------------
  // 5. MISSING DOCUMENT, INVALID ID & EXPIRED/TAMPERED SIGNED URL
  // --------------------------------------------------------------------------
  it("handles missing documents (404), invalid IDs (400), and expired/tampered signed URLs (403)", async () => {
    const docId = await uploadSampleKycDoc(sellerAToken);

    const missingRes = await request(app)
      .get("/api/v1/seller/documents/nonexistent_doc_123/download")
      .set("Authorization", `Bearer ${sellerAToken}`);
    expect(missingRes.status).toBe(404);

    const invalidIdRes = await request(app)
      .get("/api/v1/seller/documents/bad..id$chars/download")
      .set("Authorization", `Bearer ${sellerAToken}`);
    expect(invalidIdRes.status).toBe(400);
    expect(invalidIdRes.body.error.code).toBe("INVALID_DOCUMENT_ID");

    // Expired signed URL must be rejected
    const docRecord = await repo.findSellerDocumentById(docId);
    const expiredTs = Math.floor(Date.now() / 1000) - 30;
    const expiredSig = crypto
      .createHmac("sha256", "test-storage-signing-secret-min-32-chars-impl01d")
      .update(`${docRecord!.privateStorageKey}:${expiredTs}`)
      .digest("hex");

    const expiredRes = await request(app)
      .get(
        `/api/v1/private-storage/download?key=${encodeURIComponent(
          docRecord!.privateStorageKey
        )}&expires=${expiredTs}&sig=${expiredSig}`
      )
      .set("Authorization", `Bearer ${sellerAToken}`);
    expect(expiredRes.status).toBe(403);
    expect(expiredRes.body.error.code).toBe("SIGNED_URL_INVALID_OR_EXPIRED");

    // Tampered signature length/hex must return 403 cleanly (no crash)
    const futureTs = Math.floor(Date.now() / 1000) + 60;
    const tamperedRes = await request(app)
      .get(
        `/api/v1/private-storage/download?key=${encodeURIComponent(
          docRecord!.privateStorageKey
        )}&expires=${futureTs}&sig=deadbeef`
      )
      .set("Authorization", `Bearer ${sellerAToken}`);
    expect(tamperedRes.status).toBe(403);
  });

  // --------------------------------------------------------------------------
  // 6. PATH TRAVERSAL, PUBLIC WEB ROOT PROTECTION & SYMLINK ESCAPE
  // --------------------------------------------------------------------------
  it("blocks path traversal, public web root placement, and symlink escapes", async () => {
    // Path traversal via document ID URL encoding
    const encodedTraversal = await request(app)
      .get("/api/v1/seller/documents/..%2F..%2Fpackage.json/download")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(encodedTraversal.status).toBe(400);

    // Path traversal via signed URL query key
    const traversalSigned = await request(app)
      .get(
        `/api/v1/private-storage/download?key=${encodeURIComponent(
          "kyc/../../../package.json"
        )}&expires=${Math.floor(Date.now() / 1000) + 60}&sig=${"a".repeat(64)}`
      )
      .set("Authorization", `Bearer ${adminToken}`);
    expect(traversalSigned.status).toBe(403);

    // Direct storage service traversal checks
    await expect(localProvider.upload("kyc/../../outside.pdf", samplePdfBytes)).rejects.toThrowError(
      StorageValidationError
    );
    await expect(localProvider.read("..\\..\\package.json")).rejects.toThrowError(StorageValidationError);
    await expect(
      storageService.uploadPrivateKycDocument("../bad_seller", samplePdfBytes, "gst.pdf", "application/pdf")
    ).rejects.toThrowError(StorageValidationError);

    // Base directory inside public/ must fail closed
    expect(
      () => new LocalProtectedStorageProvider(path.resolve(process.cwd(), "public", "kyc"))
    ).toThrowError(StorageValidationError);

    // Symlink escape inside storage directory must be rejected if OS supports symlinks
    const externalSecretFile = path.join(tempRoot, "host_secret.txt");
    fs.writeFileSync(externalSecretFile, "TOP_SECRET_HOST_FILE", "utf8");
    const linkDir = path.join(kycStorageDir, "kyc", sellerAProfileId);
    fs.mkdirSync(linkDir, { recursive: true });
    const linkPath = path.join(linkDir, "escape.pdf");
    try {
      fs.symlinkSync(externalSecretFile, linkPath);
      await expect(
        localProvider.read(`kyc/${sellerAProfileId}/escape.pdf`)
      ).rejects.toThrowError(StorageValidationError);
    } catch (err: any) {
      // On Windows without Developer Mode / SeCreateSymbolicLinkPrivilege, symlink creation returns EPERM/ENOTSUP
      if (err?.code !== "EPERM" && err?.code !== "ENOTSUP") {
        throw err;
      }
    }
  });

  // --------------------------------------------------------------------------
  // 7. AUDIT LOGGING & SECRET / PATH REDACTION
  // --------------------------------------------------------------------------
  it("audits authorized and denied downloads without logging document contents, paths, or signed URLs", async () => {
    const docId = await uploadSampleKycDoc(sellerAToken, "audit_test.pdf");
    const docRecord = await repo.findSellerDocumentById(docId);

    // Successful download + denied download
    await request(app)
      .get(`/api/v1/seller/documents/${docId}/download`)
      .set("Authorization", `Bearer ${sellerAToken}`);
    await request(app)
      .get(`/api/v1/seller/documents/${docId}/download`)
      .set("Authorization", `Bearer ${sellerBToken}`);

    const events = await repo.queryEvents({ limit: 50 });
    const actions = events.map((e) => e.action);
    expect(actions).toContain("KYC_DOCUMENT_DOWNLOAD_SUCCESS");
    expect(actions).toContain("KYC_DOCUMENT_ACCESS_DENIED");

    const serializedLogs = JSON.stringify(events);
    expect(serializedLogs).not.toContain(docRecord!.privateStorageKey);
    expect(serializedLogs).not.toContain(kycStorageDir);
    expect(serializedLogs).not.toContain("sig=");
    expect(serializedLogs).not.toContain("%PDF-1.4");

    // Sanitizer must redact signedUrl / storageKey / sig if accidentally passed
    const sanitized = AuditLogger.sanitizePayload({
      signedUrl: "/api/v1/private-storage/download?key=x&sig=abc",
      storageKey: "kyc/seller/file.pdf",
      sig: "deadbeef",
      documentType: "GST_CERTIFICATE",
    });
    expect(sanitized.signedUrl).toBe("[REDACTED]");
    expect(sanitized.storageKey).toBe("[REDACTED]");
    expect(sanitized.sig).toBe("[REDACTED]");
    expect(sanitized.documentType).toBe("GST_CERTIFICATE");
  });
});
