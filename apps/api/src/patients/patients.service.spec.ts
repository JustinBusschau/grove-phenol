import { NotFoundException } from '@nestjs/common';
import { PatientStatus, Prisma } from '@prisma/client';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthenticatedUser } from '../auth/types';
import { AuditContext } from '../common/audit/audit-context';
import { PrismaService } from '../common/prisma/prisma.module';
import { PatientsService } from './patients.service';

interface PrismaMocks {
  $transaction: jest.Mock;
  patient: {
    findMany: jest.Mock;
    findUnique: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };
  auditEvent: {
    create: jest.Mock;
  };
}

describe('PatientsService', () => {
  let service: PatientsService;
  let prismaMocks: PrismaMocks;

  const clinician: AuthenticatedUser = {
    id: 'clinician-1',
    email: 'clinician@phenol.local',
    role: 'CLINICIAN',
  };
  const audit: AuditContext = {
    ipAddress: '198.51.100.20',
    userAgent: 'Phenol web/1.0',
  };

  beforeEach(async () => {
    prismaMocks = {
      $transaction: jest.fn(),
      patient: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      auditEvent: {
        create: jest.fn(),
      },
    };
    prismaMocks.$transaction.mockImplementation(
      async (callback: (tx: PrismaMocks) => unknown) => callback(prismaMocks)
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PatientsService,
        { provide: PrismaService, useValue: prismaMocks },
      ],
    }).compile();

    service = module.get<PatientsService>(PatientsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('findAll', () => {
    it('returns active patients by default', async () => {
      prismaMocks.patient.findMany.mockResolvedValue([]);

      await expect(service.findAll()).resolves.toEqual([]);
      expect(prismaMocks.patient.findMany).toHaveBeenCalledWith({
        where: { status: PatientStatus.ACTIVE },
        orderBy: { displayLabel: 'asc' },
      });
    });

    it('filters by display label or reference and explicit status', async () => {
      prismaMocks.patient.findMany.mockResolvedValue([]);

      await service.findAll({ query: '  Alex  ', status: 'ARCHIVED' });

      expect(prismaMocks.patient.findMany).toHaveBeenCalledWith({
        where: {
          status: PatientStatus.ARCHIVED,
          OR: [
            { reference: { contains: 'Alex', mode: 'insensitive' } },
            { displayLabel: { contains: 'Alex', mode: 'insensitive' } },
          ],
        },
        orderBy: { displayLabel: 'asc' },
      });
    });
  });

  describe('findById', () => {
    it('returns a patient including archived records', async () => {
      const patient = {
        id: 'patient-1',
        reference: 'PT-ABC123',
        displayLabel: 'JustinB',
        status: PatientStatus.ARCHIVED,
      };
      prismaMocks.patient.findUnique.mockResolvedValue(patient);

      await expect(service.findById('patient-1')).resolves.toEqual(patient);
    });

    it('throws when the patient does not exist', async () => {
      prismaMocks.patient.findUnique.mockResolvedValue(null);

      await expect(service.findById('missing')).rejects.toBeInstanceOf(
        NotFoundException
      );
    });
  });

  describe('create', () => {
    it('derives the display label, generates an opaque PT reference and audits without names', async () => {
      prismaMocks.patient.create.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve({ id: 'patient-1', ...data })
      );

      const patient = await service.create(
        { preferredName: 'Justin', surnameInitial: 'B' },
        clinician,
        audit
      );

      expect(patient.displayLabel).toBe('JustinB');
      expect(patient.reference).toMatch(/^PT-[A-Z0-9]{12}$/);
      expect(patient.status).toBe(PatientStatus.ACTIVE);
      expect(prismaMocks.patient.create).toHaveBeenCalledWith({
        data: {
          reference: expect.stringMatching(/^PT-[A-Z0-9]{12}$/),
          displayLabel: 'JustinB',
          status: PatientStatus.ACTIVE,
        },
      });
      expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
        data: {
          userId: clinician.id,
          action: 'CREATE_PATIENT',
          resourceType: 'Patient',
          resourceId: 'patient-1',
          newValues: {
            id: 'patient-1',
            reference: patient.reference,
            status: PatientStatus.ACTIVE,
          },
          ipAddress: audit.ipAddress,
          userAgent: audit.userAgent,
        },
      });
    });

    it('retries a colliding reference before creating the patient', async () => {
      const collision = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed on the fields: (`reference`)',
        { code: 'P2002', clientVersion: '5.22.0' }
      );
      prismaMocks.patient.create
        .mockRejectedValueOnce(collision)
        .mockImplementationOnce(({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve({ id: 'patient-1', ...data })
        );

      await expect(
        service.create(
          { preferredName: 'Justin', surnameInitial: 'B' },
          clinician,
          audit
        )
      ).resolves.toMatchObject({ id: 'patient-1', displayLabel: 'JustinB' });

      expect(prismaMocks.patient.create).toHaveBeenCalledTimes(2);
      expect(prismaMocks.auditEvent.create).toHaveBeenCalledTimes(1);
    });

    it('rethrows a non-collision write error without retrying', async () => {
      const failure = new Error('database unavailable');
      prismaMocks.patient.create.mockRejectedValue(failure);

      await expect(
        service.create(
          { preferredName: 'Justin', surnameInitial: 'B' },
          clinician,
          audit
        )
      ).rejects.toBe(failure);

      expect(prismaMocks.patient.create).toHaveBeenCalledTimes(1);
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });

    it('gives up after five colliding references', async () => {
      prismaMocks.patient.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: '5.22.0',
        })
      );

      await expect(
        service.create(
          { preferredName: 'Justin', surnameInitial: 'B' },
          clinician,
          audit
        )
      ).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError);

      expect(prismaMocks.patient.create).toHaveBeenCalledTimes(5);
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });
  });

  describe('setStatus', () => {
    it('archives a patient and records the old and new status', async () => {
      prismaMocks.patient.findUnique.mockResolvedValue({
        id: 'patient-1',
        status: PatientStatus.ACTIVE,
      });
      prismaMocks.patient.update.mockResolvedValue({
        id: 'patient-1',
        status: PatientStatus.ARCHIVED,
      });

      await expect(
        service.setStatus('patient-1', PatientStatus.ARCHIVED, clinician, audit)
      ).resolves.toEqual({
        id: 'patient-1',
        status: PatientStatus.ARCHIVED,
      });

      expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: clinician.id,
          action: 'ARCHIVE_PATIENT',
          resourceType: 'Patient',
          resourceId: 'patient-1',
          oldValues: { status: PatientStatus.ACTIVE },
          newValues: { status: PatientStatus.ARCHIVED },
        }),
      });
    });

    it('unarchives a patient and audits the restored status', async () => {
      prismaMocks.patient.findUnique.mockResolvedValue({
        id: 'patient-1',
        status: PatientStatus.ARCHIVED,
      });
      prismaMocks.patient.update.mockResolvedValue({
        id: 'patient-1',
        status: PatientStatus.ACTIVE,
      });

      await expect(
        service.setStatus('patient-1', PatientStatus.ACTIVE, clinician, audit)
      ).resolves.toEqual({
        id: 'patient-1',
        status: PatientStatus.ACTIVE,
      });

      expect(prismaMocks.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'UNARCHIVE_PATIENT',
          oldValues: { status: PatientStatus.ARCHIVED },
          newValues: { status: PatientStatus.ACTIVE },
        }),
      });
    });

    it('throws when the patient to update does not exist', async () => {
      prismaMocks.patient.findUnique.mockResolvedValue(null);

      await expect(
        service.setStatus('missing', PatientStatus.ARCHIVED, clinician, audit)
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prismaMocks.patient.update).not.toHaveBeenCalled();
      expect(prismaMocks.auditEvent.create).not.toHaveBeenCalled();
    });
  });
});
