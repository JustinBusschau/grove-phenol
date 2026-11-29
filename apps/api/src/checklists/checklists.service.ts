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

export interface CreateChecklistData {
  patientId: string;
  medicationId?: string;
  notes?: string;
}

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
  checklistId?: string;
  checklistStepId?: string;
  newValues?: unknown;
  oldValues?: unknown;
}

@Injectable()
export class ChecklistsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    return this.prisma.infusionChecklist.findMany({
      include: {
        medication: true,
        clinician: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        steps: {
          orderBy: { order: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findById(id: string) {
    return this.prisma.infusionChecklist.findUnique({
      where: { id },
      include: {
        medication: true,
        clinician: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        steps: {
          orderBy: { order: 'asc' },
        },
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
    data: CreateChecklistData,
    actor: AuthenticatedUser,
    audit: AuditContext
  ) {
    const templateSteps = await this.prisma.checklistStep.findMany({
      where: { checklistId: null },
      orderBy: { order: 'asc' },
    });

    return this.prisma.$transaction(async (tx) => {
      const checklist = await tx.infusionChecklist.create({
        data: {
          ...data,
          clinicianId: actor.id,
          status: ChecklistStatus.DRAFT,
          steps: {
            create: templateSteps.map(
              (step: {
                title: string;
                description: string | null;
                order: number;
              }) => ({
                title: step.title,
                description: step.description,
                order: step.order,
              })
            ),
          },
        },
        include: {
          steps: {
            orderBy: { order: 'asc' },
          },
        },
      });

      await this.createAuditEvent(
        tx,
        {
          userId: actor.id,
          action: 'CREATE_CHECKLIST',
          resourceType: 'InfusionChecklist',
          resourceId: checklist.id,
          checklistId: checklist.id,
          newValues: {
            id: checklist.id,
            patientId: checklist.patientId,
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

      const result = await tx.infusionChecklist.updateMany({
        where: { id, status: checklist.status },
        data: {
          status: ChecklistStatus.ACTIVE,
          startedAt: new Date(),
        },
      });
      this.assertSingleUpdate(result.count, 'checklist', id);

      const updated = await tx.infusionChecklist.findUniqueOrThrow({
        where: { id },
      });

      await this.createAuditEvent(
        tx,
        {
          userId: actor.id,
          action: 'START_CHECKLIST',
          resourceType: 'InfusionChecklist',
          resourceId: id,
          checklistId: id,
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

      const step = await tx.checklistStep.findFirst({
        where: { id: stepId, checklistId },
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

      const result = await tx.checklistStep.updateMany({
        where: { id: stepId, checklistId, isCompleted: false },
        data: {
          isCompleted: true,
          completedAt: new Date(),
          completedBy: actor.id,
          notes,
        },
      });
      this.assertSingleUpdate(result.count, 'step', stepId);

      const updated = await tx.checklistStep.findUniqueOrThrow({
        where: { id: stepId },
      });

      await this.createAuditEvent(
        tx,
        {
          userId: actor.id,
          action: 'COMPLETE_STEP',
          resourceType: 'ChecklistStep',
          resourceId: stepId,
          checklistId,
          checklistStepId: stepId,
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

      const incompleteSteps = await tx.checklistStep.count({
        where: {
          checklistId: id,
          isCompleted: false,
        },
      });

      if (incompleteSteps > 0) {
        throw new BadRequestException(
          'Cannot complete checklist with incomplete steps'
        );
      }

      const result = await tx.infusionChecklist.updateMany({
        where: { id, status: checklist.status },
        data: {
          status: ChecklistStatus.COMPLETED,
          completedAt: new Date(),
        },
      });
      this.assertSingleUpdate(result.count, 'checklist', id);

      const updated = await tx.infusionChecklist.findUniqueOrThrow({
        where: { id },
      });

      await this.createAuditEvent(
        tx,
        {
          userId: actor.id,
          action: 'COMPLETE_CHECKLIST',
          resourceType: 'InfusionChecklist',
          resourceId: id,
          checklistId: id,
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

      const result = await tx.infusionChecklist.updateMany({
        where: { id, status: checklist.status },
        data: {
          status: ChecklistStatus.CANCELLED,
          notes: reason,
        },
      });
      this.assertSingleUpdate(result.count, 'checklist', id);

      const updated = await tx.infusionChecklist.findUniqueOrThrow({
        where: { id },
      });

      await this.createAuditEvent(
        tx,
        {
          userId: actor.id,
          action: 'CANCEL_CHECKLIST',
          resourceType: 'InfusionChecklist',
          resourceId: id,
          checklistId: id,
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

  private async loadActionableChecklist(
    tx: Prisma.TransactionClient,
    id: string,
    actor: AuthenticatedUser
  ): Promise<ChecklistState> {
    const checklist = await tx.infusionChecklist.findUnique({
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
    resource: 'checklist' | 'step',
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
