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

  async create(data: CreateChecklistData, actor: AuthenticatedUser) {
    const clinicianId = actor.id;

    const templateSteps = await this.prisma.checklistStep.findMany({
      where: { checklistId: null },
      orderBy: { order: 'asc' },
    });

    const checklist = await this.prisma.infusionChecklist.create({
      data: {
        ...data,
        clinicianId,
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

    await this.createAuditEvent({
      userId: clinicianId,
      action: 'CREATE_CHECKLIST',
      resourceType: 'InfusionChecklist',
      resourceId: checklist.id,
      newValues: checklist,
    });

    return checklist;
  }

  async startChecklist(id: string, actor: AuthenticatedUser) {
    const checklist = await this.loadActionableChecklist(id, actor);
    this.assertTransition(checklist.status, ChecklistStatus.ACTIVE);

    const updated = await this.prisma.infusionChecklist.update({
      where: { id },
      data: {
        status: ChecklistStatus.ACTIVE,
        startedAt: new Date(),
      },
    });

    await this.createAuditEvent({
      userId: actor.id,
      action: 'START_CHECKLIST',
      resourceType: 'InfusionChecklist',
      resourceId: id,
      newValues: {
        status: ChecklistStatus.ACTIVE,
        startedAt: updated.startedAt,
      },
    });

    return updated;
  }

  async completeStep(
    checklistId: string,
    stepId: string,
    actor: AuthenticatedUser,
    notes?: string
  ) {
    const checklist = await this.loadActionableChecklist(checklistId, actor);
    if (checklist.status !== ChecklistStatus.ACTIVE) {
      throw new ConflictException(
        'Steps can only be completed on an active checklist'
      );
    }

    const step = await this.prisma.checklistStep.findFirst({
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

    const updated = await this.prisma.checklistStep.update({
      where: { id: stepId },
      data: {
        isCompleted: true,
        completedAt: new Date(),
        completedBy: actor.id,
        notes,
      },
    });

    await this.createAuditEvent({
      userId: actor.id,
      action: 'COMPLETE_STEP',
      resourceType: 'ChecklistStep',
      resourceId: stepId,
      checklistId,
      checklistStepId: stepId,
      newValues: {
        isCompleted: true,
        completedAt: updated.completedAt,
        completedBy: actor.id,
      },
    });

    return updated;
  }

  async completeChecklist(id: string, actor: AuthenticatedUser) {
    const checklist = await this.loadActionableChecklist(id, actor);
    this.assertTransition(checklist.status, ChecklistStatus.COMPLETED);

    const incompleteSteps = await this.prisma.checklistStep.count({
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

    const updated = await this.prisma.infusionChecklist.update({
      where: { id },
      data: {
        status: ChecklistStatus.COMPLETED,
        completedAt: new Date(),
      },
    });

    await this.createAuditEvent({
      userId: actor.id,
      action: 'COMPLETE_CHECKLIST',
      resourceType: 'InfusionChecklist',
      resourceId: id,
      newValues: {
        status: ChecklistStatus.COMPLETED,
        completedAt: updated.completedAt,
      },
    });

    return updated;
  }

  async cancelChecklist(id: string, actor: AuthenticatedUser, reason?: string) {
    const checklist = await this.loadActionableChecklist(id, actor);
    this.assertTransition(checklist.status, ChecklistStatus.CANCELLED);

    const updated = await this.prisma.infusionChecklist.update({
      where: { id },
      data: {
        status: ChecklistStatus.CANCELLED,
        notes: reason,
      },
    });

    await this.createAuditEvent({
      userId: actor.id,
      action: 'CANCEL_CHECKLIST',
      resourceType: 'InfusionChecklist',
      resourceId: id,
      newValues: {
        status: ChecklistStatus.CANCELLED,
        notes: reason,
      },
    });

    return updated;
  }

  private async loadActionableChecklist(
    id: string,
    actor: AuthenticatedUser
  ): Promise<ChecklistState> {
    const checklist = await this.prisma.infusionChecklist.findUnique({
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

  private async createAuditEvent(data: {
    userId: string;
    action: string;
    resourceType: string;
    resourceId: string;
    checklistId?: string;
    checklistStepId?: string;
    newValues?: unknown;
    oldValues?: unknown;
  }) {
    return this.prisma.auditEvent.create({
      data: {
        ...data,
        ipAddress: '127.0.0.1',
        userAgent: 'Phenol API',
      } as unknown as Prisma.AuditEventUncheckedCreateInput,
    });
  }
}
