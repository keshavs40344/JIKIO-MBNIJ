CREATE TYPE "ListingVisibility" AS ENUM ('BOTH', 'MARKETPLACE', 'STORE');

ALTER TABLE "Product" ADD COLUMN "visibility" "ListingVisibility" NOT NULL DEFAULT 'BOTH';
ALTER TABLE "CustomerOrder" ADD COLUMN "storeSellerId" TEXT;
