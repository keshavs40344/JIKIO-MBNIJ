import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../src/server/app.js";
import { FoundationRepository } from "../src/database/repository.js";
import { TokenService } from "../src/auth/token.service.js";
import { UserRole, VerificationStatus } from "../src/types/auth.js";
import { LedgerEntryType, OrderPaymentStatus, ProductModerationStatus } from "../src/types/marketplace.js";
import { storefrontRouting } from "../src/storefront/channels.js";

afterEach(() => vi.unstubAllEnvs());

const address = { recipientName: "Demo Buyer", street: "Sample Road", city: "Delhi", state: "Delhi", postalCode: "110001", phone: "9999999999", country: "India" };

async function setup() {
  vi.stubEnv("JIKIO_STOREFRONT_BASE_DOMAIN", "jkio.example");
  vi.stubEnv("JIKIO_VERIFIED_STOREFRONT_HOSTS", '{"weaves.example":"banaras-heritage"}');
  const repo = new FoundationRepository(undefined, { seedDemoCatalog: true });
  const tokens = new TokenService("test-storefront-secret-for-local-checks-only", "15m");
  const createToken = async (id: string, role: UserRole) => {
    const email = id + "@test.example";
    await repo.createUser({ id, email, passwordHash: "unused", role, isActive: true, isMfaEnabled: false, createdAt: new Date(), updatedAt: new Date() });
    const sessionId = "session-" + id;
    await repo.createSession({ id: sessionId, userId: id, tokenHash: sessionId, createdAt: new Date(), expiresAt: new Date(Date.now() + 300000) });
    const profile = await repo.findSellerProfileByUserId(id);
    return tokens.signAccessToken({ userId: id, email, role, sessionId, sellerId: profile?.id ?? null });
  };
  const app = request(createApp({ repo, tokenService: tokens, allowSimulatedCheckout: true }));
  const banaras = await repo.findSellerProfileByStoreSlug("banaras-heritage");
  const jaipur = await repo.findSellerProfileByStoreSlug("jaipur-royal");
  if (!banaras || !jaipur) throw new Error("Missing seller fixtures.");
  const own = (await repo.listApprovedProducts({ storefrontSellerId: banaras.id }))[0];
  const other = (await repo.listApprovedProducts({ storefrontSellerId: jaipur.id }))[0];
  return { repo, app, banaras, jaipur, own, other, createToken, tokens };
}

