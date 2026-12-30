import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { resolveStorageSigningSecret } from "../config/security-config.js";
import { IStorageProvider, StorageUploadResult } from "./storage.interface.js";

export class StorageValidationError extends Error {
  public readonly statusCode: number = 400;
  constructor(message: string) {
    super(message);
    this.name = "StorageValidationError";
  }
}

export class StorageUnavailableError extends Error {
  public readonly statusCode: number = 503;
  constructor(message: string) {
    super(message);
    this.name = "StorageUnavailableError";
  }
}

export class StorageNotFoundError extends Error {
  public readonly statusCode: number = 404;
  constructor(message: string = "Document file not found.") {
    super(message);
    this.name = "StorageNotFoundError";
  }
}

export const ALLOWED_KYC_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

const MIME_TO_SAFE_EXT: Record<string, string> = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const SAFE_STORAGE_KEY_REGEX = /^kyc\/[a-zA-Z0-9_-]{1,128}\/[a-zA-Z0-9._-]{1,128}$/;

export function sanitizeDownloadFilename(originalFileName: string, mimeType: string): string {
  const safeExt = MIME_TO_SAFE_EXT[mimeType] || ".bin";
  const base = path.basename(originalFileName || "document").replace(/[\r\n\0"\\/<>:|?*]/g, "_");
  const stem = path.basename(base, path.extname(base)).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 64) || "kyc_document";
  return `${stem}${safeExt}`;
}

export function getSafeContentType(mimeType: string | undefined | null): string {
  if (mimeType && Object.prototype.hasOwnProperty.call(MIME_TO_SAFE_EXT, mimeType)) {
    return mimeType;
  }
  return "application/octet-stream";
}

export function validateStorageKeySyntax(key: string): void {
  if (
    !key ||
    typeof key !== "string" ||
    key.includes("\0") ||
    key.includes("\\") ||
    key.includes("..") ||
    path.isAbsolute(key) ||
    !SAFE_STORAGE_KEY_REGEX.test(key)
  ) {
    throw new StorageValidationError("Invalid storage key format.");
  }
}

export class LocalProtectedStorageProvider implements IStorageProvider {
  public readonly providerName = "LocalProtectedDriver";
  private readonly basePath: string;
  private readonly signSecret: string;

  constructor(basePath: string = path.resolve(process.cwd(), "storage/private/kyc"), signSecret?: string) {
    const resolvedBase = path.resolve(basePath);
    const publicDir = path.resolve(process.cwd(), "public");
    if (resolvedBase === publicDir || resolvedBase.startsWith(publicDir + path.sep)) {
      throw new StorageValidationError("Private KYC storage base path cannot reside inside public web root.");
    }
    this.basePath = resolvedBase;
    this.signSecret = resolveStorageSigningSecret(process.env, signSecret);
  }

  public isConfigured(): boolean {
    return true;
  }

  private assertContainment(candidatePath: string, rootPath: string): void {
    const normalizedRoot = rootPath.endsWith(path.sep) ? rootPath : rootPath + path.sep;
    if (!candidatePath.startsWith(normalizedRoot)) {
      throw new StorageValidationError("Path traversal outside private storage root rejected.");
    }
  }

  private async resolveSafePathForWrite(key: string): Promise<string> {
    validateStorageKeySyntax(key);
    await fs.mkdir(this.basePath, { recursive: true });
    const realBase = await fs.realpath(this.basePath);
    const candidate = path.resolve(realBase, key);
    this.assertContainment(candidate, realBase);

    // Ensure no existing directory segment (like kyc/<sellerId>) is a symlink
    const relativeDir = path.dirname(key);
    if (relativeDir && relativeDir !== ".") {
      let current = realBase;
      for (const segment of relativeDir.split("/")) {
        current = path.join(current, segment);
        try {
          const stat = await fs.lstat(current);
          if (stat.isSymbolicLink()) {
            throw new StorageValidationError("Symbolic links inside private storage are prohibited.");
          }
        } catch (err: any) {
          if (err?.code !== "ENOENT") {
            throw err;
          }
        }
      }
    }

    return candidate;
  }

  private async resolveSafePathForRead(key: string): Promise<string> {
    validateStorageKeySyntax(key);
    let realBase: string;
    try {
      realBase = await fs.realpath(this.basePath);
    } catch {
      throw new StorageNotFoundError();
    }

    const candidate = path.resolve(realBase, key);
    this.assertContainment(candidate, realBase);

    let lstat;
    try {
      lstat = await fs.lstat(candidate);
    } catch (err: any) {
      if (err?.code === "ENOENT") {
        throw new StorageNotFoundError();
      }
      throw err;
    }

    if (lstat.isSymbolicLink() || !lstat.isFile()) {
      throw new StorageValidationError("Requested storage entry is invalid.");
    }

    const realTarget = await fs.realpath(candidate);
    this.assertContainment(realTarget, realBase);
    return realTarget;
  }

  public async upload(key: string, buffer: Buffer): Promise<void> {
    const fullPath = await this.resolveSafePathForWrite(key);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, buffer);
  }

  public async read(key: string): Promise<Buffer> {
    const safePath = await this.resolveSafePathForRead(key);
    return fs.readFile(safePath);
  }

  public async generateSignedDownloadUrl(key: string, ttlSeconds: number = 60): Promise<string> {
    validateStorageKeySyntax(key);
    const boundedTtl = Math.max(10, Math.min(300, Math.floor(ttlSeconds)));
    const expiresAt = Math.floor(Date.now() / 1000) + boundedTtl;
    const signature = crypto
      .createHmac("sha256", this.signSecret)
      .update(`${key}:${expiresAt}`)
      .digest("hex");

    return `/api/v1/private-storage/download?key=${encodeURIComponent(key)}&expires=${expiresAt}&sig=${signature}`;
  }

  public async delete(key: string): Promise<void> {
    try {
      const safePath = await this.resolveSafePathForRead(key);
      await fs.unlink(safePath);
    } catch (err) {
      if (err instanceof StorageNotFoundError) {
        return;
      }
      throw err;
    }
  }

  public verifySignature(key: string, expiresAt: number, signature: string): boolean {
    try {
      validateStorageKeySyntax(key);
    } catch {
      return false;
    }

    if (!Number.isInteger(expiresAt) || expiresAt <= 0) {
      return false;
    }

    if (Math.floor(Date.now() / 1000) > expiresAt) {
      return false;
    }

    if (!signature || typeof signature !== "string" || !/^[0-9a-f]{64}$/i.test(signature)) {
      return false;
    }

    const expectedHex = crypto
      .createHmac("sha256", this.signSecret)
      .update(`${key}:${expiresAt}`)
      .digest("hex");

    const sigBuf = Buffer.from(signature, "hex");
    const expectedBuf = Buffer.from(expectedHex, "hex");
    if (sigBuf.length !== expectedBuf.length) {
      return false;
    }

    return crypto.timingSafeEqual(sigBuf, expectedBuf);
  }
}

