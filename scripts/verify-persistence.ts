import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { MfaService } from "../src/auth/mfa.service.js";
import { TokenService } from "../src/auth/token.service.js";
import { createMarketplaceRepository } from "../src/database/repository-factory.js";
import { createApp } from "../src/server/app.js";
import { OrderPaymentStatus } from "../src/types/marketplace.js";
import { UserRole } from "../src/types/auth.js";
import { bootstrapSuperAdmin } from "./bootstrap-owner.js";

const url = process.env.DATABASE_URL;
if (!url || !["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname)) {
  throw new Error("Run this workflow against a fresh disposable local PostgreSQL database.");
}
process.env.IKIO_PUBLIC_SHIPPING_OFFER_JSON=JSON.stringify({code:"PERSISTTEST",
  from:new Date(Date.now()-60000).toISOString(),until:new Date(Date.now()+3600000).toISOString()});
process.env.IKIO_EMPTY_ACCOUNT_ERASURE="enabled";
const id = randomUUID().slice(0, 8);
const password = "Sample9!" + randomBytes(16).toString("hex");
process.env.MFA_ENCRYPTION_KEY = randomBytes(32).toString("hex");
process.env.OWNER_BOOTSTRAP_INVITE_TOKEN = randomBytes(32).toString("hex");
const jwtSecret = randomBytes(32).toString("hex");

function connect() {
  const result = createMarketplaceRepository(process.env);
  if (result.backend !== "postgres") throw new Error("Postgres was not selected.");
  const app = createApp({ repo: result.repo, tokenService: new TokenService(jwtSecret), allowSimulatedCheckout: true });
  return { repo: result.repo, api: request(app) };
}

let { repo, api } = connect();
try {
  await repo.initialize();
  const requiredCategories = ["cat_ethnic", "cat_wedding", "cat_women", "cat_men", "cat_kids", "cat_footwear", "cat_accessories", "cat_royal_jewelry"];
  const taxonomy = await api.get("/api/v1/categories").expect(200);
  for (const category of requiredCategories) assert.ok(taxonomy.body.data.some((entry: { id: string }) => entry.id === category), `Missing public category ${category}`);
  assert.equal(taxonomy.body.data.find((entry: { id: string }) => entry.id === "cat_royal_jewelry").productCount, 0);
  const ownerEmail = `owner-${id}@example.test`;
  const owner = await bootstrapSuperAdmin(repo, process.env.OWNER_BOOTSTRAP_INVITE_TOKEN, ownerEmail, password);
  assert.ok(owner.success && owner.totpSecret && owner.userId);
  const storedOwner = await repo.findUserById(owner.userId);
  assert.ok(storedOwner?.mfaSecret && MfaService.isEncryptedSecret(storedOwner.mfaSecret));
  assert.equal(storedOwner.role, UserRole.SUPER_ADMIN);
  const ownerLogin = await api.post("/api/v1/auth/admin/login")
    .send({ email: ownerEmail, password, totpCode: MfaService.generateCurrentTotp(owner.totpSecret) }).expect(200);
  const admin = `Bearer ${ownerLogin.body.data.accessToken}`;
  const login = async (role: string, register = false) => {
    const email = `${role}-${id}@example.test`;
    if (register) await api.post("/api/v1/auth/customer/register").send({ email, password }).expect(201);
    const session = await api.post("/api/v1/auth/customer/login").send({ email, password }).expect(200);
    return `Bearer ${session.body.data.accessToken}`;
  };
  const emptyBuyer=await login("empty",true);
  const inbox="/api/v1/customer/inquiries";
  await api.post("/api/v1/customer/deletion-request").set("Authorization",emptyBuyer).send({confirm:true}).expect(201);
  const removal=(await api.get(inbox).set("Authorization",emptyBuyer).expect(200)).body.data[0].id;
  for(const status of ["REVIEWING","CLEAR_ERASURE"]){
    await api.patch("/api/v1/admin/inquiries/"+removal).set("Authorization",admin).send({status}).expect(200);
  }
  await api.post(inbox+"/"+removal+"/erase").set("Authorization",emptyBuyer).send({confirm:"DELETE",password}).expect(409);
  await repo.prisma.buyerInquiry.update({where:{id:removal},data:{createdAt:new Date(Date.now()-31*86400000)}});
  await api.post(inbox+"/"+removal+"/erase").set("Authorization",emptyBuyer).send({confirm:"DELETE",password}).expect(200);
  assert.equal(await repo.findUserByEmail("empty-"+id+"@example.test"),null);
  await api.get(inbox).set("Authorization",emptyBuyer).expect(401);
  const applicant = await login("seller", true);
  const profile = await api.post("/api/v1/seller/onboard").set("Authorization", applicant)
    .send({ storeName: `Sample Store ${id}`, registeredAddress: "Sample address, New Delhi" }).expect(201);
  await api.post(`/api/v1/admin/sellers/${profile.body.data.id}/decision`).set("Authorization", admin)
    .send({ status: "APPROVED", reason: "Local test fixture" }).expect(200);

  const seller = await login("seller");
  const product = await api.post("/api/v1/seller/products").set("Authorization", seller).send({
    title: `Sample silk ${id}`, categoryId: "cat_ethnic", proposedHsn: "5007", proposedGstRate: 0.05,
    images: ["/assets/campaigns/campaign-sarees.jpg"],
    variants: [{ sku: `SAMPLE-${id}`, colorName: "Indigo", colorHex: "#2d3047",
      sizeName: "Free size", mrp: 1600, price: 1200, availableStock: 2 }],
  }).expect(201);
  const { product: listing, variants: [variant] } = product.body.data;
  await api.post(`/api/v1/admin/products/${listing.id}/moderation`).set("Authorization", admin)
    .send({ status: "APPROVED", reason: "Local test fixture" }).expect(200);
  await api.get(`/api/v1/products/${listing.slug}`).expect(200);
  // Search parity against actual disposable PostgreSQL, not only the memory repository.
  const matching = await api.get("/api/v1/products").query({q:"silk SAMPLE "+id,limit:24,minPrice:1100,maxPrice:1300}).expect(200);
  assert.ok(matching.body.data.some((row: {product:{id:string}})=>row.product.id===listing.id));
  const excluded = await api.get("/api/v1/products").query({q:"silk SAMPLE "+id,maxPrice:1000}).expect(200);
  assert.equal(excluded.body.total,0);
  const wrongTerms = await api.get("/api/v1/products").query({q:"silk SAMPLE "+id+" nonexistentxyz"}).expect(200);
  assert.equal(wrongTerms.body.total,0);


  const customer = await login("buyer", true);
  const memberId=(await api.get("/api/v1/customer/profile").set("Authorization",customer).expect(200)).body.data.id;
  const staffInvite=await api.post("/api/v1/seller/staff").set("Authorization",seller).send({memberId}).expect(201);
  const staffPath="/api/v1/customer/staff/"+staffInvite.body.data.id;
  await api.post(staffPath+"/accept").set("Authorization",customer).expect(200);
  await api.put("/api/v1/customer/profile").set("Authorization",customer).send({displayName:"Sample Buyer",phone:"+919876543210",preferences:{receiveEmailAlerts:false}}).expect(200);
  const checkout = {
    paymentMethod: "DEMO", items: [{ variantId: variant.id, quantity: 2 }],
    shippingAddress: { recipientName: "Sample buyer", street: "Sample street", city: "Delhi",
      state: "Delhi", postalCode: "110001", country: "India", phone: "1111111111" },
  };
  const buyerSavedPath = "/api/v1/customer/saved";
  await api.put(buyerSavedPath).set("Authorization",customer).send({address:checkout.shippingAddress}).expect(200);
  await api.put(buyerSavedPath).set("Authorization",customer).send({products:[listing.id]}).expect(200);
  const storeSellerId = profile.body.data.id as string;
  const draftPath = "/api/v1/seller/storefront/draft";
  const draftConfig = { headline: "Private draft " + id, intro: "Synthetic builder fixture", theme: "wine", featuredSlug: listing.slug };
  const draftGet = () => api.get(draftPath).set("Authorization", seller).expect(200);
  const draftPut = (expectedRevision: number, headline: string) => api.put(draftPath).set("Authorization", seller)
    .send({ expectedRevision, config: { ...draftConfig, headline } });
  assert.equal((await draftGet()).body.data, null);
  const draftCreates = await Promise.all([draftPut(0, draftConfig.headline), draftPut(0, draftConfig.headline)]);
  assert.deepEqual(draftCreates.map(result => result.status).sort(), [200, 409]);
  const draftUpdates = await Promise.all([draftPut(1, "Private candidate A " + id), draftPut(1, "Private candidate B " + id)]);
  assert.deepEqual(draftUpdates.map(result => result.status).sort(), [200, 409]);
  const persistedDraft = draftUpdates.find(result => result.status === 200)!.body.data;
  assert.equal(persistedDraft.revision, 2);
  assert.deepEqual((await draftGet()).body.data, persistedDraft);
  await api.get(draftPath).set("Authorization", customer).expect(403);
  const draftPublic = await api.get("/api/v1/sellers/" + storeSellerId).expect(200);
  assert.ok(!JSON.stringify(draftPublic.body).includes(persistedDraft.headline));
  const setVisibility = (visibility: string) =>
    api.patch(`/api/v1/seller/products/${listing.id}/channel`).set("Authorization", seller).send({ marketplaceListed: visibility !== "STORE", storeListed: visibility !== "MARKETPLACE" });
  const productPath = `/api/v1/products/${listing.slug}`;
  const storePath = `/api/v1/sellers/${storeSellerId}`;
  const submit = (store?: string) => api.post("/api/v1/checkout/create-order").set("Authorization", customer)
    .send({ ...checkout, storefront: store });

  await api.patch(`/api/v1/seller/products/${listing.id}/channel`).set("Authorization", customer)
    .send({ visibility: "STORE" }).expect(403);
  await api.patch(`/api/v1/seller/products/${listing.id}/channel`).set("Authorization", seller)
    .send({ marketplaceListed: false, storeListed: false }).expect(400);
  const wishlist="/api/v1/customer/wishlist";
  const wish=(saved:boolean)=>api.patch(wishlist).set("Authorization",customer).send({productId:listing.id,saved});
  await wish(false).expect(200);
  await wish(true).expect(200);
  await wish(true).expect(200);
  const sizePath="/api/v1/seller/products/"+listing.id+"/size-chart";
  const sizeRows=[{size:variant.sizeName,length:550,width:110}];
  const saveChart=()=>api.put(sizePath).set("Authorization",seller).send({revision:0,rows:sizeRows});
  assert.deepEqual((await Promise.all([saveChart(),saveChart()])).map(r=>r.status).sort(),[200,409]);
  await api.get(sizePath).set("Authorization",customer).expect(403);
  const qPath=productPath+"/questions";
  const videoPath="/api/v1/seller/products/"+listing.id+"/video";
  const moderationPath="/api/v1/admin/product-videos/"+listing.id;
  const submitVideo=()=>api.put(videoPath).set("Authorization",seller).send({revision:0,videoId:"SampleVid01",rightsConfirmed:true});
  assert.deepEqual((await Promise.all([submitVideo(),submitVideo()])).map(r=>r.status).sort(),[200,409]);
  assert.equal((await api.get(qPath).expect(200)).body.videoId,null);
  const publishVideo=()=>api.patch(moderationPath).set("Authorization",admin).send({revision:1,decision:"APPROVED"});
  assert.deepEqual((await Promise.all([publishVideo(),publishVideo()])).map(r=>r.status).sort(),[200,409]);
  const ask=()=>api.post(qPath).set("Authorization",customer).send({message:"Private sample size question"});
  assert.deepEqual((await Promise.all([ask(),ask()])).map(r=>r.status).sort(),[201,409]);
  const question=(await api.get("/api/v1/customer/inquiries").set("Authorization",customer).expect(200)).body.data[0];
  await api.patch("/api/v1/admin/inquiries/"+question.id).set("Authorization",admin)
    .send({status:"PUBLISHED",publicQuestion:"Is sizing listed?",answer:"See the size and colour guide."}).expect(200);
  await setVisibility("STORE").expect(200);
  const marketplace = await api.get(`/api/v1/products?q=${encodeURIComponent(listing.title)}`).expect(200);
  assert.equal(marketplace.body.count, 0);
  await api.get(productPath).expect(404);
  await wish(true).expect(404);
  await api.get(qPath).expect(404);
  await api.get(qPath+"?store="+storeSellerId).expect(200);
  await api.get(productPath + "/reviews").expect(404);
  await api.get(productPath + "?store=other_seller").expect(404);
  await api.get(productPath + "?store=" + storeSellerId).expect(200);
  await api.get(productPath + "/reviews?store=" + storeSellerId).expect(200);
  const store = await api.get(storePath).expect(200);
  assert.equal(store.body.data.products[0].product.id, listing.id);
  const scopedCart = await api.post("/api/v1/cart/reprice").send({ items: checkout.items, storefront: storeSellerId }).expect(200);
  assert.equal(scopedCart.body.data.isValidForCheckout, true);
  const unscopedCart = await api.post("/api/v1/cart/reprice").send({ items: checkout.items }).expect(200);
  assert.equal(unscopedCart.body.data.isValidForCheckout, false);
  await submit().expect(400);
  await submit("other_seller").expect(404);
  await setVisibility("MARKETPLACE").expect(200);
  await api.get(productPath).expect(200);
  const marketOnly = await api.get(storePath).expect(200);
  assert.equal(marketOnly.body.data.products.length, 0);
  await submit(storeSellerId).expect(400);
  await setVisibility("BOTH").expect(200);
  // An approved store must not be able to sell another store's shared SKU.
  const secondApplicant = await login("second-seller", true);
  const secondProfile = await api.post("/api/v1/seller/onboard").set("Authorization", secondApplicant)
    .send({ storeName: `Second Store ${id}`, registeredAddress: "Second address, New Delhi" }).expect(201);
  const secondId = secondProfile.body.data.id as string;
  assert.ok(secondId && secondId !== storeSellerId);
  await api.post(`/api/v1/admin/sellers/${secondId}/decision`).set("Authorization", admin)
    .send({ status: "APPROVED", reason: "Isolation fixture" }).expect(200);
  await api.get(`/api/v1/sellers/${secondId}`).expect(200);
  await api.get(productPath).query({ store: secondId }).expect(404);
  const foreignCart = await api.post("/api/v1/cart/reprice")
    .send({ items: checkout.items, storefront: secondId }).expect(200);
  assert.equal(foreignCart.body.data.isValidForCheckout, false);
  const initialOrders = await repo.prisma.customerOrder.count();
  const inventory = () => repo.prisma.inventory.findUniqueOrThrow({ where: { variantId: variant.id } });
  const initialInventory = await inventory();
  await submit(secondId).expect(400);
  assert.equal(await repo.prisma.customerOrder.count(), initialOrders);
  assert.deepEqual(await inventory(), initialInventory);

  const results = await Promise.all([submit(storeSellerId), submit()]);
  const successful = results.find(result => result.status === 201);
  assert.ok(successful, JSON.stringify(results.map(result => result.body)));
  assert.deepEqual(results.map(result => result.status).sort(), [201, 400]);
  const order = successful.body.data;

  await repo.disconnect();
  ({ repo, api } = connect());
  await repo.initialize();
  assert.deepEqual((await draftGet()).body.data, persistedDraft);
  await draftPut(1, "Stale draft after reconnect").expect(409);
  await api.get(staffPath+"/summary").set("Authorization",customer).expect(200);
  await api.delete("/api/v1/seller/staff/"+staffInvite.body.data.id).set("Authorization",seller).expect(200);
  await api.get(staffPath+"/summary").set("Authorization",customer).expect(404);
  const reloadedChart=await api.get(sizePath).set("Authorization",seller).expect(200);
  assert.deepEqual(reloadedChart.body.data.rows,sizeRows);
  await api.put(sizePath).set("Authorization",seller).send({revision:1,rows:[]}).expect(200);
  const replies=await api.get(qPath).expect(200);
  assert.equal(replies.body.videoId,"SampleVid01");
  await api.put(videoPath).set("Authorization",seller).send({revision:2,withdraw:true}).expect(200);
  assert.equal((await api.get(qPath).expect(200)).body.videoId,null);
  assert.deepEqual(replies.body.data,[{question:"Is sizing listed?",answer:"See the size and colour guide."}]);
  const buyerSaved = await api.get(buyerSavedPath).set("Authorization",customer).expect(200);
  assert.deepEqual(buyerSaved.body.data,{address:checkout.shippingAddress,products:[listing.id]});
  await api.put(buyerSavedPath).set("Authorization",customer).send({address:null}).expect(200);
  await api.put(buyerSavedPath).set("Authorization",customer).send({products:[]}).expect(200);
  const restoredProfile=await api.get("/api/v1/customer/profile").set("Authorization", customer).expect(200);
  assert.equal(restoredProfile.body.data.displayName,"Sample Buyer");
  assert.equal(restoredProfile.body.data.phone,"+919876543210");
  assert.equal(restoredProfile.body.data.preferences.receiveEmailAlerts,false);
  const orderPage=await api.get("/api/v1/customer/orders?limit=1&offset=0").set("Authorization",customer).expect(200);
  assert.equal(orderPage.body.data.length,1);
  assert.equal(orderPage.body.data[0].subOrders[0].commissionAmount,undefined);
  const reloaded = await api.get(`/api/v1/customer/orders/${order.id}`).set("Authorization", customer).expect(200);
  assert.equal(reloaded.body.data.orderNumber, order.orderNumber);
  assert.equal(reloaded.body.data.storeSellerId, results[0].status === 201 ? storeSellerId : null);
  assert.equal((await repo.findVariantById(variant.id))?.availableStock, 0);
  const sellerOrders = await api.get("/api/v1/seller/orders").set("Authorization", seller).expect(200);
  const part = sellerOrders.body.data.find((entry: { parentOrderId: string }) => entry.parentOrderId === order.id);
  assert.equal(part.paymentStatus, "PAID");
  assert.equal(part.parentOrderNumber, order.orderNumber);

  const reviewsPath = `/api/v1/products/${listing.slug}/reviews`;
  const reviewInput = { rating: 4, title: "True to the colour", body: "The fabric and colour match the listing in daylight." };
  const returnPath = `/api/v1/customer/orders/${order.id}/returns`;
  const returnInput = { orderItemId: part.items[0].id, quantity: 2, reason: "DAMAGED", notes: "Sample delivery defect" };
  await api.post(returnPath).send(returnInput).expect(401);
  await api.post(returnPath).set("Authorization", customer).send(returnInput).expect(409);
  assert.deepEqual(reloaded.body.data.returnableQuantities, {});
  await api.post(reviewsPath).send(reviewInput).expect(401);
  await api.post(reviewsPath).set("Authorization", customer).send(reviewInput).expect(403);

  await api.put(`/api/v1/seller/orders/${part.id}/fulfill`).set("Authorization", seller)
    .send({ status: "DELIVERED" }).expect(409);
  for (const status of ["PROCESSING", "DISPATCHED", "IN_TRANSIT", "DELIVERED"]) {
    await api.put(`/api/v1/seller/orders/${part.id}/fulfill`).set("Authorization", seller).send({ status }).expect(200);
  }
  const reviewed = await api.get("/api/v1/admin/orders").set("Authorization", admin).expect(200);
  assert.equal(reviewed.body.data.find((entry: { orderNumber: string }) => entry.orderNumber === order.orderNumber)
    .packages[0].status, "DELIVERED");
  assert.equal((await repo.listSellerLedger(profile.body.data.id)).length, 1);

  const otherCustomer = await login("other-buyer", true);
  await api.post(returnPath).set("Authorization", otherCustomer).send(returnInput).expect(404);
  await api.post(returnPath).set("Authorization", customer).send({ ...returnInput, orderItemId: randomUUID() }).expect(404);
  await api.post(returnPath).set("Authorization", customer).send({ ...returnInput, reason: "bad-value" }).expect(400);
  await api.post(returnPath).set("Authorization", customer).send({ ...returnInput, quantity: 3 }).expect(409);
  const submitReturn = () => api.post(returnPath).set("Authorization", customer).send(returnInput);
  const returnResults = await Promise.all([submitReturn(), submitReturn()]);
  assert.deepEqual(returnResults.map(result => result.status).sort(), [201, 409]);
  const customerReturns = "/api/v1/customer/returns";
  const ownerReturns = "/api/v1/admin/returns";
  const sellerReturns = "/api/v1/seller/returns";
  const secondSellerToken = await login("second-seller");
  const sellerReturnList = () => api.get(sellerReturns).set("Authorization",seller).expect(200);
  const ownReturn = await sellerReturnList();
  assert.equal(ownReturn.body.data.length,1);
  assert.equal(ownReturn.body.data[0].subOrderNumber,part.subOrderNumber);
  assert.ok(!JSON.stringify(ownReturn.body).includes(returnInput.notes));
  assert.ok(!("orderItemId" in ownReturn.body.data[0].items[0]));
  assert.deepEqual((await api.get(sellerReturns).set("Authorization",secondSellerToken).expect(200)).body.data,[]);
  await api.get(sellerReturns).set("Authorization",customer).expect(403);
  await api.get(sellerReturns).set("Authorization",seller).query({sellerId:secondId}).expect(400);
  await api.get(ownerReturns).set("Authorization", seller).expect(403);
  const otherReturns = await api.get(customerReturns).set("Authorization", otherCustomer).expect(200);
  assert.deepEqual(otherReturns.body.data, []);
  await api.post(reviewsPath).set("Authorization", otherCustomer).send(reviewInput).expect(403);
  await api.post(reviewsPath).set("Authorization", customer).send({ ...reviewInput, rating: 6 }).expect(400);
  const submitReview = () => api.post(reviewsPath).set("Authorization", customer).send(reviewInput);
  const reviewResponses = await Promise.all([submitReview(), submitReview()]);
  assert.deepEqual(reviewResponses.map(result => result.status).sort(), [201, 409]);
  const before = await api.get(reviewsPath).expect(200);
  assert.equal(before.body.data.reviews.length, 0);
  await api.get("/api/v1/admin/reviews").set("Authorization", seller).expect(403);

  await repo.disconnect();
  ({ repo, api } = connect());
  await repo.initialize();
  const buyerReview = await api.get(reviewsPath).set("Authorization", customer).expect(200);
  assert.equal(buyerReview.body.data.viewer, "PENDING");
  const pending = await api.get("/api/v1/admin/reviews").set("Authorization", admin).expect(200);
  const review = pending.body.data.find((entry: { productTitle: string }) => entry.productTitle === listing.title);
  assert.ok(review);
  const moderation = `/api/v1/admin/reviews/${review.id}`;
  await api.patch(moderation).set("Authorization", admin).send({ decision: "APPROVED" }).expect(200);
  const published = await api.get(reviewsPath).expect(200);
  assert.deepEqual(published.body.data.counts, [0, 0, 0, 1, 0]);
  assert.equal(published.body.data.reviews[0].title, reviewInput.title);
  assert.equal(published.body.data.reviews[0].isDemo, true);
  assert.equal("customerId" in published.body.data.reviews[0], false);
  assert.equal("orderItemId" in published.body.data.reviews[0], false);
  await api.patch(moderation).set("Authorization", admin).send({ decision: "REJECTED" }).expect(200);
  await api.patch(moderation).set("Authorization", admin).send({ decision: "APPROVED" }).expect(409);
  const removed = await api.get(reviewsPath).expect(200);
  assert.equal(removed.body.data.reviews.length, 0);

  const persistedSellerReturn = await sellerReturnList();
  assert.deepEqual(persistedSellerReturn.body.data,ownReturn.body.data);
  const pendingReturns = await api.get(ownerReturns).set("Authorization", admin).expect(200);
  const [originalReturn] = pendingReturns.body.data;
  assert.equal(pendingReturns.body.data.length, 1);
  assert.equal(originalReturn.orderNumber, order.orderNumber);
  assert.equal(originalReturn.items[0].quantity, 2);
  assert.equal(originalReturn.items[0].notes, returnInput.notes);
  assert.equal(originalReturn.isDemo, true);
  const decisionPath = `${ownerReturns}/${originalReturn.id}`;
  await api.patch(decisionPath).set("Authorization", customer).send({ decision: "APPROVED" }).expect(403);
  await api.patch(decisionPath).set("Authorization", admin).send({ decision: "REJECTED" }).expect(400);
  await api.patch(decisionPath).set("Authorization", admin)
    .send({ decision: "REJECTED", response: "Please confirm the affected quantity." }).expect(200);
  await api.patch(decisionPath).set("Authorization", admin).send({ decision: "APPROVED" }).expect(409);
  const sellerRejected = await api.get(sellerReturns).set("Authorization",seller).query({status:"REJECTED"}).expect(200);
  assert.equal(sellerRejected.body.data.length,1);
  assert.ok(!JSON.stringify(sellerRejected.body).includes("Please confirm the affected quantity."));
  assert.deepEqual((await api.get(sellerReturns).set("Authorization",seller).query({status:"REQUESTED"}).expect(200)).body.data,[]);

  const submitSingleUnit = () => api.post(returnPath).set("Authorization", customer).send({ ...returnInput, quantity: 1,reason:"EXCHANGE",notes:"Replace same SKU" });
  await submitSingleUnit().expect(201);
  const remaining = await api.get(`/api/v1/customer/orders/${order.id}`).set("Authorization", customer).expect(200);
  assert.equal(remaining.body.data.returnableQuantities[returnInput.orderItemId], 1);
  await submitSingleUnit().expect(201);
  await submitSingleUnit().expect(409);
  const queue = await api.get(ownerReturns).set("Authorization", admin).expect(200);
  assert.equal(queue.body.data.length, 2);
  await api.patch(`${ownerReturns}/${queue.body.data[0].id}`).set("Authorization", admin)
    .send({ decision: "APPROVED", response: "Return accepted for one item." }).expect(200);
  const history = await api.get(customerReturns).set("Authorization", customer).expect(200);
  assert.equal(history.headers["cache-control"], "private, no-store");
  assert.equal(history.body.data.find((entry: { status: string }) => entry.status === "APPROVED").response, "Return accepted for one item.");
  assert.equal(history.body.data.find((entry: { status: string }) => entry.status === "REJECTED").response, "Please confirm the affected quantity.");
  assert.equal((await repo.findVariantById(variant.id))?.availableStock, 0);
  assert.equal((await repo.listSellerLedger(profile.body.data.id)).length, 1);
  const orderAfterReturn = await repo.findCustomerOrderById(order.id);
  assert.equal(orderAfterReturn?.paymentStatus, "PAID");
  assert.equal(orderAfterReturn?.subOrders[0].status, "DELIVERED");
  const returnAudit = await repo.queryEvents({ action: "RETURN_REQUEST_DECIDED" });
  assert.deepEqual(returnAudit.find(event => event.targetId === originalReturn.id)?.detailsSanitized, { decision: "REJECTED" });
  assert.equal(returnAudit.filter(event => event.targetId === originalReturn.id).length, 1);

  const exchangePath=ownerReturns+"/"+queue.body.data[0].id+"/exchange";
  const ship=()=>api.patch(exchangePath).set("Authorization",admin).send({stage:"DISPATCHED",sku:variant.sku,tracking:"TEST-REF"});
  await api.patch(exchangePath).set("Authorization",admin).send({stage:"INSPECTED"}).expect(200);
  await ship().expect(409);
  await repo.updateVariantStock(variant.id,1);
  assert.deepEqual((await Promise.all([ship(),ship()])).map(r=>r.status).sort(),[200,409]);
  assert.equal((await repo.findVariantById(variant.id))?.availableStock,0);
  await api.patch(exchangePath).set("Authorization",admin).send({stage:"DELIVERED"}).expect(200);
  assert.equal(await repo.prisma.inventoryMovement.count({where:{referenceType:"EXCHANGE",referenceId:queue.body.data[0].id}}),1);
  await repo.updateVariantStock(variant.id, 5);
  const since = new Date(Date.now() - 7 * 86_400_000);
  const providers = ["FIXTURE_VERIFIED"];
  const ordersForTrending: string[] = [];
  for (const mode of ["DEMO", "CARD", "CARD", "CARD"]) {
    const email = `trend-${ordersForTrending.length}-${id}@example.test`;
    await login(`trend-${ordersForTrending.length}`, true);
    const buyer = await repo.findUserByEmail(email);
    assert.ok(buyer);
    const sale = await repo.createCustomerOrder(
      buyer.id, buyer.email, [{ variantId: variant.id, quantity: 1 }], checkout.shippingAddress, undefined,
      { paymentMethod: mode }
    );
    ordersForTrending.push(sale.id);
    await repo.prisma.fulfilmentSubOrder.update({
      where: { id: sale.subOrders[0].id }, data: { status: "DELIVERED", deliveredAt: new Date() },
    });
    await repo.prisma.paymentTransaction.create({
      data: {
        orderId: sale.id, paymentProvider: providers[0], transactionReference: randomUUID(),
        amount: sale.totalAmount, status: "PAID", isReconciled: true,
      },
    });
    if (ordersForTrending.length < 4) assert.deepEqual(await repo.listTrendingProductIds(since, providers), []);
  }
  assert.deepEqual(await repo.listTrendingProductIds(since, providers), [listing.id]);
  assert.deepEqual(await repo.listTrendingProductIds(since, ["OTHER_PROVIDER"]), []);
  const demoHighlights = await api.get("/api/v1/discovery/highlights").expect(200);
  assert.equal(demoHighlights.body.data.kind, "arrivals");
  await repo.prisma.paymentTransaction.updateMany({
    where: { orderId: ordersForTrending[3], paymentProvider: providers[0] }, data: { isReconciled: false },
  });
  assert.deepEqual(await repo.listTrendingProductIds(since, providers), []);
  // Two independent clients compete for the last unit through different channels.
  // The trending fixtures above sold four of five units. No gateway is called.
  const peer = connect().repo;
  try {
    await peer.initialize();

    // Two independent repositories must preserve the final active channel.
    // The workflow's existing localhost-only fixture guard applies here.
    const bothChannels = { marketplaceListed: true, storeListed: true };
    const marketChannel = { marketplaceListed: true, storeListed: false };
    const shopChannel = { marketplaceListed: false, storeListed: true };
    const channelFlags = () => peer.prisma.product.findUniqueOrThrow({
      where: { id: listing.id },
      select: { marketplaceListed: true, storeListed: true },
    });

    // Force the stale-read ordering: the peer observed a shop-enabled listing
    // before another client removed that channel.
    assert.deepEqual(await repo.updateProductChannels(listing.id, storeSellerId, true, true), bothChannels);
    assert.deepEqual(await channelFlags(), bothChannels);
    assert.deepEqual(await repo.updateProductChannels(listing.id, storeSellerId, true, false), marketChannel);
    assert.equal(await peer.updateProductChannels(listing.id, storeSellerId, false), null);
    assert.deepEqual(await channelFlags(), marketChannel);
    assert.deepEqual(await peer.updateProductChannels(listing.id, storeSellerId, true), marketChannel);
    assert.equal(await peer.updateProductChannels(listing.id, secondId, true, true), null);
    assert.deepEqual(await channelFlags(), marketChannel);

    // Exercise concurrent writes from both connections. Either ordering is
    // valid, but disabling the last active channel is never valid.
    for (let round = 0; round < 3; round++) {
      assert.deepEqual(await repo.updateProductChannels(listing.id, storeSellerId, true, true), bothChannels);
      const [explicit, legacy] = await Promise.all([
        repo.updateProductChannels(listing.id, storeSellerId, true, false),
        peer.updateProductChannels(listing.id, storeSellerId, false),
      ]);
      assert.deepEqual(explicit, marketChannel);
      if (legacy !== null) assert.deepEqual(legacy, shopChannel);
      assert.deepEqual(await channelFlags(), marketChannel);
    }
    assert.deepEqual(await repo.updateProductChannels(listing.id, storeSellerId, true, true), bothChannels);
    assert.deepEqual(await channelFlags(), bothChannels);
    console.log("Two-client PostgreSQL channel edits preserved seller ownership and the final active channel.");

    const buyers = await Promise.all(ordersForTrending.map(async (_, index) => {
      const buyer = await repo.findUserByEmail(`trend-${index}-${id}@example.test`);
      assert.ok(buyer);
      return buyer;
    }));
    const stock = async () => {
      const row = await repo.prisma.inventory.findUniqueOrThrow({ where: { variantId: variant.id } });
      return [row.availableStock, row.reservedStock];
    };
    const before = await repo.prisma.customerOrder.count();
    const unit = [{ variantId: variant.id, quantity: 1 }];
    assert.deepEqual(await stock(), [1, 0]);
    for (let round = 0; round < 3; round++) {
      const entrants = buyers.map((buyer, index) => ({
        buyer, client: index % 2 ? peer : repo,
        storefrontSellerId: (index + round) % 2 ? storeSellerId : undefined,
      }));
      const attempts = await Promise.allSettled(entrants.map(({ buyer, client, storefrontSellerId }) =>
        client.createCustomerOrder(buyer.id, buyer.email, unit, checkout.shippingAddress,
          OrderPaymentStatus.PENDING, { paymentMethod: "DEMO", ...(storefrontSellerId ? { storefrontSellerId } : {}) })
      ));
      const winners = attempts.filter(attempt => attempt.status === "fulfilled");
      assert.equal(winners.length, 1, "Expected exactly one reservation");
      for (const attempt of attempts) {
        if (attempt.status === "rejected") {
          assert.match(String(attempt.reason), /Checkout failed: Only 0 units remaining|Inventory race: .*ran out of stock/i);
        }
      }
      const winner = winners[0]!;
      const entrant = entrants[attempts.indexOf(winner)]!;
      const orderId = winner.value.id;
      const saved = await peer.prisma.customerOrder.findUniqueOrThrow({ where: { id: orderId } });
      assert.equal(saved.customerId, entrant.buyer.id);
      assert.equal(saved.storeSellerId, entrant.storefrontSellerId ?? null);
      assert.equal(await repo.prisma.customerOrder.count(), before + round + 1);
      assert.deepEqual(await stock(), [0, 1]);
      const active = () => repo.prisma.stockReservation.count({ where: { variantId: variant.id, status: "ACTIVE" } });
      assert.equal(await active(), 1);
      await Promise.all([repo.failOrderPayment(orderId, "Fixture failure"),
        peer.failOrderPayment(orderId, "Fixture duplicate")]);
      assert.deepEqual(await stock(), [1, 0]);
      assert.equal(await active(), 0);
      assert.equal(await peer.prisma.stockReservation.count({ where: { orderId, status: "RELEASED" } }), 1);
      assert.equal(await repo.prisma.inventoryMovement.count({ where: { referenceId: orderId, movementType: "RELEASE" } }), 1);
      assert.equal((await peer.findCustomerOrderById(orderId))?.paymentStatus, "FAILED");
    }
    console.log("Three four-buyer cross-channel last-unit races and duplicate payment releases passed.");
  } finally {
    await peer.disconnect();
  }
  // Deliberately inconsistent FKs are possible in imported data; the seller projection
  // must derive the order from the owned suborder, and never leak unrelated items.
  const unrelated = await repo.findCustomerOrderById(ordersForTrending[0]);
  assert.ok(unrelated && unrelated.id !== order.id);
  const inconsistent = await repo.prisma.returnRequest.create({data:{
    customerId:unrelated.customerId,orderId:unrelated.id,subOrderId:part.id,reason:"OTHER",
    items:{create:{orderItemId:unrelated.subOrders[0].items[0].id,quantity:1,conditionNotes:"Do not expose"}},
  }});
  const guarded = (await sellerReturnList()).body.data.find((entry:{id:string})=>entry.id===inconsistent.id);
  assert.ok(guarded);
  assert.equal(guarded.orderNumber,order.orderNumber);
  assert.deepEqual(guarded.items,[]);
  assert.ok(!JSON.stringify(guarded).includes(unrelated.orderNumber));
  // Cancellation is an explicit DEMO-only mutation, tested with local PostgreSQL.
  const stockForCancellation=async()=>await repo.prisma.inventory.findUniqueOrThrow({where:{variantId:variant.id}});
  const beforeCancelStock=(await stockForCancellation()).availableStock;
  assert.equal(beforeCancelStock,1);
  const cancellable=(await api.post("/api/v1/checkout/create-order").set("Authorization",customer)
    .send({...checkout,coupon:"PERSISTTEST",items:[{variantId:variant.id,quantity:1}]}).expect(201)).body.data;
  assert.equal((await repo.findCustomerOrderById(cancellable.id))?.shippingOffer,"PERSISTTEST");
  const ordersForCancellation=async()=> (await api.get("/api/v1/seller/orders").set("Authorization",seller).expect(200)).body.data;
  const cancelRow=(await ordersForCancellation()).find((entry:{parentOrderId:string})=>entry.parentOrderId===cancellable.id);
  assert.equal(cancelRow.cancellationAllowed,true);
  assert.equal(cancelRow.orderPaymentMethod,undefined);
  const cancelUrl="/api/v1/seller/sub-orders/"+cancelRow.id+"/cancel";
  const sendCancel=(auth:string,body:unknown)=>api.post(cancelUrl).set("Authorization",auth).send(body as object);
  await sendCancel(secondSellerToken,{reason:"Order correction"}).expect(404);
  await sendCancel(seller,{reason:{invalid:true}}).expect(400);
  const cancellations=await Promise.all([sendCancel(seller,{reason:"Order correction"}),sendCancel(seller,{reason:"Order correction"})]);
  assert.deepEqual(cancellations.map(result=>result.status).sort(),[200,409]);
  assert.equal((await stockForCancellation()).availableStock,beforeCancelStock);
  assert.equal((await repo.listSellerLedger(profile.body.data.id)).filter(entry=>entry.subOrderId===cancelRow.id&&entry.entryType==="RETURN_DEBIT").length,1);
  assert.equal((await ordersForCancellation()).find((entry:{id:string})=>entry.id===cancelRow.id).cancellationAllowed,false);
  const imported=await repo.createCustomerOrder(orderAfterReturn!.customerId, orderAfterReturn!.customerEmail, [{variantId:variant.id,quantity:1}], checkout.shippingAddress, OrderPaymentStatus.PAID,{paymentMethod:"CARD"});
  const importedPart=imported.subOrders[0];
  assert.equal((await ordersForCancellation()).find((entry:{id:string})=>entry.id===importedPart.id).cancellationAllowed,false);
  const snapshot=await stockForCancellation();
  await api.post("/api/v1/seller/sub-orders/"+importedPart.id+"/cancel").set("Authorization",seller).send({reason:"Order correction"}).expect(409);
  assert.equal((await stockForCancellation()).availableStock,snapshot.availableStock);
  console.log("Explicit DEMO cancellation, wrong seller, malformed input, concurrent one-time reversal, and non-DEMO rejection passed.");
  // Variant ownership and batch atomicity: separate approved seller fixture.
  const foreignListing=(await api.post("/api/v1/seller/products").set("Authorization",secondSellerToken).send({
    title:"Foreign variant fixture "+id,categoryId:"cat_ethnic",
    variants:[{sku:"FOREIGN-"+id,price:100,mrp:120,availableStock:2}]
  }).expect(201)).body.data;
  const foreignVariant=foreignListing.variants[0];
  const primaryBefore=await repo.findVariantById(variant.id);
  const foreignBefore=await repo.findVariantById(foreignVariant.id);
  assert.ok(primaryBefore && foreignBefore);
  const updateListing=(variants:unknown[])=>api.put("/api/v1/seller/products/"+listing.id).set("Authorization",seller).send({variants});
  const ownEdit={id:variant.id,sku:variant.sku,price:variant.price,mrp:variant.mrp,availableStock:primaryBefore.availableStock+1};
  const foreignEdit={id:foreignVariant.id,sku:foreignVariant.sku,price:foreignVariant.price,mrp:foreignVariant.mrp,availableStock:3};
  await updateListing([ownEdit,foreignEdit]).expect(400);
  await updateListing([ownEdit,{...ownEdit,id:"missing-id"}]).expect(400);
  await updateListing([{...ownEdit,availableStock:1000001}]).expect(400);
  for (const price of [0.001,1.234]) await updateListing([{...ownEdit,price}]).expect(400);
  await updateListing([{...ownEdit,reservedStock:2}]).expect(400);
  assert.deepEqual(await repo.findVariantById(variant.id),primaryBefore);
  assert.deepEqual(await repo.findVariantById(foreignVariant.id),foreignBefore);
  const extraSku="EXTRA-"+id;
  const newVariantResult=(await updateListing([{sku:extraSku,price:100,mrp:120,availableStock:3}]).expect(200)).body.data;
  const extraVariant=newVariantResult.variants.find((entry:{sku:string})=>entry.sku===extraSku);
  assert.ok(extraVariant && extraVariant.productId===listing.id);
  assert.equal((await repo.findVariantById(extraVariant.id))?.reservedStock,0);
  console.log("Product variant tenant identity, atomic batch rejection and variant creation parity passed.");
  const adjustmentUrl="/api/v1/seller/variants/"+extraVariant.id+"/stock";
  const adjust=(quantity:number,expected:number)=>api.patch(adjustmentUrl).set("Authorization",seller)
    .send({availableStock:quantity,expectedAvailableStock:expected});
  const adjustmentResults=await Promise.all([adjust(4,3),adjust(5,3)]);
  assert.deepEqual(adjustmentResults.map(r=>r.status).sort(),[200,409]);
  const adjusted=await repo.findVariantById(extraVariant.id);
  assert.ok(adjusted && [4,5].includes(adjusted.availableStock));
  const movements=await repo.prisma.inventoryMovement.findMany({where:{variantId:extraVariant.id,referenceType:"ManualStockUpdate"}});
  assert.equal(movements.length,1);
  assert.equal(movements[0].quantityDelta,adjusted.availableStock-3);
  assert.equal(movements[0].reservedAfter,adjusted.reservedStock);
  await adjust(adjusted.availableStock,adjusted.availableStock).expect(200);
  assert.equal(await repo.prisma.inventoryMovement.count({where:{variantId:extraVariant.id,referenceType:"ManualStockUpdate"}}),1);
  await updateListing([{id:extraVariant.id,sku:extraSku,price:100,mrp:120,availableStock:3}]).expect(409);
  console.log("Concurrent seller stock compare-and-set, one movement and stale listing rejection passed.");
  await api.post(`/api/v1/admin/sellers/${profile.body.data.id}/decision`).set("Authorization", admin)
    .send({ status: "SUSPENDED", reason: "Local test fixture" }).expect(200);
  await api.get(`/api/v1/products/${listing.slug}`).expect(404);
  await api.get("/api/v1/seller/products").set("Authorization", seller).expect(401);
  await api.post("/api/v1/customer/deletion-request").set("Authorization",customer).send({confirm:true}).expect(201);
  const retained=(await api.get(inbox).set("Authorization",customer).expect(200)).body.data
    .find((r:{status:string})=>r.status==="OPEN").id;
  for(const status of ["REVIEWING","CLEAR_ERASURE"]){
    await api.patch("/api/v1/admin/inquiries/"+retained).set("Authorization",admin).send({status}).expect(200);
  }
  await repo.prisma.buyerInquiry.update({where:{id:retained},data:{createdAt:new Date(Date.now()-31*86400000)}});
  await api.post(inbox+"/"+retained+"/erase").set("Authorization",customer).send({confirm:"DELETE",password}).expect(409);
  await api.get(inbox).set("Authorization",customer).expect(200);
  console.log("PostgreSQL workflow passed: owner sign-in, seller approval, cross-channel isolation and stock contention, restart, fulfillment, ledger, verified reviews, return requests, organic Trending eligibility and seller suspension.");
} finally {
  await repo.disconnect();
}
