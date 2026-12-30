import crypto from "crypto";
import { resolveMfaEncryptionKey, resolveRuntimeEnvironment, SecurityConfigurationError } from "../config/security-config.js";

const ENCRYPTED_MFA_PREFIX = "enc:v1:";
const TRIVIAL_OTP_CODES = new Set(["000000", "111111", "123456", "654321", "123123"]);
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export interface TotpVerificationDetail {
  valid: boolean;
  matchedCounter?: number;
}

export interface GuardedTotpResult {
  allowed: boolean;
  valid: boolean;
  locked: boolean;
  replayed: boolean;
  retryAfterSeconds?: number;
}

/**
 * Standard RFC 6238 Time-Based One-Time Password (TOTP) Service
 * with AES-256-GCM at-rest secret encryption and RFC 4648 Base32 provisioning URIs.
 */
export class MfaService {
  private static readonly TIME_STEP_SECONDS = 30;
  private static readonly CODE_DIGITS = 6;

  /**
   * Generates a cryptographically secure 160-bit secret (hex) for TOTP setup.
   */
  public static generateTotpSecret(): string {
    return crypto.randomBytes(20).toString("hex");
  }

  public static isEncryptedSecret(value: string | null | undefined): boolean {
    return Boolean(typeof value === "string" && value.startsWith(ENCRYPTED_MFA_PREFIX));
  }

  private static deriveAesKey(env: NodeJS.ProcessEnv = process.env): Buffer {
    const rawKey = resolveMfaEncryptionKey(env);
    return crypto.createHash("sha256").update(rawKey, "utf8").digest();
  }

  /**
   * Encrypts a TOTP secret using AES-256-GCM before repository/DB storage.
   */
  public static encryptSecret(plainSecret: string, env: NodeJS.ProcessEnv = process.env): string {
    if (this.isEncryptedSecret(plainSecret)) {
      return plainSecret;
    }
    const key = this.deriveAesKey(env);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([cipher.update(plainSecret, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `${ENCRYPTED_MFA_PREFIX}${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
  }

  /**
   * Decrypts a stored MFA secret. In production, rejects unencrypted plaintext secrets.
   */
  public static decryptSecret(storedSecret: string, env: NodeJS.ProcessEnv = process.env): string {
    if (!storedSecret) {
      throw new SecurityConfigurationError("Stored MFA secret is missing.", "MISSING_MFA_SECRET");
    }

    if (!this.isEncryptedSecret(storedSecret)) {
      const runtime = resolveRuntimeEnvironment(env);
      if (runtime.isProduction) {
        throw new SecurityConfigurationError(
          "Plaintext MFA secret storage is forbidden in production.",
          "PLAINTEXT_MFA_SECRET_FORBIDDEN"
        );
      }
      return storedSecret;
    }

    const payload = storedSecret.slice(ENCRYPTED_MFA_PREFIX.length);
    const parts = payload.split(":");
    if (parts.length !== 3) {
      throw new SecurityConfigurationError("Malformed encrypted MFA secret format.", "INVALID_MFA_CIPHERTEXT");
    }

    const [ivB64, tagB64, dataB64] = parts;
    const key = this.deriveAesKey(env);
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]);
    return decrypted.toString("utf8");
  }

  /**
   * Encodes a hex secret into unpadded RFC 4648 Base32 for authenticator QR provisioning.
   */
  public static hexSecretToBase32(hexSecret: string): string {
    const buf = Buffer.from(hexSecret, "hex");
    let bits = 0;
    let value = 0;
    let output = "";

    for (const byte of buf) {
      value = (value << 8) | byte;
      bits += 8;
      while (bits >= 5) {
        output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
        bits -= 5;
      }
    }

    if (bits > 0) {
      output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
    }

    return output;
  }

  /**
   * Generates a standard otpauth:// provisioning URI for authenticator app QR enrollment.
   */
  public static generateOtpAuthUri(
    accountEmail: string,
    plainHexSecret: string,
    issuer: string = "ICM Madhubani"
  ): string {
    const base32Secret = this.hexSecretToBase32(plainHexSecret);
    const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(accountEmail)}`;
    return `otpauth://totp/${label}?secret=${base32Secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${this.CODE_DIGITS}&period=${this.TIME_STEP_SECONDS}`;
  }

  /**
   * Computes the 6-digit TOTP code for a secret and counter (RFC 6238 / RFC 4226 HOTP).
   */
  public static generateHotpCode(secret: string, counter: number): string {
    const plainSecret = this.isEncryptedSecret(secret) ? this.decryptSecret(secret) : secret;
    const counterBuf = Buffer.alloc(8);
    counterBuf.writeBigUInt64BE(BigInt(counter), 0);

    const hmac = crypto.createHmac("sha1", Buffer.from(plainSecret, "hex"));
    hmac.update(counterBuf);
    const digest = hmac.digest();

    const offset = digest[digest.length - 1] & 0x0f;
    const binary =
      ((digest[offset] & 0x7f) << 24) |
      ((digest[offset + 1] & 0xff) << 16) |
      ((digest[offset + 2] & 0xff) << 8) |
      (digest[offset + 3] & 0xff);

    const otp = binary % Math.pow(10, this.CODE_DIGITS);
    return otp.toString().padStart(this.CODE_DIGITS, "0");
  }

  /**
   * Generates current active TOTP code for a secret at a given timestamp.
   */
  public static generateCurrentTotp(secret: string, timestampMs: number = Date.now()): string {
    const counter = Math.floor(timestampMs / 1000 / this.TIME_STEP_SECONDS);
    return this.generateHotpCode(secret, counter);
  }

  /**
   * Verifies a 6-digit TOTP token against an encrypted or hex secret with +/- 1 step skew.
   * Zero static/test bypasses permitted in any environment.
   */
  public static verifyTotpWithStep(
    token: string,
    storedSecret: string,
    timestampMs: number = Date.now()
  ): TotpVerificationDetail {
    if (!token || token.length !== this.CODE_DIGITS || !/^\d{6}$/.test(token)) {
      return { valid: false };
    }

    if (TRIVIAL_OTP_CODES.has(token)) {
      return { valid: false };
    }

    let plainSecret: string;
    try {
      plainSecret = this.decryptSecret(storedSecret);
    } catch {
      return { valid: false };
    }

    if (!plainSecret || plainSecret.length < 16 || !/^[0-9a-fA-F]+$/.test(plainSecret) || plainSecret.length % 2 !== 0) {
      return { valid: false };
    }

    const currentCounter = Math.floor(timestampMs / 1000 / this.TIME_STEP_SECONDS);

    for (let skew = -1; skew <= 1; skew++) {
      const candidateCounter = currentCounter + skew;
      const validCode = this.generateHotpCode(plainSecret, candidateCounter);
      if (crypto.timingSafeEqual(Buffer.from(token), Buffer.from(validCode))) {
        return { valid: true, matchedCounter: candidateCounter };
      }
    }

    return { valid: false };
  }

  public static verifyTotp(
    token: string,
    storedSecret: string,
    timestampMs: number = Date.now()
  ): boolean {
    return this.verifyTotpWithStep(token, storedSecret, timestampMs).valid;
  }
}

/**
 * Stateful anti-guessing & replay guard for MFA challenges.
 * - Locks MFA challenges for lockoutDurationMs after maxFailures consecutive failures.
 * - Prevents reusing an already-accepted TOTP time step on login replay.
 */
export class MfaChallengeGuard {
  private readonly maxFailures: number;
  private readonly lockoutDurationMs: number;
  private failureState: Map<string, { count: number; lockedUntilMs: number }> = new Map();
  private lastAcceptedCounterByScope: Map<string, number> = new Map();

  constructor(options?: { maxFailures?: number; lockoutDurationMs?: number }) {
    this.maxFailures = options?.maxFailures ?? 5;
    this.lockoutDurationMs = options?.lockoutDurationMs ?? 15 * 60 * 1000;
  }

  public verifyGuarded(params: {
    userId: string;
    scope?: string;
    token: string;
    storedSecret: string;
    nowMs?: number;
  }): GuardedTotpResult {
    const nowMs = params.nowMs ?? Date.now();
    const scope = params.scope || "login";
    const lockKey = `${params.userId}`;
    const existingLock = this.failureState.get(lockKey);

    if (existingLock && existingLock.lockedUntilMs > nowMs) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existingLock.lockedUntilMs - nowMs) / 1000));
      return {
        allowed: false,
        valid: false,
        locked: true,
        replayed: false,
        retryAfterSeconds,
      };
    }

