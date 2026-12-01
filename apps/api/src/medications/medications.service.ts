import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthenticatedUser } from '../auth/types';
import { AuditContext } from '../common/audit/audit-context';
import { PrismaService } from '../common/prisma/prisma.module';
import { CreateMedicationDto } from './dto/create-medication.dto';
import { UpdateMedicationDto } from './dto/update-medication.dto';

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
