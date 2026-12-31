// Private seller builder contract; never used to publish or render public HTML.
export type StorefrontDraftConfig = {
  headline: string;
  intro: string;
  theme: "wine" | "forest" | "ink";
  featuredSlug: string | null;
  seoTitle: string;
  seoDescription: string;
  featuredSections: string[];
};
export type StorefrontDraftRecord = StorefrontDraftConfig & {
  revision: number;
  updatedAt: string;
};
export type StorefrontDraftSave = {
  expectedRevision: number;
  config: StorefrontDraftConfig;
};

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function boundedText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value);
}
const sectionIds = new Set(["hero", "catalogue", "about"]);

// Strict at the API boundary: no seller ID, raw HTML configuration, or publication settings.
export function parseStorefrontDraftSave(value: unknown): StorefrontDraftSave | null {
  if (!object(value) || Object.keys(value).some(key => key !== "expectedRevision" && key !== "config")) return null;
  const { expectedRevision, config } = value;
  if (typeof expectedRevision !== "number" || !Number.isInteger(expectedRevision) || expectedRevision < 0 || expectedRevision > 2147483646 || !object(config)) return null;
  const allowed = new Set(["headline", "intro", "theme", "featuredSlug", "seoTitle", "seoDescription", "featuredSections"]);
  if (Object.keys(config).some(key => !allowed.has(key))) return null;
  const { headline, intro, theme, featuredSlug, seoTitle = "", seoDescription = "", featuredSections = [] } = config;
  if (!boundedText(headline, 80) || !headline.trim() || !boundedText(intro, 240) ||
      (theme !== "wine" && theme !== "forest" && theme !== "ink") ||
      (featuredSlug !== null && (!boundedText(featuredSlug, 200) || !/^[a-z0-9-]+$/.test(featuredSlug))) ||
      !boundedText(seoTitle, 80) || !boundedText(seoDescription, 160) ||
      !Array.isArray(featuredSections) || featuredSections.length > sectionIds.size ||
      !featuredSections.every((item: unknown) => typeof item === "string" && sectionIds.has(item)) ||
      new Set(featuredSections).size !== featuredSections.length) return null;
  return { expectedRevision, config: {
    headline: headline.trim(), intro: intro.trim(), theme, featuredSlug,
    seoTitle: seoTitle.trim(), seoDescription: seoDescription.trim(), featuredSections: [...featuredSections],
  } };
}

export function copyStorefrontDraft(record: StorefrontDraftRecord): StorefrontDraftRecord {
  return { ...record, featuredSections: [...record.featuredSections] };
}
