-- AlterTable
ALTER TABLE "card_batches" ADD COLUMN     "orderId" TEXT;

-- CreateIndex
CREATE INDEX "card_batches_orderId_idx" ON "card_batches"("orderId");

-- AddForeignKey
ALTER TABLE "card_batches" ADD CONSTRAINT "card_batches_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "card_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

