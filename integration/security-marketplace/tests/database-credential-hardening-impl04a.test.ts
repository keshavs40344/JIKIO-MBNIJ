import { describe, expect, it } from "vitest";
import { resolveDatabaseUrl, resolveDirectDatabaseUrl } from "../src/config/security-config.js";

describe("IMPL-04A database credential validation", () => {
  const url = (password: string, username = "marketplace") =>
    `postgresql://${username}:${password}@db.internal/marketplace?sslmode=require`;
  it.each(["", "abc123", "aaaaaaaaaaaa", "password123", "%70assword123", "postgres2026", "changeme12345", "abc%20", "%ZZ"])("rejects weak or malformed credentials (%s)", (password) => {
    const connection = url(password);
    expect(() => resolveDatabaseUrl({ NODE_ENV: "production", DATABASE_URL: connection })).toThrow();
    expect(() => resolveDirectDatabaseUrl({ NODE_ENV: "production", DIRECT_URL: connection })).toThrow();
  });
  it("rejects missing username", () => {
    expect(() => resolveDatabaseUrl({ NODE_ENV: "production", DATABASE_URL: url("SyntheticPass9xKm", "") })).toThrow();
  });
  it.each(["SyntheticPass9xKm", "Synthetic%40Pass9xKm"])("accepts non-placeholder credentials (%s)", (password) => {
    const connection = url(password);
    expect(resolveDatabaseUrl({ NODE_ENV: "production", DATABASE_URL: connection })).toBe(connection);
    expect(resolveDirectDatabaseUrl({ NODE_ENV: "production", DIRECT_URL: connection })).toBe(connection);
  });
  it("does not expose rejected password in error messages", () => {
    const password = "password123";
    expect(() => resolveDatabaseUrl({ NODE_ENV: "production", DATABASE_URL: url(password) })).toThrow(/non-trivial database password/);
    try {
      resolveDatabaseUrl({ NODE_ENV: "production", DATABASE_URL: url(password) });
    } catch (error) {
      expect(String(error)).not.toContain(password);
    }
  });
});
