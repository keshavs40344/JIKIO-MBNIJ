import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import puppeteer from 'puppeteer';
import { createApp } from '../dist/src/server/app.js';
import { FoundationRepository } from '../dist/src/database/repository.js';
import { MfaService } from '../dist/src/auth/mfa.service.js';

const password = 'Sample9!' + randomBytes(16).toString('hex');
process.env.JIKIO_DEMO_SELLER_PASSWORD = password;
process.env.JIKIO_DEMO_ADMIN_PASSWORD = password;
process.env.JIKIO_DEMO_ADMIN_TOTP_SECRET = randomBytes(20).toString('hex');
const repo = new FoundationRepository();
repo.seedDemoUsers();
const server = createApp({ repo, allowSimulatedCheckout: true }).listen(0, '127.0.0.1');
await once(server, 'listening');
let browser;
try {
  browser = await puppeteer.launch({ headless: 'shell', pipe: true, executablePath: process.env.PUPPETEER_EXECUTABLE_PATH, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', async dialog => { errors.push(dialog.message()); await dialog.dismiss(); });
  page.setDefaultTimeout(10000);
  const go = path => page.goto('http://127.0.0.1:' + server.address().port + path);
  const visible = selector => page.waitForSelector(selector, { visible: true });
  const contains = (selector, text) => page.waitForFunction(
    (sel, value) => document.querySelector(sel)?.textContent.toLowerCase().includes(value.toLowerCase()), {}, selector, text);
  const fits = async () => assert.ok(await page.evaluate(() =>
    document.documentElement.scrollWidth <= innerWidth + 1), 'Horizontal overflow at ' + page.url());
  async function signIn(email, register = false, code) {
    await visible('#sign-in-email');
    await page.type('#sign-in-email', email);
    await page.type('#sign-in-password', password);
    if (code) await page.type('#sign-in-code', code);
    await page.click(register ? '#sign-in-register' : '#portal-sign-in button[value=login]');
  }
  for (const width of [1440, 390]) {
    await page.setViewport({ width, height: 900 });
    await go('/');
    await visible('#homepage-new-arrivals-grid .product-card');
    await fits();
    await page.click('[data-look="1"]');
    assert.equal(await page.$eval('#look-link', link => link.pathname), '/category/cat_wedding');
    await page.select('#catalog-density', 'large');
    await page.reload();
    assert.equal(await page.$eval('#catalog-density', select => select.value), 'large');
    await page.select('#catalog-density', 'standard');
  }
  await go('/search?q=Katan');
  await visible('#search-products-grid [data-product-id="prod_katan_sari"]');
  await page.click('#search-products-grid .product-card-title a');
  await contains('#pdp-title', 'Katan');
  const productPath = new URL(page.url()).pathname;
  await contains('#pdp-review-list', 'Be the first buyer');
  await page.click('#pdp-btn-wishlist');
  await go('/wishlist');
  await visible('#wishlist-products-grid [data-product-id="prod_katan_sari"]');
  await page.click('#wishlist-products-grid .btn-card-quick-add');
  await go('/cart');
  await contains('#cart-items-container', 'Katan');
  await fits();
  await go('/account');
  await signIn('buyer@example.test', true);
  await visible('#acc-user-email');
  await go('/checkout');
  await contains('#checkout-availability', 'Demo checkout');
  for (const [field, value] of Object.entries({name:'Sample Buyer',phone:'1'.repeat(10),address:'Sample Street',city:'Test City',state:'Test State',pincode:'110001'})) {
    await page.type('#chk-' + field, value);
  }
  await page.click('#btn-place-order');
  await visible('#order-success-screen');
  await page.click('#btn-view-confirmed-order');
  await contains('#order-detail-content', 'Katan');
  const orderPath = new URL(page.url()).pathname;
  await go('/seller/orders');
  await signIn('weaver@banaras.local');
  await visible('#seller-orders-table-body button');
  await page.click('#seller-orders-table-body button');
  await contains('#seller-orders-table-body .status-pill', 'processing');
  await page.type('#seller-orders-table-body [name=carrier]', 'Sample carrier');
  await page.type('#seller-orders-table-body [name=tracking]', 'DEMO-123');
  await page.click('#seller-orders-table-body button');
  await contains('#seller-orders-table-body .status-pill', 'dispatched');
  await page.click('#seller-orders-table-body button');
  await contains('#seller-orders-table-body .status-pill', 'in transit');
  await page.click('#seller-orders-table-body button');
  await contains('#seller-orders-table-body .status-pill', 'delivered');
  await page.click("[onclick=\"switchSellerSubRoute('inventory')\"]");
  await visible('#seller-inventory-table-body button');
  await fits();
  await go(orderPath);
  await contains('#order-detail-content', 'DELIVERED');
  await go(productPath);
  await visible('#write-review');
  await page.click('#write-review summary');
  await page.click('.review-rating label:nth-child(4)');
  await page.type('#review-form [name=title]', 'True to the colour');
  await page.type('#review-form [name=body]', 'The fabric and colour match the listing in daylight.');
  await page.click('#review-form [type=submit]');
  await contains('#pdp-review-status', 'awaiting moderation');
  assert.equal(await page.$('#pdp-review-list .review-entry'), null);
  await fits();
  await go('/admin');
  await signIn('owner@vespera.local', false, MfaService.generateCurrentTotp(process.env.JIKIO_DEMO_ADMIN_TOTP_SECRET));
  await visible('#view-admin');
  await page.click("[onclick=\"switchAdminSubRoute('orders')\"]");
  await contains('#owner-order-rows', 'DELIVERED');
  await fits();
  await page.click("[onclick=\"switchAdminSubRoute('reviews')\"]");
  await contains('#owner-review-rows', 'True to the colour');
  await page.click('#owner-review-rows [data-review-decision=APPROVED]');
  await contains('#owner-review-status', 'Review published');
  await go(productPath);
  await contains('#pdp-reviews-jump', '4.0 / 5');
  await contains('#pdp-review-list', 'True to the colour');
  await contains('#pdp-review-list', 'Verified demo order');
  await fits();
  assert.deepEqual(errors, []);
  console.log('Responsive collection controls, search, product detail, wishlist, cart, checkout, seller fulfillment, seller inventory, owner order view, and purchase-verified review publication passed.');
} finally {
  await browser?.close();
  server.close();
}
