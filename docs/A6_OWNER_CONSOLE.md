# A6 owner console

Load only selected owner tabs (one request for moderation, categories, sellers, audit or tax; two for integrations). Replace unescaped seller text and interpolated inline action handlers in moderation/category/tax rows with escaped text and delegated actions. Retain inactive category records for editing. Add owner-only seller document list, audited inspection and authenticated downloads using A2, with no raw storage keys in response. Validate audit queries and seller decisions, correct audit timestamps and add filters. Tests cover role isolation, metadata minimisation and malformed inputs.

Limits: document inspection is not individual document approval; full KYC review workflow, production storage, remaining CSP migration, owner UI browser verification and actual latency benchmarks remain pending. Existing product moderation/tax policy preserved. No deployment change. CI required before merge.
