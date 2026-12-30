# A4 Authentication and session boundaries

- Bind session to the signed user ID, enforce expiry and current account status/role, and compare seller identity to current database profile.
- Use existing strong JWT secret resolver, validate token claims and registration/login input; reject new bcrypt passwords above 72 UTF-8 bytes.
- Per-process bounded fixed-window attempt budgets, including administrator MFA attempts and registration. These are request limits, not a distributed fraud solution. Reverse proxy deployments share the socket IP budget until verified trusted-proxy configuration is implemented. No untrusted forwarded IPs are accepted. Multi-instance rate limiting and shared Valkey/Redis storage remain required.
- Logout-all API and local view cleanup; explicit notification if network revocation cannot be confirmed. Existing bearer tokens and 15-minute lifetime preserved. Role changes require sign-in again; this matches seller onboarding flow.
- Tests cover mismatched owners, stale role, logout-all, malformed payloads, limits and bounded memory. Full CI required before merge.
- Remaining: native no-JS login and cookie session CSRF design, MFA replay prevention, strict CSP migration, distributed rate limits, account recovery, hosted verification. No claim of completed authentication migration.
