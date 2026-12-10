import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ChecklistStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.module';
import { AuthenticatedUser } from '../auth/types';
import { AuditContext } from '../common/audit/audit-context';
import { AdministerChecklistDto } from './dto/administer-checklist.dto';
import { CreateChecklistDto } from './dto/create-checklist.dto';
import { RecordExtraConsumablesDto } from './dto/record-extra-consumables.dto';

const ALLOWED_TRANSITIONS: Record<ChecklistStatus, readonly ChecklistStatus[]> =
  {
    [ChecklistStatus.DRAFT]: [
      ChecklistStatus.ACTIVE,
      ChecklistStatus.CANCELLED,
    ],
    [ChecklistStatus.ACTIVE]: [
      ChecklistStatus.COMPLETED,
      ChecklistStatus.CANCELLED,
    ],
    [ChecklistStatus.COMPLETED]: [],
    [ChecklistStatus.CANCELLED]: [],
  };

interface ChecklistState {
  id: string;
  status: ChecklistStatus;
  clinicianId: string;
  extraConsumablesChecked: boolean;
  plannedConsumablesDeductedAt: Date | null;
}

interface AuditEventData {
  userId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  checklistRunId?: string;
  checklistRunStepId?: string;
  newValues?: unknown;
  oldValues?: unknown;
}

const runInclude = {
  patient: {
    select: { id: true, reference: true, displayLabel: true, status: true },
  },
  template: {
    select: {
      id: true,
      name: true,
      version: true,
      medication: {
        select: { id: true, name: true, concentration: true, unit: true },
      },
    },
  },
  clinician: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
    },
  },
  steps: {
    orderBy: { order: 'asc' as const },
    include: { fields: { orderBy: { order: 'asc' as const } } },
  },
  consumables: {
    orderBy: { order: 'asc' as const },
    include: {
      consumable: {
        select: {
          id: true,
          stockCount: true,
          isInUse: true,
          trackingMode: true,
          isActive: true,
        },
      },
    },
  },
  vialSelections: {
    orderBy: { administeredAt: 'asc' as const },
  },
} satisfies Prisma.ChecklistRunInclude;

