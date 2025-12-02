-- AlterTable
ALTER TABLE "SupportRequest" ADD COLUMN     "adminReply" TEXT,
ADD COLUMN     "repliedAt" TIMESTAMP(3),
ADD COLUMN     "repliedByUserId" UUID;
