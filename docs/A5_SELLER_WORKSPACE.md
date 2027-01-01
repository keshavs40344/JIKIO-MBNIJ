# A5 Seller workspace audit and improvement

Changes: fetch only the selected seller tab, avoid redundant public catalogue requests after seller edits, use server-calculated commission estimates rather than hardcoded 12% values, validate price preview inputs, add actual KYC listing/upload/download controls using A2 authenticated APIs, maintain seller-role restrictions and accessibility status messages. No new external service or dependency.

Remaining: browser verification for KYC UI, distributed auth rate limits, full owner-side document verification, server-side no-JavaScript seller mutations with CSRF, pagination for large seller datasets and live storage. CI must pass before integration. Existing order, catalogue, inventory, settlement and onboarding features preserved.
