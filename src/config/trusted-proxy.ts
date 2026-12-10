import { isIP } from "node:net";

export function resolveTrustedProxies(env: NodeJS.ProcessEnv = process.env): false | string[] {
  const raw = env.TRUSTED_PROXY_CIDRS?.trim();
  if (!raw) return false;
  const entries = raw.split(",").map(value => value.trim());
  for (const entry of entries) {
    const parts = entry.split("/");
    const family = isIP(parts[0]);
    const max = family === 4 ? 32 : 128;
    if (!family || parts.length > 2 ||
        (parts.length === 2 && (!/^\d+$/.test(parts[1]) || Number(parts[1]) < 1 || Number(parts[1]) > max))) {
      throw new Error("Invalid TRUSTED_PROXY_CIDRS configuration.");
    }
  }
  return entries;
}
