import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthenticatedUser } from '../auth/types';
import { AuditContext } from '../common/audit/audit-context';
import { PrismaService } from '../common/prisma/prisma.module';
import { AdjustConsumableStockDto } from './dto/adjust-consumable-stock.dto';
import { CreateConsumableDto } from './dto/create-consumable.dto';
import { UpdateConsumableDto } from './dto/update-consumable.dto';

interface AuditEventData {
  userId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  newValues?: unknown;
  oldValues?: unknown;
}

@Injectable()
export class ConsumablesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    return this.prisma.consumable.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  async findById(id: string) {
    const consumable = await this.prisma.consumable.findUnique({
      where: { id },
    });
    if (!consumable) {
      throw new NotFoundException(`Consumable ${id} was not found`);
    }
    return consumable;
  }

  async create(
    data: CreateConsumableDto,
    user: AuthenticatedUser,
    audit: AuditContext
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.consumable.findUnique({
        where: { name: data.name },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException(
          `Consumable ${data.name} already exists`
        );
      }

      const consumable = await tx.consumable.create({
        data: {
          name: data.name,
          description: data.description,
          stockCount: data.stockCount,
          trackingMode: data.trackingMode ?? 'DISCRETE',
          isInUse: data.isInUse ?? false,
        },
      });

      await this.createAuditEvent(
        tx,
        {
          userId: user.id,
          action: 'CREATE_CONSUMABLE',
          resourceType: 'Consumable',
          resourceId: consumable.id,
          newValues: {
            id: consumable.id,
            name: consumable.name,
            stockCount: consumable.stockCount,
            isActive: consumable.isActive,
            trackingMode: consumable.trackingMode,
            isInUse: consumable.isInUse,
          },
        },
        audit
      );

      return consumable;
    });
  }

  async update(
    id: string,
    data: UpdateConsumableDto,
    user: AuthenticatedUser,
    audit: AuditContext
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.consumable.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException(`Consumable ${id} was not found`);
      }

      if (data.name && data.name !== existing.name) {
        const duplicate = await tx.consumable.findUnique({
          where: { name: data.name },
          select: { id: true },
        });
        if (duplicate) {
          throw new ConflictException(`Consumable ${data.name} already exists`);
        }
      }

      const consumable = await tx.consumable.update({
        where: { id },
        data: {
          name: data.name ?? existing.name,
          description:
            data.description !== undefined
              ? data.description
              : existing.description,
          stockCount: data.stockCount ?? existing.stockCount,
          trackingMode: data.trackingMode ?? existing.trackingMode,
          isInUse: data.isInUse ?? existing.isInUse,
        },
      });

      await this.createAuditEvent(
        tx,
        {
          userId: user.id,
          action: 'UPDATE_CONSUMABLE',
          resourceType: 'Consumable',
          resourceId: id,
          oldValues: {
            name: existing.name,
            description: existing.description,
            stockCount: existing.stockCount,
            isActive: existing.isActive,
            trackingMode: existing.trackingMode,
            isInUse: existing.isInUse,
          },
          newValues: {
            name: consumable.name,
            description: consumable.description,
            stockCount: consumable.stockCount,
            isActive: consumable.isActive,
            trackingMode: consumable.trackingMode,
            isInUse: consumable.isInUse,
          },
        },
        audit
      );

      return consumable;
    });
  }

  async adjustStock(
    id: string,
    data: AdjustConsumableStockDto,
    user: AuthenticatedUser,
    audit: AuditContext
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.consumable.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException(`Consumable ${id} was not found`);
      }

      const consumable = await tx.consumable.update({
        where: { id },
        data: {
          stockCount: data.stockCount,
          ...(data.isInUse !== undefined ? { isInUse: data.isInUse } : {}),
        },
      });

      await this.createAuditEvent(
        tx,
        {
          userId: user.id,
          action: 'ADJUST_CONSUMABLE_STOCK',
          resourceType: 'Consumable',
          resourceId: id,
          oldValues: {
            stockCount: existing.stockCount,
            isInUse: existing.isInUse,
          },
          newValues: {
            stockCount: consumable.stockCount,
            isInUse: consumable.isInUse,
            ...(data.reason ? { reason: data.reason } : {}),
          },
        },
        audit
      );

      return consumable;
    });
  }

  async deactivate(id: string, user: AuthenticatedUser, audit: AuditContext) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.consumable.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException(`Consumable ${id} was not found`);
      }

      const activeTemplateUsage = await tx.processTemplateConsumable.count({
        where: { consumableId: id, template: { isActive: true } },
      });
      if (activeTemplateUsage > 0) {
        throw new ConflictException(
          'This consumable is used by an active process template and cannot be deactivated'
        );
      }

      const consumable = await tx.consumable.update({
        where: { id },
        data: { isActive: false },
      });

      await this.createAuditEvent(
        tx,
        {
          userId: user.id,
          action: 'DEACTIVATE_CONSUMABLE',
          resourceType: 'Consumable',
          resourceId: id,
          oldValues: { isActive: existing.isActive },
          newValues: { isActive: false },
        },
        audit
      );

      return consumable;
    });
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
