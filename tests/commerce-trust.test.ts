import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SafeStorageService } from "../src/storage/storage.service.js";
describe("commerce presentation integrity", () => {
  it("does not promise an unconfigured courier or automatic returns", () => {
    const html = readFileSync("public/index.html", "utf8");
    expect(html).not.toContain("Complimentary insured courier");
    expect(html).not.toContain("Dedicated courier pickup arranged across India");
    expect(html).toContain("Live delivery booking is not active");
  });
  it("has an explicit missing-photo asset and no automatic seller campaign image", () => {
    expect(readFileSync("public/assets/product-photo-unavailable.svg", "utf8")).toContain("Photo unavailable");
    const source = readFileSync("src/server/app.ts", "utf8");
    expect(source).toContain("images: Array.isArray(images) ? images : []");
    const browser = readFileSync("public/app.js", "utf8");
    expect(browser).toContain("images: imageUrl ? [imageUrl] : []");
    expect(browser).toContain("encodeURIComponent(p.slug)");
  });
  it("rejects document content whose declared MIME differs from the signature", () => {
    expect(() => SafeStorageService.validateFileBuffer(Buffer.from("%PDF-1.7"), "fake.png", "image/png")).toThrow();
    expect(() => SafeStorageService.validateFileBuffer(Buffer.from("%PDF-1.7"), "real.pdf", "application/pdf")).not.toThrow();
  });
});
