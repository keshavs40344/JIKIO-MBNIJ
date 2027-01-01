ALTER TABLE "ReturnRequest"
  ADD COLUMN "exchangeStage" TEXT,
  ADD COLUMN "replacementSku" TEXT,
  ADD COLUMN "exchangeTracking" TEXT,
  ADD CONSTRAINT "exchange_state_valid" CHECK (
    ("exchangeStage" IS NULL AND "replacementSku" IS NULL AND "exchangeTracking" IS NULL)
    OR ("exchangeStage" IS NOT NULL AND "reason" = 'EXCHANGE' AND "status" = 'APPROVED' AND (
      ("exchangeStage" IN ('INSPECTED','FAILED') AND "replacementSku" IS NULL AND "exchangeTracking" IS NULL)
      OR ("exchangeStage" IN ('DISPATCHED','DELIVERED') AND "replacementSku" IS NOT NULL AND "exchangeTracking" IS NOT NULL)
    ))
  );

ALTER TABLE "CustomerOrder" ADD COLUMN "shippingOffer" TEXT;

ALTER TABLE "BuyerInquiry" ADD COLUMN "clearedAt" TIMESTAMP(3);
