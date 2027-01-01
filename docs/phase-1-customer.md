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

Homepage price bands use the lowest in-stock variant and non-overlapping thresholds of ₹5,000, ₹15,000 and ₹30,000. Recent suggestions use the current tab’s viewed products, category, material and occasion. Photo search runs on the device. Centre colour compares the middle of a photo with available swatches. Whole photo ranks available products by colour, contrast and eight edge orientations per cell across a 6 × 6 grid. It compares up to 60 distinct same-origin covers under /assets/ and /images/ from the current catalogue. Backgrounds and repeated covers can produce unrelated matches. A distance-weighted nearest-neighbour vote uses up to five distinct covers to suggest a subcategory when available and fall back to the main category. Conflicting category labels on a shared leading cover suppress the suggestion. No general garment recognition accuracy has been established.

## Seller measurements and delivery windows

On the Express application, open Inventory → Size chart. Enter positive measurements in centimetres for existing sizes. Leave unknown dimensions blank. Save, reopen and check the product page in cm and inches. Clearing all measurements hides the table. Concurrent updates require reopening the latest revision. The existing ProductAttribute table stores a product-level chart. Seller access requires an approved account and listing ownership.

IKIO_PUBLIC_TRANSIT_JSON accepts a public map of seller IDs to six-digit PIN codes and inclusive minimum and maximum transit days. For example, a test fixture can use `{"sample-seller":{"110001":[2,4]}}`. Both bounds must be integers between 0 and 90. Restart the application after configuration. Each listing exposes its own seller's public ranges. The browser checks the PIN locally, adds the dispatch lead time if supplied and labels other windows as time after dispatch. Invalid or missing configuration hides the form. Estimates do not establish courier availability or change checkout charges.

## Customer support and saved products

Apply the additive buyer inquiry migration before using these features on PostgreSQL. The static public preview has no customer accounts or moderation controls.

- Ask a question on a listed product. One question may be pending per customer and piece. The original message stays private. Under Admin → Reviews, edit a public question and answer before publishing. Declining a published answer removes it from the public list. Keep contact information out of public answers.
- Apply migration `20270101000300_product_video` before starting this version against PostgreSQL. In Seller → Inventory → Video, enter an 11-character YouTube video ID and confirm publication rights. Admin → Reviews → Product videos provides a review link and approval, decline and unpublish controls. A replacement returns to pending. Only the same revision can be approved. Sellers can withdraw their own submissions.
- A moderated record takes precedence over the legacy `IKIO_PRODUCT_VIDEOS_JSON` mapping even after withdrawal. No player loads until the shopper clicks. The automated browser check intercepts the player request locally. Verify actual playback, content rights, measurements and availability with approved assets before launch.
- Under Account → Orders open the order to see each package separately. The current stage follows seller updates. Dispatch and delivery dates are shown only when recorded, using India time. Cancelled and returned packages keep their explicit status without an active delivery timeline. No courier API calls are made.
- Account → Questions and deletion requests supports submission and withdrawal. Owners can mark requests under review or decline. Review alone leaves the account intact. See the optional deletion workflow below.
- Enable account wishlist sync on each signed-in page session. Each change saves one item. Account items refresh when the window regains focus or Wishlist opens. Reload ends sync. The existing manual backup replaces account items only after confirmation.
- Select Exchange request on a returnable delivered item and describe the requested size or colour. Existing return quantity and ownership rules apply. After approval, inspection and dispatch are separate steps.

## Style journal and demo offer

The Express homepage assembles styling stories from available marketplace pieces. Each story links two separately priced products. Totals use the minimum available price for each piece before taxes and delivery. Missing pairs are omitted.

In memory simulation, apply IKIODEMO in the bag to waive platform shipping. Seller-managed charges remain payable. Orders are repriced and split by seller. The offer ends when switching stores or reloading. Database-backed and real payment attempts cannot use it.

## Optional operations on the Express application

Apply migration `20270101000200_exchange` before starting the new database-backed build. For rollback, stop the new features and restore the preceding application while retaining the additive columns and their history. No deployment or hosted migration is part of this change.

- **Delivery offer** — Set `IKIO_PUBLIC_SHIPPING_OFFER_JSON` only for an approved public campaign. A test example is `{"code":"SHIPTEST","from":"2027-01-01T00:00:00Z","until":"2027-01-05T00:00:00Z"}`. UTC start is inclusive and end exclusive. The offer covers platform delivery for every eligible cart during the window. No user limits or budget caps apply. The server rechecks new orders and persists the code. Seller delivery fees stay intact. Payment activation remains separate.
- **Exchange** — For simulated orders, open Admin → Returns, approve an exchange, record inspection, then record confirmed dispatch using a same-product SKU at the original unit price and a tracking reference. Delivery confirmation closes the replacement. A failed inspection requires a reason. Dispatch deducts stock once. No automatic restocking, courier call, refund or ledger credit occurs. Outside simulation, manual processing requires explicit configuration of `IKIO_MANUAL_EXCHANGES=enabled`.
- **Account removal** — Leave `IKIO_EMPTY_ACCOUNT_ERASURE` unset until retention rules are approved. With the value `enabled`, move a request to Under review, then separately allow confirmation. After a 30-day withdrawal window measured from submission, the signed-in buyer re-enters their password and confirms permanent removal. Accounts with orders, staff or seller links, MFA or protected history are excluded. For eligible accounts deletion removes the account and dependent sessions, profile, saved addresses, wishlist and inquiries. Security audit records, backups and device-local data have separate retention. Withdrawal or decline blocks confirmation.

## Buyer acceptance on a published listing

Open Admin → Reviews → Check the buyer experience. Load the marketplace catalogue, select a variant by SKU and compare each published dimension with independent seller measurements in centimetres. The size count records chart coverage only. Open the buyer view to verify the approved video's content and playback. A published ID alone cannot demonstrate playback.

Choose the intended SKU before selecting a different photograph of the garment. The browser compares the photo against the same in-stock marketplace covers as the buyer search. Results measure product identity, not colour or size. Ties and unavailable targets stay separate from correct first results. Identical cover features and repeated test features are excluded. Reset before using a changed catalogue. No image, measurement or test result is sent to the server. The check cannot tell whether a modified image came from a catalogue photo, so use independently photographed items for acceptance.

The browser regression re-encodes seeded covers with a brightness change to exercise the matcher and checks tied listings. These are synthetic tests. Record results on independent seller material separately before accepting the live experience.

## Open product acceptance

Remaining work includes full merchandising and editorial coverage, garment recognition beyond visual similarity, seller entry of actual measurements and approved video assets, final account erasure and retention rules, approval of the promotion and exchange policies, physical pickup and dispatch, integrated carrier estimates, live payments, COD, reconciliation and real refunds. No production approval or domain change is included.
