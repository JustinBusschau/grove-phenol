import { Injectable, NotFoundException } from '@nestjs/common';
import { PatientStatus, Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { AuthenticatedUser } from '../auth/types';
import { AuditContext } from '../common/audit/audit-context';
import { PrismaService } from '../common/prisma/prisma.module';
import { buildDisplayLabel, CreatePatientDto } from './dto/create-patient.dto';
import { PatientQueryDto } from './dto/patient-query.dto';

// PT- plus 12 characters stays within the PT-[A-Z0-9-]{6,29} contract.
const REFERENCE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';
const REFERENCE_LENGTH = 12;
const MAX_REFERENCE_ATTEMPTS = 5;

interface AuditEventData {
  userId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  newValues?: unknown;
  oldValues?: unknown;
}

function generateReference(): string {
  const characters = Array.from(randomBytes(REFERENCE_LENGTH))
    .map((byte) => REFERENCE_ALPHABET[byte % REFERENCE_ALPHABET.length])
    .join('');
  return `PT-${characters}`;
}

@Injectable()
export class PatientsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: PatientQueryDto = {}) {
    const status = query.status ?? PatientStatus.ACTIVE;
    const search = query.query?.trim();

    return this.prisma.patient.findMany({
      where: {
        status,
        ...(search
          ? {
              OR: [
                { reference: { contains: search, mode: 'insensitive' } },
                { displayLabel: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { displayLabel: 'asc' },
    });
  }

  async findById(id: string) {
    const patient = await this.prisma.patient.findUnique({ where: { id } });
    if (!patient) {
      throw new NotFoundException(`Patient ${id} was not found`);
    }
    return patient;
  }

  async create(
    data: CreatePatientDto,
    actor: AuthenticatedUser,
    audit: AuditContext
  ) {
    const displayLabel = buildDisplayLabel(
      data.preferredName,
      data.surnameInitial
    );

    for (let attempt = 0; attempt < MAX_REFERENCE_ATTEMPTS; attempt += 1) {
      const reference = generateReference();

      try {
        return await this.prisma.$transaction(async (tx) => {
          const patient = await tx.patient.create({
            data: { reference, displayLabel, status: PatientStatus.ACTIVE },
          });

          await this.createAuditEvent(
            tx,
            {
              userId: actor.id,
              action: 'CREATE_PATIENT',
              resourceType: 'Patient',
              resourceId: patient.id,
              newValues: {
                id: patient.id,
                reference: patient.reference,
                status: patient.status,
              },
            },
            audit
          );

          return patient;
        });
      } catch (error) {
        const isReferenceCollision =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002';
        if (!isReferenceCollision || attempt === MAX_REFERENCE_ATTEMPTS - 1) {
          throw error;
        }
      }
    }

    throw new Error('Unable to allocate a unique patient reference');
  }

  async setStatus(
    id: string,
    status: PatientStatus,
    actor: AuthenticatedUser,
    audit: AuditContext
  ) {
    return this.prisma.$transaction(async (tx) => {
      const patient = await tx.patient.findUnique({ where: { id } });
      if (!patient) {
        throw new NotFoundException(`Patient ${id} was not found`);
      }

      const updated = await tx.patient.update({
        where: { id },
        data: { status },
      });

      await this.createAuditEvent(
        tx,
        {
          userId: actor.id,
          action:
            status === PatientStatus.ARCHIVED
              ? 'ARCHIVE_PATIENT'
              : 'UNARCHIVE_PATIENT',
          resourceType: 'Patient',
          resourceId: id,
          oldValues: { status: patient.status },
          newValues: { status },
        },
        audit
      );

      return updated;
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
