import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthenticatedUser } from '../auth/types';
import { AuditContext } from '../common/audit/audit-context';
import { PrismaService } from '../common/prisma/prisma.module';
import { CreateProcessTemplateDto } from './dto/create-process-template.dto';
import { ProcessStepInputDto } from './dto/process-step-input.dto';
import { ProcessTemplateQueryDto } from './dto/process-template-query.dto';
import { UpdateProcessTemplateDto } from './dto/update-process-template.dto';

interface AuditEventData {
  userId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  newValues?: unknown;
  oldValues?: unknown;
}

const templateInclude = {
  medication: {
    select: { id: true, name: true, concentration: true, unit: true },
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
          name: true,
          description: true,
          stockCount: true,
          isActive: true,
          trackingMode: true,
        },
      },
    },
  },
} satisfies Prisma.ProcessTemplateInclude;

@Injectable()
export class ProcessTemplatesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: ProcessTemplateQueryDto = {}) {
    const status = query.status ?? 'ACTIVE';

    return this.prisma.processTemplate.findMany({
      where: { isActive: status === 'ACTIVE' },
      include: templateInclude,
      orderBy: [{ name: 'asc' }, { version: 'desc' }],
    });
  }

  async findById(id: string) {
    const template = await this.prisma.processTemplate.findUnique({
      where: { id },
      include: templateInclude,
    });
    if (!template) {
      throw new NotFoundException(`Process template ${id} was not found`);
    }
    return template;
  }

  async create(
    data: CreateProcessTemplateDto,
    actor: AuthenticatedUser,
    audit: AuditContext
  ) {
    this.ensureUniqueStepOrders(data.steps);
    this.ensureUniqueFieldOrders(data.steps);
    this.ensureConsumableAssignments(data.steps, data.consumables);
    const medicationId = data.medicationId?.trim() || null;

    return this.prisma.$transaction(async (tx) => {
      await this.ensureConsumablesExist(tx, data.consumables);

      if (medicationId) {
        const medication = await tx.medication.findUnique({
          where: { id: medicationId },
          select: { id: true },
        });
        if (!medication) {
          throw new NotFoundException(
            `Medication ${medicationId} was not found`
          );
        }
      }

      const latest = await tx.processTemplate.findFirst({
        where: { name: data.name },
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      const version = (latest?.version ?? 0) + 1;

      await tx.processTemplate.updateMany({
        where: { name: data.name, isActive: true },
        data: { isActive: false },
      });

      const template = await tx.processTemplate.create({
        data: {
          name: data.name,
          description: data.description,
          medicationId,
          version,
          isActive: true,
          steps: {
            create: data.steps.map((step) => this.toStepCreate(step)),
          },
          ...(data.consumables && data.consumables.length > 0
            ? {
                consumables: {
                  create: data.consumables.map((consumable) => ({
                    consumableId: consumable.consumableId,
                    quantity: consumable.quantity,
                    order: consumable.order,
                    stepOrder: consumable.stepOrder ?? null,
                  })),
                },
              }
            : {}),
        },
        include: templateInclude,
      });

      await this.createAuditEvent(
        tx,
        {
          userId: actor.id,
          action: 'CREATE_PROCESS_TEMPLATE',
          resourceType: 'ProcessTemplate',
          resourceId: template.id,
          newValues: {
            id: template.id,
            name: template.name,
            version: template.version,
            isActive: template.isActive,
            stepCount: data.steps.length,
            consumableCount: (data.consumables ?? []).length,
          },
        },
        audit
      );

      return template;
    });
  }

  async update(
    id: string,
    data: UpdateProcessTemplateDto,
    actor: AuthenticatedUser,
    audit: AuditContext
  ) {
    this.ensureUniqueStepOrders(data.steps);
    this.ensureUniqueFieldOrders(data.steps);
    this.ensureConsumableAssignments(data.steps, data.consumables);
    const medicationId = data.medicationId?.trim() || null;

    return this.prisma.$transaction(async (tx) => {
      await this.ensureConsumablesExist(tx, data.consumables);

      const existing = await tx.processTemplate.findUnique({
        where: { id },
        include: { steps: { orderBy: { order: 'asc' } } },
      });
      if (!existing) {
        throw new NotFoundException(`Process template ${id} was not found`);
      }
      if (!existing.isActive) {
        throw new ConflictException(
          'Only the active process template version can be edited'
        );
      }

      if (medicationId) {
        const medication = await tx.medication.findUnique({
          where: { id: medicationId },
          select: { id: true },
        });
        if (!medication) {
          throw new NotFoundException(
            `Medication ${medicationId} was not found`
          );
        }
      }

      const latest = await tx.processTemplate.findFirst({
        where: { name: data.name },
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      const version = (latest?.version ?? 0) + 1;

      await tx.processTemplate.updateMany({
        where: {
          isActive: true,
          OR: [{ name: data.name }, { id: existing.id }],
        },
        data: { isActive: false },
      });

      const template = await tx.processTemplate.create({
        data: {
          name: data.name,
          description: data.description ?? null,
          medicationId,
          version,
          isActive: true,
          steps: {
            create: data.steps.map((step) => this.toStepCreate(step)),
          },
          ...(data.consumables && data.consumables.length > 0
            ? {
                consumables: {
                  create: data.consumables.map((consumable) => ({
                    consumableId: consumable.consumableId,
                    quantity: consumable.quantity,
                    order: consumable.order,
                    stepOrder: consumable.stepOrder ?? null,
                  })),
                },
              }
            : {}),
        },
        include: templateInclude,
      });

      await this.createAuditEvent(
        tx,
        {
          userId: actor.id,
          action: 'UPDATE_PROCESS_TEMPLATE',
          resourceType: 'ProcessTemplate',
          resourceId: template.id,
          oldValues: {
            id: existing.id,
            name: existing.name,
            version: existing.version,
            isActive: existing.isActive,
            medicationId: existing.medicationId,
            stepCount: existing.steps.length,
          },
          newValues: {
            id: template.id,
            name: template.name,
            version: template.version,
            isActive: template.isActive,
            medicationId: template.medicationId,
            stepCount: data.steps.length,
            consumableCount: (data.consumables ?? []).length,
            sourceTemplateId: existing.id,
          },
        },
        audit
      );

      return template;
    });
  }

  async archive(id: string, actor: AuthenticatedUser, audit: AuditContext) {
    return this.prisma.$transaction(async (tx) => {
      const template = await tx.processTemplate.findUnique({ where: { id } });
      if (!template) {
        throw new NotFoundException(`Process template ${id} was not found`);
      }
      if (!template.isActive) {
        throw new ConflictException(
          'Only an active process template version can be archived'
        );
      }

      const updated = await tx.processTemplate.update({
        where: { id },
        data: { isActive: false },
      });

      await this.createAuditEvent(
        tx,
        {
          userId: actor.id,
          action: 'ARCHIVE_PROCESS_TEMPLATE',
          resourceType: 'ProcessTemplate',
          resourceId: id,
          oldValues: {
            isActive: template.isActive,
            name: template.name,
            version: template.version,
          },
          newValues: {
            isActive: false,
            name: template.name,
            version: template.version,
          },
        },
        audit
      );

      return updated;
    });
  }

  async deactivate(id: string, actor: AuthenticatedUser, audit: AuditContext) {
    return this.prisma.$transaction(async (tx) => {
      const template = await tx.processTemplate.findUnique({ where: { id } });
      if (!template) {
        throw new NotFoundException(`Process template ${id} was not found`);
      }

      const updated = await tx.processTemplate.update({
        where: { id },
        data: { isActive: false },
      });

      await this.createAuditEvent(
        tx,
        {
          userId: actor.id,
          action: 'DEACTIVATE_PROCESS_TEMPLATE',
          resourceType: 'ProcessTemplate',
          resourceId: id,
          oldValues: { isActive: template.isActive },
          newValues: { isActive: false },
        },
        audit
      );

      return updated;
    });
  }

  private ensureUniqueStepOrders(steps: Array<{ order: number }>) {
    const orders = steps.map((step) => step.order);
    if (new Set(orders).size !== orders.length) {
      throw new BadRequestException('Step orders must be unique');
    }
  }

  private ensureUniqueFieldOrders(
    steps: Array<{ order: number; fields?: Array<{ order: number }> }>
  ) {
    for (const step of steps) {
      const orders = (step.fields ?? []).map((field) => field.order);
      if (new Set(orders).size !== orders.length) {
        throw new BadRequestException(
          `Recordable field orders must be unique within step ${step.order}`
        );
      }
    }
  }

  private ensureConsumableAssignments(
    steps: Array<{ order: number }>,
    consumables?: Array<{
      consumableId: string;
      order: number;
      stepOrder?: number | null;
    }>
  ) {
    if (!consumables || consumables.length === 0) {
      return;
    }
    const ids = consumables.map((item) => item.consumableId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException(
        'Each consumable can only appear once in a process template'
      );
    }
    const orders = consumables.map((item) => item.order);
    if (new Set(orders).size !== orders.length) {
      throw new BadRequestException('Consumable orders must be unique');
    }
    const stepOrders = new Set(steps.map((step) => step.order));
    for (const item of consumables) {
      if (item.stepOrder != null && !stepOrders.has(item.stepOrder)) {
        throw new BadRequestException(
          `Consumable ${item.consumableId} refers to step ${item.stepOrder}, which is not part of this template`
        );
      }
    }
  }

  private async ensureConsumablesExist(
    tx: Prisma.TransactionClient,
    consumables?: Array<{ consumableId: string }>
  ) {
    if (!consumables || consumables.length === 0) {
      return;
    }
    for (const item of consumables) {
      const consumable = await tx.consumable.findUnique({
        where: { id: item.consumableId },
        select: { id: true, isActive: true },
      });
      if (!consumable || !consumable.isActive) {
        throw new NotFoundException(
          `Active consumable ${item.consumableId} was not found`
        );
      }
    }
  }

  private toStepCreate(step: ProcessStepInputDto) {
    return {
      title: step.title,
      description: step.description,
      order: step.order,
      ...(step.fields && step.fields.length > 0
        ? {
            fields: {
              create: step.fields.map((field) => ({
                label: field.label,
                order: field.order,
              })),
            },
          }
        : {}),
    };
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
