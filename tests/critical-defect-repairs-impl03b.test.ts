import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import request from "supertest";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import puppeteer, { Browser, Page } from "puppeteer";
import { createApp } from "../src/server/app.js";
import { FoundationRepository } from "../src/database/repository.js";
import { TokenService } from "../src/auth/token.service.js";
import { SessionManager } from "../src/auth/session-manager.js";
import { PasswordService } from "../src/auth/password.service.js";
import {
  SafeStorageService,
  LocalProtectedStorageProvider,
} from "../src/storage/storage.service.js";
import { AuditLogger } from "../src/audit/audit-logger.js";
import { IntegrationManager } from "../src/integrations/integration-manager.js";
import { PaytmPaymentProvider } from "../src/payments/paytm.provider.js";
import { UserRole, VerificationStatus } from "../src/types/auth.js";
import {
  ProductModerationStatus,
  ShippingMethod,
  TaxVerificationStatus,
} from "../src/types/marketplace.js";

const SCREENSHOT_DIR = path.resolve(process.cwd(), "public", "screenshots", "impl03b");

describe("IMPL-03B — Critical Marketplace Defect Repairs (API + Real Browser)", () => {
  let repo: FoundationRepository;
  let tokenService: TokenService;
  let sessionManager: SessionManager;
  let storageService: SafeStorageService;
  let auditLogger: AuditLogger;
  let integrationManager: IntegrationManager;
  let paytmProvider: PaytmPaymentProvider;
  let app: any;
  let server: http.Server;
  let baseUrl: string;
  let browser: Browser;
  let integrationStoragePath: string;

  let customerToken: string;
  let customer2Token: string;
  let approvedSellerToken: string;
  let unapprovedSellerToken: string;
  let sellerProfileId: string;
  let testProductId: string;
  let testVariantId: string;

  const customerEmail = "patron-impl03b@example.com";
  const customer2Email = "patron2-impl03b@example.com";
  const sellerEmail = "artisan-impl03b@example.com";
  const unapprovedSellerEmail = "applicant-impl03b@example.com";
  const testPassword = "StrongPassword123!";

  let pwHash: string;

  beforeAll(async () => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    pwHash = await PasswordService.hash(testPassword);
    browser = await puppeteer.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
  }, 30000);

  afterAll(async () => {
    if (browser) await browser.close();
  });

  beforeEach(async () => {
    integrationStoragePath = path.resolve(
      process.cwd(),
      "storage",
      "private",
      `test-impl03b-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`
    );

    repo = new FoundationRepository();
    tokenService = new TokenService("test-jwt-secret-min-32-chars-impl03b-suite", "15m");
    sessionManager = new SessionManager(repo);
    storageService = new SafeStorageService(new LocalProtectedStorageProvider());
    auditLogger = new AuditLogger(repo);
    integrationManager = new IntegrationManager(integrationStoragePath);
    paytmProvider = new PaytmPaymentProvider(integrationManager);

    app = createApp({
      repo,
      tokenService,
      sessionManager,
      storageService,
      auditLogger,
      integrationManager,
      paytmProvider,
    });

    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // Seed Customer 1 & Customer 2
    const now = new Date();

    const cust1 = await repo.createUser({
      id: "cust_impl03b_1",
      email: customerEmail,
      passwordHash: pwHash,
      role: UserRole.CUSTOMER,
      isActive: true,
      isMfaEnabled: false,
      mfaSecret: null,
      createdAt: now,
      updatedAt: now,
    });
    const cust2 = await repo.createUser({
      id: "cust_impl03b_2",
      email: customer2Email,
      passwordHash: pwHash,
      role: UserRole.CUSTOMER,
      isActive: true,
      isMfaEnabled: false,
      mfaSecret: null,
      createdAt: now,
      updatedAt: now,
    });

    const approvedSellerUser = await repo.createUser({
      id: "seller_impl03b_approved",
      email: sellerEmail,
      passwordHash: pwHash,
      role: UserRole.APPROVED_SELLER,
      isActive: true,
      isMfaEnabled: false,
      mfaSecret: null,
      createdAt: now,
      updatedAt: now,
    });
    const sellerProfile = await repo.createSellerProfile({
      id: "seller_prof_impl03b",
      userId: approvedSellerUser.id,
      storeName: "Mithila Heritage Guild",
      businessGstin: "10AABCU9603R1ZM",
      businessPan: "AABCU9603R",
      registeredAddress: "Madhubani Bazaar, Bihar 847211",
      verificationStatus: VerificationStatus.APPROVED,
      createdAt: now,
      updatedAt: now,
    });
    sellerProfileId = sellerProfile.id;

    await repo.createUser({
      id: "seller_impl03b_applicant",
      email: unapprovedSellerEmail,
      passwordHash: pwHash,
      role: UserRole.SELLER_APPLICANT,
      isActive: true,
      isMfaEnabled: false,
      mfaSecret: null,
      createdAt: now,
      updatedAt: now,
    });
    const applicantUserId = "seller_impl03b_applicant";

    const prodRes = await repo.createProduct(
      {
        id: "prod_impl03b_saree",
        sellerId: sellerProfile.id,
        categoryId: "cat_ethnic",
        title: "Hand-Painted Tussar Madhubani Saree",
        slug: "hand-painted-tussar-madhubani-saree",
        description: "Authentic hand-painted Bharni style Mithila saree.",
        fabricMaterial: "100% Pure Tussar Silk",
        occasion: "Festive",
        fit: "Traditional Drape",
        careInstructions: "Dry clean only",
        moderationStatus: ProductModerationStatus.DRAFT,
        images: ["/images/saree1.jpg"],
        isActive: true,
        costPrice: 7000,
        proposedHsn: "50072010",
        proposedGstRate: 0.05,
        taxCategory: "Handloom Apparel",
        taxClassificationNotes: "GI tagged Mithila handloom silk.",
        shippingMethod: ShippingMethod.PLATFORM_STANDARD,
        createdAt: now,
        updatedAt: now,
      },
      [
        {
          sku: "ICM-TUSSAR-001",
          colorName: "Crimson & Gold",
          colorHex: "#8B0000",
          sizeName: "Free Size",
          mrp: 15000,
          price: 12500,
          costPrice: 7000,
          availableStock: 10,
          reservedStock: 0,
        },
      ]
    );
    testProductId = prodRes.product.id;
    testVariantId = prodRes.variants[0].id;

    await repo.updateProductModerationStatus(testProductId, ProductModerationStatus.APPROVED);
    await repo.recordTaxDecision(testProductId, {
      status: TaxVerificationStatus.APPROVED,
      approvedGstRate: 0.05,
      reason: "Verified handloom silk under HSN 5007",
      adminUserId: "admin_impl03b",
    });

    // Create sessions & tokens directly for fast deterministic setup
    const sessExp = new Date(Date.now() + 60 * 60 * 1000);
    await repo.createSession({ id: "sess_c1", userId: cust1.id, tokenHash: "th_c1", expiresAt: sessExp, createdAt: now });
    await repo.createSession({ id: "sess_c2", userId: cust2.id, tokenHash: "th_c2", expiresAt: sessExp, createdAt: now });
    await repo.createSession({ id: "sess_s1", userId: approvedSellerUser.id, tokenHash: "th_s1", expiresAt: sessExp, createdAt: now });
    await repo.createSession({ id: "sess_s2", userId: applicantUserId, tokenHash: "th_s2", expiresAt: sessExp, createdAt: now });

    customerToken = tokenService.signAccessToken({ userId: cust1.id, email: cust1.email, role: cust1.role, sessionId: "sess_c1" });
    customer2Token = tokenService.signAccessToken({ userId: cust2.id, email: cust2.email, role: cust2.role, sessionId: "sess_c2" });
    approvedSellerToken = tokenService.signAccessToken({ userId: approvedSellerUser.id, email: approvedSellerUser.email, role: approvedSellerUser.role, sessionId: "sess_s1" });
    unapprovedSellerToken = tokenService.signAccessToken({ userId: applicantUserId, email: unapprovedSellerEmail, role: UserRole.SELLER_APPLICANT, sessionId: "sess_s2" });

    expect(cust1.id).toBeTruthy();
    expect(cust2.id).toBeTruthy();
  }, 30000);

  afterEach(async () => {
    await closeServer();
  });

  async function closeServer() {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (integrationStoragePath && fs.existsSync(integrationStoragePath)) {
      fs.unlinkSync(integrationStoragePath);
    }
  }

  async function openPage(width = 1440, height = 900): Promise<Page> {
    const page = await browser.newPage();
    await page.setViewport({ width, height });
    return page;
  }

  it("Browser: strict CSP blocks inline scripts and migrated search controls remain interactive", async () => {
    const page = await openPage();
    try {
      const response = await page.goto(baseUrl + "/", { waitUntil: "networkidle0" });
      expect(response?.headers()["content-security-policy"]).toContain("script-src 'self'");
      expect(response?.headers()["content-security-policy"]).toContain("script-src-attr 'none'");
      expect(await page.evaluate(() => document.querySelectorAll("[onclick], [onsubmit], [oninput], [onchange], [onerror], [onkeydown]").length)).toBe(0);
      const search = await page.$('[data-jikio-action="a2"]');
      expect(search).not.toBeNull();
      await search!.evaluate(el => (el as HTMLElement).click());
      const overlay = await page.evaluate(() => {
        const el = document.querySelector('[data-jikio-event-input="b1"]');
        return Boolean(el && el.getClientRects().length);
      });
      expect(overlay).toBe(true);
    } finally {
      await page.close();
    }
  }, 30000);

  it("API: Concurrent duplicate checkout with same Idempotency-Key creates only 1 order and decrements stock once", async () => {
    const idempKey = "icm-concurrent-key-001";
    const payload = {
      items: [{ variantId: testVariantId, quantity: 2 }],
      paymentMethod: "COD",
      shippingAddress: {
        recipientName: "Aarav Jha",
        street: "14 Heritage Lane",
        city: "Madhubani",
        state: "Bihar",
        postalCode: "847211",
        country: "India",
        phone: "9876543210",
      },
    };

    const [resA, resB] = await Promise.all([
      request(app)
        .post("/api/v1/checkout/create-order")
        .set("Authorization", `Bearer ${customerToken}`)
        .set("Idempotency-Key", idempKey)
        .send(payload),
      request(app)
        .post("/api/v1/checkout/create-order")
        .set("Authorization", `Bearer ${customerToken}`)
        .set("Idempotency-Key", idempKey)
        .send(payload),
    ]);

    expect([200, 201]).toContain(resA.status);
    expect([200, 201]).toContain(resB.status);
    expect(resA.body.data.id).toBe(resB.body.data.id);

    const ordersRes = await request(app)
      .get("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customerToken}`);
    expect(ordersRes.body.data.length).toBe(1);

    const updatedVariant = await repo.findVariantById(testVariantId);
    expect(updatedVariant?.availableStock).toBe(8);
  });

  it("Browser (ICM-001 & ICM-002): Customer order history & detail render real totals, subOrders, 404/cross-customer guards, empty & error states", async () => {
    const page = await openPage(1440, 900);
    const dialogs: string[] = [];
    page.on("dialog", async (d) => {
      dialogs.push(d.message());
      await d.dismiss();
    });

    try {
      // Create a real COD order for Customer 1
      const orderRes = await request(app)
        .post("/api/v1/checkout/create-order")
        .set("Authorization", `Bearer ${customerToken}`)
        .set("Idempotency-Key", "icm-browser-order-001")
        .send({
          items: [{ variantId: testVariantId, quantity: 2 }],
          paymentMethod: "COD",
          shippingAddress: {
            recipientName: "Ishani Devi",
            street: "22 Mithila Chowk",
            city: "Darbhanga",
            state: "Bihar",
            postalCode: "846004",
            country: "India",
            phone: "9988776655",
          },
        });
      expect(orderRes.status).toBe(201);
      const createdOrder = orderRes.body.data;

      // Cross-customer order access must return 404
      const crossRes = await request(app)
        .get(`/api/v1/customer/orders/${createdOrder.id}`)
        .set("Authorization", `Bearer ${customer2Token}`);
      expect(crossRes.status).toBe(404);

      // 1. Authenticate customer in browser sessionStorage and open /account/orders
      await page.goto(`${baseUrl}/`, { waitUntil: "networkidle0" });
      await page.evaluate((tok) => {
        window.sessionStorage.setItem("icm_customer_token", tok);
      }, customerToken);

      await page.goto(`${baseUrl}/account/orders`, { waitUntil: "networkidle0" });
      await page.waitForSelector("#account-orders-list .order-card");

      const ordersText = await page.$eval("#account-orders-list", (el) => el.textContent || "");
      expect(ordersText).toContain(createdOrder.orderNumber);
      expect(ordersText).toContain("2 Item(s) in 1 Parcel(s)");
      expect(ordersText).not.toContain("NaN");
      expect(ordersText).not.toContain("undefined");
      expect(ordersText).toContain(Number(createdOrder.totalAmount).toLocaleString("en-IN"));

      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "desktop-1440-account-orders.png"),
        fullPage: false,
      });

      // 2. Navigate to /account/orders/:id and verify detail rendering
      await page.goto(`${baseUrl}/account/orders/${createdOrder.id}`, { waitUntil: "networkidle0" });
      await page.waitForSelector("#order-detail-content h2");

      const detailText = await page.$eval("#order-detail-content", (el) => el.textContent || "");
      expect(detailText).toContain(createdOrder.orderNumber);
      expect(detailText).toContain("Hand-Painted Tussar Madhubani Saree");
      expect(detailText).toContain("Free Size");
      expect(detailText).toContain("Crimson & Gold");
      expect(detailText).toContain("Ishani Devi");
      expect(detailText).toContain("Darbhanga");
      expect(detailText).not.toContain("undefined");
      expect(detailText).not.toContain("NaN");

      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "desktop-1440-order-detail.png"),
        fullPage: false,
      });

      // Mobile viewport check for Order Detail
      await page.setViewport({ width: 390, height: 844 });
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "mobile-390-order-detail.png"),
        fullPage: false,
      });
      await page.setViewport({ width: 1440, height: 900 });

      // 3. Missing order 404 UI
      await page.goto(`${baseUrl}/account/orders/non-existent-order-id`, { waitUntil: "networkidle0" });
      await page.waitForSelector('#order-detail-content [role="alert"]');
      const notFoundText = await page.$eval("#order-detail-content", (el) => el.textContent || "");
      expect(notFoundText.toLowerCase()).toContain("not found");

      // 4. Customer 2 with 0 orders sees empty state
      await page.evaluate((tok) => {
        window.sessionStorage.setItem("icm_customer_token", tok);
      }, customer2Token);
      await page.goto(`${baseUrl}/account/orders`, { waitUntil: "networkidle0" });
      const emptyVisible = await page.$eval("#orders-empty-state", (el) => {
        return window.getComputedStyle(el).display !== "none";
      });
      expect(emptyVisible).toBe(true);

      // 5. Malformed order detail API response renders safe error + Retry button
      await page.setRequestInterception(true);
      page.on("request", (req) => {
        if (req.url().includes("/api/v1/customer/orders/malformed-id")) {
          req.respond({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ success: true, data: { unexpected: true } }),
          });
        } else {
          req.continue();
        }
      });
      await page.goto(`${baseUrl}/account/orders/malformed-id`, { waitUntil: "networkidle0" });
      const malformedText = await page.$eval("#order-detail-content", (el) => el.textContent || "");
      expect(malformedText).toContain("unexpected response format");

      // 6. Returns form uses showToast instead of alert()
      await page.goto(`${baseUrl}/account/returns`, { waitUntil: "networkidle0" });
      await page.evaluate(() => {
        const fn = (window as any).submitReturnRequest;
        if (typeof fn === "function") fn({ preventDefault() {} });
      });
      expect(dialogs).toHaveLength(0);
    } finally {
      await page.close();
    }
  }, 60000);

  it("Browser (ICM-003): /seller, /seller/dashboard, reload, back/forward, unapproved 403 guard & approved workspace", async () => {
    const page = await openPage(1440, 900);
    const requestedUrls: string[] = [];
    page.on("request", (req) => requestedUrls.push(req.url()));

    try {
      // 1. Unauthenticated /seller/dashboard opens view-seller auth gate, never hits /api/v1/sellers/dashboard
      await page.goto(`${baseUrl}/seller/dashboard`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() =>
        document.getElementById("view-seller")?.classList.contains("active")
      );
      const isSellerViewActive = await page.$eval("#view-seller", (el) =>
        el.classList.contains("active")
      );
      const isAuthGateVisible = await page.$eval(
        "#seller-auth-gate",
        (el) => window.getComputedStyle(el).display !== "none"
      );
      expect(isSellerViewActive).toBe(true);
      expect(isAuthGateVisible).toBe(true);
      expect(requestedUrls.some((u) => u.includes("/api/v1/sellers/dashboard"))).toBe(false);

      // 2. Direct /seller also opens view-seller
      await page.goto(`${baseUrl}/seller`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() =>
        document.getElementById("view-seller")?.classList.contains("active")
      );
      expect(await page.$eval("#view-seller", (el) => el.classList.contains("active"))).toBe(true);

      // 3. Unapproved seller receives 403 -> stays in workspace with clear inline awaiting-approval notice
      await page.evaluate((tok) => {
        window.sessionStorage.setItem("icm_seller_token", tok);
      }, unapprovedSellerToken);
      await page.goto(`${baseUrl}/seller/dashboard`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => {
        const el = document.getElementById("seller-orders-table-body");
        return Boolean(el && el.textContent && el.textContent.includes("awaiting approval"));
      });
      const stillHasToken = await page.evaluate(() =>
        Boolean(window.sessionStorage.getItem("icm_seller_token"))
      );
      expect(stillHasToken).toBe(true);

      // 4. Approved seller loads /seller/dashboard, refreshes, and navigates back/forward
      await page.evaluate((tok) => {
        window.sessionStorage.setItem("icm_seller_token", tok);
      }, approvedSellerToken);
      await page.goto(`${baseUrl}/seller/dashboard`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => {
        const ws = document.getElementById("seller-workspace-content");
        return Boolean(ws && window.getComputedStyle(ws).display !== "none");
      });
      expect(await page.$eval("#view-seller", (el) => el.classList.contains("active"))).toBe(true);
      expect(
        await page.$eval("#seller-tab-orders", (el) => window.getComputedStyle(el).display !== "none")
      ).toBe(true);

      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "desktop-1440-seller-dashboard.png"),
        fullPage: false,
      });

      // Reload /seller/dashboard
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() =>
        document.getElementById("view-seller")?.classList.contains("active")
      );
      expect(await page.$eval("#view-seller", (el) => el.classList.contains("active"))).toBe(true);

      // Navigate to /seller/catalogue, then goBack & goForward
      await page.goto(`${baseUrl}/seller/catalogue`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => {
        const tab = document.getElementById("seller-tab-catalogue");
        return Boolean(tab && window.getComputedStyle(tab).display !== "none");
      });
      await page.goBack({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => {
        const tab = document.getElementById("seller-tab-orders");
        return Boolean(tab && window.getComputedStyle(tab).display !== "none");
      });
      expect(await page.$eval("#view-seller", (el) => el.classList.contains("active"))).toBe(true);
      await page.goForward({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => {
        const tab = document.getElementById("seller-tab-catalogue");
        return Boolean(tab && window.getComputedStyle(tab).display !== "none");
      });

      // Storefront slug /seller/mithila-heritage still routes to view-seller-store
      await page.goto(`${baseUrl}/seller/mithila-heritage`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() =>
        document.getElementById("view-seller-store")?.classList.contains("active")
      );
      expect(
        await page.$eval("#view-seller-store", (el) => el.classList.contains("active"))
      ).toBe(true);

      expect(requestedUrls.some((u) => u.includes("/api/v1/sellers/dashboard"))).toBe(false);
    } finally {
      await page.close();
    }
  }, 60000);

  it("Browser (ICM-006 & ICM-004): Checkout Idempotency-Key reuse/reset, safe unconfigured Paytm error & honest PENDING Paytm confirmation without alert()", async () => {
    const page = await openPage(1440, 900);
    const dialogs: string[] = [];
    page.on("dialog", async (d) => {
      dialogs.push(d.message());
      await d.dismiss();
    });

    const capturedKeys: { key: string | undefined; method: string }[] = [];
    await page.setRequestInterception(true);
    page.on("request", (req) => {
      if (req.url().includes("/api/v1/checkout/create-order") && req.method() === "POST") {
        const body = req.postData() ? JSON.parse(req.postData()!) : {};
        capturedKeys.push({
          key: req.headers()["idempotency-key"],
          method: body.paymentMethod,
        });
      }
      req.continue();
    });

    try {
      await page.goto(`${baseUrl}/`, { waitUntil: "networkidle0" });
      await page.evaluate(
        ({ tok, pid, vid }) => {
          window.sessionStorage.setItem("icm_customer_token", tok);
          window.localStorage.setItem(
            "icm_cart",
            JSON.stringify([
              {
                productId: pid,
                variantId: vid,
                title: "Hand-Painted Tussar Madhubani Saree",
                size: "Free Size",
                price: 12500,
                quantity: 1,
                image: "https://placehold.co/600x800",
              },
            ])
          );
        },
        { tok: customerToken, pid: testProductId, vid: testVariantId }
      );

      await page.goto(`${baseUrl}/checkout`, { waitUntil: "networkidle0" });
      await page.type("#chk-name", "Meera Thakur");
      await page.type("#chk-phone", "9876543210");
      await page.type("#chk-address", "108 Palace Road");
      await page.type("#chk-city", "Madhubani");
      await page.type("#chk-state", "Bihar");
      await page.type("#chk-pincode", "847211");

      // 1. Unconfigured Paytm attempt #1 -> inline #checkout-submit-error (NOT alert, NOT PAID)
      await page.$eval("#btn-place-order", (el) => el.scrollIntoView({ block: "center" }));
      await page.click("#btn-place-order");
      await page.waitForFunction(() => {
        const el = document.getElementById("checkout-submit-error");
        return Boolean(el && window.getComputedStyle(el).display !== "none");
      });
      const paytmErrText = await page.$eval(
        "#checkout-submit-error",
        (el) => el.textContent || ""
      );
      expect(paytmErrText).toContain("Paytm");
      expect(paytmErrText).toContain("Cash on Delivery");
      expect(dialogs).toHaveLength(0);

      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "desktop-1440-checkout-paytm-unavailable.png"),
        fullPage: false,
      });

      // 2. Retry identical payload -> must reuse the EXACT same Idempotency-Key
      await page.$eval("#btn-place-order", (el) => el.scrollIntoView({ block: "center" }));
      await page.click("#btn-place-order");
      await page.waitForFunction(
        () => !document.getElementById("btn-place-order")?.hasAttribute("disabled")
      );
      expect(capturedKeys.length).toBe(2);
      expect(capturedKeys[0].key).toBeTruthy();
      expect(capturedKeys[1].key).toBe(capturedKeys[0].key);

      // 3. Configure Paytm in staging mode, keep PAYTM selected, submit -> creates PENDING order & honest UI
      integrationManager.updateConfig(
        "paytm",
        {
          merchantId: "VESPERA_STAGING_MID",
          environment: "staging",
          website: "WEBSTAGING",
          callbackUrl: "/api/v1/payments/paytm/callback",
        },
        "admin_owner"
      );
      integrationManager.replaceCredentials(
        "paytm",
        { merchantKey: "MITHILA_STAGING_SECRET_KEY" },
        "admin_owner"
      );

      await page.$eval("#btn-place-order", (el) => el.scrollIntoView({ block: "center" }));
      await page.click("#btn-place-order");
      await page.waitForFunction(() => {
        const el = document.getElementById("order-success-screen");
        return Boolean(el && window.getComputedStyle(el).display !== "none");
      });
      const confirmTitle = await page.$eval(
        "#order-confirmation-title",
        (el) => el.textContent || ""
      );
      const confirmNotice = await page.$eval(
        "#order-payment-status-notice",
        (el) => el.textContent || ""
      );
      expect(confirmTitle).toContain("Awaiting Online Payment");
      expect(confirmNotice).toContain("PENDING");
      expect(confirmNotice).not.toContain("PAID");

      // 4. New checkout with COD -> generates a brand-new Idempotency-Key
      await page.evaluate(
        ({ pid, vid }) => {
          window.localStorage.setItem(
            "icm_cart",
            JSON.stringify([
              {
                productId: pid,
                variantId: vid,
                title: "Hand-Painted Tussar Madhubani Saree",
                size: "Free Size",
                price: 12500,
                quantity: 1,
                image: "https://placehold.co/600x800",
              },
            ])
          );
        },
        { pid: testProductId, vid: testVariantId }
      );
      await page.goto(`${baseUrl}/checkout`, { waitUntil: "networkidle0" });
      await page.type("#chk-name", "Meera Thakur");
      await page.type("#chk-phone", "9876543210");
      await page.type("#chk-address", "108 Palace Road");
      await page.type("#chk-city", "Madhubani");
      await page.type("#chk-state", "Bihar");
      await page.type("#chk-pincode", "847211");
      await page.click('input[name="paymentMethod"][value="COD"]');
      await page.$eval("#btn-place-order", (el) => el.scrollIntoView({ block: "center" }));
      await page.click("#btn-place-order");
      await page.waitForFunction(() => {
        const el = document.getElementById("order-success-screen");
        return Boolean(el && window.getComputedStyle(el).display !== "none");
      });

      const codAttempt = capturedKeys[capturedKeys.length - 1];
      expect(codAttempt.method).toBe("COD");
      expect(codAttempt.key).not.toBe(capturedKeys[0].key);
      expect(dialogs).toHaveLength(0);
    } finally {
      await page.close();
    }
  }, 60000);
});