export class S3StorageProvider implements IStorageProvider {
  public readonly providerName = "S3CompatibleDriver";

  public isConfigured(): boolean {
    const key = process.env.STORAGE_ACCESS_KEY;
    const secret = process.env.STORAGE_SECRET_KEY;
    return Boolean(key && secret && !key.includes("placeholder") && !secret.includes("placeholder"));
  }

  public async upload(): Promise<void> {
    if (!this.isConfigured()) {
      throw new StorageUnavailableError(
        "Storage provider BLOCKED: S3 credentials are not configured in environment. File upload halted."
      );
    }
  }

  public async read(): Promise<Buffer> {
    if (!this.isConfigured()) {
      throw new StorageUnavailableError(
        "Storage provider BLOCKED: S3 credentials are not configured in environment."
      );
    }
    throw new StorageUnavailableError("Direct streaming not enabled for S3StorageProvider without SDK adapter.");
  }

  public async generateSignedDownloadUrl(key: string): Promise<string> {
    validateStorageKeySyntax(key);
    if (!this.isConfigured()) {
      throw new StorageUnavailableError(
        "Storage provider BLOCKED: S3 credentials are not configured. Cannot generate pre-signed URL."
      );
    }
    return "https://storage.example.com/private-presigned-object";
  }

  public async delete(): Promise<void> {
    if (!this.isConfigured()) {
      throw new StorageUnavailableError("Storage provider BLOCKED: S3 credentials are not configured.");
    }
  }
}

