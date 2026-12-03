-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "gstin" TEXT;

-- AlterTable
ALTER TABLE "StoreSetting" ADD COLUMN     "autoBackup" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "expiryAlerts" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "paymentCard" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "paymentCash" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "paymentReminders" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "paymentUPI" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "salesAlerts" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "theme" TEXT NOT NULL DEFAULT 'Light';
