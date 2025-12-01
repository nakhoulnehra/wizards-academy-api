/*
  Warnings:

  - The values [TOURNAMENT] on the enum `ProgramType` will be removed. If these variants are still used in the database, this will fail.
  - The values [COACH,CLINIC,SUPPORT] on the enum `Role` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "ProgramType_new" AS ENUM ('ACADEMY', 'CLINIC');
ALTER TABLE "Program" ALTER COLUMN "type" TYPE "ProgramType_new" USING ("type"::text::"ProgramType_new");
ALTER TYPE "ProgramType" RENAME TO "ProgramType_old";
ALTER TYPE "ProgramType_new" RENAME TO "ProgramType";
DROP TYPE "public"."ProgramType_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "Role_new" AS ENUM ('ADMIN', 'CLIENT');
ALTER TABLE "public"."User" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "role" TYPE "Role_new" USING ("role"::text::"Role_new");
ALTER TYPE "Role" RENAME TO "Role_old";
ALTER TYPE "Role_new" RENAME TO "Role";
DROP TYPE "public"."Role_old";
ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'CLIENT';
COMMIT;

-- AlterTable
ALTER TABLE "Program" ADD COLUMN     "capacity" INTEGER;
