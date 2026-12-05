-- CreateEnum
CREATE TYPE "ConsumableTrackingMode" AS ENUM ('DISCRETE', 'CONTINUOUS');

-- AlterTable
ALTER TABLE "checklist_runs" ADD COLUMN     "extraConsumablesChecked" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "extraConsumablesReason" TEXT,
ADD COLUMN     "plannedConsumablesDeductedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "medication_variants" (
    "id" TEXT NOT NULL,
    "medicationId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "packSize" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "medication_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medication_stock_deliveries" (
    "id" TEXT NOT NULL,
    "medicationId" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "supplierReference" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "medication_stock_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medication_stock_vials" (
    "id" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "lotNumber" TEXT NOT NULL,
    "expiry" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "administeredAt" TIMESTAMP(3),
    "administeredBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "medication_stock_vials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "process_step_template_fields" (
    "id" TEXT NOT NULL,
    "templateStepId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "process_step_template_fields_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checklist_run_step_fields" (
    "id" TEXT NOT NULL,
    "runStepId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "value" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "checklist_run_step_fields_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consumables" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "stockCount" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "trackingMode" "ConsumableTrackingMode" NOT NULL DEFAULT 'DISCRETE',
    "isInUse" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "consumables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "process_template_consumables" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "consumableId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "order" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "process_template_consumables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checklist_run_consumables" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "consumableId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "plannedQuantity" INTEGER NOT NULL,
    "extraQuantity" INTEGER NOT NULL DEFAULT 0,
    "order" INTEGER NOT NULL,
    "trackingMode" "ConsumableTrackingMode" NOT NULL DEFAULT 'DISCRETE',
    "enoughForAnotherTreatment" BOOLEAN,
    "unitConsumed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "checklist_run_consumables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checklist_run_vial_selections" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "vialId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "packSize" TEXT NOT NULL,
    "lotNumber" TEXT NOT NULL,
    "expiry" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "administeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "administeredBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "checklist_run_vial_selections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "medication_variants_medicationId_packSize_key" ON "medication_variants"("medicationId", "packSize");

-- CreateIndex
CREATE INDEX "medication_stock_vials_variantId_isAvailable_expiresAt_idx" ON "medication_stock_vials"("variantId", "isAvailable", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "process_step_template_fields_templateStepId_order_key" ON "process_step_template_fields"("templateStepId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "checklist_run_step_fields_runStepId_order_key" ON "checklist_run_step_fields"("runStepId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "consumables_name_key" ON "consumables"("name");

-- CreateIndex
CREATE UNIQUE INDEX "process_template_consumables_templateId_consumableId_key" ON "process_template_consumables"("templateId", "consumableId");

-- CreateIndex
CREATE UNIQUE INDEX "process_template_consumables_templateId_order_key" ON "process_template_consumables"("templateId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "checklist_run_consumables_runId_consumableId_key" ON "checklist_run_consumables"("runId", "consumableId");

-- CreateIndex
CREATE UNIQUE INDEX "checklist_run_consumables_runId_order_key" ON "checklist_run_consumables"("runId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "checklist_run_vial_selections_vialId_key" ON "checklist_run_vial_selections"("vialId");

-- AddForeignKey
ALTER TABLE "medication_variants" ADD CONSTRAINT "medication_variants_medicationId_fkey" FOREIGN KEY ("medicationId") REFERENCES "medications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_stock_deliveries" ADD CONSTRAINT "medication_stock_deliveries_medicationId_fkey" FOREIGN KEY ("medicationId") REFERENCES "medications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_stock_vials" ADD CONSTRAINT "medication_stock_vials_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "medication_stock_deliveries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_stock_vials" ADD CONSTRAINT "medication_stock_vials_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "medication_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "process_step_template_fields" ADD CONSTRAINT "process_step_template_fields_templateStepId_fkey" FOREIGN KEY ("templateStepId") REFERENCES "process_step_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklist_run_step_fields" ADD CONSTRAINT "checklist_run_step_fields_runStepId_fkey" FOREIGN KEY ("runStepId") REFERENCES "checklist_run_steps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "process_template_consumables" ADD CONSTRAINT "process_template_consumables_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "process_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "process_template_consumables" ADD CONSTRAINT "process_template_consumables_consumableId_fkey" FOREIGN KEY ("consumableId") REFERENCES "consumables"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklist_run_consumables" ADD CONSTRAINT "checklist_run_consumables_runId_fkey" FOREIGN KEY ("runId") REFERENCES "checklist_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklist_run_consumables" ADD CONSTRAINT "checklist_run_consumables_consumableId_fkey" FOREIGN KEY ("consumableId") REFERENCES "consumables"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklist_run_vial_selections" ADD CONSTRAINT "checklist_run_vial_selections_runId_fkey" FOREIGN KEY ("runId") REFERENCES "checklist_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklist_run_vial_selections" ADD CONSTRAINT "checklist_run_vial_selections_vialId_fkey" FOREIGN KEY ("vialId") REFERENCES "medication_stock_vials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
