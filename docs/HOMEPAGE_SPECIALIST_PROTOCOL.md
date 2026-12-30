# IKIO homepage specialist protocol

## Constraints
English-first; GitHub Pages; synthetic data; no paid APIs or external tracking. Preserve the native marketplace and distinguish browser simulation from live functionality.

## Review sequence
1. Commerce inventories existing routes, data and shopping gaps.
2. Creative proposes two compositions and component specifications.
3. Engineering reviews feasibility, CSP, accessibility, performance and regression risk.
4. Record disagreements, evidence, decision, owner and acceptance criteria before coding.
5. Implement in small reversible changes; run available tests and report actual results.
6. Publish only after review gates pass; document unverified items and rollback commit.

## Proposed backlog (audit before implementation)
- P0: hero and navigation hierarchy, mobile layout, route correctness, accessibility, image performance.
- P1: new arrivals backed by real sample timestamps, designer spotlight, curated collections, fabric discovery, quick shop, product comparison.
- P2: seasonal edits, outfit builder, local recommendations, saved collections, editorial journal, trust centre and mega footer.

## Decision record template
Feature | Existing evidence | Creative proposal | Commerce review | Engineering review | Decision | Test evidence | Open risks

## Release gates
No fabricated promotions or popularity metrics. No new broken links, console errors or route leakage. Test 320/375/768/1024/1440px, keyboard and reduced motion. Target WCAG 2.2 AA and Core Web Vitals LCP <=2.5s, INP <=200ms, CLS <=0.1; report measurements only when actually collected. Verify Pages deployment separately from commit success.

These are reusable review profiles, not evidence of independently running agents.
