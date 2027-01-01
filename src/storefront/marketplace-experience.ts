/**
 * Agent 1: Customer Marketplace Experience & Newsletter Consent Contract.
 * Composes editorial homepage sections strictly from verified catalogue metadata.
 */

export interface EditorialSection {
  id: string;
  kind: "ANNOUNCEMENT" | "HERO" | "COLLECTION" | "OCCASION" | "CRAFT_HERITAGE" | "TRUST";
  title: string;
  subtitle: string;
  ctaLabel: string;
  href: string;
}

export function buildHomepageExperience(): {
  announcement: EditorialSection;
  sections: EditorialSection[];
} {
  return {
    announcement: {
      id: "ann_craft",
      kind: "ANNOUNCEMENT",
      title: "Authentic Indian Handloom & Artisanal Fashion",
      subtitle: "Verified sellers · Direct atelier craft · Protected checkout",
      ctaLabel: "Explore collections",
      href: "/browse",
    },
    sections: [
      {
        id: "hero_mithila",
        kind: "HERO",
        title: "Mithila & Madhubani Heritage",
        subtitle: "Handpainted tussar silk drapes and ceremonial weaves from approved ateliers.",
        ctaLabel: "Shop Mithila edit",
        href: "/browse?search=madhubani",
      },
      {
        id: "occ_wedding",
        kind: "OCCASION",
        title: "Shop by Occasion",
        subtitle: "Wedding couture, festive silhouettes, and refined daywear.",
        ctaLabel: "Browse festive",
        href: "/browse?occasion=Festive",
      },
      {
        id: "col_craft",
        kind: "CRAFT_HERITAGE",
        title: "Regional Craftsmanship",
        subtitle: "Banarasi katan, Jaipur blockprint, and Madhubani handloom showcases.",
        ctaLabel: "View ateliers",
        href: "/#brands",
      },
      {
        id: "trust_service",
        kind: "TRUST",
        title: "Protected Marketplace Standards",
        subtitle: "Channel-verified inventory, transparent GST breakdown, and scoped return support.",
        ctaLabel: "View policies",
        href: "/browse",
      },
    ],
  };
}

export function validateNewsletterSubscription(input: {
  email: string;
  consentGranted: boolean;
}): { ok: boolean; reason?: string } {
  if (!input.consentGranted) {
    return { ok: false, reason: "Explicit marketing consent is required to subscribe." };
  }
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return { ok: false, reason: "Provide a valid email address." };
  }
  return { ok: true };
}
