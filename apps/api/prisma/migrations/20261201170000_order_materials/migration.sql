-- AlterTable
ALTER TABLE "card_orders" ADD COLUMN     "materialId" TEXT,
ADD COLUMN     "materialImageUrl" TEXT,
ADD COLUMN     "materialName" JSONB;

