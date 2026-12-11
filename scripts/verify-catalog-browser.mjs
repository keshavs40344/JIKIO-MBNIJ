import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import puppeteer from 'puppeteer';
import { createApp } from '../dist/src/server/app.js';
import { FoundationRepository } from '../dist/src/database/repository.js';

const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH ||
  ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(path => existsSync(path));
if (!executablePath) throw new Error('Install Chrome or set PUPPETEER_EXECUTABLE_PATH.');
const repo = new FoundationRepository(undefined, { seedDemoCatalog: true });
const categories = await repo.listCategories();
const paths = categories.map(item => '/category/' + item.id);
const server = createApp({ repo }).listen(0, '127.0.0.1');
await once(server, 'listening');
let browser;
try {
  browser = await puppeteer.launch({ executablePath, headless: true, pipe: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage();
  const consoleErrors = [];
  page.on('pageerror', error => consoleErrors.push(error.message));
  page.setDefaultTimeout(12000);
  const origin = 'http://127.0.0.1:' + server.address().port;
  const visit = path => page.goto(origin + path, { waitUntil: 'domcontentloaded' });
  const directory = '#category-discovery-grid .category-discovery-card';
  const fits = async (where) => assert.ok(await page.evaluate(() =>
    document.documentElement.scrollWidth <= innerWidth + 1), where + ': horizontal overflow');
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewport({ width, height: 880 });
    await visit('/');
    await page.waitForSelector(directory, { visible: true });
    assert.deepEqual(await page.$$eval(directory, links => links.map(link => link.pathname)), paths);
    await fits('Home at ' + width);
    await page.click(directory + '[href="/category/cat_royal_jewelry"]');
    await page.waitForFunction(() => location.pathname === '/category/cat_royal_jewelry' &&
      document.querySelector('#shop-title')?.textContent.includes('Jewellery'));
    assert.equal(await page.$eval('#filter-category', input => input.value), 'cat_royal_jewelry');
    await fits('Jewellery at ' + width);
  }
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await visit('/');
  await page.waitForSelector(directory, { visible: true });
  assert.ok(await page.$eval(directory, card => getComputedStyle(card).transitionDuration.split(',').every(time => parseFloat(time) <= .001)));
  await visit('/category/cat_royal_jewelry/jadau');
  await page.waitForFunction(() => document.querySelector('#filter-category')?.value === 'cat_royal_jewelry');
  assert.equal(await page.$eval('#mobile-drawer', drawer => drawer.inert), true);
  await page.setViewport({ width: 390, height: 880 });
  await page.click('#mobile-menu-toggle');
  assert.equal(await page.$eval('#mobile-drawer', drawer => drawer.inert), false);
  await page.click('#btn-close-drawer');
  assert.equal(await page.$eval('#mobile-drawer', drawer => drawer.inert), true);
  assert.deepEqual(consoleErrors, []);
  console.log('All ' + paths.length + ' categories, five viewport widths, empty-category route, subcategory deep link, reduced motion and drawer checks passed.');
} finally {
  await browser?.close();
  server.close();
}
