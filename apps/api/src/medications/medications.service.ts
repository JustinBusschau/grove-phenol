import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthenticatedUser } from '../auth/types';
import { AuditContext } from '../common/audit/audit-context';
import { PrismaService } from '../common/prisma/prisma.module';
import { CreateMedicationDto } from './dto/create-medication.dto';
import { CreateMedicationVariantDto } from './dto/create-medication-variant.dto';
import { UpdateMedicationDto } from './dto/update-medication.dto';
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
    return medication;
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

      const variant = await tx.medicationVariant.create({
        data: {
          medicationId,
          label: data.label,
          packSize: data.packSize,
          lotNumber: data.lotNumber,
          expiry: data.expiry,
          stockCount: data.stockCount,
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
            lotNumber: variant.lotNumber,
            expiry: variant.expiry,
            stockCount: variant.stockCount,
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
            lotNumber: existing.lotNumber,
            expiry: existing.expiry,
            stockCount: existing.stockCount,
            isActive: existing.isActive,
          },
          newValues: {
            label: variant.label,
            packSize: variant.packSize,
            lotNumber: variant.lotNumber,
            expiry: variant.expiry,
            stockCount: variant.stockCount,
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
