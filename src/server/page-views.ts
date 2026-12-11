import { readFileSync } from "node:fs";
import path from "node:path";

export const publicPageViews = new Set(["view-shop", "view-product-detail", "view-brands", "view-seller-store", "view-search", "view-wishlist", "view-cart", "view-checkout", "view-sign-in"]);
export const customerPageViews = new Set(["view-account", "view-account-orders", "view-account-order-detail", "view-account-returns"]);
export const allPageViews = new Set([...publicPageViews, ...customerPageViews, "view-admin", "view-seller"]);

export function readPageView(view: string): string {
  if (!allPageViews.has(view)) throw new Error("Unknown page view");
  return readFileSync(path.resolve(process.cwd(), "src/server/views", view + ".html"), "utf8");
}

export function readPortalBundle(portal: string): string {
  if (portal !== "seller" && portal !== "admin") throw new Error("Unknown portal");
  return readFileSync(path.resolve(process.cwd(), "src/server/views", portal + ".js"), "utf8");
}