export class SafeStorageService {
  constructor(private readonly provider: IStorageProvider) {}

  public getStatus(): { provider: string; configured: boolean; mode: string } {
    return {
      provider: this.provider.providerName,
      configured: this.provider.isConfigured(),
      mode: this.provider.isConfigured() ? "ACTIVE" : "BLOCKED_AWAITING_CONFIG",
    };
  }

  /**
   * Validates file size and inspects binary magic bytes.
   */
  public static validateFileBuffer(buffer: Buffer, _originalFileName: string, declaredMimeType: string): void {
    if (!buffer || buffer.length === 0) {
      throw new StorageValidationError("File buffer is empty.");
    }

    if (buffer.length > MAX_FILE_SIZE_BYTES) {
      throw new StorageValidationError(`File size exceeds 5MB limit (received: ${(buffer.length / 1024 / 1024).toFixed(2)} MB).`);
    }

    if (!ALLOWED_KYC_MIME_TYPES.includes(declaredMimeType as (typeof ALLOWED_KYC_MIME_TYPES)[number])) {
      throw new StorageValidationError(`MIME type '${declaredMimeType}' is prohibited. Allowed types: PDF, JPEG, PNG, WEBP.`);
    }

    // Binary Magic Byte Sniffing
    const isPdf = buffer.subarray(0, 4).toString("ascii") === "%PDF";
    const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    const isWebp =
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP";

    if (!isPdf && !isJpeg && !isPng && !isWebp) {
      throw new StorageValidationError("Binary content signature does not match declared allowed image or PDF format.");
    }
  }

  /**
   * Uploads file to private storage with a server-controlled non-guessable key
   * and an extension derived strictly from the validated MIME type.
   */
  public async uploadPrivateKycDocument(
    sellerId: string,
    buffer: Buffer,
    originalFileName: string,
    mimeType: string
  ): Promise<StorageUploadResult> {
    if (!this.provider.isConfigured()) {
      throw new StorageUnavailableError(
        `Storage provider '${this.provider.providerName}' is not configured. Operation BLOCKED.`
      );
    }

    if (!sellerId || !/^[a-zA-Z0-9_-]{1,128}$/.test(sellerId)) {
      throw new StorageValidationError("Invalid seller identifier for storage upload.");
    }

    SafeStorageService.validateFileBuffer(buffer, originalFileName, mimeType);

    // Derive extension strictly from verified MIME type to prevent .html/.svg/.js uploads
    const safeExt = MIME_TO_SAFE_EXT[mimeType] || ".bin";
    const safeFileName = sanitizeDownloadFilename(originalFileName, mimeType);
    const opaqueKey = `kyc/${sellerId}/${crypto.randomUUID()}${safeExt}`;

    await this.provider.upload(opaqueKey, buffer, mimeType);

    return {
      storageKey: opaqueKey,
      originalFileName: safeFileName,
      mimeType,
      fileSizeBytes: buffer.length,
    };
  }

  public async getEphemeralDownloadUrl(storageKey: string, ttlSeconds: number = 60): Promise<string> {
    validateStorageKeySyntax(storageKey);
    return this.provider.generateSignedDownloadUrl(storageKey, ttlSeconds);
  }

  public verifySignedDownloadParams(storageKey: string, expiresAt: number, signature: string): boolean {
    if (!this.provider.verifySignature) {
      return false;
    }
    return this.provider.verifySignature(storageKey, expiresAt, signature);
  }

  public async readPrivateKycDocument(storageKey: string): Promise<Buffer> {
    if (!this.provider.isConfigured()) {
      throw new StorageUnavailableError(
        `Storage provider '${this.provider.providerName}' is not configured. Operation BLOCKED.`
      );
    }
    validateStorageKeySyntax(storageKey);
    if (!this.provider.read) {
      throw new StorageUnavailableError(
        `Storage provider '${this.provider.providerName}' does not support direct streaming.`
      );
    }
    return this.provider.read(storageKey);
  }
}
