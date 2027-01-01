import {videoDecision,videoQueue,videoSubmission} from "../storefront/product-video.js";
import { graceMs } from "../database/buyer-inquiries.js";
import { shippingOffer } from "../storefront/shipping-offer.js";
import { transitZones } from "../storefront/transit.js";
import { chartInput } from "../storefront/size-chart.js";
import { customerOrder } from "./customer-order.js";
import { discoverySlots, discoveryWindowDays, verifiedTrendingProviders } from "../storefront/trending.js";
import { resolveMarketplaceMode } from "../config/marketplace-mode.js";
import { publicShell } from "./public-shell.js";
import { browsePage, renderBrowse, renderBrowseProduct } from "./browse-renderer.js";
import { rankCatalogue } from "../storefront/search-ranking.js";
import { createAuthAttemptGuard } from "../middleware/auth-attempt-guard.js";
import { createCorsAndOriginGuard } from "../middleware/origin-guard.js";
import { allPageViews, publicPageViews, customerPageViews, readPageView, readPortalBundle } from "./page-views.js";
import { parseStorefrontDraftSave } from "../storefront/storefront-draft.js";
import { listedForChannel, storefrontRouting } from "../storefront/channels.js";
import express, { Request, Response, NextFunction } from "express";
import crypto from "crypto";
import path from "path";
import { z } from "zod";
import { MAX_INVENTORY_STOCK } from "../database/marketplace-helpers.js";
import { FoundationRepository } from "../database/repository.js";
import type { MarketplaceRepository } from "../database/repository.interface.js";
import { reviewPageSize } from "../types/product-review.js";
import { returnDecisions, returnPageSize, returnReasons, sellerReturnStatuses } from "../types/order-return.js";
import { TokenService } from "../auth/token.service.js";
import { SessionManager } from "../auth/session-manager.js";
import { PasswordService } from "../auth/password.service.js";
import { MfaService } from "../auth/mfa.service.js";
import { SafeStorageService, LocalProtectedStorageProvider } from "../storage/storage.service.js";
import { AuditLogger } from "../audit/audit-logger.js";
import { AuthenticatedUser, DocumentType, UserRole, VerificationStatus } from "../types/auth.js";
import {
  FulfilmentStatus,
  OrderPaymentStatus,
  ProductModerationStatus,
  ProductRecord,
  ProductVariantRecord,
  TaxVerificationStatus,
  ShippingMethod,
  PERMITTED_GST_RATES,
  ApprovedTaxConfig,
} from "../types/marketplace.js";
import { MassAssignmentGuard } from "../guards/mass-assignment.guard.js";
import { RbacGuard, AuthorizationError, AuthenticationRequiredError } from "../guards/rbac.guard.js";
import { OwnershipGuard, ResourceNotFoundError } from "../guards/ownership.guard.js";
import { IntegrationManager } from "../integrations/integration-manager.js";
import { PaytmPaymentProvider } from "../payments/paytm.provider.js";

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      requestId?: string;
    }
  }
}

export interface AppDependencies {
  repo: MarketplaceRepository;
  tokenService: TokenService;
  sessionManager: SessionManager;
  storageService: SafeStorageService;
  auditLogger: AuditLogger;
  integrationManager?: IntegrationManager;
  paytmProvider?: PaytmPaymentProvider;
  allowSimulatedCheckout?: boolean;
}

const productReview = z.strictObject({
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().min(3).max(80),
  body: z.string().trim().min(20).max(800),
});

const reviewQueueFilter = z.object({
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).default("PENDING"),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
});

const reviewModeration = z.strictObject({ decision: z.enum(["APPROVED", "REJECTED"]) });

const returnSubmission = z.strictObject({
  orderItemId: z.string().min(1).max(100),
  quantity: z.number().int().min(1).max(2147483647),
  reason: z.enum(returnReasons),
  notes: z.string().trim().max(600).optional(),
}).refine(row=>row.reason!=="EXCHANGE"||!!row.notes);
const returnDecision = z.strictObject({
  decision: z.enum(returnDecisions),
  response: z.string().trim().max(600).optional(),
}).refine(input => input.decision === "APPROVED" || Boolean(input.response));
const returnPaging = z.object({ offset: z.coerce.number().int().min(0).max(10000).default(0) });
const returnQueueFilter = returnPaging.extend({
  status: z.enum(["REQUESTED", "APPROVED", "REJECTED", "ALL"]).default("REQUESTED"),
});

// Bound cart work before database queries or payment processing. Unknown item fields
// (including client-supplied prices) are discarded by the shared schema.
const cartItems = z.array(z.object({
  variantId: z.string().min(1).max(128).refine(value => value.trim() === value && value.length > 0),
  quantity: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
})).max(100);

const checkoutAddress = z.object({
  recipientName: z.string().trim().min(1).max(120),
  street: z.string().trim().min(1).max(240),
  city: z.string().trim().min(1).max(100),
  state: z.string().trim().min(1).max(100),
  postalCode: z.string().trim().regex(/^[1-9][0-9]{5}$/),
  country: z.literal("India"),
  phone: z.string().trim().regex(/^[0-9+ ()-]{8,20}$/),
});

const catalogueQuery = z.object({
  categoryId: z.string().trim().max(120).optional(),
  subcategoryId: z.string().trim().max(120).optional(),
  occasion: z.string().trim().max(100).optional(),
  fabric: z.string().trim().max(100).optional(),
  q: z.string().trim().max(200).optional(),
  minPrice: z.coerce.number().finite().min(0).max(1000000000).optional(),
  maxPrice: z.coerce.number().finite().min(0).max(1000000000).optional(),
  sort: z.enum(["price_asc", "price_desc", "newest"]).optional(),
  sellerId: z.string().trim().max(120).optional(),
  audience: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).max(100000).optional(),
}).refine(value => (value.minPrice ?? 0) <= (value.maxPrice ?? Infinity));

const variantMoney = z.number().min(0.01).max(9_999_999_999.99).refine(value => Number(value.toFixed(2)) === value, 'Use whole paise.');
const variantFields = {
  sku: z.string().trim().min(1).max(120),
  price: variantMoney,
  mrp: variantMoney.optional(),
  costPrice: variantMoney.nullable().optional(),
  availableStock: z.number().int().min(0).max(MAX_INVENTORY_STOCK),
  colorName: z.string().trim().min(1).max(80).optional(),
  colorHex: z.string().regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/).optional(),
  sizeName: z.string().trim().min(1).max(80).optional(),
};
const createSellerVariants = z.array(z.strictObject({ ...variantFields, reservedStock: z.literal(0).optional() }))
  .min(1).max(100);
const expectedStock = z.number().int().min(0).max(2_147_483_647);
const editSellerVariants = z.array(z.strictObject({ ...variantFields, id: z.string().trim().min(1).max(128).optional(), expectedAvailableStock: expectedStock.optional() }))
  .min(1).max(100);
const sellerDemoCancellation = z.strictObject({
  reason: z.string().trim().min(1).max(200).optional(),
});

const fulfillmentUpdate = z.strictObject({
  status: z.enum(FulfilmentStatus),
  carrierName: z.string().trim().min(1).max(100).optional(),
  trackingNumber: z.string().trim().min(1).max(100).optional(),
});

