# Draft security reconciliation (A phase)

Source: draft PR #3 and integration branch head 07fec8ea0c1895f973d8a59c7746b35dc31e93e2.
Only the origin guard is ported in this PR. It preserves Vary, rejects malformed origins and untrusted unsafe requests, supports explicitly configured live/demo origins, and never trusts forwarded host headers. No-Origin server clients are still subject to the original API authorization. Signed payment callback paths keep their existing provider-side validation. Existing API routes and frontend inline handlers are preserved; the draft's strict CSP is not enabled because it would break those handlers. Behind TLS termination, list every legitimate public storefront origin in ALLOWED_ORIGINS or the relevant runtime origin before rollout. No production settings are changed by this PR.

Also bounds search autocomplete to five results using the existing server pagination. Database retrieval itself is not yet paginated.

Draft #6 is a branch reconciliation, not a verified release to main. Remaining changes (rate limiting, proxy trust, KYC download permissions, security tests and CSP migration) must be individually reconciled and tested; do not blindly merge either old draft. No production deployment or throughput claim.
