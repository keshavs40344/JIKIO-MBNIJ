#!/usr/bin/env tsx
import crypto from "crypto";
import readline from "node:readline/promises";
import { Writable } from "node:stream";
import { PasswordService } from "../src/auth/password.service.js";
import { MfaService } from "../src/auth/mfa.service.js";
import { createMarketplaceRepository } from "../src/database/repository-factory.js";
import { assertStrongProductionSecret } from "../src/config/security-config.js";
import type { UserRecord } from "../src/types/auth.js";
import { UserRole } from "../src/types/auth.js";

async function prompt(question: string, secret = false): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error("Use a private interactive terminal.");
  let muted = false;
  const output = new Writable({
    write(chunk, _encoding, callback) {
      if (!muted) process.stdout.write(chunk);
      callback();
    },
  });
  const rl = readline.createInterface({ input: process.stdin, output, terminal: true });
  try {
    process.stdout.write(question);
    muted = secret;
    return (await rl.question("")).trim();
  } finally {
    rl.close();
    if (secret) process.stdout.write("\n");
  }
}

export async function bootstrapSuperAdmin(
  repo: {
    findUserByEmail(email: string): Promise<UserRecord | null>;
    createUser(user: UserRecord, firstOwner?: boolean): Promise<UserRecord>;
  },
  providedToken?: string,
  providedEmail?: string,
  providedPassword?: string
): Promise<{ success: boolean; message: string; userId?: string; totpSecret?: string }> {
  const expectedToken = process.env.OWNER_BOOTSTRAP_INVITE_TOKEN;

  if (!expectedToken || expectedToken.includes("placeholder")) {
    return {
      success: false,
      message: "Bootstrap failed: OWNER_BOOTSTRAP_INVITE_TOKEN must be securely configured in environment.",
    };
  }

  const token = providedToken || (await prompt("Enter Owner Bootstrap Secret Token: ", true));

  const tokenBytes = Buffer.from(token);
  const expectedBytes = Buffer.from(expectedToken);
  if (tokenBytes.length !== expectedBytes.length || !crypto.timingSafeEqual(tokenBytes, expectedBytes)) {
    return {
      success: false,
      message: "Bootstrap failed: Invalid bootstrap token. Access denied.",
    };
  }

  const email = providedEmail || (await prompt("Enter Super Admin operational email (e.g. ops@domain.com): "));
  if (!email || !email.includes("@")) {
    return { success: false, message: "Bootstrap failed: Valid email is required." };
  }

  // Check if super admin already exists
  const existing = await repo.findUserByEmail(email);
  if (existing) {
    return { success: false, message: "Bootstrap failed: Account already exists." };
  }

  const password = providedPassword || (await prompt("Enter Super Admin initial password (min 12 chars, upper, lower, digit, symbol): ", true));
  const validation = PasswordService.validateComplexity(password, true);
  if (!validation.valid) {
    return { success: false, message: `Bootstrap failed: ${validation.message}` };
  }

  const passwordHash = await PasswordService.hash(password);
  const totpSecret = MfaService.generateTotpSecret();

  const user = await repo.createUser({
    id: crypto.randomUUID(),
    email: email.toLowerCase(),
    phone: null,
    passwordHash,
    role: UserRole.SUPER_ADMIN,
    isActive: true,
    isMfaEnabled: true,
    mfaSecret: totpSecret,
    createdAt: new Date(),
    updatedAt: new Date(),
  }, true);

  return {
    success: true,
    message: "Super Admin account successfully bootstrapped with mandatory MFA enabled.",
    userId: user.id,
    totpSecret,
  };
}

async function runCli() {
  assertStrongProductionSecret("MFA_ENCRYPTION_KEY", process.env.MFA_ENCRYPTION_KEY);
  assertStrongProductionSecret("OWNER_BOOTSTRAP_INVITE_TOKEN", process.env.OWNER_BOOTSTRAP_INVITE_TOKEN);
  const { repo, backend } = createMarketplaceRepository();
  if (backend !== "postgres") throw new Error("Owner bootstrap requires the persistent database.");
  try {
    const result = await bootstrapSuperAdmin(repo);
    if (!result.success) {
      console.error(result.message);
      process.exitCode = 1;
      return;
    }
    // Display once in the local terminal for authenticator enrolment.
    console.log(result.message);
    console.log("Authenticator setup key:", MfaService.hexSecretToBase32(result.totpSecret!));
  } finally {
    await repo.disconnect();
  }
}

if (process.argv[1]?.endsWith("bootstrap-owner.ts")) {
  runCli().catch(() => {
    console.error("Owner bootstrap failed. Check configuration and whether an owner account already exists.");
    process.exitCode = 1;
  });
}
