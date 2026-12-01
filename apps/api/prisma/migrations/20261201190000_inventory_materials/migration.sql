-- AlterTable
ALTER TABLE "card_batches" ADD COLUMN     "materialId" TEXT,
ADD COLUMN     "materialName" JSONB;

-- AlterTable
ALTER TABLE "cards" ADD COLUMN     "materialId" TEXT;

-- CreateIndex
CREATE INDEX "cards_materialId_status_idx" ON "cards"("materialId", "status");


-- Backfill: existing stock and orders map to the default materials ("pvc", "metal")
UPDATE "card_batches" SET "materialId" = CASE "cardType" WHEN 'METAL' THEN 'metal' ELSE 'pvc' END WHERE "materialId" IS NULL;
UPDATE "card_batches" SET "materialName" = CASE "materialId" WHEN 'metal' THEN '{"en":"Metal card","ar":"كارت معدن"}'::jsonb ELSE '{"en":"PVC card","ar":"كارت PVC"}'::jsonb END WHERE "materialName" IS NULL;
UPDATE "cards" SET "materialId" = CASE "type" WHEN 'METAL' THEN 'metal' ELSE 'pvc' END WHERE "materialId" IS NULL;
UPDATE "card_orders" SET "materialId" = CASE "cardType" WHEN 'METAL' THEN 'metal' ELSE 'pvc' END WHERE "materialId" IS NULL;
