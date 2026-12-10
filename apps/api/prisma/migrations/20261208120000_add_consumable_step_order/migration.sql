-- Associate a template/runtime consumable with the step that expects it.
-- Existing rows stay unassigned (NULL) so historical templates and runs remain
-- valid until they are edited.
ALTER TABLE "process_template_consumables" ADD COLUMN "stepOrder" INTEGER;
ALTER TABLE "checklist_run_consumables" ADD COLUMN "stepOrder" INTEGER;
