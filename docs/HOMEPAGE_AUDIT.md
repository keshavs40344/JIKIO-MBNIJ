# Homepage corrective audit

## Reviewed scope
Pages index.html, edition.js, edition.css and sample ICM catalogue. This is a source review, not a complete marketplace or browser audit.

## Corrections
- Exact Silk facet did not match base material values; use Pure silk.
- Replace duplicate occasion edits with Pure silk, Cotton and Accessories.
- Calculate budget counts from active catalogue and hide empty cards.
- Escape closes marketplace menu and restores summary focus.
- Move five homepage style blocks to edition.css.

## Repeatable manual regression checklist (not yet executed)
- Load homepage and verify no console errors or missing assets.
- Open each budget, material, curated, department and store card; verify count and filter match.
- Pause a sample listing, return home, verify counts and visibility.
- Navigate back/forward and reload direct filtered URLs.
- Verify homepage sections hidden on product, account, cart and seller routes.
- Test menu keyboard opening, Escape and focus restoration.
- Test widths 320, 375, 768, 1024, 1440; check overflow and image layout.
- Test reduced motion, keyboard navigation and contrast.
- Verify cart, wishlist, seller and simulated checkout regressions.
- Verify deployed Pages separately; record actual results and screenshots.

## Release evidence
main correction: 7bbafea7c148601f8dabaa88cbbed4d853f75fd9
Pages correction: b3bd3b355d16adf5bd755d4d8e0feac611072dfd
Matching content blob hashes returned for the three changed files. Browser execution and public deployment not verified.