@Injectable()
export class ChecklistsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    return this.prisma.checklistRun.findMany({
      include: runInclude,
      orderBy: { createdAt: 'desc' },
    });
  }

  async findById(id: string) {
    return this.prisma.checklistRun.findUnique({
      where: { id },
      include: {
        ...runInclude,
        auditEvents: {
          orderBy: { createdAt: 'desc' },
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
        },
      },
    });
  }

  async create(
    data: CreateChecklistDto,
    actor: AuthenticatedUser,
    audit: AuditContext
  ) {
    const patient = await this.prisma.patient.findUnique({
      where: { id: data.patientId },
      select: { id: true, reference: true, status: true },
    });
    if (!patient || patient.status !== 'ACTIVE') {
      throw new NotFoundException(
        `Active patient ${data.patientId} was not found`
      );
    }

    const template = await this.prisma.processTemplate.findUnique({
      where: { id: data.templateId },
      include: {
        steps: {
          orderBy: { order: 'asc' },
          include: { fields: { orderBy: { order: 'asc' } } },
        },
        consumables: {
          orderBy: { order: 'asc' },
          include: {
            consumable: {
              select: {
                id: true,
                name: true,
                isActive: true,
                trackingMode: true,
              },
            },
          },
        },
      },
    });
    if (!template || !template.isActive) {
      throw new NotFoundException(
        `Active process template ${data.templateId} was not found`
      );
    }
    if (template.steps.length === 0) {
      throw new BadRequestException(
        'Process template has no steps and cannot be started'
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const checklist = await tx.checklistRun.create({
        data: {
          patientId: patient.id,
          templateId: template.id,
          templateVersion: template.version,
          clinicianId: actor.id,
          status: ChecklistStatus.DRAFT,
          notes: data.notes,
          steps: {
            create: template.steps.map((step) => ({
              title: step.title,
              description: step.description,
              order: step.order,
              ...((step.fields ?? []).length > 0
                ? {
                    fields: {
                      create: step.fields.map((field) => ({
                        label: field.label,
                        order: field.order,
                      })),
                    },
                  }
                : {}),
            })),
          },
          ...((template.consumables ?? []).length > 0
            ? {
                consumables: {
                  create: (template.consumables ?? []).map((item) => {
                    if (!item.consumable.isActive) {
                      throw new BadRequestException(
                        `Consumable ${item.consumable.name} is no longer active`
                      );
                    }
                    return {
                      consumableId: item.consumableId,
                      name: item.consumable.name,
                      trackingMode: item.consumable.trackingMode ?? 'DISCRETE',
                      plannedQuantity:
                        item.consumable.trackingMode === 'CONTINUOUS'
                          ? 0
                          : item.quantity,
                      order: item.order,
                      stepOrder: item.stepOrder ?? null,
                    };
                  }),
                },
              }
            : {}),
        },
        include: runInclude,
      });

      await this.createAuditEvent(
        tx,
        {
          userId: actor.id,
          action: 'CREATE_CHECKLIST_RUN',
          resourceType: 'ChecklistRun',
          resourceId: checklist.id,
          checklistRunId: checklist.id,
          newValues: {
            id: checklist.id,
            patientId: patient.id,
            patientReference: patient.reference,
            templateId: template.id,
            templateVersion: template.version,
            status: checklist.status,
            clinicianId: checklist.clinicianId,
            consumableCount: (template.consumables ?? []).length,
          },
        },
        audit
      );

      return checklist;
    });
  }

  async startChecklist(
    id: string,
    actor: AuthenticatedUser,
    audit: AuditContext
  ) {
    return this.prisma.$transaction(async (tx) => {
      const checklist = await this.loadActionableChecklist(tx, id, actor);
      this.assertTransition(checklist.status, ChecklistStatus.ACTIVE);

      const result = await tx.checklistRun.updateMany({
        where: { id, status: checklist.status },
        data: {
          status: ChecklistStatus.ACTIVE,
          startedAt: new Date(),
        },
      });
      this.assertSingleUpdate(result.count, 'checklist run', id);

      const runConsumables = await tx.checklistRunConsumable.findMany({
        where: { runId: id },
        orderBy: { order: 'asc' },
      });
      const deductedConsumables: Array<{
        consumableId: string;
        name: string;
        quantity: number;
      }> = [];

      for (const item of runConsumables) {
        if (item.plannedQuantity <= 0) {
          continue;
        }
        const claimed = await tx.consumable.updateMany({
          where: {
            id: item.consumableId,
            isActive: true,
            stockCount: { gte: item.plannedQuantity },
          },
          data: { stockCount: { decrement: item.plannedQuantity } },
        });
        if (claimed.count !== 1) {
          throw new ConflictException(
            `Insufficient stock for consumable ${item.name}`
          );
        }
        deductedConsumables.push({
          consumableId: item.consumableId,
          name: item.name,
          quantity: item.plannedQuantity,
        });
      }

      await tx.checklistRun.update({
        where: { id },
        data: { plannedConsumablesDeductedAt: new Date() },
      });

      const updated = await tx.checklistRun.findUniqueOrThrow({
        where: { id },
      });

      await this.createAuditEvent(
        tx,
        {
          userId: actor.id,
          action: 'START_CHECKLIST_RUN',
          resourceType: 'ChecklistRun',
          resourceId: id,
          checklistRunId: id,
          oldValues: { status: checklist.status },
          newValues: {
            status: ChecklistStatus.ACTIVE,
            startedAt: updated.startedAt,
            deductedConsumables,
          },
        },
        audit
      );

      return updated;
    });
  }

  async completeStep(
    checklistId: string,
    stepId: string,
    actor: AuthenticatedUser,
    audit: AuditContext,
    notes?: string,
    fieldValues?: Array<{ fieldId: string; value: string }>
  ) {
    return this.prisma.$transaction(async (tx) => {
      const checklist = await this.loadActionableChecklist(
        tx,
        checklistId,
        actor
      );
      if (checklist.status !== ChecklistStatus.ACTIVE) {
        throw new ConflictException(
          'Steps can only be completed on an active checklist'
        );
      }

      const step = await tx.checklistRunStep.findFirst({
        where: { id: stepId, runId: checklistId },
        select: {
          id: true,
          isCompleted: true,
          fields: { select: { id: true } },
        },
      });
      if (!step) {
        throw new NotFoundException(
          `Step ${stepId} was not found on checklist ${checklistId}`
        );
      }
      if (step.isCompleted) {
        throw new ConflictException(`Step ${stepId} is already completed`);
      }

      const normalizedFieldValues = this.normalizeFieldValues(
        (step.fields ?? []).map((field) => field.id),
        fieldValues
      );

      const result = await tx.checklistRunStep.updateMany({
        where: { id: stepId, runId: checklistId, isCompleted: false },
        data: {
          isCompleted: true,
          completedAt: new Date(),
          completedBy: actor.id,
          notes,
        },
      });
      this.assertSingleUpdate(result.count, 'step', stepId);

      for (const fieldValue of normalizedFieldValues) {
        await tx.checklistRunStepField.update({
          where: { id: fieldValue.fieldId },
          data: { value: fieldValue.value },
        });
      }

      const updated = await tx.checklistRunStep.findUniqueOrThrow({
        where: { id: stepId },
        include: { fields: { orderBy: { order: 'asc' } } },
      });

      await this.createAuditEvent(
        tx,
        {
          userId: actor.id,
          action: 'COMPLETE_STEP',
          resourceType: 'ChecklistRunStep',
          resourceId: stepId,
          checklistRunId: checklistId,
          checklistRunStepId: stepId,
          oldValues: { isCompleted: step.isCompleted },
          newValues: {
            isCompleted: true,
            completedAt: updated.completedAt,
            completedBy: actor.id,
          },
        },
        audit
      );

      return updated;
    });
  }

  async completeChecklist(
    id: string,
    actor: AuthenticatedUser,
    audit: AuditContext
  ) {
    return this.prisma.$transaction(async (tx) => {
      const checklist = await this.loadActionableChecklist(tx, id, actor);
      this.assertTransition(checklist.status, ChecklistStatus.COMPLETED);

      const incompleteSteps = await tx.checklistRunStep.count({
        where: {
          runId: id,
          isCompleted: false,
        },
      });

      if (incompleteSteps > 0) {
        throw new BadRequestException(
          'Cannot complete checklist with incomplete steps'
        );
      }
      const consumableCount = await tx.checklistRunConsumable.count({
        where: { runId: id },
      });
      if (consumableCount > 0 && !checklist.extraConsumablesChecked) {
        throw new BadRequestException(
          'Record whether any extra consumables were used before completing'
        );
      }

      const result = await tx.checklistRun.updateMany({
        where: { id, status: checklist.status },
        data: {
          status: ChecklistStatus.COMPLETED,
          completedAt: new Date(),
        },
      });
      this.assertSingleUpdate(result.count, 'checklist run', id);

      const updated = await tx.checklistRun.findUniqueOrThrow({
        where: { id },
      });

      await this.createAuditEvent(
        tx,
        {
          userId: actor.id,
          action: 'COMPLETE_CHECKLIST_RUN',
          resourceType: 'ChecklistRun',
          resourceId: id,
          checklistRunId: id,
          oldValues: { status: checklist.status },
          newValues: {
            status: ChecklistStatus.COMPLETED,
            completedAt: updated.completedAt,
          },
        },
        audit
      );

      return updated;
    });
  }

  async cancelChecklist(
    id: string,
    actor: AuthenticatedUser,
    audit: AuditContext,
    reason?: string
  ) {
    return this.prisma.$transaction(async (tx) => {
      const checklist = await this.loadActionableChecklist(tx, id, actor);
      this.assertTransition(checklist.status, ChecklistStatus.CANCELLED);

      const result = await tx.checklistRun.updateMany({
        where: { id, status: checklist.status },
        data: {
          status: ChecklistStatus.CANCELLED,
          notes: reason,
        },
      });
      this.assertSingleUpdate(result.count, 'checklist run', id);

      const restoredConsumables: Array<{
        consumableId: string;
        name: string;
        quantity: number;
      }> = [];
      if (checklist.plannedConsumablesDeductedAt) {
        const runConsumables = await tx.checklistRunConsumable.findMany({
          where: { runId: id },
          orderBy: { order: 'asc' },
        });
        for (const item of runConsumables) {
          const quantityToRestore =
            item.plannedQuantity + item.extraQuantity + (item.unitConsumed ? 1 : 0);
          if (quantityToRestore <= 0) {
            continue;
          }
          await tx.consumable.update({
            where: { id: item.consumableId },
            data: {
              stockCount: { increment: quantityToRestore },
              ...(item.unitConsumed ? { isInUse: true } : {}),
            },
          });
          restoredConsumables.push({
            consumableId: item.consumableId,
            name: item.name,
            quantity: quantityToRestore,
          });
        }
      }

      const updated = await tx.checklistRun.findUniqueOrThrow({
        where: { id },
      });

      await this.createAuditEvent(
        tx,
        {
          userId: actor.id,
          action: 'CANCEL_CHECKLIST_RUN',
          resourceType: 'ChecklistRun',
          resourceId: id,
          checklistRunId: id,
          oldValues: { status: checklist.status },
          newValues: {
            status: ChecklistStatus.CANCELLED,
            notes: reason,
            restoredConsumables,
          },
        },
        audit
      );

      return updated;
    });
  }

  async recordExtraConsumables(
    id: string,
    data: RecordExtraConsumablesDto,
    actor: AuthenticatedUser,
    audit: AuditContext
  ) {
    return this.prisma.$transaction(async (tx) => {
      const checklist = await this.loadActionableChecklist(tx, id, actor);
      if (checklist.status !== ChecklistStatus.ACTIVE) {
        throw new ConflictException(
          'Extra consumables can only be recorded on an active checklist'
        );
      }

      const runConsumables = await tx.checklistRunConsumable.findMany({
        where: { runId: id },
        orderBy: { order: 'asc' },
      });
      const allowed = new Map(
        runConsumables.map((item) => [item.consumableId, item])
      );

      // ---- Discrete extras (existing behaviour) ----
      const requestedExtras = new Map<string, number>();
      let reason: string | null = null;
      const discreteItems = runConsumables.filter(
        (item) => item.trackingMode === 'DISCRETE'
      );

      if (data.usedExtras) {
        if (!data.reason || data.reason.trim().length === 0) {
          throw new BadRequestException(
            'A reason is required when extra consumables were used'
          );
        }
        const quantities = data.extraQuantities ?? [];
        if (quantities.length === 0) {
          throw new BadRequestException(
            'Record at least one extra consumable quantity'
          );
        }

        const seen = new Set<string>();
        for (const quantity of quantities) {
          if (!allowed.has(quantity.consumableId)) {
            throw new BadRequestException(
              `Consumable ${quantity.consumableId} was not defined for this run`
            );
          }
          const runItem = allowed.get(quantity.consumableId)!;
          if (runItem.trackingMode !== 'DISCRETE') {
            throw new BadRequestException(
              `Consumable ${quantity.consumableId} is not a discrete consumable`
            );
          }
          if (seen.has(quantity.consumableId)) {
            throw new BadRequestException(
              `Consumable ${quantity.consumableId} can only be recorded once`
            );
          }
          seen.add(quantity.consumableId);
          requestedExtras.set(quantity.consumableId, quantity.quantity);
        }
        if (
          quantities.every((quantity) => quantity.quantity === 0) ||
          quantities.some((quantity) => quantity.quantity < 0)
        ) {
          throw new BadRequestException(
            'Extra consumable quantities must include a positive value'
          );
        }
        reason = data.reason.trim();
      }

      const appliedExtras: Array<{
        consumableId: string;
        quantity: number;
      }> = [];

      for (const item of discreteItems) {
        const nextExtraQuantity = requestedExtras.get(item.consumableId) ?? 0;
        const delta = nextExtraQuantity - item.extraQuantity;

        if (delta > 0) {
          const claimed = await tx.consumable.updateMany({
            where: {
              id: item.consumableId,
              isActive: true,
              stockCount: { gte: delta },
            },
            data: { stockCount: { decrement: delta } },
          });
          if (claimed.count !== 1) {
            throw new ConflictException(
              `Insufficient stock for extra consumable ${item.name}`
            );
          }
        } else if (delta < 0) {
          // A correction or a change to "no extras" returns stock that was
          // previously deducted for this run.
          await tx.consumable.update({
            where: { id: item.consumableId },
            data: { stockCount: { increment: -delta } },
          });
        }

        if (nextExtraQuantity !== item.extraQuantity || !data.usedExtras) {
          await tx.checklistRunConsumable.update({
            where: { id: item.id },
            data: { extraQuantity: nextExtraQuantity },
          });
        }

        if (nextExtraQuantity > 0) {
          appliedExtras.push({
            consumableId: item.consumableId,
            quantity: nextExtraQuantity,
          });
        }
      }

      // ---- Continuous sufficiency checks ----
      const continuousItems = runConsumables.filter(
        (item) => item.trackingMode === 'CONTINUOUS'
      );
      const checks = data.continuousChecks ?? [];
      const seenContinuous = new Set<string>();
      const checkMap = new Map<string, boolean>();

      for (const check of checks) {
        if (!allowed.has(check.consumableId)) {
          throw new BadRequestException(
            `Consumable ${check.consumableId} was not defined for this run`
          );
        }
        const runItem = allowed.get(check.consumableId)!;
        if (runItem.trackingMode !== 'CONTINUOUS') {
          throw new BadRequestException(
            `Consumable ${check.consumableId} is not a continuous consumable`
          );
        }
        if (seenContinuous.has(check.consumableId)) {
          throw new BadRequestException(
            `Consumable ${check.consumableId} can only be recorded once`
          );
        }
        seenContinuous.add(check.consumableId);
        checkMap.set(check.consumableId, check.enoughForAnotherTreatment);
      }

      // Require an answer for every continuous consumable on the run.
      for (const item of continuousItems) {
        if (!checkMap.has(item.consumableId)) {
          throw new BadRequestException(
            `Record whether there is enough ${item.name} for another treatment`
          );
        }
      }

      const appliedContinuousChecks: Array<{
        consumableId: string;
        enoughForAnotherTreatment: boolean;
        unitConsumed: boolean;
      }> = [];

      for (const item of continuousItems) {
        const enough = checkMap.get(item.consumableId)!;
        const shouldConsumeUnit = !enough;
        const wasConsumed = item.unitConsumed;

        if (shouldConsumeUnit && !wasConsumed) {
          // Deplete the in-use unit now.
          const claimed = await tx.consumable.updateMany({
            where: {
              id: item.consumableId,
              isActive: true,
              stockCount: { gte: 1 },
            },
            data: { stockCount: { decrement: 1 } },
          });
          if (claimed.count !== 1) {
            throw new ConflictException(
              `Insufficient stock for consumable ${item.name}`
            );
          }
          // If no stock remains, there is no open/in-use unit.
          const after = await tx.consumable.findUniqueOrThrow({
            where: { id: item.consumableId },
            select: { stockCount: true },
          });
          if (after.stockCount === 0) {
            await tx.consumable.update({
              where: { id: item.consumableId },
              data: { isInUse: false },
            });
          } else {
            // Remaining stock becomes the in-use unit.
            await tx.consumable.update({
              where: { id: item.consumableId },
              data: { isInUse: true },
            });
          }
        } else if (!shouldConsumeUnit && wasConsumed) {
          // Correction: restore the previously depleted unit.
          await tx.consumable.update({
            where: { id: item.consumableId },
            data: { stockCount: { increment: 1 }, isInUse: true },
          });
        }

        await tx.checklistRunConsumable.update({
          where: { id: item.id },
          data: {
            enoughForAnotherTreatment: enough,
            unitConsumed: shouldConsumeUnit,
          },
        });

        appliedContinuousChecks.push({
          consumableId: item.consumableId,
          enoughForAnotherTreatment: enough,
          unitConsumed: shouldConsumeUnit,
        });
      }

      await tx.checklistRun.update({
        where: { id },
        data: {
          extraConsumablesChecked: true,
          extraConsumablesReason: reason,
        },
      });

      const updated = await tx.checklistRun.findUniqueOrThrow({
        where: { id },
        include: runInclude,
      });

      await this.createAuditEvent(
        tx,
        {
          userId: actor.id,
          action: 'RECORD_EXTRA_CONSUMABLES',
          resourceType: 'ChecklistRun',
          resourceId: id,
          checklistRunId: id,
          newValues: {
            usedExtras: data.usedExtras,
            extraQuantities: appliedExtras,
            reasonRecorded: reason !== null,
            continuousChecks: appliedContinuousChecks,
          },
        },
        audit
      );

      return updated;
    });
  }

  async administerChecklist(
    id: string,
    data: AdministerChecklistDto,
    actor: AuthenticatedUser,
    audit: AuditContext
  ) {
    return this.prisma.$transaction(async (tx) => {
      const checklist = await tx.checklistRun.findUnique({
        where: { id },
        include: {
          template: {
            select: {
              medicationId: true,
              medication: { select: { id: true, name: true } },
            },
          },
        },
      });

      if (!checklist) {
        throw new NotFoundException(`Checklist ${id} was not found`);
      }
      if (actor.role !== 'ADMIN' && checklist.clinicianId !== actor.id) {
        throw new ForbiddenException(
          'You cannot act on a checklist owned by another clinician'
        );
      }
      if (checklist.status !== ChecklistStatus.ACTIVE) {
        throw new ConflictException(
          `Cannot administer medication for a checklist in ${checklist.status} state`
        );
      }
      const medicationId = checklist.template.medicationId;
      if (!medicationId) {
        throw new BadRequestException(
          'This checklist run has no medication to administer'
        );
      }

      const vialIds = data.selections.map((selection) => selection.vialId);
      if (new Set(vialIds).size !== vialIds.length) {
        throw new BadRequestException(
          'Each stock vial can only be administered once'
        );
      }

      for (const vialId of vialIds) {
        const vial = await tx.medicationStockVial.findFirst({
          where: {
            id: vialId,
            isAvailable: true,
            delivery: { medicationId },
            variant: { isActive: true },
          },
          include: {
            variant: { select: { id: true, label: true, packSize: true } },
            delivery: { select: { id: true } },
          },
        });
        if (!vial) {
          throw new NotFoundException(
            `Available medication stock vial ${vialId} was not found for this medication`
          );
        }

        const claimed = await tx.medicationStockVial.updateMany({
          where: { id: vial.id, isAvailable: true },
          data: {
            isAvailable: false,
            administeredAt: new Date(),
            administeredBy: actor.id,
          },
        });
        if (claimed.count !== 1) {
          throw new ConflictException(
            `Stock vial ${vialId} was no longer available`
          );
        }

        await tx.checklistRunVialSelection.create({
          data: {
            runId: id,
            vialId: vial.id,
            variantId: vial.variantId,
            deliveryId: vial.deliveryId,
            label: vial.variant.label,
            packSize: vial.variant.packSize,
            lotNumber: vial.lotNumber,
            expiry: vial.expiry,
            expiresAt: vial.expiresAt,
            administeredBy: actor.id,
          },
        });
      }

      await this.createAuditEvent(
        tx,
        {
          userId: actor.id,
          action: 'ADMINISTER_CHECKLIST_RUN',
          resourceType: 'ChecklistRun',
          resourceId: id,
          checklistRunId: id,
          newValues: {
            medicationId,
            vialIds,
          },
        },
        audit
      );

      return tx.checklistRun.findUniqueOrThrow({
        where: { id },
        include: runInclude,
      });
    });
  }

  private async loadActionableChecklist(
    tx: Prisma.TransactionClient,
    id: string,
    actor: AuthenticatedUser
  ): Promise<ChecklistState> {
    const checklist = await tx.checklistRun.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        clinicianId: true,
        extraConsumablesChecked: true,
        plannedConsumablesDeductedAt: true,
      },
    });

    if (!checklist) {
      throw new NotFoundException(`Checklist ${id} was not found`);
    }

    if (actor.role !== 'ADMIN' && checklist.clinicianId !== actor.id) {
      throw new ForbiddenException(
        'You cannot act on a checklist owned by another clinician'
      );
    }

    return checklist as ChecklistState;
  }

  private assertTransition(from: ChecklistStatus, to: ChecklistStatus): void {
    if (!ALLOWED_TRANSITIONS[from].includes(to)) {
      throw new ConflictException(
        `Cannot change checklist from ${from} to ${to}`
      );
    }
  }

  private normalizeFieldValues(
    allowedFieldIds: string[],
    fieldValues?: Array<{ fieldId: string; value: string }>
  ): Array<{ fieldId: string; value: string }> {
    if (!fieldValues || fieldValues.length === 0) {
      return [];
    }

    const allowed = new Set(allowedFieldIds);
    const seen = new Set<string>();
    const normalized: Array<{ fieldId: string; value: string }> = [];

    for (const fieldValue of fieldValues) {
      if (!allowed.has(fieldValue.fieldId)) {
        throw new BadRequestException(
          `Field ${fieldValue.fieldId} was not defined for this step`
        );
      }
      if (seen.has(fieldValue.fieldId)) {
        throw new BadRequestException(
          `Field ${fieldValue.fieldId} can only be recorded once`
        );
      }
      seen.add(fieldValue.fieldId);

      const value = fieldValue.value.trim();
      normalized.push({ fieldId: fieldValue.fieldId, value });
    }

    return normalized;
  }

  private assertSingleUpdate(
    count: number,
    resource: 'checklist run' | 'step',
    id: string
  ): void {
    if (count !== 1) {
      throw new ConflictException(
        `The ${resource} ${id} changed before the action could be completed`
      );
    }
  }

  private async createAuditEvent(
    tx: Prisma.TransactionClient,
    data: AuditEventData,
    audit: AuditContext
  ) {
    return tx.auditEvent.create({
      data: {
        ...data,
        ipAddress: audit.ipAddress,
        userAgent: audit.userAgent,
      } as unknown as Prisma.AuditEventUncheckedCreateInput,
    });
  }
}
