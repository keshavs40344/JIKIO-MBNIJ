import { describe, expect, it } from "vitest";
import { copyStorefrontDraft, parseStorefrontDraftSave } from "../src/storefront/storefront-draft.js";

const config = { headline: " Shop ", intro: " Hello ", theme: "forest", featuredSlug: null };
const payload = (patch: Record<string, unknown> = {}) => ({ expectedRevision: 0, config: { ...config, ...patch } });

describe("private storefront draft contract", () => {
  it("normalizes valid fields, optional SEO and ordered section IDs", () => {
    expect(parseStorefrontDraftSave(payload())).toEqual({
      expectedRevision: 0, config: { headline: "Shop", intro: "Hello", theme: "forest", featuredSlug: null, seoTitle: "", seoDescription: "", featuredSections: [] },
    });
    expect(parseStorefrontDraftSave(payload({ seoTitle: " Title ", seoDescription: " Description ", featuredSections: ["about", "hero"] }))?.config)
      .toMatchObject({ seoTitle: "Title", seoDescription: "Description", featuredSections: ["about", "hero"] });
  });
  it("rejects malformed types, missing required fields, unknown fields and excessive lengths without throwing", () => {
    for (const malformed of [undefined, null, [], {}, "text", { expectedRevision: 0, config: null },
      { expectedRevision: 0, config: { ...config, headline: undefined } },
      { expectedRevision: 0, config: { ...config, intro: undefined } },
      { expectedRevision: 0, config: { ...config, featuredSlug: undefined } },
      { expectedRevision: 0, config: { ...config, seoDescription: null } },
      payload({ headline: null }), payload({ headline: " " }), payload({ headline: "x".repeat(81) }),
      payload({ intro: "x".repeat(241) }), payload({ seoDescription: "x".repeat(161) }),
      payload({ featuredSections: "hero" }), payload({ featuredSections: [null] }),
      payload({ featuredSections: [[]] }), payload({ featuredSections: [{}] }),
      payload({ featuredSections: ["hero", "hero"] }), payload({ featuredSections: ["other"] }),
      payload({ theme: "arbitrary" }), payload({ sellerId: "foreign" }), payload({ featuredSlug: "https://example.test" }),
      { expectedRevision: "0", config }, { expectedRevision: -1, config }, { expectedRevision: 2147483647, config },
    ]) expect(parseStorefrontDraftSave(malformed)).toBeNull();
  });
  it("copies ordered section arrays rather than exposing repository mutable state", () => {
    const parsed = parseStorefrontDraftSave(payload({ featuredSections: ["hero"] }))!;
    const record = { ...parsed.config, revision: 1, updatedAt: new Date().toISOString() };
    copyStorefrontDraft(record).featuredSections.push("about");
    expect(record.featuredSections).toEqual(["hero"]);
  });
});
