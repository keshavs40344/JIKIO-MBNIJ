CREATE TABLE "SellerStorefrontDraft" (
    "sellerId" TEXT NOT NULL,
    "headline" TEXT NOT NULL,
    "intro" TEXT NOT NULL,
    "theme" TEXT NOT NULL,
    "featuredSlug" TEXT,
    "seoTitle" TEXT NOT NULL DEFAULT '',
    "seoDescription" TEXT NOT NULL DEFAULT '',
    "featuredSections" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SellerStorefrontDraft_pkey" PRIMARY KEY ("sellerId")
);
ALTER TABLE "SellerStorefrontDraft" ADD CONSTRAINT "SellerStorefrontDraft_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "SellerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