export function createApp(deps?: Partial<AppDependencies>): express.Application {
  const repo: MarketplaceRepository = deps?.repo || new FoundationRepository(undefined, { seedDemoCatalog: false });
  const tokenService = deps?.tokenService || new TokenService();
  const sessionManager = deps?.sessionManager || new SessionManager(repo);
  const storageService = deps?.storageService || new SafeStorageService(new LocalProtectedStorageProvider());
  const auditLogger = deps?.auditLogger || new AuditLogger(repo);
  const integrationManager = deps?.integrationManager || IntegrationManager.getInstance();
  const paytmProvider = deps?.paytmProvider || new PaytmPaymentProvider(integrationManager);

  const runtime = resolveMarketplaceMode();
  const allowSimulatedCheckout = process.env.NODE_ENV !== "production" &&
    (deps?.allowSimulatedCheckout ?? process.env.NODE_ENV === "test");
  const transit=transitZones();
  const app = express();
  const storefronts = storefrontRouting(process.env.JIKIO_STOREFRONT_BASE_DOMAIN, process.env.JIKIO_VERIFIED_STOREFRONT_HOSTS);
  const publicSeller = async (slug: string, allowLegacyId = false) => {
    const seller = await repo.findSellerProfileByStoreSlug(slug) ?? (allowLegacyId ? await repo.findSellerProfileById(slug) : null);
    if (seller?.verificationStatus !== VerificationStatus.APPROVED) throw new ResourceNotFoundError("Storefront not found.");
    return seller;
  };
  const storefrontFor = async (req: Request, explicit: unknown = req.query.store) => {
    // Read the request Host only; proxy configuration must preserve the public Host.
    const hostSlug = storefronts.resolve(req.get("host"));
    if (explicit !== undefined && (typeof explicit !== "string" || !explicit || explicit.length > 120)) {
      throw new ResourceNotFoundError("Storefront not found.");
    }
    const named = typeof explicit === "string" ? explicit : undefined;
    if (hostSlug) {
      const seller = await publicSeller(hostSlug);
      if (named !== undefined && named !== hostSlug && named !== seller.id) throw new ResourceNotFoundError("Storefront not found.");
      return seller;
    }
    return named ? await publicSeller(named, true) : undefined;
  };
  const listingFor = async (req: Request, slug: string) => {
    const scope = await storefrontFor(req);
    const result = await repo.findProductBySlug(slug);
    return result && listedForChannel(result.product, scope?.id) ? result : null;
  };
  const linkInfo = (seller: { id: string; storeName: string; storeSlug?: string | null }) => {
    const slug = seller.storeSlug ?? seller.id;
    return { storeSlug: slug, storefrontPath: "/shops/" + encodeURIComponent(slug), ...storefronts.addresses(seller.storeSlug ?? "") };
  };

  // Basic security middleware & body limits
  app.use((req: Request, res: Response, next: NextFunction) => {
    req.requestId = crypto.randomUUID();
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-Request-Id", req.requestId);
    if (/^\/api(?:\/|$)/i.test(req.path)) res.setHeader("Cache-Control", "no-store");
    next();
  });

  app.use("/api", createCorsAndOriginGuard());
  app.use("/api/v1/seller/documents/upload", express.json({ limit: "8mb" }));
  app.use(express.json({ limit: "1mb" }));

  // Pre-encode only the public HTML/CSS/JS shell. Account and other API responses are untouched.
  const publicRoot = path.resolve(process.cwd(), "public");
  const sendPublicShell = publicShell(publicRoot);
  app.use((req, res, next) => {
    if (!sendPublicShell(req, res, req.path)) next();
  });
  app.use(express.static(publicRoot, { maxAge: 0, setHeaders(res, file) {
    if (file.includes(path.sep + "lookbook" + path.sep) && file.endsWith(".webp")) {
      res.setHeader("Cache-Control", "public, max-age=3600");
    }
  } }));

  const filledDemo=runtime.mode==="demo"&&repo instanceof FoundationRepository&&
    process.env.IKIO_EXPANDED_DEMO==="true"&&allowSimulatedCheckout;
  if(filledDemo)app.get("/demo-showcase.js",(_req,res)=>{
    res.set("Cache-Control","no-store").sendFile(path.resolve(publicRoot,"../site/showcase.js"));
  });
  const authAttemptGuard = createAuthAttemptGuard();
  const loginInput = z.object({ email: z.string().trim().email().max(254), password: z.string().min(1).max(1024), totpCode: z.string().max(12).optional() });
  const registrationInput = loginInput.omit({totpCode:true}).extend({phone:z.string().trim().max(30).optional().nullable()});
  // Authentication Middleware
  const currentIdentity = async (decoded: AuthenticatedUser): Promise<AuthenticatedUser | null> => {
    const user = await repo.findUserById(decoded.userId);
    if (!user?.isActive || user.role !== decoded.role) return null;
    const seller = decoded.role === UserRole.SELLER_APPLICANT || decoded.role === UserRole.APPROVED_SELLER ? await repo.findSellerProfileByUserId(user.id) : null;
    if ((seller?.id ?? null) !== (decoded.sellerId ?? null)) return null;
    return {...decoded,email:user.email,role:user.role,sellerId:seller?.id ?? null};
  };
  const authenticate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({
        success: false,
        error: { code: "AUTHENTICATION_REQUIRED", message: "Bearer token required in Authorization header." },
        meta: { requestId: req.requestId },
      });
      return;
    }

    const token = authHeader.substring(7);
    try {
      const decoded = tokenService.verifyAccessToken(token);

      const sessionCheck = await sessionManager.validateSession(decoded.sessionId, decoded.userId);
      if (!sessionCheck.valid) {
        res.status(401).json({
          success: false,
          error: { code: "SESSION_INVALID", message: sessionCheck.reason || "Session expired or revoked." },
          meta: { requestId: req.requestId },
        });
        return;
      }

      const identity = await currentIdentity(decoded);
      if (!identity) {
        res.status(401).json({success:false,error:{code:"SESSION_INVALID",message:"Account access changed. Sign in again."}});
        return;
      }
      req.user = identity;
      next();
    } catch {
      res.status(401).json({
        success: false,
        error: { code: "TOKEN_INVALID", message: "Invalid or expired access token." },
        meta: { requestId: req.requestId },
      });
    }
  };

  // Optional authentication (for guests or logged-in users)
  const optionalAuthenticate = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      try {
        const decoded = tokenService.verifyAccessToken(authHeader.substring(7));
        const sessionCheck = await sessionManager.validateSession(decoded.sessionId, decoded.userId);
        if (sessionCheck.valid) {
          req.user = (await currentIdentity(decoded)) ?? undefined;
        }
      } catch {
        // Guest mode continues
      }
    }
    next();
  };

  // Workspace presentation code is delivered only to a permitted session; APIs remain independently authorized.
  app.get("/api/v1/ui/bundles/:portal", authenticate, (req, res, next) => {
    const portal = req.params.portal;
    try {
      if (portal === "admin") RbacGuard.assertSuperAdmin(req.user!);
      else if (portal === "seller") RbacGuard.checkRole(req.user, [UserRole.CUSTOMER, UserRole.SELLER_APPLICANT, UserRole.APPROVED_SELLER]);
      else { res.status(404).end(); return; }
      res.set("Cache-Control", "private, no-store");
      res.type("application/javascript").send(readPortalBundle(portal));
    } catch (error) { next(error); }
  });

  // Only the requested page markup is delivered; privileged views require a live session.
  app.get("/api/v1/ui/views/:view", async (req, res, next) => {
    const view = req.params.view;
    if (!allPageViews.has(view)) { res.status(404).end(); return; }
    res.set("Cache-Control", "private, no-store");
    const deliver = () => res.type("html").send(readPageView(view));
    if (publicPageViews.has(view)) { deliver(); return; }
    await authenticate(req, res, () => {
      try {
        if (view === "view-admin") RbacGuard.assertSuperAdmin(req.user!);
        else if (view === "view-seller") RbacGuard.checkRole(req.user, [UserRole.CUSTOMER, UserRole.SELLER_APPLICANT, UserRole.APPROVED_SELLER]);
        else if (customerPageViews.has(view)) RbacGuard.checkRole(req.user, [UserRole.CUSTOMER]);
        deliver();
      } catch (error) { next(error); }
    });
  });

  // --------------------------------------------------------------------------
  // HEALTH & DISCOVERY
  // --------------------------------------------------------------------------
  app.get("/api/v1/runtime-mode", (_req, res) => {
    res.set("Cache-Control", "no-store").json({
      mode: runtime.mode,
      simulatedCheckout: allowSimulatedCheckout,
    });
  });

  app.get("/api/v1/admin/environments", authenticate, (req, res) => {
    RbacGuard.assertSuperAdmin(req.user!);
    res.set("Cache-Control", "private, no-store").json({
      mode: runtime.mode,
      links: { demo: runtime.demoOrigin, live: runtime.liveOrigin },
      liveCheckout: false,
    });
  });

  app.get("/api/v1/health", (_req: Request, res: Response) => {
    res.status(200).json({
      status: "healthy",
      timestamp: new Date().toISOString(),
      service: "vespera-atelier-api",
    });
  });

  // Liveness is independent from readiness; no internal driver details are disclosed.
  app.get("/api/v1/ready", async (_req, res) => {
    res.set("Cache-Control", "no-store");
    let ready = false;
    try {
      ready = repo.ping ? await repo.ping() : runtime.mode !== "live";
    } catch { ready = false; }
    res.status(ready ? 200 : 503).json({ status: ready ? "ready" : "unavailable" });
  });

  const trendingProviders = verifiedTrendingProviders(process.env.IKIO_TRENDING_LIVE_PROVIDERS);
  const editorialSlugs = [...new Set((process.env.IKIO_EDITORIAL_PICK_SLUGS || "").split(",").map(x => x.trim())
    .filter(x => /^[a-z0-9][a-z0-9-]{0,119}$/.test(x)))].slice(0, discoverySlots);

  let trendingCache: { until: number; result: Promise<string[]> } | undefined;
  app.get("/api/v1/discovery/highlights", async (req, res) => {
    const store = await storefrontFor(req);
    res.set("Cache-Control", "no-store");
    if (store) {
      res.json({ success: true, data: { kind: "arrivals" } });
      return;
    }
    if (runtime.mode === "live" && repo.listTrendingProductIds && trendingProviders.length) {
      const now = Date.now();
      if (!trendingCache || trendingCache.until <= now) {
        const since = new Date(now - discoveryWindowDays * 86_400_000);
        trendingCache = { until: now + 45_000, result: repo.listTrendingProductIds(since, trendingProviders) };
      }
      const ids = await trendingCache.result.catch(() => []);
      if (ids.length) {
        res.json({ success: true, data: { kind: "trending", ids, windowDays: discoveryWindowDays } });
        return;
      }
    }
    res.json({ success: true, data: editorialSlugs.length ? { kind: "editorial", slugs: editorialSlugs } : { kind: "arrivals" } });
  });

  app.get("/api/v1/editorial/video", (_req, res) => {
    const id = process.env.IKIO_EDITORIAL_YOUTUBE_ID?.trim();
    const title = process.env.IKIO_EDITORIAL_VIDEO_TITLE?.trim();
    const category = process.env.IKIO_EDITORIAL_CATEGORY_ID?.trim();
    const video = id && /^[A-Za-z0-9_-]{11}$/.test(id) && title && title.length <= 100
      ? { id, title, category: category && /^[A-Za-z0-9_-]{1,120}$/.test(category) ? category : null }
      : null;
    res.json({ success: true, data: video });
  });

  app.get("/api/v1/categories", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const includeInactive = req.query.includeInactive === "true";
      const categories = await repo.listCategories(includeInactive);
      res.status(200).json({ success: true, data: categories });
    } catch (err) {
      next(err);
    }
  });

  function sanitizePublicProduct<T extends { product: any; variants: any[]; sellerStoreName?: string }>(item: T): T {
    const { costPrice, taxSupportingDocKey, brandAuthorizationDocKey, taxClassificationNotes, ...safeProduct } = item.product;
    const safeVariants = (item.variants || []).map((v: any) => {
      const { costPrice: _, ...safeV } = v;
      return safeV;
    });
    return {
      ...item,
      product: safeProduct,
      variants: safeVariants,
    };
  }

  app.get("/api/v1/storefront-context", async (req, res) => {
    const slug = storefronts.resolve(req.get("host"));
    const seller = slug ? await publicSeller(slug) : null;
    res.set("Cache-Control", "no-store").json({ success: true, data: seller ? { storeName: seller.storeName, ...linkInfo(seller) } : null });
  });

  // Native HTML browsing works even when the browser blocks every script.
  const browseHeaders = (res: Response) => res.set({
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; style-src 'self'; img-src 'self' https:; script-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  });
  app.get("/browse", async (req, res) => {
    browseHeaders(res);
    // Native forms submit empty select values. Drop them before schema validation.
    const raw = Object.fromEntries(Object.entries(req.query).filter(([,value]) => value !== ""));
    const parsed = catalogueQuery.safeParse(raw);
    if (!parsed.success) {
      res.status(400).type("html").send(browsePage("Invalid filters", '<h1>Check your filters</h1><a href="/browse">Return to collections</a>', runtime.mode === "demo"));
      return;
    }
    const scope = await storefrontFor(req);
    const { q, categoryId, sort, minPrice, maxPrice, offset = 0 } = parsed.data;
    const store = scope?.storeSlug ?? scope?.id;
    const rows = await repo.listApprovedProducts({ storefrontSellerId: scope?.id, searchQuery: q, categoryId, sortBy: sort, minPrice, maxPrice });
    const ranked = q && !sort ? await rankCatalogue(q, rows) : rows;
    res.type("html").send(renderBrowse(ranked.slice(offset,offset+24), await repo.listCategories(), { q, categoryId, sort, minPrice, maxPrice, offset, store }, ranked.length, runtime.mode === "demo", scope?.storeName));
  });
  app.get("/browse/product/:slug", async (req, res) => {
    browseHeaders(res);
    const scope = await storefrontFor(req);
    const result = await listingFor(req, String(req.params.slug));
    const store = scope?.storeSlug ?? scope?.id;
    if (!result) {
      res.status(404).type("html").send(browsePage("Product not found", '<h1>Product not found</h1><p>Return to collections using the navigation above.</p>', runtime.mode === "demo", store));
      return;
    }
    const seller = await repo.findSellerProfileById(result.product.sellerId);
    res.type("html").send(renderBrowseProduct({ ...result, sellerStoreName: seller?.storeName }, runtime.mode === "demo", store));
  });

  app.use("/browse", (err: Error, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) { next(err); return; }
    browseHeaders(res);
    const missing = err instanceof ResourceNotFoundError;
    res.status(missing ? 404 : 503).type("html").send(browsePage(
      missing ? "Collection not found" : "Catalogue unavailable",
      missing ? "<h1>Collection not found</h1>" : "<h1>Catalogue temporarily unavailable</h1><p>Please try again later.</p>",
      runtime.mode === "demo"
    ));
  });

  app.get("/api/v1/products", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = catalogueQuery.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({ success: false, error: { code: "INVALID_CATALOGUE_QUERY", message: "Check your search filters and price range." } });
        return;
      }
      const { categoryId, subcategoryId, occasion, fabric, q, minPrice, maxPrice, sort, sellerId, audience, limit, offset } = parsed.data;
      const scope = await storefrontFor(req);
      const products = await repo.listApprovedProducts({
        storefrontSellerId: scope?.id,
        categoryId: categoryId as string | undefined,
        subcategoryId: subcategoryId as string | undefined,
        audience: audience as string | undefined,
        sellerId: sellerId as string | undefined,
        occasion: occasion as string | undefined,
        fabric: fabric as string | undefined,
        searchQuery: q as string | undefined,
        minPrice,
        maxPrice,
        sortBy: sort as "price_asc" | "price_desc" | "newest" | undefined,
      });

      const ranked = typeof q === "string" && q.trim() && !sort ? await rankCatalogue(q, products) : products;
      const start = offset ?? 0;
      const page = limit === undefined && offset === undefined ? ranked : ranked.slice(start, start + (limit ?? 24));
      res.status(200).json({ success: true, count: page.length, total: ranked.length, hasMore: start + page.length < ranked.length, data: page.map(sanitizePublicProduct) });
    } catch (err) {
      next(err);
    }
  });

  // --------------------------------------------------------------------------
  // PUBLIC SELLER & ARTISAN GUILD DIRECTORY
  // --------------------------------------------------------------------------
  app.get("/api/v1/sellers", async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const scoped = await storefrontFor(_req);
      const allSellers = scoped ? [scoped] : await repo.listAllSellers();
      const approved = allSellers
        .filter((s) => s.verificationStatus === VerificationStatus.APPROVED)
        .map((s) => ({
          id: s.id,
          storeName: s.storeName,
          ...linkInfo(s),
          verificationStatus: s.verificationStatus,
          verifiedAt: s.verifiedAt,
          memberSince: s.createdAt,
        }));
      res.status(200).json({ success: true, count: approved.length, data: approved });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/sellers/:id", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const sellerId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const seller = await storefrontFor(req, sellerId);
      if (!seller) throw new ResourceNotFoundError("Storefront not found.");
      const products = await repo.listApprovedProducts({ storefrontSellerId: seller.id });
      res.status(200).json({
        success: true,
        data: {
          seller: {
            id: seller.id,
            storeName: seller.storeName,
            ...linkInfo(seller),
            verificationStatus: seller.verificationStatus,
            verifiedAt: seller.verifiedAt,
            memberSince: seller.createdAt,
          },
          products: products.map(sanitizePublicProduct),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/products/:slug", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const slug = Array.isArray(req.params.slug) ? req.params.slug[0] : req.params.slug;
      const result = await listingFor(req, slug);

      if (!result) {
        res.status(404).json({ success: false, error: { message: "Product not found or not approved." } });
        return;
      }

      const seller = await repo.findSellerProfileById(result.product.sellerId);
      const sizeChart=(await repo.sizeCharts.read(result.product.id)).rows.filter(row=>
        result.variants.some(v=>v.sizeName.trim()===row.size));
      const sanitized = sanitizePublicProduct({
        product: result.product,
        variants: result.variants,
        sellerStoreName: seller?.storeName || "Unknown seller",
        sellerStorefrontPath: seller ? linkInfo(seller).storefrontPath : null,
      });
      res.status(200).json({
        success: true,
        data: {...sanitized,sizeChart,transit:transit.get(result.product.sellerId)??
          (filledDemo?{"847211":[1,2],"110001":[3,5],"400001":[4,6],"560001":[4,7]}:undefined),
          ...(filledDemo?{sampleFit:true}:{})},
      });
    } catch (err) {
      next(err);
    }
  });

  const inquiryText = z.string().trim().min(5).max(500);
  const inquiryOffset = z.coerce.number().int().min(0).max(100000).default(0);
  const publicText = inquiryText.refine(text=>!/@|https?:|www\.|(?:\d[\s()+-]*){8}/i.test(text));
  const inquiryReview = z.discriminatedUnion("status",[
    z.strictObject({status:z.literal("PUBLISHED"), publicQuestion:publicText,answer:publicText}),
    z.strictObject({status:z.literal("DECLINED")}),
    z.strictObject({status:z.literal("CLEAR_ERASURE")}),
    z.strictObject({status:z.literal("REVIEWING")}),
  ]);
  app.get("/api/v1/products/:slug/questions", async(req,res)=>{
    const listing=await listingFor(req,String(req.params.slug));
    if(!listing)throw new ResourceNotFoundError("Product not found.");
    const page=inquiryOffset.safeParse(req.query.offset);
    if(!page.success){res.status(400).json({success:false});return;}
    const rows=await repo.inquiries.list({productId:listing.product.id,status:"PUBLISHED"},page.data);
    res.set("Cache-Control","private, no-store");
    const video=await repo.videos.read(listing.product.id);
    let videoId=video?.status==="APPROVED"&&video.sellerId===listing.product.sellerId?video.videoId:null;
    // A moderated record always takes precedence, including revocation.
    if(!video)try {
      const ids=JSON.parse(process.env.IKIO_PRODUCT_VIDEOS_JSON || "{}");
      const id=ids[listing.product.slug];
      if(typeof id==="string" && /^[A-Za-z0-9_-]{11}$/.test(id)) videoId=id;
    } catch { /* Invalid optional video configuration must not hide questions. */ }
    res.json({success:true,videoId,...(filledDemo&&!video&&!videoId?{sampleReel:true}:{}),hasMore:rows.length>20,
      data:rows.slice(0,20).map(({publicQuestion,answer})=>({question:publicQuestion,answer}))});
  });

  app.post("/api/v1/products/:slug/questions", authenticate, async(req,res)=>{
    RbacGuard.checkRole(req.user,[UserRole.CUSTOMER]);
    const input=z.strictObject({message:inquiryText}).safeParse(req.body);
    if(!input.success){res.status(400).json({success:false});return;}
    const listing=await listingFor(req,String(req.params.slug));
    if(!listing)throw new ResourceNotFoundError("Product not found.");
    const row=await repo.inquiries.submit({buyerId:req.user!.userId,productId:listing.product.id,
      title:listing.product.title,message:input.data.message});
    res.status(row?201:409).json({success:!!row});
  });

  const deletionAllowed=process.env.IKIO_EMPTY_ACCOUNT_ERASURE==="enabled";
  app.post("/api/v1/customer/inquiries/:id/erase",authenticate,authAttemptGuard("customer"),async(req,res)=>{
    RbacGuard.checkRole(req.user,[UserRole.CUSTOMER]);
    const input=z.strictObject({confirm:z.literal("DELETE"),password:z.string().min(1).max(72)
      .refine(value=>Buffer.byteLength(value)<=72)}).safeParse(req.body);
    if(!deletionAllowed||!input.success){res.status(400).json({success:false});return;}
    const buyer=req.user!.userId,id=String(req.params.id);
    const user=await repo.findUserById(buyer);
    if(!user?.isActive||user.isMfaEnabled||!await PasswordService.verify(input.data.password,user.passwordHash)){
      res.status(403).json({success:false});return;
    }
    const audit=AuditLogger.createSecurityEvent({actorId:null,actorRole:UserRole.CUSTOMER,
      action:"EMPTY_ACCOUNT_ERASED",targetType:"BuyerInquiry",targetId:id,clientIp:req.ip,details:{}});
    const ok=await repo.eraseEmptyAccount(buyer,id,user.passwordHash,audit);
    res.status(ok?200:409).json({success:ok});
  });

  app.post("/api/v1/customer/deletion-request", authenticate, async(req,res)=>{
    RbacGuard.checkRole(req.user,[UserRole.CUSTOMER]);
    if(!z.strictObject({confirm:z.literal(true)}).safeParse(req.body).success){
      res.status(400).json({success:false});return;
    }
    const row=await repo.inquiries.submit({buyerId:req.user!.userId,productId:null,
      title:"Account deletion request",message:"Request for account and personal data deletion."});
    res.status(row?201:409).json({success:!!row});
  });

  app.get("/api/v1/customer/inquiries", authenticate, async(req,res)=>{
    RbacGuard.checkRole(req.user,[UserRole.CUSTOMER]);
    const page=inquiryOffset.safeParse(req.query.offset);
    if(!page.success){res.status(400).json({success:false});return;}
    const rows=await repo.inquiries.list({buyerId:req.user!.userId},page.data);
    res.set("Cache-Control","private, no-store").json({success:true,hasMore:rows.length>20,
      data:rows.slice(0,20).map(({id,title,message,status,answer,clearedAt,createdAt})=>({id,title,message,status,
        ...(deletionAllowed&&clearedAt&&status==="REVIEWING"?{
          canErase:createdAt.getTime()+graceMs<=Date.now(),eligibleAfter:new Date(createdAt.getTime()+graceMs)
        }:{}),answer:status==="PUBLISHED"?answer:null}))});
  });

  app.delete("/api/v1/customer/inquiries/:id", authenticate, async(req,res)=>{
    RbacGuard.checkRole(req.user,[UserRole.CUSTOMER]);
    const ok=await repo.inquiries.decide(String(req.params.id),req.user!.userId,{status:"WITHDRAWN"});
    res.status(ok?200:404).json({success:ok});
  });

  app.get("/api/v1/admin/inquiries", authenticate, async(req,res)=>{
    RbacGuard.assertSuperAdmin(req.user!);
    const page=z.object({status:z.enum(["OPEN","PUBLISHED","REVIEWING"]).default("OPEN"),offset:inquiryOffset}).safeParse(req.query);
    if(!page.success){res.status(400).json({success:false});return;}
    const rows=await repo.inquiries.list({status:page.data.status},page.data.offset);
    res.set("Cache-Control","private, no-store").json({success:true,hasMore:rows.length>20,
      data:rows.slice(0,20).map(({id,title,message,status,productId,buyerId,publicQuestion,answer,clearedAt})=>
        ({id,title,message,status,productId,publicQuestion,answer,...(!productId?{buyerId,...(deletionAllowed?{erasureCleared:!!clearedAt}:{})}:{})}))});
  });

  app.patch("/api/v1/admin/inquiries/:id", authenticate, async(req,res)=>{
    RbacGuard.assertSuperAdmin(req.user!);
    const input=inquiryReview.safeParse(req.body);
    if(!input.success){res.status(400).json({success:false});return;}
    const id=String(req.params.id);
    const ok=input.data.status==="CLEAR_ERASURE"?
      deletionAllowed&&await repo.inquiries.clearForRemoval(id,req.user!.userId):
      await repo.inquiries.decide(id,req.user!.userId,input.data);
    if(ok)await auditLogger.logSecurityEvent({actorId:req.user!.userId,actorRole:req.user!.role,
      targetType:"BuyerInquiry",targetId:id,action:"INQUIRY_REVIEWED",clientIp:req.ip,details:{status:input.data.status}});
    res.status(ok?200:409).json({success:ok});
  });

  app.get("/api/v1/products/:slug/reviews", optionalAuthenticate, async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const listing = await listingFor(req, String(req.params.slug));
    if (!listing) throw new ResourceNotFoundError("Product not found.");
    const productId = listing.product.id;
    const data = await repo.getPublishedReviews(productId);
    let viewer: "GUEST" | "ELIGIBLE" | "UNAVAILABLE" | "PENDING" | "APPROVED" | "REJECTED" = "GUEST";
    if (req.user) {
      viewer = "UNAVAILABLE";
      if (req.user.role === UserRole.CUSTOMER) {
        const status = await repo.findCustomerReview(productId, req.user.userId);
        if (status) viewer = status;
        else if (await repo.findReviewPurchase(productId, req.user.userId)) viewer = "ELIGIBLE";
      }
    }
    res.json({ success: true, data: { ...data, viewer } });
  });

  app.post("/api/v1/products/:slug/reviews", authenticate, async (req, res) => {
    RbacGuard.checkRole(req.user, [UserRole.CUSTOMER]);
    const input = productReview.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ success: false, error: { message: "Choose 1–5 stars, enter a short title, and write 20–800 characters." } });
      return;
    }
    const listing = await listingFor(req, String(req.params.slug));
    if (!listing) throw new ResourceNotFoundError("Product not found.");
    const customerId = req.user!.userId;
    const productId = listing.product.id;
    const purchase = await repo.findReviewPurchase(productId, customerId);
    if (!purchase) {
      res.status(403).json({ success: false, error: { message: "You can review this item after delivery." } });
      return;
    }
    const reviewId = await repo.createProductReview(productId, customerId, purchase, input.data);
    if (!reviewId) {
      res.status(409).json({ success: false, error: { message: "You already reviewed this item." } });
      return;
    }
    res.status(201).json({ success: true, data: { status: "PENDING" } });
  });

  app.get("/api/v1/admin/reviews", authenticate, async (req, res) => {
    RbacGuard.assertSuperAdmin(req.user!);
    res.set("Cache-Control", "private, no-store");
    const filter = reviewQueueFilter.safeParse(req.query);
    if (!filter.success) {
      res.status(400).json({ success: false, error: { message: "Choose a valid review status or page." } });
      return;
    }
    const reviews = await repo.listReviewsForModeration(filter.data.status, filter.data.offset);
    res.json({ success: true, data: reviews.slice(0, reviewPageSize), hasMore: reviews.length > reviewPageSize });
  });

  app.patch("/api/v1/admin/reviews/:id", authenticate, async (req, res) => {
    RbacGuard.assertSuperAdmin(req.user!);
    const input = reviewModeration.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ success: false, error: { message: "Choose Publish or Decline." } });
      return;
    }
    const id = String(req.params.id);
    const { decision } = input.data;
    if (!await repo.moderateProductReview(id, decision)) {
      res.status(409).json({ success: false, error: { message: "This review is no longer available for that action." } });
      return;
    }
    await auditLogger.logSecurityEvent({
      actorId: req.user!.userId, actorRole: req.user!.role, action: "PRODUCT_REVIEW_MODERATED",
      targetType: "ProductReview", targetId: id, clientIp: req.ip, details: { decision },
    });
    res.json({ success: true });
  });

  // --------------------------------------------------------------------------
  // CART REPRICING
  // --------------------------------------------------------------------------
  // This offer is restricted to the isolated memory checkout. No production promotion is implied.
  const demoCoupon = allowSimulatedCheckout && repo instanceof FoundationRepository ? "IKIODEMO" : null;
  const activeOffer=shippingOffer();
  const couponValid=(value:unknown,offer?:string)=>value===undefined||value===offer||!!demoCoupon&&value===demoCoupon;

  app.post("/api/v1/cart/reprice", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = cartItems.safeParse(req.body?.items);
      if (!parsed.success) {
        res.status(400).json({ success: false, error: { code: "INVALID_CART_ITEMS", message: "Provide up to 100 cart lines with valid variant IDs and positive whole quantities." } });
        return;
      }

      const scope = await storefrontFor(req, req.body.storefront ?? req.query.store);
      const offer=activeOffer();
      if(!couponValid(req.body.coupon,offer)){
        res.status(400).json({success:false,error:{message:"Invalid or unavailable offer."}});
        return;
      }
      const repriced=req.body.coupon ? await repo.repriceCart(parsed.data,scope?.id,true) : await repo.repriceCart(parsed.data,scope?.id);
      res.status(200).json({ success: true, data: {...repriced,shippingOffer:offer,...(demoCoupon?{demoCoupon}:{})} });
    } catch (err) {
      next(err);
    }
  });

  // --------------------------------------------------------------------------
  // AUTHENTICATION
  // --------------------------------------------------------------------------
  app.post("/api/v1/auth/customer/register", authAttemptGuard("register"), async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = registrationInput.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ success: false, error: { message: "Email and password are required." } });
        return;
      }

      const {email,password,phone} = parsed.data;
      const existing = await repo.findUserByEmail(email);
      if (existing) {
        res.status(409).json({ success: false, error: { message: "Account with this email already exists." } });
        return;
      }

      const val = PasswordService.validateComplexity(password, false);
      if (!val.valid) {
        res.status(400).json({ success: false, error: { message: val.message } });
        return;
      }

      const passwordHash = await PasswordService.hash(password);
      const user = await repo.createUser({
        id: crypto.randomUUID(),
        email: email.toLowerCase(),
        phone: phone || null,
        passwordHash,
        role: UserRole.CUSTOMER,
        isActive: true,
        isMfaEnabled: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      res.status(201).json({
        success: true,
        data: { userId: user.id, email: user.email, role: user.role },
        meta: { requestId: req.requestId },
      });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/v1/auth/customer/login", authAttemptGuard("customer"), async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = loginInput.safeParse(req.body);
      if (!parsed.success) { res.status(400).json({success:false,error:{message:"Invalid sign-in fields."}}); return; }
      const {email,password} = parsed.data;
      const user = await repo.findUserByEmail(email);

      if (
        !user?.isActive ||
        ![UserRole.CUSTOMER, UserRole.SELLER_APPLICANT, UserRole.APPROVED_SELLER].includes(user.role) ||
        !(await PasswordService.verify(password || "", user.passwordHash))
      ) {
        await auditLogger.logSecurityEvent({
          actorId: null,
          actorRole: "ANONYMOUS",
          action: "LOGIN_FAILED",
          targetType: "User",
          targetId: null,
          clientIp: req.ip,
          details: { emailAttempt: email },
        });

        res.status(401).json({ success: false, error: { message: "Invalid email or password." } });
        return;
      }

      const sessionId = crypto.randomUUID();
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

      await repo.createSession({
        id: sessionId,
        userId: user.id,
        tokenHash: TokenService.hashToken(sessionId),
        expiresAt,
        ipHash: AuditLogger.hashIp(req.ip),
        userAgent: req.headers["user-agent"] || null,
        createdAt: new Date(),
      });

      const sellerProfile = await repo.findSellerProfileByUserId(user.id);

      const accessToken = tokenService.signAccessToken({
        userId: user.id,
        email: user.email,
        role: user.role,
        sessionId,
        sellerId: sellerProfile?.id || null,
      });

      res.status(200).json({
        success: true,
        data: {
          accessToken,
          expiresIn: "15m",
          user: { id: user.id, email: user.email, role: user.role, sellerId: sellerProfile?.id || null },
        },
        meta: { requestId: req.requestId },
      });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/v1/auth/admin/login", authAttemptGuard("admin"), async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = loginInput.safeParse(req.body);
      if (!parsed.success) { res.status(400).json({success:false,error:{message:"Invalid sign-in fields."}}); return; }
      const {email,password,totpCode} = parsed.data;
      const user = await repo.findUserByEmail(email);

      if (!user?.isActive || user.role !== UserRole.SUPER_ADMIN || !(await PasswordService.verify(password || "", user.passwordHash))) {
        await auditLogger.logSecurityEvent({
          actorId: null,
          actorRole: "ANONYMOUS",
          action: "ADMIN_LOGIN_FAILED",
          targetType: "User",
          targetId: user?.id || null,
          clientIp: req.ip,
          details: { emailAttempt: email },
        });

        res.status(401).json({ success: false, error: { message: "Invalid admin credentials." } });
        return;
      }

      if (!user.isMfaEnabled || !user.mfaSecret) {
        res.status(401).json({ success: false, error: { message: "MFA is mandatory and not configured for this administrative account." } });
        return;
      }

      const isTotpValid = typeof totpCode === "string" && MfaService.verifyTotp(totpCode, user.mfaSecret);

      if (!isTotpValid) {
        await auditLogger.logSecurityEvent({
          actorId: user.id,
          actorRole: UserRole.SUPER_ADMIN,
          action: "ADMIN_MFA_CHALLENGE_FAILED",
          targetType: "User",
          targetId: user.id,
          clientIp: req.ip,
        });

        res.status(401).json({ success: false, error: { message: "Invalid MFA verification code." } });
        return;
      }

      const sessionId = crypto.randomUUID();
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

      await repo.createSession({
        id: sessionId,
        userId: user.id,
        tokenHash: TokenService.hashToken(sessionId),
        expiresAt,
        ipHash: AuditLogger.hashIp(req.ip),
        userAgent: req.headers["user-agent"] || null,
        createdAt: new Date(),
      });

      const accessToken = tokenService.signAccessToken({
        userId: user.id,
        email: user.email,
        role: user.role,
        sessionId,
      });

      res.status(200).json({
        success: true,
        data: {
          accessToken,
          expiresIn: "15m",
          user: { id: user.id, email: user.email, role: user.role },
        },
        meta: { requestId: req.requestId },
      });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/v1/auth/logout", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (req.user) {
        await sessionManager.revokeSession(req.user.sessionId);
      }
      res.status(200).json({ success: true, message: "Session successfully logged out and revoked." });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/v1/auth/logout-all", authenticate, async (req, res) => {
    await sessionManager.revokeAllUserSessions(req.user!.userId);
    res.json({success:true,message:"All sessions revoked."});
  });

  // --------------------------------------------------------------------------
  // CUSTOMER PROFILE & ORDERS
  // --------------------------------------------------------------------------
  const savedRoute = "/api/v1/customer/saved";
  app.get(savedRoute, authenticate, async (req,res) => {
    RbacGuard.checkRole(req.user,[UserRole.CUSTOMER]);
    const userId = req.user!.userId;
    const [address,products] = await Promise.all([repo.deliveryAddress(userId),repo.savedProducts(userId)]);
    res.set("Cache-Control","private, no-store").json({success:true,data:{address,products}});
  });
  app.put(savedRoute, authenticate, async (req,res) => {
    RbacGuard.checkRole(req.user,[UserRole.CUSTOMER]);
    const userId = req.user!.userId;
    const input = z.union([
      z.object({address:checkoutAddress.strict().extend({phone:z.string().regex(/^[0-9]{10}$/)}).nullable()}).strict(),
      z.object({products:z.array(z.string().min(1).max(120)).max(200)}).strict()
    ]).safeParse(req.body);
    if (!input.success) {
      res.status(400).json({success:false,error:{message:"Check your saved details."}});
      return;
    }
    if ("address" in input.data) await repo.saveDeliveryAddress(userId,input.data.address);
    else {
      const ids = [...new Set(input.data.products)];
      const visible = new Set((await repo.listApprovedProducts({})).map(x=>x.product.id));
      if(ids.some(id=>!visible.has(id))) {
        res.status(409).json({success:false,error:{message:"Only available marketplace items can be backed up."}});
        return;
      }
      await repo.replaceSavedProducts(userId,ids);
    }
    res.set("Cache-Control","private, no-store").json({success:true});
  });

  app.get("/api/v1/customer/wishlist",authenticate,async(req,res)=>{
    RbacGuard.checkRole(req.user,[UserRole.CUSTOMER]);
    res.set("Cache-Control","private, no-store").json({success:true,data:await repo.savedProducts(req.user!.userId)});
  });
  app.patch("/api/v1/customer/wishlist",authenticate,async(req,res)=>{
    RbacGuard.checkRole(req.user,[UserRole.CUSTOMER]);
    const parsed=z.strictObject({productId:z.string().min(1).max(120),saved:z.boolean()}).safeParse(req.body);
    if(!parsed.success){res.status(400).json({success:false});return;}
    const {productId,saved}=parsed.data;
    if(saved){
      const scope=await storefrontFor(req);
      const listings=await repo.listApprovedProducts({storefrontSellerId:scope?.id});
      if(!listings.some(item=>item.product.id===productId))throw new ResourceNotFoundError("Unavailable product");
    }
    const ok=await repo.changeSavedProduct(req.user!.userId,productId,saved);
    res.set("Cache-Control","private, no-store").status(ok?200:409).json({success:ok});
  });

  app.get("/api/v1/customer/profile", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.checkRole(req.user, [UserRole.CUSTOMER, UserRole.APPROVED_SELLER, UserRole.SUPER_ADMIN]);
      const user = await repo.findUserById(req.user!.userId);
      if (!user) {
        res.status(404).json({ success: false, error: { message: "Customer profile not found." } });
        return;
      }

      res.status(200).json({
        success: true,
        data: { id: user.id, email: user.email, role: user.role, ...(await repo.getCustomerProfileDetails(user.id)) },
      });
    } catch (err) {
      next(err);
    }
  });

  app.put("/api/v1/customer/profile", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.checkRole(req.user, [UserRole.CUSTOMER]);
      MassAssignmentGuard.assertNoPrivilegedFields(req.body);
      const sanitized = MassAssignmentGuard.sanitizeCustomerProfile(req.body);

      const saved=await repo.updateCustomerProfile(req.user!.userId,sanitized);
      res.set("Cache-Control","private, no-store").status(200).json({ success: true, message: "Profile updated successfully.", data: saved });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/checkout/availability", (_req, res) => {
    res.json({ demo: allowSimulatedCheckout });
  });

  app.post("/api/v1/checkout/create-order", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.checkRole(req.user, [UserRole.CUSTOMER, UserRole.APPROVED_SELLER, UserRole.SUPER_ADMIN]);
      const { items, shippingAddress, paymentMethod } = req.body ?? {};
      const parsedItems = cartItems.safeParse(items);
      const address = checkoutAddress.safeParse(shippingAddress);
      if (!parsedItems.success || parsedItems.data.length === 0) {
        res.status(400).json({ success: false, error: { code: "INVALID_CART_ITEMS", message: "Provide 1 to 100 cart lines with valid variant IDs and positive whole quantities." } });
        return;
      }

      if (!address.success) {
        res.status(400).json({ success: false, error: { message: "Add items and provide a complete Indian delivery address." } });
        return;
      }

      if (!allowSimulatedCheckout) {
        res.status(503).json({ success: false, error: { message: "Checkout is unavailable while live payments are being integrated." } });
        return;
      }

      const isPaytm = paymentMethod === "PAYTM" || paymentMethod === "ONLINE_PAYTM";
      if (paymentMethod !== undefined && paymentMethod !== "DEMO" && !isPaytm) {
        res.status(400).json({ success: false, error: { message: "Unsupported payment method." } });
        return;
      }
      if (isPaytm && !paytmProvider.isConfigured()) {
        res.status(400).json({ success: false, error: { message: "Paytm Payment Gateway is not configured." } });
        return;
      }
      const initialStatus = isPaytm ? OrderPaymentStatus.PENDING : OrderPaymentStatus.PAID;

      const scope = await storefrontFor(req, req.body.storefront ?? req.query.store);
      const demoShippingCoupon=!!demoCoupon&&req.body.coupon===demoCoupon;
      const offerCode=demoShippingCoupon?undefined:req.body.coupon;
      const key = req.get("Idempotency-Key");
      if (key !== undefined && (isPaytm || !z.string().uuid().safeParse(key).success)) {
        res.status(400).json({success:false,error:{message:"Use a UUID retry key for demo orders only."}});
        return;
      }
      const idempotencyKey = key ? "demo:" + key.toLowerCase() : undefined;
      const buyer = req.user!.userId;
      const previous = idempotencyKey && await repo.findOrderByIdempotencyKey?.(idempotencyKey, buyer);
      if(!previous&&(!couponValid(req.body.coupon,activeOffer())||(demoShippingCoupon&&isPaytm))){
        res.status(400).json({success:false,error:{message:"Invalid or unavailable offer."}});
        return;
      }
      const order = previous || await repo.createCustomerOrder(
        req.user!.userId,
        req.user!.email,
        parsedItems.data,
        address.data,
        initialStatus,
        { paymentMethod: isPaytm ? "PAYTM" : "DEMO", storefrontSellerId: scope?.id, idempotencyKey, demoShippingCoupon, shippingOffer:offerCode }
      );

      if (idempotencyKey) {
        const lines = (items: {variantId:string;quantity:number}[]) => {
          const totals = new Map<string,number>();
          for (const line of items) totals.set(line.variantId,(totals.get(line.variantId) ?? 0)+line.quantity);
          return JSON.stringify([...totals].sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0));
        };
        if (order.shippingOffer!==offerCode || !!order.demoShippingCoupon !== demoShippingCoupon || order.customerId !== buyer || (order.storeSellerId ?? null) !== (scope?.id ?? null)
          || Object.entries(address.data).some(([k,v]) => order.shippingAddress[k as keyof typeof address.data] !== v)
          || lines(order.subOrders.flatMap(part => part.items)) !== lines(parsedItems.data)) {
          res.status(409).json({success:false,error:{message:"This checkout key was already used with different order details."}});
          return;
        }
        res.set("Cache-Control","private, no-store");
        if (previous) {
          res.status(200).json({success:true,data:customerOrder(order),payment:null});
          return;
        }
      }

      let paymentDetails: any = null;
      if (isPaytm) {
        try {
          paymentDetails = await paytmProvider.initiatePayment(order);
        } catch (error) {
          await repo.failOrderPayment(order.id, "Payment initiation failed");
          throw error;
        }
      }

      await auditLogger.logSecurityEvent({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: "ORDER_CREATED",
        targetType: "CustomerOrder",
        targetId: order.id,
        clientIp: req.ip,
        details: {
          orderNumber: order.orderNumber,
          totalAmount: order.totalAmount,
          subOrderCount: order.subOrders.length,
          paymentMethod: paymentMethod || "DIRECT",
        },
      });

      res.status(201).json({ success: true, data: customerOrder(order), payment: paymentDetails });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/customer/orders", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.checkRole(req.user, [UserRole.CUSTOMER, UserRole.APPROVED_SELLER, UserRole.SUPER_ADMIN]);
      const paging=z.object({offset:z.coerce.number().int().min(0).max(100000).optional(),limit:z.coerce.number().int().min(1).max(50).optional()}).safeParse(req.query);
      if(!paging.success){res.status(400).json({success:false,error:{message:"Invalid order page."}});return;}
      const bounded=paging.data.limit!==undefined||paging.data.offset!==undefined;
      const limit=paging.data.limit??20,offset=paging.data.offset??0;
      const orders=await repo.listCustomerOrders(req.user!.userId,bounded?{offset,limit:limit+1}:undefined);
      res.set("Cache-Control","private, no-store").json({success:true,data:(bounded?orders.slice(0,limit):orders).map(customerOrder),hasMore:bounded&&orders.length>limit});
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/customer/orders/:id", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const orderId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const order = await repo.findCustomerOrderById(orderId);

      if (!order) {
        res.status(404).json({ success: false, error: { message: "Order not found." } });
        return;
      }

      // Customer endpoints never grant access to another customer through an admin role.
      if(order.customerId!==req.user!.userId)throw new ResourceNotFoundError("Order not found.");

      res.set("Cache-Control", "private, no-store");
      const returnableQuantities: Record<string, number> = {};
      const delivered = order.subOrders.filter(part => part.status === FulfilmentStatus.DELIVERED);
      if (req.user!.role === UserRole.CUSTOMER && order.paymentStatus === OrderPaymentStatus.PAID && delivered.length) {
        const requested = await repo.listRequestedReturnQuantities(order.id);
        for (const part of delivered) {
          for (const item of part.items) {
            returnableQuantities[item.id] = Math.max(0, item.quantity - (requested[item.id] ?? 0));
          }
        }
      }
      res.status(200).json({ success: true, data: { ...customerOrder(order), returnableQuantities } });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/customer/returns", authenticate, async (req, res) => {
    RbacGuard.checkRole(req.user, [UserRole.CUSTOMER]);
    res.set("Cache-Control", "private, no-store");
    const paging = returnPaging.safeParse(req.query);
    if (!paging.success) {
      res.status(400).json({ success: false, error: { message: "Choose a valid page." } });
      return;
    }
    const rows = await repo.listOrderReturns({ customerId: req.user!.userId }, paging.data.offset);
    res.json({ success: true, data: rows.slice(0, returnPageSize), hasMore: rows.length > returnPageSize });
  });

  app.post("/api/v1/customer/orders/:id/returns", authenticate, async (req, res) => {
    RbacGuard.checkRole(req.user, [UserRole.CUSTOMER]);
    const input = returnSubmission.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ success: false, error: { message: "Choose a quantity and reason. Keep details under 600 characters." } });
      return;
    }
    const result = await repo.requestOrderReturn(req.user!.userId, String(req.params.id), input.data);
    if (result === "NOT_FOUND") throw new ResourceNotFoundError("Order item not found.");
    if (result === "NOT_DELIVERED") {
      res.status(409).json({ success: false, error: { message: "You can request a return after your paid item is delivered." } });
      return;
    }
    if (result === "QUANTITY_UNAVAILABLE") {
      res.status(409).json({ success: false, error: { message: "That quantity is unavailable for return. Check your existing requests and reload the order for the latest quantities." } });
      return;
    }
    res.status(201).json({ success: true, data: { status: "REQUESTED" } });
  });

  app.get("/api/v1/admin/returns", authenticate, async (req, res) => {
    RbacGuard.assertSuperAdmin(req.user!);
    res.set("Cache-Control", "private, no-store");
    const filter = returnQueueFilter.safeParse(req.query);
    if (!filter.success) {
      res.status(400).json({ success: false, error: { message: "Choose a valid return status or page." } });
      return;
    }
    const { status, offset } = filter.data;
    const rows = await repo.listOrderReturns({ status: status === "ALL" ? undefined : status }, offset);
    res.json({ success: true, exchangeEnabled:manualExchanges||allowSimulatedCheckout, data: rows.slice(0, returnPageSize), hasMore: rows.length > returnPageSize });
  });

  const exchangeStep=z.discriminatedUnion("stage",[
    z.strictObject({stage:z.literal("INSPECTED")}),
    z.strictObject({stage:z.literal("FAILED"),response:z.string().trim().min(1).max(600)}),
    z.strictObject({stage:z.literal("DISPATCHED"),sku:z.string().trim().min(1).max(120),
      tracking:z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{2,79}$/)}),
    z.strictObject({stage:z.literal("DELIVERED")}),
  ]);
  const manualExchanges=process.env.IKIO_MANUAL_EXCHANGES==="enabled";
  app.patch("/api/v1/admin/returns/:id/exchange",authenticate,async(req,res)=>{
    RbacGuard.assertSuperAdmin(req.user!);
    if(!manualExchanges&&!allowSimulatedCheckout){
      res.status(403).json({success:false,error:{message:"Manual exchanges are disabled."}});return;
    }
    const input=exchangeStep.safeParse(req.body);
    if(!input.success){
      res.status(400).json({success:false,error:{message:"Check the exchange details."}});return;
    }
    const id=String(req.params.id);
    const audit=AuditLogger.createSecurityEvent({
      actorId:req.user!.userId,actorRole:req.user!.role,action:"EXCHANGE_UPDATED",
      targetType:"ReturnRequest",targetId:id,clientIp:req.ip,details:{stage:input.data.stage},
    });
    if(!await repo.advanceExchange(id,input.data,audit,!manualExchanges)){
      res.status(409).json({success:false,error:{message:"Refresh the request. Check eligibility, matching price, SKU and stock."}});return;
    }
    res.json({success:true});
  });

  app.patch("/api/v1/admin/returns/:id", authenticate, async (req, res) => {
    RbacGuard.assertSuperAdmin(req.user!);
    const input = returnDecision.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ success: false, error: { message: "Choose a decision and explain any decline in 600 characters or fewer." } });
      return;
    }
    const id = String(req.params.id);
    const audit = AuditLogger.createSecurityEvent({
      actorId: req.user!.userId, actorRole: req.user!.role, action: "RETURN_REQUEST_DECIDED",
      targetType: "ReturnRequest", targetId: id, clientIp: req.ip, details: { decision: input.data.decision },
    });
    if (!await repo.resolveOrderReturn(id, input.data, audit)) {
      res.status(409).json({ success: false, error: { message: "This request has already been reviewed or is unavailable." } });
      return;
    }
    res.json({ success: true });
  });

  // --------------------------------------------------------------------------
  // SELLER PORTAL & FULFILMENT
  // --------------------------------------------------------------------------
  app.post("/api/v1/seller/onboard", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.checkRole(req.user, [UserRole.CUSTOMER]);
      MassAssignmentGuard.assertNoPrivilegedFields(req.body);
      const sanitized = MassAssignmentGuard.sanitizeSellerOnboarding(req.body);

      const existingProfile = await repo.findSellerProfileByUserId(req.user!.userId);
      if (existingProfile) {
        res.status(409).json({ success: false, error: { message: "Seller application already exists for this account." } });
        return;
      }

      if (sanitized.storeSlug && await repo.findSellerProfileByStoreSlug(sanitized.storeSlug)) {
        res.status(409).json({ success: false, error: { message: "That shop address is already in use." } });
        return;
      }
      const profile = await repo.createSellerProfile({
        id: crypto.randomUUID(),
        userId: req.user!.userId,
        storeName: sanitized.storeName,
        storeSlug: sanitized.storeSlug,
        businessGstin: sanitized.businessGstin || null,
        businessPan: sanitized.businessPan || null,
        registeredAddress: sanitized.registeredAddress,
        verificationStatus: VerificationStatus.SUBMITTED,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      // Update user role to applicant
      await repo.updateUserRole(req.user!.userId, UserRole.SELLER_APPLICANT);

      await auditLogger.logSecurityEvent({
        actorId: req.user!.userId,
        actorRole: UserRole.SELLER_APPLICANT,
        action: "SELLER_APPLICATION_SUBMITTED",
        targetType: "SellerProfile",
        targetId: profile.id,
        clientIp: req.ip,
        details: { storeName: profile.storeName },
      });

      res.status(201).json({ success: true, data: profile });
    } catch (err) {
      next(err);
    }
  });

  // An invitation grants aggregate visibility only. Never elevate the account role.
  async function staffOwner(req: Request) {
    RbacGuard.checkRole(req.user, [UserRole.APPROVED_SELLER]);
    const seller = await repo.findSellerProfileByUserId(req.user!.userId);
    if (seller?.verificationStatus !== VerificationStatus.APPROVED) throw new ResourceNotFoundError("Store unavailable.");
    return seller;
  }
  app.get("/api/v1/seller/staff", authenticate, async (req,res) => {
    const seller = await staffOwner(req);
    res.json({success:true,data:await repo.staffFor({sellerId:seller.id})});
  });
  app.post("/api/v1/seller/staff", authenticate, async (req,res) => {
    const seller = await staffOwner(req);
    const input = z.object({memberId:z.string().trim().min(1).max(128)}).strict().safeParse(req.body);
    if (!input.success) { res.status(400).json({success:false}); return; }
    const member = await repo.findUserById(input.data.memberId);
    if (!member?.isActive || member.role !== UserRole.CUSTOMER || member.id === seller.userId)
      throw new ResourceNotFoundError("Account unavailable.");
    const row = {id:crypto.randomUUID(),sellerId:seller.id,memberId:member.id,accepted:false};
    if (!await repo.inviteStaff(row)) { res.status(409).json({success:false}); return; }
    res.status(201).json({success:true,data:row});
  });
  app.delete("/api/v1/seller/staff/:id", authenticate, async (req,res) => {
    const seller = await staffOwner(req);
    if (!await repo.removeStaff(String(req.params.id),{sellerId:seller.id}))
      throw new ResourceNotFoundError("Invitation unavailable.");
    res.json({success:true});
  });
  app.get("/api/v1/customer/staff", authenticate, async (req,res) => {
    RbacGuard.checkRole(req.user,[UserRole.CUSTOMER]);
    const rows = await repo.staffFor({memberId:req.user!.userId});
    const data = await Promise.all(rows.map(async row => {
      const seller = await repo.findSellerProfileById(row.sellerId);
      return {id:row.id,accepted:row.accepted,storeName:seller?.storeName,
        available:seller?.verificationStatus === VerificationStatus.APPROVED};
    }));
    res.json({success:true,data});
  });
  app.post("/api/v1/customer/staff/:id/accept", authenticate, async (req,res) => {
    RbacGuard.checkRole(req.user,[UserRole.CUSTOMER]);
    if (!await repo.acceptStaff(String(req.params.id),req.user!.userId))
      throw new ResourceNotFoundError("Invitation unavailable.");
    res.json({success:true});
  });
  app.delete("/api/v1/customer/staff/:id", authenticate, async (req,res) => {
    RbacGuard.checkRole(req.user,[UserRole.CUSTOMER]);
    if (!await repo.removeStaff(String(req.params.id),{memberId:req.user!.userId}))
      throw new ResourceNotFoundError("Invitation unavailable.");
    res.json({success:true});
  });
  app.get("/api/v1/customer/staff/:id/summary", authenticate, async (req,res) => {
    RbacGuard.checkRole(req.user,[UserRole.CUSTOMER]);
    const memberId = req.user!.userId;
    const access = (await repo.staffFor({memberId})).find(row=>row.id===req.params.id && row.accepted);
    if (!access) throw new ResourceNotFoundError("Access unavailable.");
    const seller = await repo.findSellerProfileById(access.sellerId);
    if (seller?.verificationStatus !== VerificationStatus.APPROVED) throw new ResourceNotFoundError("Store unavailable.");
    const [orders,products] = await Promise.all([repo.listSellerSubOrders(seller.id),repo.listSellerProducts(seller.id)]);
    const stock = products.flatMap(p=>p.variants.map(v=>v.availableStock));
    res.json({success:true,data:{
      openOrders:orders.filter(o=>o.paymentStatus==="PAID" && ["PLACED","PROCESSING","DISPATCHED","IN_TRANSIT"].includes(o.status)).length,
      lowStock:stock.filter(q=>q>0 && q<=3).length, soldOut:stock.filter(q=>q<=0).length
    }});
  });

  app.get("/api/v1/seller/profile", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.checkRole(req.user, [UserRole.SELLER_APPLICANT, UserRole.APPROVED_SELLER, UserRole.SUPER_ADMIN]);
      const profile = await repo.findSellerProfileByUserId(req.user!.userId);
      if (!profile) {
        res.status(404).json({ success: false, error: { message: "No seller profile found." } });
        return;
      }
      res.status(200).json({ success: true, data: profile });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/seller/storefront", authenticate, async (req, res) => {
    RbacGuard.assertApprovedSeller(req.user!);
    const profile = await repo.findSellerProfileByUserId(req.user!.userId);
    if (profile?.verificationStatus !== VerificationStatus.APPROVED) throw new ResourceNotFoundError("Approved storefront not found.");
    res.json({ success: true, data: { ...linkInfo(profile), requestedStoreDomain: profile.requestedStoreDomain ?? null } });
  });

  // Draft data is private to the authenticated approved seller. Saving does not publish.
  app.get("/api/v1/seller/storefront/draft", authenticate, async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    RbacGuard.assertApprovedSeller(req.user!);
    const profile = await repo.findSellerProfileByUserId(req.user!.userId);
    if (profile?.verificationStatus !== VerificationStatus.APPROVED) throw new ResourceNotFoundError("Approved storefront not found.");
    res.json({ success: true, data: await repo.getSellerStorefrontDraft(profile.id) });
  });

  app.put("/api/v1/seller/storefront/draft", authenticate, async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    RbacGuard.assertApprovedSeller(req.user!);
    const profile = await repo.findSellerProfileByUserId(req.user!.userId);
    if (profile?.verificationStatus !== VerificationStatus.APPROVED) throw new ResourceNotFoundError("Approved storefront not found.");
    const input = parseStorefrontDraftSave(req.body);
    if (!input) {
      res.status(400).json({ success: false, error: { message: "Invalid storefront draft." } });
      return;
    }
    if (input.config.featuredSlug !== null) {
      const listing = await repo.findProductBySlug(input.config.featuredSlug);
      if (!listing || !listedForChannel(listing.product, profile.id)) {
        res.status(400).json({ success: false, error: { message: "Choose an available listing from your own storefront." } });
        return;
      }
    }
    const saved = await repo.saveSellerStorefrontDraft(profile.id, input.expectedRevision, input.config);
    if (!saved) {
      res.status(409).json({ success: false, error: { message: "Draft changed. Reload the latest revision before saving." } });
      return;
    }
    res.json({ success: true, data: saved });
  });

  app.put("/api/v1/seller/storefront/domain-request", authenticate, async (req, res) => {
    RbacGuard.assertApprovedSeller(req.user!);
    const profile = await repo.findSellerProfileByUserId(req.user!.userId);
    if (profile?.verificationStatus !== VerificationStatus.APPROVED) throw new ResourceNotFoundError("Approved storefront not found.");
    const input = req.body?.domain;
    const domain = typeof input === "string" ? input.trim().toLowerCase() : input === null ? null : undefined;
    if (domain === undefined || (domain !== null && !storefronts.canRequest(domain))) {
      res.status(400).json({ success: false, error: { message: "Enter an unattached hostname you own, without https://, a path or a port." } });
      return;
    }
    await repo.updateSellerDomainRequest(profile.id, domain);
    res.json({ success: true, data: { requestedStoreDomain: domain } });
  });

  const ownedProduct=async(req:Request)=>{
    RbacGuard.assertApprovedSeller(req.user!);
    const profile=await repo.findSellerProfileByUserId(req.user!.userId);
    const id=String(req.params.id);
    if(profile?.verificationStatus!==VerificationStatus.APPROVED)throw new ResourceNotFoundError("Listing not found.");
    const item=(await repo.listSellerProducts(profile.id)).find(item=>item.product.id===id);
    if(!item)throw new ResourceNotFoundError("Listing not found.");
    return {id,sellerId:profile.id,sizes:[...new Set(item.variants.map(v=>v.sizeName.trim()))].filter(Boolean)};
  };
  const sellerVideo="/api/v1/seller/products/:id/video";
  app.get(sellerVideo,authenticate,async(req,res)=>{
    const {id,sellerId}=await ownedProduct(req);
    const row=await repo.videos.read(id);
    if(row&&row.sellerId!==sellerId)throw new ResourceNotFoundError("Listing not found.");
    res.set("Cache-Control","private, no-store").json({success:true,data:row?
      {revision:row.revision,status:row.status,videoId:row.videoId}:{revision:0,status:"NONE"}});
  });
  app.put(sellerVideo,authenticate,async(req,res)=>{
    const {id,sellerId}=await ownedProduct(req);
    const input=videoSubmission.safeParse(req.body);
    if(!input.success){res.status(400).json({success:false});return;}
    const ok=await repo.videos.submit(id,sellerId,input.data);
    res.status(ok?200:409).json({success:ok});
  });
  app.get("/api/v1/admin/product-videos",authenticate,async(req,res)=>{
    RbacGuard.assertSuperAdmin(req.user!);
    const input=videoQueue.safeParse(req.query);
    if(!input.success){res.status(400).json({success:false});return;}
    const rows=await repo.videos.list(input.data.status,input.data.offset);
    const data=await Promise.all(rows.slice(0,20).map(async({productId,revision,videoId,sellerId})=>{
      const product=await repo.findProductById(productId);
      return {productId,revision,videoId,sellerId,title:product?.title??"Unavailable listing"};
    }));
    res.set("Cache-Control","private, no-store").json({success:true,data,hasMore:rows.length>20});
  });
  app.patch("/api/v1/admin/product-videos/:id",authenticate,async(req,res)=>{
    RbacGuard.assertSuperAdmin(req.user!);
    const input=videoDecision.safeParse(req.body);
    if(!input.success){res.status(400).json({success:false});return;}
    const id=String(req.params.id);
    const ok=await repo.videos.review(id,req.user!.userId,input.data);
    if(ok)await auditLogger.logSecurityEvent({actorId:req.user!.userId,actorRole:req.user!.role,
      action:"PRODUCT_VIDEO_REVIEWED",targetType:"Product",targetId:id,clientIp:req.ip,details:input.data});
    res.status(ok?200:409).json({success:ok});
  });

  const chartPath="/api/v1/seller/products/:id/size-chart";
  app.get(chartPath,authenticate,async(req,res)=>{
    const {id,sizes}=await ownedProduct(req);
    const chart=await repo.sizeCharts.read(id);
    res.set("Cache-Control","private, no-store").json({success:true,data:{...chart,sizes}});
  });
  app.put(chartPath,authenticate,async(req,res)=>{
    const {id,sizes,sellerId}=await ownedProduct(req);
    const parsed=chartInput.safeParse(req.body);
    if(!parsed.success||parsed.data.rows.some(row=>!sizes.includes(row.size))){
      res.status(400).json({success:false,error:{message:"Use listing sizes and positive centimetres with one decimal place."}});
      return;
    }
    const chart=await repo.sizeCharts.save(id,sellerId,parsed.data);
    if(!chart){res.status(409).json({success:false,error:{message:"This chart changed. Reopen the editor before saving."}});return;}
    res.json({success:true,data:chart});
  });

  app.patch("/api/v1/seller/products/:id/channel", authenticate, async (req, res) => {
    RbacGuard.assertApprovedSeller(req.user!);
    const { marketplaceListed, storeListed: requestedStore } = req.body ?? {};
    if (typeof marketplaceListed !== "boolean" || (requestedStore !== undefined && typeof requestedStore !== "boolean") || (!marketplaceListed && requestedStore === false)) {
      res.status(400).json({ success: false, error: { message: "Choose a sales channel, or unpublish the listing." } });
      return;
    }
    const profile = await repo.findSellerProfileByUserId(req.user!.userId);
    const id = String(req.params.id);
    const item = await repo.findProductById(id);
    if (profile?.verificationStatus !== VerificationStatus.APPROVED || item?.sellerId !== profile.id) {
      throw new ResourceNotFoundError("Listing not found.");
    }
    // Legacy clients send only marketplaceListed. Never opt a seller into a shop implicitly.
    if (!marketplaceListed && requestedStore === undefined && item.storeListed === false) {
      res.status(400).json({ success: false, error: { message: "Choose a sales channel, or unpublish the listing." } });
      return;
    }
    const channels = await repo.updateProductChannels(id, profile.id, marketplaceListed, requestedStore);
    if (!channels) {
      res.status(409).json({ success: false, error: { message: "Listing channels changed. Reload before trying again." } });
      return;
    }
    const { storeListed } = channels;
    await auditLogger.logSecurityEvent({
      actorId: req.user!.userId, actorRole: req.user!.role, action: "SELLER_LISTING_CHANNEL_CHANGED",
      targetType: "Product", targetId: id, clientIp: req.ip, details: { marketplaceListed, storeListed },
    });
    res.json({ success: true, data: { marketplaceListed, storeListed } });
  });

  app.post("/api/v1/seller/documents/upload", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.checkRole(req.user, [UserRole.SELLER_APPLICANT, UserRole.APPROVED_SELLER]);
      const { documentType, base64Content, fileName, declaredMimeType } = req.body;

      if (typeof base64Content !== "string" || typeof fileName !== "string" || !fileName.trim() || fileName.length > 255 || typeof declaredMimeType !== "string" || !Object.values(DocumentType).includes(documentType as DocumentType) || !base64Content || base64Content.length > 6990508 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64Content)) {
        res.status(400).json({ success: false, error: { message: "Missing required document upload fields." } });
        return;
      }

      const buffer = Buffer.from(base64Content, "base64");
      const sellerProfile = await repo.findSellerProfileByUserId(req.user!.userId);
      if (!sellerProfile) {
        res.status(403).json({ success: false, error: { code: "SELLER_PROFILE_REQUIRED", message: "Seller profile required before uploading documents." } });
        return;
      }
      const sellerId = sellerProfile.id;

      const uploadResult = await storageService.uploadPrivateKycDocument(
        sellerId,
        buffer,
        fileName,
        declaredMimeType
      );

      const doc = await repo.createSellerDocument({
        id: crypto.randomUUID(),
        sellerId,
        documentType: documentType as DocumentType,
        privateStorageKey: uploadResult.storageKey,
        originalFileName: uploadResult.originalFileName,
        mimeType: uploadResult.mimeType,
        fileSizeBytes: uploadResult.fileSizeBytes,
        verificationStatus: VerificationStatus.SUBMITTED,
        createdAt: new Date(),
      }).catch(async error => {
        try { await storageService.deletePrivateKycDocument(uploadResult.storageKey); } catch { /* preserve original database error */ }
        throw error;
      });

      await auditLogger.logSecurityEvent({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: "SELLER_DOCUMENT_UPLOADED",
        targetType: "SellerDocument",
        targetId: doc.id,
        clientIp: req.ip,
        details: { documentType, fileSizeBytes: uploadResult.fileSizeBytes },
      });

      res.status(201).json({
        success: true,
        data: { documentId: doc.id, verificationStatus: doc.verificationStatus },
      });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/private-storage/download", async (req, res) => {
    const { key, expires, sig } = req.query;
    if (typeof key !== "string" || typeof expires !== "string" || typeof sig !== "string" || !/^\d+$/.test(expires)) {
      res.status(400).end(); return;
    }
    try {
      if (!await repo.findSellerDocumentByStorageKey(key)) { res.status(404).end(); return; }
      const data = await storageService.readSignedLocalDocument(key, Number(expires), sig);
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader("Content-Disposition", "attachment");
      res.setHeader("Content-Security-Policy", "sandbox");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("Cache-Control", "private, no-store");
      res.send(data);
    } catch { res.status(404).end(); }
  });

  const authorizedDocument = async (req: Request) => {
    RbacGuard.checkRole(req.user, [UserRole.SELLER_APPLICANT, UserRole.APPROVED_SELLER, UserRole.SUPER_ADMIN]);
    const doc = await repo.findSellerDocumentById(String(req.params.id));
    if (!doc) throw new ResourceNotFoundError("Document not found.");
    if (req.user!.role !== UserRole.SUPER_ADMIN) {
      const profile = await repo.findSellerProfileByUserId(req.user!.userId);
      if (!profile || profile.id !== doc.sellerId) throw new ResourceNotFoundError("Document not found.");
    }
    return doc;
  };

  app.get("/api/v1/seller/documents", authenticate, async (req, res) => {
    RbacGuard.checkRole(req.user, [UserRole.SELLER_APPLICANT, UserRole.APPROVED_SELLER]);
    const profile = await repo.findSellerProfileByUserId(req.user!.userId);
    if (!profile) throw new ResourceNotFoundError("Seller profile not found.");
    const docs = await repo.listSellerDocuments(profile.id);
    res.json({ success: true, data: docs.map(({id, documentType, originalFileName, mimeType, fileSizeBytes, verificationStatus, createdAt}) => ({
      documentId: id, documentType, originalFileName, mimeType, fileSizeBytes, verificationStatus, createdAt,
    })) });
  });

  app.get("/api/v1/seller/documents/:id/download", authenticate, async (req, res) => {
    const doc = await authorizedDocument(req);
    let bytes: Buffer;
    try { bytes = await storageService.readPrivateKycDocument(doc.privateStorageKey); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new ResourceNotFoundError("Document not found."); throw error; }
    await auditLogger.logSecurityEvent({ actorId: req.user!.userId, actorRole: req.user!.role,
      action: "KYC_DOCUMENT_DOWNLOAD_SUCCESS", targetType: "SellerDocument", targetId: doc.id, clientIp: req.ip,
      details: { documentType: doc.documentType, fileSizeBytes: bytes.length } });
    res.set({ "Content-Type": "application/octet-stream", "Content-Disposition": "attachment", "Content-Security-Policy": "sandbox",
      "Referrer-Policy": "no-referrer", "Cache-Control": "private, no-store" }).send(bytes);
  });

  app.get("/api/v1/seller/documents/:id", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const doc = await authorizedDocument(req);
      const signedUrl = await storageService.getEphemeralDownloadUrl(doc.privateStorageKey, 60);
      await auditLogger.logSecurityEvent({ actorId: req.user!.userId, actorRole: req.user!.role,
        action: "KYC_DOCUMENT_LINK_ISSUED", targetType: "SellerDocument", targetId: doc.id, clientIp: req.ip,
        details: { documentType: doc.documentType, expiresInSeconds: 60 } });

      res.status(200).json({
        success: true,
        data: {
          documentId: doc.id,
          documentType: doc.documentType,
          downloadUrl: signedUrl,
          authenticatedDownloadUrl: "/api/v1/seller/documents/" + encodeURIComponent(doc.id) + "/download",
          expiresInSeconds: 60,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/v1/seller/products", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertApprovedSeller(req.user!);
      const {
        title,
        categoryId,
        subcategoryId,
        audience,
        description,
        fabricMaterial,
        occasion,
        fit,
        careInstructions,
        images,
        variants,
        brandClaim,
        styleTags,
        costPrice,
        proposedHsn,
        proposedGstRate,
        taxCategory,
        taxClassificationNotes,
        taxSupportingDocKey,
        shippingMethod,
        sellerDeliveryCharge,
        dispatchLeadDays,
        serviceableRegions,
        discountConfig,
        marketplaceListed,
        storeListed,
      } = req.body ?? {};
      const input = createSellerVariants.safeParse(variants);
      if (!input.success || typeof title !== "string" || !title.trim() || title.length > 200 || typeof categoryId !== "string") {
        res.status(400).json({success:false,error:{message: !input.success && input.error.issues.some(issue => issue.path.includes("price")) ? "Selling price must be a positive number in whole paise." : "Provide a title, category and 1–100 valid variants; stock must be a whole number and identity fields are server-managed."}});
        return;
      }
      const safeVariants = input.data.map(v => ({sku:v.sku,price:v.price,mrp:v.mrp ?? v.price,costPrice:v.costPrice,
        availableStock:v.availableStock,reservedStock:0,colorName:v.colorName ?? "Classic",colorHex:v.colorHex ?? "#000000",sizeName:v.sizeName ?? "Free Size"}));

      if ((marketplaceListed !== undefined && typeof marketplaceListed !== "boolean") ||
          (storeListed !== undefined && typeof storeListed !== "boolean") ||
          (marketplaceListed === false && storeListed === false)) {
        res.status(400).json({ success: false, error: { message: "Choose a sales channel, or unpublish the listing." } });
        return;
      }
      if (!title || !categoryId || !Array.isArray(variants) || variants.length === 0) {
        res.status(400).json({ success: false, error: { message: "Title, categoryId, and variants array are required." } });
        return;
      }

      // Section 1: Enforce centrally managed marketplace taxonomy
      const category = await repo.findCategoryById(categoryId);
      if (!category || category.isActive === false) {
        res.status(400).json({
          success: false,
          error: { message: "Invalid category. Product category must be selected from the active centrally managed marketplace taxonomy." },
        });
        return;
      }

      const sellerProfile = await repo.findSellerProfileByUserId(req.user!.userId);
      if (!sellerProfile) {
        res.status(403).json({ success: false, error: { message: "Approved seller profile required." } });
        return;
      }

      const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${crypto.randomInt(1000, 9999)}`;
      const product = await repo.createProduct(
        {
          id: crypto.randomUUID(),
          sellerId: sellerProfile.id,
          categoryId,
          subcategoryId: subcategoryId || null,
          audience: audience || (categoryId === "cat_women" ? "WOMEN" : categoryId === "cat_men" ? "MEN" : categoryId === "cat_kids" ? "KIDS" : "UNISEX"),
          title,
          slug,
          description: description || "",
          fabricMaterial: fabricMaterial || "Silk",
          occasion: occasion || "Festive",
          fit: fit || "Regular Fit",
          careInstructions: careInstructions || "Dry clean only",
          moderationStatus: ProductModerationStatus.SUBMITTED, // Enters moderation queue
          brandClaim: brandClaim || null,
          images: Array.isArray(images) && images.length > 0 ? images : ["https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&w=800&q=80"],
          isActive: true,
          styleTags: Array.isArray(styleTags) ? styleTags : [],
          costPrice: typeof costPrice === "number" ? costPrice : null,
          proposedHsn: proposedHsn || null,
          proposedGstRate: typeof proposedGstRate === "number" ? proposedGstRate : null,
          taxCategory: taxCategory || null,
          taxClassificationNotes: taxClassificationNotes || null,
          taxSupportingDocKey: taxSupportingDocKey || null,
          taxVerificationStatus: TaxVerificationStatus.PENDING_REVIEW,
          shippingMethod: shippingMethod || ShippingMethod.PLATFORM_STANDARD,
          sellerDeliveryCharge: typeof sellerDeliveryCharge === "number" ? sellerDeliveryCharge : 0,
          dispatchLeadDays: typeof dispatchLeadDays === "number" ? dispatchLeadDays : 3,
          serviceableRegions: Array.isArray(serviceableRegions) ? serviceableRegions : ["ALL_INDIA"],
          discountConfig: discountConfig || null,
          marketplaceListed: marketplaceListed !== false,
          storeListed: storeListed !== false,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        safeVariants
      );

      await auditLogger.logSecurityEvent({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: "SELLER_PRODUCT_CREATE",
        targetType: "Product",
        targetId: product.product.id,
        clientIp: req.ip,
        details: { title, categoryId, proposedHsn, proposedGstRate },
      });

      res.status(201).json({ success: true, data: product });
    } catch (err) {
      next(err);
    }
  });

  app.put("/api/v1/seller/products/:id", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertApprovedSeller(req.user!);
      const productId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const prod = await repo.findProductById(productId);
      if (!prod) {
        res.status(404).json({ success: false, error: { message: "Product not found." } });
        return;
      }

      if (req.user!.role !== UserRole.SUPER_ADMIN) {
        const sellerProfile = await repo.findSellerProfileByUserId(req.user!.userId);
        if (!sellerProfile || sellerProfile.id !== prod.sellerId) {
          res.status(403).json({ success: false, error: { message: "Unauthorized to update this product." } });
          return;
        }
      }

      const {
        title,
        categoryId,
        subcategoryId,
        audience,
        description,
        fabricMaterial,
        occasion,
        fit,
        careInstructions,
        images,
        variants,
        brandClaim,
        styleTags,
        costPrice,
        proposedHsn,
        proposedGstRate,
        taxCategory,
        taxClassificationNotes,
        taxSupportingDocKey,
        shippingMethod,
        sellerDeliveryCharge,
        dispatchLeadDays,
        serviceableRegions,
        discountConfig,
      } = req.body ?? {};
      const input = variants === undefined ? undefined : editSellerVariants.safeParse(variants);
      if (input && !input.success) {
        res.status(400).json({success:false,error:{message: input.error.issues.some(issue => issue.path.includes("price")) ? "Selling price must be a positive number in whole paise." : "Provide 1–100 valid variant edits; stock must be a whole number and identity fields are server-managed."}});
        return;
      }
      if (categoryId !== undefined) {
        const category = typeof categoryId === "string" ? await repo.findCategoryById(categoryId) : null;
        if (!category || category.isActive === false) {
          res.status(400).json({success:false,error:{message:"Choose an active marketplace category."}});
          return;
        }
      }
      // A price/metadata edit without a stock revision may leave stock unchanged,
      // but cannot overwrite a quantity that changed after the client read it.
      const safeVariants = input?.success ? input.data.map(v => ({
        ...v, expectedAvailableStock: v.expectedAvailableStock ?? v.availableStock,
      })) : undefined;

      const updates: Partial<ProductRecord> = {};
      if (title !== undefined) updates.title = title;
      if (categoryId !== undefined) updates.categoryId = categoryId;
      if (subcategoryId !== undefined) updates.subcategoryId = subcategoryId;
      if (audience !== undefined) updates.audience = audience;
      if (description !== undefined) updates.description = description;
      if (fabricMaterial !== undefined) updates.fabricMaterial = fabricMaterial;
      if (occasion !== undefined) updates.occasion = occasion;
      if (fit !== undefined) updates.fit = fit;
      if (careInstructions !== undefined) updates.careInstructions = careInstructions;
      if (images !== undefined && Array.isArray(images)) updates.images = images;
      if (brandClaim !== undefined) updates.brandClaim = brandClaim;
      if (styleTags !== undefined && Array.isArray(styleTags)) updates.styleTags = styleTags;
      if (costPrice !== undefined) updates.costPrice = costPrice;
      if (proposedHsn !== undefined) updates.proposedHsn = proposedHsn;
      if (proposedGstRate !== undefined) updates.proposedGstRate = proposedGstRate;
      if (taxCategory !== undefined) updates.taxCategory = taxCategory;
      if (taxClassificationNotes !== undefined) updates.taxClassificationNotes = taxClassificationNotes;
      if (taxSupportingDocKey !== undefined) updates.taxSupportingDocKey = taxSupportingDocKey;
      if (shippingMethod !== undefined) updates.shippingMethod = shippingMethod;
      if (sellerDeliveryCharge !== undefined) updates.sellerDeliveryCharge = sellerDeliveryCharge;
      if (dispatchLeadDays !== undefined) updates.dispatchLeadDays = dispatchLeadDays;
      if (serviceableRegions !== undefined && Array.isArray(serviceableRegions)) updates.serviceableRegions = serviceableRegions;
      if (discountConfig !== undefined) updates.discountConfig = discountConfig;

      const result = await repo.updateProduct(productId, updates, safeVariants);

      await auditLogger.logSecurityEvent({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: "SELLER_PRODUCT_UPDATE",
        targetType: "Product",
        targetId: productId,
        clientIp: req.ip,
        details: { updates, variantsCount: safeVariants?.length },
      });

      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/seller/products", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertApprovedSeller(req.user!);
      const sellerProfile = await repo.findSellerProfileByUserId(req.user!.userId);
      if (!sellerProfile) {
        res.status(403).json({ success: false, error: { message: "Approved seller profile required." } });
        return;
      }

      const products = await repo.listSellerProducts(sellerProfile.id);
      res.status(200).json({ success: true, count: products.length, data: products });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/seller/pricing-preview", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertApprovedSeller(req.user!);
      const priceInput = z.object({
        sellingPrice: z.coerce.number().finite().gt(0).max(1000000000),
        costPrice: z.coerce.number().finite().min(0).max(1000000000).optional(),
        gstRate: z.coerce.number().refine(value => PERMITTED_GST_RATES.some(rate => rate === value)).default(0.05),
        shippingMethod: z.nativeEnum(ShippingMethod).default(ShippingMethod.PLATFORM_STANDARD),
        sellerDeliveryCharge: z.coerce.number().finite().min(0).max(1000000000).default(0),
      });
      const parsed = priceInput.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({success:false,error:{message:"Enter valid prices, shipping method and a permitted GST rate."}});
        return;
      }
      const { sellingPrice, costPrice, gstRate: proposedGstRate, shippingMethod, sellerDeliveryCharge } = parsed.data;

      const commissionRate = repo.policyConfig.standardCommissionRate;
      const estimatedCommission = Math.round(sellingPrice * commissionRate);
      const estimatedTax = Math.round(sellingPrice * proposedGstRate);
      const estimatedNetProceeds = sellingPrice - estimatedCommission;
      const estimatedGrossMargin = costPrice !== undefined ? estimatedNetProceeds - costPrice : undefined;

      res.status(200).json({
        success: true,
        data: {
          sellingPrice,
          costPrice,
          proposedGstRate,
          estimatedTaxAmount: estimatedTax,
          platformCommissionRate: commissionRate,
          platformCommissionAmount: estimatedCommission,
          shippingMethod,
          sellerDeliveryCharge: shippingMethod === ShippingMethod.SELLER_MANAGED ? sellerDeliveryCharge : 0,
          estimatedSellerProceeds: estimatedNetProceeds,
          estimatedGrossMargin,
          disclaimer: "Estimated seller proceeds. Final settlement is calculated post-delivery, subject to customer returns, cancellations, and statutory TCS deductions.",
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.patch("/api/v1/seller/products/:id/status", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const productId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const { isActive } = req.body;
      if (typeof isActive !== "boolean") {
        res.status(400).json({ success: false, error: { message: "isActive boolean is required." } });
        return;
      }

      const prod = await repo.findProductById(productId);
      if (!prod) {
        res.status(404).json({ success: false, error: { message: "Product not found." } });
        return;
      }

      if (req.user!.role !== UserRole.SUPER_ADMIN) {
        RbacGuard.assertApprovedSeller(req.user!);
        const sellerProfile = await repo.findSellerProfileByUserId(req.user!.userId);
        if (!sellerProfile || sellerProfile.id !== prod.sellerId) {
          res.status(403).json({ success: false, error: { message: "Unauthorized to update this product." } });
          return;
        }
      }

      await repo.updateProductActiveStatus(productId, isActive);
      res.status(200).json({ success: true, message: `Product active status updated to ${isActive}.` });
    } catch (err) {
      next(err);
    }
  });

  app.patch("/api/v1/seller/variants/:id/stock", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const variantId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const parsed = z.strictObject({
        availableStock: z.number().int().min(0).max(MAX_INVENTORY_STOCK),
        expectedAvailableStock: expectedStock,
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ success: false, error: { message: "Provide availableStock (0–1000000) and the previously displayed expectedAvailableStock, both whole numbers." } });
        return;
      }
      const { availableStock, expectedAvailableStock } = parsed.data;

      const variant = await repo.findVariantById(variantId);
      if (!variant) {
        res.status(404).json({ success: false, error: { message: "Variant not found." } });
        return;
      }

      if (req.user!.role !== UserRole.SUPER_ADMIN) {
        RbacGuard.assertApprovedSeller(req.user!);
        const prod = await repo.findProductById(variant.productId);
        const sellerProfile = await repo.findSellerProfileByUserId(req.user!.userId);
        if (!prod || !sellerProfile || sellerProfile.id !== prod.sellerId) {
          res.status(403).json({ success: false, error: { message: "Unauthorized to update this variant." } });
          return;
        }
      }

      await repo.updateVariantStock(variantId, availableStock, expectedAvailableStock);
      res.status(200).json({ success: true, message: `Variant stock updated to ${availableStock}.` });
    } catch (err) {
      next(err);
    }
  });

  // Sell-side return visibility only. Buyer notes and owner decisions are not exposed here.
  const sellerReturnQueueFilter = returnPaging.extend({
    status: z.enum(["ALL", ...sellerReturnStatuses]).default("ALL"),
  }).strict();
  app.get("/api/v1/seller/returns", authenticate, async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    // Owner-wide access is handled by the separate admin queue, not this seller endpoint.
    if (req.user!.role !== UserRole.APPROVED_SELLER) {
      res.status(403).json({success:false,error:{message:"Approved seller access required."}});
      return;
    }
    RbacGuard.assertApprovedSeller(req.user!);
    const profile = await repo.findSellerProfileByUserId(req.user!.userId);
    if (profile?.verificationStatus !== VerificationStatus.APPROVED) throw new ResourceNotFoundError("Approved seller not found.");
    const filter = sellerReturnQueueFilter.safeParse(req.query);
    if (!filter.success) {
      res.status(400).json({ success: false, error: { message: "Choose a valid return status or page." } });
      return;
    }
    const {status, offset} = filter.data;
    const rows = await repo.listSellerOrderReturns(profile.id, status === "ALL" ? undefined : status, offset);
    res.json({success:true, data:rows.slice(0,returnPageSize),hasMore:rows.length>returnPageSize && offset+returnPageSize<=10000});
  });

  app.get("/api/v1/seller/orders", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertApprovedSeller(req.user!);
      const sellerProfile = await repo.findSellerProfileByUserId(req.user!.userId);
      if (!sellerProfile) {
        res.status(403).json({ success: false, error: { message: "Seller profile not found." } });
        return;
      }

      const subOrders = await repo.listSellerSubOrders(sellerProfile.id);
      const data = subOrders.map(({ orderPaymentMethod, ...order }) => ({ ...order,
        cancellationAllowed: allowSimulatedCheckout && orderPaymentMethod === "DEMO" &&
          order.paymentStatus === OrderPaymentStatus.PAID &&
          [FulfilmentStatus.PLACED, FulfilmentStatus.PROCESSING].includes(order.status),
      }));
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  app.put("/api/v1/seller/orders/:id/fulfill", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertApprovedSeller(req.user!);
      const subOrderId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const change = fulfillmentUpdate.safeParse(req.body);
      if (!change.success) {
        res.status(400).json({ success: false, error: { message: "Choose a valid fulfillment status and check the tracking fields." } });
        return;
      }
      const { status, carrierName, trackingNumber } = change.data;

      const subOrder = await repo.findSubOrderById(subOrderId);
      if (!subOrder) {
        res.status(404).json({ success: false, error: { message: "Sub-order not found." } });
        return;
      }

      OwnershipGuard.assertSellerOwnership(req.user!, subOrder.sellerId, "SubOrder");

      await repo.updateSubOrderStatus(subOrderId, status, carrierName, trackingNumber);

      res.status(200).json({ success: true, message: `Sub-order updated to ${status}.` });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/v1/seller/sub-orders/:id/cancel", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (req.user!.role !== UserRole.APPROVED_SELLER) {
        res.status(403).json({ success: false, error: { message: "Only approved sellers may cancel their demo packages." } });
        return;
      }
      const seller = await repo.findSellerProfileByUserId(req.user!.userId);
      if (seller?.verificationStatus !== VerificationStatus.APPROVED) throw new ResourceNotFoundError("Approved seller not found.");
      const subOrderId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const parsed = sellerDemoCancellation.safeParse(req.body === undefined ? {} : req.body);
      if (!parsed.success) {
        res.status(400).json({ success: false, error: { message: "Cancellation reason must be text of 1–200 characters, or omitted." } });
        return;
      }

      const subOrder = await repo.findSubOrderById(subOrderId);
      if (!subOrder || subOrder.sellerId !== seller.id) throw new ResourceNotFoundError("Sub-order not found.");
      OwnershipGuard.assertSellerOwnership(req.user!, subOrder.sellerId, "SubOrder");
      if (!allowSimulatedCheckout) {
        res.status(409).json({ success: false, error: { message: "Demo cancellation is disabled. Contact the owner for payment reconciliation." } });
        return;
      }

      // Check the immutable payment method, payment status and fulfillment state inside
      // the inventory/ledger mutation, including concurrent requests.
      const { reason } = parsed.data;
      const updated = await repo.cancelSubOrder(subOrderId, reason || "Seller workshop cancellation", true);

      await auditLogger.logSecurityEvent({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: "SELLER_SUBORDER_CANCELLED",
        targetType: "FulfilmentSubOrder",
        targetId: subOrderId,
        clientIp: req.ip,
        details: { reasonProvided: reason !== undefined, sellerLedgerReversal: updated.netSellerAmount, demoOnly: true },
      });

      res.status(200).json({ success: true, message: "Demo package cancelled; inventory and settlement ledger reconciled. No real refund initiated.", data: updated });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/seller/settlements", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertApprovedSeller(req.user!);
      const sellerProfile = await repo.findSellerProfileByUserId(req.user!.userId);
      if (!sellerProfile) {
        res.status(403).json({ success: false, error: { message: "Seller profile not found." } });
        return;
      }

      const ledger = await repo.listSellerLedger(sellerProfile.id);
      const balance = await repo.getSellerBalance(sellerProfile.id);

      res.status(200).json({
        success: true,
        data: {
          currentBalance: balance,
          currency: "INR",
          entries: ledger,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // --------------------------------------------------------------------------
  // SUPER ADMIN VERIFICATION & MODERATION
  // --------------------------------------------------------------------------
  app.get("/api/v1/admin/orders", authenticate, async (req, res) => {
    RbacGuard.assertSuperAdmin(req.user!);
    res.json({ success: true, data: await repo.listRecentOrderSummaries() });
  });

  app.get("/api/v1/admin/sellers", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const sellers = await repo.listAllSellers();
      res.status(200).json({ success: true, data: sellers });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/admin/sellers/:id/documents", authenticate, async (req, res) => {
    RbacGuard.assertSuperAdmin(req.user!);
    const seller = await repo.findSellerProfileById(String(req.params.id));
    if (!seller) throw new ResourceNotFoundError("Seller not found.");
    const docs = await repo.listSellerDocuments(seller.id);
    await auditLogger.logSecurityEvent({actorId:req.user!.userId, actorRole:req.user!.role,
      action:"KYC_DOCUMENT_LIST_VIEWED",targetType:"SellerProfile",targetId:seller.id,clientIp:req.ip,
      details:{documentCount:docs.length}});
    res.set("Cache-Control","private, no-store").json({success:true,data:docs.map(d=>({
      documentId:d.id, documentType:d.documentType, originalFileName:d.originalFileName,
      mimeType:d.mimeType, fileSizeBytes:d.fileSizeBytes, verificationStatus:d.verificationStatus, createdAt:d.createdAt,
      authenticatedDownloadUrl:"/api/v1/seller/documents/"+encodeURIComponent(d.id)+"/download",
    }))});
  });

  app.post("/api/v1/admin/sellers/:id/decision", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const sellerId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const parsed = z.object({status:z.nativeEnum(VerificationStatus),reason:z.string().trim().max(300).optional()}).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ success: false, error: { message: "Invalid verification status." } });
        return;
      }

      const {status,reason} = parsed.data;
      if (!await repo.findSellerProfileById(sellerId)) throw new ResourceNotFoundError("Seller not found.");
      await repo.updateSellerStatus(sellerId, status, req.user!.userId, reason);

      await auditLogger.logSecurityEvent({
        actorId: req.user!.userId,
        actorRole: UserRole.SUPER_ADMIN,
        action: "SELLER_VERIFICATION_DECISION",
        targetType: "SellerProfile",
        targetId: sellerId,
        clientIp: req.ip,
        details: { newStatus: status, reason },
      });

      res.status(200).json({ success: true, message: `Seller status updated to ${status}.` });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/admin/products/moderation-queue", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const queue = await repo.listModerationQueue();
      res.status(200).json({ success: true, data: queue });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/v1/admin/products/:id/moderation", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const { status, reason } = req.body;
      const productId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

      if (!status || !Object.values(ProductModerationStatus).includes(status)) {
        res.status(400).json({ success: false, error: { message: "Invalid moderation status." } });
        return;
      }

      await repo.updateProductModerationStatus(productId, status, reason, req.user!.userId);

      if (status === ProductModerationStatus.APPROVED) {
        const prod = await repo.findProductById(productId);
        if (prod && prod.taxVerificationStatus !== TaxVerificationStatus.APPROVED) {
          await repo.recordTaxDecision(productId, {
            status: TaxVerificationStatus.APPROVED,
            approvedGstRate: prod.proposedGstRate ?? 0.05,
            reason: reason || "Tax classification verified alongside product moderation.",
            adminUserId: req.user!.userId,
          });
        }
      }

      await auditLogger.logSecurityEvent({
        actorId: req.user!.userId,
        actorRole: UserRole.SUPER_ADMIN,
        action: "PRODUCT_MODERATION_DECISION",
        targetType: "Product",
        targetId: productId,
        clientIp: req.ip,
        details: { status, reason },
      });

      res.status(200).json({ success: true, message: `Product moderation status updated to ${status}.` });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/admin/audit-logs", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const parsed = z.object({actorId:z.string().trim().max(128).optional(), action:z.string().trim().max(128).optional(),
        limit:z.coerce.number().int().min(1).max(100).default(50)}).safeParse(req.query);
      if (!parsed.success) { res.status(400).json({success:false,error:{message:"Invalid audit filters."}}); return; }
      const logs = await repo.queryEvents(parsed.data);

      res.status(200).json({ success: true, count: logs.length, data: logs });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/admin/stats", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const sellers = await repo.listAllSellers();
      const approvedProducts = await repo.listApprovedProducts();
      const moderationQueue = await repo.listModerationQueue();

      res.status(200).json({
        success: true,
        data: {
          totalSellers: sellers.length,
          pendingSellerVerifications: sellers.filter((s) => s.verificationStatus === VerificationStatus.SUBMITTED).length,
          approvedProductsCount: approvedProducts.length,
          pendingProductModerations: moderationQueue.length,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Admin Category & Taxonomy Merchandising Endpoints (Section 4)
  app.post("/api/v1/admin/categories", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const { id, name, slug, description, displayOrder, image, subtitle, merchandisingTag, subcategories, showOnHomepage } = req.body;

      if (!name || !slug) {
        res.status(400).json({ success: false, error: { message: "Category name and slug are required." } });
        return;
      }

      const categoryId = id || `cat_${slug.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
      const created = await repo.addCategory({
        id: categoryId,
        name,
        slug: slug.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        description: description || "",
        displayOrder: typeof displayOrder === "number" ? displayOrder : 99,
        image: image || "/assets/campaigns/campaign-main-hero.jpg",
        subtitle: subtitle || "Artisanal Collection",
        merchandisingTag: merchandisingTag || "Curated Atelier",
        isActive: true,
        showOnHomepage: showOnHomepage !== undefined ? showOnHomepage : true,
        subcategories: Array.isArray(subcategories) ? subcategories : [],
      });

      await auditLogger.logSecurityEvent({
        actorId: req.user!.userId,
        actorRole: UserRole.SUPER_ADMIN,
        action: "CATEGORY_TAXONOMY_CREATED",
        targetType: "Category",
        targetId: created.id,
        clientIp: req.ip,
        details: { name, slug: created.slug },
      });

      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  });

  app.put("/api/v1/admin/categories/:id", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const categoryId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const { name, slug, description, displayOrder, image, subtitle, merchandisingTag, subcategories, showOnHomepage, isActive } = req.body;

      const updated = await repo.updateCategory(categoryId, {
        ...(name && { name }),
        ...(slug && { slug }),
        ...(description !== undefined && { description }),
        ...(displayOrder !== undefined && { displayOrder }),
        ...(image && { image }),
        ...(subtitle !== undefined && { subtitle }),
        ...(merchandisingTag !== undefined && { merchandisingTag }),
        ...(subcategories !== undefined && { subcategories }),
        ...(showOnHomepage !== undefined && { showOnHomepage }),
        ...(isActive !== undefined && { isActive }),
      });

      await auditLogger.logSecurityEvent({
        actorId: req.user!.userId,
        actorRole: UserRole.SUPER_ADMIN,
        action: "CATEGORY_TAXONOMY_UPDATED",
        targetType: "Category",
        targetId: categoryId,
        clientIp: req.ip,
        details: req.body,
      });

      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  });

  app.patch("/api/v1/admin/categories/:id/status", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const categoryId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const { isActive } = req.body;

      if (typeof isActive !== "boolean") {
        res.status(400).json({ success: false, error: { message: "isActive boolean is required." } });
        return;
      }

      const updated = await repo.toggleCategoryActive(categoryId, isActive);

      await auditLogger.logSecurityEvent({
        actorId: req.user!.userId,
        actorRole: UserRole.SUPER_ADMIN,
        action: "CATEGORY_TAXONOMY_STATUS_TOGGLED",
        targetType: "Category",
        targetId: categoryId,
        clientIp: req.ip,
        details: { isActive },
      });

      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  });

  // --------------------------------------------------------------------------
  // ADMIN TAX VERIFICATION & POLICY MANAGEMENT
  // --------------------------------------------------------------------------
  app.get("/api/v1/admin/tax/proposals", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const statusFilter = req.query.status as TaxVerificationStatus | undefined;
      const proposals = await repo.listTaxProposals(statusFilter ? { status: statusFilter } : undefined);
      res.status(200).json({ success: true, count: proposals.length, data: proposals });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/v1/admin/tax/products/:id/decision", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const productId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const { status, approvedGstRate, reason, effectiveFrom, effectiveTo, reviewNotes } = req.body;

      if (!status || !Object.values(TaxVerificationStatus).includes(status)) {
        res.status(400).json({
          success: false,
          error: { message: `Invalid tax status. Must be one of: ${Object.values(TaxVerificationStatus).join(", ")}` },
        });
        return;
      }

      if (status === TaxVerificationStatus.APPROVED && typeof approvedGstRate === "number") {
        if (!PERMITTED_GST_RATES.includes(approvedGstRate as any)) {
          res.status(400).json({ success: false, error: { message: `Invalid GST rate. Permitted rates are 0%, 5%, 12%, 18%, 28%.` } });
          return;
        }
      }

      const updated = await repo.recordTaxDecision(productId, {
        status,
        approvedGstRate: typeof approvedGstRate === "number" ? approvedGstRate : undefined,
        reason,
        effectiveFrom: effectiveFrom ? new Date(effectiveFrom) : undefined,
        effectiveTo: effectiveTo ? new Date(effectiveTo) : undefined,
        adminUserId: req.user!.userId,
        reviewNotes,
      });

      await auditLogger.logSecurityEvent({
        actorId: req.user!.userId,
        actorRole: UserRole.SUPER_ADMIN,
        action: "TAX_CONFIGURATION_DECISION",
        targetType: "Product",
        targetId: productId,
        clientIp: req.ip,
        details: { status, approvedGstRate, reason, reviewNotes },
      });

      res.status(200).json({ success: true, message: `Tax configuration decision recorded: ${status}`, data: updated });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/admin/tax/policy", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      res.status(200).json({ success: true, data: repo.policyConfig });
    } catch (err) {
      next(err);
    }
  });

  app.put("/api/v1/admin/tax/policy", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const oldConfig = { ...repo.policyConfig };
      const updated = repo.updatePolicyConfig(req.body);

      await auditLogger.logSecurityEvent({
        actorId: req.user!.userId,
        actorRole: UserRole.SUPER_ADMIN,
        action: "PLATFORM_TAX_SHIPPING_POLICY_UPDATE",
        targetType: "PlatformPolicy",
        targetId: "policyConfig",
        clientIp: req.ip,
        details: { oldConfig, newConfig: updated },
      });

      res.status(200).json({ success: true, message: "Platform policy configuration updated.", data: updated });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/v1/admin/settlements/:sellerId/payout", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const sellerId = Array.isArray(req.params.sellerId) ? req.params.sellerId[0] : req.params.sellerId;
      const { amount, bankReference } = req.body;

      if (!amount || typeof amount !== "number" || amount <= 0 || !bankReference) {
        res.status(400).json({ success: false, error: { message: "Positive payout amount and valid bankReference are required." } });
        return;
      }

      const seller = await repo.findSellerProfileById(sellerId);
      if (!seller) {
        res.status(404).json({ success: false, error: { message: "Seller profile not found." } });
        return;
      }

      const entry = await repo.disburseSellerPayout(sellerId, amount, req.user!.userId, bankReference);

      await auditLogger.logSecurityEvent({
        actorId: req.user!.userId,
        actorRole: UserRole.SUPER_ADMIN,
        action: "ADMIN_SETTLEMENT_PAYOUT_DISBURSED",
        targetType: "SellerProfile",
        targetId: sellerId,
        clientIp: req.ip,
        details: { amount, bankReference, balanceAfter: entry.balanceAfter },
      });

      res.status(200).json({ success: true, message: "Settlement payout disbursed and logged.", data: entry });
    } catch (err) {
      next(err);
    }
  });

  // --------------------------------------------------------------------------
  // PAYMENT GATEWAY (PAYTM) LIFECYCLE & CALLBACKS
  // --------------------------------------------------------------------------
  app.use("/api/v1/payments/paytm", (_req: Request, res: Response, next: NextFunction): void => {
    if (allowSimulatedCheckout) {
      next();
    } else {
      res.status(503).json({ success: false, error: { message: "Paytm is available only in local simulation." } });
    }
  });

  app.post("/api/v1/payments/paytm/initiate", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { orderId, orderNumber } = req.body;
      const order = orderId
        ? await repo.findCustomerOrderById(orderId)
        : orderNumber
        ? await repo.findOrderByOrderNumber(orderNumber)
        : null;

      if (!order) {
        res.status(404).json({ success: false, error: { message: "Order not found." } });
        return;
      }

      OwnershipGuard.assertCustomerOwnership(req.user!, order.customerId, "Order");

      const initiation = await paytmProvider.initiatePayment(order);
      res.status(200).json({ success: true, data: initiation });
    } catch (err) {
      next(err);
    }
  });

  const handlePaytmCallback = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const payload = { ...req.query, ...req.body };
      const verification = await paytmProvider.verifyCallback(payload);

      if (!verification.isValid) {
        res.status(400).json({
          success: false,
          error: { message: verification.failureReason || "Payment verification failed." },
        });
        return;
      }

      const order = await repo.findOrderByOrderNumber(verification.orderNumber);
      if (!order || verification.currency !== "INR" || verification.amount !== order.totalAmount) {
        res.status(400).json({ success: false, error: { message: "Payment details do not match the order." } });
        return;
      }

      if (verification.status === OrderPaymentStatus.PENDING) {
        res.status(202).json({ success: true, data: { orderNumber: order.orderNumber, status: order.paymentStatus } });
        return;
      }

      if (verification.status === OrderPaymentStatus.FAILED) {
        const updated = await repo.failOrderPayment(order.id, verification.failureReason || "Transaction failed");
        if (order.paymentStatus === OrderPaymentStatus.PENDING && updated.paymentStatus === OrderPaymentStatus.FAILED) {
          await auditLogger.logSecurityEvent({
            actorId: "system_paytm_callback",
            actorRole: UserRole.CUSTOMER,
            action: "PAYMENT_TRANSACTION_FAILED",
            targetType: "CustomerOrder",
            targetId: order.id,
            clientIp: req.ip,
            details: { reason: verification.failureReason },
          });
        }
        res.status(400).json({
          success: false,
          error: { message: verification.failureReason || "Payment was declined." },
          data: { orderNumber: order.orderNumber, status: updated.paymentStatus },
        });
        return;
      }

      // Verified Payment Confirmation
      const confirmResult = await repo.confirmOrderPayment(
        verification.orderNumber,
        verification.transactionReference,
        "paytm",
        verification.rawResponse
      );

      await auditLogger.logSecurityEvent({
        actorId: "system_paytm_callback",
        actorRole: UserRole.CUSTOMER,
        action: "PAYMENT_TRANSACTION_VERIFIED",
        targetType: "CustomerOrder",
        targetId: confirmResult.order.id,
        clientIp: req.ip,
        details: {
          orderNumber: verification.orderNumber,
          transactionReference: verification.transactionReference,
          amount: verification.amount,
          isDuplicate: confirmResult.isDuplicate,
        },
      });

      res.status(200).json({
        success: true,
        message: "Payment successfully verified and order confirmed.",
        data: {
          orderNumber: verification.orderNumber,
          status: OrderPaymentStatus.PAID,
          transactionReference: verification.transactionReference,
          isDuplicate: confirmResult.isDuplicate,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  app.post("/api/v1/payments/paytm/callback", handlePaytmCallback);
  app.get("/api/v1/payments/paytm/callback", handlePaytmCallback);

  app.post("/api/v1/payments/paytm/webhook", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const headers = req.headers as Record<string, string>;
      const result = await paytmProvider.processWebhook(headers, req.body);

      if (!result.processed) {
        res.status(400).json({ success: false, error: { message: result.message } });
        return;
      }

      const order = result.orderNumber && await repo.findOrderByOrderNumber(result.orderNumber);
      if (!order || result.currency !== "INR" || result.amount !== order.totalAmount) {
        res.status(400).json({ success: false, error: { message: "Payment details do not match the order." } });
        return;
      }
      if (result.status === OrderPaymentStatus.PAID && result.transactionReference) {
        await repo.confirmOrderPayment(order.id, result.transactionReference, "paytm", req.body);
      } else if (result.status === OrderPaymentStatus.FAILED) {
        await repo.failOrderPayment(order.id, "Failed via webhook");
      }

      res.status(200).json({ success: true, message: result.message });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/payments/status/:orderReference", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ref = Array.isArray(req.params.orderReference) ? req.params.orderReference[0] : req.params.orderReference;
      let order = await repo.findCustomerOrderById(ref);
      if (!order) {
        order = await repo.findOrderByOrderNumber(ref);
      }

      if (!order) {
        res.status(404).json({ success: false, error: { message: "Order not found." } });
        return;
      }

      OwnershipGuard.assertCustomerOwnership(req.user!, order.customerId, "Order");

      res.status(200).json({
        success: true,
        data: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          paymentStatus: order.paymentStatus,
          totalAmount: order.totalAmount,
          currency: "INR",
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // --------------------------------------------------------------------------
  // SUPER ADMIN API & INTEGRATIONS CONTROL CENTER
  // --------------------------------------------------------------------------
  app.get("/api/v1/admin/integrations", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const integrations = integrationManager.getMaskedIntegrations();
      res.status(200).json({
        success: true,
        data: {
          activePaymentProvider: integrationManager.getActivePaymentProviderId(),
          integrations,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.put("/api/v1/admin/integrations/:id/config", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const integrationId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      integrationManager.updateConfig(integrationId, req.body, req.user!.userId);

      await auditLogger.logSecurityEvent({
        actorId: req.user!.userId,
        actorRole: UserRole.SUPER_ADMIN,
        action: "INTEGRATION_CONFIG_UPDATED",
        targetType: "Integration",
        targetId: integrationId,
        clientIp: req.ip,
        details: { integrationId, updatedFields: Object.keys(req.body) },
      });

      res.status(200).json({
        success: true,
        message: `Configuration updated for ${integrationId}.`,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/v1/admin/integrations/:id/credentials", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const integrationId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      integrationManager.replaceCredentials(integrationId, req.body, req.user!.userId);

      await auditLogger.logSecurityEvent({
        actorId: req.user!.userId,
        actorRole: UserRole.SUPER_ADMIN,
        action: "INTEGRATION_CREDENTIAL_ROTATED",
        targetType: "Integration",
        targetId: integrationId,
        clientIp: req.ip,
        details: { integrationId, credentialFields: Object.keys(req.body) },
      });

      res.status(200).json({
        success: true,
        message: `Credentials replaced securely and encrypted at rest for ${integrationId}.`,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/v1/admin/integrations/:id/test", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const integrationId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

      let testResult;
      if (integrationId === "paytm") {
        testResult = await paytmProvider.testConnection();
        integrationManager.recordTestResult(
          integrationId,
          testResult.status,
          testResult.diagnosticMessage,
          req.user!.userId
        );
      } else {
        testResult = {
          success: false,
          status: "NOT_INTEGRATED",
          diagnosticMessage: `Adapter for '${integrationId}' is not yet implemented.`,
          testedAt: new Date(),
        };
      }

      await auditLogger.logSecurityEvent({
        actorId: req.user!.userId,
        actorRole: UserRole.SUPER_ADMIN,
        action: "INTEGRATION_TEST_EXECUTED",
        targetType: "Integration",
        targetId: integrationId,
        clientIp: req.ip,
        details: { integrationId, status: testResult.status },
      });

      res.status(200).json({ success: true, data: testResult });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/v1/admin/integrations/payments/switch-provider", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const { targetProviderId } = req.body;
      if (!targetProviderId) {
        res.status(400).json({ success: false, error: { message: "targetProviderId is required." } });
        return;
      }

      integrationManager.switchActivePaymentProvider(targetProviderId, req.user!.userId);

      await auditLogger.logSecurityEvent({
        actorId: req.user!.userId,
        actorRole: UserRole.SUPER_ADMIN,
        action: "ACTIVE_PAYMENT_GATEWAY_SWITCHED",
        targetType: "PaymentGateway",
        targetId: targetProviderId,
        clientIp: req.ip,
        details: { targetProviderId },
      });

      res.status(200).json({
        success: true,
        message: `Payment provider safely switched to ${targetProviderId}.`,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/admin/integrations/history", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const history = integrationManager.getAuditHistory();
      res.status(200).json({ success: true, count: history.length, data: history });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/admin/integrations/logs", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const logs = integrationManager.getIntegrationLogs();
      res.status(200).json({ success: true, count: logs.length, data: logs });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/v1/admin/payments/transactions", authenticate, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      RbacGuard.assertSuperAdmin(req.user!);
      const txns = await repo.listPaymentTransactions();
      res.status(200).json({ success: true, count: txns.length, data: txns });
    } catch (err) {
      next(err);
    }
  });

  // --------------------------------------------------------------------------
  // MULTI-PAGE FRONTEND ROUTE FALLBACK (SPA / Client-Side Navigation)
  // Serves index.html for all non-API GET requests so client routing works directly
  // --------------------------------------------------------------------------
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET") {
      return next();
    }

    // If it's an API route that was not matched, pass to 404 handler
    if (req.path.startsWith("/api/")) {
      res.status(404).json({
        success: false,
        error: { code: "NOT_FOUND", message: `API endpoint ${req.method} ${req.path} not found.` },
        meta: { requestId: req.requestId },
      });
      return;
    }

    // Serve public/index.html for all page views
    if (sendPublicShell(req, res, "/index.html")) return;
    const indexPath = path.join(publicRoot, "index.html");
    res.sendFile(indexPath, (err) => {
      if (err) next(err);
    });
  });

  // --------------------------------------------------------------------------
  // CENTRALIZED ERROR HANDLER (NO STACK TRACE LEAKAGE)
  // --------------------------------------------------------------------------
  app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
    let statusCode = 500;
    let code = "INTERNAL_SERVER_ERROR";
    let message = "An internal server error occurred.";

    if (err instanceof AuthenticationRequiredError) {
      statusCode = 401;
      code = "AUTHENTICATION_REQUIRED";
      message = err.message;
    } else if (err instanceof AuthorizationError) {
      statusCode = 403;
      code = "FORBIDDEN";
      message = err.message;
    } else if (err instanceof ResourceNotFoundError) {
      statusCode = 404;
      code = "NOT_FOUND";
      message = err.message;
    } else if ((err as Error & { code?: string }).code === "P2002") {
      statusCode = 409;
      code = "ALREADY_IN_USE";
      message = "That value is already in use. Choose another.";
    } else if ("statusCode" in err && typeof (err as any).statusCode === "number") {
      statusCode = (err as any).statusCode;
      code = err.name.toUpperCase();
      message = err.message;
    } else if (
      err.message &&
      (err.message.includes("Checkout failed") ||
        err.message.includes("constraint") ||
        err.message.includes("Invalid price") ||
        err.message.includes("Selling price") ||
        err.message.includes("cost price") ||
        err.message.includes("stock quantity") ||
        err.message.includes("Invalid HSN") ||
        err.message.includes("HSN must be") ||
        err.message.includes("Invalid GST rate") ||
        err.message.includes("Permitted rates") ||
        err.message.includes("Paytm Payment Gateway is not configured") ||
        err.message.includes("Cannot initiate payment") ||
        err.message.includes("Cannot activate") ||
        err.message.includes("Merchant ID and Merchant Key are required") ||
        err.message.includes("cannot be lower than selling price"))
    ) {
      statusCode = 400;
      code = "VALIDATION_FAILED";
      message = err.message;
    }

    res.status(statusCode).json({
      success: false,
      error: { code, message },
      meta: { requestId: req.requestId },
    });
  });

  return app;
}
