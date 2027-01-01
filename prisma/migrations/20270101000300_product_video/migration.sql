CREATE TABLE "ProductVideo" (
  "productId" TEXT PRIMARY KEY REFERENCES "Product"("id") ON DELETE CASCADE,
  "sellerId" TEXT NOT NULL,
  "videoId" TEXT NOT NULL CHECK ("videoId" ~ '^[A-Za-z0-9_-]{11}$'),
  "status" TEXT NOT NULL CHECK ("status" IN ('PENDING','APPROVED','DECLINED','WITHDRAWN')),
  "revision" INTEGER NOT NULL CHECK ("revision" > 0),
  "reviewerId" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "ProductVideo_status_updatedAt_idx" ON "ProductVideo"("status","updatedAt");
