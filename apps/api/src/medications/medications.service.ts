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
import { CreateMedicationDto } from './dto/create-medication.dto';
import { CreateMedicationStockDeliveryDto } from './dto/create-medication-stock-delivery.dto';
import { CreateMedicationVariantDto } from './dto/create-medication-variant.dto';
import { UpdateMedicationDto } from './dto/update-medication.dto';
import { UpdateMedicationStockVialDto } from './dto/update-medication-stock-vial.dto';
import { UpdateMedicationVariantDto } from './dto/update-medication-variant.dto';

interface AuditEventData {
  userId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  newValues?: unknown;
  oldValues?: unknown;
}

@Injectable()
export class MedicationsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    return this.prisma.medication.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: {
            processTemplates: { where: { isActive: true } },
          },
        },
      },
    });
  }

  async findById(id: string) {
    const medication = await this.prisma.medication.findUnique({
      where: { id },
      include: {
        variants: {
          where: { isActive: true },
          orderBy: { createdAt: 'asc' },
        },
        stockDeliveries: {
          orderBy: { receivedAt: 'desc' },
          include: {
            vials: {
              orderBy: { createdAt: 'asc' },
              include: {
                variant: { select: { id: true, label: true, packSize: true } },
              },
            },
          },
        },
        processTemplates: {
          where: { isActive: true },
          orderBy: { updatedAt: 'desc' },
          take: 5,
        },
        _count: {
          select: {
            processTemplates: { where: { isActive: true } },
          },
        },
      },
    });
    if (!medication) {
      throw new NotFoundException(`Medication ${id} was not found`);
    }

    const availableVials = await this.prisma.medicationStockVial.findMany({
      where: {
        isAvailable: true,
        delivery: { medicationId: id },
        variant: { isActive: true },
      },
      include: {
        variant: { select: { id: true, label: true, packSize: true } },
        delivery: {
          select: { id: true, receivedAt: true, supplierReference: true },
        },
      },
      orderBy: [
        { expiresAt: 'asc' },
        { delivery: { receivedAt: 'desc' } },
        { id: 'asc' },
      ],
    });

    return { ...medication, availableVials };
  }

  async create(
    data: CreateMedicationDto,
    user: AuthenticatedUser,
    audit: AuditContext
  ) {
    return this.prisma.$transaction(async (tx) => {
      const medication = await tx.medication.create({ data });
      await this.createAuditEvent(
        tx,
        {
          userId: user.id,
          action: 'CREATE_MEDICATION',
          resourceType: 'Medication',
          resourceId: medication.id,
          newValues: {
            id: medication.id,
            name: medication.name,
            concentration: medication.concentration,
            unit: medication.unit,
            isActive: medication.isActive,
          },
        },
        audit
      );
      return medication;
    });
  }

  async update(
    id: string,
    data: UpdateMedicationDto,
    user: AuthenticatedUser,
    audit: AuditContext
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.medication.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException(`Medication ${id} was not found`);
      }

      const medication = await tx.medication.update({
        where: { id },
        data,
      });
      await this.createAuditEvent(
        tx,
        {
          userId: user.id,
          action: 'UPDATE_MEDICATION',
          resourceType: 'Medication',
          resourceId: medication.id,
          oldValues: {
            name: existing.name,
            description: existing.description,
            concentration: existing.concentration,
            unit: existing.unit,
            isActive: existing.isActive,
          },
          newValues: {
            name: medication.name,
            description: medication.description,
            concentration: medication.concentration,
            unit: medication.unit,
            isActive: medication.isActive,
          },
        },
        audit
      );
      return medication;
    });
  }

  async deactivate(id: string, user: AuthenticatedUser, audit: AuditContext) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.medication.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException(`Medication ${id} was not found`);
      }

      const medication = await tx.medication.update({
        where: { id },
        data: { isActive: false },
      });
      await this.createAuditEvent(
        tx,
        {
          userId: user.id,
          action: 'DEACTIVATE_MEDICATION',
          resourceType: 'Medication',
          resourceId: medication.id,
          oldValues: { isActive: existing.isActive },
          newValues: { isActive: medication.isActive },
        },
        audit
      );
      return medication;
    });
  }

  async createVariant(
    medicationId: string,
    data: CreateMedicationVariantDto,
    user: AuthenticatedUser,
    audit: AuditContext
  ) {
    return this.prisma.$transaction(async (tx) => {
      const medication = await tx.medication.findUnique({
        where: { id: medicationId },
      });
      if (!medication) {
        throw new NotFoundException(`Medication ${medicationId} was not found`);
      }

      const duplicate = await tx.medicationVariant.findFirst({
        where: { medicationId, packSize: data.packSize },
        select: { id: true },
      });
      if (duplicate) {
        throw new ConflictException(
          `Pack size ${data.packSize} already exists for this medication`
        );
      }

      const variant = await tx.medicationVariant.create({
        data: {
          medicationId,
          label: data.label,
          packSize: data.packSize,
          isActive: data.isActive ?? true,
        },
      });
      await this.createAuditEvent(
        tx,
        {
          userId: user.id,
          action: 'CREATE_MEDICATION_VARIANT',
          resourceType: 'MedicationVariant',
          resourceId: variant.id,
          newValues: {
            id: variant.id,
            medicationId,
            label: variant.label,
            packSize: variant.packSize,
            isActive: variant.isActive,
          },
        },
        audit
      );
      return variant;
    });
  }

  async updateVariant(
    medicationId: string,
    variantId: string,
    data: UpdateMedicationVariantDto,
    user: AuthenticatedUser,
    audit: AuditContext
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.medicationVariant.findFirst({
        where: { id: variantId, medicationId },
      });
      if (!existing) {
        throw new NotFoundException(
          `Medication variant ${variantId} was not found`
        );
      }

      if (data.packSize && data.packSize !== existing.packSize) {
        const duplicate = await tx.medicationVariant.findFirst({
          where: {
            medicationId,
            packSize: data.packSize,
            NOT: { id: variantId },
          },
          select: { id: true },
        });
        if (duplicate) {
          throw new ConflictException(
            `Pack size ${data.packSize} already exists for this medication`
          );
        }
      }

      if (data.isActive === false && existing.isActive) {
        const availableVials = await tx.medicationStockVial.count({
          where: { variantId, isAvailable: true },
        });
        if (availableVials > 0) {
          throw new ConflictException(
            `Cannot deactivate variant ${variantId} while ${availableVials} vial(s) are still available`
          );
        }
      }

      const variant = await tx.medicationVariant.update({
        where: { id: variantId },
        data,
      });
      await this.createAuditEvent(
        tx,
        {
          userId: user.id,
          action: 'UPDATE_MEDICATION_VARIANT',
          resourceType: 'MedicationVariant',
          resourceId: variant.id,
          oldValues: {
            label: existing.label,
            packSize: existing.packSize,
            isActive: existing.isActive,
          },
          newValues: {
            label: variant.label,
            packSize: variant.packSize,
            isActive: variant.isActive,
          },
        },
        audit
      );
      return variant;
    });
  }

  async deactivateVariant(
    medicationId: string,
    variantId: string,
    user: AuthenticatedUser,
    audit: AuditContext
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.medicationVariant.findFirst({
        where: { id: variantId, medicationId },
      });
      if (!existing) {
        throw new NotFoundException(
          `Medication variant ${variantId} was not found`
        );
      }

      const availableVials = await tx.medicationStockVial.count({
        where: { variantId, isAvailable: true },
      });
      if (availableVials > 0) {
        throw new ConflictException(
          `Cannot deactivate variant ${variantId} while ${availableVials} vial(s) are still available`
        );
      }

      const variant = await tx.medicationVariant.update({
        where: { id: variantId },
        data: { isActive: false },
      });
      await this.createAuditEvent(
        tx,
        {
          userId: user.id,
          action: 'DEACTIVATE_MEDICATION_VARIANT',
          resourceType: 'MedicationVariant',
          resourceId: variant.id,
          oldValues: { isActive: existing.isActive },
          newValues: { isActive: variant.isActive },
        },
        audit
      );
      return variant;
    });
  }

  async createStockDelivery(
    medicationId: string,
    data: CreateMedicationStockDeliveryDto,
    user: AuthenticatedUser,
    audit: AuditContext
  ) {
    return this.prisma.$transaction(async (tx) => {
      const medication = await tx.medication.findUnique({
        where: { id: medicationId },
      });
      if (!medication) {
        throw new NotFoundException(`Medication ${medicationId} was not found`);
      }

      const variantIds = Array.from(
        new Set(data.vials.map((vial) => vial.variantId))
      );
      const variants = await tx.medicationVariant.findMany({
        where: {
          id: { in: variantIds },
          medicationId,
          isActive: true,
        },
        select: { id: true },
      });
      const foundVariantIds = new Set(variants.map((variant) => variant.id));
      const missingVariantId = variantIds.find(
        (variantId) => !foundVariantIds.has(variantId)
      );
      if (missingVariantId) {
        throw new NotFoundException(
          `Active medication variant ${missingVariantId} was not found`
        );
      }

      const vials: Prisma.MedicationStockVialUncheckedCreateWithoutDeliveryInput[] =
        [];
      for (const line of data.vials) {
        const expiresAt = this.parseExpiry(line.expiry);
        for (let index = 0; index < line.quantity; index += 1) {
          vials.push({
            variantId: line.variantId,
            lotNumber: line.lotNumber,
            expiry: line.expiry,
            expiresAt,
          });
        }
      }

      const delivery = await tx.medicationStockDelivery.create({
        data: {
          medicationId,
          receivedAt: new Date(data.receivedAt),
          supplierReference: data.supplierReference?.trim() || null,
          vials: { create: vials },
        },
        include: {
          vials: {
            orderBy: { createdAt: 'asc' },
            include: {
              variant: { select: { id: true, label: true, packSize: true } },
            },
          },
        },
      });

      await this.createAuditEvent(
        tx,
        {
          userId: user.id,
          action: 'CREATE_MEDICATION_STOCK_DELIVERY',
          resourceType: 'MedicationStockDelivery',
          resourceId: delivery.id,
          newValues: {
            id: delivery.id,
            medicationId,
            receivedAt: delivery.receivedAt,
            supplierReference: delivery.supplierReference,
            vialCount: delivery.vials.length,
            lines: data.vials,
          },
        },
        audit
      );

      return delivery;
    });
  }

  async updateStockVial(
    medicationId: string,
    vialId: string,
    data: UpdateMedicationStockVialDto,
    user: AuthenticatedUser,
    audit: AuditContext
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.medicationStockVial.findFirst({
        where: { id: vialId, delivery: { medicationId } },
      });
      if (!existing) {
        throw new NotFoundException(
          `Medication stock vial ${vialId} was not found`
        );
      }
      if (data.isAvailable === true && existing.administeredAt) {
        throw new ConflictException(
          'An administered stock vial cannot be made available again'
        );
      }

      const vial = await tx.medicationStockVial.update({
        where: { id: vialId },
        data: { isAvailable: data.isAvailable ?? existing.isAvailable },
      });
      await this.createAuditEvent(
        tx,
        {
          userId: user.id,
          action: 'UPDATE_MEDICATION_STOCK_VIAL',
          resourceType: 'MedicationStockVial',
          resourceId: vial.id,
          oldValues: { isAvailable: existing.isAvailable },
          newValues: {
            isAvailable: vial.isAvailable,
            ...(data.reason ? { reason: data.reason } : {}),
          },
        },
        audit
      );
      return vial;
    });
  }

  private parseExpiry(raw: string): Date {
    const value = raw.trim();
    const monthYear = /^(\d{1,2})\/(\d{4})$/.exec(value);
    if (monthYear) {
      const month = Number(monthYear[1]);
      const year = Number(monthYear[2]);
      if (month >= 1 && month <= 12) {
        return new Date(Date.UTC(year, month, 0));
      }
    }

    const isoMonth = /^(\d{4})-(\d{2})$/.exec(value);
    if (isoMonth) {
      const year = Number(isoMonth[1]);
      const month = Number(isoMonth[2]);
      if (month >= 1 && month <= 12) {
        return new Date(Date.UTC(year, month, 0));
      }
    }

    const isoDay = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (isoDay) {
      const year = Number(isoDay[1]);
      const month = Number(isoDay[2]);
      const day = Number(isoDay[3]);
      const parsed = new Date(Date.UTC(year, month - 1, day));
      if (
        parsed.getUTCFullYear() === year &&
        parsed.getUTCMonth() === month - 1 &&
        parsed.getUTCDate() === day
      ) {
        return parsed;
      }
    }

    throw new BadRequestException(
      `Invalid expiry "${raw}"; use MM/YYYY, YYYY-MM or YYYY-MM-DD`
    );
  }

  private async createAuditEvent(
    tx: Prisma.TransactionClient,
    data: AuditEventData,
    audit: AuditContext
  ) {
    return tx.auditEvent.create({
      data: {
        ...data,
        newValues: data.newValues as Prisma.InputJsonValue | undefined,
        oldValues: data.oldValues as Prisma.InputJsonValue | undefined,
        ipAddress: audit.ipAddress,
        userAgent: audit.userAgent,
      },
    });
  }
}
