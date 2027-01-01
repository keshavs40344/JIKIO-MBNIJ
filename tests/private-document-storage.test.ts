import { describe, it, expect } from "vitest";
import { mkdtemp, rm, mkdir, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { LocalProtectedStorageProvider, SafeStorageService, S3StorageProvider } from "../src/storage/storage.service.js";

describe("real private document storage", () => {
  it("round trips bytes and rejects tampered, expired and traversal links", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "ikio-kyc-"));
    try {
      const provider = new LocalProtectedStorageProvider(root);
      const storage = new SafeStorageService(provider);
      const bytes = Buffer.from("%PDF-1.7\nfixture");
      const file = await storage.uploadPrivateKycDocument("seller", bytes, "doc.pdf", "application/pdf");
      const url = new URL(await storage.getEphemeralDownloadUrl(file.storageKey), "http://localhost");
      const expiry = Number(url.searchParams.get("expires"));
      const sig = url.searchParams.get("sig")!;
      expect(await storage.readSignedLocalDocument(file.storageKey, expiry, sig)).toEqual(bytes);
      await expect(storage.readSignedLocalDocument(file.storageKey, expiry, "invalid")).rejects.toThrow();
      await expect(storage.readSignedLocalDocument(file.storageKey, 1, sig)).rejects.toThrow();
      await expect(provider.upload("../outside", bytes)).rejects.toThrow();
      expect(() => SafeStorageService.validateFileBuffer(bytes, "doc.png", "image/png")).toThrow();
      expect(new S3StorageProvider().isConfigured()).toBe(false);
      const disguised = await storage.uploadPrivateKycDocument("seller", bytes, "document.exe", "application/pdf");
      expect(disguised.storageKey.endsWith(".pdf")).toBe(true);
      await expect(storage.uploadPrivateKycDocument("../seller", bytes, "doc.pdf", "application/pdf")).rejects.toThrow();
      await expect(storage.getEphemeralDownloadUrl(file.storageKey, 301)).rejects.toThrow();
      await expect(provider.upload(file.storageKey, bytes)).rejects.toThrow();
      const outside = await mkdtemp(path.join(tmpdir(), "ikio-kyc-outside-"));
      try {
        await writeFile(path.join(outside, "secret"), bytes);
        await mkdir(path.join(root, "linked"), { recursive: true });
        await symlink(path.join(outside, "secret"), path.join(root, "linked", "secret"));
        await expect(provider.read("linked/secret")).rejects.toThrow();
        await symlink(outside, path.join(root, "outside"));
        await expect(provider.read("outside/secret")).rejects.toThrow();
        await expect(provider.upload("outside/new", bytes)).rejects.toThrow();
      } finally { await rm(outside, { recursive: true, force: true }); }
    } finally { await rm(root, { recursive: true, force: true }); }
  });
});
