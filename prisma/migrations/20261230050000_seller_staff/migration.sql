CREATE TABLE "SellerStaff" (
  "id" TEXT PRIMARY KEY,
  "sellerId" TEXT NOT NULL REFERENCES "SellerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "memberId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "accepted" BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE UNIQUE INDEX "SellerStaff_sellerId_memberId_key" ON "SellerStaff"("sellerId","memberId");
CREATE INDEX "SellerStaff_memberId_idx" ON "SellerStaff"("memberId");
