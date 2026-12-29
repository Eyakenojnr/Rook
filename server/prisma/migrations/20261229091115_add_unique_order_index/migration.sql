-- DropIndex
DROP INDEX "lessons_module_id_idx";

-- DropIndex
DROP INDEX "modules_course_id_idx";

-- CreateIndex
CREATE INDEX "lessons_module_id_order_index_idx" ON "lessons"("module_id", "order_index");

-- CreateIndex
CREATE INDEX "modules_course_id_order_index_idx" ON "modules"("course_id", "order_index");
