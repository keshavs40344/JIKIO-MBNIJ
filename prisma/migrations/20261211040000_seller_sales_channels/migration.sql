ALTER TABLE "Product" ADD COLUMN "marketplaceListed" BOOLEAN NOT NULL DEFAULT true;
CREATE INDEX "Product_marketplaceListed_moderationStatus_isActive_idx"
ON "Product"("marketplaceListed", "moderationStatus", "isActive");

-- Rows predating storeSlug receive a stable link without changing existing links.
UPDATE "SellerProfile"
SET "storeSlug" = 'shop-' || SUBSTRING(MD5("id"), 1, 24)
WHERE "storeSlug" IS NULL;

ALTER TABLE "SellerProfile" ADD COLUMN "requestedStoreDomain" TEXT;
