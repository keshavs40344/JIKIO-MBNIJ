import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import type { Request, Response } from "express";

export const publicShellPaths = [
  "/index.html", "/app.css", "/storefront.css", "/reviews.css", "/returns.css",
  "/storefront.js", "/reviews.js", "/returns.js", "/app.js"
] as const;
type Encoded = "br" | "gzip" | "identity";
type Asset = { type: string; versions: Record<Encoded, { body: Buffer; etag: string }> };
const cache = new Map<string, Map<string, Asset>>();

export function publicShell(root: string) {
  let assets = cache.get(root);
  if (!assets) {
    assets = new Map();
    for (const route of publicShellPaths) {
      const ext = path.extname(route);
      const type = (ext === ".html" ? "text/html" : ext === ".css" ? "text/css" : "text/javascript") + "; charset=utf-8";
      const body = readFileSync(path.join(root, route.slice(1)));
      const version = (bytes: Buffer) => ({ body: bytes, etag: '"' + createHash("sha256").update(bytes).digest("base64url") + '"' });
      assets.set(route, {
        type,
        versions: {
          identity: version(body),
          br: version(brotliCompressSync(body, { params: {
            [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
            [constants.BROTLI_PARAM_QUALITY]: 5,
          } })),
          gzip: version(gzipSync(body, { level: 6 })),
        },
      });
    }
    cache.set(root, assets);
  }
  const files = assets;
  return (req: Request, res: Response, route: string) => {
    const asset = files.get(route === "/" ? "/index.html" : route);
    if (!asset || (req.method !== "GET" && req.method !== "HEAD")) return false;
    res.vary("Accept-Encoding");
    // Let Express handle byte ranges for static files as before.
    if (req.headers.range) return false;
    const encoding = req.acceptsEncodings("br", "gzip", "identity") as Encoded | false;
    if (!encoding) {
      res.status(406).end();
      return true;
    }
    const { body, etag } = asset.versions[encoding];
    res.set({ "Content-Type": asset.type, "Cache-Control": "public, no-cache", ETag: etag });
    if (encoding !== "identity") res.set("Content-Encoding", encoding);
    res.send(body);
    return true;
  };
}
