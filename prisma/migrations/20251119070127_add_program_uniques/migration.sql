/*
  Warnings:

  - A unique constraint covering the columns `[title,season,academyId]` on the table `Program` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[programId,name]` on the table `TrainingGroup` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "Program_title_season_academyId_key" ON "Program"("title", "season", "academyId");

-- CreateIndex
CREATE UNIQUE INDEX "TrainingGroup_programId_name_key" ON "TrainingGroup"("programId", "name");
