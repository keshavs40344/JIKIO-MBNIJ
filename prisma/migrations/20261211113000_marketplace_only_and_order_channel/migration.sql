ALTER TABLE "Product" ADD COLUMN "storeListed" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "CustomerOrder" ADD COLUMN "storeSellerId" TEXT;
ALTER TABLE "Product" ADD CONSTRAINT "Product_published_channel"
CHECK ("marketplaceListed" OR "storeListed");
