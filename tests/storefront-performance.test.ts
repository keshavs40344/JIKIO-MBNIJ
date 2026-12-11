import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/server/app.js";
import { publicShellPaths } from "../src/server/public-shell.js";

const app = request(createApp());
const header = (encoding: string) => ({ "Accept-Encoding": encoding });

describe("storefront delivery budget", () => {
  it("negotiates safe static encoding and caches each representation separately", async () => {
    const [plain, br, gzip] = await Promise.all(
      ["identity", "br", "gzip"].map(encoding => app.head("/app.js").set(header(encoding)).expect(200))
    );
    expect(plain.headers["content-encoding"]).toBeUndefined();
    expect(br.headers["content-encoding"]).toBe("br");
    expect(gzip.headers["content-encoding"]).toBe("gzip");
    expect(Number(br.headers["content-length"])).toBeLessThan(Number(plain.headers["content-length"]) / 3);
    expect(new Set([plain.headers.etag, br.headers.etag, gzip.headers.etag]).size).toBe(3);
    expect(br.headers.vary).toMatch(/Accept-Encoding/i);
    await app.head("/app.js").set({ ...header("br"), "If-None-Match": br.headers.etag }).expect(304);
    await app.head("/app.js").set({ ...header("gzip"), "If-None-Match": br.headers.etag }).expect(200);
    await app.head("/app.js").set(header("br;q=0, gzip;q=0")).expect(200).expect(res => {
      expect(res.headers["content-encoding"]).toBeUndefined();
    });
    await app.head("/app.js").set(header("br;q=0, gzip;q=0, identity;q=0")).expect(406);
  });

  it("serves storefront deep links while leaving API and byte-range behavior intact", async () => {
    const home = await app.get("/").set(header("identity")).expect(200);
    const shop = await app.get("/shops/banaras-heritage").set(header("identity")).expect(200);
    expect(home.text).toBe(shop.text);
    await app.get("/app.js").set({ ...header("br"), Range: "bytes=0-10" }).expect(206);
    const health = await app.get("/api/v1/health").set(header("br")).expect(200);
    expect(health.headers["content-encoding"]).toBeUndefined();
    await app.get("/api/unknown").set(header("br")).expect(404);
  });

  it("keeps initial mobile assets under explicit byte budgets", async () => {
    let encodedBytes = 0;
    for (const route of publicShellPaths) {
      const response = await app.head(route).set(header("br")).expect(200);
      encodedBytes += Number(response.headers["content-length"]);
    }
    const hero = statSync("public/assets/lookbook/sarees-640.webp").size;
    expect(encodedBytes).toBeLessThan(100000);
    expect(hero).toBeLessThan(100000);
    expect(statSync("public/assets/lookbook/sarees-896.webp").size).toBeLessThan(160000);
    const html = readFileSync("public/index.html", "utf8");
    expect(html).toMatch(/fetchpriority="high"/);
    expect(html).not.toMatch(/256-Bit Encrypted Checkout|7-Day Hassle-Free Returns/);
    expect(html).toContain('<script defer src="/app.js">');
    expect(html).toContain('id="ik-style-edits"');
    expect(html).toContain('id="ik-seller-showcase"');
    expect(html).not.toMatch(/<video[^>]*autoplay/);
    expect(html.match(/fetchpriority="high"/g)).toHaveLength(1);
  });
});
