# IKIO customer marketplace and architecture decision

31 December 2026. Base 39b51f7. The implementation roadmap calls architecture selection Phase 1. The expanded product plan uses Phase 1 for the customer marketplace. These are separate acceptance decisions.

## Architecture decision

Retain the TypeScript Express modular application with Prisma and PostgreSQL. Use the in-memory repository for isolated demo and tests. Keep the optional Go ranking worker behind the existing fallback. No engine migration or hosted-data change is needed for this increment.

| Candidate | Evidence in this repository | Work before adoption |
| --- | --- | --- |
| Current Express application | Seller isolation, channel selection, split-order and ledger tests run against the existing interfaces | Preserve both repository implementations, verify migrations and concurrency in CI |
| Mercur | No validated adapter or migration in this baseline | Map seller permissions, products, channel flags, inventory reservations, split orders and ledger history. Run the same acceptance suite before cutover |
| Spree | No validated adapter or migration in this baseline | Map identities, merchant boundaries, fulfilment, returns and settlements. Prove transactional parity and recovery before cutover |

This is an engineering recommendation based on the existing code. No external engine benchmark or external migration cost was measured. Keep existing primary keys. If a replacement is evaluated, first import a synthetic snapshot, replay the channel and split-order tests, compare inventory and ledger totals, and retain the original database until a rollback rehearsal succeeds.

| Owner | Authority | Regression evidence |
| --- | --- | --- |
| Customer account | Own address, profile, wishlist backup, order access | a9-customer-account, verify-persistence |
| Seller | Own listings, variants and eligible fulfilment packages | foundation-security, storefront-channels |
| Marketplace | Channel visibility, server prices, reservations and order splitting | marketplace-lifecycle, commercial-governance-hardening, seller-pricing-tax-workflow |
| Finance and owner | Moderation, ledger and settlement rules | a6-owner-operations and verify-persistence |
| Browser | Local bag, collection labels and tab history | verify-catalog-browser and smoke-homepage |

Paytm has a simulation path. Razorpay and Cashfree identifiers alone do not establish a working payment adapter. Each live provider needs approved credentials, verified initiation, callbacks, reconciliation, refunds and failure tests. Manual fulfilment status updates and a courier API are distinct. Courier adoption requires serviceability, booking, tracking, return pickup and COD settlement tests. Provider pricing, credentials and approval are unverified. Keep live checkout disabled.

## Buyer verification

1. Search for साड़ी, silk sareee or रेशम साड़ी. Search history stays per tab and store, and respects the account history switch. These are curated aliases, not unrestricted language translation.
2. Heart two or three available pieces. On the wishlist, apply collection names, filter, and compare available sizes, colours, seller, price and materials. Remove a name by applying an empty value. Names stay in this browser.
3. Under Account, explicitly back up the marketplace selection or restore it on another signed-in browser. Backup replaces prior IDs after confirmation. Restore merges IDs locally. Clearing local data and deleting the account backup are separate operations. Static Pages only uses local data.
4. In demo checkout save or load one default Indian address. Use synthetic details. Removing this address in Account does not edit past orders. Account download includes profile, saved details and customer-visible order history.
5. Retry the same demo checkout with the same UUID Idempotency-Key. Replay returns the stored order. Changed items, store or address must conflict. The browser keeps the attempt in memory only. After reload, check order history before resubmission. This mechanism does not initiate real payments.

## Discovery follow-up

Homepage price bands use the lowest in-stock variant and non-overlapping thresholds of ₹5,000, ₹15,000 and ₹30,000. Recent suggestions use the current tab’s viewed products, category, material and occasion. A photo search compares average centre RGB with available seller swatches in the browser. It cannot identify patterns or recognize a garment. Size options show seller labels and current variant prices without inventing measurements.

## Customer support and saved products

Apply the additive buyer inquiry migration before using these features on PostgreSQL. The static public preview has no customer accounts or moderation controls.

- Ask a question on a listed product. One question may be pending per customer and piece. The original message stays private. Under Admin → Reviews, edit a public question and answer before publishing. Declining a published answer removes it from the public list. Keep contact information out of public answers.
- Configure approved product videos in IKIO_PRODUCT_VIDEOS_JSON as a JSON object mapping exact product slugs to 11-character YouTube IDs. No player loads until the shopper clicks. Missing configuration leaves video hidden.
- Account → Questions and deletion requests supports submission and withdrawal. Owners can mark requests under review or decline. This workflow does not erase data or claim to resolve retention obligations.
- Enable account wishlist sync on each signed-in page session. Each change saves one item. Account items refresh when the window regains focus or Wishlist opens. Reload ends sync. The existing manual backup replaces account items only after confirmation.
- Select Exchange request on a returnable delivered item and describe the requested size or colour. Existing return quantity and ownership rules apply. Approval does not reserve or ship a replacement.

## Style journal and demo offer

The Express homepage assembles styling stories from available marketplace pieces. Each story links two separately priced products. Totals use the minimum available price for each piece before taxes and delivery. Missing pairs are omitted.

In memory simulation, apply IKIODEMO in the bag to waive platform shipping. Seller-managed charges remain payable. Orders are repriced and split by seller. The offer ends when switching stores or reloading. Database-backed and real payment attempts cannot use it.

## Open product acceptance

Remaining work includes full merchandising and editorial coverage, full garment image matching beyond local colour search, seller-supplied sizing charts and video assets, final account erasure and retention rules, production promotion rules, replacement fulfilment, integrated carrier estimates, live payments, COD, reconciliation and real refunds. No production approval or domain change is included.
