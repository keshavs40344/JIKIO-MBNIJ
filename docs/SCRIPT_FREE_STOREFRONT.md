# Script-free storefront (progressive enhancement)

Native GET forms, server-rendered product listings and details, category selection, sorting, and pagination are available at /browse. The primary storefront exposes a noscript link. The script-free route sends no client-side scripts and restricts script execution with CSP. It uses the existing repository/channel checks and ranking function, not duplicate mock catalogue data. CSS provides responsive layout and motion-safe hover. Browser tests run with JavaScript disabled. This is an alternate browse route, not complete SSR migration. Account, cart, payment, seller and owner workflows still require the interactive site. Browser native image lazy loading may be disabled when scripting is disabled; pages are limited to 24 items instead. Database retrieval is still unbounded internally. No performance benchmark or hosted deploy claim.

A3 reconciliation: PR #26 standalone CI passed (48770754403). Reconciled onto main containing merged A2 #25. Always-visible footer link supports users with selective script blocking, for whom noscript alone is insufficient. Integrated CI pending.

Native minimum/maximum price filters and seller-scoped regression coverage added. Browse errors now use HTML instead of raw API JSON. No database performance claim.
