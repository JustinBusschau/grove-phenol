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
  },
  variantSelections: {
    include: {
      variant: {
        select: {
          id: true,
          label: true,
          packSize: true,
        },
      },
    },
    orderBy: { createdAt: 'asc' as const },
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
      include: { steps: { orderBy: { order: 'asc' } } },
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
            })),
          },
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
    notes?: string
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
        select: { id: true, isCompleted: true },
      });
      if (!step) {
        throw new NotFoundException(
          `Step ${stepId} was not found on checklist ${checklistId}`
        );
      }
      if (step.isCompleted) {
        throw new ConflictException(`Step ${stepId} is already completed`);
      }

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

      const updated = await tx.checklistRunStep.findUniqueOrThrow({
        where: { id: stepId },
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

      for (const selection of data.selections) {
        const variant = await tx.medicationVariant.findFirst({
          where: {
            id: selection.variantId,
            medicationId,
            isActive: true,
          },
        });
        if (!variant) {
          throw new NotFoundException(
            `Active medication variant ${selection.variantId} was not found for this medication`
          );
        }
        if (variant.stockCount < selection.quantity) {
          throw new ConflictException(
            `Insufficient stock for variant ${variant.label}: ${variant.stockCount} available, ${selection.quantity} requested`
          );
        }

        await tx.medicationVariant.update({
          where: { id: variant.id },
          data: { stockCount: { decrement: selection.quantity } },
        });

        await tx.checklistRunVariantSelection.create({
          data: {
            runId: id,
            variantId: variant.id,
            quantity: selection.quantity,
            lotNumber: variant.lotNumber,
            expiry: variant.expiry,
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
            selections: data.selections,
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
      select: { id: true, status: true, clinicianId: true },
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