describe("JIKIO sales channels", () => {
  it("rejects foreign variant identities and malformed edits atomically, with memory variant additions", async () => {
    const { repo, app, own, other, banaras, createToken } = await setup();
    const auth = "Bearer " + await createToken(banaras.userId, UserRole.APPROVED_SELLER);
    const primary = own.variants[0], foreign = other.variants[0];
    const route = "/api/v1/seller/products/" + own.product.id;
    const edit = (variant:typeof primary, stock = variant.availableStock) => ({
      id:variant.id,sku:variant.sku,price:variant.price,mrp:variant.mrp,availableStock:stock,
    });
    const send = (variants:unknown[])=>app.put(route).set("Authorization",auth).send({variants});
    const baseline = async () => JSON.parse(JSON.stringify([await repo.findVariantById(primary.id),await repo.findVariantById(foreign.id)]));
    const before = await baseline();
    await send([edit(primary,primary.availableStock+1),edit(foreign,foreign.availableStock+1)]).expect(400);
    await send([edit(primary,primary.availableStock+1),{...edit(primary),id:"unknown-variant"}]).expect(400);
    await send([edit(primary),edit(primary)]).expect(400);
    await send([{...edit(primary),availableStock:1.5}]).expect(400);
    for (const price of [0.001,1.234]) await send([{...edit(primary),price}]).expect(400);
    await send([{...edit(primary),availableStock:1000001}]).expect(400);
    await send([{...edit(primary),reservedStock:2}]).expect(400);
    await app.post("/api/v1/seller/products").set("Authorization",auth).send({title:"Forged variant",categoryId:own.product.categoryId,
      variants:[{...edit(foreign),productId:other.product.id}]}).expect(400);
    expect(await baseline()).toEqual(before);
    // The repository itself must enforce the tenant and atomicity even without API parsing.
    await expect(repo.updateProduct(own.product.id,{},[edit(primary,primary.availableStock+1),edit(foreign)])).rejects.toThrow(/variant ID/);
    expect(await baseline()).toEqual(before);
    const fresh={sku:"PHASE5-NEW-SIZE",price:primary.price,mrp:primary.mrp,availableStock:2};
    await send([fresh]).expect(200);
    const newVariant=(await repo.findVariantsByProductId(own.product.id)).find(v=>v.sku===fresh.sku);
    expect(newVariant).toMatchObject({productId:own.product.id,availableStock:2,reservedStock:0});
    await send([{...fresh,id:newVariant!.id,availableStock:3,expectedAvailableStock:2}]).expect(200);
    expect((await repo.findVariantById(newVariant!.id))?.availableStock).toBe(3);
    expect(await baseline()).toEqual(before);
  });

  it("rejects stale stock adjustments and cannot overwrite a checkout through listing edits", async () => {
    const {repo,app,own,banaras,createToken}=await setup();
    const seller="Bearer "+await createToken(banaras.userId,UserRole.APPROVED_SELLER);
    const buyer="Bearer "+await createToken("stock-buyer",UserRole.CUSTOMER);
    const v=own.variants[0],original=v.availableStock;
    const stockUrl="/api/v1/seller/variants/"+v.id+"/stock";
    const patch=(body:object)=>app.patch(stockUrl).set("Authorization",seller).send(body);
    await patch({availableStock:original+1}).expect(400);
    await patch({availableStock:1000001,expectedAvailableStock:original}).expect(400);
    await app.post("/api/v1/checkout/create-order").set("Authorization",buyer)
      .send({items:[{variantId:v.id,quantity:1}],shippingAddress:address,paymentMethod:"DEMO"}).expect(201);
    await patch({availableStock:original+1,expectedAvailableStock:original}).expect(409);
    await app.put("/api/v1/seller/products/"+own.product.id).set("Authorization",seller).send({
      variants:[{id:v.id,sku:v.sku,price:v.price,mrp:v.mrp,availableStock:original}]
    }).expect(409);
    expect((await repo.findVariantById(v.id))?.availableStock).toBe(original-1);
    const results=await Promise.all([patch({availableStock:original+1,expectedAvailableStock:original-1}),patch({availableStock:original+2,expectedAvailableStock:original-1})]);
    expect(results.map(r=>r.status).sort()).toEqual([200,409]);
    expect([original+1,original+2]).toContain((await repo.findVariantById(v.id))?.availableStock);
  });

  it("allows explicit demo cancellation once, validates reasons and rejects live, foreign and unpaid packages", async () => {
    const { repo, app, own, banaras, jaipur, createToken, tokens } = await setup();
    const buyerId = "cancel-buyer";
    const buyer = "Bearer " + await createToken(buyerId, UserRole.CUSTOMER);
    const seller = "Bearer " + await createToken(banaras.userId, UserRole.APPROVED_SELLER);
    const second = "Bearer " + await createToken(jaipur.userId, UserRole.APPROVED_SELLER);
    const admin = "Bearer " + await createToken("cancel-admin", UserRole.SUPER_ADMIN);
    const variantId = own.variants[0].id;
    const stock = async () => (await repo.findVariantById(variantId))?.availableStock;
    const before = await stock();
    const placed = await app.post("/api/v1/checkout/create-order").set("Authorization",buyer)
      .send({items:[{variantId,quantity:1}],shippingAddress:address,paymentMethod:"DEMO"}).expect(201);
    const id = placed.body.data.id;
    const orders = async (server = app) => (await server.get("/api/v1/seller/orders").set("Authorization",seller).expect(200)).body.data;
    const row = (await orders()).find((x:{parentOrderId:string})=>x.parentOrderId===id);
    expect(row.cancellationAllowed).toBe(true);
    expect(row.orderPaymentMethod).toBeUndefined();
    const cancelPath = (partId:string) => "/api/v1/seller/sub-orders/"+partId+"/cancel";
    const cancel = (auth:string, body:object = {reason:"Stock unavailable"}, server=app) => server.post(cancelPath(row.id)).set("Authorization",auth).send(body);
    const beforeLedger = await repo.listSellerLedger(banaras.id);
    await cancel(second).expect(404);
    await cancel(buyer).expect(403);
    await cancel(admin).expect(403);
    for(const bad of [{reason:{}},{reason:" "},{reason:"x".repeat(201)},{reason:"OK",extra:true}]) await cancel(seller,bad).expect(400);
    const disabled = request(createApp({repo,tokenService:tokens,allowSimulatedCheckout:false}));
    expect((await orders(disabled)).find((x:{id:string})=>x.id===row.id).cancellationAllowed).toBe(false);
    await cancel(seller,{reason:"Stock unavailable"},disabled).expect(409);
    expect(await stock()).toBe((before ?? 0)-1);
    expect(await repo.listSellerLedger(banaras.id)).toEqual(beforeLedger);
    // Duplicate simultaneous submissions must never restore inventory or credit twice.
    const attempts = await Promise.all([cancel(seller),cancel(seller)]);
    expect(attempts.map(x=>x.status).sort()).toEqual([200,409]);
    expect(await stock()).toBe(before);
    const ledger = await repo.listSellerLedger(banaras.id);
    expect(ledger.filter(x=>x.subOrderId===row.id && x.entryType===LedgerEntryType.RETURN_DEBIT)).toHaveLength(1);
    expect((await orders()).find((x:{id:string})=>x.id===row.id)).toMatchObject({status:"CANCELLED",cancellationAllowed:false});
    for (const [paymentMethod,paymentStatus] of [["CARD",OrderPaymentStatus.PAID],["DEMO",OrderPaymentStatus.PENDING]] as const) {
      const fixture=await repo.createCustomerOrder(buyerId,buyerId+"@test.example",[{variantId,quantity:1}],address,paymentStatus,{paymentMethod});
      const part=fixture.subOrders[0];
      expect((await orders()).find((x:{id:string})=>x.id===part.id).cancellationAllowed).toBe(false);
      const snapshot=await stock(), entries=await repo.listSellerLedger(banaras.id);
      await app.post(cancelPath(part.id)).set("Authorization",seller).send({reason:"Order correction"}).expect(409);
      expect(await stock()).toBe(snapshot);
      expect(await repo.listSellerLedger(banaras.id)).toEqual(entries);
    }
  });

  it("saves private seller drafts, validates input and protects concurrent revisions", async () => {
    const { repo, app, own, other, banaras, jaipur, createToken } = await setup();
    const seller = "Bearer " + await createToken(banaras.userId, UserRole.APPROVED_SELLER);
    const second = "Bearer " + await createToken(jaipur.userId, UserRole.APPROVED_SELLER);
    const customer = "Bearer " + await createToken("draft-buyer", UserRole.CUSTOMER);
    const url = "/api/v1/seller/storefront/draft";
    const config = { headline: "Private draft marker", intro: "New collection", theme: "wine", featuredSlug: own.product.slug };
    const get = (auth: string) => app.get(url).set("Authorization", auth);
    const save = (auth: string, value: unknown) => app.put(url).set("Authorization", auth).send(JSON.stringify(value)).set("Content-Type", "application/json");
    await app.get(url).expect(401);
    await get(customer).expect(403);
    await save(customer, { expectedRevision: 0, config }).expect(403);
    const empty = await get(seller).expect(200);
    expect(empty.body.data).toBeNull();
    expect(empty.headers["cache-control"]).toContain("no-store");
    for (const invalid of [
      null, [], "bad", { expectedRevision: "0", config }, { expectedRevision: -1, config },
      { expectedRevision: 0.1, config }, { expectedRevision: 2147483647, config },
      { expectedRevision: 0, sellerId: jaipur.id, config },
      ...[
        { headline: null }, { headline: "" }, { headline: "x".repeat(81) }, { intro: null },
        { theme: "blue" }, { featuredSlug: other.product.slug }, { featuredSlug: 123 },
        { seoTitle: null }, { seoDescription: null }, { seoDescription: {} },
        { featuredSections: "hero" }, { featuredSections: [null] }, { featuredSections: [{}] },
        { featuredSections: ["hero", "hero"] }, { featuredSections: ["unsupported"] }, { published: true },
      ].map(patch => ({ expectedRevision: 0, config: { ...config, ...patch } })),
    ]) await save(seller, invalid).expect(400);
    expect((await get(seller).expect(200)).body.data).toBeNull();

    const first = await Promise.all([save(seller, { expectedRevision: 0, config }), save(seller, { expectedRevision: 0, config })]);
    expect(first.map(result => result.status).sort()).toEqual([200, 409]);
    const created = first.find(result => result.status === 200)!.body.data;
    expect(created).toMatchObject({ ...config, revision: 1, seoTitle: "", seoDescription: "", featuredSections: [] });
    expect(created).not.toHaveProperty("sellerId");
    expect((await get(second).expect(200)).body.data).toBeNull();
    await save(second, { expectedRevision: 1, config: { ...config, featuredSlug: null } }).expect(409);
    await save(second, { expectedRevision: 0, config: { ...config, headline: "Other private draft", featuredSlug: null } }).expect(200);

    const concurrent = await Promise.all([
      save(seller, { expectedRevision: 1, config: { ...config, headline: "First revision candidate", featuredSections: ["hero", "catalogue"] } }),
      save(seller, { expectedRevision: 1, config: { ...config, headline: "Second revision candidate", featuredSections: ["about"] } }),
    ]);
    expect(concurrent.map(result => result.status).sort()).toEqual([200, 409]);
    const winner = concurrent.find(result => result.status === 200)!.body.data;
    expect(winner.revision).toBe(2);
    expect((await get(seller).expect(200)).body.data).toEqual(winner);
    expect((await get(second).expect(200)).body.data.headline).toBe("Other private draft");
    const publicStore = await app.get("/api/v1/sellers/banaras-heritage").expect(200);
    expect(JSON.stringify(publicStore.body)).not.toContain(winner.headline);
    await repo.updateProduct(own.product.id, { storeListed: false });
    await save(seller, { expectedRevision: 2, config }).expect(400);
    expect((await get(seller).expect(200)).body.data.revision).toBe(2);
    await save(seller, { expectedRevision: 2, config: { ...config, featuredSlug: null } }).expect(200);
  });

  it("resolves only exact verified aliases and first-level platform subdomains", () => {
    const routing = storefrontRouting("jkio.example", '{"garments.example":"rohitgarments"}');
    expect(routing.resolve("rohitgarments.jkio.example:443")).toBe("rohitgarments");
    expect(routing.resolve("GARMENTS.EXAMPLE")).toBe("rohitgarments");
    for (const host of ["garments.example.forged.example", "www.jkio.example", "a.b.jkio.example", "rohitgarments.jkio.example.forged.example"]) expect(routing.resolve(host)).toBeUndefined();
    expect(routing.canRequest("jkio.example")).toBe(false);
    expect(routing.canRequest("garments.example")).toBe(false);
    expect(routing.canRequest("new-shop.example")).toBe(true);
  });

  it("limits search, product links, reviews and seller listing to the correct channel", async () => {
    const { repo, app, own, other, banaras } = await setup();
    await repo.updateProduct(own.product.id, { marketplaceListed: false });
    const marketplace = await app.get("/api/v1/products").query({ sellerId: banaras.id });
    expect(marketplace.body.data.map((row: any) => row.product.id)).not.toContain(own.product.id);
    const href = "/api/v1/products/" + own.product.slug;
    await app.get(href).expect(404);
    await app.get(href + "/reviews").expect(404);
    await app.get(href).query({ store: "banaras-heritage" }).expect(200);
    await app.get(href).set("Host", "weaves.example").expect(200);
    await app.get("/api/v1/storefront-context").set("Host", "weaves.example").expect(200).expect(res => expect(res.body.data.storeSlug).toBe("banaras-heritage"));
    await app.get("/api/v1/storefront-context").set("Host", "unknown.jkio.example").expect(404);
    await app.get("/api/v1/products/" + other.product.slug).set("Host", "banaras-heritage.jkio.example").expect(404);
    await app.get("/api/v1/sellers/jaipur-royal").set("Host", "weaves.example").expect(404);
    await app.get("/api/v1/sellers/banaras-heritage").expect(200).expect(res => expect(res.body.data.products.map((row: any) => row.product.id)).toContain(own.product.id));
    await repo.updateProductModerationStatus(own.product.id, ProductModerationStatus.REJECTED, "fixture");
    await app.get(href).set("Host", "weaves.example").expect(404);
  });

  it("shares inventory, rejects marketplace purchase of a store-only item and prevents cross-store order lines", async () => {
    const { repo, app, own, other, createToken } = await setup();
    await repo.updateProduct(own.product.id, { marketplaceListed: false });
    const items = [{ variantId: own.variants[0].id, quantity: 1 }];
    const requestOrder = { items, shippingAddress: address, paymentMethod: "DEMO" };
    const initial = own.variants[0].availableStock;
    await app.post("/api/v1/cart/reprice").send({ items }).expect(200).expect(res => expect(res.body.data.isValidForCheckout).toBe(false));
    await app.post("/api/v1/cart/reprice").set("Host", "weaves.example").send({ items }).expect(200).expect(res => expect(res.body.data.isValidForCheckout).toBe(true));
    await app.post("/api/v1/cart/reprice").set("Host", "weaves.example").send({ items: [...items, { variantId: other.variants[0].id, quantity: 1 }] }).expect(200).expect(res => expect(res.body.data.isValidForCheckout).toBe(false));
    const token = await createToken("buyer", UserRole.CUSTOMER);
    const rejected = await app.post("/api/v1/checkout/create-order").set("Authorization", "Bearer " + token).send(requestOrder);
    expect(rejected.status).toBeGreaterThanOrEqual(400);
    expect((await repo.findVariantById(items[0].variantId))?.availableStock).toBe(initial);
    await app.post("/api/v1/checkout/create-order").set("Authorization", "Bearer " + token).send({ ...requestOrder, storefront: "banaras-heritage" }).expect(201);
    expect((await repo.findVariantById(items[0].variantId))?.availableStock).toBe(initial - 1);
  });

  it("keeps private settlements off buyer responses and routes a valid cart only to its seller", async () => {
    const { app, own, banaras, jaipur, createToken } = await setup();
    const buyer = "Bearer " + await createToken("scoped-buyer", UserRole.CUSTOMER);
    const seller = "Bearer " + await createToken(banaras.userId, UserRole.APPROVED_SELLER);
    const other = "Bearer " + await createToken(jaipur.userId, UserRole.APPROVED_SELLER);
    const result = await app.post("/api/v1/checkout/create-order").set("Authorization", buyer)
      .send({ items: [{ variantId: own.variants[0].id, quantity: 1, price: 0 }],
        shippingAddress: address, paymentMethod: "DEMO", storefront: "banaras-heritage" }).expect(201);
    const [part] = result.body.data.subOrders;
    expect(part.subtotal).toBeGreaterThan(0);
    for (const key of ["commissionAmount", "commissionRate", "netSellerAmount"]) {
      expect(part).not.toHaveProperty(key);
    }
    for (const route of ["orders", "settlements"]) {
      await app.get("/api/v1/seller/" + route).set("Authorization", buyer).expect(403);
    }
    const orders = (auth: string) => app.get("/api/v1/seller/orders").set("Authorization", auth).expect(200);
    expect((await orders(seller)).body.data).toContainEqual(expect.objectContaining({ id: part.id }));
    expect((await orders(other)).body.data).not.toContainEqual(expect.objectContaining({ id: part.id }));
  });

  it("scopes seller returns to owned packages and never exposes customer or owner notes", async () => {
    const {repo,app,own,other,banaras,jaipur,createToken}=await setup();
    const buyer="Bearer "+await createToken("seller-return-buyer",UserRole.CUSTOMER);
    const seller="Bearer "+await createToken(banaras.userId,UserRole.APPROVED_SELLER);
    const second="Bearer "+await createToken(jaipur.userId,UserRole.APPROVED_SELLER);
    const admin="Bearer "+await createToken("seller-return-admin",UserRole.SUPER_ADMIN);
    const url="/api/v1/seller/returns";
    const place=async (variantId:string, auth:string) => {
      const result=await app.post("/api/v1/checkout/create-order").set("Authorization",buyer)
        .send({items:[{variantId,quantity:1}],shippingAddress:address,paymentMethod:"DEMO"}).expect(201);
      const orders=await app.get("/api/v1/seller/orders").set("Authorization",auth).expect(200);
      const part=orders.body.data.find((entry:{parentOrderId:string})=>entry.parentOrderId===result.body.data.id);
      expect(part).toBeDefined();
      for(const status of ["PROCESSING","DISPATCHED","IN_TRANSIT","DELIVERED"]) await app.put("/api/v1/seller/orders/"+part.id+"/fulfill")
        .set("Authorization",auth).send({status}).expect(200);
      await app.post("/api/v1/customer/orders/"+result.body.data.id+"/returns").set("Authorization",buyer)
        .send({orderItemId:part.items[0].id,quantity:1,reason:"DAMAGED",notes:"Private buyer note"}).expect(201);
      return part;
    };
    const first=await place(own.variants[0].id,seller);
    const secondPart=await place(other.variants[0].id,second);
    await app.get(url).expect(401);
    await app.get(url).set("Authorization",buyer).expect(403);
    await app.get(url).set("Authorization",admin).expect(403);
    await app.get(url).set("Authorization",seller).query({sellerId:jaipur.id}).expect(400);
    await app.get(url).set("Authorization",seller).query({offset:-1}).expect(400);
    await app.get(url).set("Authorization",seller).query({status:"INVALID"}).expect(400);
    const get= (auth:string, status="ALL",offset=0)=>app.get(url).set("Authorization",auth).query({status,offset}).expect(200);
    const firstPage=await get(seller);
    expect(firstPage.headers["cache-control"]).toContain("no-store");
    expect(firstPage.body.data).toHaveLength(1);
    expect(firstPage.body.data[0]).toMatchObject({subOrderNumber:first.subOrderNumber,status:"REQUESTED",items:[expect.objectContaining({quantity:1})]});
    expect(JSON.stringify(firstPage.body)).not.toContain("Private buyer note");
    expect(firstPage.body.data[0]).not.toHaveProperty("customerId");
    expect(firstPage.body.data[0]).not.toHaveProperty("response");
    expect(firstPage.body.data[0].items[0]).not.toHaveProperty("orderItemId");
    expect((await get(second)).body.data).toHaveLength(1);
    expect((await get(second)).body.data[0].subOrderNumber).toBe(secondPart.subOrderNumber);
    expect((await get(seller,"APPROVED")).body.data).toEqual([]);
    expect((await get(seller,"ALL",20)).body.data).toEqual([]);
    const id=firstPage.body.data[0].id;
    await app.patch("/api/v1/admin/returns/"+id).set("Authorization",seller).send({decision:"APPROVED"}).expect(403);
    await app.patch("/api/v1/admin/returns/"+id).set("Authorization",admin).send({decision:"REJECTED",response:"Owner-only note"}).expect(200);
    expect((await get(seller,"REQUESTED")).body.data).toEqual([]);
    const rejected=await get(seller,"REJECTED");
    expect(rejected.body.data).toHaveLength(1);
    expect(JSON.stringify(rejected.body)).not.toContain("Owner-only note");
    const row=(await repo.listSellerOrderReturns(banaras.id,undefined,0))[0];
    const bounded=vi.spyOn(repo,"listSellerOrderReturns").mockResolvedValue(Array.from({length:21},(_,i)=>({...row,id:"fixture-"+i})));
    try {
      const cap=await get(seller,"ALL",10000);
      expect(cap.body.data).toHaveLength(20);
      expect(cap.body.hasMore).toBe(false);
      expect((await get(seller,"ALL",9980)).body.hasMore).toBe(true);
    } finally { bounded.mockRestore(); }
  });

  it("restricts staff counts to the invited account and supports revocation",async()=>{
    const {app,banaras,jaipur,createToken}=await setup();
    const owner="Bearer "+await createToken(banaras.userId,UserRole.APPROVED_SELLER);
    const other="Bearer "+await createToken(jaipur.userId,UserRole.APPROVED_SELLER);
    const member="Bearer "+await createToken("staff-a",UserRole.CUSTOMER);
    const stranger="Bearer "+await createToken("staff-b",UserRole.CUSTOMER);
    const team="/api/v1/seller/staff";
    const invite=()=>app.post(team).set("Authorization",owner).send({memberId:"staff-a"});
    await app.post(team).set("Authorization",member).send({memberId:"staff-b"}).expect(403);
    await app.post(team).set("Authorization",owner).send({memberId:"staff-a",role:"SUPER_ADMIN"}).expect(400);
    const id=(await invite().expect(201)).body.data.id;
    await invite().expect(409);
    const url="/api/v1/customer/staff/"+id;
    const counts=(auth:string)=>app.get(url+"/summary").set("Authorization",auth);
    await counts(member).expect(404);
    await app.post(url+"/accept").set("Authorization",stranger).expect(404);
    await app.post(url+"/accept").set("Authorization",member).expect(200);
    await app.delete(team+"/"+id).set("Authorization",other).expect(404);
    await counts(stranger).expect(404);
    const result=await counts(member).expect(200);
    expect(Object.keys(result.body.data).sort()).toEqual(["lowStock","openOrders","soldOut"]);
    await app.get("/api/v1/seller/orders").set("Authorization",member).expect(403);
    await app.delete(team+"/"+id).set("Authorization",owner).expect(200);
    await counts(member).expect(404);
    const again=(await invite().expect(201)).body.data.id;
    expect(again).not.toBe(id);
    await app.delete("/api/v1/customer/staff/"+again).set("Authorization",member).expect(200);
    expect((await app.get(team).set("Authorization",owner)).body.data).toEqual([]);
  });

  it("rejects malformed or oversized carts before repository or checkout work", async () => {
    const { repo, app, own, createToken } = await setup();
    const token = await createToken("cart-contract-buyer", UserRole.CUSTOMER);
    const id = own.variants[0].id;
    const initial = own.variants[0].availableStock;
    const reprice = vi.spyOn(repo, "repriceCart");
    const create = vi.spyOn(repo, "createCustomerOrder");
    const malformed = [null, {}, [null],
      [{ variantId: ` ${id}`, quantity: 1 }], [{ variantId: `${id} `, quantity: 1 }], [{ variantId: "", quantity: 1 }],
      [{ variantId: " ", quantity: 1 }], [{ variantId: "x".repeat(129), quantity: 1 }],
      [{ variantId: id, quantity: "1" }], [{ variantId: id, quantity: 0 }],
      [{ variantId: id, quantity: -1 }], [{ variantId: id, quantity: 1.5 }],
      [{ variantId: id, quantity: Number.MAX_SAFE_INTEGER + 1 }],
      Array.from({ length: 101 }, () => ({ variantId: id, quantity: 1 }))];
    for (const items of malformed) {
      await app.post("/api/v1/cart/reprice").send({ items }).expect(400)
        .expect(res => expect(res.body.error.code).toBe("INVALID_CART_ITEMS"));
      await app.post("/api/v1/checkout/create-order").set("Authorization", "Bearer " + token)
        .send({ items, shippingAddress: address, paymentMethod: "DEMO" }).expect(400)
        .expect(res => expect(res.body.error.code).toBe("INVALID_CART_ITEMS"));
    }
    expect(reprice).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect((await repo.findVariantById(id))?.availableStock).toBe(initial);
    await app.post("/api/v1/cart/reprice").send({ items: [] }).expect(200)
      .expect(res => expect(res.body.data.isValidForCheckout).toBe(false));
    await app.post("/api/v1/cart/reprice").send({ items: [{ variantId: id, quantity: 1, price: 0 }] }).expect(200);
    expect(reprice).toHaveBeenLastCalledWith([{ variantId: id, quantity: 1 }], undefined);
  });

  it("keeps a marketplace-only listing off the shop during partial channel edits", async () => {
    const { repo, app, own, banaras, createToken } = await setup();
    const auth = "Bearer " + await createToken(banaras.userId, UserRole.APPROVED_SELLER);
    const patch = (body: object) => app.patch("/api/v1/seller/products/" + own.product.id + "/channel")
      .set("Authorization", auth).send(body);
    const href = "/api/v1/products/" + own.product.slug;
    const marketOnly = { marketplaceListed: true, storeListed: false };
    await patch(marketOnly).expect(200);
    await patch({ marketplaceListed: true }).expect(200).expect(res => {
      expect(res.body.data).toEqual(marketOnly);
    });
    await patch({ marketplaceListed: false }).expect(400);
    await patch({ marketplaceListed: true, storeListed: null }).expect(400);
    await patch({ marketplaceListed: false, storeListed: false }).expect(400);
    expect(await repo.findProductById(own.product.id)).toMatchObject(marketOnly);
    await app.get(href).expect(200);
    await app.get(href).set("Host", "weaves.example").expect(404);
    await patch({ marketplaceListed: false, storeListed: true }).expect(200);
    await app.get(href).expect(404);
    await app.get(href).set("Host", "weaves.example").expect(200);
  });

  it("persists seller requests without attaching unverified domains and rejects edits to another seller's listing", async () => {
    const { repo, app, own, other, banaras, createToken } = await setup();
    const token = await createToken(banaras.userId, UserRole.APPROVED_SELLER);
    const auth = "Bearer " + token;
    const route = "/api/v1/seller/products/";
    await app.patch(route + other.product.id + "/channel").set("Authorization", auth).send({ marketplaceListed: false }).expect(404);
    await app.patch(route + own.product.id + "/channel").set("Authorization", auth).send({ marketplaceListed: "false" }).expect(400);
    await app.patch(route + own.product.id + "/channel").set("Authorization", auth).send({ marketplaceListed: false }).expect(200);
    expect((await repo.findProductById(own.product.id))?.marketplaceListed).toBe(false);
    await app.put("/api/v1/seller/storefront/domain-request").set("Authorization", auth).send({ domain: "new-weaves.example" }).expect(200);
    await app.get("/api/v1/seller/storefront").set("Authorization", auth).expect(200).expect(res => {
      expect(res.body.data.requestedStoreDomain).toBe("new-weaves.example");
      expect(res.body.data.customDomains).toEqual(["https://weaves.example/"]);
    });
    await app.get("/api/v1/storefront-context").set("Host", "new-weaves.example").expect(200).expect(res => expect(res.body.data).toBe(null));
    await repo.updateSellerStatus(banaras.id, VerificationStatus.REJECTED, "fixture-admin");
    await app.get("/api/v1/storefront-context").set("Host", "weaves.example").expect(404);
  });
});

