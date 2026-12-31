# Phase 4: private storefront draft API

This contract saves a seller's working draft separately from the public storefront. It never publishes,
changes domain mappings, uploads images, sends marketing campaigns, or creates real payments.

- `GET /api/v1/seller/storefront/draft` returns `{success:true,data:null}` for no draft; otherwise
  data contains the configuration below, an integer revision and an ISO timestamp `updatedAt`.
- `PUT /api/v1/seller/storefront/draft` requires the approved seller's own authenticated session.
  Send `{expectedRevision:0,config:{headline:"My shop",intro:"",theme:"wine",featuredSlug:null}}`.
  Later saves send the last successful revision; revisions increment by one. A stale revision yields
  HTTP 409, so the client must preserve its unsaved text, reload the latest revision, and explicitly reconcile.
  Never silently overwrite or retry with the newest revision.
- Required config fields: headline (nonblank, max 80 UTF-16 code units), intro (max 240),
  theme (wine, forest or ink), featuredSlug (null or an approved listing slug belonging to the seller's store).
  Optional fields on full replacement: seoTitle (max 80, default empty), seoDescription (max 160, default empty),
  featuredSections (ordered distinct IDs hero, catalogue, about; default empty). These values configure only the private preview and downloaded HTML metadata/section order; they do not enable publishing or live SEO changes. An empty section array selects the default hero and catalogue.
- Invalid input or an unavailable foreign featured listing: HTTP 400; absent authentication: 401;
  disallowed role: 403; missing approved profile: 404. Unknown keys are rejected.
- Private no-store response; no caller-provided seller ID. An unavailable saved featured listing must be
  shown as unavailable in the UI and not rendered as a public listing. Keep the existing escaped,
  script-free preview/export path; never interpolate draft strings into unescaped HTML.
- PostgreSQL persists online drafts across process restarts; the memory demo repository is process-local.
  The browser editor starts with the saved revision, maintains unsaved text during address refresh, and makes conflict reconciliation explicit. Refreshing the public collection preserves edits; export re-fetches the collection before generating HTML. Current public shop remains unchanged.
  Apply the migration only in a disposable local CI database until an authorized release.
