CREATE TABLE "BuyerInquiry" (
  "id" TEXT PRIMARY KEY,
  "buyerId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "productId" TEXT REFERENCES "Product"("id") ON DELETE CASCADE,
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "status" TEXT NOT NULL CHECK ("status" IN ('OPEN','PUBLISHED','DECLINED','WITHDRAWN','REVIEWING')),
  "openKey" TEXT UNIQUE,
  "publicQuestion" TEXT,
  "answer" TEXT,
  "reviewedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CHECK ("status" <> 'PUBLISHED' OR ("productId" IS NOT NULL AND "publicQuestion" IS NOT NULL AND "answer" IS NOT NULL)),
  CHECK (("status" IN ('OPEN','REVIEWING')) = ("openKey" IS NOT NULL))
);
CREATE INDEX "BuyerInquiry_productId_status_createdAt_idx" ON "BuyerInquiry"("productId","status","createdAt");
CREATE INDEX "BuyerInquiry_status_createdAt_idx" ON "BuyerInquiry"("status","createdAt");
CREATE INDEX "BuyerInquiry_buyerId_createdAt_idx" ON "BuyerInquiry"("buyerId","createdAt");
