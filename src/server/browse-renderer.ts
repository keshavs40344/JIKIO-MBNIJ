import type { CategoryRecord, ProductRecord, ProductVariantRecord } from "../types/marketplace.js";
type Listing = { product: ProductRecord; variants: ProductVariantRecord[]; sellerStoreName?: string };
type Filters = { q?: string; categoryId?: string; sort?: string; offset?: number; store?: string; minPrice?: number; maxPrice?: number };
const e = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]!));
const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(value);
const image = (url?: string) => {
  if ((url?.startsWith("/assets/") || url?.startsWith("/images/")) && !/[\\\s]/.test(url)) return url;
  try { const parsed = new URL(url || ""); if (parsed.protocol === "https:") return parsed.href; } catch {}
  return "/assets/product-image-unavailable.svg";
};
export function browseUrl(filters: Filters = {}, slug?: string): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value !== undefined && value !== "") params.set(key, String(value));
  const path = slug ? "/browse/product/" + encodeURIComponent(slug) : "/browse";
  return path + (params.size ? "?" + params.toString() : "");
}
export function browsePage(title: string, body: string, demo: boolean, store?: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(title)} | IKIO</title><meta name="description" content="Browse independent fashion shops on IKIO."><link rel="stylesheet" href="/browse.css"></head><body><header><a class="brand" href="${e(browseUrl({store}))}">IKIO</a><a href="${e(browseUrl({store}))}">Collections</a><a href="/${store ? "?store=" + encodeURIComponent(store) : ""}">Interactive storefront</a></header>${demo ? '<p class="demo">Demo catalogue · No real payments or shipments</p>' : ""}<main id="main">${body}</main><footer>IKIO · Independent fashion shops</footer></body></html>`;
}
export function renderBrowse(rows: Listing[], categories: CategoryRecord[], filters: Filters, total: number, demo: boolean, shop?: string): string {
  const offset = filters.offset ?? 0;
  const options = categories.map(c => `<option value="${e(c.id)}"${filters.categoryId===c.id ? " selected" : ""}>${e(c.name)}</option>`).join("");
  const sortOptions = [["","Relevance"],["newest","Newest"],["price_asc","Price: low to high"],["price_desc","Price: high to low"]].map(([value,label]) => `<option value="${e(value)}"${(filters.sort||"")===value ? " selected" : ""}>${e(label)}</option>`).join("");
  const items = rows.map(({product:p,variants,sellerStoreName}) => {
    const available = variants.filter(v => v.availableStock > 0 && (filters.minPrice === undefined || v.price >= filters.minPrice) && (filters.maxPrice === undefined || v.price <= filters.maxPrice));
    const price = available.length ? money(Math.min(...available.map(v => v.price))) : "Unavailable";
    return `<article><a class="product" href="${e(browseUrl({store:filters.store},p.slug))}"><img src="${e(image(p.images?.[0]))}" width="360" height="450" alt="${e(p.title)}" loading="lazy" decoding="async"><div><p class="seller">${e(sellerStoreName || "")}</p><h2>${e(p.title)}</h2><p class="price">${e(price)}</p></div></a></article>`;
  }).join("");
  const pager = `<nav class="pages" aria-label="Catalogue pages">${offset>0 ? `<a href="${e(browseUrl({...filters,offset:Math.max(0,offset-24)}))}">Previous</a>` : ""}${offset+rows.length<total ? `<a href="${e(browseUrl({...filters,offset:offset+24}))}">Next</a>` : ""}</nav>`;
  return browsePage(shop || "Collections",`<section class="intro"><p class="eyebrow">INDEPENDENT FASHION</p><h1>${e(shop || "Discover the collections")}</h1><p>Browse products directly from our marketplace catalogue.</p></section><form action="/browse" method="get" class="filters">${filters.store ? `<input type="hidden" name="store" value="${e(filters.store)}">` : ""}<label>Search<input name="q" type="search" maxlength="200" value="${e(filters.q)}" placeholder="Search products"></label><label>Category<select name="categoryId"><option value="">All categories</option>${options}</select></label><label>Sort<select name="sort">${sortOptions}</select></label><label>Minimum price (₹)<input type="number" name="minPrice" min="0" max="1000000000" step="1" value="${e(filters.minPrice)}"></label><label>Maximum price (₹)<input type="number" name="maxPrice" min="0" max="1000000000" step="1" value="${e(filters.maxPrice)}"></label><button type="submit">Apply filters</button></form><p class="result-count">${total} products</p><section class="grid">${items || "<p>No matching products.</p>"}</section>${pager}`,demo,filters.store);
}
export function renderBrowseProduct(item: Listing, demo: boolean, store?: string): string {
  const p = item.product;
  const variants = item.variants.map(v=>`<li>${e(v.colorName)} · ${e(v.sizeName)} — ${e(money(v.price))} · ${v.availableStock>0?"In stock":"Out of stock"}</li>`).join("");
  const interactive = "/product/" + encodeURIComponent(p.slug) + (store ? "?store=" + encodeURIComponent(store) : "");
  const images = [...new Set((p.images || []).map(image))].slice(0,12);
  const primary = images[0] || image();
  const gallery = images.length>1 ? `<details class="browse-gallery"><summary>More product photos</summary><div class="browse-photos">${images.slice(1).map((src,i)=>`<a href="${e(src)}"><img src="${e(src)}" width="360" height="450" alt="${e(p.title)} — photo ${i+2}" loading="lazy" decoding="async"></a>`).join("")}</div></details>` : "";
  const dispatch = Number.isFinite(p.dispatchLeadDays) ? `<p>Seller-listed dispatch estimate: ${e(p.dispatchLeadDays)} day(s).</p>` : "";

  return browsePage(p.title,`<p><a href="${e(browseUrl({store}))}">All collections</a></p><section class="detail"><div><img src="${e(primary)}" width="500" height="625" alt="${e(p.title)}">${gallery}</div><div><p class="eyebrow">${e(item.sellerStoreName || "")}</p><h1>${e(p.title)}</h1><p>${e(p.description)}</p><details open><summary>Available variants</summary><ul>${variants || "<li>No purchasable variants.</li>"}</ul></details><details><summary>Material and care</summary><p>${e(p.fabricMaterial)}</p><p>${e(p.careInstructions || "Not specified")}</p></details><details><summary>Delivery and returns</summary>${dispatch}<p>Delivery charges depend on the order. Return eligibility is checked against the order.</p></details><p>Account, cart and checkout currently require the interactive storefront.</p><a class="button" href="${e(interactive)}">Open interactive product page</a></div></section>`,demo,store);
}