it("stores seller measurements with tenant, revision, variant size and publication checks",async()=>{
  const {app,own,other,banaras,createToken}=await setup();
  const auth="Bearer "+await createToken(banaras.userId,UserRole.APPROVED_SELLER);
  const url=(id:string)=>"/api/v1/seller/products/"+id+"/size-chart";
  const save=(rows:unknown,revision=0)=>app.put(url(own.product.id)).set("Authorization",auth).send({revision,rows});
  const size=own.variants[0].sizeName;
  const rows=[{size,length:101.6,width:45}];
  await app.get(url(own.product.id)).expect(401);
  await app.get(url(other.product.id)).set("Authorization",auth).expect(404);
  await app.put(url(other.product.id)).set("Authorization",auth).send({revision:0,rows}).expect(404);
  for(const bad of [[{size}], [{size,length:0}], [{size,waist:12.34}], [...rows,...rows], [{size:"fake",length:82}], [{size,length:23,foo:1}]]){
    await save(bad).expect(400);
  }
  const writes=await Promise.all([save(rows),save(rows)]);
  expect(writes.map(x=>x.status).sort()).toEqual([200,409]);
  const product="/api/v1/products/"+own.product.slug+"?store="+banaras.id;
  expect((await app.get(product).expect(200)).body.data.sizeChart).toEqual(rows);
  await save([],1).expect(200);
  expect((await app.get(product).expect(200)).body.data.sizeChart).toEqual([]);
});

