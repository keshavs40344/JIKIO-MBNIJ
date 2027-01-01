-- CreateTable
CREATE TABLE "CommerceIdempotencyKey" (
    "id" TEXT NOT NULL,
    "principalId" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "responseJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommerceIdempotencyKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportCase" (
    "id" TEXT NOT NULL,
    "publicRef" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "subOrderId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "issueType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'AWAITING_SELLER',
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "assigneeId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "reopenCount" INTEGER NOT NULL DEFAULT 0,
    "firstResponseAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "dueAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupportCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportCaseMessage" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "visibility" TEXT NOT NULL DEFAULT 'CUSTOMER_FACING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportCaseMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceJournalEntry" (
    "id" TEXT NOT NULL,
    "sourceRef" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "orderId" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "entryType" TEXT NOT NULL,
    "deltaPaise" BIGINT NOT NULL,
    "actorId" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "reversesEntryId" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceJournalEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CommerceIdempotencyKey_principalId_createdAt_idx" ON "CommerceIdempotencyKey"("principalId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CommerceIdempotencyKey_principalId_operation_idempotencyKey_key" ON "CommerceIdempotencyKey"("principalId", "operation", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "SupportCase_publicRef_key" ON "SupportCase"("publicRef");

-- CreateIndex
CREATE INDEX "SupportCase_sellerId_status_idx" ON "SupportCase"("sellerId", "status");

-- CreateIndex
CREATE INDEX "SupportCase_customerId_createdAt_idx" ON "SupportCase"("customerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SupportCase_customerId_idempotencyKey_key" ON "SupportCase"("customerId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "SupportCaseMessage_caseId_createdAt_idx" ON "SupportCaseMessage"("caseId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceJournalEntry_sourceRef_key" ON "FinanceJournalEntry"("sourceRef");

-- CreateIndex
CREATE INDEX "FinanceJournalEntry_sellerId_occurredAt_idx" ON "FinanceJournalEntry"("sellerId", "occurredAt");

-- CreateIndex
CREATE INDEX "FinanceJournalEntry_orderId_idx" ON "FinanceJournalEntry"("orderId");

-- AddForeignKey
ALTER TABLE "SupportCaseMessage" ADD CONSTRAINT "SupportCaseMessage_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "SupportCase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

