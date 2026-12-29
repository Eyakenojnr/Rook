/*
  Warnings:

  - A unique constraint covering the columns `[module_id,order_index]` on the table `lessons` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[course_id,order_index]` on the table `modules` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "lessons_module_id_order_index_idx";

-- DropIndex
DROP INDEX "modules_course_id_order_index_idx";

-- CreateIndex
CREATE UNIQUE INDEX "lessons_module_id_order_index_key" ON "lessons"("module_id", "order_index");

-- CreateIndex
CREATE UNIQUE INDEX "modules_course_id_order_index_key" ON "modules"("course_id", "order_index");