it("restricts public PIN estimates to the listing seller and rejects reversed ranges",async()=>{
  const {repo,banaras,own,other}=await setup();
  const listing=async(days:number[],slug:string)=>{
    vi.stubEnv("IKIO_PUBLIC_TRANSIT_JSON",JSON.stringify({[banaras.id]:{"110001":days}}));
    const response=await request(createApp({repo})).get("/api/v1/products/"+slug).expect(200);
    return response.body.data.transit;
  };
  expect(await listing([2,4],own.product.slug)).toEqual({"110001":[2,4]});
  expect(await listing([2,4],other.product.slug)).toBeUndefined();
  expect(await listing([4,2],own.product.slug)).toBeUndefined();
});

it("checks exchange ownership, stock, inspection and single dispatch",async()=>{
    const {repo,app,own,other,banaras,jaipur,createToken}=await setup();
    const buyer="Bearer "+await createToken("seller-return-buyer",UserRole.CUSTOMER);
    const seller="Bearer "+await createToken(banaras.userId,UserRole.APPROVED_SELLER);
    const second="Bearer "+await createToken(jaipur.userId,UserRole.APPROVED_SELLER);
    const admin="Bearer "+await createToken("seller-return-admin",UserRole.SUPER_ADMIN);
    const url="/api/v1/seller/returns";
    const place=async (variantId:string, auth:string) => {
      const result=await app.post("/api/v1/checkout/create-order").set("Authorization",buyer)
        .send({items:[{variantId,quantity:1}],shippingAddress:address,paymentMethod:"DEMO"}).expect(201);
      const orders=await app.get("/api/v1/seller/orders").set("Authorization",auth).expect(200);
      const part=orders.body.data.find((entry:{parentOrderId:string})=>entry.parentOrderId===result.body.data.id);
      expect(part).toBeDefined();
      for(const status of ["PROCESSING","DISPATCHED","IN_TRANSIT","DELIVERED"]) await app.put("/api/v1/seller/orders/"+part.id+"/fulfill")
        .set("Authorization",auth).send({status}).expect(200);
      await app.post("/api/v1/customer/orders/"+result.body.data.id+"/returns").set("Authorization",buyer)
        .send({orderItemId:part.items[0].id,quantity:1,reason:"EXCHANGE",notes:"Private buyer note"}).expect(201);
      return part;
    };
    const first=await place(own.variants[0].id,seller);

    const route="/api/v1/admin/returns";
    const id=(await app.get(route).set("Authorization",admin)).body.data[0].id;
    const update=(data:object,token=admin)=>app.patch(route+"/"+id+"/exchange").set("Authorization",token).send(data);
    const inspect={stage:"INSPECTED"};
    await update(inspect,seller).expect(403);
    await update(inspect,buyer).expect(403);
    await update(inspect).expect(409);
    await app.patch(route+"/"+id).set("Authorization",admin).send({decision:"APPROVED"}).expect(200);
    const target=own.variants[1];
    const send={stage:"DISPATCHED",sku:target.sku,tracking:"TEST-1"};
    await update(send).expect(409);
    await update(inspect).expect(200);
    await update({...send,sku:other.variants[0].sku}).expect(409);
    await update({...send,tracking:""}).expect(400);
    const stock=async()=>(await repo.findVariantById(target.id))!.availableStock;
    const prior=await stock();
    const results=await Promise.all([update(send),update(send)]);
    expect(results.map(r=>r.status).sort()).toEqual([200,409]);
    expect(await stock()).toBe(prior-1);
    await update({stage:"DELIVERED"}).expect(200);
    await update(send).expect(409);
    const history=await app.get("/api/v1/customer/returns").set("Authorization",buyer).expect(200);
    expect(history.body.data[0]).toMatchObject({exchangeStage:"DELIVERED",exchangeTracking:"TEST-1",replacementSku:target.sku});
});