    // Expired lockout clears cleanly (note: lockedUntilMs === 0 means accumulated unlocked failures)
    if (existingLock && existingLock.lockedUntilMs > 0 && existingLock.lockedUntilMs <= nowMs) {
      this.failureState.delete(lockKey);
    }

    const detail = MfaService.verifyTotpWithStep(params.token, params.storedSecret, nowMs);
    const replayKey = `${scope}:${params.userId}`;
    const lastCounter = this.lastAcceptedCounterByScope.get(replayKey);

    if (detail.valid && detail.matchedCounter !== undefined) {
      if (lastCounter !== undefined && detail.matchedCounter <= lastCounter) {
        const failed = this.recordFailure(lockKey, nowMs);
        return {
          allowed: !failed.locked,
          valid: false,
          locked: failed.locked,
          replayed: true,
          retryAfterSeconds: failed.retryAfterSeconds,
        };
      }

      this.lastAcceptedCounterByScope.set(replayKey, detail.matchedCounter);
      this.failureState.delete(lockKey);
      return {
        allowed: true,
        valid: true,
        locked: false,
        replayed: false,
      };
    }

    const failed = this.recordFailure(lockKey, nowMs);
    return {
      allowed: !failed.locked,
      valid: false,
      locked: failed.locked,
      replayed: false,
      retryAfterSeconds: failed.retryAfterSeconds,
    };
  }

  private recordFailure(lockKey: string, nowMs: number): { locked: boolean; retryAfterSeconds?: number } {
    const prev = this.failureState.get(lockKey);
    const nextCount = (prev ? prev.count : 0) + 1;

    if (nextCount >= this.maxFailures) {
      const lockedUntilMs = nowMs + this.lockoutDurationMs;
      this.failureState.set(lockKey, { count: nextCount, lockedUntilMs });
      return {
        locked: true,
        retryAfterSeconds: Math.max(1, Math.ceil(this.lockoutDurationMs / 1000)),
      };
    }

    this.failureState.set(lockKey, { count: nextCount, lockedUntilMs: 0 });
    return { locked: false };
  }
}
