-- CreateTable
CREATE TABLE "PlatformAdminPasswordReset" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "otpHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformAdminPasswordReset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlatformAdminPasswordReset_adminId_createdAt_idx" ON "PlatformAdminPasswordReset"("adminId", "createdAt");

-- CreateIndex
CREATE INDEX "PlatformAdminPasswordReset_adminId_expiresAt_idx" ON "PlatformAdminPasswordReset"("adminId", "expiresAt");

-- AddForeignKey
ALTER TABLE "PlatformAdminPasswordReset" ADD CONSTRAINT "PlatformAdminPasswordReset_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "PlatformAdmin"("id") ON DELETE CASCADE ON UPDATE CASCADE;