it("requires owner video approval for the exact revision and enforces channel and seller boundaries",async()=>{
  const {app,own,other,banaras,createToken}=await setup();
  const seller="Bearer "+await createToken(banaras.userId,UserRole.APPROVED_SELLER);
  const owner="Bearer "+await createToken("video-owner",UserRole.SUPER_ADMIN);
  const url="/api/v1/seller/products/"+own.product.id+"/video";
  const queue="/api/v1/admin/product-videos";
  const buyer="/api/v1/products/"+own.product.slug+"/questions";
  const visible=async()=>(await app.get(buyer).expect(200)).body.videoId;
  const submit=(revision:number,videoId="SampleVid01")=>app.put(url).set("Authorization",seller).send({revision,videoId,rightsConfirmed:true});
  const decide=(revision:number,decision="APPROVED",token=owner)=>app.patch(queue+"/"+own.product.id).set("Authorization",token).send({revision,decision});
  await app.get(url).expect(401);
  await app.get(queue).set("Authorization",seller).expect(403);
  await app.put("/api/v1/seller/products/"+other.product.id+"/video").set("Authorization",seller)
    .send({revision:0,videoId:"SampleVid01",rightsConfirmed:true}).expect(404);
  await app.put(url).set("Authorization",seller).send({revision:0,videoId:"SampleVid01"}).expect(400);
  await submit(0,"javascript:").expect(400);
  const race=await Promise.all([submit(0),submit(0)]);
  expect(race.map(r=>r.status).sort()).toEqual([200,409]);
  expect(await visible()).toBeNull();
  expect((await app.get(queue).set("Authorization",owner)).body.data[0].revision).toBe(1);
  await decide(1,"APPROVED",seller).expect(403);
  await submit(1,"SampleVid02").expect(200);
  await decide(1).expect(409);
  await decide(2).expect(200);
  expect(await visible()).toBe("SampleVid02");
  await app.get(buyer+"?store="+other.product.sellerId).expect(404);
  await decide(3,"DECLINED").expect(200);
  expect(await visible()).toBeNull();
  await submit(4).expect(200);
  await decide(5).expect(200);
  await app.put(url).set("Authorization",seller).send({revision:6,withdraw:true}).expect(200);
  expect(await visible()).toBeNull();
  expect((await app.get(url).set("Authorization",seller)).body.data.reviewerId).toBeUndefined();
});
