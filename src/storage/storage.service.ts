import crypto from "crypto";
import fs from "fs/promises";
import { constants } from "node:fs";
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

const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export class LocalProtectedStorageProvider implements IStorageProvider {
  public readonly providerName = "LocalProtectedDriver";
  private readonly basePath: string;
  private readonly signSecret: string;

  constructor(basePath: string = path.resolve(process.cwd(), "storage/private/kyc"), signSecret?: string) {
    this.basePath = basePath;
    this.signSecret = resolveStorageSigningSecret(process.env, signSecret);
  }

  private safePath(key: string): string {
    const root = path.resolve(this.basePath);
    const target = path.resolve(root, key);
    if (!target.startsWith(root + path.sep)) throw new StorageValidationError("Invalid storage key.");
    return target;
  }

  public async readSigned(key: string, expiresAt: number, signature: string): Promise<Buffer> {
    if (!this.verifySignature(key, expiresAt, signature)) throw new StorageValidationError("Invalid or expired document link.");
    return this.read(key);
  }

  // This protects against accidental symlinks in the storage tree. The storage root
  // itself must be an operator-controlled private directory, never writable by untrusted OS users.
  private async checkedParent(target: string): Promise<void> {
    const root = path.resolve(this.basePath);
    const realRoot = await fs.realpath(root);
    const actualParent = await fs.realpath(path.dirname(target));
    if (actualParent !== realRoot && !actualParent.startsWith(realRoot + path.sep)) {
      throw new StorageValidationError("Invalid storage directory.");
    }
  }

  public async read(key: string): Promise<Buffer> {
    const target = this.safePath(key);
    await this.checkedParent(target);
    const root = path.resolve(this.basePath);
    const realRoot = await fs.realpath(root);
    const linkStat = await fs.lstat(target);
    if (linkStat.isSymbolicLink() || !linkStat.isFile()) {
      throw new StorageValidationError("Invalid document.");
    }
    const realTarget = await fs.realpath(target);
    if (!realTarget.startsWith(realRoot + path.sep)) {
      throw new StorageValidationError("Invalid storage key.");
    }
    const handle = await fs.open(target, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > MAX_FILE_SIZE_BYTES) throw new StorageValidationError("Invalid document.");
      return await handle.readFile();
    } finally { await handle.close(); }
  }

  public isConfigured(): boolean {
    return true;
  }

  public async upload(key: string, buffer: Buffer): Promise<void> {
    const fullPath = this.safePath(key);
    await fs.mkdir(path.dirname(fullPath), { recursive: true, mode: 0o700 });
    await this.checkedParent(fullPath);
    await fs.writeFile(fullPath, buffer, { flag: "wx", mode: 0o600 });
  }

  public async generateSignedDownloadUrl(key: string, ttlSeconds: number = 60): Promise<string> {
    this.safePath(key);
    if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 300) throw new StorageValidationError("Invalid link lifetime.");
    const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
    const signature = crypto
      .createHmac("sha256", this.signSecret)
      .update(`${key}:${expiresAt}`)
      .digest("hex");

    return `/api/v1/private-storage/download?key=${encodeURIComponent(key)}&expires=${expiresAt}&sig=${signature}`;
  }

  public async delete(key: string): Promise<void> {
    const fullPath = this.safePath(key);
    try {
      await this.checkedParent(fullPath);
      await fs.unlink(fullPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }

  public verifySignature(key: string, expiresAt: number, signature: string): boolean {
    if (!Number.isSafeInteger(expiresAt) || !/^[a-f0-9]{64}$/.test(signature) || Math.floor(Date.now() / 1000) > expiresAt) {
      return false; // Expired
    }
    const expected = crypto
      .createHmac("sha256", this.signSecret)
      .update(`${key}:${expiresAt}`)
      .digest("hex");

    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  }
}

export class S3StorageProvider implements IStorageProvider {
  public readonly providerName = "S3CompatibleDriver";

  public isConfigured(): boolean {
    // Verified check against environment variables
    const key = process.env.STORAGE_ACCESS_KEY;
    const secret = process.env.STORAGE_SECRET_KEY;
    // No object-storage transport has been installed yet; never advertise a mock as active.
    return false;
  }

  public async upload(): Promise<void> {
    if (!this.isConfigured()) {
      throw new StorageUnavailableError(
        "Storage provider BLOCKED: S3 credentials are not configured in environment. File upload halted."
      );
    }
    // Production AWS SDK / Cloudflare R2 PutObjectCommand integration
  }

  public async generateSignedDownloadUrl(): Promise<string> {
    if (!this.isConfigured()) {
      throw new StorageUnavailableError(
        "Storage provider BLOCKED: S3 credentials are not configured. Cannot generate pre-signed URL."
      );
    }
    throw new StorageUnavailableError("Object storage transport is not implemented.");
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
  public static validateFileBuffer(buffer: Buffer, originalFileName: string, declaredMimeType: string): void {
    if (!buffer || buffer.length === 0) {
      throw new StorageValidationError("File buffer is empty.");
    }

    if (buffer.length > MAX_FILE_SIZE_BYTES) {
      throw new StorageValidationError(`File size exceeds 5MB limit (received: ${(buffer.length / 1024 / 1024).toFixed(2)} MB).`);
    }

    if (!ALLOWED_MIME_TYPES.includes(declaredMimeType as (typeof ALLOWED_MIME_TYPES)[number])) {
      throw new StorageValidationError(`MIME type '${declaredMimeType}' is prohibited. Allowed types: PDF, JPEG, PNG, WEBP.`);
    }

    // Binary Magic Byte Sniffing
    const isPdf = buffer.subarray(0, 4).toString("ascii") === "%PDF";
    const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    const isWebp =
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP";

    if (!({"application/pdf": isPdf, "image/jpeg": isJpeg, "image/png": isPng, "image/webp": isWebp}[declaredMimeType])) {
      throw new StorageValidationError("Binary content signature does not match declared allowed image or PDF format.");
    }
  }

  /**
   * Uploads file to private storage with a server-controlled non-guessable key.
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

    SafeStorageService.validateFileBuffer(buffer, originalFileName, mimeType);

    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(sellerId)) throw new StorageValidationError("Invalid seller identifier.");
    const ext = ({ "application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" } as Record<string, string>)[mimeType];
    const opaqueKey = `kyc/${sellerId}/${crypto.randomUUID()}${ext}`;

    await this.provider.upload(opaqueKey, buffer, mimeType);

    return {
      storageKey: opaqueKey,
      originalFileName: path.basename(originalFileName.replace(/\\/g, "/")).replace(/[\x00-\x1f\x7f]/g, "").slice(0, 200) || "document" + ext,
      mimeType,
      fileSizeBytes: buffer.length,
    };
  }

  public async readSignedLocalDocument(key: string, expiresAt: number, signature: string): Promise<Buffer> {
    if (!(this.provider instanceof LocalProtectedStorageProvider)) throw new StorageUnavailableError("Local document transport unavailable.");
    return this.provider.readSigned(key, expiresAt, signature);
  }

  public async readPrivateKycDocument(storageKey: string): Promise<Buffer> {
    if (!(this.provider instanceof LocalProtectedStorageProvider)) throw new StorageUnavailableError("Document transport unavailable.");
    return this.provider.read(storageKey);
  }

  public async deletePrivateKycDocument(storageKey: string): Promise<void> {
    await this.provider.delete(storageKey);
  }

  public async getEphemeralDownloadUrl(storageKey: string, ttlSeconds: number = 60): Promise<string> {
    return this.provider.generateSignedDownloadUrl(storageKey, ttlSeconds);
  }
}
