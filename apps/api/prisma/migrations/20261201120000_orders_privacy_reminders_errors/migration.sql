-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PENDING', 'CONFIRMED', 'IN_PRODUCTION', 'SHIPPED', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH_ON_DELIVERY', 'BANK_TRANSFER', 'INSTAPAY', 'ONLINE');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PAID', 'REFUNDED');

-- AlterTable
ALTER TABLE "cards" ADD COLUMN     "orderId" TEXT;

-- AlterTable
ALTER TABLE "contacts" ADD COLUMN     "followUpRemindedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "privacy_requests" ADD COLUMN     "phone" TEXT,
ADD COLUMN     "resolution" JSONB,
ADD COLUMN     "resolvedById" TEXT,
ADD COLUMN     "verifiedAt" TIMESTAMP(3),
ADD COLUMN     "verifyTokenHash" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "emailFollowUps" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "emailNewContacts" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "card_orders" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "organizationId" TEXT,
    "cardType" "CardType" NOT NULL DEFAULT 'PVC_STANDARD',
    "quantity" INTEGER NOT NULL,
    "unitPrice" INTEGER NOT NULL,
    "shipping" INTEGER NOT NULL,
    "total" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EGP',
    "status" "OrderStatus" NOT NULL DEFAULT 'PENDING',
    "paymentMethod" "PaymentMethod" NOT NULL,
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "paymentRef" TEXT,
    "shipName" TEXT NOT NULL,
    "shipPhone" TEXT NOT NULL,
    "shipCity" TEXT NOT NULL,
    "shipAddress" TEXT NOT NULL,
    "customerNote" TEXT,
    "adminNote" TEXT,
    "carrier" TEXT,
    "trackingRef" TEXT,
    "paidAt" TIMESTAMP(3),
    "shippedAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "card_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "error_events" (
    "id" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "stack" TEXT,
    "route" TEXT,
    "count" INTEGER NOT NULL DEFAULT 1,
    "lastMeta" JSONB,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "error_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "card_orders_number_key" ON "card_orders"("number");

-- CreateIndex
CREATE INDEX "card_orders_userId_createdAt_idx" ON "card_orders"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "card_orders_status_createdAt_idx" ON "card_orders"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "error_events_fingerprint_key" ON "error_events"("fingerprint");

-- CreateIndex
CREATE INDEX "error_events_lastSeenAt_idx" ON "error_events"("lastSeenAt");

-- CreateIndex
CREATE INDEX "cards_orderId_idx" ON "cards"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "privacy_requests_verifyTokenHash_key" ON "privacy_requests"("verifyTokenHash");

-- CreateIndex
CREATE INDEX "privacy_requests_status_createdAt_idx" ON "privacy_requests"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "cards" ADD CONSTRAINT "cards_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "card_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_orders" ADD CONSTRAINT "card_orders_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_orders" ADD CONSTRAINT "card_orders_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

